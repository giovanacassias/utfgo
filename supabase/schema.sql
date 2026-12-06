-- UTFgo domain schema and access rules for a fresh Supabase project.
-- Supabase Auth must already be initialized. Apply versioned migrations to an existing database.

BEGIN;

-- create_domain_tables_and_rls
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

-- harden_rls_helper_functions
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_active_admin()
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
REVOKE ALL ON FUNCTION private.is_active_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_active_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.can_create_ride(p_user_id uuid)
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
REVOKE ALL ON FUNCTION private.can_create_ride(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.can_create_ride(uuid) TO authenticated, service_role;

DROP POLICY users_read_self_or_admin ON public.users;
DROP POLICY users_update_self_or_admin ON public.users;
DROP POLICY driver_profiles_read_self_or_admin ON public.driver_profiles;
DROP POLICY driver_profiles_update_self_or_admin ON public.driver_profiles;
DROP POLICY wallets_read_self_or_admin ON public.wallets;
DROP POLICY orders_read_self_or_admin ON public.orders;
DROP POLICY payments_read_owner_or_admin ON public.payments;
DROP POLICY payouts_read_self_or_admin ON public.payouts;
DROP POLICY meeting_points_read_active_or_admin ON public.meeting_points;
DROP POLICY meeting_points_insert_admin ON public.meeting_points;
DROP POLICY meeting_points_update_admin ON public.meeting_points;
DROP POLICY rides_insert_approved_driver ON public.rides;
DROP POLICY bookings_read_participant_or_admin ON public.bookings;
DROP POLICY bookings_update_participant_or_admin ON public.bookings;
DROP POLICY disputes_read_passenger_or_admin ON public.disputes;
DROP POLICY disputes_update_admin ON public.disputes;

CREATE POLICY users_read_self_or_admin ON public.users
FOR SELECT TO authenticated
USING (id = auth.uid() OR private.is_active_admin());
CREATE POLICY users_update_self_or_admin ON public.users
FOR UPDATE TO authenticated
USING (id = auth.uid() OR private.is_active_admin())
WITH CHECK (id = auth.uid() OR private.is_active_admin());

CREATE POLICY driver_profiles_read_self_or_admin ON public.driver_profiles
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_active_admin());
CREATE POLICY driver_profiles_update_self_or_admin ON public.driver_profiles
FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR private.is_active_admin())
WITH CHECK (user_id = auth.uid() OR private.is_active_admin());

CREATE POLICY wallets_read_self_or_admin ON public.wallets
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_active_admin());

CREATE POLICY orders_read_self_or_admin ON public.orders
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_active_admin());

CREATE POLICY payments_read_owner_or_admin ON public.payments
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_id AND (o.user_id = auth.uid() OR private.is_active_admin())
  )
);

CREATE POLICY payouts_read_self_or_admin ON public.payouts
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_active_admin());

CREATE POLICY meeting_points_read_active_or_admin ON public.meeting_points
FOR SELECT TO authenticated
USING (is_active OR private.is_active_admin());
CREATE POLICY meeting_points_insert_admin ON public.meeting_points
FOR INSERT TO authenticated
WITH CHECK (private.is_active_admin());
CREATE POLICY meeting_points_update_admin ON public.meeting_points
FOR UPDATE TO authenticated
USING (private.is_active_admin())
WITH CHECK (private.is_active_admin());

CREATE POLICY rides_insert_approved_driver ON public.rides
FOR INSERT TO authenticated
WITH CHECK (
  driver_id = auth.uid()
  AND status = 'SCHEDULED'
  AND private.can_create_ride(driver_id)
  AND EXISTS (SELECT 1 FROM public.meeting_points mp WHERE mp.id = meeting_point_id AND mp.is_active)
);

CREATE POLICY bookings_read_participant_or_admin ON public.bookings
FOR SELECT TO authenticated
USING (
  passenger_id = auth.uid()
  OR private.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
);
CREATE POLICY bookings_update_participant_or_admin ON public.bookings
FOR UPDATE TO authenticated
USING (
  passenger_id = auth.uid()
  OR private.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
)
WITH CHECK (
  passenger_id = auth.uid()
  OR private.is_active_admin()
  OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.driver_id = auth.uid())
);

CREATE POLICY disputes_read_passenger_or_admin ON public.disputes
FOR SELECT TO authenticated
USING (
  private.is_active_admin()
  OR EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = booking_id AND b.passenger_id = auth.uid()
  )
);
CREATE POLICY disputes_update_admin ON public.disputes
FOR UPDATE TO authenticated
USING (private.is_active_admin())
WITH CHECK (private.is_active_admin());

CREATE OR REPLACE FUNCTION public.guard_user_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_driver_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_ride_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_booking_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ride_owner uuid;
BEGIN
  IF auth.role() = 'service_role' OR private.is_active_admin() THEN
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

DROP FUNCTION public.is_active_admin();
DROP FUNCTION public.can_create_ride(uuid);

