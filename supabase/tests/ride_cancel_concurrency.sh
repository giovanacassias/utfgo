#!/usr/bin/env bash
# Run against a disposable, migrated Supabase database as postgres:
# PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres PGDATABASE=postgres bash supabase/tests/ride_cancel_concurrency.sh
set -euo pipefail

psql_test() {
  psql -X -q -A -t -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"
}

driver=20300000-0000-4000-8000-000000000001
passenger=20300000-0000-4000-8000-000000000002
meeting_point=20300000-0000-4000-8000-000000000003
ride=20300000-0000-4000-8000-000000000004
booking=20300000-0000-4000-8000-000000000005
winner_name="ride_cancel_winner_$$"
contender_name="ride_cancel_contender_$$"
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
DELETE FROM public.wallets WHERE user_id IN ('$driver', '$passenger');
DELETE FROM public.users WHERE id IN ('$driver', '$passenger');
DELETE FROM auth.users WHERE id IN ('$driver', '$passenger');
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
VALUES ('$driver', 'driver-us13-concurrency@example.test'),
       ('$passenger', 'passenger-us13-concurrency@example.test');
UPDATE public.users SET role = 'DRIVER' WHERE id = '$driver';
INSERT INTO public.meeting_points (id, name, address, latitude, longitude)
VALUES ('$meeting_point', 'Meeting point', 'Address', 0, 0);
INSERT INTO public.rides (id, driver_id, meeting_point_id, direction, departure_time, total_seats)
VALUES ('$ride', '$driver', '$meeting_point', 'TO_CAMPUS', clock_timestamp() + interval '30 minutes', 2);
INSERT INTO public.bookings (id, ride_id, passenger_id, token_cost, status)
VALUES ('$booking', '$ride', '$passenger', 3, 'PENDING');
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
cancel="SELECT * FROM public.cancel_ride('$ride');"

wait_for_sql() {
  local query=$1 attempt
  for ((attempt=0; attempt<100; attempt++)); do
    [[ $(psql_test -c "$query") == t ]] && return 0
    sleep 0.05
  done
  return 1
}

reset_fixtures() {
  psql_test <<SQL
BEGIN;
UPDATE public.rides SET status = 'SCHEDULED', departure_time = clock_timestamp() + interval '30 minutes' WHERE id = '$ride';
UPDATE public.bookings SET status = 'PENDING' WHERE id = '$booking';
UPDATE public.wallets SET token_balance = 0, penalty_points = 0 WHERE user_id IN ('$driver', '$passenger');
COMMIT;
SQL
}

run_race() {
  local label=$1 winner=$2 contender=$3 expected_result=$4 expected_state=$5
  local contender_succeeded=true actual_state
  local wait_mode=${6:-block}

  mkfifo "$workdir/winner.sql"
  exec 3<>"$workdir/winner.sql"
  PGAPPNAME="$winner_name" psql_test <"$workdir/winner.sql" 3>&- >"$workdir/winner.log" 2>&1 &
  winner_pid=$!
  printf '%s\n' "$session_setup" "$winner" 'SELECT 20303 AS ready;' >&3
  if ! wait_for_sql "SELECT EXISTS (SELECT FROM pg_stat_activity
      WHERE application_name = '$winner_name' AND state = 'idle in transaction'
        AND query = 'SELECT 20303 AS ready;')"; then
    cat "$workdir/winner.log" >&2
    return 1
  fi

  PGAPPNAME="$contender_name" psql_test >"$workdir/contender.log" 2>&1 <<SQL &
