-- OPtioN! — Attendance.
--
-- The campus (buildings, rooms, timetable) is set up once, here in the backend, by the DSI team — see
-- supabase/campus.sql. Nothing about it is drawn or chosen in the app.
--
-- In class the professor only presses "Start session". The server finds the class on the timetable,
-- takes its room and that room's building, and opens a 45-minute check-in window (late after 10).
-- A student sees the session only if they are a student of that course AND their phone puts them inside
-- the building's radius. Every check-in is decided here (location, code, device), never in the browser.
--
-- "Students of a course" = enrolled in the option (selections.status = 'enrolled'), or, for a mandatory
-- course, every student of that Master's and year.
--
-- Tables
--   zones                 building outlines (GeoJSON Polygon / MultiPolygon, from OpenStreetMap) + buffer in metres
--   rooms                 classrooms, each inside one zone
--   timetable             weekly slots: course, weekday, start, end, room
--   attendance_sessions   one per class: course, room, who started it, check-in window, late after
--   attendance_secrets    the secret behind the rotating 6-character code (nobody can read it directly)
--   attendance_records    one per student per session: present / late / excused (absent = no record)
--   checkin_attempts      every check-in try, for the professor's "needs a look" list
--   student_devices       phones a student has used before (a new phone has to type the code once)
--
-- Functions the app calls (RPC)
--   professor: attendance_rooms, start_session, extend_session, end_session, attendance_code, mark_attendance
--   student:   sessions_near_me, check_in
-- Backend only (SQL editor): private.import_zones

-- ───────────────────────── Who is in a course ─────────────────────────

create function private.in_course(course text, student text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.courses c
    join public.profiles p on p.id = student and p.role = 'student' and p.active
    where c.id = course and (
      (c.group_id is null and p.programme_id = c.programme_id and p.year = c.year)
      or exists (select 1 from public.selections s where s.course_id = c.id and s.student_id = p.id and s.status = 'enrolled')
    )
  )
$$;

/** Professor of the course, or its director/assistant, or the DSI team. */
create function private.runs_attendance(course text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.teaches(course) or private.manages_course(course)
$$;

/** Campus clock: timetable times are Lisbon times. */
create function private.local_now() returns timestamp
language sql stable set search_path = '' as $$
  select now() at time zone 'Europe/Lisbon'
$$;

-- ───────────────────────── Campus (backend only) ─────────────────────────

create table public.zones (
  id text primary key default ('z_' || replace(gen_random_uuid()::text, '-', '')),
  campus text not null default 'Azurém',
  name text not null,                         -- e.g. "PED" (Complexo Pedagógico, blocks A, B, C merged)
  label text,                                 -- longer name shown to people
  geometry jsonb not null,                    -- GeoJSON geometry: Polygon or MultiPolygon, [lng, lat]
  buffer_m integer not null default 25 check (buffer_m between 0 and 300),
  created_at timestamptz not null default now(),
  unique (campus, name)
);

create table public.rooms (
  id text primary key default ('r_' || replace(gen_random_uuid()::text, '-', '')),
  campus text not null default 'Azurém',
  name text not null,                         -- e.g. "A1.04"
  zone_id text not null references public.zones (id) on delete restrict,
  unique (campus, name)
);

create table public.timetable (
  id text primary key default ('t_' || replace(gen_random_uuid()::text, '-', '')),
  course_id text not null references public.courses (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),   -- 1 = Monday … 7 = Sunday
  starts time not null,
  ends time not null check (ends > starts),
  room_id text not null references public.rooms (id) on delete restrict,
  unique (course_id, weekday, starts)
);

-- ───────────────────────── Sessions & records ─────────────────────────

create table public.attendance_sessions (
  id text primary key default ('as_' || replace(gen_random_uuid()::text, '-', '')),
  course_id text not null references public.courses (id) on delete cascade,
  started_by text references public.profiles (id) on delete set null,
  room_id text references public.rooms (id) on delete set null,
  zone_id text references public.zones (id) on delete set null,
  place text,                                 -- "A1.04 · Complexo Pedagógico", kept as it was on the day
  started_at timestamptz not null default now(),
  closes_at timestamptz not null,             -- end of the check-in window
  late_after_min integer not null default 10 check (late_after_min between 0 and 240),
  strict_mode boolean not null default false, -- exam mode (not in the app yet): everyone types the code
  ended_at timestamptz                        -- ended by the professor
);
create index attendance_sessions_course on public.attendance_sessions (course_id, started_at desc);

create table public.attendance_secrets (
  session_id text primary key references public.attendance_sessions (id) on delete cascade,
  secret text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
);

create table public.attendance_records (
  id text primary key default ('ar_' || replace(gen_random_uuid()::text, '-', '')),
  session_id text not null references public.attendance_sessions (id) on delete cascade,
  student_id text not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('present', 'late', 'excused')),
  method text not null check (method in ('tap', 'code', 'hand')),
  checked_in_at timestamptz not null default now(),
  distance_m integer,                         -- metres outside the building (0 = inside), when known
  accuracy_m integer,
  device_id text,
  marked_by text references public.profiles (id) on delete set null,
  unique (session_id, student_id)
);
create index attendance_records_student on public.attendance_records (student_id);

