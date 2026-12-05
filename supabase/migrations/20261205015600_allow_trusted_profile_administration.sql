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
