-- Enable uuid generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create user_profiles table
CREATE TABLE user_profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  is_whitelisted BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for user_profiles
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own profile." ON user_profiles FOR SELECT USING (auth.uid() = id);

-- Create lca_records table
CREATE TABLE lca_records (
  case_number TEXT PRIMARY KEY,
  job_title TEXT NOT NULL,
  employer_name TEXT NOT NULL,
  secondary_entity_business_name TEXT,
  end_client_name TEXT,
  soc_title TEXT,
  worksite_city TEXT,
  worksite_state TEXT,
  prevailing_wage NUMERIC,
  wage_unit_of_pay TEXT,
  wage_rate_of_pay_from NUMERIC,
  wage_rate_of_pay_to NUMERIC,
  visa_class TEXT,
  case_status TEXT,
  decision_date DATE,
  poc_email TEXT,
  poc_phone_number TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Optimization: Text Search Indexes (GIN pg_trgm) for ILIKE queries
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_lca_job_title_trgm ON lca_records USING gin (job_title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_lca_employer_name_trgm ON lca_records USING gin (employer_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_lca_end_client_name_trgm ON lca_records USING gin (end_client_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_lca_secondary_entity_trgm ON lca_records USING gin (secondary_entity_business_name gin_trgm_ops);

-- Optimization: B-Tree Indexes for sorting and exact match filters
CREATE INDEX IF NOT EXISTS idx_lca_case_status ON lca_records (case_status);
CREATE INDEX IF NOT EXISTS idx_lca_decision_date ON lca_records (decision_date DESC);
CREATE INDEX IF NOT EXISTS idx_lca_worksite_state ON lca_records (worksite_state);
CREATE INDEX IF NOT EXISTS idx_lca_visa_class ON lca_records (visa_class);

-- Enable RLS for lca_records
ALTER TABLE lca_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Whitelisted users can view LCA records." 
  ON lca_records FOR SELECT 
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE user_profiles.id = auth.uid() 
      AND user_profiles.is_whitelisted = TRUE
    )
  );
  
CREATE POLICY "Admin users can insert LCA records." 
  ON lca_records FOR INSERT 
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE user_profiles.id = auth.uid() 
      AND user_profiles.is_whitelisted = TRUE
    )
  );

-- Create saved_leads table
CREATE TABLE saved_leads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  case_number TEXT REFERENCES lca_records(case_number) NOT NULL,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(user_id, case_number)
);

-- Enable RLS for saved_leads
ALTER TABLE saved_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can only view their own saved leads." ON saved_leads FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can only insert their own saved leads." ON saved_leads FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can only update their own saved leads." ON saved_leads FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can only delete their own saved leads." ON saved_leads FOR DELETE USING (auth.uid() = user_id);

-- Setup trigger to automatically create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, is_whitelisted)
  VALUES (new.id, new.email, FALSE);
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Create employer_metadata table (H-1B Data Hub cross-reference)
CREATE TABLE employer_metadata (
  employer_name TEXT PRIMARY KEY,
  naics_sector TEXT,
  total_h1b_approvals INTEGER DEFAULT 0,
  is_cap_exempt BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for employer_metadata
ALTER TABLE employer_metadata ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Whitelisted users can view employer metadata."
  ON employer_metadata FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.is_whitelisted = TRUE
    )
  );

-- Allow service role to insert employer metadata
CREATE POLICY "Service role can insert employer metadata."
  ON employer_metadata FOR INSERT
  WITH CHECK (true);
