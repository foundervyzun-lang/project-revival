ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS actor_id uuid;

CREATE OR REPLACE FUNCTION public.notify_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _actor text; _owner uuid;
BEGIN
  IF TG_TABLE_NAME = 'social_connections' THEN
    IF NEW.state <> 'active' THEN RETURN NEW; END IF;
    SELECT username INTO _actor FROM public.profiles WHERE id = NEW.follower_id;
    INSERT INTO public.notifications(user_id, actor_id, category, title, body, payload)
    VALUES (NEW.following_id, NEW.follower_id, 'viber', 'New Viber ✨', '@' || coalesce(_actor,'someone') || ' started vibing with you', jsonb_build_object('username', _actor));
  ELSIF TG_TABLE_NAME = 'chat_messages' THEN
    SELECT username INTO _actor FROM public.profiles WHERE id = NEW.sender_id;
    INSERT INTO public.notifications(user_id, actor_id, category, title, body, payload)
    SELECT p.user_id, NEW.sender_id, 'message', 'New message 💬', '@' || coalesce(_actor,'someone') || ': ' || left(coalesce(NEW.body,'sent a message'), 80), jsonb_build_object('chat_id', NEW.chat_id, 'username', _actor)
    FROM public.chat_participants p WHERE p.chat_id = NEW.chat_id AND p.user_id <> NEW.sender_id;
  ELSIF TG_TABLE_NAME = 'reel_reactions' THEN
    SELECT creator_id INTO _owner FROM public.reels WHERE id = NEW.reel_id;
    IF _owner IS NULL OR _owner = NEW.user_id THEN RETURN NEW; END IF;
    SELECT username INTO _actor FROM public.profiles WHERE id = NEW.user_id;
    INSERT INTO public.notifications(user_id, actor_id, category, title, body, payload)
    VALUES (_owner, NEW.user_id, 'reel_like', 'Reel liked ❤️', '@' || coalesce(_actor,'someone') || ' liked your Reel', jsonb_build_object('reel_id', NEW.reel_id, 'username', _actor));
  ELSIF TG_TABLE_NAME = 'reel_comments' THEN
    SELECT creator_id INTO _owner FROM public.reels WHERE id = NEW.reel_id;
    IF _owner IS NULL OR _owner = NEW.user_id THEN RETURN NEW; END IF;
    SELECT username INTO _actor FROM public.profiles WHERE id = NEW.user_id;
    INSERT INTO public.notifications(user_id, actor_id, category, title, body, payload)
    VALUES (_owner, NEW.user_id, 'reel_comment', 'New comment 💭', '@' || coalesce(_actor,'someone') || ': ' || left(NEW.body, 80), jsonb_build_object('reel_id', NEW.reel_id, 'username', _actor));
  ELSIF TG_TABLE_NAME = 'secret_messages' THEN
    INSERT INTO public.notifications(user_id, category, title, body, payload)
    VALUES (NEW.recipient_id, 'secret', 'New Secret drop 👻', 'Someone sent you an anonymous secret', '{}'::jsonb);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_activity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER social_connections_notify AFTER INSERT ON public.social_connections FOR EACH ROW EXECUTE FUNCTION public.notify_activity();
CREATE TRIGGER chat_messages_notify AFTER INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.notify_activity();
CREATE TRIGGER reel_reactions_notify AFTER INSERT ON public.reel_reactions FOR EACH ROW EXECUTE FUNCTION public.notify_activity();
CREATE TRIGGER reel_comments_notify AFTER INSERT ON public.reel_comments FOR EACH ROW EXECUTE FUNCTION public.notify_activity();
CREATE TRIGGER secret_messages_notify AFTER INSERT ON public.secret_messages FOR EACH ROW EXECUTE FUNCTION public.notify_activity();

-- Lists of who vibes with whom, for the Vibers / Vibing screens (public usernames only, respects private profiles and blocks).
CREATE OR REPLACE FUNCTION public.vibe_list(_user_id uuid, _kind text)
RETURNS TABLE(id uuid, username text, display_name text, avatar_url text, is_verified boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.is_verified
  FROM public.social_connections c
  JOIN public.profiles p ON p.id = CASE WHEN _kind = 'vibers' THEN c.follower_id ELSE c.following_id END
  JOIN public.profiles owner ON owner.id = _user_id
  WHERE c.state = 'active'
    AND (CASE WHEN _kind = 'vibers' THEN c.following_id ELSE c.follower_id END) = _user_id
    AND (owner.is_private = false OR owner.id = auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.user_restrictions r WHERE r.kind = 'block' AND ((r.user_id = auth.uid() AND r.target_id = p.id) OR (r.user_id = p.id AND r.target_id = auth.uid())))
  ORDER BY c.created_at DESC
  LIMIT 500
$$;
REVOKE ALL ON FUNCTION public.vibe_list(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vibe_list(uuid, text) TO anon, authenticated;

-- Users can leave (delete) a whole conversation from their own list.
CREATE INDEX IF NOT EXISTS notifications_actor_idx ON public.notifications (actor_id);