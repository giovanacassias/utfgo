BEGIN;

CREATE FUNCTION private.guard_ride_cancellation_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NULL;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF OLD.status = 'CANCELLED' OR NEW.status = 'CANCELLED' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_cancel_requires_rpc';
    END IF;
    IF OLD.status IN ('COMPLETED', 'EXPIRED') THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_terminal_status_immutable';
    END IF;
  END IF;

  IF OLD.departure_time IS DISTINCT FROM NEW.departure_time THEN
    IF OLD.status <> 'SCHEDULED' OR NEW.status <> 'SCHEDULED' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_departure_edit_requires_scheduled';
    END IF;
    IF LEAST(OLD.departure_time, NEW.departure_time) <= pg_catalog.clock_timestamp() + INTERVAL '60 minutes' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_departure_edit_window_closed';
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_ride_cancellation_rules() FROM PUBLIC, anon, authenticated, service_role;

-- Run after the row lock and after the seat edit guard.
CREATE TRIGGER rides_validate_cancellation_rules
AFTER UPDATE OF status, departure_time ON public.rides
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.departure_time IS DISTINCT FROM NEW.departure_time)
EXECUTE FUNCTION private.guard_ride_cancellation_rules();

CREATE FUNCTION private.cancel_ride(p_ride_id uuid)
RETURNS TABLE (status text, penalty_points_added integer, refunded_bookings integer, already_cancelled boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := auth.uid();
  ride_status text;
  departure_at timestamptz;
  cancelled_at timestamptz;
  applied_points integer := 0;
  refund_count integer := 0;
  wallet_change record;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_cancel_requires_owner';
  END IF;

  SELECT ride.status, ride.departure_time INTO ride_status, departure_at
  FROM public.rides AS ride
  WHERE ride.id = p_ride_id AND ride.driver_id = caller_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ride_cancel_requires_owner';
  END IF;

  IF ride_status = 'CANCELLED' THEN
    RETURN QUERY SELECT ride_status, 0, 0, true;
    RETURN;
  END IF;

  IF ride_status <> 'SCHEDULED' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_cancel_requires_scheduled';
  END IF;

  cancelled_at := pg_catalog.clock_timestamp();
  IF departure_at <= cancelled_at THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'ride_cancel_window_closed';
  END IF;

  IF departure_at < cancelled_at + INTERVAL '60 minutes' THEN
    applied_points := 2;
  END IF;

  -- Confirmation updates its booking before taking the ride lock. A concurrent
  -- booking writer that already holds a row lock must finish before a retry.
  PERFORM 1
  FROM public.bookings AS booking
  WHERE booking.ride_id = p_ride_id AND booking.status IN ('PENDING', 'CONFIRMED')
  FOR NO KEY UPDATE NOWAIT;

  UPDATE public.rides AS ride
  SET status = 'CANCELLED'
  WHERE ride.id = p_ride_id;

  FOR wallet_change IN
    WITH cancelled_bookings AS (
      UPDATE public.bookings AS booking
      SET status = 'CANCELLED'
      WHERE booking.ride_id = p_ride_id AND booking.status IN ('PENDING', 'CONFIRMED')
      RETURNING booking.passenger_id, booking.token_cost
    ), wallet_deltas AS (
      SELECT passenger_id AS user_id, token_cost, 0 AS points, 1 AS bookings
      FROM cancelled_bookings
      UNION ALL
      SELECT caller_id, 0, applied_points, 0 WHERE applied_points > 0
    )
    SELECT user_id, sum(token_cost) AS tokens, sum(points) AS points, sum(bookings) AS bookings
    FROM wallet_deltas
    GROUP BY user_id
    ORDER BY user_id
  LOOP
    UPDATE public.wallets AS wallet
    SET token_balance = wallet.token_balance + wallet_change.tokens,
        penalty_points = wallet.penalty_points + wallet_change.points,
        updated_at = cancelled_at
    WHERE wallet.user_id = wallet_change.user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'ride_cancel_wallet_missing';
    END IF;

    refund_count := refund_count + wallet_change.bookings;
  END LOOP;

  RETURN QUERY SELECT 'CANCELLED'::text, applied_points, refund_count, false;
END;
$$;

REVOKE ALL ON FUNCTION private.cancel_ride(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cancel_ride(uuid) TO authenticated;

CREATE FUNCTION public.cancel_ride(p_ride_id uuid)
RETURNS TABLE (status text, penalty_points_added integer, refunded_bookings integer, already_cancelled boolean)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT result.status, result.penalty_points_added, result.refunded_bookings, result.already_cancelled
  FROM private.cancel_ride(p_ride_id) AS result;
$$;

REVOKE ALL ON FUNCTION public.cancel_ride(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_ride(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_booking_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ride_capacity integer;
  ride_status text;
  confirmed_count bigint;
BEGIN
  -- Share the ride lock with cancellation and seat edits. A row version also
  -- prevents fixed-snapshot transactions from using older booking counts.
  UPDATE public.rides AS ride
  SET status = ride.status
  WHERE ride.id = NEW.ride_id
  RETURNING ride.total_seats, ride.status INTO STRICT ride_capacity, ride_status;

  IF ride_status = 'CANCELLED' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'booking_ride_cancelled';
  END IF;

  IF NEW.status = 'CONFIRMED' THEN
    SELECT count(*) INTO confirmed_count
    FROM public.bookings AS booking
    WHERE booking.ride_id = NEW.ride_id
      AND booking.status = 'CONFIRMED';

    IF confirmed_count > ride_capacity THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'booking_capacity_exceeded';
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER bookings_capacity_insert_guard
AFTER INSERT ON public.bookings
FOR EACH ROW
WHEN (NEW.status IN ('PENDING', 'CONFIRMED'))
EXECUTE FUNCTION private.guard_booking_capacity();

-- Check the caller before entering the security-definer trigger function.
-- Internal cancellation can mark bookings CANCELLED; client changes must also
-- take the ride lock before changing booking history.
CREATE OR REPLACE TRIGGER bookings_capacity_update_guard
AFTER UPDATE OF status, ride_id ON public.bookings
FOR EACH ROW
WHEN ((NEW.status IN ('PENDING', 'CONFIRMED') OR current_user IN ('anon', 'authenticated')) AND
      (OLD.status IS DISTINCT FROM NEW.status OR OLD.ride_id IS DISTINCT FROM NEW.ride_id))
EXECUTE FUNCTION private.guard_booking_capacity();

COMMIT;
