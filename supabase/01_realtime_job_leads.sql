-- Create realtime_job_leads table
CREATE TABLE IF NOT EXISTS realtime_job_leads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_title TEXT NOT NULL,
  company_name TEXT NOT NULL,
  location TEXT,
  apply_url TEXT UNIQUE NOT NULL,
  sponsorship_match_score NUMERIC,
  meets_wage_level BOOLEAN DEFAULT FALSE,
  is_everify_confirmed BOOLEAN DEFAULT FALSE,
  posted_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Optimization: Text Search Indexes (GIN pg_trgm) for ILIKE queries if needed
CREATE INDEX IF NOT EXISTS idx_realtime_job_company_trgm ON realtime_job_leads USING gin (company_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_realtime_job_title_trgm ON realtime_job_leads USING gin (job_title gin_trgm_ops);

-- Enable RLS for realtime_job_leads
ALTER TABLE realtime_job_leads ENABLE ROW LEVEL SECURITY;

-- Service role has full access
CREATE POLICY "Service role can perform all actions on realtime_job_leads." 
  ON realtime_job_leads FOR ALL 
  USING (true)
  WITH CHECK (true);

-- Whitelisted users can view realtime job leads.
CREATE POLICY "Whitelisted users can view realtime job leads." 
  ON realtime_job_leads FOR SELECT 
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE user_profiles.id = auth.uid() 
      AND user_profiles.is_whitelisted = TRUE
    )
  );

-- Allow anonymous selects for local testing purposes if needed (since user wants 0 intervention testing locally)
-- Note: Revert this in production if unauthenticated read access is not desired.
CREATE POLICY "Allow public read access for local testing" 
  ON realtime_job_leads FOR SELECT 
  USING (true);
