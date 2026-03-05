import fs from 'fs';
import zlib from 'zlib';
import https from 'https';
import csv from 'csv-parser';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Load .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// We need the service role key to bypass RLS for inserts if we run this via CLI
// For now, we use the anon key as a fallback, but it might fail without permissions
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error('Missing Supabase URL or Key in .env.local');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Target URL for the dataset
const DATA_URL = 'https://raw.githubusercontent.com/ITContractorsUnion/ITContractorsUnion/main/Data/LCA_Disclosure_Data_FY2025_Q4.csv.gz';

const BATCH_SIZE = 1000;
let batch: any[] = [];
let totalInserted = 0;

async function insertBatch() {
    if (batch.length === 0) return;
    const currentBatch = [...batch];
    batch = [];

    const { error } = await supabase.from('lca_records').upsert(currentBatch, { onConflict: 'case_number' });

    if (error) {
        console.error('Error inserting batch:', error.message);
    } else {
        totalInserted += currentBatch.length;
        console.log(`Successfully inserted ${totalInserted} records out of processed.`);
    }
}

function normalizeDecimal(val: string) {
    if (!val) return null;
    val = val.replace(/,/g, '').replace(/\$/g, '');
    const parsed = parseFloat(val);
    return isNaN(parsed) ? null : parsed;
}

console.log(`Starting download from: ${DATA_URL}`);

https.get(DATA_URL, (res) => {
    if (res.statusCode !== 200) {
        console.error(`Failed to download data. Status Code: ${res.statusCode}`);
        if (res.statusCode === 404) {
            console.log('Ensure the URL is correct or that the Q4 dataset exists in the repository.');
        }
        return;
    }

    res.pipe(zlib.createGunzip())
        .pipe(csv())
        .on('data', async (row) => {
            // Map columns based on DOL LCA standards
            const caseNumber = row['CASE_NUMBER'] || row['CASE_NO'];
            if (!caseNumber) return; // Skip invalid rows

            const employerName = row['EMPLOYER_NAME'];
            const secondaryEntity = row['SECONDARY_ENTITY_1_BUSINESS_NAME'] || row['SECONDARY_ENTITY_BUSINESS_NAME'] || null;

            // Normalization: End Client is the secondary entity if it exists
            const endClientName = secondaryEntity && secondaryEntity.trim() !== '' ? secondaryEntity : employerName;

            const record = {
                case_number: caseNumber,
                job_title: row['JOB_TITLE'],
                employer_name: employerName,
                secondary_entity_business_name: secondaryEntity,
                end_client_name: endClientName,
                soc_title: row['SOC_TITLE'],
                worksite_city: row['WORKSITE_CITY'] || row['WORKSITE_CITY_1'],
                worksite_state: row['WORKSITE_STATE'] || row['WORKSITE_STATE_1'],
                prevailing_wage: normalizeDecimal(row['PREVAILING_WAGE']),
                wage_unit_of_pay: row['WAGE_UNIT_OF_PAY'] || row['PW_UNIT_OF_PAY'],
                wage_rate_of_pay_from: normalizeDecimal(row['WAGE_RATE_OF_PAY_FROM']),
                wage_rate_of_pay_to: normalizeDecimal(row['WAGE_RATE_OF_PAY_TO']),
                visa_class: row['VISA_CLASS'],
                case_status: row['CASE_STATUS'],
                decision_date: row['DECISION_DATE'] ? new Date(row['DECISION_DATE']).toISOString() : null,
                poc_email: row['EMPLOYER_POC_EMAIL_ADDRESS'] || row['EMPLOYER_POC_EMAIL'] || row['POC_EMAIL'],
                poc_phone_number: row['EMPLOYER_POC_PHONE'] || row['POC_PHONE_NUMBER']
            };

            batch.push(record);

            if (batch.length >= BATCH_SIZE) {
                // Pause stream, insert batch, then resume
                res.pause();
                await insertBatch();
                res.resume();
            }
        })
        .on('end', async () => {
            console.log('Stream finished. Processing remaining records...');
            await insertBatch();
            console.log(`Ingestion complete! Total records inserted: ${totalInserted}`);
            process.exit(0);
        })
        .on('error', (err) => {
            console.error('Error parsing stream:', err);
        });
}).on('error', (err) => {
    console.error('Error fetching data:', err);
});
