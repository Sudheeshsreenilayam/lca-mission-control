Supplemental Feature Roadmap: The International Student Survival Engine

## 🟢 Implemented Features
*The following features have been successfully built and deployed into the Mission Control Dashboard.*

### 1. The "Green Channel" (Cap-Exempt) Filter
**[IMPLEMENTED]**
Goal: Identify employers (Universities, Non-profit Research, Gov) who bypass the H-1B Lottery and can sponsor year-round.
Data Source: Cross-referenced EMPLOYER_NAME from ITContractorsUnion data with the USCIS H-1B Employer Data Hub CSV.
Logic: If the employer had >0 Cap-Exempt approvals in the Hub, they are tagged with a "Green Channel" badge in the UI.

### 2. Weighted Selection Probability Calculator
**[IMPLEMENTED]**
Goal: Inform users of their lottery odds based on the new FY 2027 wage-weighted rules.
Data Source: LCA field `PW_WAGE_LEVEL` (Levels 1-4).
UI: A "Lottery Confidence" badge outputs the probability directly on every job lead in the table based on the wage tier computation.

### 4. Mission Control "Survival Bar"
**[IMPLEMENTED]**
Goal: Eliminate "compliance anxiety" by tracking individual regulatory deadlines.
Features built directly into the UI dashboard widget:
- 90/150 day unemployment active countdown.
- March Registration Window dynamic alerts based on the current date.
- 60-day Grace Period calculator based on the end of the OPT or STEM window.
*(Note: Database persistence for unique users was deferred; state is currently managed locally for the primary Admin account).*

### 5. Staffing-to-Direct Relationship Graph
**[IMPLEMENTED]**
Goal: Identify "hidden" sponsorship at major firms who hire through vendors.
Logic: A React component that groups up to 1,000 recent rows where `SECONDARY_ENTITY_BUSINESS_NAME` matches a major firm (e.g., Apple) but `EMPLOYER_NAME` is a distinct vendor.
UI: A dynamic Recharts horizontal bar graph visualizing the top 5 vendors and their placement counts at the searched client.

---

## 🟡 Deferred / Skipped Features
*The following features were intentionally excluded from the current build scope based on user requested pivot or architectural limitations.*

### 3. E-Verify Status Badge (Skipped)
**[DEFERRED]**
Goal: Essential for STEM-OPT students who legally must work for E-Verify enrolled employers.
Reason for deferral: Explicitly skipped per user instruction (`"E-Verify Status Badge... Why are these out of scope? Can't we do it. Don't implement now. But tell me."`). Cross-referencing the massive, publicly formatted USCIS E-Verify CSV required too much fuzzy matching overhead for Phase 1. 

### 6. Live Status "Quick Check" & Phase 5 Relay (Skipped)
**[DEFERRED]**
Goal: Save time by verifying if a quarterly lead is still active on the FLAG portal using Antigravity browser automation.
Reason for deferral: Explicitly flagged in `prompt.md` as "Phase 5: THE MAGIC BRIDGE (DO NOT IMPLEMENT UNTIL CONFIRMED)". Implementing a python `supabase-py` listener on the local machine to trigger REST API automation drops outside the scope of the Next.js frontend build.



