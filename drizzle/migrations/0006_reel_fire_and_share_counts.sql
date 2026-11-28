CREATE TABLE public.reel_fires (
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reel_id, user_id)
);
GRANT SELECT, INSERT, DELETE ON public.reel_fires TO authenticated;
GRANT ALL ON public.reel_fires TO service_role;
ALTER TABLE public.reel_fires ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fires read own" ON public.reel_fires FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "fires add own" ON public.reel_fires FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "fires remove own" ON public.reel_fires FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE INDEX reel_fires_user_idx ON public.reel_fires (user_id);

CREATE TABLE public.reel_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  channel text NOT NULL DEFAULT 'link' CHECK (char_length(channel) <= 20),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.reel_shares TO authenticated;
GRANT ALL ON public.reel_shares TO service_role;
ALTER TABLE public.reel_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shares read own" ON public.reel_shares FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "shares add own" ON public.reel_shares FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE INDEX reel_shares_reel_idx ON public.reel_shares (reel_id);
CREATE INDEX reel_shares_user_time_idx ON public.reel_shares (user_id, created_at DESC);
CREATE TRIGGER reel_shares_rate_limit BEFORE INSERT ON public.reel_shares
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rate_limit('user_id', '30', '60');

CREATE OR REPLACE FUNCTION public.reel_engagement_counts(_reel_ids uuid[])
RETURNS TABLE (reel_id uuid, fires bigint, shares bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id,
    (SELECT count(*) FROM public.reel_fires f WHERE f.reel_id = r.id),
    (SELECT count(*) FROM public.reel_shares s WHERE s.reel_id = r.id)
  FROM public.reels r
  WHERE r.id = ANY (_reel_ids[1:100]) AND r.is_published = true AND r.moderation_state <> 'removed'
$$;
REVOKE ALL ON FUNCTION public.reel_engagement_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reel_engagement_counts(uuid[]) TO anon, authenticated;