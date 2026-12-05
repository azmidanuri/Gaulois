-- Add a final successful outcome to the trial application workflow.
-- Apply this migration to the Gaulois Supabase database before using the new status.

ALTER TABLE public.trial_applications
  DROP CONSTRAINT IF EXISTS trial_applications_status_check;

ALTER TABLE public.trial_applications
  ADD CONSTRAINT trial_applications_status_check
  CHECK (status IN ('new', 'contacted', 'confirmed', 'successful', 'cancelled', 'unsuccessful'));
