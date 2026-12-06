BEGIN;

-- Run on a disposable Supabase database as postgres with psql -v ON_ERROR_STOP=1.
INSERT INTO auth.users (id, email)
VALUES ('19200000-0000-4000-8000-000000000001', 'driver-us12-capacity@example.test');

INSERT INTO auth.users (id, email)
SELECT ('19200000-0000-4000-8000-00000000001' || passenger_number)::uuid,
       'passenger-us12-capacity-' || passenger_number || '@example.test'
FROM pg_catalog.generate_series(1, 5) AS passengers(passenger_number);

UPDATE public.users SET role = 'DRIVER'
WHERE id = '19200000-0000-4000-8000-000000000001';

INSERT INTO public.meeting_points (id, name, address, latitude, longitude)
VALUES ('19200000-0000-4000-8000-000000000002', 'Meeting point', 'Address', 0, 0);

INSERT INTO public.rides (id, driver_id, meeting_point_id, direction, departure_time, total_seats)
SELECT ride.id, '19200000-0000-4000-8000-000000000001', '19200000-0000-4000-8000-000000000002',
       'TO_CAMPUS', pg_catalog.clock_timestamp() + INTERVAL '2 hours', ride.total_seats
FROM (VALUES
  ('19200000-0000-4000-8000-000000000003'::uuid, 2),
  ('19200000-0000-4000-8000-000000000004'::uuid, 4)
) AS ride(id, total_seats);

INSERT INTO public.bookings (ride_id, passenger_id, token_cost, status)
VALUES ('19200000-0000-4000-8000-000000000003', '19200000-0000-4000-8000-000000000011', 1, 'CONFIRMED');

INSERT INTO public.bookings (ride_id, passenger_id, token_cost, status)
SELECT '19200000-0000-4000-8000-000000000004',
       ('19200000-0000-4000-8000-00000000001' || passenger_number)::uuid,
       1, CASE WHEN passenger_number <= 2 THEN 'CONFIRMED' ELSE 'PENDING' END
FROM pg_catalog.generate_series(1, 5) AS passengers(passenger_number);

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"19200000-0000-4000-8000-000000000001","role":"authenticated"}', true);

DO $$
DECLARE
  ride_id constant uuid := '19200000-0000-4000-8000-000000000004';
BEGIN
  BEGIN
    UPDATE public.rides SET total_seats = 1 WHERE id = ride_id;
    RAISE EXCEPTION 'Direct update reduced the total below two confirmed bookings';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_seat_edit_below_confirmed_count' THEN
      RAISE;
    END IF;
  END;

  UPDATE public.rides SET total_seats = 2 WHERE id = ride_id;
  IF (SELECT ride.total_seats FROM public.rides AS ride WHERE ride.id = ride_id) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Direct update did not save the total equal to the confirmed count';
  END IF;
  UPDATE public.rides SET total_seats = 4 WHERE id = ride_id;
END;
$$;

DO $$
DECLARE
  ride_to_increase constant uuid := '19200000-0000-4000-8000-000000000003';
  ride_to_reduce constant uuid := '19200000-0000-4000-8000-000000000004';
  bookings_before jsonb;
  saved record;
  invalid_total jsonb;
  valid_total integer;
BEGIN
  SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(booking) ORDER BY booking.id)
  INTO bookings_before
  FROM public.bookings AS booking WHERE booking.ride_id = ride_to_reduce;

  SELECT * INTO STRICT saved
  FROM public.update_ride_total_seats(ride_to_increase, '4'::jsonb);
  IF saved.total_seats IS DISTINCT FROM 4 OR saved.available_seats IS DISTINCT FROM 3
     OR (SELECT ride.total_seats FROM public.rides AS ride WHERE ride.id = ride_to_increase) IS DISTINCT FROM 4 THEN
    RAISE EXCEPTION 'Increase to four did not persist four seats and return three available';
  END IF;

  SELECT * INTO STRICT saved
  FROM public.update_ride_total_seats(ride_to_reduce, '2'::jsonb);
  IF saved.total_seats IS DISTINCT FROM 2 OR saved.available_seats IS DISTINCT FROM 0
     OR (SELECT ride.total_seats FROM public.rides AS ride WHERE ride.id = ride_to_reduce) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Reduction to two did not persist two seats and return zero available';
  END IF;

  BEGIN
    PERFORM public.update_ride_total_seats(ride_to_reduce, '1'::jsonb);
    RAISE EXCEPTION 'RPC reduced the total below two confirmed bookings';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_seat_edit_below_confirmed_count' THEN
      RAISE;
    END IF;
  END;

  IF (SELECT ride.total_seats FROM public.rides AS ride WHERE ride.id = ride_to_reduce) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Rejected reduction changed the saved total';
  END IF;

  IF pg_catalog.jsonb_array_length(bookings_before) IS DISTINCT FROM 5
     OR (SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(booking) ORDER BY booking.id)
         FROM public.bookings AS booking WHERE booking.ride_id = ride_to_reduce) IS DISTINCT FROM bookings_before THEN
    RAISE EXCEPTION 'Reduction changed the two confirmed bookings or the three pending bookings';
  END IF;

  FOREACH valid_total IN ARRAY ARRAY[1, 3] LOOP
    SELECT * INTO STRICT saved
    FROM public.update_ride_total_seats(ride_to_increase, pg_catalog.to_jsonb(valid_total));
    IF saved.total_seats IS DISTINCT FROM valid_total OR saved.available_seats IS DISTINCT FROM valid_total - 1 THEN
      RAISE EXCEPTION 'RPC did not accept whole-number capacity %', valid_total;
    END IF;
  END LOOP;

  BEGIN
    PERFORM public.update_ride_total_seats(p_ride_id => ride_to_increase);
    RAISE EXCEPTION 'RPC accepted an omitted total';
  EXCEPTION WHEN SQLSTATE 'PT400' THEN
    IF SQLERRM <> 'ride_seat_edit_invalid_total' THEN
      RAISE;
    END IF;
  END;

  FOREACH invalid_total IN ARRAY ARRAY[NULL, 'null'::jsonb, '""', '0', '5', '2.5', '"2"', 'true'] LOOP
    BEGIN
      PERFORM public.update_ride_total_seats(ride_to_increase, invalid_total);
      RAISE EXCEPTION 'RPC accepted invalid capacity %', invalid_total;
    EXCEPTION WHEN SQLSTATE 'PT400' THEN
      IF SQLERRM <> 'ride_seat_edit_invalid_total' THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  IF (SELECT ride.total_seats FROM public.rides AS ride WHERE ride.id = ride_to_increase) IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Invalid input changed the saved total';
  END IF;

  IF pg_catalog.to_regprocedure('public.update_ride_total_seats(uuid,integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy integer RPC still exists';
  END IF;
END;
$$;

ROLLBACK;
