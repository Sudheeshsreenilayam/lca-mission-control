import os
import re
import time
import argparse
import requests
import concurrent.futures
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv
from supabase import create_client, Client

# Load environment variables
load_dotenv(dotenv_path=".env.local")

url: str = os.getenv("NEXT_PUBLIC_SUPABASE_URL")
key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY") # Use service role for backend operations

# Determine if we have valid supabase credentials
if not url or not key:
    print("WARNING: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not found in .env.local")
    supabase: Client = None
else:
    supabase: Client = create_client(url, key)

def get_top_employer_tokens(limit=5000):
    """Fetch top H-1B sponsoring companies from database and convert to ATS tokens"""
    if not supabase: return []
    try:
        # Fetch top employers
        res = supabase.table("employer_metadata").select("employer_name").order("total_h1b_approvals", desc=True).limit(limit).execute()
        tokens = set()
        
        for row in res.data:
            name = row.get("employer_name")
            if not name: continue
            
            # Format to token: lower case, replace spaces with hyphen, remove punctuation
            clean_name = re.sub(r'[^\w\s-]', '', name.lower().replace('.', '')).strip()
            dashed = re.sub(r'[\s]+', '-', clean_name)
            
            if dashed:
                tokens.add(dashed)
        
        print(f"Generated {len(tokens)} unique company tokens from Supabase.")
        return list(tokens)
    except Exception as e:
        print(f"Error fetching top employers: {e}")
        return []

def is_us_location(loc_str: str) -> bool:
    """Detect if a location string points to the United States."""
    if not loc_str: return False
    loc = loc_str.lower()
    us_indicators = ['usa', 'united states', 'remote', 'us based']
    # Check for US state codes (e.g., ", CA", ", NY")
    us_state_pattern = r',\s*[A-Z]{2}(\s|$)'
    
    return any(ind in loc for ind in us_indicators) or bool(re.search(us_state_pattern, loc_str.upper()))


def get_tokens_from_ddg(query: str):
    """Dynamically discover Greenhouse and Lever boards via DuckDuckGo"""
    tokens = set()
    headers = {'User-Agent': 'Mozilla/5.0'}
    
    # Search targets
    targets = [
        f'site:boards.greenhouse.io "{query}"',
        f'site:lever.co "{query}"'
    ]
    
    for t_query in targets:
        try:
            # Note: Using a simple HTML search endpoint or similar. 
            # For robustness in this environment, we'll use the DuckDuckGo HTML or Lite version if possible, 
            # but since we are in a script, we'll try a basic request.
            # However, DDG often blocks simple requests. We will attempt a few common patterns.
            url = f"https://duckduckgo.com/html/?q={t_query}"
            res = requests.get(url, headers=headers, timeout=10)
            if res.status_code == 200:
                # Extract tokens using regex from the URLs in the search results
                # Greenhouse: boards.greenhouse.io/token
                # Lever: jobs.lever.co/token
                gh_tokens = re.findall(r'boards\.greenhouse\.io/([^/?#"\s>]+)', res.text)
                lv_tokens = re.findall(r'lever\.co/([^/?#"\s>]+)', res.text)
                
                for t in gh_tokens + lv_tokens:
                    if t and t not in ['embed', 'js', 'css']:
                        tokens.add(t.lower())
                
            time.sleep(1) # Be nice to DDG
        except Exception as e:
            print(f"DDG Search Error for '{t_query}': {e}")
            
    return list(tokens)

