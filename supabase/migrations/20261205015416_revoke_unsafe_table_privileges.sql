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
