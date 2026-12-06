#!/usr/bin/env bash
# Run against a disposable, migrated Supabase database as postgres:
# PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres PGDATABASE=postgres bash supabase/tests/ride_seat_concurrency.sh
set -euo pipefail

psql_test() {
  psql -X -q -A -t -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"
}

driver=19300000-0000-4000-8000-000000000001
ride=19300000-0000-4000-8000-000000000002
booking=19300000-0000-4000-8000-000000000012
meeting_point=19300000-0000-4000-8000-000000000003
first_passenger=19300000-0000-4000-8000-000000000004
second_passenger=19300000-0000-4000-8000-000000000005
winner_name="ride_seats_winner_$$"
contender_name="ride_seats_contender_$$"
workdir=$(mktemp -d)
winner_pid=
contender_pid=
fixtures_created=false

cleanup() {
  exec 3>&-
  if [[ -n "$winner_pid" ]]; then
    kill "$winner_pid" 2>/dev/null || true
    wait "$winner_pid" 2>/dev/null || true
  fi
  if [[ -n "$contender_pid" ]]; then
    kill "$contender_pid" 2>/dev/null || true
    wait "$contender_pid" 2>/dev/null || true
  fi
  if "$fixtures_created"; then
    psql_test <<SQL
BEGIN;
DELETE FROM public.bookings WHERE ride_id = '$ride';
DELETE FROM public.rides WHERE id = '$ride';
DELETE FROM public.meeting_points WHERE id = '$meeting_point';
DELETE FROM public.wallets WHERE user_id IN ('$driver', '$first_passenger', '$second_passenger');
DELETE FROM public.users WHERE id IN ('$driver', '$first_passenger', '$second_passenger');
DELETE FROM auth.users WHERE id IN ('$driver', '$first_passenger', '$second_passenger');
COMMIT;
SQL
  fi
  rm -f -- "$workdir/winner.sql" "$workdir/winner.log" "$workdir/contender.log"
  rmdir -- "$workdir"
}
trap cleanup EXIT

psql_test <<SQL
BEGIN;
INSERT INTO auth.users (id, email)
VALUES ('$driver', 'driver-us12-concurrency@example.test'),
       ('$first_passenger', 'first-us12-concurrency@example.test'),
       ('$second_passenger', 'second-us12-concurrency@example.test');
UPDATE public.users SET role = 'DRIVER' WHERE id = '$driver';
INSERT INTO public.meeting_points (id, name, address, latitude, longitude)
VALUES ('$meeting_point', 'Meeting point', 'Address', 0, 0);
INSERT INTO public.rides (id, driver_id, meeting_point_id, direction, departure_time, total_seats)
VALUES ('$ride', '$driver', '$meeting_point',
        'TO_CAMPUS', clock_timestamp() + INTERVAL '2 hours', 2);
INSERT INTO public.bookings (id, ride_id, passenger_id, token_cost, status)
VALUES ('19300000-0000-4000-8000-000000000011', '$ride',
        '$first_passenger', 1, 'CONFIRMED'),
       ('$booking', '$ride', '$second_passenger', 1, 'PENDING');
COMMIT;
SQL
fixtures_created=true

