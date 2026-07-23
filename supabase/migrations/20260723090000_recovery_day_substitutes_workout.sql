-- 75 Soft's "active recovery day" can stand in for that day's workout: mark
-- it as substituting for the "workout" task so app-level completion/streak
-- logic counts it toward the day's required tasks in place of a workout.
-- (The once-per-week cap is enforced by the app querying completion history,
-- not by anything stored here.)
update public.challenge_definitions
set task_schema = (
  select jsonb_agg(
    case when entry->>'task_id' = 'recovery'
      then entry || jsonb_build_object('substitutes_for', 'workout')
      else entry
    end
  )
  from jsonb_array_elements(task_schema) as entry
)
where type = '75_soft' and owner_user_id is null;
