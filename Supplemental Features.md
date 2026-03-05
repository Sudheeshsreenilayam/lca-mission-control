Supplemental Feature Roadmap: The International Student Survival Engine

## 🟢 Implemented Features
*The following features have been successfully built and deployed into the Mission Control Dashboard.*

### 1. The "Green Channel" (Cap-Exempt) Filter
**[IMPLEMENTED]**
Goal: Identify employers (Universities, Non-profit Research, Gov) who bypass the H-1B Lottery and can sponsor year-round.
Data Source: Cross-referenced EMPLOYER_NAME from ITContractorsUnion data with the USCIS H-1B Employer Data Hub CSV.
Logic: If the employer had >0 Cap-Exempt approvals in the Hub, they are tagged with a "No Lottery Required ✓" badge in the UI.

### 2. Weighted Selection Probability Calculator
**[IMPLEMENTED]**
Goal: Inform users of their lottery odds based on the new FY 2027 wage-weighted rules.
Data Source: LCA field `PW_WAGE_LEVEL` (Levels 1-4).
UI: A "Lottery Odds: XX%" badge on every job lead. Wage tiers map to 15.29% / 30.58% / 45.87% / 61.16% probability.

### 3. OPT Survival Bar (Visa Timeline Tracker)
**[IMPLEMENTED]**
Goal: Eliminate compliance anxiety by tracking individual regulatory deadlines.
Features:
- User selects **OPT** (90-day unemployment limit) or **STEM OPT** (60-day limit) via clear two-button selector.
- March H-1B Registration Window dynamic alerts.
- 60-day Grace Period calculator based on EAD end date.
- "File STEM Extension by [date]" reminder for students on regular OPT who plan to extend.
- State persisted in browser `localStorage` per device.

### 4. Staffing Agency Transparency Graph ("Who's Hiring at X?")
**[IMPLEMENTED]**
Goal: Expose hidden sponsorship at major firms who exclusively hire H-1B workers through staffing vendors.
Logic: On search, queries up to 1,000 LCA rows where `SECONDARY_ENTITY_BUSINESS_NAME` matches the searched client but `EMPLOYER_NAME` is a distinct staffing agency. Groups results by agency and counts placements.
UI: Horizontal bar graph showing the top 5 agencies placing candidates at the searched company.

### 5. Pagination — Load More
**[IMPLEMENTED]**
Goal: Surface thousands of jobs rather than just 50.
Logic: Fetches 200 records per page using Supabase `.range()` offset. A "Load More (showing X jobs)" button appends the next 200 on click. Search and filter changes reset to page 0 automatically.

### 6. Public Access (No Login Required)
**[IMPLEMENTED]**
Goal: Allow anyone with the URL to browse and search LCA data without creating an account.
Implementation: Removed AuthWall from the main page. Updated Supabase RLS policies on `lca_records` and `employer_metadata` to allow unauthenticated reads using the anon key. Admin sign-in is still available for privileged operations.

### 7. Student-Friendly UI Language
**[IMPLEMENTED]**
Goal: Make every label immediately understandable to an F-1 student with no background in immigration law or LCA filings.
Changes: Renamed "Command Center" → "H-1B Job Finder", "Terminate Link" → "Sign Out", "Wage Benchmarker" → "Salary Check", "Delta Variance" → "Compared to Minimum Required", "Volume Sponsor" → "High-Volume Sponsor", "Green Channel (Cap-Exempt)" → "No Lottery Required ✓", "L4 Odds:" → "Lottery Odds:", and more.

---

## 🟡 Deferred / Skipped Features
*The following features were intentionally excluded from the current build scope.*

### E-Verify Status Badge
**[DEFERRED]**
Goal: Badge indicating employer is enrolled in E-Verify (required for STEM OPT students).
Reason for deferral: Cross-referencing the USCIS E-Verify Participant List requires heavy fuzzy matching and was explicitly skipped per user instruction for Phase 1.

### Live Status "Quick Check" & Phase 5 Relay
**[DEFERRED]**
Goal: Verify if a specific LCA Case Number is still active on the FLAG portal using browser automation.
Reason for deferral: Explicitly flagged in `prompt.md` as "Phase 5: THE MAGIC BRIDGE (DO NOT IMPLEMENT UNTIL CONFIRMED)". Requires a local Python `supabase-py` listener to bridge the Vercel frontend to a local Antigravity browser agent.

---

## 🔵 Competitive Differentiation
*How this tool differs from h1bgrader.com, myvisajobs.com, and similar sites.*

| Feature | h1bgrader | myvisajobs | This App |
|---|---|---|---|
| Employer H-1B history | ✅ | ✅ | ✅ |
| **POC direct email/phone from LCA** | ❌ | ❌ | ✅ |
| **Staffing agency placement map** | ❌ | ❌ | ✅ |
| **Lottery odds per job** | ❌ | ❌ | ✅ |
| **OPT compliance timeline** | ❌ | ❌ | ✅ |
| **One-click cold outreach email** | ❌ | ❌ | ✅ |
| Cap-exempt / no-lottery filter | ❌ | Partial | ✅ |

The core differentiator is the **Point of Contact (POC) email and phone number** surfaced directly from DOL LCA filings — allowing students to bypass ATS systems and reach hiring managers directly. No competitor surfaces this data in a usable format.
