const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing Supabase URL or Service Role Key in .env.local');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function checkTable() {
    const { data, error } = await supabase.from('realtime_job_leads').select('*').limit(1);
    if (error) {
        console.error('Table does not exist or error:', error.message);
    } else {
        console.log('Table exists! Found', data.length, 'rows (limited to 1).');
    }
}

checkTable();
