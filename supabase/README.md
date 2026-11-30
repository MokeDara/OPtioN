# Supabase — step 1: database, sign-in and permissions

The app still runs on the local demo data. These files create the shared database it will move to.

| File | What it does |
|---|---|
| `migrations/20261118000000_schema.sql` | Tables: Master's, professors, profiles, Opção slots, courses, rounds, selections, mail, calendar, announcements, support, access requests |
| `migrations/20261118000100_rls.sql` | Row-level security: the role matrix (student / professor / course director / DSI admin) |
| `migrations/20261118000200_app.sql` | Sign-in with username or email, student sign-up, seat counts, seat/round/ECTS checks, live updates |
| `catalogue.sql` | The department, the 5 Master's, their Opção slots and 219 courses. No people |
| `src/lib/supabase/client.ts` | Supabase client for browser components |
| `src/lib/supabase/server.ts` | Supabase client for server components, route handlers and server actions |
| `src/middleware.ts` | Keeps the sign-in cookie fresh on every request |

## Load it into your project

In the Supabase dashboard → **SQL Editor** → New query, paste and run, in this order:

1. `migrations/20261118000000_schema.sql`
2. `migrations/20261118000100_rls.sql`
3. `migrations/20261118000200_app.sql`
4. `catalogue.sql` (optional: the existing study plans, so you don't type them in)

Then create the first DSI admin by hand (Authentication → Add user, then insert a `profiles` row with role `admin` and `auth_id` = that user's id).
Everyone else comes in through the app: students sign up, staff get access from the portal.

## What each role can read and change

| | Student | Professor | Course director / assistant | DSI admin |
|---|---|---|---|---|
| Master's, Opção slots, courses, professors, rounds | read (also signed out) | read | read; edit their courses; run their rounds | everything |
| Students | themselves | students enrolled in or requesting their courses (all of that year for a mandatory course) | all of their Master's | all |
| Staff | their Master's staff | their Master's staff, DSI team | their Master's staff, DSI team | all |
| Selections | their own (read) | their courses (read only) | decide, add, remove in their Master's | all |
| Calendar, announcements | their Master's, their year | their Master's | read and write in their Master's | all |
| Mail | their inbox | their inbox | their inbox; send | all |
| Access requests | — | can send one (signed out) | — | approve / decline |

Locked columns: only the DSI team can change a profile's role, login, email, title, Master's, linked professor or active flag.
Course directors can change a student's year.

Students don't write selections directly. Choosing and dropping options moves into database functions in step 2, which check the round, the seats and the ECTS inside one locked transaction.

## Attendance (`migrations/20261127000000_attendance.sql` + `campus.sql`)

1. Run the migration in the SQL Editor after the three migrations above. It only adds new tables and functions; nothing existing changes.
2. Then set up the campus once with `campus.sql`, step by step: buildings (OpenStreetMap export), rooms, timetable. This is backend only: the app can't read or change buildings, rooms or the timetable.

**Professor:** only presses **Start session** on `/attendance`. The server takes the room from the timetable (the class on now, or the course's usual room for an extra class), that room's building, a 15-minute window and late after 10 minutes. A course with no room on the timetable can't start; `campus.sql` step 4 lists those.

**Who sees a session.** Only a student of that course — enrolled in the option (not pending), or for a mandatory course every student of that Master's and year — **and** whose phone puts them within the building's radius (outline + buffer + 50 m; a rough GPS reading counts as near only as far as it can't rule out, up to 300 m). The student's screen sends its position every 15 s to `sessions_near_me()`; students can't read open sessions from the table, so nobody outside the room learns a class has started. With location off, nothing shows.

**The records** (`attendance_records`, one row per student per session: present / late / excused; no row = absent) are readable by the course's professor, its director/assistant and the DSI team. Each student sees only their own.

**Check-in rules** live in `check_in()`, first match wins: phone already used for another student → refused · location off → refused · more than 50 m beyond the building with good GPS → refused · valid code → in · just outside, rough GPS, or a phone this student never used → code (the phone is remembered afterwards) · otherwise in with one tap. Late = after the late-after minutes.

## Teaching tools (`migrations/20261128000000_teaching.sql`, run after the attendance migration)

- **Check-in window:** at least 45 minutes (late after 10).
- **Seat requests:** the professor of a course can accept or decline them in **My courses**, like the course director.
- **Rooms & timetable:** filled in by the DSI team in the portal, **Courses → Rooms & timetable** (per Master's and year): add rooms (each in a building), then each course's classes (day, start, end, room). Building outlines are still loaded once in the backend (`campus.sql`, step 1). Professors see their class times in My courses and on the Attendance page.
- **Professors' courses:** a professor can teach several courses. The DSI team corrects them in **Professors → (professor) → Change courses**, or on a pending access request with **Change courses** before approving.
- **Course messages:** in **My courses**, a professor sends a message to the students of one course only. It appears on those students' Calendar & news (marked with the course) and in their inbox; nobody else can read it.

## Departments & Bachelor's degrees (`migrations/20261129000000_departments.sql`, run after the teaching migration)

- **Departments** are a table: the DSI team adds one from the portal sidebar (Department menu → "+ New department…"), then creates its degrees with **New degree** and picks it. A degree's department must exist; renaming a department renames it on its degrees.
- **Years of study** per degree (`programmes.years`): 2 for a Master's, 3 for a Bachelor's (up to 5). Students, option slots, courses, rounds, calendar dates and announcements accept those years.
- Adds **LEGSI — Information Systems Engineering and Management (Bachelor's degree)**: 180 ECTS, 3 years, Department of Information Systems. Fill in its courses, team, contacts and description in the portal.
