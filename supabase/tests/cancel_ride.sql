BEGIN;

-- This test runs only in a disposable database as postgres. Freeze the exact
-- boundaries at SQL call time. The system function is restored by ROLLBACK.
CREATE OR REPLACE FUNCTION pg_catalog.clock_timestamp()
RETURNS timestamptz
LANGUAGE sql VOLATILE
AS $$ SELECT current_setting('utfgo.test_clock')::timestamptz $$;

SELECT set_config('utfgo.test_clock', '2030-01-01 08:00:00+00', true);

INSERT INTO auth.users (id, email)
SELECT ('20000000-0000-4000-8000-00000000000' || number)::uuid,
       'us13-' || number || '@example.test'
FROM generate_series(1, 5) AS users(number);
UPDATE public.users SET role = 'DRIVER' WHERE id = '20000000-0000-4000-8000-000000000005';
UPDATE public.wallets SET token_balance = 10, penalty_points = 1
WHERE user_id::text LIKE '20000000-0000-4000-8000-00000000000%';

INSERT INTO public.meeting_points (id, name, address, latitude, longitude)
VALUES ('20000000-0000-4000-8000-000000000010', 'Meeting point', 'Address', 0, 0);

INSERT INTO public.rides (id, driver_id, meeting_point_id, direction, departure_time, total_seats, status)
SELECT ('20000000-0000-4000-8000-00000000002' || ride.number)::uuid,
       '20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000010',
       'TO_CAMPUS', clock_timestamp() + ride.minutes * interval '1 minute', 4, ride.status
FROM (VALUES (1, 61, 'SCHEDULED'), (2, 60, 'SCHEDULED'), (3, 59, 'SCHEDULED'),
             (4, 0, 'SCHEDULED'), (5, -1, 'SCHEDULED'), (6, 80, 'IN_PROGRESS'),
             (7, 80, 'COMPLETED'), (8, 80, 'EXPIRED'), (9, 50, 'SCHEDULED'))
     AS ride(number, minutes, status);

INSERT INTO public.bookings (ride_id, passenger_id, token_cost, status)
SELECT ride.id, ('20000000-0000-4000-8000-00000000000' || booking.passenger)::uuid,
       booking.cost, booking.status
FROM public.rides AS ride
CROSS JOIN (VALUES (1, 2, 'PENDING'), (1, 3, 'CONFIRMED'), (2, 7, 'CONFIRMED'),
                   (2, 11, 'COMPLETED'), (3, 13, 'NO_SHOW'), (4, 17, 'CANCELLED'))
     AS booking(passenger, cost, status)
WHERE ride.id::text LIKE '20000000-0000-4000-8000-00000000002%';

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000005","role":"authenticated"}', true);

DO $$
DECLARE
  ride_number integer;
  departure_at timestamptz;
BEGIN
  -- A scheduled ride outside the edit window can still be rescheduled.
  UPDATE public.rides
  SET departure_time = clock_timestamp() + interval '120 minutes'
  WHERE id = '20000000-0000-4000-8000-000000000021'
  RETURNING departure_time INTO STRICT departure_at;
  IF departure_at IS DISTINCT FROM clock_timestamp() + interval '120 minutes' THEN
    RAISE EXCEPTION 'A permitted departure change was not saved';
  END IF;
  UPDATE public.rides
  SET departure_time = clock_timestamp() + interval '61 minutes'
  WHERE id = '20000000-0000-4000-8000-000000000021';

  FOREACH ride_number IN ARRAY ARRAY[2, 3, 9] LOOP
    BEGIN
      UPDATE public.rides SET departure_time = clock_timestamp() + interval '120 minutes'
      WHERE id = ('20000000-0000-4000-8000-00000000002' || ride_number)::uuid;
      RAISE EXCEPTION 'A departure change was accepted inside the edit window for ride %', ride_number;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> 'ride_departure_edit_window_closed' THEN RAISE; END IF;
    END;
  END LOOP;

  BEGIN
    UPDATE public.rides SET departure_time = clock_timestamp() + interval '60 minutes'
    WHERE id = '20000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'A departure change to exactly 60 minutes was accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_departure_edit_window_closed' THEN RAISE; END IF;
  END;

  FOREACH ride_number IN ARRAY ARRAY[7, 8] LOOP
    BEGIN
      UPDATE public.rides SET status = 'SCHEDULED'
      WHERE id = ('20000000-0000-4000-8000-00000000002' || ride_number)::uuid;
      RAISE EXCEPTION 'Reopening terminal ride % was accepted', ride_number;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'ride_terminal_status_immutable' THEN RAISE; END IF;
    END;
  END LOOP;

  BEGIN
    UPDATE public.rides SET departure_time = clock_timestamp() + interval '120 minutes'
    WHERE id = '20000000-0000-4000-8000-000000000028';
    RAISE EXCEPTION 'A departure change for an expired ride was accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'ride_departure_edit_requires_scheduled' THEN RAISE; END IF;
  END;
