-- Optional masterclass selection for new player registrations.
ALTER TABLE public.player_registrations
  ADD COLUMN IF NOT EXISTS masterclass_selected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS masterclass_type text,
  ADD COLUMN IF NOT EXISTS masterclass_fee integer NOT NULL DEFAULT 0;

ALTER TABLE public.player_registrations
  DROP CONSTRAINT IF EXISTS player_registrations_masterclass_type_check;

ALTER TABLE public.player_registrations
  ADD CONSTRAINT player_registrations_masterclass_type_check
  CHECK (
    (masterclass_selected = false AND masterclass_type IS NULL AND masterclass_fee = 0)
    OR
    (masterclass_selected = true AND masterclass_type IS NOT NULL AND masterclass_type IN ('outfield', 'goalkeeper') AND masterclass_fee = 30)
  );