def get_greenhouse_jobs(token):
    try:
        res = requests.get(f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true", timeout=10)
        if res.status_code != 200: return []
        jobs = res.json().get('jobs', [])
        parsed_jobs = []
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(hours=48)

        for j in jobs:
            loc = j.get('location', {}).get('name', 'Remote')
            if not is_us_location(loc): continue

            updated_at_str = j.get('updated_at')
            updated_at = datetime.fromisoformat(updated_at_str.replace('Z', '+00:00')) if updated_at_str else None
            
            if updated_at and updated_at < cutoff:
                continue

            parsed_jobs.append({
                "job_title": j.get('title'),
                "company_name": token.replace('-', ' ').title(),
                "location": loc,
                "apply_url": j.get('absolute_url'),
                "meets_wage_level": True,
                "posted_at": updated_at.isoformat() if updated_at else None
            })
        if parsed_jobs:
            print(f"    [Greenhouse] Found {len(parsed_jobs)} < 48hr jobs for '{token}'")
        return parsed_jobs
    except requests.exceptions.Timeout:
        return []
    except Exception as e:
        return []

def get_lever_jobs(token):
    try:
        res = requests.get(f"https://api.lever.co/v0/postings/{token}", timeout=10)
        if res.status_code != 200: return []
        jobs = res.json()
        parsed_jobs = []
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(hours=48)

        for j in jobs:
            loc = j.get('categories', {}).get('location', 'Remote')
            if not is_us_location(loc): continue

            created_at_ms = j.get('createdAt')
            created_at = datetime.fromtimestamp(created_at_ms / 1000.0, tz=timezone.utc) if created_at_ms else None
            
            if created_at and created_at < cutoff:
                continue

            parsed_jobs.append({
                "job_title": j.get('text'),
                "company_name": token.replace('-', ' ').title(),
                "location": loc,
                "apply_url": j.get('hostedUrl'),
                "meets_wage_level": True,
                "posted_at": created_at.isoformat() if created_at else None
            })
        if parsed_jobs:
            print(f"    [Lever] Found {len(parsed_jobs)} < 48hr jobs for '{token}'")
        return parsed_jobs
    except requests.exceptions.Timeout:
        return []
    except Exception as e:
        return []

APPROVALS_CACHE = {}

def get_company_approvals(company_name: str) -> int:
    """Check lca_records for the number of past approvals."""
    if not supabase: return 0
    company_query = company_name.split()[0].upper()
    if company_query in APPROVALS_CACHE:
        return APPROVALS_CACHE[company_query]
    try:
        res = supabase.table("lca_records").select("case_status", count="exact").ilike("employer_name", f"%{company_query}%").execute()
        count = res.count if res.count else 0
        APPROVALS_CACHE[company_query] = count
        return count
    except Exception as e:
        return 0

def calculate_sponsorship_score(approvals: int) -> float:
    """Calculate sponsorship match score % based on exact match logic."""
    if approvals > 100:
        return 99.0
    elif approvals > 10:
        return 85.0
    elif approvals > 0:
        return 50.0
    return 10.0

def get_active_queries():
    """Fetch active search queries and their target states."""
    if not supabase: return []
    try:
        res = supabase.table("scraper_queries").select("search_query, target_state").eq("is_active", True).execute()
        return res.data if res.data else []

    except Exception as e:
        print(f"Error fetching queries: {e}")
        return []

def prune_unrelated_leads(active_queries):
    """Remove leads that don't match any active search queries."""
    if not supabase or not active_queries: return
    try:
        # Fetch all current leads
        res = supabase.table("realtime_job_leads").select("apply_url, job_title").execute()
        if not res.data: return

        to_delete = []
        for lead in res.data:
            match = False
            for q in active_queries:
                if q["search_query"].lower() in lead["job_title"].lower():
                    match = True
                    break
            if not match:
                to_delete.append(lead["apply_url"])

        if to_delete:
            # Supabase delete in chunks to avoid URL length issues
            for i in range(0, len(to_delete), 50):
                chunk = to_delete[i:i+50]
                supabase.table("realtime_job_leads").delete().in_("apply_url", chunk).execute()
            print(f"Pruned {len(to_delete)} unrelated leads.")
    except Exception as e:
        print(f"Pruning Error: {e}")
def cleanup_old_leads():
    """Delete leads older than 48 hours."""
    if not supabase: return
    try:
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=48)).isoformat()
        supabase.table("realtime_job_leads").delete().lt("posted_at", cutoff).execute()
        print("Cleaned up leads older than 48 hours.")
    except Exception as e:
        print(f"Cleanup Error: {e}")