END;
$$;

DO $$
DECLARE
  target_ride_id uuid;
  saved record;
  ride_number integer;
  expected_points integer;
  passenger_number integer;
  expected_balance integer;
  actual_balance integer;
  driver_claims constant text := current_setting('request.jwt.claims');
  booking_status text;
BEGIN
  FOR ride_number IN 1..3 LOOP
    target_ride_id := ('20000000-0000-4000-8000-00000000002' || ride_number)::uuid;
    expected_points := CASE WHEN ride_number = 3 THEN 2 ELSE 0 END;

    SELECT * INTO STRICT saved FROM public.cancel_ride(target_ride_id);
    IF (saved.status, saved.penalty_points_added, saved.refunded_bookings, saved.already_cancelled)
       IS DISTINCT FROM ('CANCELLED', expected_points, 3, false) THEN
      RAISE EXCEPTION 'Unexpected cancellation result for ride %: %', ride_number, saved;
    END IF;
    IF (SELECT penalty_points FROM public.wallets WHERE user_id = auth.uid())
       IS DISTINCT FROM (1 + expected_points) THEN
      RAISE EXCEPTION 'Unexpected driver penalty after ride %', ride_number;
    END IF;
    IF (SELECT ride.status FROM public.rides AS ride WHERE ride.id = target_ride_id) IS DISTINCT FROM 'CANCELLED' THEN
      RAISE EXCEPTION 'Ride % was not cancelled', ride_number;
    END IF;

    -- Wallets are visible only to their owners. Check every balance before
    -- the next cancellation can affect it.
    FOR passenger_number IN 1..4 LOOP
      PERFORM set_config('request.jwt.claims', json_build_object(
        'sub', '20000000-0000-4000-8000-00000000000' || passenger_number,
        'role', 'authenticated'
      )::text, true);
      expected_balance := 10 + ride_number * CASE passenger_number WHEN 1 THEN 5 WHEN 2 THEN 7 ELSE 0 END;
      SELECT token_balance INTO STRICT actual_balance FROM public.wallets WHERE user_id = auth.uid();
      IF actual_balance IS DISTINCT FROM expected_balance THEN
        RAISE EXCEPTION 'Unexpected refund for passenger % after ride %: got %, expected %',
          passenger_number, ride_number, actual_balance, expected_balance;
      END IF;
    END LOOP;
    PERFORM set_config('request.jwt.claims', driver_claims, true);
  END LOOP;

  SELECT * INTO STRICT saved FROM public.cancel_ride(target_ride_id);
  IF (saved.status, saved.penalty_points_added, saved.refunded_bookings, saved.already_cancelled)
     IS DISTINCT FROM ('CANCELLED', 0, 0, true) THEN
    RAISE EXCEPTION 'Unexpected repeated cancellation result: %', saved;
  END IF;

  FOR ride_number IN 4..8 LOOP
    BEGIN
      PERFORM public.cancel_ride(('20000000-0000-4000-8000-00000000002' || ride_number)::uuid);
      RAISE EXCEPTION 'Ride % was cancelled after departure or in a disallowed status', ride_number;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> (CASE WHEN ride_number < 6 THEN 'ride_cancel_window_closed'
                        ELSE 'ride_cancel_requires_scheduled' END) THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  BEGIN
    UPDATE public.rides SET status = 'CANCELLED' WHERE id = '20000000-0000-4000-8000-000000000029';
    RAISE EXCEPTION 'Direct ride cancellation was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.rides SET status = 'SCHEDULED' WHERE id = target_ride_id;
    RAISE EXCEPTION 'Direct reopening of cancelled ride was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.bookings SET status = 'CONFIRMED'
    WHERE bookings.ride_id = target_ride_id AND token_cost = 2;
    RAISE EXCEPTION 'Direct confirmation on a cancelled ride was accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    IF SQLERRM <> 'booking_ride_cancelled' THEN RAISE; END IF;
  END;

  FOREACH booking_status IN ARRAY ARRAY['COMPLETED', 'NO_SHOW'] LOOP
    BEGIN
      UPDATE public.bookings SET status = booking_status
      WHERE bookings.ride_id = target_ride_id AND token_cost = 2;
      RAISE EXCEPTION 'A refunded booking could transition to %', booking_status;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> 'booking_ride_cancelled' THEN RAISE; END IF;
    END;
  END LOOP;

  BEGIN
    UPDATE public.wallets SET token_balance = 99 WHERE user_id = auth.uid();
    RAISE EXCEPTION 'Direct wallet update was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;

SELECT set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DO $$
DECLARE
  ride_number integer;
