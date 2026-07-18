-- One progress photo per daily log, so uploads can upsert instead of
-- accumulating duplicate rows on re-capture.
alter table public.progress_photos
  add constraint progress_photos_daily_log_id_key unique (daily_log_id);
