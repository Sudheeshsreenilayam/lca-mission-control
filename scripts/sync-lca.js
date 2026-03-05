/**
 * sync-lca.js
 * 
 * Quarterly LCA Data Sync Script
 * Triggered by GitHub Actions on a quarterly schedule.
 * 
 * Downloads the latest LCA Disclosure Data from the DOL FLAG system,
 * parses the CSV, and upserts new records into Supabase.
 * Skips records that already exist (ON CONFLICT DO NOTHING via upsert).
 */

const https = require('https');
const http = require('http');
const { createClient } = require('@supabase/supabase-js');
const { parse } = require('csv-parse');
const { createGunzip } = require('zlib');

// ─── Config ────────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BATCH_SIZE = 500; // rows to upsert at once

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Determine which quarter file to fetch ─────────────────────────────────

function getTargetQuarter() {
    // Allow manual override via environment variables (from workflow_dispatch)
    if (process.env.FISCAL_YEAR && process.env.QUARTER) {
        return { year: process.env.FISCAL_YEAR, quarter: process.env.QUARTER };
    }

    // Auto-detect: DOL fiscal year starts October 1
    // Q1 = Oct-Dec, Q2 = Jan-Mar, Q3 = Apr-Jun, Q4 = Jul-Sep
    const now = new Date();
    const month = now.getMonth() + 1; // 1-12
    const calYear = now.getFullYear();

    let fiscalYear, quarter;

    if (month >= 10) {
        fiscalYear = calYear + 1; // Oct-Dec of calYear is Q1 of next FY
        quarter = 'Q1';
    } else if (month >= 7) {
        fiscalYear = calYear;
        quarter = 'Q4';
    } else if (month >= 4) {
        fiscalYear = calYear;
        quarter = 'Q3';
    } else {
        fiscalYear = calYear;
        quarter = 'Q2';
    }

    return { year: fiscalYear.toString(), quarter };
}

// ─── Build DOL file URL ─────────────────────────────────────────────────────

function buildFileUrl(year, quarter) {
    // DOL FLAG system URL pattern
    // Example: LCA_Disclosure_Data_FY2025_Q4.csv
    return `https://flag.dol.gov/sites/default/files/LCA_Disclosure_Data_FY${year}_${quarter}.csv`;
}

// ─── Column mapping: DOL CSV headers → Supabase column names ───────────────

function mapRow(row) {
    const wage = parseFloat(row['PREVAILING_WAGE'] || row['PW_WAGE_RATE'] || '0') || null;
    const wageFrom = parseFloat(row['WAGE_RATE_OF_PAY_FROM'] || '0') || null;
    const wageTo = parseFloat(row['WAGE_RATE_OF_PAY_TO'] || '0') || null;

    return {
        case_number: row['CASE_NUMBER']?.trim() || null,
        job_title: row['JOB_TITLE']?.trim() || null,
        employer_name: row['EMPLOYER_NAME']?.trim() || null,
        secondary_entity_business_name: row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
        end_client_name: row['END_CLIENT_COMPANY_NAME']?.trim() || row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
        soc_title: row['SOC_TITLE']?.trim() || null,
        worksite_city: row['WORKSITE_CITY']?.trim() || null,
        worksite_state: row['WORKSITE_STATE']?.trim() || null,
        prevailing_wage: wage,
        wage_unit_of_pay: row['WAGE_UNIT_OF_PAY']?.trim() || null,
        wage_rate_of_pay_from: wageFrom,
        wage_rate_of_pay_to: wageTo,
        visa_class: row['VISA_CLASS']?.trim() || null,
        case_status: row['CASE_STATUS']?.trim() || null,
        decision_date: row['DECISION_DATE']?.trim() || null,
        poc_email: row['CONTACT_EMAIL']?.trim() || null,
        poc_phone_number: row['CONTACT_PHONE_NUMBER']?.trim() || null,
    };
}

// ─── Download a URL following redirects ────────────────────────────────────

function download(url, followedRedirects = 0) {
    return new Promise((resolve, reject) => {
        if (followedRedirects > 5) {
            return reject(new Error('Too many redirects'));
        }

        const client = url.startsWith('https') ? https : http;
        const req = client.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                console.log(`↪️  Redirecting to: ${res.headers.location}`);
                return download(res.headers.location, followedRedirects + 1).then(resolve).catch(reject);
            }

            if (res.statusCode !== 200) {
                return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            }

            resolve(res);
        });

        req.on('error', reject);
    });
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main() {
    const { year, quarter } = getTargetQuarter();
    const url = buildFileUrl(year, quarter);

    console.log(`\n🚀 LCA Sync starting — FY${year} ${quarter}`);
    console.log(`📥 Downloading: ${url}\n`);

    let response;
    try {
        response = await download(url);
    } catch (err) {
        console.error(`❌ Failed to download file: ${err.message}`);
        console.log('💡 Tip: The file may not be released yet. Try re-running with FISCAL_YEAR and QUARTER manually set.');
        process.exit(1);
    }

    // Stream may be gzip-compressed
    const isGzip = url.endsWith('.gz') || (response.headers['content-encoding'] === 'gzip');
    const stream = isGzip ? response.pipe(createGunzip()) : response;

    const parser = stream.pipe(parse({
        columns: true,        // use first row as header names
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
    }));

    let batch = [];
    let totalInserted = 0;
    let totalSkipped = 0;
    let rowCount = 0;

    for await (const row of parser) {
        rowCount++;
        const mapped = mapRow(row);

        // Skip rows missing required fields
        if (!mapped.case_number || !mapped.job_title || !mapped.employer_name) {
            totalSkipped++;
            continue;
        }

        // Skip non-certified records
        if (mapped.case_status && mapped.case_status.toLowerCase() !== 'certified') {
            totalSkipped++;
            continue;
        }

        batch.push(mapped);

        if (batch.length >= BATCH_SIZE) {
            const { error, count } = await supabase
                .from('lca_records')
                .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });

            if (error) {
                console.error(`⚠️  Batch error at row ${rowCount}:`, error.message);
            } else {
                totalInserted += batch.length;
                process.stdout.write(`\r✅ Processed ${rowCount.toLocaleString()} rows, inserted ${totalInserted.toLocaleString()}...`);
            }

            batch = [];
        }
    }

    // Flush remaining batch
    if (batch.length > 0) {
        const { error } = await supabase
            .from('lca_records')
            .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });

        if (!error) totalInserted += batch.length;
    }

    console.log(`\n\n🎉 Sync complete!`);
    console.log(`   Total rows processed : ${rowCount.toLocaleString()}`);
    console.log(`   Records inserted / updated : ${totalInserted.toLocaleString()}`);
    console.log(`   Records skipped (non-certified / incomplete) : ${totalSkipped.toLocaleString()}`);
}

main().catch((err) => {
    console.error('💥 Unhandled error:', err);
    process.exit(1);
});
