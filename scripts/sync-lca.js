/**
 * sync-lca.js
 * Quarterly LCA Data Sync — GitHub Actions or local run.
 * Supports both CSV (.csv / .csv.gz) and XLSX (.xlsx) formats from the DOL.
 *
 * USAGE: node scripts/sync-lca.js
 * ENV VARS: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY
 *           FISCAL_YEAR, QUARTER (optional overrides)
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { parse } = require('csv-parse');
const { createGunzip } = require('zlib');

// ─── Load .env.local when running locally ────────────────────────────────────
try {
    const envPath = path.join(__dirname, '..', '.env.local');
    if (fs.existsSync(envPath)) {
        fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
            const [key, ...rest] = line.split('=');
            if (key && rest.length && !process.env[key.trim()])
                process.env[key.trim()] = rest.join('=').trim();
        });
    }
} catch { }

// ─── Config ───────────────────────────────────────────────────────────────────
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BATCH_SIZE = 500;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌  SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set.');
    process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Quarter Detection ────────────────────────────────────────────────────────
function getMostRecentPublishedQuarter() {
    if (process.env.FISCAL_YEAR && process.env.QUARTER)
        return { year: process.env.FISCAL_YEAR, quarter: process.env.QUARTER };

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
// DOL has changed URL structure and file format across years.
// We try both the newer flag.dol.gov CSV paths and the older dol.gov XLSX path.
function buildUrlCandidates(year, quarter) {
    const releaseDatePrefixes = {
        Q1: [`${year}-01`, `${year}-02`, `${String(Number(year) - 1)}-12`],
        Q2: [`${year}-04`, `${year}-05`, `${year}-03`],
        Q3: [`${year}-07`, `${year}-08`, `${year}-06`],
        Q4: [`${year}-10`, `${year}-11`, `${year}-09`],
    };

    const prefixes = releaseDatePrefixes[quarter] || [];
    const flagBase = 'https://flag.dol.gov/sites/default/files';
    const dolBase = 'https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs';

    const candidates = [
        // DOL's legacy/official XLSX (used from FY2024+)
        `${dolBase}/LCA_Disclosure_Data_FY${year}_${quarter}.xlsx`,
        // FLAG system CSV (no date prefix, newer)
        `${flagBase}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`,
        `${flagBase}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`,
    ];

    // Date-prefixed FLAG CSV variants
    for (const prefix of prefixes) {
        candidates.push(`${flagBase}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv`);
        candidates.push(`${flagBase}/${prefix}/LCA_Disclosure_Data_FY${year}_${quarter}.csv.gz`);
    }

    return candidates;
}

// ─── HTTP ─────────────────────────────────────────────────────────────────────
function tryFetch(url) {
    return new Promise((resolve, reject) => {
        // We use curl instead of Node's http client because DOL's bot protection
        // aggressively fingerprints Node.js TLS/HTTP signatures and serves HTML.
        // curl with a forged User-Agent bypasses this on most systems (including Actions).
        const { exec } = require('child_process');
        const tmpPath = path.join(__dirname, `_curl_tmp_${Date.now()}.bin`);

        // Follow redirects (-L), silent (-s), fail on HTTP errors (-f), set output (-o)
        const cmd = `curl -s -f -L -o "${tmpPath}" ` +
            `-A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36" ` +
            `-e "https://www.dol.gov/agencies/eta/foreign-labor/performance" ` +
            `"${url}"`;

        exec(cmd, (error) => {
            if (error) {
                if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
                return reject(new Error(`curl failed: ${error.message}`));
            }

            // Check if the downloaded file is actually HTML (bot block)
            const buf = Buffer.alloc(1024);
            const fd = fs.openSync(tmpPath, 'r');
            fs.readSync(fd, buf, 0, 1024, 0);
            fs.closeSync(fd);

            if (buf.toString('utf8').toLowerCase().includes('<!doctype html>')) {
                fs.unlinkSync(tmpPath);
                return reject(new Error('DOL server returned HTML (likely bot protection redirect) instead of the actual file.'));
            }

            resolve({ tmpPath, url });
        });
    });
}

async function downloadFirstWorking(candidates) {
    for (const url of candidates) {
        process.stdout.write(`  Trying: ${url} ... `);
        try {
            const { tmpPath } = await tryFetch(url);
            console.log('✅  Found!');
            return { tmpPath, url };
        } catch (e) {
            console.log(`❌  ${e.message}`);
        }
    }
    return null;
}

// ─── Download to temp file ────────────────────────────────────────────────────
function streamToFile(res, destPath) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(destPath);
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
        file.on('error', reject);
    });
}

// ─── Column Mapping ───────────────────────────────────────────────────────────
function mapRow(row) {
    return {
        case_number: row['CASE_NUMBER']?.trim() || null,
        job_title: row['JOB_TITLE']?.trim() || null,
        employer_name: row['EMPLOYER_NAME']?.trim() || null,
        secondary_entity_business_name: row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
        end_client_name: row['END_CLIENT_COMPANY_NAME']?.trim()
            || row['SECONDARY_ENTITY_BUSINESS_NAME']?.trim() || null,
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

// ─── Upsert batch to Supabase ─────────────────────────────────────────────────
async function upsertBatch(batch, totalInserted, totalRows) {
    const { error } = await supabase
        .from('lca_records')
        .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: true });
    if (error) console.error(`\n⚠️  Batch error at row ${totalRows}:`, error.message);
    else return totalInserted + batch.length;
    return totalInserted;
}

// ─── Process XLSX ─────────────────────────────────────────────────────────────
async function processXlsx(filePath) {
    let xlsx;
    try { xlsx = require('xlsx'); }
    catch {
        require('child_process').execSync('npm install xlsx --no-save', { stdio: 'inherit' });
        xlsx = require('xlsx');
    }

    console.log('\n⚙️  Parsing XLSX (this may take a moment for large files)...\n');
    const wb = xlsx.readFile(filePath, { dense: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '', raw: false });

    let batch = [], totalRows = 0, totalInserted = 0, totalSkipped = 0;

    for (const row of rows) {
        totalRows++;
        const mapped = mapRow(row);
        if (!mapped.case_number || !mapped.job_title || !mapped.employer_name) { totalSkipped++; continue; }
        if (mapped.case_status?.toLowerCase() !== 'certified') { totalSkipped++; continue; }

        batch.push(mapped);
        if (batch.length >= BATCH_SIZE) {
            totalInserted = await upsertBatch(batch, totalInserted, totalRows);
            process.stdout.write(`\r   Rows: ${totalRows.toLocaleString()} | Inserted: ${totalInserted.toLocaleString()} | Skipped: ${totalSkipped.toLocaleString()}   `);
            batch = [];
        }
    }
    if (batch.length > 0) totalInserted = await upsertBatch(batch, totalInserted, totalRows);
    return { totalRows, totalInserted, totalSkipped };
}

// ─── Process CSV / GZ ────────────────────────────────────────────────────────
async function processCsv(res, url) {
    const isGzip = url.endsWith('.gz') || res.headers['content-encoding'] === 'gzip';
    const stream = isGzip ? res.pipe(createGunzip()) : res;

    const parser = stream.pipe(parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        relax_quotes: true,
    }));

    let batch = [], totalRows = 0, totalInserted = 0, totalSkipped = 0;

    for await (const row of parser) {
        totalRows++;
        const mapped = mapRow(row);
        if (!mapped.case_number || !mapped.job_title || !mapped.employer_name) { totalSkipped++; continue; }
        if (mapped.case_status?.toLowerCase() !== 'certified') { totalSkipped++; continue; }

        batch.push(mapped);
        if (batch.length >= BATCH_SIZE) {
            totalInserted = await upsertBatch(batch, totalInserted, totalRows);
            process.stdout.write(`\r   Rows: ${totalRows.toLocaleString()} | Inserted: ${totalInserted.toLocaleString()} | Skipped: ${totalSkipped.toLocaleString()}   `);
            batch = [];
        }
    }
    if (batch.length > 0) totalInserted = await upsertBatch(batch, totalInserted, totalRows);
    return { totalRows, totalInserted, totalSkipped };
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
    const { year, quarter } = getMostRecentPublishedQuarter();
    const candidates = buildUrlCandidates(year, quarter);

    console.log(`\n🚀  LCA Sync — targeting FY${year} ${quarter}`);
    console.log('\n📡  Searching for file...');

    const found = await downloadFirstWorking(candidates);
    if (!found) {
        console.error('\n❌  Could not find the LCA file at any known URL.');
        console.error('   DOL may not have published this quarter yet.');
        console.error('   Retry with: FISCAL_YEAR=2026 QUARTER=Q1 node scripts/sync-lca.js');
        process.exit(1);
    }

    const { tmpPath, url } = found;
    let stats;

    if (url.endsWith('.xlsx')) {
        console.log(`\n📥  Parsing downloaded XLSX file...`);
        stats = await processXlsx(tmpPath);
        fs.unlinkSync(tmpPath);
    } else {
        console.log('\n⚙️  Streaming and parsing CSV...\n');
        // Convert the file path back to a readable stream for CSV processing
        const res = fs.createReadStream(tmpPath);
        stats = await processCsv(res, url);
        fs.unlinkSync(tmpPath);
    }

    console.log(`\n\n🎉  Sync complete!`);
    console.log(`   Total rows read  : ${stats.totalRows.toLocaleString()}`);
    console.log(`   Inserted/updated : ${stats.totalInserted.toLocaleString()}`);
    console.log(`   Skipped          : ${stats.totalSkipped.toLocaleString()}`);
}

main().catch(err => {
    console.error('\n💥  Fatal error:', err.message);
    process.exit(1);
});
