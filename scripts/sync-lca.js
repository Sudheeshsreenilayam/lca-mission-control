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
function tryFetch(url, redirects = 0) {
    return new Promise((resolve, reject) => {
        if (redirects > 5) return reject(new Error('Too many redirects'));
        const client = url.startsWith('https') ? https : http;
        const options = {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
                'Accept': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/octet-stream,*/*',
                'Accept-Language': 'en-US,en;q=0.9',
                'Referer': 'https://www.dol.gov/agencies/eta/foreign-labor/performance',
            }
        };
        client.get(url, options, res => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                console.log(`  ↪ Redirect → ${res.headers.location}`);
                return tryFetch(res.headers.location, redirects + 1).then(resolve).catch(reject);
            }
            if (res.statusCode === 200) {
                const contentType = res.headers['content-type'] || '';
                if (contentType.includes('text/html')) {
                    res.destroy();
                    return reject(new Error('DOL server returned HTML (likely bot protection redirect) instead of the actual file.'));
                }
                return resolve(res);
            }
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
            console.log('✅  Found!');
            return { res, url };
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
        poc_email: row['CONTACT_EMAIL']?.trim()
            || row['EMPLOYER_POC_EMAIL']?.trim() || null,
        poc_phone_number: row['CONTACT_PHONE_NUMBER']?.trim()
            || row['EMPLOYER_PHONE']?.trim() || null,
        willful_violator: (row['WILLFUL_VIOLATOR'] || 'N').trim().toUpperCase(),
    };
}

// ─── Upsert batch to Supabase ─────────────────────────────────────────────────
async function upsertBatch(batch, totalInserted, totalRows) {
    const { error } = await supabase
        .from('lca_records')
        .upsert(batch, { onConflict: 'case_number', ignoreDuplicates: false });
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

        const status = mapped.case_status?.toLowerCase();
        if (status !== 'certified' && status !== 'certified - withdrawn') { totalSkipped++; continue; }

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
    const isGzip = url.endsWith('.gz') || res?.headers?.['content-encoding'] === 'gzip';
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

        const status = mapped.case_status?.toLowerCase();
        if (status !== 'certified' && status !== 'certified - withdrawn') { totalSkipped++; continue; }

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
    // ─── Direct File Import Override ───
    const fileArgIndex = process.argv.indexOf('--file');
    if (fileArgIndex !== -1 && process.argv[fileArgIndex + 1]) {
        const filePath = path.resolve(process.argv[fileArgIndex + 1]);
        if (!fs.existsSync(filePath)) {
            console.error(`❌  File not found: ${filePath}`);
            process.exit(1);
        }

        console.log(`\n🚀  LCA Sync — direct local file import`);
        console.log(`📥  File: ${filePath}\n`);

        let stats;
        if (filePath.endsWith('.xlsx')) {
            stats = await processXlsx(filePath);
        } else {
            console.log('\n⚙️  Streaming and parsing CSV...\n');
            const res = fs.createReadStream(filePath);
            stats = await processCsv(res, 'local.csv');
        }

        console.log(`\n\n🎉  Sync complete!`);
        console.log(`   Total rows read  : ${stats.totalRows.toLocaleString()}`);
        console.log(`   Inserted/updated : ${stats.totalInserted.toLocaleString()}`);
        console.log(`   Skipped          : ${stats.totalSkipped.toLocaleString()}`);
        return;
    }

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

    const { res, url } = found;
    let stats;

    if (url.endsWith('.xlsx')) {
        // XLSX: buffer to temp file first, then parse
        const tmpPath = path.join(__dirname, `_lca_tmp_${Date.now()}.xlsx`);
        console.log(`\n📥  Downloading XLSX to temp file...`);
        await streamToFile(res, tmpPath);
        console.log(`   ✅  Downloaded`);
        stats = await processXlsx(tmpPath);
        fs.unlinkSync(tmpPath);
    } else {
        console.log('\n⚙️  Streaming and parsing CSV...\n');
        stats = await processCsv(res, url);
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