create table public.checkin_attempts (
  id bigint generated always as identity primary key,
  session_id text not null references public.attendance_sessions (id) on delete cascade,
  student_id text not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  outcome text not null,                      -- present / late / code / rejected
  reason text,
  lat double precision,
  lng double precision,
  accuracy_m integer,
  distance_m integer,
  device_id text
);
create index checkin_attempts_session on public.checkin_attempts (session_id, at desc);

create table public.student_devices (
  student_id text not null references public.profiles (id) on delete cascade,
  device_id text not null,
  first_seen timestamptz not null default now(),
  primary key (student_id, device_id)
);

-- ───────────────────────── Who sees what ─────────────────────────

alter table public.zones enable row level security;
alter table public.rooms enable row level security;
alter table public.timetable enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_secrets enable row level security;
alter table public.attendance_records enable row level security;
alter table public.checkin_attempts enable row level security;
alter table public.student_devices enable row level security;

-- zones, rooms, timetable, attendance_secrets, student_devices: no policies at all. The app can't read or
-- change them; the DSI team edits the campus in the Supabase SQL editor, and the functions below read it.

-- Sessions: the course's professor and managers see them all.
create policy "sessions: staff of the course" on public.attendance_sessions for select to authenticated
  using (private.runs_attendance(course_id));
-- Students never read an open session from the table (that would show it to students who aren't in the
-- room): they get open sessions only from sessions_near_me(). Finished ones they can read, for their history.
create policy "sessions: students, finished" on public.attendance_sessions for select to authenticated
  using ((ended_at is not null or closes_at <= now()) and private.in_course(course_id, private.my_id()));

-- Records: the course's professor and managers see all; a student sees their own.
create policy "records: staff of the course" on public.attendance_records for select to authenticated
  using (exists (select 1 from public.attendance_sessions s where s.id = session_id and private.runs_attendance(s.course_id)));
create policy "records: own" on public.attendance_records for select to authenticated
  using (student_id = private.my_id());

create policy "attempts: staff of the course" on public.checkin_attempts for select to authenticated
  using (exists (select 1 from public.attendance_sessions s where s.id = session_id and private.runs_attendance(s.course_id)));

-- All writes go through the functions below (security definer), so there are no insert/update policies.

-- ───────────────────────── Geometry & code ─────────────────────────

/** Metres from a point to a GeoJSON Polygon/MultiPolygon: 0 inside, else distance to the nearest edge. */
create function private.zone_distance(g jsonb, plat double precision, plng double precision) returns double precision
language plpgsql immutable set search_path = '' as $$
declare
  polys jsonb; poly jsonb; ring jsonb;
  i int; n int; inside boolean;
  k double precision := cos(radians(plat)) * 111320;
  x1 double precision; y1 double precision; x2 double precision; y2 double precision;
  dx double precision; dy double precision; t double precision; best double precision := 'infinity';
begin
  if g->>'type' = 'Polygon' then polys := jsonb_build_array(g->'coordinates');
  elsif g->>'type' = 'MultiPolygon' then polys := g->'coordinates';
  else return null;
  end if;
  for poly in select value from jsonb_array_elements(polys) loop
    inside := false;
    for ring in select value from jsonb_array_elements(poly) loop
      n := jsonb_array_length(ring);
      for i in 0 .. n - 1 loop
        -- local metres, with the student at (0, 0)
        x1 := ((ring->i->>0)::double precision - plng) * k;
        y1 := ((ring->i->>1)::double precision - plat) * 110540;
        x2 := ((ring->((i + 1) % n)->>0)::double precision - plng) * k;
        y2 := ((ring->((i + 1) % n)->>1)::double precision - plat) * 110540;
        if (y1 > 0) <> (y2 > 0) and x1 + (0 - y1) * (x2 - x1) / (y2 - y1) > 0 then
          inside := not inside;
        end if;
        dx := x2 - x1; dy := y2 - y1;
        t := case when dx * dx + dy * dy = 0 then 0 else greatest(0, least(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy))) end;
        best := least(best, sqrt((x1 + t * dx) ^ 2 + (y1 + t * dy) ^ 2));
      end loop;
    end loop;
    if inside then return 0; end if;
  end loop;
  return best;