def run_scraper_cycle():
    print(f"\n--- Starting Scraper Cycle V2.1: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} ---")
    
    cleanup_old_leads()
    
    user_queries = get_active_queries()
    if not user_queries:
        print("No active queries found. Skipping cycle.")
        return

    prune_unrelated_leads(user_queries)
    
    print("\nPhase 1: Dynamic Discovery & Token Acquisition")
    discovered_tokens = set()
    for q_obj in user_queries:
        query = q_obj["search_query"]
        print(f"  Searching for new boards for: '{query}'...")
        new_tokens = get_tokens_from_ddg(query)
        discovered_tokens.update(new_tokens)
        print(f"    Discovered {len(new_tokens)} boards via DDG.")

    print("  Fetching top H-1B sponsors...")
    sponsor_tokens = get_top_employer_tokens(limit=5000)
    
    # Also check common tech giants
    tech_giants = ["stripe", "airbnb", "plaid", "openai", "uber", "lyft", "pinterest", "robinhood", "netflix", "meta", "google", "amazon", "microsoft"]
    all_tokens = list(set(sponsor_tokens + tech_giants + list(discovered_tokens)))
    
    print(f"  Beginning ATS scan for {len(all_tokens)} unique boards with concurrency...")

    all_jobs = []
    
    def fetch_for_token(t):
        jobs = []
        gh_jobs = get_greenhouse_jobs(t)
        lv_jobs = get_lever_jobs(t)
        
        for j in gh_jobs + lv_jobs:
            for q_obj in user_queries:
                if q_obj["search_query"].lower() in j["job_title"].lower():
                    target_state = q_obj.get("target_state")
                    if not target_state or f", {target_state}" in j["location"].upper() or f" {target_state} " in j["location"].upper():
                        jobs.append(j)
                        break
        return jobs

    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
        future_to_token = {executor.submit(fetch_for_token, t): t for t in all_tokens}
        for idx, future in enumerate(concurrent.futures.as_completed(future_to_token)):
            if idx > 0 and idx % 100 == 0:
                print(f"  Progress: Scanned {idx}/{len(all_tokens)} companies... Matches collected: {len(all_jobs)}")
            try:
                jobs = future.result()
                if jobs:
                    all_jobs.extend(jobs)
            except Exception as e:
                pass

    print(f"Found {len(all_jobs)} total candidates matching user queries.")

    if not all_jobs:
        print("No new jobs found matching criteria.")
        return

    print("\nPhase 2: Save New Jobs")
    upserted_count = 0
    
    if all_jobs and supabase:
        jobs_to_upsert = []
        for job in all_jobs:
            approvals = get_company_approvals(job["company_name"])
            job["sponsorship_match_score"] = calculate_sponsorship_score(approvals)
            job["is_everify_confirmed"] = False
            jobs_to_upsert.append(job)
            
        for i in range(0, len(jobs_to_upsert), 50):
            chunk = jobs_to_upsert[i:i+50]
            try:
                res = supabase.table("realtime_job_leads").upsert(chunk, on_conflict="apply_url").execute()
                if res.data:
                    upserted_count += len(res.data)
            except Exception as e:
                pass
                
    print(f"Cycle Completed! Added/Updated {upserted_count} fresh jobs.")

def main():
    parser = argparse.ArgumentParser(description="Job Scraper V2 for LCA Mission Control")
    parser.add_argument("--single-run", action="store_true", help="Run once and exit")
    args = parser.parse_args()

    if args.single_run:
        try:
            run_scraper_cycle()
            print("Single run completed successfully.")
        except Exception as e:
            print(f"CRITICAL ERROR in single run: {e}")
            exit(1)
        return

    while True:
        try:
            run_scraper_cycle()
        except Exception as e:
            print(f"CRITICAL ERROR in cycle: {e}")
        
        # Sleep for 1 hour (Cloud action replaces this)
        time.sleep(3600)

if __name__ == "__main__":
    main()
