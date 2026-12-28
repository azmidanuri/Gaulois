-- Allow parents to withdraw eligible Masterclass applications safely.
ALTER TABLE public.masterclass_applications
  DROP CONSTRAINT IF EXISTS masterclass_applications_status_check;

ALTER TABLE public.masterclass_applications
  ADD CONSTRAINT masterclass_applications_status_check
  CHECK (status IN ('pending','reviewing','approved','rejected','withdrawn'));

CREATE OR REPLACE FUNCTION public.withdraw_masterclass_application(p_application_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'parent'
      AND is_active IS DISTINCT FROM false
  ) THEN
    RAISE EXCEPTION 'Only active parent accounts can withdraw Masterclass applications.';
  END IF;

  UPDATE public.masterclass_applications
  SET status = 'withdrawn',
      updated_at = now()
  WHERE id = p_application_id
    AND parent_id = auth.uid()
    AND status IN ('pending','reviewing')
    AND payment_status = 'unpaid';

  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_masterclass_application(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.withdraw_masterclass_application(uuid) TO authenticated;

COMMENT ON FUNCTION public.withdraw_masterclass_application(uuid) IS
  'Allows an active parent to withdraw only their own pending/reviewing unpaid Masterclass application.';
