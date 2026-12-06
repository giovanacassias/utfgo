-- Domain schema for UTFgo. User-facing financial and booking writes are server-mediated.

CREATE TABLE public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  email text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  campus text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'PASSENGER' CHECK (role IN ('PASSENGER', 'DRIVER', 'ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'BANNED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.driver_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE RESTRICT,
  cnh_number text NOT NULL CHECK (length(trim(cnh_number)) > 0),
  crlv_number text NOT NULL CHECK (length(trim(crlv_number)) > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  approved_at timestamptz,
  CHECK ((status = 'APPROVED') = (approved_at IS NOT NULL))
);

CREATE TABLE public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE RESTRICT,
  token_balance integer NOT NULL DEFAULT 0 CHECK (token_balance >= 0),
  penalty_points integer NOT NULL DEFAULT 0 CHECK (penalty_points >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  tokens_count integer NOT NULL CHECK (tokens_count > 0),
  amount_cents integer NOT NULL CHECK (amount_cents = tokens_count * 200),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  gateway_payment_id text UNIQUE,
  method text NOT NULL CHECK (method IN ('PIX', 'CREDIT_CARD')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  tokens_count integer NOT NULL CHECK (tokens_count > 0),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  pix_key text NOT NULL CHECK (length(trim(pix_key)) > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'REJECTED')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE TABLE public.meeting_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  address text NOT NULL CHECK (length(trim(address)) > 0),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  meeting_point_id uuid NOT NULL REFERENCES public.meeting_points(id) ON DELETE RESTRICT,
  direction text NOT NULL CHECK (direction IN ('TO_CAMPUS', 'FROM_CAMPUS')),
  departure_time timestamptz NOT NULL,
  total_seats integer NOT NULL CHECK (total_seats BETWEEN 1 AND 4),
  status text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES public.rides(id) ON DELETE RESTRICT,
  passenger_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  token_cost integer NOT NULL CHECK (token_cost > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED_REFUND', 'DISMISSED')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX driver_profiles_status_idx ON public.driver_profiles(status);
CREATE INDEX orders_user_created_idx ON public.orders(user_id, created_at DESC);
CREATE INDEX payments_order_idx ON public.payments(order_id);
CREATE INDEX payouts_user_requested_idx ON public.payouts(user_id, requested_at DESC);
CREATE INDEX rides_driver_departure_idx ON public.rides(driver_id, departure_time);
CREATE INDEX rides_search_idx ON public.rides(status, departure_time, meeting_point_id);
CREATE INDEX bookings_passenger_created_idx ON public.bookings(passenger_id, created_at DESC);
CREATE INDEX bookings_ride_status_idx ON public.bookings(ride_id, status);

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'ADMIN' AND u.status = 'ACTIVE'
  );
$$;
REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sync_auth_user_to_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data ->> 'name', ''))
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_auth_user_to_profile() FROM PUBLIC;

CREATE TRIGGER auth_user_profile_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.sync_auth_user_to_profile();

CREATE TRIGGER auth_user_email_synced
AFTER UPDATE OF email ON auth.users
FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION public.sync_auth_user_to_profile();

CREATE OR REPLACE FUNCTION public.create_wallet_for_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.wallets (user_id) VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_wallet_for_user() FROM PUBLIC;

CREATE TRIGGER user_wallet_created
AFTER INSERT ON public.users
FOR EACH ROW EXECUTE FUNCTION public.create_wallet_for_user();

CREATE OR REPLACE FUNCTION public.guard_user_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_active_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() = OLD.id
     AND NEW.id = OLD.id
     AND NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Only the account owner may edit public profile fields; role and status require an administrator.';
END;
$$;
REVOKE ALL ON FUNCTION public.guard_user_profile_update() FROM PUBLIC;

CREATE TRIGGER users_profile_update_guard
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_update();

CREATE OR REPLACE FUNCTION public.guard_driver_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_active_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() = OLD.user_id
     AND NEW.id = OLD.id
     AND NEW.user_id = OLD.user_id
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.approved_at IS NOT DISTINCT FROM OLD.approved_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Only the profile owner may edit documents; approval fields require an administrator.';
END;
$$;
REVOKE ALL ON FUNCTION public.guard_driver_profile_update() FROM PUBLIC;

CREATE TRIGGER driver_profiles_update_guard
BEFORE UPDATE ON public.driver_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_driver_profile_update();

CREATE OR REPLACE FUNCTION public.guard_ride_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_active_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.id = OLD.id
     AND NEW.driver_id = OLD.driver_id
     AND NEW.meeting_point_id = OLD.meeting_point_id
     AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A ride owner cannot change ride identity, owner, or meeting point.';
END;
$$;
REVOKE ALL ON FUNCTION public.guard_ride_update() FROM PUBLIC;

CREATE TRIGGER rides_update_guard
BEFORE UPDATE ON public.rides
FOR EACH ROW EXECUTE FUNCTION public.guard_ride_update();

CREATE OR REPLACE FUNCTION public.guard_booking_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ride_owner uuid;
BEGIN
  IF auth.role() = 'service_role' OR public.is_active_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.ride_id IS DISTINCT FROM OLD.ride_id
     OR NEW.passenger_id IS DISTINCT FROM OLD.passenger_id
     OR NEW.token_cost IS DISTINCT FROM OLD.token_cost
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Booking identity, owner, cost, and creation time are immutable.';
  END IF;
  IF auth.uid() = OLD.passenger_id THEN
    IF NEW.status = 'CANCELLED' AND OLD.status IN ('PENDING', 'CONFIRMED') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Passengers may only cancel their own pending or confirmed booking.';
  END IF;
  SELECT r.driver_id INTO v_ride_owner FROM public.rides r WHERE r.id = OLD.ride_id;
  IF auth.uid() = v_ride_owner AND NEW.status IN ('CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Only the passenger, ride owner, or administrator may perform this booking update.';
END;
$$;
REVOKE ALL ON FUNCTION public.guard_booking_update() FROM PUBLIC;

CREATE TRIGGER bookings_update_guard
BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.guard_booking_update();

CREATE OR REPLACE FUNCTION public.can_create_ride(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_user_id = auth.uid()
     AND EXISTS (
       SELECT 1 FROM public.users u
       JOIN public.driver_profiles d ON d.user_id = u.id
       WHERE u.id = p_user_id AND u.status = 'ACTIVE' AND d.status = 'APPROVED'
     );
$$;
REVOKE ALL ON FUNCTION public.can_create_ride(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_create_ride(uuid) TO authenticated, service_role;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_read_self_or_admin ON public.users
FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_active_admin());
CREATE POLICY users_update_self_or_admin ON public.users
FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_active_admin())
WITH CHECK (id = auth.uid() OR public.is_active_admin());

CREATE POLICY driver_profiles_read_self_or_admin ON public.driver_profiles
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY driver_profiles_insert_self ON public.driver_profiles
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND status = 'PENDING' AND approved_at IS NULL);
CREATE POLICY driver_profiles_update_self_or_admin ON public.driver_profiles
FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR public.is_active_admin())
WITH CHECK (user_id = auth.uid() OR public.is_active_admin());

CREATE POLICY wallets_read_self_or_admin ON public.wallets
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_active_admin());