-- revoke_unsafe_table_privileges
-- Revoke Supabase's broad default table grants from existing domain tables.
REVOKE ALL PRIVILEGES ON TABLE
  public.users, public.driver_profiles, public.wallets, public.orders, public.payments,
  public.payouts, public.meeting_points, public.rides, public.bookings, public.disputes
FROM anon, authenticated;

REVOKE UPDATE (name, campus, role, status) ON TABLE public.users FROM authenticated;
REVOKE INSERT (user_id, cnh_number, crlv_number) ON TABLE public.driver_profiles FROM authenticated;
REVOKE UPDATE (cnh_number, crlv_number, status, approved_at) ON TABLE public.driver_profiles FROM authenticated;
REVOKE INSERT (user_id, tokens_count, amount_cents) ON TABLE public.orders FROM authenticated;
REVOKE INSERT (name, address, latitude, longitude, is_active) ON TABLE public.meeting_points FROM authenticated;
REVOKE UPDATE (name, address, latitude, longitude, is_active) ON TABLE public.meeting_points FROM authenticated;
REVOKE INSERT (driver_id, meeting_point_id, direction, departure_time, total_seats) ON TABLE public.rides FROM authenticated;
REVOKE UPDATE (direction, departure_time, total_seats, status) ON TABLE public.rides FROM authenticated;
REVOKE UPDATE (status) ON TABLE public.bookings FROM authenticated;
REVOKE SELECT (id, booking_id, reason, status, created_at) ON TABLE public.disputes FROM authenticated;
REVOKE INSERT (booking_id, reason) ON TABLE public.disputes FROM authenticated;
REVOKE UPDATE (status, admin_notes) ON TABLE public.disputes FROM authenticated;

GRANT SELECT ON public.users TO authenticated;
GRANT UPDATE (name, campus, role, status) ON TABLE public.users TO authenticated;
GRANT SELECT ON public.driver_profiles TO authenticated;
GRANT INSERT (user_id, cnh_number, crlv_number) ON TABLE public.driver_profiles TO authenticated;
GRANT UPDATE (cnh_number, crlv_number, status, approved_at) ON TABLE public.driver_profiles TO authenticated;
GRANT SELECT ON public.wallets TO authenticated;
GRANT SELECT ON public.orders TO authenticated;
GRANT INSERT (user_id, tokens_count, amount_cents) ON TABLE public.orders TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT SELECT ON public.payouts TO authenticated;
GRANT SELECT ON public.meeting_points TO authenticated;
GRANT INSERT (name, address, latitude, longitude, is_active) ON TABLE public.meeting_points TO authenticated;
GRANT UPDATE (name, address, latitude, longitude, is_active) ON TABLE public.meeting_points TO authenticated;
GRANT SELECT ON public.rides TO authenticated;
GRANT INSERT (driver_id, meeting_point_id, direction, departure_time, total_seats) ON TABLE public.rides TO authenticated;
GRANT UPDATE (direction, departure_time, total_seats, status) ON TABLE public.rides TO authenticated;
GRANT SELECT ON public.bookings TO authenticated;
GRANT UPDATE (status) ON TABLE public.bookings TO authenticated;
GRANT SELECT (id, booking_id, reason, status, created_at) ON TABLE public.disputes TO authenticated;
GRANT INSERT (booking_id, reason) ON TABLE public.disputes TO authenticated;
GRANT UPDATE (status, admin_notes) ON TABLE public.disputes TO authenticated;

-- allow_trusted_profile_administration
CREATE OR REPLACE FUNCTION public.guard_user_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF session_user IN ('postgres', 'supabase_admin')
     OR auth.role() = 'service_role'
     OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_driver_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF session_user IN ('postgres', 'supabase_admin')
     OR auth.role() = 'service_role'
     OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_ride_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF session_user IN ('postgres', 'supabase_admin')
     OR auth.role() = 'service_role'
     OR private.is_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.guard_booking_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ride_owner uuid;
BEGIN
  IF session_user IN ('postgres', 'supabase_admin')
     OR auth.role() = 'service_role'
     OR private.is_active_admin() THEN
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

-- get_confirmed_booking_counts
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

-- harden_ride_creation_authorization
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

ALTER POLICY rides_read_authenticated ON public.rides
  TO authenticated
  USING (status = 'SCHEDULED' OR driver_id = auth.uid());

ALTER POLICY rides_insert_approved_driver ON public.rides
  TO authenticated
  WITH CHECK (
    driver_id = auth.uid()
    AND status = 'SCHEDULED'
    AND private.can_create_ride(driver_id, departure_time, meeting_point_id, total_seats)
  );

-- enforce_ride_seat_edit_window
CREATE FUNCTION private.guard_ride_total_seats_update()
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

REVOKE ALL ON FUNCTION private.guard_ride_total_seats_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER rides_total_seats_update_guard
AFTER UPDATE OF total_seats ON public.rides
FOR EACH ROW EXECUTE FUNCTION private.guard_ride_total_seats_update();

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

-- enforce_ride_booking_capacity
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

-- cancel_ride_transactionally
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
