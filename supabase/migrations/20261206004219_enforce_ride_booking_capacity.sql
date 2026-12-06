CREATE FUNCTION private.guard_booking_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ride_capacity integer;
  confirmed_count bigint;
BEGIN
  -- Use the same ride row as seat edits. Writing a row version also prevents
  -- fixed-snapshot transactions from validating against an earlier confirmation.
  UPDATE public.rides AS ride
  SET status = ride.status
  WHERE ride.id = NEW.ride_id
  RETURNING ride.total_seats INTO STRICT ride_capacity;

  -- This AFTER trigger counts the new confirmation and any committed while waiting.
  SELECT count(*) INTO confirmed_count
  FROM public.bookings AS booking
  WHERE booking.ride_id = NEW.ride_id
    AND booking.status = 'CONFIRMED';

  IF confirmed_count > ride_capacity THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'booking_capacity_exceeded';
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_booking_capacity() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER bookings_capacity_insert_guard
AFTER INSERT ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'CONFIRMED')
EXECUTE FUNCTION private.guard_booking_capacity();

CREATE TRIGGER bookings_capacity_update_guard
AFTER UPDATE OF status, ride_id ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'CONFIRMED' AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.ride_id IS DISTINCT FROM NEW.ride_id))
EXECUTE FUNCTION private.guard_booking_capacity();
