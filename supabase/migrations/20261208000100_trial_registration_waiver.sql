-- Record mandatory parent/guardian waiver acceptance for every new trial application.
-- Existing applications remain intact and retain NULL acceptance timestamps.

ALTER TABLE public.trial_applications
  ADD COLUMN IF NOT EXISTS waiver_accepted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS waiver_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS waiver_version text;

-- New applications receive a database-generated timestamp. Existing rows remain NULL.
ALTER TABLE public.trial_applications
  ALTER COLUMN waiver_accepted_at SET DEFAULT now();

COMMENT ON COLUMN public.trial_applications.waiver_accepted IS
  'Whether the parent or legal guardian accepted the trial registration waiver.';
COMMENT ON COLUMN public.trial_applications.waiver_accepted_at IS
  'Database timestamp recorded when the parent or legal guardian accepted the waiver.';
COMMENT ON COLUMN public.trial_applications.waiver_version IS
  'Version identifier of the waiver text accepted by the parent or legal guardian.';

-- Public trial submissions must include an affirmative waiver acceptance,
-- timestamp, and version. Existing guardian-consent requirement is retained.
DROP POLICY IF EXISTS "Public can submit trial applications" ON public.trial_applications;
CREATE POLICY "Public can submit trial applications"
  ON public.trial_applications
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    guardian_consent = true
    AND waiver_accepted IS TRUE
    AND waiver_accepted_at IS NOT NULL
    AND waiver_version IS NOT NULL
    AND char_length(trim(waiver_version)) > 0
  );
