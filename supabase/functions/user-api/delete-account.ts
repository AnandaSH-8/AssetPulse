import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

// The ID must come from getUser(token), never from request data.
export async function deleteVerifiedAccount(
  user: { id: string; email?: string },
  demoEmail: string,
  removeAuthUser: ((id: string) => Promise<{ error: unknown }>) | null,
): Promise<Response> {
  const respond = (status: number, body: object) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
  if (demoEmail && user.email?.toLowerCase() === demoEmail.toLowerCase()) {
    return respond(403, { error: 'The shared demo account cannot be deleted.' });
  }
  if (!removeAuthUser) {
    return respond(503, { error: 'Account deletion is unavailable. Please try again later.' });
  }
  try {
    // Auth deletion cascades to profiles and financial_particulars atomically.
    const { error } = await removeAuthUser(user.id);
    if (error) return respond(500, { error: 'Could not delete your account. Please try again.' });
    return respond(200, { message: 'Your account has been deleted successfully.' });
  } catch {
    return respond(500, { error: 'Could not delete your account. Please try again.' });
  }
}