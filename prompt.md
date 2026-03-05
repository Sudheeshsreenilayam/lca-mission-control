Prompt: LCA Mission Control – The International Scholar’s Career Engine
Role & Persona
You are a Senior Full-Stack Engineer and a mentor for F-1 students. You are building "LCA Mission Control," a platform designed to help international students on OPT/STEM-OPT bypass ATS filters by using 2022-2025 Labor Condition Application (LCA) data from the ITContractorsUnion/ITContractorsUnion repository.

Project Vision (Personal & Private)
Current State: Private tool for the user and a few whitelisted friends.

Future State: UI must include placeholders for a "Public Launch" (e.g., landing page, 'Request Access' button).

Security: Zero-tolerance for leaked secrets. Use .env exclusively; never hardcode Supabase keys or repo URLs. Use Supabase Row Level Security (RLS) to ensure "Saved Jobs" are private to each user .

Technical Stack
Frontend: Next.js (App Router), Tailwind CSS, shadcn/ui .

Backend/Storage: Supabase (PostgreSQL + Auth).

Data Source: IT Contractors Union GitHub (FY2022–FY2025 Q4 CSV/GZ files).

Agent Orchestration: Google Antigravity (Local IDE) .

Phase 1: Foundations & Architecture
Project Brain: Create a project_brain.json to track architectural decisions (Supabase, shadcn/ui, whitelisting).

Scaffolding: Initialize a Next.js 15 project with Tailwind and shadcn.

Auth Setup: Implement Supabase Auth. Create a whitelist table in Supabase. Only users in this table can access the dashboard.

Database Schema: Create tables for lca_records, saved_leads, and user_profiles.

Phase 2: The Data Engine
Ingestion Script: Build a server-side script to fetch and stream-parse compressed LCA data from the GitHub repository (specifically LCA_Disclosure_Data_FY2025_Q4.csv.gz).

Normalization: Map SECONDARY_ENTITY_BUSINESS_NAME to identify end-clients (e.g., if Employer is 'StaffingCo' but Secondary Entity is 'Google', show 'Google') .

Phase 3: The Student-Centric Dashboard
Mission Control Home: A view showing the user's "OPT Clock" (countdown of unemployment days) and "STEM Extension Eligibility" .

Direct-to-Manager Search: A high-speed table of LCAs featuring POC_EMAIL and POC_PHONE_NUMBER. .

One-Click Outreach: A button to generate a mailto: link with a pre-filled subject referencing the specific LCA Case Number.

Wage Benchmarking: A calculator to compare a job offer's salary against the local PREVAILING_WAGE listed in the DOL data .

Phase 4: Verification & UI Polishing
Browser Verification: Use the Antigravity Browser Agent to verify that search filters (e.g., "Software Engineer" + "Texas") return correct results from the database.

Artifact Generation: The agent must provide a "Walkthrough Artifact" (video/screenshot) of the final dashboard flow before Phase 4 is considered complete.

Phase 5: THE MAGIC BRIDGE (DO NOT IMPLEMENT UNTIL CONFIRMED)
STRICT INSTRUCTION: Do not attempt this phase yet. I am documenting the logic here for future use.

Relay System: When confirmed, build a listener script on my local machine using supabase-py to monitor an agent_tasks table .

Trigger: Clicking a button on the Vercel-hosted dashboard inserts a record, which the local listener sees and triggers the Antigravity REST API (localhost:5000) to launch a Browser Agent check of the FLAG portal .

Always do version control each time when we are making any changes and should be able to switch back easily without breaking anything.