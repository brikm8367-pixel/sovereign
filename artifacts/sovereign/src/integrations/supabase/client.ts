import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// Prefer environment configuration (Vercel/local .env). The inline fallbacks are
// TRANSITIONAL: the publishable key below is public by design, but remove the
// fallbacks once VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are confirmed set in
// every Vercel environment. Never put a service-role key in this file.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://qgrfzukbxmwtavhhcgdi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'sb_publishable_QASdnRIpxFvA-fuHtd7TsA_Pf40cHyG';

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
});
