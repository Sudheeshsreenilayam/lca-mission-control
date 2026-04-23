-- Create table for user-defined scraper queries
CREATE TABLE IF NOT EXISTS scraper_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  search_query TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE scraper_queries ENABLE ROW LEVEL SECURITY;

-- Allow public read/write for local testing convenience
CREATE POLICY "Allow public read scraper_queries" ON scraper_queries FOR SELECT USING (true);
CREATE POLICY "Allow public insert scraper_queries" ON scraper_queries FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update scraper_queries" ON scraper_queries FOR UPDATE USING (true);
CREATE POLICY "Allow public delete scraper_queries" ON scraper_queries FOR DELETE USING (true);

-- Insert a default query if none exists
INSERT INTO scraper_queries (search_query) VALUES ('software engineer');
ALTER TABLE scraper_queries ADD COLUMN IF NOT EXISTS target_state TEXT;
