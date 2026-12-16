import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// One shared connection for the whole Super Moms app.
// It uses Supabase's default browser storage, the same as Basic Lumio,
// so a creator signed in on lumio.ug is already signed in here.
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (typeof window === 'undefined') {
    throw new Error('getSupabase() runs in the browser only (call it inside useEffect or an event).');
  }
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
    }
    client = createClient(url, key);
  }
  return client;
}
