-- Allow 'pending' in notification_log.status.
--
-- The cross-pipeline dedup guard (reserveStageNotification / reserveStageEmail)
-- inserts a row with status='pending' BEFORE hitting the SMS/email provider, so
-- the partial unique index on notification_key (status IN ('sent','pending'))
-- can reject a concurrent duplicate. But the table's original CHECK only allowed
-- ('sent','failed','skipped'), so every reserve insert failed with 23514 and the
-- callers silently fell back to an UNGUARDED send. That is why notification_log
-- carried zero notification_key rows and crew-update emails on MV-30500 went out
-- 6x. Adding 'pending' makes both the SMS guard and the new email guard function.

ALTER TABLE public.notification_log
  DROP CONSTRAINT IF EXISTS notification_log_status_check;

ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_status_check
  CHECK (status IN ('sent', 'failed', 'skipped', 'pending'));
