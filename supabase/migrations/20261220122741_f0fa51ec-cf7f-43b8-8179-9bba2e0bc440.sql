CREATE POLICY "No direct access to app settings" ON public.app_settings
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);