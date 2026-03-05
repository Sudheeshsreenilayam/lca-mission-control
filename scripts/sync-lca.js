/**
 * sync-lca.js
 *
 * Quarterly LCA Data Sync Script — run by GitHub Actions.
 * Downloads the latest LCA Disclosure Data from the DOL FLAG system,
 * parses the CSV, and upserts new records into Supabase.
 *
 * USAGE:
 *   node scripts/sync-lca.js
 *
 * ENV VARS (set via GitHub Secrets):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   FISCAL_YEAR   (optional override, e.g. "2025")
 *   QUARTER       (optional override, e.g. "Q4")
 */

const https = require('https');
const http = require('http');
const { createClient } = require('@supabase/supabase-js');
const { parse } = require('csv-parse');
const { createGunzip } = require('zlib');

// ─── Config ──────────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BATCH_SIZE = 500;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.');
    console.error('   Add them as GitHub Secrets in Settings → Secrets and variables → Actions');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Quarter Detection ────────────────────────────────────────────────────────
// DOL FY: Oct 1 → Sep 30.
// Q1 = Oct–Dec (data released ~Feb), Q2 = Jan–Mar (data ~May),
// Q3 = Apr–Jun (data ~Aug),          Q4 = Jul–Sep (data ~Nov)
// We always fetch the most recently PUBLISHED quarter, not the current one.

function getMostRecentPublishedQuarter() {
    if (process.env.FISCAL_YEAR && process.env.QUARTER) {
        return { year: process.env.FISCAL_YEAR, quarter: process.env.QUARTER };
    }

    const now = new Date();
    const m = now.getMonth() + 1; // 1–12
    const y = now.getFullYear();

    // Map current month to the most recently published quarter
    // (give 2 month lag for DOL to publish after quarter ends)
    if (m >= 11) {
        // Nov–Dec: Q4 (Jul-Sep) data just released this FY
        return { year: String(y), quarter: 'Q4' };
    } else if (m >= 8) {
        // Aug–Oct: Q3 (Apr-Jun) data just released this FY
        return { year: String(y), quarter: 'Q3' };
    } else if (m >= 5) {
        // May–Jul: Q2 (Jan-Mar) data just released this FY
        return { year: String(y), quarter: 'Q2' };
    } else if (m >= 2) {
        // Feb–Apr: Q1 (Oct-Dec) data just released. FY started last Oct.
        // Q1 belongs to the current FY (e.g., Oct 2025 = FY2026 Q1)
        return { year: String(y), quarter: 'Q1' };
    } else {
        // January: Q4 of the previous FY might be most recent
        return { year: String(y - 1), quarter: 'Q4' };
    }
}

// ─── URL Candidates ───────────────────────────────────────────────────────────
// DOL has changed their URL structure over time.
// We try several patterns in order.

function buildUrlCandidates(year, quarter) {
    const qNum = quarter.replace('Q', '');
    const yearShort = year.slice(-2);

    // Map quarter to approximate release month (for the date-prefixed URLs)
    const releaseDatePrefixes = {
        Q1: [`${year}-01`, `${year}-02`, `${String(Number(year) - 1)}-12`],
        Q2: [`${year}-04`, `${year}-05`, `${year}-03`],
        Q3: [`${year}-07`, `${year}-08`, `${year}-06`],
        Q4: [`${year}-10`, `${year}-11`, `${year}-09`],
    };

    const prefixes = releaseDatePrefixes[quarter] || [];
    const base = 'https://flag.dol.gov/sites/default/files';

    const candidates = [
        // No date prefix (newer format)
        `${base}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`,
        `${base}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`,
    ];

    // Date-prefixed variants
    for (const prefix of prefixes) {
        candidates.push(`${base}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`);
        candidates.push(`${base}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`);
    }

    // Department of Labor alternative format (older)
    candidates.push(`https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY${year}_${quarter}.xlsx`);

    return candidates;
}

// ─── HTTP Download ────────────────────────────────────────────────────────────

function tryFetch(url, redirects = 0) {
    return new Promise((resolve, reject) => {
        if (redirects > 5) return reject(new Error('Too many redirects'));
        const client = url.startsWith('https') ? https : http;
        client.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                console.log(`  ↪ Redirect → ${res.headers.location}`);
                return tryFetch(res.headers.location, redirects + 1).then(resolve).catch(reject);
            }
            if (res.statusCode === 200) return resolve(res);
            res.destroy();
            reject(new Error(`HTTP ${res.statusCode}`));
        }).on('error', reject);
    });
}

