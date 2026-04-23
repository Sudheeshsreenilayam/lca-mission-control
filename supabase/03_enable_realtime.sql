-- Enable Realtime for the job leads and scraper queries tables
BEGIN;
  -- Remove tables if they are already in the publication (to avoid errors)
  ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS realtime_job_leads;
  ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS scraper_queries;

  -- Add tables to the realtime publication
  ALTER PUBLICATION supabase_realtime ADD TABLE realtime_job_leads;
  ALTER PUBLICATION supabase_realtime ADD TABLE scraper_queries;
COMMIT;
