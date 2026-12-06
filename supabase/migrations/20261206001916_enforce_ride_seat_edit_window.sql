CREATE FUNCTION private.guard_ride_total_seats_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := auth.uid();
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

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_ride_total_seats_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER rides_total_seats_update_guard
AFTER UPDATE OF total_seats ON public.rides
FOR EACH ROW EXECUTE FUNCTION private.guard_ride_total_seats_update();

CREATE FUNCTION public.update_ride_total_seats(p_ride_id uuid, p_total_seats integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  saved_total_seats integer;
BEGIN
  UPDATE public.rides AS ride
  SET total_seats = p_total_seats
  WHERE ride.id = p_ride_id AND ride.driver_id = auth.uid()
  RETURNING ride.total_seats INTO saved_total_seats;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_seat_edit_requires_owner';
  END IF;

  RETURN saved_total_seats;
END;
$$;

REVOKE ALL ON FUNCTION public.update_ride_total_seats(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_ride_total_seats(uuid, integer) TO authenticated;
