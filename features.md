# LCA Mission Control - Feature Documentation & Architecture State

## 1. Project Overview
"LCA Mission Control" is a focused, high-speed telemetry dashboard designed explicitly for international students (F-1 visa holders on OPT/STEM-OPT). It solves the "black box" problem of ATS (Applicant Tracking Systems) by surfacing Department of Labor Labor Condition Application (LCA) data. Instead of blindly applying on job boards, candidates use this tool to find hiring managers and recruiters who have explicitly sponsored their target role, in their target city, in the recent past.

## 2. Technical Stack
- **Frontend Layer:** Next.js 15 (App Router), React, Tailwind CSS, shadcn/ui, Framer Motion (for polished, premium "Mission Control" animations).
- **Backend & Database:** Supabase (PostgreSQL).
- **Security:** Supabase Auth with Row Level Security (RLS) and manual Admin whitelisting.
- **Data Source:** Department of Labor LCA Disclosure Data (FY2022 - FY2025).

---

## 3. Core Modules & Feature Breakdown

### A. The Data Engine & Telemetry
At the core of the application is a massive database of LCA records. 
- **Server-Side Ingestion:** Data is parsed from compressed CSVs (`.csv.gz`) provided by the IT Contractors Union repository and seeded into Supabase.
- **Entity Normalization:** The system distinguishes between the direct sponsoring `employer_name` and the `secondary_entity_business_name` (the End Client), allowing users to see exactly where the contractor is actually placed (e.g., Employed by "TechSolutions", working at "Apple").

### B. Authentication & Access Control (The "AuthWall")
Designed as a private tool, it features aggressive gating mechanisms.
- **Whitelisted Access:** Even if a user signs up via Supabase Auth, they are presented with an `AuthWall` blocking access to the telemetry data until a database Administrator toggles their `is_whitelisted` boolean to `TRUE`.
- **Row Level Security (RLS):** Policies ensure that users can only view standard LCA records if whitelisted, and can only `INSERT`, `SELECT`, `UPDATE`, or `DELETE` their own saved CRM leads based on their `auth.uid()`.

### C. Direct-to-Manager Search Engine (`LCATable`)
The primary interface for executing data lookups.
- **Real-Time Debounced Search:** Performs `ILIKE` pattern matching across `job_title`, `employer_name`, and `end_client_name` simultaneously.
- **Advanced Filtering:** Users can restrict queries by standard U.S. states (`worksite_state`) and Visa Classes (e.g., H-1B, E-3 Australian, H-1B1).
- **Priority Sorting:** Queries automatically force a descending sort by `decision_date`, guaranteeing the absolute most recent, certified LCAs surface first.

### D. Deep-Link Sourcing & Routing
Instead of just displaying data, the table provides immediate action vectors:
- **One-Click Email Outreach:** Generates a pre-filled `mailto:` trigger utilizing the Department of Labor verified Point of Contact (`poc_email`). The email subject and body dynamically inject the specific job title, location, and employer name.
- **Dynamic Career Site Search:** Since DOL data does not mandate corporate URLs, hovering over an employer reveals an external link. Clicking it dynamically maps a Google Search: `https://www.google.com/search?q={Employer_Name} "{Job_Title}" careers or jobs&tbs=qdr:y,sbd:1`. This restricts the search to the past year (`qdr:y`) and forces Google to sort by Newest (`sbd:1`), bypassing SEO junk to find the actual job posting.

### E. H1-B Sponsor Scorecards
A dynamic evaluation tool running securely over the search results.
- **Volume Calculation:** When search results are returned, the system grabs the unique employers in the payload and triggers localized aggregate counts (`count: 'exact', head: true`) against the entire database.
- **Visual Badging:** Employers are automatically tagged based on their historic filing frequency:
    - **Rare Sponsor:** <= 50 filings.
    - **Active Sponsor:** > 50 filings.
    - **Volume Sponsor:** > 500 filings.
- *Utility:* Helps international students instantly gauge the risk profile of applying to a specific company. 

### F. Outreach CRM (Saved Leads Panel)
A persistent sliding drawer system to track applications.
- **Relational Bookmarking:** Users click "Save" on any LCA record, creating a junction record bridging their `auth.uid()` and the LCA's `case_number`.
- **Workflow Notes:** Inside the CRM panel, users can append and save rich text notes outlining their outreach status (`e.g., "Emailed hiring manager on Tuesday, awaiting response."`).
- **Immediate Drafts:** The CRM retains the one-click email draft capability natively within the drawer.

### G. Interactive Compliance Widgets
Dashboard widgets designed around the acute pain points of OPT visa compliance.
- **The OPT Engine (Clock):** 
    - Takes `EAD Start Date` and `Days Accrued Unemployed`.
    - Automatically calculates the remaining buffer out of the strict 90-day unemployment limit against the standard 365-day timeline.
    - Explicitly calculates and outputs the exact date the 24-month STEM Extension window opens (90 days prior to expiration).
    - Status changes visually (glowing red) when critical deadlines approach.
- **Wage Benchmarker:**
    - A slide-out calculator allowing students to input an expected offer salary.
    - Compares the offer against the exact `prevailing_wage` mandated by the specific LCA case they are viewing. 
    - Educates the user on whether the employer meets the legal DOL requirement to sponsor the role.

---

## 4. Intent for Future Ideation
This document is designed to provide complete context of the current state of LCA Mission Control. 

The immediate next goals focus on **"Phase 5: The Magic Bridge"**—exploring how we can bridge this read-only dashboard into an active, automated agent. Ideas previously discussed include utilizing a local listener script connected to Supabase to trigger a local browser-automation agent capable of checking the Department of Labor FLAG portal directly, or auto-filling standard workday applications based on the stored data.
