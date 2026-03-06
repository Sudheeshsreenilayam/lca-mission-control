/**
 * debug-xls-columns.js
 * Prints the actual column names from the DOL debarment XLS files.
 * Run: node scripts/debug-xls-columns.js
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const URLS = [
    { name: 'Debarment List', url: 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BDebarmentList.xls' },
    { name: 'Willful Violator List', url: 'https://www.dol.gov/sites/dolgov/files/WHD/legacy/files/H1BWillfulViolatorList.xls' },
];

function downloadFile(url, destPath) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(destPath);
        https.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                file.close();
                return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
            }
            res.pipe(file);
            file.on('finish', () => file.close(resolve));
        }).on('error', reject);
    });
}

async function main() {
    const xlsx = require('xlsx');

    for (const { name, url } of URLS) {
        const destPath = path.join(__dirname, `debug_${Date.now()}.xls`);
        console.log(`\n📥 Downloading ${name}...`);
        await downloadFile(url, destPath);

        const wb = xlsx.readFile(destPath);
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = xlsx.utils.sheet_to_json(ws, { defval: '', raw: false });

        console.log(`\n  Sheet names: ${wb.SheetNames.join(', ')}`);
        console.log(`  Total rows: ${rows.length}`);
        if (rows.length > 0) {
            console.log(`  Column names: ${JSON.stringify(Object.keys(rows[0]))}`);
            console.log(`  First 3 rows:`);
            rows.slice(0, 3).forEach((r, i) => console.log(`    [${i}]`, JSON.stringify(r)));
        }

        fs.unlinkSync(destPath);
    }
}

main().catch(console.error);
