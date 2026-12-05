-- Keep the privileged count in the private schema. The REST function runs as its caller.
CREATE OR REPLACE FUNCTION private.get_confirmed_booking_counts(p_ride_ids uuid[])
RETURNS TABLE (ride_id uuid, confirmed_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, count(b.id)
  FROM public.rides AS r
  LEFT JOIN public.bookings AS b
    ON b.ride_id = r.id
   AND b.status = 'CONFIRMED'
  WHERE r.id = ANY(p_ride_ids)
    AND auth.uid() IS NOT NULL
    AND (r.driver_id = auth.uid() OR r.status = 'SCHEDULED')
  GROUP BY r.id;
$$;

REVOKE ALL ON FUNCTION private.get_confirmed_booking_counts(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_confirmed_booking_counts(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_confirmed_booking_counts(p_ride_ids uuid[])
RETURNS TABLE (ride_id uuid, confirmed_count bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT counts.ride_id, counts.confirmed_count
  FROM private.get_confirmed_booking_counts(p_ride_ids) AS counts;
$$;

REVOKE ALL ON FUNCTION public.get_confirmed_booking_counts(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_confirmed_booking_counts(uuid[]) TO authenticated;
