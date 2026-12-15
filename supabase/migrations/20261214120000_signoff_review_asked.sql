-- "Review asked" closeout tracking (7 FIGURES review-collection brief, Dec 2026).
--
-- The Team Lead asks every client for a Google review at the final walkthrough
-- and ticks "Review asked" on the crew sign-off. We record it on the sign-off
-- row so the weekly report can show a per-Team-Lead "Review asked" rate.
--
-- moves.pod_signed_at already exists; the crew sign-off route now stamps it so
-- the review cadence can anchor its first touch to the actual sign-off time
-- (15-30 min after) instead of the admin-entered completion time.

ALTER TABLE public.client_sign_offs
  ADD COLUMN IF NOT EXISTS review_asked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS review_asked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_asked_by TEXT;

COMMENT ON COLUMN public.client_sign_offs.review_asked IS
  'Team Lead ticked "Review asked" at the final walkthrough (QR shown). Drives the weekly per-Team-Lead review-asked rate.';
