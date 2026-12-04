-- Academy-wide calendar events for holidays, special events and deadlines.
-- Training, fixtures and tournaments continue to use their existing tables.

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  event_type text NOT NULL CHECK (event_type IN ('academy_event', 'holiday', 'deadline')),
  event_date date NOT NULL,
  end_date date,
  start_time time,
  end_time time,
  all_day boolean NOT NULL DEFAULT false,
  venue text CHECK (venue IS NULL OR char_length(venue) <= 180),
  age_group text,
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT calendar_events_date_range_check
    CHECK (end_date IS NULL OR end_date >= event_date)
);

CREATE INDEX IF NOT EXISTS calendar_events_event_date_idx
  ON public.calendar_events(event_date);
CREATE INDEX IF NOT EXISTS calendar_events_age_group_idx
  ON public.calendar_events(age_group);

CREATE OR REPLACE FUNCTION public.set_calendar_event_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_calendar_event_updated_at ON public.calendar_events;
CREATE TRIGGER set_calendar_event_updated_at
BEFORE UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.set_calendar_event_updated_at();

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Calendar events visible by role" ON public.calendar_events;
CREATE POLICY "Calendar events visible by role"
  ON public.calendar_events
  FOR SELECT TO authenticated
  USING (
    public.current_user_role() IN ('admin', 'staff')
    OR (
      public.current_user_role() = 'coach'
      AND (age_group IS NULL OR public.coach_can_access_age_group(age_group))
    )
    OR (
      public.current_user_role() = 'parent'
      AND is_published = true
      AND (
        age_group IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.parent_players pp
          JOIN public.players p ON p.id = pp.player_id
          WHERE pp.parent_id = auth.uid()
            AND p.age_group = calendar_events.age_group
        )
      )
    )
  );

DROP POLICY IF EXISTS "Staff create calendar events" ON public.calendar_events;
CREATE POLICY "Staff create calendar events"
  ON public.calendar_events
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('admin', 'staff')
    OR (
      public.current_user_role() = 'coach'
      AND (age_group IS NULL OR public.coach_can_access_age_group(age_group))
    )
  );

DROP POLICY IF EXISTS "Staff update calendar events" ON public.calendar_events;
CREATE POLICY "Staff update calendar events"
  ON public.calendar_events
  FOR UPDATE TO authenticated
  USING (
    public.current_user_role() IN ('admin', 'staff')
    OR (
      public.current_user_role() = 'coach'
      AND (age_group IS NULL OR public.coach_can_access_age_group(age_group))
    )
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'staff')
    OR (
      public.current_user_role() = 'coach'
      AND (age_group IS NULL OR public.coach_can_access_age_group(age_group))
    )
  );

DROP POLICY IF EXISTS "Staff delete calendar events" ON public.calendar_events;
CREATE POLICY "Staff delete calendar events"
  ON public.calendar_events
  FOR DELETE TO authenticated
  USING (
    public.current_user_role() IN ('admin', 'staff')
    OR (
      public.current_user_role() = 'coach'
      AND (age_group IS NULL OR public.coach_can_access_age_group(age_group))
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