$session_setup
$contender
COMMIT;
SQL
  contender_pid=$!
  if [[ "$wait_mode" == no-wait ]]; then
    # The booking row winner has not committed. Cancellation must fail before
    # release, otherwise it can invert the existing booking-to-ride lock order.
    wait "$contender_pid" || contender_succeeded=false
    contender_pid=
  else
    if ! wait_for_sql "SELECT EXISTS (SELECT FROM pg_stat_activity AS contender
        JOIN pg_stat_activity AS winner ON winner.pid = ANY(pg_blocking_pids(contender.pid))
        WHERE contender.application_name = '$contender_name' AND winner.application_name = '$winner_name')"; then
      cat "$workdir/winner.log" "$workdir/contender.log" >&2
      return 1
    fi
    if [[ "$wait_mode" == departure ]]; then
      psql_test -c 'SELECT pg_sleep(3.1);' >/dev/null
    fi
  fi

  printf '%s\n' 'COMMIT;' '\q' >&3
  exec 3>&-
  if ! wait "$winner_pid"; then
    cat "$workdir/winner.log" >&2
    return 1
  fi
  winner_pid=
  rm -f -- "$workdir/winner.sql"

  if [[ -n "$contender_pid" ]]; then
    wait "$contender_pid" || contender_succeeded=false
    contender_pid=
  fi
  actual_state=$(psql_test -c "SELECT ride.status, booking.status, passenger_wallet.token_balance, driver_wallet.penalty_points
      FROM public.rides AS ride
      JOIN public.bookings AS booking ON booking.ride_id = ride.id
      JOIN public.wallets AS passenger_wallet ON passenger_wallet.user_id = booking.passenger_id
      JOIN public.wallets AS driver_wallet ON driver_wallet.user_id = ride.driver_id
      WHERE ride.id = '$ride' AND booking.id = '$booking';")

  local result_matches=false
  if [[ "$expected_result" == PT409:* || "$expected_result" == 55P03:* ]]; then
    if ! "$contender_succeeded" && grep -Fq "$expected_result" "$workdir/contender.log"; then
      result_matches=true
    fi
  elif "$contender_succeeded" && grep -Fxq "$expected_result" "$workdir/contender.log"; then
    result_matches=true
  fi

  if ! "$result_matches" || [[ "$actual_state" != "$expected_state" ]]; then
    printf '%s\n' "$label failed (state=$actual_state, expected=$expected_state)" >&2
    cat "$workdir/winner.log" "$workdir/contender.log" >&2
    return 1
  fi
  printf '%s\n' "$label passed"
}

run_race 'Concurrent cancellation retries' "$cancel" "$cancel" 'CANCELLED|0|0|t' 'CANCELLED|CANCELLED|3|2'

reset_fixtures
run_race 'Cancellation before confirmation' "$cancel" "$confirm" 'PT409: booking_ride_cancelled' 'CANCELLED|CANCELLED|3|2'

reset_fixtures
run_race 'Cancellation before completion' "$cancel" \
  "UPDATE public.bookings SET status = 'COMPLETED' WHERE id = '$booking' RETURNING status;" \
  'PT409: booking_ride_cancelled' 'CANCELLED|CANCELLED|3|2'

for terminal_status in COMPLETED NO_SHOW; do
  terminal_update="SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{\"role\":\"service_role\"}';
UPDATE public.bookings SET status = '$terminal_status' WHERE id = '$booking' RETURNING status;"

  reset_fixtures
  run_race "Cancellation before service update to $terminal_status" "$cancel" "$terminal_update" \
    'PT409: booking_ride_cancelled' 'CANCELLED|CANCELLED|3|2'

  reset_fixtures
  run_race "Service update to $terminal_status before cancellation" "$terminal_update" "$cancel" \
    'CANCELLED|2|0|f' "CANCELLED|$terminal_status|0|2"
done

reset_fixtures
run_race 'Confirmation before cancellation' "$confirm" "$cancel" 'CANCELLED|2|1|f' 'CANCELLED|CANCELLED|3|2'

reset_fixtures
run_race 'Departure arrives while cancellation waits for another ride update' \
  "RESET SESSION AUTHORIZATION; UPDATE public.rides SET departure_time = clock_timestamp() + interval '3 seconds' WHERE id = '$ride';" \
  "$cancel" 'PT409: ride_cancel_window_closed' 'SCHEDULED|PENDING|0|0' departure

reset_fixtures
run_race 'Cancellation contends with an in-flight booking writer' \
  "SELECT id FROM public.bookings WHERE id = '$booking' FOR NO KEY UPDATE;" \
  "$cancel" '55P03: could not obtain lock' 'SCHEDULED|PENDING|0|0' no-wait
result=$(psql_test -c "$session_setup $cancel COMMIT;")
[[ "$result" == 'CANCELLED|2|1|f' ]]
printf '%s\n' 'Cancellation retry after booking writer released its lock passed'