CREATE POLICY orders_read_self_or_admin ON public.orders
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY orders_create_self ON public.orders
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND status = 'PENDING');

CREATE POLICY payments_read_owner_or_admin ON public.payments
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_id AND (o.user_id = auth.uid() OR public.is_active_admin())
  )
);

CREATE POLICY payouts_read_self_or_admin ON public.payouts
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_active_admin());

CREATE POLICY meeting_points_read_active_or_admin ON public.meeting_points
FOR SELECT TO authenticated
USING (is_active OR public.is_active_admin());
CREATE POLICY meeting_points_insert_admin ON public.meeting_points
FOR INSERT TO authenticated
WITH CHECK (public.is_active_admin());
CREATE POLICY meeting_points_update_admin ON public.meeting_points
FOR UPDATE TO authenticated
USING (public.is_active_admin())
WITH CHECK (public.is_active_admin());

CREATE POLICY rides_read_authenticated ON public.rides
FOR SELECT TO authenticated
USING (true);
CREATE POLICY rides_insert_approved_driver ON public.rides
FOR INSERT TO authenticated
WITH CHECK (
  driver_id = auth.uid()
  AND status = 'SCHEDULED'
  AND public.can_create_ride(driver_id)
  AND EXISTS (SELECT 1 FROM public.meeting_points mp WHERE mp.id = meeting_point_id AND mp.is_active)
);
CREATE POLICY rides_update_owner ON public.rides
FOR UPDATE TO authenticated
USING (driver_id = auth.uid())
WITH CHECK (driver_id = auth.uid());

