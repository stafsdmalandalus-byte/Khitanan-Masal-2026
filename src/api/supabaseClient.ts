import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public browser-scoped Supabase project URL and publishable key (RLS-protected)
const DEFAULT_SUPABASE_URL = 'https://bvdnlakhyqxezbhgqhio.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tNN3Crk85_rQWyERQgcbVA_mFTYRYM9';

const rawUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;
const rawAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseEnabled =
  rawUrl.startsWith('https://') && rawAnonKey.length > 20;

export const supabase: SupabaseClient | null = isSupabaseEnabled
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;
