CREATE OR REPLACE FUNCTION private.guard_ride_total_seats_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := auth.uid();
  confirmed_count bigint;
BEGIN
  IF caller_id IS NULL
     OR OLD.driver_id IS DISTINCT FROM caller_id
     OR NEW.driver_id IS DISTINCT FROM caller_id THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_seat_edit_requires_owner';
  END IF;

  IF OLD.status <> 'SCHEDULED' OR NEW.status <> 'SCHEDULED' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_seat_edit_requires_scheduled';
  END IF;

  -- The AFTER trigger runs with the row locked. Read the wall clock after any lock wait.
  IF LEAST(OLD.departure_time, NEW.departure_time) <= pg_catalog.clock_timestamp() + INTERVAL '60 minutes' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_seat_edit_window_closed';
  END IF;

  SELECT counts.confirmed_count INTO STRICT confirmed_count
  FROM private.get_confirmed_booking_counts(ARRAY[NEW.id]) AS counts;

  IF NEW.total_seats < confirmed_count THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_seat_edit_below_confirmed_count';
  END IF;

  RETURN NULL;
END;
$$;

DROP FUNCTION public.update_ride_total_seats(uuid, integer);

CREATE FUNCTION public.update_ride_total_seats(p_ride_id uuid, p_total_seats jsonb DEFAULT NULL)
RETURNS TABLE (total_seats integer, available_seats integer)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  requested_total numeric;
  saved_total_seats integer;
BEGIN
  IF pg_catalog.jsonb_typeof(p_total_seats) IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'ride_seat_edit_invalid_total';
  END IF;

  requested_total := p_total_seats::numeric;
  IF requested_total < 1 OR requested_total > 4 OR requested_total <> pg_catalog.trunc(requested_total) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'ride_seat_edit_invalid_total';
  END IF;

  UPDATE public.rides AS ride
  SET total_seats = requested_total::integer
  WHERE ride.id = p_ride_id AND ride.driver_id = auth.uid()
  RETURNING ride.total_seats INTO saved_total_seats;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_seat_edit_requires_owner';
  END IF;

  RETURN QUERY
  SELECT saved_total_seats, saved_total_seats - counts.confirmed_count::integer
  FROM private.get_confirmed_booking_counts(ARRAY[p_ride_id]) AS counts;
END;
$$;

REVOKE ALL ON FUNCTION public.update_ride_total_seats(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_ride_total_seats(uuid, jsonb) TO authenticated;
