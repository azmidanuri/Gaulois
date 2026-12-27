-- Separate, app-native Masterclass applications.
CREATE TABLE IF NOT EXISTS public.masterclass_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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
  preferred_start_date date,
  masterclass_type text NOT NULL CHECK (masterclass_type IN ('outfield','goalkeeper')),
  masterclass_fee integer NOT NULL DEFAULT 30 CHECK (masterclass_fee = 30),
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
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.masterclass_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Parents can submit own masterclass applications" ON public.masterclass_applications;
CREATE POLICY "Parents can submit own masterclass applications"
  ON public.masterclass_applications FOR INSERT TO authenticated
  WITH CHECK (
    parent_id = auth.uid()
    AND status = 'pending'
    AND payment_status = 'unpaid'
    AND admin_notes IS NULL
    AND masterclass_fee = 30
    AND waiver_accepted IS TRUE
    AND char_length(trim(waiver_version)) > 0
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'parent'
        AND profiles.is_active IS DISTINCT FROM false
    )
  );

DROP POLICY IF EXISTS "Parents can view own masterclass applications" ON public.masterclass_applications;
CREATE POLICY "Parents can view own masterclass applications"
  ON public.masterclass_applications FOR SELECT TO authenticated
  USING (parent_id = auth.uid());

DROP POLICY IF EXISTS "Admins can read masterclass applications" ON public.masterclass_applications;
CREATE POLICY "Admins can read masterclass applications"
  ON public.masterclass_applications FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  );

DROP POLICY IF EXISTS "Admins can update masterclass applications" ON public.masterclass_applications;
CREATE POLICY "Admins can update masterclass applications"
  ON public.masterclass_applications FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin' AND profiles.is_active IS DISTINCT FROM false)
  );

CREATE INDEX IF NOT EXISTS masterclass_applications_parent_created_idx
  ON public.masterclass_applications (parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS masterclass_applications_status_created_idx
  ON public.masterclass_applications (status, created_at DESC);

COMMENT ON TABLE public.masterclass_applications IS
  'Standalone parent-submitted Masterclass applications, separate from trial and new-player registrations.';
