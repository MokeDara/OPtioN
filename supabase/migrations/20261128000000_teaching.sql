-- OPtioN! — teaching tools (28 Nov 2026). Run after 20261127000000_attendance.sql.
--
--   • Attendance: the check-in window is at least 45 minutes.
--   • Seat requests: the professor of a course can accept or decline them (as the course director can).
--   • Rooms & timetable: the DSI team fills them in the portal (Courses → Rooms & timetable).
--     Everyone signed in can read rooms and the timetable; building outlines (zones) stay backend-only,
--     the DSI team only sees their names to pick a room's building.
--   • Course messages: a professor posts an announcement to the students of one course only.

-- ───────── Attendance: 45-minute window ─────────

create or replace function public.start_session(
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


-- ───────── Seat requests: the course's professor decides too ─────────

create policy "professors decide seat requests" on public.selections for update to authenticated
  using (private.teaches(course_id))
  with check (private.teaches(course_id));

-- ───────── Rooms & timetable from the portal ─────────

create policy "rooms: read" on public.rooms for select to authenticated using (true);
create policy "rooms: DSI team" on public.rooms for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy "timetable: read" on public.timetable for select to authenticated using (true);
create policy "timetable: DSI team" on public.timetable for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- Zones are still drawn in the backend (campus.sql); the DSI team only needs their names.
create policy "zones: DSI team reads" on public.zones for select to authenticated using (private.is_admin());

-- ───────── Course messages ─────────

alter table public.announcements add column course_id text references public.courses (id) on delete cascade;
create index announcements_course on public.announcements (course_id);

-- A course message is seen only by that course's students (enrolled option, or mandatory course of their
-- Master's + year), its professor, its director/assistant and the DSI team. Programme announcements as before.
drop policy "see announcements" on public.announcements;
create policy "see announcements" on public.announcements for select to authenticated using (
  case when course_id is null then private.sees_audience(programme_id, audience)
       else private.runs_attendance(course_id) or private.in_course(course_id, private.my_id())
  end
);

create policy "professors message their course" on public.announcements for all to authenticated
  using (course_id is not null and private.teaches(course_id))
  with check (course_id is not null and private.teaches(course_id) and author_id = private.my_id());
