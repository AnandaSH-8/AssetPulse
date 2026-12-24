import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
export type ResendQuota = { remaining: number; retryAt: string | null };
export async function signupResend(email: string, action: 'status' | 'resend'): Promise<ResendQuota> {
  const { data, error } = await supabase.functions.invoke('signup-resend', { body: { email: email.trim().toLowerCase(), action } });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null);
      message = body?.error || message;
    }
    throw new Error(message);
  }
  return data;
}
