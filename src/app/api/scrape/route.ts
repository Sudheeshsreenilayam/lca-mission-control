import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import path from 'path';

export async function POST() {
    try {
        const githubToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
        const repoOwner = "sudheeshsreenilayam";
        const repoName = "lca-mission-control";
        const workflowId = "scrape-jobs-v2.yml";

        if (githubToken) {
            console.log("Triggering GitHub Action for scraping...");
            const response = await fetch(
                `https://api.github.com/repos/${repoOwner}/${repoName}/actions/workflows/${workflowId}/dispatches`,
                {
                    method: 'POST',
                    headers: {
                        'Accept': 'application/vnd.github+json',
                        'Authorization': `Bearer ${githubToken}`,
                        'X-GitHub-Api-Version': '2022-11-28',
                    },
                    body: JSON.stringify({
                        ref: 'main', // or the default branch
                    }),
                }
            );

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(`GitHub API error: ${JSON.stringify(errorData)}`);
            }

            return NextResponse.json({ 
                success: true, 
                message: 'GitHub Action triggered successfully. Scraper is now running in the background.' 
            });
        }

        // Fallback to local execution if no GitHub token (useful for local dev)
        console.log("No GITHUB_TOKEN found, falling back to local execution...");
        const scriptPath = path.join(process.cwd(), 'scripts', 'job_scraper_v2.py');
        const command = `python "${scriptPath}" --single-run`;

        return new Promise((resolve) => {
            exec(command, (error, stdout, stderr) => {
                if (error) {
                    console.error(`exec error: ${error}`);
                    exec(`python3 "${scriptPath}" --single-run`, (error3, stdout3, stderr3) => {
                        if (error3) {
                            resolve(NextResponse.json({ success: false, error: 'Local execution failed and no GITHUB_TOKEN provided.' }, { status: 500 }));
                            return;
                        }
                        resolve(NextResponse.json({ success: true, message: 'Scraping cycle completed using local python3 fallback' }));
                    });
                    return;
                }
                resolve(NextResponse.json({ success: true, message: 'Scraping cycle completed locally' }));
            });
        });

    } catch (error: any) {
        console.error('API Error:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
