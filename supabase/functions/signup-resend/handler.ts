import { z } from 'npm:zod@3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

export type Quota = { remaining: number; retryAt: string | null; reservation: string | null };
export type Dependencies = {
  fingerprint: (email: string) => Promise<string>;
  quota: (hash: string, reserve: boolean) => Promise<Quota>;
  release: (id: string) => Promise<void>;
  send: (email: string) => Promise<{ message: string } | null>;
};
const schema = z.object({ email: z.string().trim().toLowerCase().email().max(255), action: z.enum(['status', 'resend']) });
export function createHandler(deps: Dependencies) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    try {
      const input = schema.safeParse(await req.json().catch(() => null));
      if (!input.success) return json({ error: 'Enter a valid signup email address.' }, 400);
      const { email, action } = input.data;
      const hash = await deps.fingerprint(email);
      const quota = await deps.quota(hash, action === 'resend');
      if (action === 'status') return json({ remaining: quota.remaining, retryAt: quota.retryAt });
      if (!quota.reservation) return json({ error: 'You have used all 3 resends. Try again when the 12-hour limit resets.', remaining: 0, retryAt: quota.retryAt }, 429);
      // Public by design: sending a signup OTP requires no session. Never return account details or codes.
      let sendError;
      try { sendError = await deps.send(email); }
      catch { await deps.release(quota.reservation); return json({ error: 'Could not send the code. Please try again.' }, 502); }
      if (sendError) {
        await deps.release(quota.reservation);
        return json({ error: sendError.message }, 400);
      }
      return json({ remaining: quota.remaining, retryAt: quota.retryAt, message: 'If this email has an unverified signup, a new code has been sent.' });
    } catch {
      return json({ error: 'Could not check the resend limit. Please try again.' }, 503);
    }
  };
}
