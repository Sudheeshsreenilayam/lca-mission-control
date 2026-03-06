const ExcelJS = require('exceljs');
async function run() {
    console.log('Starting ExcelJS read...');
    const options = {
        sharedStrings: 'emit',
        hyperlinks: 'emit',
        worksheets: 'emit'
    };
    const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader('C:/Users/sudhi/Downloads/LCA_Disclosure_Data_FY2026_Q1.xlsx', options);
    for await (const worksheet of workbookReader) {
        console.log(`\nSheet: ${worksheet.name}`);
        let rowCount = 0;
        for await (const row of worksheet) {
            rowCount++;
            if (rowCount === 1) {
                console.log('Row 1 values:', row.values);
                break;
            }
        }
        break;
    }
}
run().catch(console.error);