end $$;

/** Metres beyond the zone's outline plus its buffer (0 = inside the radius). Null without a position. */
create function private.beyond_zone(zone text, plat double precision, plng double precision) returns double precision
language sql stable security definer set search_path = '' as $$
  select greatest(0, private.zone_distance(z.geometry, plat, plng) - z.buffer_m)
  from public.zones z where z.id = zone and plat is not null and plng is not null
$$;

/** The 6-character code for a 20-second slot (no I, L, O, 0 or 1, so it's easy to read off a screen). */
create function private.code_at(secret text, slot bigint) returns text
language sql immutable set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(decode(md5(secret || ':' || slot), 'hex'), i) % 31 + 1, 1), '' order by i)
  from generate_series(0, 5) i
$$;

create function private.code_slot() returns bigint
language sql volatile set search_path = '' as $$
  select floor(extract(epoch from clock_timestamp()) / 20)::bigint
$$;

/** Is the session still taking check-ins? */
create function private.session_open(s public.attendance_sessions) returns boolean
language sql stable set search_path = '' as $$
  select s.ended_at is null and now() < s.closes_at
$$;

/**
 * The course's room: the timetable slot happening now (from 15 min before it starts until it ends),
 * else its nearest slot in the week, so an extra class still lands in the usual room.
 */
create function private.course_slot(course text)
returns table (room_id text, zone_id text, place text, is_now boolean, weekday smallint, starts time, ends time, minutes_away integer)
language sql stable security definer set search_path = '' as $$
  with l as (select private.local_now() as t)
  select r.id, z.id, r.name || ' · ' || coalesce(z.label, z.name),
         -- on now: between its start and end today, or starting within 15 minutes
         (t.weekday = extract(isodow from l.t) and l.t::time between t.starts and t.ends) or m.away <= 15,
         t.weekday, t.starts, t.ends, m.away
  from public.timetable t
  join public.rooms r on r.id = t.room_id
  join public.zones z on z.id = r.zone_id
  cross join l
  -- minutes until this slot next starts (0 … 10079), counting the week round
  cross join lateral (select ((((t.weekday - extract(isodow from l.t)::int) * 1440
            + (extract(epoch from t.starts)::int - extract(epoch from l.t::time)::int) / 60) % 10080) + 10080) % 10080 as away) m
  where t.course_id = course
  order by 4 desc, 8
  limit 1
$$;

-- ───────────────────────── Professor ─────────────────────────

/** The professor's courses with their room, and which one is on the timetable right now. */
create function public.attendance_rooms() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'course_id', c.id, 'place', s.place, 'is_now', coalesce(s.is_now, false),
           'weekday', s.weekday, 'starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'), 'minutes_away', s.minutes_away
         ) order by s.is_now desc nulls last, s.minutes_away nulls last, c.name), '[]')
  from public.courses c
  left join lateral private.course_slot(c.id) s on true
  where private.teaches(c.id)
$$;

/** Student: their next class on the timetable (or the one on now). Timetable only — never says whether a session is open. */
create function public.my_next_class() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('course_id', c.id, 'place', s.place, 'is_now', s.is_now,
                            'weekday', s.weekday, 'starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'))
  from public.courses c
  cross join lateral private.course_slot(c.id) s
  where private.in_course(c.id, private.my_id())
  order by s.is_now desc, s.minutes_away
  limit 1
$$;

/**
 * Starts the session. With no course, it takes the professor's class on the timetable right now.
 * The room and building come from the timetable; a course without one can't start (ask the DSI team).
 * Ends any other open session of the same course. Returns the session.
 */
