/**
 * sync-lca.js
 *
 * Quarterly LCA Data Sync Script — run by GitHub Actions.
 * Downloads the latest LCA Disclosure Data from the DOL FLAG system,
 * parses the CSV, and upserts new records into Supabase.
 *
 * USAGE: node scripts/sync-lca.js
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

function getMostRecentPublishedQuarter() {
    if (process.env.FISCAL_YEAR && process.env.QUARTER) {
        return { year: process.env.FISCAL_YEAR, quarter: process.env.QUARTER };
    }

    const now = new Date();
    const m = now.getMonth() + 1;
    const y = now.getFullYear();

    if (m >= 11) return { year: String(y), quarter: 'Q4' };
    if (m >= 8) return { year: String(y), quarter: 'Q3' };
    if (m >= 5) return { year: String(y), quarter: 'Q2' };
    if (m >= 2) return { year: String(y), quarter: 'Q1' };
    return { year: String(y - 1), quarter: 'Q4' };
}

// ─── URL Candidates ───────────────────────────────────────────────────────────

function buildUrlCandidates(year, quarter) {
    const releaseDatePrefixes = {
        Q1: [`${year}-01`, `${year}-02`, `${String(Number(year) - 1)}-12`],
        Q2: [`${year}-04`, `${year}-05`, `${year}-03`],
        Q3: [`${year}-07`, `${year}-08`, `${year}-06`],
        Q4: [`${year}-10`, `${year}-11`, `${year}-09`],
    };

    const prefixes = releaseDatePrefixes[quarter] || [];
    const base = 'https://flag.dol.gov/sites/default/files';

    const candidates = [
        `${base}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`,
        `${base}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`,
    ];

    for (const prefix of prefixes) {
        candidates.push(`${base}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`);
        candidates.push(`${base}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`);
    }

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
        willful_violator: (row['WILLFUL_VIOLATOR'] || 'N').trim().toUpperCase(),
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
        console.error('   Manually trigger the workflow with FISCAL_YEAR and QUARTER inputs.');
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

        if (!mapped.case_number || !mapped.job_title || !mapped.employer_name) {
            totalSkipped++; continue;
        }
        if (mapped.case_status?.toLowerCase() !== 'certified') {
            totalSkipped++; continue;
        }

        batch.push(mapped);

        if (batch.length >= BATCH_SIZE) {
            const { error } = await supabase
                .from('lca_records')
                .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });

            if (error) console.error(`\n⚠️  Batch error at row ${totalRows}:`, error.message);
            else totalInserted += batch.length;

            process.stdout.write(`\r   Rows processed: ${totalRows.toLocaleString()} | Inserted: ${totalInserted.toLocaleString()} | Skipped: ${totalSkipped.toLocaleString()}   `);
            batch = [];
        }
    }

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
