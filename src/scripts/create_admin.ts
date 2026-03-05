import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Load .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing Supabase URL or Service Role Key in .env.local');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false
    }
});

async function createAdmin() {
    const email = 'admin@lca.local';
    const password = 'password123';

    console.log(`Attempting to create user: ${email}...`);

    // 1. Create the user using the Admin API (bypasses rate limits and email confirmation)
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
        email: email,
        password: password,
        email_confirm: true // Auto-confirm the email
    });

    if (authError) {
        if (authError.message.includes('User already registered')) {
            console.log('User already exists. We will just whitelist them.');
            // We still need the user ID to whitelist, so let's fetch it
            const { data: usersData, error: usersError } = await supabase.auth.admin.listUsers();
            if (usersError) {
                console.error('Failed to list users:', usersError);
                return;
            }
            const user = usersData.users.find(u => u.email === email);
            if (user) {
                await whitelistUser(user.id);
            }
        } else {
            console.error('Error creating user:', authError.message);
            return;
        }
    } else if (authData.user) {
        console.log(`User created successfully with ID: ${authData.user.id}`);
        await whitelistUser(authData.user.id);
    }
}

async function whitelistUser(userId: string) {
    console.log(`Whitelisting user ID: ${userId}...`);

    // The trigger might have already created the profile row, so we use upsert
    const { error: profileError } = await supabase
        .from('user_profiles')
        .upsert({ id: userId, email: 'admin@lca.local', is_whitelisted: true });

    if (profileError) {
        console.error('Error whitelisting user:', profileError.message);
    } else {
        console.log('User successfully whitelisted! You can now log in.');
    }
}

createAdmin();