create function public.start_session(
  p_course text default null, p_minutes integer default 45, p_late_after integer default 10
) returns public.attendance_sessions
language plpgsql security definer set search_path = '' as $$
declare s public.attendance_sessions; slot record; course text := nullif(p_course, '');
begin
  if course is null then
    select c.id into course
      from public.courses c, lateral private.course_slot(c.id) x
     where private.teaches(c.id) and x.is_now
     order by least(x.minutes_away, 10080 - x.minutes_away)
     limit 1;
    if course is null then
      raise exception 'You have no class on the timetable right now. Pick the course to start it.';
    end if;
  end if;
  if not private.runs_attendance(course) then
    raise exception 'Only the professor of this course can start a session.' using errcode = '42501';
  end if;
  select * into slot from private.course_slot(course);
  if slot.room_id is null then
    raise exception 'This course has no room on the timetable yet. Ask the DSI team to add it.';
  end if;
  -- the check-in window is never shorter than 45 minutes
  p_minutes := greatest(45, least(coalesce(p_minutes, 45), 240));
  update public.attendance_sessions set ended_at = now()
   where course_id = course and ended_at is null;
  insert into public.attendance_sessions (course_id, started_by, room_id, zone_id, place, closes_at, late_after_min)
  values (course, private.my_id(), slot.room_id, slot.zone_id, slot.place, now() + make_interval(mins => p_minutes),
          least(coalesce(p_late_after, 10), p_minutes))
  returning * into s;
  insert into public.attendance_secrets (session_id) values (s.id);
  return s;
end $$;

/** Keeps the check-in window open a few more minutes (also reopens a window that just closed). */
create function public.extend_session(p_session text, p_minutes integer default 5) returns public.attendance_sessions
language plpgsql security definer set search_path = '' as $$
declare s public.attendance_sessions;
begin
  select * into s from public.attendance_sessions where id = p_session;
  if s.id is null or not private.runs_attendance(s.course_id) then
    raise exception 'You can''t change this session.' using errcode = '42501';
  end if;
  update public.attendance_sessions
     set closes_at = greatest(closes_at, now()) + make_interval(mins => greatest(1, least(coalesce(p_minutes, 5), 60))),
         ended_at = null
   where id = p_session
  returning * into s;
  return s;
end $$;

create function public.end_session(p_session text) returns public.attendance_sessions
language plpgsql security definer set search_path = '' as $$
declare s public.attendance_sessions;
begin
  select * into s from public.attendance_sessions where id = p_session;
  if s.id is null or not private.runs_attendance(s.course_id) then
    raise exception 'You can''t change this session.' using errcode = '42501';
  end if;
  update public.attendance_sessions set ended_at = coalesce(ended_at, now()) where id = p_session returning * into s;
  return s;
end $$;

/** The code to show on the classroom screen right now, and how many seconds it has left. */
create function public.attendance_code(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.attendance_sessions; sec text; slot bigint := private.code_slot();
begin
  select * into s from public.attendance_sessions where id = p_session;
  if s.id is null or not private.runs_attendance(s.course_id) then
    raise exception 'Only the professor of this course can see the code.' using errcode = '42501';
  end if;
  select secret into sec from public.attendance_secrets where session_id = p_session;
  return jsonb_build_object(
    'code', private.code_at(sec, slot),
    'expires_in', 20 - floor(extract(epoch from clock_timestamp()))::bigint % 20
  );
end $$;

/** Marks a student by hand: present / late / excused, or null to clear (= absent). */
create function public.mark_attendance(p_session text, p_student text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.attendance_sessions;
begin
  select * into s from public.attendance_sessions where id = p_session;
  if s.id is null or not private.runs_attendance(s.course_id) then
    raise exception 'Only the professor of this course can mark attendance.' using errcode = '42501';
  end if;
  if p_status is null or p_status = 'absent' then
    delete from public.attendance_records where session_id = p_session and student_id = p_student;
    return;
  end if;
  if p_status not in ('present', 'late', 'excused') then
    raise exception 'Unknown status %.', p_status;
  end if;
  if not private.in_course(s.course_id, p_student) then
    raise exception 'This student is not in the course.';
  end if;
  insert into public.attendance_records (session_id, student_id, status, method, marked_by, checked_in_at)
  values (p_session, p_student, p_status, 'hand', private.my_id(), now())
  on conflict (session_id, student_id)
  do update set status = excluded.status, method = 'hand', marked_by = excluded.marked_by;
end $$;

-- ───────────────────────── Student ─────────────────────────

/**
 * Open sessions the student may see right now: a course of theirs, and they are within the building's
 * radius (outline + buffer + 50 m, or as far as a rough GPS reading can't rule out, up to 300 m).
 * Sessions they already checked in to stay listed, so the green "You're in" doesn't vanish.
 * Without a position the answer is empty: nobody outside the room learns that a class has started.
 */
create function public.sessions_near_me(p_lat double precision, p_lng double precision, p_accuracy double precision default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'course_id', s.course_id, 'place', s.place, 'started_at', s.started_at,
           'closes_at', s.closes_at, 'strict', s.strict_mode, 'status', r.status, 'checked_in_at', r.checked_in_at
         ) order by s.started_at desc), '[]')
  from public.attendance_sessions s
  left join public.attendance_records r on r.session_id = s.id and r.student_id = private.my_id()
  where private.session_open(s)
    and private.in_course(s.course_id, private.my_id())
    and (r.id is not null
         or private.beyond_zone(s.zone_id, p_lat, p_lng) <= greatest(50, least(coalesce(p_accuracy, 0), 300)))
