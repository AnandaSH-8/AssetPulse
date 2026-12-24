import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { SUPABASE_URL, SECRET_KEY } from '../_shared/keys.ts';

const schema = z.object({
  username: z.string().trim().min(3).max(30)
    .regex(/^[a-zA-Z0-9]+(?:_[a-zA-Z0-9]+)*$/).transform(value => value.toLowerCase()),
}).strict();
// Signup visitors have no session. This narrowly scoped public check intentionally
// uses server privileges and returns only a boolean, never profile data.
const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const reply = (status: number, body: object) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return reply(405, { error: 'Method not allowed' });
  const result = schema.safeParse(await request.json().catch(() => null));
  if (!result.success) return reply(400, { error: 'Invalid username', fields: result.error.flatten().fieldErrors });
  try {
    const { data, error } = await admin.rpc('check_username_available', { p_username: result.data.username });
    if (error || typeof data !== 'boolean') return reply(503, { error: 'Username check unavailable' });
    return reply(200, { available: data });
  } catch {
    return reply(503, { error: 'Username check unavailable' });
  }
});