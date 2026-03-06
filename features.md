# LCA Mission Control — Feature Documentation & Architecture State

## 1. Project Overview
This tool (live at **opt-engine.vercel.app**) is built for F-1 visa holders on OPT/STEM-OPT. It solves the "ATS black box" problem by surfacing Department of Labor Labor Condition Application (LCA) data. Instead of blindly applying through job boards, students find hiring managers who have explicitly sponsored their target role recently — and contact them directly using the DOL-verified Point of Contact email and phone.

**Key differentiator:** No competitor (h1bgrader.com, myvisajobs.com, etc.) surfaces POC contact details, the staffing agency placement map, or per-job lottery odds. This is an active job search weapon, not a passive employer lookup.

---

## 2. Technical Stack
- **Frontend:** Next.js 15 (App Router), React, Tailwind CSS, shadcn/ui, Framer Motion.
- **Backend & Database:** Supabase (PostgreSQL with Row Level Security).
- **Auth:** Supabase Auth (optional — app is publicly accessible without login).
- **Deployment:** Vercel (auto-deploys from GitHub `main` branch).
- **Data Source:** Department of Labor LCA Disclosure Data (FY2022–FY2026 Q1).

---

## 3. Core Modules & Feature Breakdown

### A. The Data Engine
- **Server-Side Ingestion:** Data is parsed from compressed CSVs (`.csv.gz`) from the IT Contractors Union repository and seeded into Supabase.
- **Entity Normalization:** Distinguishes between `employer_name` (sponsoring entity) and `secondary_entity_business_name` (end client where worker is placed), exposing the staffing agency → end company relationship.

### B. Access Control
- **Public by default:** Anyone with the URL can browse and search LCA data without logging in. Supabase RLS allows `SELECT` on `lca_records` and `employer_metadata` for unauthenticated users.
- **Admin sign-in available:** Admins log in for privileged operations (Saved Leads CRM). Auth flow uses plain English — "Sign In", "Create Account", "Request Access", "Sign Out".

### C. Job Search Table (`LCATable`)
- **Debounced search:** 500ms debounced search across `job_title`, `employer_name`, and `end_client_name` utilizing Supabase PostgreSQL `pg_trgm` GIN indexes for lightning-fast `ILIKE` text matching on 1M+ rows without full table scans.
- **Filters:** U.S. state (`worksite_state`) and Visa Class (H-1B, E-3, H-1B1 Singapore/Chile).
- **Pagination:** Loads **200 records per page** (most recent certified LCAs first). A **"Load More (showing X jobs)"** button appends the next 200. Filter/search changes reset to page 0.
- **Sorting:** Descending by `decision_date` — freshest filings always first.

### D. Direct Outreach
- **One-Click Email:** Pre-filled `mailto:` using the DOL-verified `poc_email`, dynamically injecting job title, location, and employer name.
- **Career Site Search:** Clicking an employer opens a Google search scoped to the past year, sorted newest, bypassing SEO noise.

### E. Sponsor Scorecard Badges
Displayed inline on every job row:
- **High-Volume Sponsor (X LCAs):** >500 total filings.
- **Active Sponsor (X LCAs):** 50–500 filings.
- **Small Sponsor (X LCAs):** <50 filings.
- **No Lottery Required ✓** (green): Cap-exempt employer (universities, non-profits, government research). Calculated securely by identifying the employer's *dominant* NAICS sector code (61, 62, 92) across all filings, preventing IT consulting firms from being incorrectly flagged due to client placements.
- **Lottery Odds: XX%:** Wage-weighted FY2027 lottery probability. Wage levels 1–4 → 15.29% / 30.58% / 45.87% / 61.16%.

### F. Staffing Agency Transparency Graph ("Who's Hiring at X?")
- Queries up to 1,000 rows where `secondary_entity_business_name` matches the search term but `employer_name` is a distinct staffing agency.
- Groups by agency, counts placements, renders a horizontal bar chart of top 5.
- Exposes the staffing agency chains at major firms that only hire contractors through vendors.

### G. OPT Survival Bar (Visa Timeline Tracker)
- User selects: **🎓 OPT** (90-day unemployment limit) or **🔬 STEM OPT** (60-day limit — stricter).
- Inputs: EAD Start Date + Days Accrued Unemployed.
- Outputs: Days remaining before unemployment limit hits OR EAD expires (whichever is sooner).
- **OPT students:** Shows "📋 File STEM Extension by [date]" — 90 days before OPT expires.
- **STEM OPT students:** Shows "🎓 STEM OPT Active • 24-month extension".
- March H-1B registration window dynamic alert.
- 60-day grace period shown after EAD expiry.
- State saved in browser `localStorage` per device.

### H. Salary Check (Wage Benchmarker)
- Slide-out calculator: input job offer salary vs. DOL prevailing wage.
- Shows % above or below legal minimum — color-coded green/red.

### I. Outreach CRM (Saved Leads Panel)
- Authenticated users can "Save" any LCA record.
- Sliding drawer shows saved leads with rich text notes and one-click outreach.

---

## 4. Competitive Differentiation

| Feature | h1bgrader | myvisajobs | This App |
|---|---|---|---|
| Employer H-1B history | ✅ | ✅ | ✅ |
| **POC direct email/phone** | ❌ | ❌ | ✅ |
| **Staffing agency placement map** | ❌ | ❌ | ✅ |
| **Per-job lottery odds** | ❌ | ❌ | ✅ |
| **OPT compliance timeline** | ❌ | ❌ | ✅ |
| **One-click cold outreach** | ❌ | ❌ | ✅ |
| Cap-exempt (no lottery) filter | ❌ | Partial | ✅ |
| No login required | ❌ | ✅ | ✅ |

---

## 5. Deferred Features (Phase 5)

### E-Verify Status Badge
Goal: Badge for E-Verify enrolled employers (legally required for STEM OPT workers).
Status: Deferred — USCIS E-Verify CSV requires heavy fuzzy matching, out of scope for Phase 1.

### Live FLAG Portal Status Check ("Magic Bridge")
Goal: Verify if a specific LCA case number is still active on the DOL FLAG portal via browser automation.
Status: **DO NOT IMPLEMENT UNTIL CONFIRMED.** Requires a local Python `supabase-py` listener bridging the Vercel frontend to a local Antigravity browser agent.