async function downloadFirstWorking(candidates) {
    for (const url of candidates) {
        process.stdout.write(`  Trying: ${url} ... `);
        try {
            const res = await tryFetch(url);
            console.log('✅ Found!');
            return { res, url };
        } catch (e) {
            console.log(`❌ ${e.message}`);
        }
    }
    return null;
}

// ─── Column Mapping ───────────────────────────────────────────────────────────

function mapRow(row) {
    return {
        case_number: row['CASE_NUMBER']?.trim() || null,
        job_title: row['JOB_TITLE']?.trim() || null,
        employer_name: row['EMPLOYER_NAME']?.trim() || null,
        secondary_entity_business_name: row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
        end_client_name: row['END_CLIENT_COMPANY_NAME']?.trim() || row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
        soc_title: row['SOC_TITLE']?.trim() || null,
        worksite_city: row['WORKSITE_CITY']?.trim() || null,
        worksite_state: row['WORKSITE_STATE']?.trim() || null,
        prevailing_wage: parseFloat(row['PREVAILING_WAGE'] || row['PW_WAGE_RATE'] || '') || null,
        wage_unit_of_pay: row['WAGE_UNIT_OF_PAY']?.trim() || null,
        wage_rate_of_pay_from: parseFloat(row['WAGE_RATE_OF_PAY_FROM'] || '') || null,
        wage_rate_of_pay_to: parseFloat(row['WAGE_RATE_OF_PAY_TO'] || '') || null,
        visa_class: row['VISA_CLASS']?.trim() || null,
        case_status: row['CASE_STATUS']?.trim() || null,
        decision_date: row['DECISION_DATE']?.trim() || null,
        poc_email: row['CONTACT_EMAIL']?.trim() || null,
        poc_phone_number: row['CONTACT_PHONE_NUMBER']?.trim() || null,
    };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
    const { year, quarter } = getMostRecentPublishedQuarter();
    const candidates = buildUrlCandidates(year, quarter);

    console.log(`\n🚀 LCA Auto-Sync — targeting FY${year} ${quarter}`);
    console.log('\n📡 Searching for file...');

    const found = await downloadFirstWorking(candidates);
    if (!found) {
        console.error('\n❌ Could not find the LCA file at any known URL.');
        console.error('   The DOL may not have published this quarter yet.');
        console.error('   You can manually trigger the workflow with FISCAL_YEAR and QUARTER inputs.');
        process.exit(1);
    }

    const { res, url } = found;
    const isGzip = url.endsWith('.gz') || res.headers['content-encoding'] === 'gzip';
    const stream = isGzip ? res.pipe(createGunzip()) : res;

    const parser = stream.pipe(parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        relax_quotes: true,
    }));

    let batch = [];
    let totalRows = 0;
    let totalInserted = 0;
    let totalSkipped = 0;

    console.log('\n⚙️  Parsing and inserting...\n');

    for await (const row of parser) {
        totalRows++;
        const mapped = mapRow(row);

        // Skip rows missing required fields
        if (!mapped.case_number || !mapped.job_title || !mapped.employer_name) {
            totalSkipped++; continue;
        }

        // Only insert Certified records
        if (mapped.case_status?.toLowerCase() !== 'certified') {
            totalSkipped++; continue;
        }

        batch.push(mapped);

        if (batch.length >= BATCH_SIZE) {
            const { error } = await supabase
                .from('lca_records')
                .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });

            if (error) {
                console.error(`\n⚠️  Batch error at row ${totalRows}:`, error.message);
            } else {
                totalInserted += batch.length;
            }

            process.stdout.write(`\r   Rows processed: ${totalRows.toLocaleString()} | Inserted: ${totalInserted.toLocaleString()} | Skipped: ${totalSkipped.toLocaleString()}   `);
            batch = [];
        }
    }

    // Flush remaining rows
    if (batch.length > 0) {
        const { error } = await supabase
            .from('lca_records')
            .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });
        if (!error) totalInserted += batch.length;
    }

    console.log(`\n\n🎉 Sync complete!`);
    console.log(`   Total rows read    : ${totalRows.toLocaleString()}`);
    console.log(`   Inserted/updated   : ${totalInserted.toLocaleString()}`);
    console.log(`   Skipped            : ${totalSkipped.toLocaleString()}`);
}

main().catch((err) => {
    console.error('\n💥 Fatal error:', err.message);
    process.exit(1);
});
