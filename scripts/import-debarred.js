/**
 * import-debarred.js
 *
 * ONE-TIME script to download and import the DOL WHD
 * H-1B Debarment and Willful Violator lists into Supabase.
 *
 * Run once after creating the debarred_employers table:
 *   node scripts/import-debarred.js
 *
 * ENV VARS required (same as sync-lca.js):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// Load env vars from .env.local if running locally
try {
    const envPath = path.join(__dirname, '..', '.env.local');
    if (fs.existsSync(envPath)) {
        const envContent = fs.readFileSync(envPath, 'utf8');
        envContent.split('\n').forEach(line => {
            const [key, ...rest] = line.split('=');
            if (key && rest.length) process.env[key.trim()] = rest.join('=').trim();
        });
    }
} catch { }

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// DOL WHD Official URLs
const DEBARMENT_URL = 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BDebarmentList.xls';
const WILLFUL_VIOLATOR_URL = 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BWillfulViolatorList.xls';

function downloadFile(url, destPath) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(destPath);
        https.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                file.close();
                return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
            }
            if (res.statusCode !== 200) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            res.pipe(file);
            file.on('finish', () => file.close(resolve));
        }).on('error', (err) => {
            fs.unlink(destPath, () => { });
            reject(err);
        });
    });
}

async function parseXls(filePath) {
    // Try to require xlsx; install it on the fly if missing
    let xlsx;
    try {
        xlsx = require('xlsx');
    } catch {
        console.log('  Installing xlsx parser...');
        require('child_process').execSync('npm install xlsx --no-save', { stdio: 'inherit' });
        xlsx = require('xlsx');
    }
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    return xlsx.utils.sheet_to_json(sheet, { defval: '' });
}

function parseDebarmentPeriod(periodStr) {
    // e.g. "5/31/2024 to 5/30/2026"
    if (!periodStr) return null;
    const match = String(periodStr).match(/to\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
    if (!match) return null;
    const parts = match[1].split('/');
    return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
}

async function importDebarredList() {
    const tmpPath = path.join(__dirname, 'H1BDebarmentList.xls');
    console.log('\n📥 Downloading H-1B Debarment List...');
    await downloadFile(DEBARMENT_URL, tmpPath);
    console.log('  ✅ Downloaded');

    const rows = await parseXls(tmpPath);
    fs.unlinkSync(tmpPath);

    const records = rows
        .filter(r => r['Employer Name'] || r['EMPLOYER NAME'])
        .map(r => ({
            employer_name: (r['Employer Name'] || r['EMPLOYER NAME'] || '').trim().toUpperCase(),
            debarment_end_date: parseDebarmentPeriod(r['Debarment Period'] || r['DEBARMENT PERIOD'] || ''),
            reason: 'H-1B Debarment',
            is_debarred: true,
        }))
        .filter(r => r.employer_name);

    console.log(`  Importing ${records.length} debarred employers...`);
    const { error } = await supabase.from('debarred_employers').upsert(records, { onConflict: 'employer_name' });
    if (error) console.error('  ❌ Error:', error.message);
    else console.log(`  ✅ ${records.length} records imported`);
}

async function importWillfulViolators() {
    const tmpPath = path.join(__dirname, 'H1BWillfulViolatorList.xls');
    console.log('\n📥 Downloading H-1B Willful Violator List...');
    await downloadFile(WILLFUL_VIOLATOR_URL, tmpPath);
    console.log('  ✅ Downloaded');

    const rows = await parseXls(tmpPath);
    fs.unlinkSync(tmpPath);

    const existingDebarred = new Set(
        (await supabase.from('debarred_employers').select('employer_name')).data?.map(r => r.employer_name) || []
    );

    const records = rows
        .filter(r => r['Employer Name'] || r['EMPLOYER NAME'])
        .map(r => {
            const name = (r['Employer Name'] || r['EMPLOYER NAME'] || '').trim().toUpperCase();
            return {
                employer_name: name,
                debarment_end_date: null,
                reason: 'Willful Violator',
                is_debarred: existingDebarred.has(name), // only debarred if on debarment list too
            };
        })
        .filter(r => r.employer_name && !existingDebarred.has(r.employer_name)); // don't overwrite debarred records

    console.log(`  Importing ${records.length} willful violators (not already debarred)...`);
    if (records.length > 0) {
        const { error } = await supabase.from('debarred_employers').upsert(records, { onConflict: 'employer_name' });
        if (error) console.error('  ❌ Error:', error.message);
        else console.log(`  ✅ ${records.length} records imported`);
    } else {
        console.log('  ℹ️  All willful violators are already in the debarred list.');
    }
}

async function main() {
    console.log('\n🚀 DOL Trust Data Import\n');
    await importDebarredList();
    await importWillfulViolators();
    console.log('\n🎉 Import complete! Your debarred_employers table is now populated.\n');
}

main().catch(err => {
    console.error('\n💥 Fatal:', err.message);
    process.exit(1);
});
