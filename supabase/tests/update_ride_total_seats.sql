BEGIN;

-- Run on a disposable Supabase database as postgres with psql -v ON_ERROR_STOP=1.
-- Freeze PostgreSQL's wall clock for exact boundary assertions, then restore it by rolling back.
CREATE OR REPLACE FUNCTION pg_catalog.clock_timestamp()
RETURNS timestamptz
LANGUAGE sql VOLATILE PARALLEL SAFE
AS $$ SELECT TIMESTAMPTZ '2030-01-01 12:00:00+00' $$;

INSERT INTO auth.users (id, email)
VALUES ('19000000-0000-4000-8000-000000000001', 'driver-us12@example.test'),
       ('19000000-0000-4000-8000-000000000002', 'other-us12@example.test');

UPDATE public.users SET role = 'DRIVER'
WHERE id IN ('19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000002');

INSERT INTO public.meeting_points (id, name, address, latitude, longitude)
VALUES ('19000000-0000-4000-8000-000000000003', 'Meeting point', 'Address', 0, 0);

INSERT INTO public.rides (id, driver_id, meeting_point_id, direction, departure_time, total_seats, status)
SELECT ride.id, '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000003',
       'TO_CAMPUS', pg_catalog.clock_timestamp() + ride.departure_offset, 2, ride.status
FROM (VALUES
  ('19000000-0000-4000-8000-000000000061'::uuid, INTERVAL '61 minutes', 'SCHEDULED'),
  ('19000000-0000-4000-8000-000000000060'::uuid, INTERVAL '60 minutes', 'SCHEDULED'),
  ('19000000-0000-4000-8000-000000000059'::uuid, INTERVAL '59 minutes', 'SCHEDULED'),
  ('19000000-0000-4000-8000-000000000062'::uuid, INTERVAL '61 minutes', 'CANCELLED')
) AS ride(id, departure_offset, status);

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

DO $$
DECLARE
  scenario record;
BEGIN
  FOR scenario IN
    SELECT *
    FROM (VALUES
      ('19000000-0000-4000-8000-000000000060'::uuid, 'ride_seat_edit_window_closed'),
      ('19000000-0000-4000-8000-000000000059'::uuid, 'ride_seat_edit_window_closed'),
      ('19000000-0000-4000-8000-000000000062'::uuid, 'ride_seat_edit_requires_scheduled')
    ) AS cases(ride_id, expected_message)
  LOOP
    BEGIN
      UPDATE public.rides SET total_seats = 3 WHERE id = scenario.ride_id;
      RAISE EXCEPTION 'Direct update accepted for % (expected %)', scenario.ride_id, scenario.expected_message;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> scenario.expected_message THEN
        RAISE;
      END IF;
    END;

    BEGIN
      PERFORM public.update_ride_total_seats(scenario.ride_id, '3'::jsonb);
      RAISE EXCEPTION 'RPC accepted for % (expected %)', scenario.ride_id, scenario.expected_message;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> scenario.expected_message THEN
        RAISE;
      END IF;
    END;
  END LOOP;
END;
$$;

DO $$
DECLARE
  ride_id constant uuid := '19000000-0000-4000-8000-000000000061';
BEGIN
  IF (SELECT result.total_seats FROM public.update_ride_total_seats(ride_id, '3'::jsonb) AS result) IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Owner RPC did not return the saved total at 61 minutes';
  END IF;

  IF (SELECT total_seats FROM public.rides WHERE id = ride_id) IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Owner RPC did not persist the new total at 61 minutes';
  END IF;

  UPDATE public.rides SET total_seats = 4 WHERE id = ride_id;
  IF (SELECT total_seats FROM public.rides WHERE id = ride_id) IS DISTINCT FROM 4 THEN
    RAISE EXCEPTION 'Owner direct update did not persist the new total at 61 minutes';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  BEGIN
    PERFORM public.update_ride_total_seats(ride_id, '1'::jsonb);
    RAISE EXCEPTION 'RPC accepted another user';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  UPDATE public.rides SET total_seats = 1 WHERE id = ride_id;
  IF FOUND THEN
    RAISE EXCEPTION 'Direct update reached another user''s ride';
  END IF;
END;
$$;

SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

DO $$
BEGIN
  BEGIN
    UPDATE public.rides
    SET total_seats = 3, departure_time = pg_catalog.clock_timestamp() + INTERVAL '61 minutes'
    WHERE id = '19000000-0000-4000-8000-000000000060';
    RAISE EXCEPTION 'Direct update used the new departure time to edit after the deadline';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_seat_edit_window_closed' THEN
      RAISE;
    END IF;
  END;

  BEGIN
    UPDATE public.rides
    SET total_seats = 3, status = 'SCHEDULED'
    WHERE id = '19000000-0000-4000-8000-000000000062';
    RAISE EXCEPTION 'Direct update used the new status to edit a cancelled ride';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_seat_edit_requires_scheduled' THEN
      RAISE;
    END IF;
  END;
END;
$$;

SELECT pg_catalog.set_config('request.jwt.claims', '{}', true);

DO $$
DECLARE
  ride_id constant uuid := '19000000-0000-4000-8000-000000000061';
BEGIN
  BEGIN
    PERFORM public.update_ride_total_seats(ride_id, '1'::jsonb);
    RAISE EXCEPTION 'RPC accepted an authenticated role without an authenticated user';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  UPDATE public.rides SET total_seats = 1 WHERE id = ride_id;
  IF FOUND THEN
    RAISE EXCEPTION 'Direct update reached a ride without an authenticated user';
  END IF;
END;
$$;

SET LOCAL ROLE anon;

DO $$
BEGIN
  BEGIN
    PERFORM public.update_ride_total_seats('19000000-0000-4000-8000-000000000061', '1'::jsonb);
    RAISE EXCEPTION 'RPC accepted an anonymous role';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

ROLLBACK;