BEGIN
  FOREACH ride_number IN ARRAY ARRAY[3, 9] LOOP
    BEGIN
      PERFORM public.cancel_ride(('20000000-0000-4000-8000-00000000002' || ride_number)::uuid);
      RAISE EXCEPTION 'Cancellation was allowed for a user who does not own the ride';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'ride_cancel_requires_owner' THEN RAISE; END IF;
    END;
  END LOOP;
END;
$$;

RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.cancel_ride('20000000-0000-4000-8000-000000000029');
    RAISE EXCEPTION 'Anonymous ride cancellation was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;

RESET SESSION AUTHORIZATION;

DO $$
DECLARE
  booking_status text;
  target_ride_id constant uuid := '20000000-0000-4000-8000-000000000029';
BEGIN
  FOREACH booking_status IN ARRAY ARRAY['CONFIRMED', 'PENDING'] LOOP
    BEGIN
      INSERT INTO public.bookings (ride_id, passenger_id, token_cost, status)
      VALUES ('20000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000004',
              1, booking_status);
      RAISE EXCEPTION 'Trusted direct insertion created a % booking on a cancelled ride', booking_status;
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      IF SQLERRM <> 'booking_ride_cancelled' THEN RAISE; END IF;
    END;
  END LOOP;

  IF (SELECT array_agg(ride.status ORDER BY ride.id) FROM public.rides AS ride
      WHERE ride.id BETWEEN '20000000-0000-4000-8000-000000000024' AND target_ride_id)
     IS DISTINCT FROM ARRAY['SCHEDULED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'SCHEDULED'] THEN
    RAISE EXCEPTION 'A rejected cancellation changed a ride status';
  END IF;

  IF (SELECT array_agg(wallet.token_balance ORDER BY wallet.user_id)
      FROM public.wallets AS wallet WHERE wallet.user_id::text LIKE '20000000-0000-4000-8000-00000000000%')
     IS DISTINCT FROM ARRAY[25, 31, 10, 10, 10] THEN
    RAISE EXCEPTION 'Refunds did not credit the exact token costs, exactly once';
  END IF;
  IF (SELECT penalty_points FROM public.wallets WHERE user_id = '20000000-0000-4000-8000-000000000005')
     IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Repeating or rejecting cancellations changed the driver penalty';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings AS booking
    WHERE booking.ride_id IN ('20000000-0000-4000-8000-000000000021',
                              '20000000-0000-4000-8000-000000000022',
                              '20000000-0000-4000-8000-000000000023')
      AND booking.status <> CASE booking.token_cost WHEN 11 THEN 'COMPLETED' WHEN 13 THEN 'NO_SHOW' ELSE 'CANCELLED' END
  ) THEN
    RAISE EXCEPTION 'Active bookings were not cancelled or terminal bookings were changed';
  END IF;
  IF (SELECT count(*) FROM public.bookings AS booking
      WHERE booking.ride_id >= '20000000-0000-4000-8000-000000000024'
        AND booking.ride_id <= target_ride_id AND booking.status IN ('PENDING', 'CONFIRMED')) <> 18 THEN
    RAISE EXCEPTION 'A rejected cancellation changed bookings';
  END IF;
END;
$$;

-- Force a write failure after cancellation has begun. No status or balance may persist.
CREATE FUNCTION pg_temp.reject_penalty()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'test_rejected_penalty';
END;
$$;
CREATE TRIGGER test_reject_penalty
BEFORE UPDATE ON public.wallets
FOR EACH ROW WHEN (NEW.penalty_points <> OLD.penalty_points)
EXECUTE FUNCTION pg_temp.reject_penalty();

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.cancel_ride('20000000-0000-4000-8000-000000000029');
    RAISE EXCEPTION 'Cancellation succeeded despite a wallet write failure';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM <> 'test_rejected_penalty' THEN RAISE; END IF;
  END;
END;
$$;
RESET SESSION AUTHORIZATION;

DO $$
DECLARE
  target_ride_id constant uuid := '20000000-0000-4000-8000-000000000029';
BEGIN
  IF (SELECT ride.status FROM public.rides AS ride WHERE ride.id = target_ride_id) IS DISTINCT FROM 'SCHEDULED'
     OR (SELECT count(*) FROM public.bookings AS booking
         WHERE booking.ride_id = target_ride_id AND booking.status IN ('PENDING', 'CONFIRMED')) <> 3
     OR (SELECT array_agg(wallet.token_balance ORDER BY wallet.user_id)
         FROM public.wallets AS wallet WHERE wallet.user_id::text LIKE '20000000-0000-4000-8000-00000000000%')
        IS DISTINCT FROM ARRAY[25, 31, 10, 10, 10]
     OR (SELECT penalty_points FROM public.wallets WHERE user_id = '20000000-0000-4000-8000-000000000005')
        IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Wallet failure did not roll back the whole cancellation';
  END IF;
END;
$$;

ROLLBACK;
