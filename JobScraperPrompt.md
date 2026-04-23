Mission: Real-Time Job Intelligence (Local -> Supabase)
Objective
Build a local Python-based discovery engine that identifies open job listings and cross-references them with our existing Supabase sponsorship data to surface "High Probability" leads for international students.

Data Constraints
No Redundant Downloads: Do not re-download USCIS H-1B Hub or E-Verify lists. Use the data already stored in the Supabase lca_records and trust_registry tables for enrichment.

Zero Cost: Use direct public JSON endpoints for ATS platforms to avoid Apify/Browser-as-a-Service costs.

Task 1: The Local Discovery Engine (Python)
Token Discovery: Create a script that uses Google Search Dorks (site:boards.greenhouse.io, site:jobs.lever.co) to build a list of 500+ tech company board tokens.

API Fetcher: Build a lightweight fetcher that iterates through tokens and calls:

Greenhouse: https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true.

Lever: https://api.lever.co/v0/postings/{token}.

Intelligence Matcher: For every job found, query the local Supabase instance to:

Check if the company name appears in our lca_records with high approval history.

Verify E-Verify status from our trust_registry.

Calculate Sponsorship Probability based on JOB_TITLE and WORKSITE_CITY.

Upsert to Cloud: Push unique records to a new Supabase table realtime_job_leads.

Task 2: The "Leads" UI (Next.js)
New Tab: Create a "Live Leads" tab in the main dashboard.

Lead Cards: Display open jobs with a high-density "Analytics" view:

Sponsorship Match: A percentage score showing how well this company’s history matches the student’s role.

Wage Level Shield: If the listing mentions salary, show if it meets Level 3 or 4 thresholds for the weighted lottery.

Direct Link: Use the apply_url extracted from the JSON response for direct application.

Verification
Run the scraper locally and verify that it identifies at least 5 new listings from "Stripe" or "Airbnb" (Greenhouse users).

Confirm that the UI correctly labels a lead as "E-Verify Confirmed" based on existing database records.