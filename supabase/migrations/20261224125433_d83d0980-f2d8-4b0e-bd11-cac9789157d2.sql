CREATE TABLE public.signup_resend_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.signup_resend_requests TO service_role;
ALTER TABLE public.signup_resend_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct access to signup resend requests" ON public.signup_resend_requests FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE INDEX signup_resend_requests_email_time_idx ON public.signup_resend_requests(email_hash, created_at);
CREATE TRIGGER update_signup_resend_requests_updated_at BEFORE UPDATE ON public.signup_resend_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.signup_resend_quota(p_email_hash text, p_reserve boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; oldest timestamptz; reservation uuid;
BEGIN
 IF p_email_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid fingerprint'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
 DELETE FROM public.signup_resend_requests WHERE email_hash=p_email_hash AND created_at <= now()-interval '12 hours';
 SELECT count(*),min(created_at) INTO n,oldest FROM public.signup_resend_requests WHERE email_hash=p_email_hash;
 IF p_reserve AND n < 3 THEN
 INSERT INTO public.signup_resend_requests(email_hash) VALUES(p_email_hash) RETURNING id INTO reservation;
 n := n+1;
 SELECT min(created_at) INTO oldest FROM public.signup_resend_requests WHERE email_hash=p_email_hash;
 END IF;
 RETURN jsonb_build_object('remaining',greatest(0,3-n),'retryAt',CASE WHEN n>=3 THEN oldest+interval '12 hours' ELSE NULL END,'reservation',reservation);
END; $$;
REVOKE ALL ON FUNCTION public.signup_resend_quota(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.signup_resend_quota(text,boolean) TO service_role;