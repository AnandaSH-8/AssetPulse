CREATE UNIQUE INDEX profiles_username_lower_key ON public.profiles (lower(username));
CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT CASE WHEN p_username IS NULL OR p_username !~ '^[a-zA-Z0-9]{1}[a-zA-Z0-9_]{1,28}[a-zA-Z0-9]{1}$' OR p_username LIKE '%\_\_%' THEN false
 ELSE NOT EXISTS(SELECT 1 FROM public.profiles WHERE lower(username)=lower(p_username)) END;
$$;
REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_name text; v_base text; v_username text; v_suffix integer := 0;
BEGIN
 v_name := NULLIF(trim(coalesce(NEW.raw_user_meta_data->>'name',NEW.raw_user_meta_data->>'full_name',NEW.raw_user_meta_data->>'user_name',split_part(coalesce(NEW.email,''),'@',1))), '');
 v_name := coalesce(v_name,'User');
 IF coalesce(NEW.raw_app_meta_data->>'provider','email')='email' AND NEW.raw_user_meta_data ? 'username' THEN
  v_username := lower(trim(NEW.raw_user_meta_data->>'username'));
  IF NOT public.check_username_available(v_username) THEN RAISE EXCEPTION 'Username unavailable or invalid'; END IF;
  INSERT INTO public.profiles(user_id,name,username) VALUES(NEW.id,v_name,v_username);
  RETURN NEW;
 END IF;
 v_base := NULLIF(trim(coalesce(NEW.raw_user_meta_data->>'username',NEW.raw_user_meta_data->>'preferred_username',NEW.raw_user_meta_data->>'user_name',split_part(coalesce(NEW.email,''),'@',1))), '');
 v_base := lower(regexp_replace(coalesce(v_base,'user'),'[^a-zA-Z0-9._-]','','g'));
 IF v_base='' THEN v_base := 'user'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_base,0));
 v_username := v_base;
 WHILE EXISTS(SELECT 1 FROM public.profiles WHERE lower(username)=v_username) LOOP
  v_suffix := v_suffix+1; v_username := v_base || v_suffix::text;
 END LOOP;
 INSERT INTO public.profiles(user_id,name,username) VALUES(NEW.id,v_name,v_username) ON CONFLICT(user_id) DO NOTHING;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;