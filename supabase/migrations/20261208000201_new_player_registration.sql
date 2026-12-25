-- New player registration submissions. Public users can submit only;
-- only active administrators can read or update sensitive application records.
CREATE TABLE IF NOT EXISTS public.player_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_first_name text NOT NULL,
  player_last_name text NOT NULL,
  date_of_birth date NOT NULL,
  gender text NOT NULL CHECK (gender IN ('Female','Male')),
  nationality text NOT NULL,
  identity_number text NOT NULL,
  experience text NOT NULL CHECK (experience IN ('No experience','Less than 1 year','More than 1 year')),
  leagues_participated text,
  siblings text,
  medical_conditions text NOT NULL,
  preferred_start_date date NOT NULL,
  training_package text NOT NULL CHECK (training_package IN ('twice_weekly','three_times_weekly','once_weekly')),
  registration_fee integer NOT NULL DEFAULT 150 CHECK (registration_fee = 150),
  jersey_name text NOT NULL,
  parent_first_name text NOT NULL,
  parent_last_name text NOT NULL,
  parent_relationship text NOT NULL,
  parent_email text NOT NULL,
  parent_phone text NOT NULL,
  address_line_1 text NOT NULL,
  address_line_2 text,
  postal_code text NOT NULL,
  parent_country text NOT NULL,
  referral_source text NOT NULL,
  waiver_accepted boolean NOT NULL DEFAULT false CHECK (waiver_accepted IS TRUE),
  waiver_accepted_at timestamptz NOT NULL DEFAULT now(),
  waiver_version text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','approved','rejected')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.player_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can submit new player registrations" ON public.player_registrations;
CREATE POLICY "Public can submit new player registrations" ON public.player_registrations
  FOR INSERT TO anon, authenticated WITH CHECK (
    waiver_accepted IS TRUE AND char_length(trim(waiver_version)) > 0
    AND status = 'pending' AND admin_notes IS NULL
  );
DROP POLICY IF EXISTS "Admins can read new player registrations" ON public.player_registrations;
CREATE POLICY "Admins can read new player registrations" ON public.player_registrations
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  );
DROP POLICY IF EXISTS "Admins can update new player registrations" ON public.player_registrations;
CREATE POLICY "Admins can update new player registrations" ON public.player_registrations
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  );
CREATE INDEX IF NOT EXISTS player_registrations_status_created_idx
  ON public.player_registrations (status, created_at DESC);
COMMENT ON TABLE public.player_registrations IS
  'New player enrolment applications. Identity and medical data are visible only to active administrators.';
