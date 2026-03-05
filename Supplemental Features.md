Supplemental Feature Roadmap: The International Student Survival Engine

1. The "Green Channel" (Cap-Exempt) Filter

Goal: Identify employers (Universities, Non-profit Research, Gov) who bypass the H-1B Lottery and can sponsor year-round.

Data Source: Cross-reference EMPLOYER_NAME from ITContractorsUnion data with the USCIS H-1B Employer Data Hub CSV.

Logic: If the employer has >0 Cap-Exempt approvals in the Hub, mark as "Green Channel Eligible."

2. Weighted Selection Probability Calculator

Goal: Inform users of their lottery odds based on the new FY 2027 wage-weighted rules.

Data Source: LCA field PW_WAGE_LEVEL (Levels 1-4).

Calculation (LaTeX):

$$Probability = \begin{cases} 15.29\% & \text{Level 1} \\ 30.58\% & \text{Level 2} \\ 45.87\% & \text{Level 3} \\ 61.16\% & \text{Level 4} \end{cases}$$

UI: A "Lottery Confidence" badge on every job lead.

3. E-Verify Status Badge

Goal: Essential for STEM-OPT students who legally must work for E-Verify enrolled employers.

Data Source: Cross-reference with the official USCIS E-Verify Participant List (Public CSV).

UI: A blue "Verified E-Verify" checkmark next to the employer name.

4. Mission Control "Survival Bar"

Goal: Eliminate "compliance anxiety" by tracking individual regulatory deadlines.

Inputs: User enters their EAD Start Date and Degree Type (STEM vs Non-STEM).

Features:

90/150 day unemployment countdown.

March Registration Window alerts.

60-day Grace Period calculator.

5. Staffing-to-Direct Relationship Graph

Goal: Identify "hidden" sponsorship at major firms who hire through vendors.



Logic: Group rows where SECONDARY_ENTITY_BUSINESS_NAME matches a major firm (e.g., Apple) but EMPLOYER_NAME is a vendor.

Insight: "This vendor has placed 15 people at Apple in 2025."

6. Live Status "Quick Check" (Phase 5 Prep)

Goal: Save time by verifying if a quarterly lead is still active.

UI: A "Check if Live" button that triggers an Antigravity mission to verify the LCA Case Number on the FLAG portal.



