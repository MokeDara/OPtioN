-- OPtioN! — departments and Bachelor's degrees (29 Nov 2026). Run after 20261128000000_teaching.sql.
--
--   • Departments become their own table, so the DSI team can add a new department from the portal.
--     A degree's department still reads as its name (programmes.department), now checked against this table;
--     renaming a department renames it on its degrees too.
--   • Degrees can last 1–5 years (programmes.years): a Bachelor's has 3. Students, option slots, courses and
--     rounds accept years up to 5; announcements and calendar dates can target any of those years.
--   • Adds LEGSI — Information Systems Engineering and Management (Bachelor's degree), 180 ECTS, 3 years,
--     in the Department of Information Systems. Its curriculum, team and details are filled in the portal.

-- ───────── Departments ─────────

create table public.departments (
  id text primary key default ('d_' || replace(gen_random_uuid()::text, '-', '')),
  name text not null unique,
  short text,
  created_at timestamptz not null default now()
);

alter table public.departments enable row level security;
create policy "catalogue is public" on public.departments for select to anon, authenticated using (true);
create policy "admin writes" on public.departments for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Every department already used by a degree, plus the one in the school settings.
insert into public.departments (name, short)
select distinct department, case when department = 'Department of Information Systems' then 'DSI' end
from public.programmes
on conflict (name) do nothing;
insert into public.departments (name, short)
select name, case when name = 'Department of Information Systems' then 'DSI' end from public.school_settings
where name like 'Department%'
on conflict (name) do nothing;

alter table public.programmes
  add constraint programmes_department_fkey foreign key (department) references public.departments (name) on update cascade;

-- ───────── Degrees of 1–5 years ─────────

alter table public.programmes add column years smallint not null default 2 check (years between 1 and 5);

alter table public.profiles drop constraint profiles_year_check;
alter table public.profiles add constraint profiles_year_check check (year between 1 and 5);
alter table public.option_groups drop constraint option_groups_year_check;
alter table public.option_groups add constraint option_groups_year_check check (year between 1 and 5);
alter table public.courses drop constraint courses_year_check;
alter table public.courses add constraint courses_year_check check (year between 1 and 5);
alter table public.rounds drop constraint rounds_year_check;
alter table public.rounds add constraint rounds_year_check check (year between 1 and 5);
alter table public.events drop constraint events_audience_check;
alter table public.events add constraint events_audience_check check (audience between 0 and 5);
alter table public.announcements drop constraint announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check check (audience between 0 and 5);

-- ───────── LEGSI (Bachelor's degree) ─────────

insert into public.departments (name, short) values ('Department of Information Systems', 'DSI')
on conflict (name) do nothing;

insert into public.programmes (id, department, name, short, degree, ects, duration, regime, academic_year, years, scientific_area, description)
values (
  'legsi', 'Department of Information Systems', 'Information Systems Engineering and Management', 'LEGSI', 'Bachelor''s degree',
  180, '6 academic semesters', 'Daytime', '2026/2027', 3, 'Information Technologies and Systems',
  'The Bachelor''s degree in Information Systems Engineering and Management (LEGSI) is the first cycle that the Master''s degree MEGSI continues: LEGSI graduates meet the conditions to enter MEGSI.'
)
on conflict (id) do nothing;
