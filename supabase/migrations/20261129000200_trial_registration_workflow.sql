-- Public trial enquiries and staff-managed follow-up workflow.
-- Trialists remain separate from parent/player portal accounts.

CREATE TABLE IF NOT EXISTS public.trial_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_name text NOT NULL CHECK (char_length(trim(player_name)) BETWEEN 2 AND 120),
  date_of_birth date NOT NULL CHECK (date_of_birth <= current_date),
  gender text NOT NULL CHECK (gender IN ('Boys', 'Girls')),
  age_group text NOT NULL CHECK (age_group IN ('U7','U8','U9','U10','U11','U12','U13','U14','U15','U16','U17')),
  trial_day text NOT NULL CHECK (trial_day IN ('Tuesday','Wednesday','Thursday','Friday')),
  session_time text NOT NULL CHECK (session_time IN ('17:00-18:30','18:30-20:00')),
  parent_name text NOT NULL CHECK (char_length(trim(parent_name)) BETWEEN 2 AND 120),
  contact_number text NOT NULL CHECK (char_length(trim(contact_number)) BETWEEN 6 AND 40),
  email text NOT NULL CHECK (char_length(trim(email)) BETWEEN 5 AND 254),
  football_experience text NOT NULL CHECK (football_experience IN ('No experience','Some experience','Currently playing')),
  previous_club text CHECK (previous_club IS NULL OR char_length(previous_club) <= 160),
  additional_info text CHECK (additional_info IS NULL OR char_length(additional_info) <= 1500),
  guardian_consent boolean NOT NULL DEFAULT false CHECK (guardian_consent = true),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','confirmed','cancelled','unsuccessful')),
  attendance text NOT NULL DEFAULT 'pending' CHECK (attendance IN ('pending','attended','no_show')),
  staff_notes text CHECK (staff_notes IS NULL OR char_length(staff_notes) <= 2000),
  coach_feedback text CHECK (coach_feedback IS NULL OR char_length(coach_feedback) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trial_application_gender_age_check
    CHECK (gender <> 'Girls' OR age_group <> 'U17'),
  CONSTRAINT trial_application_day_gender_check
    CHECK (
      (gender = 'Girls' AND trial_day = 'Wednesday')
      OR
      (gender = 'Boys' AND trial_day IN ('Tuesday','Thursday','Friday'))
    ),
  CONSTRAINT trial_application_session_age_check
    CHECK (
      (age_group IN ('U7','U8','U9','U10','U11') AND session_time = '17:00-18:30')
      OR
      (age_group IN ('U12','U13','U14','U15','U16','U17') AND session_time = '18:30-20:00')
    )
);

CREATE INDEX IF NOT EXISTS trial_applications_created_at_idx
  ON public.trial_applications(created_at DESC);
CREATE INDEX IF NOT EXISTS trial_applications_status_idx
  ON public.trial_applications(status);

CREATE OR REPLACE FUNCTION public.set_trial_application_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_trial_application_updated_at ON public.trial_applications;
CREATE TRIGGER set_trial_application_updated_at
BEFORE UPDATE ON public.trial_applications
FOR EACH ROW EXECUTE FUNCTION public.set_trial_application_updated_at();

ALTER TABLE public.trial_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can submit trial applications" ON public.trial_applications;
CREATE POLICY "Public can submit trial applications"
  ON public.trial_applications
  FOR INSERT TO anon, authenticated
  WITH CHECK (guardian_consent = true);

DROP POLICY IF EXISTS "Staff can view trial applications" ON public.trial_applications;
CREATE POLICY "Staff can view trial applications"
  ON public.trial_applications
  FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('admin','staff','coach'));

DROP POLICY IF EXISTS "Staff can update trial applications" ON public.trial_applications;
CREATE POLICY "Staff can update trial applications"
  ON public.trial_applications
  FOR UPDATE TO authenticated
  USING (public.current_user_role() IN ('admin','staff','coach'))
  WITH CHECK (public.current_user_role() IN ('admin','staff','coach'));

GRANT INSERT ON TABLE public.trial_applications TO anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.trial_applications TO authenticated;
