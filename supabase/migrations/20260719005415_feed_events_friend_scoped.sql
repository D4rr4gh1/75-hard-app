-- The feed's primary scope moves from "shared group" to "friend", matching
-- how progress photo visibility already works (§8) — groups become an
-- optional filter on top of the friend feed rather than the access
-- boundary. group_id stays on the row purely as filter metadata; the
-- insert policy already allows it to be null, so only SELECT changes here.
drop policy "group members can view feed events" on public.feed_events;

create policy "friends and self can view feed events"
  on public.feed_events for select
  to authenticated
  using (actor_user_id = auth.uid() or public.is_friend(actor_user_id));
