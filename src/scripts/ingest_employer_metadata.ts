import * as fs from 'fs';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

// Helper to normalise strings (trim & uppercase) for reliable matching
const normalize = (s: string) => s.trim().toUpperCase();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error("Missing Supabase credentials in .env.local");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Cap-Exempt NAICS Sector Codes (from USCIS H-1B Data Hub)
// These employers are exempt from the H-1B lottery cap
const CAP_EXEMPT_CODES = ['61', '62', '92']; // NAICS sector codes that are cap‑exempt

async function processDataHubFiles() {
    const dataHubDir = path.resolve(__dirname, '../../H1B datahub');
    const files = fs.readdirSync(dataHubDir).filter(f => f.endsWith('.csv'));

    // Map: employer_name -> { naics, total_approvals, is_cap_exempt }
    const employerMap = new Map<string, {
        naics: string;
        total_approvals: number;
        is_cap_exempt: boolean;
    }>();

    for (const file of files) {
        const filePath = path.join(dataHubDir, file);
        console.log(`\nScanning: ${file} (${(fs.statSync(filePath).size / 1024 / 1024).toFixed(1)} MB)`);

        // USCIS Data Hub files are UTF-16LE, tab-separated
        const text = fs.readFileSync(filePath, 'utf16le');
        const lines = text.split('\n');

        console.log(`  Total rows: ${lines.length - 1}`);

        // Column indices (from our header analysis):
        // 2: Employer (Petitioner) Name
        // 4: Industry (NAICS) Code
        // 8: New Employment Approval
        // 10: Continuation Approval
        // 12: Change with Same Employer Approval
        // 14: New Concurrent Approval
        // 16: Change of Employer Approval
        // 18: Amended Approval

        let capExemptCount = 0;

        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split('\t');
            const rawEmployer = cols[2]?.trim();
            const rawNaics = cols[4]?.trim();

            if (!rawEmployer || !rawNaics) continue;

            // Sum all approval columns
            const approvals =
                parseFloat(cols[8] || '0') +
                parseFloat(cols[10] || '0') +
                parseFloat(cols[12] || '0') +
                parseFloat(cols[14] || '0') +
                parseFloat(cols[16] || '0') +
                parseFloat(cols[18] || '0');

            // Extract numeric sector code (first digits) robustly
            const sectorMatch = rawNaics.match(/^\d+/);
            const sectorCode = sectorMatch ? sectorMatch[0] : rawNaics.trim();
            const isCapExempt = CAP_EXEMPT_CODES.includes(sectorCode);
            if (isCapExempt) capExemptCount++;

            // Normalise employer name for reliable matching
            const employer = normalize(rawEmployer);

            // Store the original NAICS sector code (numeric) for later use
            const naicsSector = sectorCode;

            const existing = employerMap.get(employer);
            if (existing) {
                existing.total_approvals += approvals;
                if (isCapExempt) existing.is_cap_exempt = true;
            } else {
                employerMap.set(employer, {
                    naics: naicsSector,
                    total_approvals: approvals,
                    is_cap_exempt: isCapExempt
                });
            }
        }

        console.log(`  Cap-Exempt rows in this file: ${capExemptCount}`);
    }

    console.log(`\n=== SUMMARY ===`);
    console.log(`Total unique employers: ${employerMap.size}`);

    const capExemptEmployers = Array.from(employerMap.entries())
        .filter(([_, v]) => v.is_cap_exempt);
    console.log(`Cap-Exempt employers: ${capExemptEmployers.length}`);

    // Prepare records for Supabase
    const recordsToInsert = Array.from(employerMap.entries()).map(([name, data]) => ({
        employer_name: name, // already normalized
        naics_sector: data.naics,
        total_h1b_approvals: Math.round(data.total_approvals),
        is_cap_exempt: data.is_cap_exempt,
    }));

    console.log(`\nUpserting ${recordsToInsert.length} employers to Supabase...`);

    const BATCH_SIZE = 500;
    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < recordsToInsert.length; i += BATCH_SIZE) {
        const batch = recordsToInsert.slice(i, i + BATCH_SIZE);
        const { error } = await supabase
            .from('employer_metadata')
            .upsert(batch, { onConflict: 'employer_name' });

        if (error) {
            console.error(`\nBatch error at ${i}: ${error.message}`);
            errorCount++;
        } else {
            successCount += batch.length;
            process.stdout.write(`\r  Progress: ${successCount} / ${recordsToInsert.length}`);
        }
    }

    console.log(`\n\nDone! Inserted ${successCount} records. Errors: ${errorCount}`);
}

processDataHubFiles().catch(console.error);
