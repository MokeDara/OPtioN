-- OPtioN! — attendance TEST setup at the Santa Tecla residence (Blocos A–E), for trying check-in with your
-- real location before the campus is set up. Backend only: run it in the Supabase SQL Editor AFTER
-- migrations/20261127000000_attendance.sql. Remove it with the block at the end when you're done.
--
-- What it does
--   1. Imports the five residence blocks (your geojson.io export) as ONE zone "STECLA", buffer 40 m.
--   2. Adds a test room "Sala Teste" inside it.
--   3. Puts ONE course on the timetable in that room every day, 00:00–23:59, so it is always "on now".
--
-- Before step 3: change the course name below to a course where
--   • the professor account you'll test with is linked to the course's professor, and
--   • the student account you'll test with is ENROLLED (not pending) — or it's a mandatory course of their year.
-- The query just below lists the candidates.

-- 0. Candidates: courses with a professor login and at least one enrolled student
select c.name as course, p.short as master, pr.name as professor,
       (select count(*) from public.selections s where s.course_id = c.id and s.status = 'enrolled') as enrolled
from public.courses c
join public.programmes p on p.id = c.programme_id
join public.professors pr on pr.id = c.professor_id
where exists (select 1 from public.profiles u where u.professor_id = c.professor_id and u.active)
order by enrolled desc, c.name;

-- 1. Zone
select private.import_zones('Test', $geo${"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[-8.40742,41.545115],[-8.4072,41.545144],[-8.407247,41.545341],[-8.407468,41.545311],[-8.40742,41.545115]]]},"properties":{"name":"Bloco B","zone":"STECLA","label":"Residência Santa Tecla","buffer_m":40},"id":"way/121133161"},{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[-8.4075,41.545462],[-8.407247,41.545492],[-8.407283,41.545659],[-8.407535,41.545629],[-8.4075,41.545462]]]},"properties":{"name":"Bloco A","zone":"STECLA","label":"Residência Santa Tecla","buffer_m":40},"id":"way/121133162"},{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[-8.407024,41.545477],[-8.406812,41.545502],[-8.406853,41.545697],[-8.407065,41.545672],[-8.407024,41.545477]]]},"properties":{"name":"Bloco C","zone":"STECLA","label":"Residência Santa Tecla","buffer_m":40},"id":"way/121133164"},{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[-8.408272,41.545211],[-8.408257,41.545147],[-8.408239,41.545115],[-8.408204,41.545106],[-8.408173,41.545102],[-8.40811,41.545108],[-8.408078,41.545121],[-8.408062,41.545138],[-8.408063,41.545168],[-8.408079,41.545235],[-8.408272,41.545211]]]},"properties":{"name":"Bloco E","zone":"STECLA","label":"Residência Santa Tecla","buffer_m":40},"id":"way/121133188"},{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[-8.407705,41.545231],[-8.407716,41.545277],[-8.407907,41.545255],[-8.407896,41.545208],[-8.407878,41.545172],[-8.40784,41.545151],[-8.407808,41.545145],[-8.407747,41.545153],[-8.407716,41.545169],[-8.407699,41.545189],[-8.407705,41.545231]]]},"properties":{"name":"Bloco D","zone":"STECLA","label":"Residência Santa Tecla","buffer_m":40},"id":"way/877913220"}]}$geo$::jsonb, 40) as zones_written;

-- 2. Room
insert into public.rooms (campus, name, zone_id)
select 'Test', 'Sala Teste', id from public.zones where campus = 'Test' and name = 'STECLA'
on conflict (campus, name) do update set zone_id = excluded.zone_id;

-- 3. Timetable: the test course, every day, all day   ← put the course name here
insert into public.timetable (course_id, weekday, starts, ends, room_id)
select c.id, d, '00:00', '23:59', r.id
from public.courses c
cross join generate_series(1, 7) d
join public.rooms r on r.campus = 'Test' and r.name = 'Sala Teste'
where c.name = 'Design of Organizational Processes'
on conflict (course_id, weekday, starts) do update set ends = excluded.ends, room_id = excluded.room_id;

-- Check: should list 7 rows
select c.name, t.weekday, t.starts, t.ends from public.timetable t join public.courses c on c.id = t.course_id
join public.rooms r on r.id = t.room_id where r.campus = 'Test' order by t.weekday;


-- ───────── Remove the test setup (run when done) ─────────
-- delete from public.attendance_sessions where room_id in (select id from public.rooms where campus = 'Test');
-- delete from public.timetable where room_id in (select id from public.rooms where campus = 'Test');
-- delete from public.rooms where campus = 'Test';
-- delete from public.zones where campus = 'Test';
