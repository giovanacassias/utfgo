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