$$;

/**
 * One tap. Rules, first match wins:
 *   already checked in → already · window closed → closed
 *   phone used for another student here → rejected · location off → rejected
 *   > 50 m beyond the zone + buffer with GPS ≤ 100 m → rejected
 *   valid code → present/late · wrong code → code
 *   exam mode → code · far with weak GPS → code · just outside (≤ 50 m) → code · inside but GPS > 50 m → code
 *   phone never used by this student → code (remembered afterwards) · else present/late
 * Late = after started_at + late_after_min.
 * Returns { result, status?, reason?, distance_m? }.
 */
create function public.check_in(
  p_session text, p_lat double precision default null, p_lng double precision default null,
  p_accuracy double precision default null, p_device text default null, p_code text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := private.my_id();
  s public.attendance_sessions;
  rec public.attendance_records;
  sec text; slot bigint := private.code_slot();
  code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  beyond double precision;
  acc integer := round(p_accuracy);
  outcome text; why text; status text; method text := 'tap';
begin
  select * into s from public.attendance_sessions where id = p_session;
  if s.id is null or me is null or not private.in_course(s.course_id, me) then
    raise exception 'This session isn''t for one of your courses.' using errcode = '42501';
  end if;

  select * into rec from public.attendance_records where session_id = s.id and student_id = me;
  if rec.id is not null then
    return jsonb_build_object('result', 'already', 'status', rec.status);
  end if;
  if not private.session_open(s) then
    return jsonb_build_object('result', 'closed', 'reason', 'Check-in for this class has closed. Ask your professor to mark you.');
  end if;

  beyond := private.beyond_zone(s.zone_id, p_lat, p_lng);

  if p_device is not null and exists (
       select 1 from public.attendance_records r where r.session_id = s.id and r.device_id = p_device and r.student_id <> me) then
    outcome := 'rejected'; why := 'This phone was already used to check in another student.';
  elsif beyond is null then
    outcome := 'rejected'; why := 'Turn on location to check in.';
  elsif beyond > 50 and coalesce(acc, 9999) <= 100 then
    outcome := 'rejected'; why := format('You seem to be about %s m from the building.', round(beyond));
  elsif code <> '' then
    select secret into sec from public.attendance_secrets where session_id = s.id;
    if code in (private.code_at(sec, slot), private.code_at(sec, slot - 1)) then
      outcome := 'ok'; method := 'code';
    else
      outcome := 'code'; why := 'That code is wrong or has expired. Type the one on the screen now.';
    end if;
  elsif s.strict_mode then
    outcome := 'code'; why := 'Exam mode: type the code shown on the screen.';
  elsif beyond > 50 then
    outcome := 'code'; why := 'Your location is too rough to tell. Type the code shown on the screen.';
  elsif beyond > 0 then
    outcome := 'code'; why := 'You look just outside the building. Type the code shown on the screen.';
  elsif coalesce(acc, 9999) > 50 then
    outcome := 'code'; why := 'Your location is a bit rough. Type the code shown on the screen.';
  elsif p_device is null or not exists (select 1 from public.student_devices d where d.student_id = me and d.device_id = p_device) then
    outcome := 'code'; why := 'New phone: type the code on the screen once, and next time a tap is enough.';
  else
    outcome := 'ok';
  end if;

  if outcome = 'ok' then
    status := case when now() > s.started_at + make_interval(mins => s.late_after_min) then 'late' else 'present' end;
    insert into public.attendance_records (session_id, student_id, status, method, distance_m, accuracy_m, device_id)
    values (s.id, me, status, method, round(beyond), acc, p_device);
    if p_device is not null then
      insert into public.student_devices (student_id, device_id) values (me, p_device) on conflict do nothing;
    end if;
    outcome := status;
  end if;

  insert into public.checkin_attempts (session_id, student_id, outcome, reason, lat, lng, accuracy_m, distance_m, device_id)
  values (s.id, me, outcome, why, p_lat, p_lng, acc, round(beyond), p_device);

  return jsonb_strip_nulls(jsonb_build_object('result', outcome, 'status', status, 'reason', why, 'distance_m', round(beyond)));
end $$;

-- ───────────────────────── Campus import (backend only) ─────────────────────────

/**
 * Loads building outlines from an OpenStreetMap GeoJSON export (FeatureCollection) into zones.
 * Features are merged by their "zone" property (else "name"), so blocks A, B and C can become one "PED".
 * Optional properties: "label" (long name), "buffer_m". Re-running updates the outlines in place.
 * Run from the SQL editor only — see supabase/campus.sql. Returns how many zones were written.
 */
create function private.import_zones(p_campus text, p_geojson jsonb, p_buffer integer default 25) returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  with f as (
    select coalesce(nullif(x->'properties'->>'zone', ''), nullif(x->'properties'->>'name', ''), x->>'id') as name,
           x->'properties' as props, x->'geometry' as g
    from jsonb_array_elements(p_geojson->'features') x
    where x->'geometry'->>'type' in ('Polygon', 'MultiPolygon')
  ), polys as (
    select name, props, case when g->>'type' = 'Polygon' then g->'coordinates' end as one,
           case when g->>'type' = 'MultiPolygon' then g->'coordinates' end as many
    from f
  ), merged as (
    select name,
           max(props->>'label') as label,
           max((props->>'buffer_m')::integer) as buffer_m,
           (select jsonb_agg(p) from (
              select one as p from polys p2 where p2.name = polys.name and one is not null
              union all
              select e from polys p3, jsonb_array_elements(p3.many) e where p3.name = polys.name and p3.many is not null
            ) q) as coords
    from polys group by name
  ), up as (
    insert into public.zones (campus, name, label, geometry, buffer_m)
    select p_campus, name, label, jsonb_build_object('type', 'MultiPolygon', 'coordinates', coords), coalesce(buffer_m, p_buffer)
    from merged where name is not null and coords is not null
    on conflict (campus, name) do update
      set geometry = excluded.geometry, label = coalesce(excluded.label, public.zones.label), buffer_m = excluded.buffer_m
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;

-- ───────────────────────── Access to the functions ─────────────────────────

-- Backend-only helper: nobody can call it through the API.
revoke execute on function private.import_zones(text, jsonb, integer) from public, anon, authenticated;

revoke execute on function public.attendance_rooms() from public, anon;
revoke execute on function public.my_next_class() from public, anon;
grant execute on function public.my_next_class() to authenticated;
revoke execute on function public.start_session(text, integer, integer) from public, anon;
revoke execute on function public.extend_session(text, integer) from public, anon;
revoke execute on function public.end_session(text) from public, anon;
revoke execute on function public.attendance_code(text) from public, anon;
revoke execute on function public.mark_attendance(text, text, text) from public, anon;
revoke execute on function public.sessions_near_me(double precision, double precision, double precision) from public, anon;
revoke execute on function public.check_in(text, double precision, double precision, double precision, text, text) from public, anon;
grant execute on function public.attendance_rooms() to authenticated;
grant execute on function public.start_session(text, integer, integer) to authenticated;
grant execute on function public.extend_session(text, integer) to authenticated;
grant execute on function public.end_session(text) to authenticated;
grant execute on function public.attendance_code(text) to authenticated;
grant execute on function public.mark_attendance(text, text, text) to authenticated;
grant execute on function public.sessions_near_me(double precision, double precision, double precision) to authenticated;
grant execute on function public.check_in(text, double precision, double precision, double precision, text, text) to authenticated;

-- ───────────────────────── Live updates ─────────────────────────
-- Check-ins tick up on the professor's screen at once. Students get open sessions only from
-- sessions_near_me() (their screens ask every few seconds with the phone's position), so a live
-- session is never pushed to anyone who isn't in the building.

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['attendance_sessions', 'attendance_records'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
