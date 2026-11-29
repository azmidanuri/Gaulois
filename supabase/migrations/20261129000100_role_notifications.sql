-- Role-specific notifications for Gaulois Aerion Portal.
-- Additive migration: existing team names, coach labels, records and policies remain intact.

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS coach_user_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'teams_coach_user_id_fkey'
      AND conrelid = 'public.teams'::regclass
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_coach_user_id_fkey
      FOREIGN KEY (coach_user_id)
      REFERENCES public.profiles(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS teams_coach_user_id_idx
  ON public.teams(coach_user_id);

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

CREATE OR REPLACE FUNCTION public.validate_team_coach_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.coach_user_id IS NOT NULL THEN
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
  ELSIF TG_OP = 'UPDATE'
        AND NEW.coach_user_id IS DISTINCT FROM OLD.coach_user_id
        AND COALESCE(public.current_user_role(), '') <> 'admin'
        AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only an administrator can change a team coach assignment.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_team_coach_assignment ON public.teams;
CREATE TRIGGER validate_team_coach_assignment
BEFORE INSERT OR UPDATE OF coach_user_id ON public.teams
FOR EACH ROW EXECUTE FUNCTION public.validate_team_coach_assignment();