CREATE POLICY bookings_read_participant_or_admin ON public.bookings
FOR SELECT TO authenticated
USING (
  passenger_id = auth.uid()
  OR public.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
);
CREATE POLICY bookings_update_participant_or_admin ON public.bookings
FOR UPDATE TO authenticated
USING (
  passenger_id = auth.uid()
  OR public.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
)
WITH CHECK (
  passenger_id = auth.uid()
  OR public.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
);

CREATE POLICY disputes_read_passenger_or_admin ON public.disputes
FOR SELECT TO authenticated
USING (
  public.is_active_admin()
  OR EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = booking_id AND b.passenger_id = auth.uid()
  )
);
CREATE POLICY disputes_insert_passenger ON public.disputes
FOR INSERT TO authenticated
WITH CHECK (
  status = 'OPEN' AND admin_notes IS NULL
  AND EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = booking_id AND b.passenger_id = auth.uid() AND b.status = 'COMPLETED'
  )
);
CREATE POLICY disputes_update_admin ON public.disputes
FOR UPDATE TO authenticated
USING (public.is_active_admin())
WITH CHECK (public.is_active_admin());

GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT ON public.users TO authenticated;
GRANT UPDATE (name, campus, role, status) ON public.users TO authenticated;
GRANT SELECT ON public.driver_profiles TO authenticated;
GRANT INSERT (user_id, cnh_number, crlv_number) ON public.driver_profiles TO authenticated;
GRANT UPDATE (cnh_number, crlv_number, status, approved_at) ON public.driver_profiles TO authenticated;
GRANT SELECT ON public.wallets TO authenticated;
GRANT SELECT, INSERT (user_id, tokens_count, amount_cents) ON public.orders TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT SELECT ON public.payouts TO authenticated;
GRANT SELECT ON public.meeting_points TO authenticated;
GRANT INSERT (name, address, latitude, longitude, is_active) ON public.meeting_points TO authenticated;
GRANT UPDATE (name, address, latitude, longitude, is_active) ON public.meeting_points TO authenticated;
GRANT SELECT ON public.rides TO authenticated;
GRANT INSERT (driver_id, meeting_point_id, direction, departure_time, total_seats) ON public.rides TO authenticated;
GRANT UPDATE (direction, departure_time, total_seats, status) ON public.rides TO authenticated;
GRANT SELECT ON public.bookings TO authenticated;
GRANT UPDATE (status) ON public.bookings TO authenticated;
GRANT SELECT (id, booking_id, reason, status, created_at) ON public.disputes TO authenticated;
GRANT INSERT (booking_id, reason) ON public.disputes TO authenticated;
GRANT UPDATE (status, admin_notes) ON public.disputes TO authenticated;

GRANT ALL ON public.users, public.driver_profiles, public.wallets, public.orders, public.payments,
  public.payouts, public.meeting_points, public.rides, public.bookings, public.disputes TO service_role;

-- Link existing Auth accounts to domain profiles without exposing account data in tool output.
INSERT INTO public.users (id, email, name)
SELECT u.id, COALESCE(u.email, ''), COALESCE(u.raw_user_meta_data ->> 'name', '')
FROM auth.users u
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;

INSERT INTO public.wallets (user_id)
SELECT u.id FROM public.users u
ON CONFLICT (user_id) DO NOTHING;
