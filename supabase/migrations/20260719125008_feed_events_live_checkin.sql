-- Lets a day's "checkin" event be upserted in place as tasks are ticked off
-- throughout the day (one live-updating post per user per day, from the
-- first task ticked through full completion) instead of only ever being
-- inserted once, at 100% completion. NULLs are never considered duplicates
-- under a unique constraint, so this doesn't affect milestone/streak_broken
-- rows, which don't set ref_id.
alter table public.feed_events
  add constraint feed_events_actor_type_ref_key unique (actor_user_id, type, ref_id);

grant update, delete on public.feed_events to authenticated;

create policy "users can update their own feed events"
  on public.feed_events for update
  to authenticated
  using (actor_user_id = auth.uid())
  with check (actor_user_id = auth.uid());

create policy "users can delete their own feed events"
  on public.feed_events for delete
  to authenticated
  using (actor_user_id = auth.uid());
