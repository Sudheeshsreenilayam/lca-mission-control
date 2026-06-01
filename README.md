# LCA Mission Control

LCA Mission Control (live at **opt-engine.vercel.app**) is a powerful web application designed for F-1 visa holders on OPT/STEM-OPT. It solves the "ATS black box" problem by surfacing Department of Labor Labor Condition Application (LCA) data. Instead of blindly applying through job boards, students can find hiring managers who have explicitly sponsored their target role recently, allowing them to contact points of contact directly using DOL-verified contact details.

## 🚀 Key Features

* **The Data Engine:** High-performance search and filtering across Department of Labor LCA Disclosure Data (FY2022–FY2026 Q1).
* **Direct Outreach:** One-click pre-filled email to the DOL-verified Point of Contact (`poc_email`), and Google Search shortcut scoped to the past year for employers.
* **Sponsor Scorecard Badges:** 
  * **Volume Sponsor:** High-Volume (>500 filings), Active (50–500 filings), or Small (<50 filings).
  * **Cap-Exempt Badge:** Green "No Lottery Required" badge calculated securely by dominant NAICS sector codes (61, 62, 92) to filter out universities, non-profits, or government research facilities.
  * **Lottery Odds:** Wage-weighted FY2027 lottery probability (Wage Levels 1-4 mapped to probability odds).
* **Staffing Agency Transparency Graph:** Visualization of staffing agency to end-client placements ("Who's hiring at X?").
* **OPT Survival Bar:** Visa timeline tracker (OPT vs. STEM OPT) with reminders, EAD expiration indicators, and unemployment limit alerts.
* **Salary Check:** Wage benchmarking calculator comparing offer salary with the DOL prevailing wage.
* **Outreach CRM:** Save LCA records and maintain outreach notes (for authenticated admin/users).

---

## 🛠️ Technical Stack

* **Frontend:** Next.js 15 (App Router), React, Tailwind CSS, shadcn/ui, Framer Motion
* **Backend & Database:** Supabase (PostgreSQL with Row Level Security)
* **Auth:** Supabase Auth
* **Deployment:** Vercel (auto-deploys from GitHub `main` branch)
* **Data Ingestion:** DOL LCA Disclosure Data parsed from compressed CSVs (`.csv.gz`)

---

## 💻 Getting Started & Local Development

### 1. Prerequisites
Ensure you have the following installed:
* [Node.js](https://nodejs.org/) (v18.x or later)
* [npm](https://www.npmjs.com/) or [yarn](https://yarnpkg.com/) or [pnpm](https://pnpm.io/)
* [Supabase CLI](https://supabase.com/docs/guides/cli) (optional, for local DB development)

### 2. Environment Variables
Create a `.env.local` file in the root directory and add your Supabase credentials:
```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

### 3. Installation
Install the project dependencies:
```bash
npm install
```

### 4. Running the Development Server
Start the Next.js dev server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### 5. Build and Test
To build the application for production:
```bash
npm run build
```
To run linting checks:
```bash
npm run lint
```

---

## 🔒 Security & Git Best Practices

* **Environment Variables:** Never commit `.env` or `.env.local` files to Git. They are explicitly ignored in `.gitignore`.
* **API Keys & Credentials:** Ensure no raw service keys or private connection strings are hardcoded in the codebase.
* **Branch Protection:** Keep the `main` branch protected. Always create a feature branch (e.g., `feature/your-feature`) and open a Pull Request for changes.
