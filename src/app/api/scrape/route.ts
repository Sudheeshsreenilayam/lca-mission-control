import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import path from 'path';

export async function POST() {
    try {
        // Use generic 'python' command for environment compatibility
        // The cloud runner (GitHub Actions) is the primary engine, but we trigger this locally/manually if needed.
        const scriptPath = path.join(process.cwd(), 'scripts', 'job_scraper_v2.py');

        // Execute the scraper in single-run mode
        const command = `python "${scriptPath}" --single-run`;

        return new Promise((resolve) => {
            exec(command, (error, stdout, stderr) => {
                if (error) {
                    console.error(`exec error: ${error}`);
                    // Fallback to 'python3' if 'python' fails (common in Linux/Vercel)
                    exec(`python3 "${scriptPath}" --single-run`, (error3, stdout3, stderr3) => {
                        if (error3) {
                            console.error(`exec error (python3): ${error3}`);
                            resolve(NextResponse.json({ success: false, error: error3.message }, { status: 500 }));
                            return;
                        }
                        console.log(`stdout: ${stdout3}`);
                        resolve(NextResponse.json({ success: true, message: 'Scraping cycle completed using python3' }));
                    });
                    return;
                }

                console.log(`stdout: ${stdout}`);
                if (stderr) console.error(`stderr: ${stderr}`);

                resolve(NextResponse.json({ success: true, message: 'Scraping cycle completed' }));
            });
        });

    } catch (error: any) {
        console.error('API Error:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
