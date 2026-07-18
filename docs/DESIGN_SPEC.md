# 75HardChallenge — Design Spec (v1, MVP)

Status: draft, pending review. This document reflects decisions made before any code was written and should be updated as decisions change during development.

## 1. Concept

A social accountability app for groups of friends doing the 75 Hard / 75 Soft challenge (or a custom variant) together. Tone: Instagram/BeReal-style social feed and daily ritual, merged with Strava-style stats, streaks, and sport-focused professionalism.

Ship first as an installable web PWA (add to iOS homescreen). Architecture is chosen so a native iOS/Android app can follow later from the same codebase, not a rewrite.

## 2. Tech stack & architecture

- **Framework**: Expo + Expo Router. Single codebase; web export targeted for MVP, native iOS/Android builds deferred until after PWA validation.
- **Backend**: Supabase — Postgres (data), Supabase Auth (email/password), Supabase Storage (progress photos), Realtime (feed/live updates).
- **Scale target**: small friend-group usage, free-tier infrastructure. No need to design for public scale yet.
- **Offline**: local queue + cache (e.g. via a local store synced against Supabase) for the specific flows in §7. Not a general-purpose offline-first sync engine.

Note: Next.js + react-native-web was considered and rejected — poor support for the RN-primitives-everywhere goal. Expo is the standard tool for one codebase spanning web and native.

## 3. Auth & access control

- Email + password via Supabase Auth.
- **App-gated signup**: creating an account at all requires a valid invite code (not per-group). Codes are presumably generated/shared out-of-band by existing users for the friend-group MVP.
- No OAuth/magic-link for MVP (may revisit).

## 4. Social model

Two structures coexist:

1. **Friend requests** — search another user by username, send a request, they accept/decline. Symmetric friendship once accepted.
2. **Challenge groups** — a named group (e.g. "Summer 75 Hard Crew") joined via its own invite code (distinct from the app-level signup code). Creator becomes **group admin**: can rename the group, remove members, delete the group. Other members can leave but have no moderation powers. Flat single-role model, no further permission tiers for MVP.

Progress photo visibility is friend-graph-scoped (see §8), independent of group membership. Groups are the scope for the feed and the accountability circle; friends are the scope for photo visibility. These are deliberately different graphs.

## 5. Challenges

Three challenge definitions a user can start an **attempt** of:

### 75 Hard (preset, hardcoded rules)
- Two 45-minute workouts per day, one must be outdoors
- Follow a diet, no cheat meals, no alcohol
- Drink 1 gallon of water
- Read 10 pages of a nonfiction/self-improvement book
- Take a progress photo

### 75 Soft (preset, hardcoded rules)
- One 45-minute workout per day
- Follow a diet, One modified/free meal allowed per week
- Drink 3L of water
- Read 10 pages
- One active-recovery day allowed per week
- Take a progress photo

### Custom challenge
Fully flexible builder: any number of tasks, each defined as one of:
- **Checkbox** (simple done/not done)
- **Counter** (e.g. "drink X liters", target + unit)
- **Duration** (e.g. "45 min workout", target minutes)

### Attempt mechanics
- An attempt has a **fixed length** (e.g. 75 days) and a **start date**, chosen independently per member — group members are not forced onto a synced calendar.
- Missing/failing a required task **breaks the current streak** but does **not** auto-reset the attempt back to Day 1. Instead, the user is prompted and **chooses** whether to restart the attempt at Day 1 or continue. This is a deliberate deviation from the strict original 75 Hard rule, left to user discretion.

### Logging
- Users should have the ability to add extra details regarding each challenge - if they wish. By default they may simply require a check box, or whatever the relevant field is.
- Some of the tasks (e.g. exercise) should allow extra information (e.g "Played Padel for 2 hours")


## 6. Streaks

Tracked at two levels, both shown:
- **Overall day streak** — consecutive days where every required task in the attempt was completed.
- **Per-task streaks** — independent streak per task (e.g. a standalone reading streak, workout streak) even if the overall day streak has broken.

Longest streak (overall) is retained as a stat alongside current streak.

## 7. Offline support

Must work with no connection:
- Viewing and completing **today's** checklist
- Capturing **today's** progress photo

These queue locally and sync automatically once connectivity returns. Past history and the social feed show last-cached data while offline — no requirement to browse full history/feed offline, no general offline-first data layer.

## 8. Progress photos

- Standard single-photo capture per day (camera or gallery), not BeReal-style dual front/back capture, for MVP simplicity.
- Visible to **all friends** (the friend graph, §4), not scoped to challenge-group membership.

## 9. Social feed

Feed entries include:
- Daily check-in completions
- Progress photos
- Milestones (e.g. "Day 30 reached", streak broken/reset events)

Likes, reactions, and comments are explicitly deferred (see §11) — feed is read-only for MVP.

## 10. Profile

Shows: avatar, display name, current challenge + day count, current streak, longest streak.

## 11. Dark mode & PWA

- Dark mode defaults to system light/dark setting, with a manual in-app override toggle.
- Installable to iOS homescreen as a PWA (web app manifest, service worker via Expo web).

## 12. Explicitly deferred (not MVP)

Per original feature table — kept in mind for data-model shape but not built now:
- Likes/reactions
- Comments
- Full challenge history browsing (past attempts view)
- Admin dashboard
- Push notifications
- Nutrition tracking integrations
- BeReal-style dual-camera capture
- Native iOS/Android builds (planned pivot once PWA is validated)

## 13. Draft data model (Postgres/Supabase)

Sketch only — to be refined once schema work starts.

- `users` (id, email, username, display_name, avatar_url, created_at)
- `invite_codes` (code, created_by, used_by, used_at, created_at) — app-level signup gate
- `friend_requests` (id, requester_id, addressee_id, status[pending/accepted/declined], created_at)
- `friendships` (user_id, friend_id, created_at) — derived/materialized on acceptance
- `challenge_groups` (id, name, invite_code, created_by, created_at)
- `group_members` (group_id, user_id, role[admin/member], joined_at)
- `challenge_definitions` (id, owner_user_id nullable for presets, type[75_hard/75_soft/custom], name, duration_days, task_schema jsonb)
  - `task_schema`: array of `{ task_id, label, kind[checkbox/counter/duration], target_value, unit, frequency[daily/weekly] }`
- `challenge_attempts` (id, user_id, challenge_definition_id, group_id nullable, start_date, status[active/broken/completed], current_day_streak, longest_day_streak)
- `daily_logs` (id, attempt_id, date, all_tasks_complete boolean)
- `task_completions` (id, daily_log_id, task_id, value, notes nullable, completed_at) — `notes` is free text for optional extra detail (e.g. "Played Padel for 2 hours")
- `task_streaks` (attempt_id, task_id, current_streak, longest_streak)
- `progress_photos` (id, user_id, attempt_id, daily_log_id, photo_url, taken_at)
- `feed_events` (id, actor_user_id, group_id nullable, type[checkin/photo/milestone/streak_broken], ref_id, created_at)

## 14. Open items for next pass

- Exact invite-code generation/distribution flow (who mints app-level codes, expiry?)
- Unit handling (imperial defaults like "1 gallon" vs metric) — likely fine to hardcode US units given the friend group, revisit if needed
- Milestone thresholds worth surfacing in feed (every 25 days? every 7?)
- Screen-by-screen navigation map and wireframes (not yet drafted)
