-- OPtioN! — one Department of Information Systems (29 Nov 2026). Run after 20261129000000_departments.sql.
--
-- METI was saved with the department's Portuguese name, so the portal listed the same department twice.
-- Keep the English name (the app shows "Departamento de Sistemas de Informação" when the language is PT),
-- move every degree to it, and remove the duplicate.

insert into public.departments (name, short) values ('Department of Information Systems', 'DSI')
on conflict (name) do update set short = coalesce(public.departments.short, 'DSI');

update public.programmes
   set department = 'Department of Information Systems'
 where department in ('Departamento de Sistemas de Informação', 'Departamento de Sistemas de Informacao');

delete from public.departments
 where name in ('Departamento de Sistemas de Informação', 'Departamento de Sistemas de Informacao');

-- Check: one row, with every degree under it.
select d.name, d.short, count(p.id) as degrees
from public.departments d left join public.programmes p on p.department = d.name
group by d.name, d.short order by d.name;
