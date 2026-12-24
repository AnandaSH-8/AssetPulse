REVOKE EXECUTE ON FUNCTION public.check_username_available(text) FROM anon,authenticated;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO service_role;