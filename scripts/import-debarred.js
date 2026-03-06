/**
 * import-debarred.js — ONE-TIME import of DOL H-1B Debarment & Willful Violator lists.
 * Run: node scripts/import-debarred.js
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// Load .env.local
try {
    const envPath = path.join(__dirname, '..', '.env.local');
    if (fs.existsSync(envPath)) {
        fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
            const [key, ...rest] = line.split('=');
            if (key && rest.length) process.env[key.trim()] = rest.join('=').trim();
        });
    }
} catch { }

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('❌ Missing Supabase env vars.'); process.exit(1); }

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const DEBARMENT_URL = 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BDebarmentList.xls';
const WILLFUL_URL = 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BWillfulViolatorList.xls';

function downloadFile(url, destPath) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(destPath);
        https.get(url, res => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                file.close();
                return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
            }
            if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
            res.pipe(file);
            file.on('finish', () => file.close(resolve));
        }).on('error', reject);
    });
}

function parseXls(filePath) {
    const xlsx = require('xlsx');
    const wb = xlsx.readFile(filePath);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rawRows = xlsx.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });

    // Find header row: must have a cell that equals exactly "Employer Name"
    let headerRowIndex = 0;
    for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
        const row = rawRows[i];
        const hasExactEmployerName = row.some(cell =>
            String(cell).trim().toLowerCase() === 'employer name'
        );
        if (hasExactEmployerName) { headerRowIndex = i; break; }
    }

    const headers = rawRows[headerRowIndex].map(h => String(h).trim());
    console.log(`  Headers at row ${headerRowIndex}: ${JSON.stringify(headers)}`);

    return rawRows.slice(headerRowIndex + 1)
        .filter(row => row.some(c => c !== ''))
        .map(row => {
            const obj = {};
            headers.forEach((h, i) => { obj[h] = String(row[i] || '').trim(); });
            return obj;
        });
}

function parseEndDate(str) {
    const m = String(str || '').match(/to\s+(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/i);
    if (!m) return null;
    return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

async function importDebarredList() {
    const tmp = path.join(__dirname, `_debar_${Date.now()}.xls`);
    console.log('\n📥 Downloading H-1B Debarment List...');
    await downloadFile(DEBARMENT_URL, tmp);
    console.log('  ✅ Downloaded');

    const rows = parseXls(tmp);
    fs.unlinkSync(tmp);
    console.log(`  Rows parsed: ${rows.length}`);

    const records = rows.map(r => ({
        employer_name: (r['Employer Name'] || '').trim().toUpperCase(),
        debarment_end_date: parseEndDate(r['Debarment Period'] || ''),
        reason: 'H-1B Debarment',
        is_debarred: true,
    })).filter(r => r.employer_name);

    console.log(`  Valid records: ${records.length}`);
    if (records.length === 0) { console.log('  ⚠️ No records found.'); return new Set(); }

    await supabase.from('debarred_employers').delete().eq('is_debarred', true);
    const { error } = await supabase.from('debarred_employers').insert(records);
    if (error) console.error('  ❌ Error:', error.message);
    else console.log(`  ✅ ${records.length} debarred employers imported`);

    return new Set(records.map(r => r.employer_name));
}

async function importWillfulViolators(debarredSet) {
    const tmp = path.join(__dirname, `_willful_${Date.now()}.xls`);
    console.log('\n📥 Downloading H-1B Willful Violator List...');
    await downloadFile(WILLFUL_URL, tmp);
    console.log('  ✅ Downloaded');

    const rows = parseXls(tmp);
    fs.unlinkSync(tmp);
    console.log(`  Rows parsed: ${rows.length}`);

    const records = rows.map(r => ({
        employer_name: (r['Employer Name'] || '').trim().toUpperCase(),
        debarment_end_date: null,
        reason: 'Willful Violator',
        is_debarred: false,
    })).filter(r => r.employer_name && !debarredSet.has(r.employer_name));

    console.log(`  New willful violators (not already debarred): ${records.length}`);
    if (records.length === 0) { console.log('  ℹ️  None to add.'); return; }

    await supabase.from('debarred_employers').delete().eq('reason', 'Willful Violator');
    const { error } = await supabase.from('debarred_employers').insert(records);
    if (error) console.error('  ❌ Error:', error.message);
    else console.log(`  ✅ ${records.length} willful violators imported`);
}

async function main() {
    try { require('xlsx'); } catch {
        require('child_process').execSync('npm install xlsx --no-save', { stdio: 'inherit' });
    }
    console.log('\n🚀 DOL Trust Data Import\n');
    const debarredSet = await importDebarredList();
    await importWillfulViolators(debarredSet);
    console.log('\n🎉 Done!\n');
}

main().catch(err => { console.error('\n💥 Fatal:', err.message); process.exit(1); });