session_setup="
SET statement_timeout = '10s';
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{\"sub\":\"$driver\",\"role\":\"authenticated\"}';"
confirm="UPDATE public.bookings SET status = 'CONFIRMED' WHERE id = '$booking' RETURNING status;"
reduce_via_rpc="SELECT * FROM public.update_ride_total_seats('$ride', '1'::jsonb);"
reduce_directly="UPDATE public.rides SET total_seats = 1 WHERE id = '$ride' RETURNING total_seats;"

wait_for_sql() {
  local query=$1 attempt
  for ((attempt=0; attempt<100; attempt++)); do
    [[ $(psql_test -c "$query") == t ]] && return 0
    sleep 0.05
  done
  return 1
}

run_race() {
  local label=$1 winner=$2 contender=$3 expected_error=$4 expected_state=$5
  local waited=true contender_succeeded=true actual_state

  mkfifo "$workdir/winner.sql"
  # Keep the first transaction open while the second one reaches the ride lock.
  exec 3<>"$workdir/winner.sql"
  PGAPPNAME="$winner_name" psql_test <"$workdir/winner.sql" 3>&- >"$workdir/winner.log" 2>&1 &
  winner_pid=$!
  printf '%s\n' "$session_setup" "$winner" 'SELECT 19303 AS ready;' >&3
  if ! wait_for_sql "SELECT EXISTS (SELECT FROM pg_stat_activity
      WHERE application_name = '$winner_name' AND state = 'idle in transaction'
        AND query = 'SELECT 19303 AS ready;')"; then
    cat "$workdir/winner.log" >&2
    return 1
  fi

  PGAPPNAME="$contender_name" psql_test >"$workdir/contender.log" 2>&1 <<SQL &
$session_setup
$contender
COMMIT;
SQL
  contender_pid=$!
  wait_for_sql "SELECT EXISTS (SELECT FROM pg_stat_activity AS contender
      JOIN pg_stat_activity AS winner ON winner.pid = ANY(pg_blocking_pids(contender.pid))
      WHERE contender.application_name = '$contender_name' AND winner.application_name = '$winner_name')" ||
    waited=false

  printf '%s\n' 'COMMIT;' '\q' >&3
  exec 3>&-
  if ! wait "$winner_pid"; then
    cat "$workdir/winner.log" >&2
    return 1
  fi
  winner_pid=
  rm -f -- "$workdir/winner.sql"

  wait "$contender_pid" || contender_succeeded=false
  contender_pid=
  actual_state=$(psql_test -c "SELECT total_seats, booking.status,
      (SELECT count(*) FROM public.bookings WHERE ride_id = '$ride' AND status = 'CONFIRMED')
      FROM public.rides JOIN public.bookings AS booking ON booking.ride_id = rides.id
      WHERE rides.id = '$ride' AND booking.id = '$booking';")

  local result_matches=$contender_succeeded
  if [[ -n "$expected_error" ]]; then
    result_matches=false
    if ! "$contender_succeeded" && grep -Fq "PT409: $expected_error" "$workdir/contender.log"; then
      result_matches=true
    fi
  fi
  if ! "$waited" || ! "$result_matches" || [[ "$actual_state" != "$expected_state" ]]; then
    printf '%s\n' "$label failed (waited=$waited, state=$actual_state, expected=$expected_state)" >&2
    cat "$workdir/winner.log" "$workdir/contender.log" >&2
    return 1
  fi

  printf '%s\n' "$label passed"
}

failures=0
run_race 'Confirmation before RPC reduction' "$confirm" "$reduce_via_rpc" \
  ride_seat_edit_below_confirmed_count '2|CONFIRMED|2' || failures=$((failures + 1))

psql_test -c "BEGIN;
SET LOCAL request.jwt.claims = '{\"sub\":\"$driver\",\"role\":\"authenticated\"}';
UPDATE public.rides SET total_seats = 2 WHERE id = '$ride';
UPDATE public.bookings SET status = 'PENDING' WHERE id = '$booking';
COMMIT;"
run_race 'Direct reduction before confirmation without a seat' "$reduce_directly" "$confirm" \
  booking_capacity_exceeded '1|PENDING|1' || failures=$((failures + 1))

psql_test -c "BEGIN;
SET LOCAL request.jwt.claims = '{\"sub\":\"$driver\",\"role\":\"authenticated\"}';
UPDATE public.rides SET total_seats = 3 WHERE id = '$ride';
UPDATE public.bookings SET status = 'PENDING' WHERE id = '$booking';
COMMIT;"
run_race 'RPC reduction before confirmation with a seat' \
  "SELECT * FROM public.update_ride_total_seats('$ride', '2'::jsonb);" "$confirm" \
  '' '2|CONFIRMED|2' || failures=$((failures + 1))

((failures == 0))
