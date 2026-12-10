import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public browser-scoped Supabase project URL and publishable key (RLS-protected)
const DEFAULT_SUPABASE_URL = 'https://bvdnlakhyqxezbhgqhio.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tNN3Crk85_rQWyERQgcbVA_mFTYRYM9';

function normalizeSupabaseUrl(input?: string): string {
  const cleaned = (input ?? '').trim();
  if (!cleaned) return DEFAULT_SUPABASE_URL;

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return DEFAULT_SUPABASE_URL;

    // Handle accidental paste of Supabase Dashboard URL:
    // e.g. https://supabase.com/dashboard/project/<ref>/...
    if (parsed.hostname === 'supabase.com' || parsed.hostname === 'app.supabase.com') {
      const match = parsed.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (match?.[1]) {
        return `https://${match[1]}.supabase.co`;
      }
      return DEFAULT_SUPABASE_URL;
    }

    // Always strip any accidental subpath (like /rest/v1, /auth/v1, trailing slashes)
    // so supabase-js never builds /rest/v1/rest/v1/... (which triggers PGRST125)
    return parsed.origin;
  } catch {
    return DEFAULT_SUPABASE_URL;
  }
}

const rawUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const envAnonKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').replace(
  /\s+/g,
  ''
);
const rawAnonKey = envAnonKey.length > 20 ? envAnonKey : DEFAULT_SUPABASE_PUBLISHABLE_KEY;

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
