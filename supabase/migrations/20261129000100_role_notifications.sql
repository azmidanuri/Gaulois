-- Role-specific notifications for Gaulois Aerion Portal.
-- Additive migration: existing teams, coach labels, records and policies remain intact.

-- Keep coach account assignments in a separate table. This avoids exposing
-- coach auth/profile UUIDs through the existing parent-readable teams table.
CREATE TABLE IF NOT EXISTS public.team_coaches (
  team_id uuid PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  coach_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_coaches_coach_user_id_idx
  ON public.team_coaches(coach_user_id);

ALTER TABLE public.team_coaches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage team coach assignments"
  ON public.team_coaches;
CREATE POLICY "Admins manage team coach assignments"
  ON public.team_coaches
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "Coaches view own team assignments"
  ON public.team_coaches;
CREATE POLICY "Coaches view own team assignments"
  ON public.team_coaches
  FOR SELECT TO authenticated
  USING (coach_user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_coaches TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_team_coach_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(public.current_user_role(), '') <> 'admin'
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only an administrator can assign a coach account to a team.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.coach_user_id
      AND p.role = 'coach'
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'The selected account is not an active coach account.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_team_coach_assignment ON public.team_coaches;
CREATE TRIGGER validate_team_coach_assignment
BEFORE INSERT OR UPDATE ON public.team_coaches
FOR EACH ROW EXECUTE FUNCTION public.validate_team_coach_assignment();

-- Per-user announcement read state. This stores no announcement content.
CREATE TABLE IF NOT EXISTS public.announcement_reads (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcement_reads_pkey PRIMARY KEY (user_id, announcement_id)
);

ALTER TABLE public.announcement_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own announcement read state"
  ON public.announcement_reads;
CREATE POLICY "Users read own announcement read state"
  ON public.announcement_reads
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users record own announcement read state"
  ON public.announcement_reads;
CREATE POLICY "Users record own announcement read state"
  ON public.announcement_reads
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT ON TABLE public.announcement_reads TO authenticated;
