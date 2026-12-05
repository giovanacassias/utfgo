CREATE OR REPLACE FUNCTION private.can_create_ride(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.users AS u
      JOIN public.driver_profiles AS d ON d.user_id = u.id
      WHERE u.id = p_user_id
        AND u.role = 'DRIVER'
        AND u.status = 'ACTIVE'
        AND d.status = 'APPROVED'
        AND pg_catalog.btrim(d.cnh_number) <> ''
        AND pg_catalog.btrim(d.crlv_number) <> ''
    );
$function$;

CREATE OR REPLACE FUNCTION private.can_create_ride(
  p_user_id uuid,
  p_departure_time timestamp with time zone,
  p_meeting_point_id uuid,
  p_total_seats integer
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR p_user_id IS DISTINCT FROM auth.uid()
     OR p_departure_time IS NULL
     OR p_meeting_point_id IS NULL
     OR p_total_seats IS NULL
     OR NOT private.can_create_ride(p_user_id)
     OR p_total_seats NOT BETWEEN 1 AND 4
     OR p_departure_time < pg_catalog.statement_timestamp() + INTERVAL '90 minutes'
     OR NOT EXISTS (
       SELECT 1
       FROM public.meeting_points AS mp
       WHERE mp.id = p_meeting_point_id
         AND mp.is_active
     )
  THEN
    RETURN false;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.rides AS r
    WHERE r.driver_id = p_user_id
      AND r.status IN ('SCHEDULED', 'IN_PROGRESS')
      AND r.departure_time > p_departure_time - INTERVAL '30 minutes'
      AND r.departure_time < p_departure_time + INTERVAL '30 minutes'
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.can_create_ride(uuid, timestamp with time zone, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.can_create_ride(uuid, timestamp with time zone, uuid, integer)
  TO authenticated;

DROP POLICY IF EXISTS rides_read_authenticated ON public.rides;
CREATE POLICY rides_read_authenticated
  ON public.rides
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (status = 'SCHEDULED' OR driver_id = auth.uid());

DROP POLICY IF EXISTS rides_insert_approved_driver ON public.rides;
CREATE POLICY rides_insert_approved_driver
  ON public.rides
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    driver_id = auth.uid()
    AND status = 'SCHEDULED'
    AND private.can_create_ride(driver_id, departure_time, meeting_point_id, total_seats)
  );
