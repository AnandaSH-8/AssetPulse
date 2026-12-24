import { createClient } from 'npm:@supabase/supabase-js@2';
import { SUPABASE_URL, PUBLISHABLE_KEY, SECRET_KEY } from '../_shared/keys.ts';
import { createHandler } from './handler.ts';
const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
Deno.serve(createHandler({
  fingerprint: async (email) => {
    const secret = Deno.env.get('AMOUNT_ENCRYPTION_KEY');
    if (!secret) throw new Error('Fingerprint key unavailable');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`signup-resend:${email}`));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  },
  quota: async (hash, reserve) => {
    const { data, error } = await admin.rpc('signup_resend_quota', { p_email_hash: hash, p_reserve: reserve });
    if (error) throw error;
    return data;
  },
  release: async (id) => {
    const { error } = await admin.from('signup_resend_requests').delete().eq('id', id);
    if (error) throw error;
  },
  send: async (email) => {
    const { error } = await auth.auth.resend({ type: 'signup', email });
    return error;
  },
}));
