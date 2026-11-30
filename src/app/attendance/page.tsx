"use client";
// Professor attendance: start a session for a course you teach (only that course's students get the alert),
// show the rotating code, watch check-ins arrive, mark by hand, and keep the records with CSV downloads.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ClipboardCheck, Download, MapPin, Plus, Square, Users } from "lucide-react";
import { AppHeader, Empty, useRequireRole } from "@/components/ui";
import { StudentCheckIn } from "@/components/attendance";
import { Avatar } from "@/components/profile";
import { download, slug } from "@/components/staff";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { courseRoster, professorView } from "@/lib/logic";
import {
  att, fmtDay, fmtTime, isLive, rate, slotLabel, toCsv, useCourseAttendance, useMyAttendance,
  type AttendanceRecord, type AttendanceSession, type CheckinAttempt, type CourseRoom, type Mark,
} from "@/lib/attendance";
import type { Course, DB, User } from "@/lib/types";

const NEXT: Record<Mark, Mark> = { absent: "present", present: "late", late: "excused", excused: "absent" };
const PILL: Record<Mark, string> = {
  present: "bg-emerald-100 text-emerald-800",
  late: "bg-amber-100 text-amber-800",
  excused: "bg-sky-100 text-sky-800",
  absent: "bg-paper text-ink/45",
};
const SHORT: Record<Mark, string> = { present: "P", late: "L", excused: "E", absent: "A" };
const LOW = 75;

/** Students who belong to the course: enrolled in the option, or everyone of the year for a mandatory course. */
const studentsOf = (db: DB, courseId: string): User[] => courseRoster(db, courseId).filter((r) => r.status !== "pending").map((r) => r.student);

export default function AttendancePage() {
  const user = useRequireRole(["professor", "director", "assistant", "student"]);
  if (!user) return null;
  return user.role === "student" ? <StudentAttendance user={user} /> : <StaffAttendance user={user} />;
}

// ───────────── Student: my attendance ─────────────

function StudentAttendance({ user }: { user: User }) {
  const { school } = useStore();
  const t = useT();
  const { sessions, records, loaded } = useMyAttendance(user.id);
  const byCourse = new Map<string, AttendanceSession[]>();
  for (const s of sessions) byCourse.set(s.courseId, [...(byCourse.get(s.courseId) ?? []), s]);
  const rec = new Map(records.map((r) => [r.sessionId, r]));
  const courses = [...byCourse.keys()]
    .map((id) => school.courses.find((c) => c.id === id))
    .filter((c): c is Course => !!c)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-xl px-5 py-8">
        <StudentCheckIn user={user} />

        <h2 className="mt-10 font-display text-2xl font-bold">{t("My attendance")}</h2>

        {!loaded ? (
          <p className="mt-8 animate-pulse text-sm text-ink/50">{t("Loading…")}</p>
        ) : courses.length === 0 ? (
          <div className="mt-6">
            <Empty icon={ClipboardCheck} title={t("No classes recorded yet")} text={t("Your attendance appears here after your first class with a check-in.")} />
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {courses.map((c) => {
              const list = byCourse.get(c.id) ?? [];
              const r = rate(list, records, user.id);
              const low = r.pct !== null && r.pct < LOW;
              return (
                <details key={c.id} className="group card overflow-hidden">
                  <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 hover:bg-paper/60 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.name}</p>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                        <div className={`h-full rounded-full ${low ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${r.pct ?? 0}%` }} />
                      </div>
                      <p className="mt-1.5 text-xs text-ink/50">
                        {r.came}/{r.counted} {t("classes")}
                        {r.excused > 0 && ` · ${r.excused} ${t("excused")}`}
                        {low && ` · ${t("below")} ${LOW}%`}
                      </p>
                    </div>
                    <span className={`font-display text-2xl font-bold ${low ? "text-amber-700" : ""}`}>{r.pct === null ? "—" : `${r.pct}%`}</span>
                    <ChevronDown className="size-4 text-ink/40 transition group-open:rotate-180" />
                  </summary>
                  <div className="divide-y divide-line border-t border-line">
                    {list.map((s) => {
                      const x = rec.get(s.id);
                      const m: Mark = x?.status ?? "absent";
                      return (
                        <div key={s.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                          <span className="w-16 shrink-0 font-semibold">{fmtDay(s.startedAt)}</span>
                          <span className="flex-1 text-ink/55">
                            {fmtTime(s.startedAt)}
                            {s.place ? ` · ${s.place}` : ""}
                          </span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PILL[m]}`}>{t(m[0].toUpperCase() + m.slice(1))}</span>
                        </div>
                      );
                    })}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}

// ───────────── Staff ─────────────

function StaffAttendance({ user }: { user: User }) {
  const { school } = useStore();
  const t = useT();
  const courses = useMemo(() => (user ? professorView(school, user.professorId).courses : []), [school, user]);
  const [courseId, setCourseId] = useState("");
  const [tab, setTab] = useState<"session" | "records">("session");
  const data = useCourseAttendance(courses.map((c) => c.id));

  // Open the course with a live session, else the class on the timetable now, else the first one.
  useEffect(() => {
    if (courseId && courses.some((c) => c.id === courseId)) return;
    const live = data.sessions.find((s) => isLive(s));
    const now = data.rooms.find((r) => r.isNow);
    setCourseId(live?.courseId ?? now?.courseId ?? courses[0]?.id ?? "");
  }, [courses, data.sessions, data.rooms, courseId]);

  const course = courses.find((c) => c.id === courseId);
  const prog = (c: Course) => school.programmes.find((p) => p.id === c.programmeId)?.short ?? "";

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold">{t("Attendance")}</h1>
            <p className="mt-1 text-sm text-ink/60">{t("Press Start: only the students of that course who are in the room get the check-in alert.")}</p>
          </div>
          {courses.length > 0 && (
            <div className="flex rounded-xl border border-line bg-white p-1">
              {(["session", "records"] as const).map((k) => (
                <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-ink text-white" : "text-ink/60 hover:text-ink"}`}>
                  {k === "session" ? t("Session") : t("Records")}
                </button>
              ))}
            </div>
          )}
        </div>

        {courses.length === 0 ? (
          <div className="mt-6">
            <Empty icon={ClipboardCheck} title={t("No courses yet")} text={t("The DSI team links you to the courses you teach.")} />
          </div>
        ) : (
          <>
            {tab === "records" && <div className="mt-6 flex gap-2 overflow-x-auto pb-1">
              {courses.map((c) => {
                const live = data.sessions.some((s) => s.courseId === c.id && isLive(s));
                const onNow = data.rooms.some((r) => r.courseId === c.id && r.isNow);
                return (
                  <button
                    key={c.id}
                    onClick={() => setCourseId(c.id)}
                    className={`shrink-0 rounded-xl border px-3.5 py-2 text-left text-sm transition ${c.id === courseId ? "border-brand bg-brand-soft" : "border-line bg-white hover:bg-paper"}`}
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      {live && <span className="size-2 rounded-full bg-violet-600" title={t("Live")} />}
                      {c.name}
                    </span>
                    <span className="block text-xs text-ink/50">
                      {prog(c)} · {t("Year")} {c.year} · {c.semester}
                      {onNow && !live && <b className="ml-1.5 text-brand">· {t("Now")}</b>}
                    </span>
                  </button>
                );
              })}
            </div>}

            {course && !data.loaded && <p className="mt-8 animate-pulse text-sm text-ink/50">{t("Loading…")}</p>}
            {course && data.loaded && tab === "session" && <SessionTab course={course} courses={courses} onCourse={setCourseId} data={data} />}
            {course && data.loaded && tab === "records" && <RecordsTab course={course} data={data} />}
          </>
        )}
      </main>
    </>
  );
}

type Data = ReturnType<typeof useCourseAttendance>;

// ───────────── Session ─────────────

function SessionTab({ course, courses, onCourse, data }: { course: Course; courses: Course[]; onCourse: (id: string) => void; data: Data }) {
  // A session running in any of your courses comes first.
  const live = data.sessions.find((s) => s.courseId === course.id && isLive(s)) ?? data.sessions.find((s) => isLive(s));
  const liveCourse = live && courses.find((c) => c.id === live.courseId);
  return live && liveCourse ? (
    <LivePanel course={liveCourse} session={live} data={data} />
  ) : (
    <StartPanel course={course} courses={courses} onCourse={onCourse} rooms={data.rooms} problem={data.problem} onStarted={data.reload} last={data.sessions.find((s) => s.courseId === course.id)} />
  );
}

/**
 * Like the prototype: the class on your timetable now, "Not this class?" to pick another, and one big button.
 * Room, building, 45-min window and late-after-10 all come from the server.
 */
function StartPanel({
  course, courses, onCourse, rooms, problem, onStarted, last,
}: { course: Course; courses: Course[]; onCourse: (id: string) => void; rooms: CourseRoom[]; problem: string; onStarted: () => Promise<void>; last?: AttendanceSession }) {
  const { school } = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const students = studentsOf(school, course.id);
  const room = rooms.find((r) => r.courseId === course.id);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t("Good morning") : hour < 19 ? t("Good afternoon") : t("Good evening");
  const when = room?.isNow ? t("On now in your timetable") : room?.weekday ? `${t("Next in your timetable")}: ${slotLabel(room)}` : t("Not on your timetable");

  // Why the button can't be pressed (shown under it), or "" when it can.
  const blocked = problem
    ? `${t("Attendance isn't set up in the database yet")}: ${problem}`
    : !room?.place
      ? t("This course has no room on the timetable. The DSI team adds it in the portal: Courses → Rooms & timetable.")
      : students.length === 0
        ? t("No students in this course yet.")
        : "";

  const start = async () => {
    if (blocked) return;
    setBusy(true);
    setError("");
    try {
      await att.start(course.id);
      await onStarted();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto mt-6 max-w-xl">
      <div className="card px-6 pb-10 pt-6">
        <p className="font-display text-xl font-bold">{greeting}</p>

        <div className={`mt-4 rounded-2xl px-5 py-4 ${room?.isNow ? "bg-brand-soft" : "bg-paper"}`}>
          <p className="text-sm text-ink/60">{when}</p>
          <p className="mt-0.5 font-display text-xl font-bold leading-tight">{course.name}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/60">
            {room?.place ? (
              <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {room.place}</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-800"><AlertTriangle className="size-3.5" /> {t("No room on the timetable — ask the DSI team")}</span>
            )}
            <span className="inline-flex items-center gap-1"><Users className="size-3.5" /> {students.length} {t("students")}</span>
          </p>
        </div>

        {courses.length > 1 && (
          <label className="mt-5 block">
            <span className="text-sm text-ink/70">{t("Not this class?")}</span>
            <select className="input mt-1.5" value={course.id} onChange={(e) => onCourse(e.target.value)}>
              {courses.map((c) => {
                const r = rooms.find((x) => x.courseId === c.id);
                return (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {r?.isNow ? ` · ${t("now")}` : r?.weekday ? ` · ${slotLabel(r)}` : ""}
                  </option>
                );
              })}
            </select>
          </label>
        )}

        <div className="mt-10 flex flex-col items-center">
          <button className="att-btn orange big" onClick={() => void start()} disabled={busy || !!blocked} title={blocked || t("Start the check-in for this class")}>
            <span>{busy ? t("Starting…") : t("Start session")}</span>
            <span className="att-sub">{t("45 min window")}</span>
          </button>
          {blocked && (
            <p className="mt-6 flex max-w-sm items-start gap-2 rounded-xl bg-amber-50 p-3 text-left text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {blocked}
            </p>
          )}
          {error && <p className="mt-6 text-center text-sm text-red-700">{error}</p>}
          {last && <p className="mt-6 text-xs text-ink/45">{t("Last session")}: {fmtDay(last.startedAt)} {fmtTime(last.startedAt)}</p>}
        </div>
      </div>
    </div>
  );
}

function LivePanel({ course, session: s, data }: { course: Course; session: AttendanceSession; data: Data }) {
  const { school } = useStore();
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  const [code, setCode] = useState<{ code: string; until: number } | null>(null);
  const [error, setError] = useState("");
  const students = studentsOf(school, course.id);
  const recs = data.records.filter((r) => r.sessionId === s.id);
  const byStudent = new Map(recs.map((r) => [r.studentId, r]));
  const here = recs.filter((r) => r.status !== "excused").length;

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Fetch the code again the moment it rotates.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    const get = async () => {
      try {
        const c = await att.code(s.id);
        if (stop) return;
        setCode({ code: c.code, until: Date.now() + c.expires_in * 1000 });
        timer = setTimeout(get, c.expires_in * 1000 + 150);
      } catch (e) {
        if (!stop) setError((e as Error).message);
        timer = setTimeout(get, 5000);
      }
    };
    void get();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [s.id]);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await data.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const left = Math.max(0, new Date(s.closesAt).getTime() - now);
  const secs = code ? Math.max(0, Math.ceil((code.until - now) / 1000)) : 0;
  // Students who tried but aren't in yet: their latest attempt.
  const flagged = new Map<string, CheckinAttempt>();
  for (const a of data.attempts.filter((a) => a.sessionId === s.id)) if (!byStudent.has(a.studentId) && !flagged.has(a.studentId)) flagged.set(a.studentId, a);
  const who = (id: string) => school.users.find((u) => u.id === id);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-6 bg-gradient-to-br from-violet-600 to-violet-900 p-6 text-white">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-white/70">
                <span className="size-2 animate-pulse rounded-full bg-white" /> {t("Live")} · {t("started")} {fmtTime(s.startedAt)}
                {s.place ? ` · ${s.place}` : ""}
                {s.strict ? ` · ${t("Exam mode")}` : ""}
              </p>
              <p className="mt-1 truncate font-display text-2xl font-bold">{course.name}</p>
              <p className="mt-3 font-display text-5xl font-bold">
                {here}
                <span className="text-2xl text-white/60"> / {students.length}</span>
              </p>
              <p className="text-sm text-white/70">
                {t("checked in")} · {t("window closes in")} {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}
              </p>
            </div>
            <div className="text-center">
              <p className="text-[11px] font-bold uppercase tracking-wide text-white/60">{t("Code for the screen")}</p>
              <p className="mt-1 rounded-2xl bg-white px-5 py-3 font-mono text-4xl font-bold tracking-[0.25em] text-violet-900">{code?.code ?? "······"}</p>
              <div className="mx-auto mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full bg-white transition-all duration-1000 ease-linear" style={{ width: `${(secs / 20) * 100}%` }} />
              </div>
              <p className="mt-1 text-xs text-white/60">{t("changes in")} {secs}s</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 p-4">
            <button className="btn-ghost" onClick={() => void act(() => att.extend(s.id, 5))}>
              <Plus className="size-4" /> 5 min
            </button>
            <button className="btn-primary" onClick={() => void act(() => att.end(s.id))}>
              <Square className="size-4" /> {t("End session")}
            </button>
            <button className="btn-ghost ml-auto" onClick={() => download(sessionFile(course, s), sessionCsv(school, course, s, data.records))}>
              <Download className="size-4" /> CSV
            </button>
          </div>
          {error && <p className="px-4 pb-4 text-sm text-red-700">{error}</p>}
        </div>

        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{t("Students")} ({students.length}) · {t("tap a status to change it")}</p>
          <div className="mt-2 divide-y divide-line">
            {students.map((u) => {
              const r = byStudent.get(u.id);
              const mark: Mark = r?.status ?? "absent";
              return (
                <div key={u.id} className="flex items-center gap-3 py-2 text-sm">
                  <Avatar user={u} size={30} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{u.name}</p>
                    <p className="text-xs text-ink/45">
                      {u.username}
                      {r && ` · ${fmtTime(r.checkedInAt)} · ${r.method === "hand" ? t("by hand") : r.method === "code" ? t("code") : t("tap")}`}
                    </p>
                  </div>
                  <button className={`rounded-full px-3 py-1 text-xs font-bold ${PILL[mark]}`} onClick={() => void act(() => att.mark(s.id, u.id, NEXT[mark]))}>
                    {t(mark[0].toUpperCase() + mark.slice(1))}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card h-fit p-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
          <AlertTriangle className="size-3.5" /> {t("Needs a look")} ({flagged.size})
        </p>
        {flagged.size === 0 ? (
          <p className="mt-3 text-sm text-ink/50">{t("Students who are asked for the code or turned away show up here.")}</p>
        ) : (
          <div className="mt-2 space-y-2">
            {[...flagged.values()].map((a) => (
              <div key={a.id} className={`rounded-xl p-3 text-sm ${a.outcome === "rejected" ? "bg-red-50" : "bg-amber-50"}`}>
                <div className="flex items-center gap-2">
                  <b className="truncate">{who(a.studentId)?.name ?? a.studentId}</b>
                  <span className="ml-auto text-xs text-ink/45">{fmtTime(a.at)}</span>
                </div>
                <p className="mt-0.5 text-ink/70">{a.reason ? t(a.reason) : a.outcome}</p>
                {a.accuracyM !== undefined && <p className="text-xs text-ink/45">GPS ±{a.accuracyM} m{a.distanceM ? ` · ${a.distanceM} m ${t("outside")}` : ""}</p>}
                <button className="mt-1.5 text-xs font-semibold text-brand hover:underline" onClick={() => void act(() => att.mark(s.id, a.studentId, "present"))}>
                  {t("Mark present")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────── Records ─────────────

function RecordsTab({ course, data }: { course: Course; data: Data }) {
  const { school } = useStore();
  const t = useT();
  const [error, setError] = useState("");
  const students = studentsOf(school, course.id);
  const sessions = data.sessions.filter((s) => s.courseId === course.id).slice().reverse();
  const cell = new Map(data.records.map((r) => [`${r.sessionId}|${r.studentId}`, r]));

  const cycle = async (s: AttendanceSession, u: User) => {
    const m: Mark = cell.get(`${s.id}|${u.id}`)?.status ?? "absent";
    setError("");
    try {
      await att.mark(s.id, u.id, NEXT[m]);
      await data.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (sessions.length === 0) return <div className="mt-6"><Empty icon={ClipboardCheck} title={t("No sessions yet")} text={t("Start a session in the Session tab and the records appear here.")} /></div>;
  const avg = students.length ? Math.round(students.reduce((n, u) => n + (rate(sessions, data.records, u.id).pct ?? 0), 0) / students.length) : 0;
  const low = students.filter((u) => (rate(sessions, data.records, u.id).pct ?? 100) < LOW).length;

  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { k: t("Sessions"), v: sessions.length },
          { k: t("Average attendance"), v: `${avg}%` },
          { k: `${t("Below")} ${LOW}%`, v: low },
        ].map((x) => (
          <div key={x.k} className="card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{x.k}</p>
            <p className="mt-1 font-display text-3xl font-bold">{x.v}</p>
          </div>
        ))}
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{t("Click a cell to change it")}: P → L → E → A</p>
          <button className="btn-ghost ml-auto py-1.5 text-xs" onClick={() => download(`attendance-${slug(course.code + " " + course.name)}.csv`, courseCsv(school, course, sessions, data.records))}>
            <Download className="size-3.5" /> {t("Download report")}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        <div className="mt-3 overflow-x-auto">
          <table className="text-left text-sm">
            <thead className="text-xs text-ink/45">
              <tr>
                <th className="sticky left-0 bg-white py-2 pr-4 font-semibold">{t("Student")}</th>
                {sessions.map((s) => (
                  <th key={s.id} className="px-1 py-2 text-center font-semibold">
                    <button className="hover:text-brand" title={t("Download this session")} onClick={() => download(sessionFile(course, s), sessionCsv(school, course, s, data.records))}>
                      {fmtDay(s.startedAt)}
                      <span className="block font-normal">{fmtTime(s.startedAt)}</span>
                    </button>
                  </th>
                ))}
                <th className="py-2 pl-3 font-semibold">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {students.map((u) => {
                const r = rate(sessions, data.records, u.id);
                return (
                  <tr key={u.id}>
                    <td className="sticky left-0 bg-white py-1.5 pr-4">
                      <p className="whitespace-nowrap font-semibold">{u.name}</p>
                      <p className="font-mono text-[11px] text-ink/45">{u.username}</p>
                    </td>
                    {sessions.map((s) => {
                      const rec = cell.get(`${s.id}|${u.id}`);
                      const m: Mark = rec?.status ?? "absent";
                      return (
                        <td key={s.id} className="px-1 py-1.5 text-center">
                          <button className={`size-8 rounded-lg text-xs font-bold ${PILL[m]}`} onClick={() => void cycle(s, u)} title={rec ? `${fmtTime(rec.checkedInAt)} · ${rec.method}` : t("Absent")}>
                            {isLive(s) && !rec ? "·" : SHORT[m]}
                          </button>
                        </td>
                      );
                    })}
                    <td className={`py-1.5 pl-3 font-bold ${r.pct !== null && r.pct < LOW ? "text-red-700" : ""}`}>{r.pct === null ? "—" : `${r.pct}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ───────────── CSV ─────────────

const stamp = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return { ymd: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hm: `${p(d.getHours())}${p(d.getMinutes())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
};
const sessionFile = (c: Course, s: AttendanceSession) => `session-${slug(c.code || c.name)}-${stamp(s.startedAt).ymd}-${stamp(s.startedAt).hm}.csv`;

function sessionCsv(db: DB, c: Course, s: AttendanceSession, records: AttendanceRecord[]) {
  const recs = new Map(records.filter((r) => r.sessionId === s.id).map((r) => [r.studentId, r]));
  return toCsv([
    ["Course", c.name], ["Date", stamp(s.startedAt).ymd], ["Started", stamp(s.startedAt).time], ["Room", s.place ?? ""], [],
    ["Student number", "Name", "Email", "Status", "Check-in time", "Method"],
    ...studentsOf(db, c.id).map((u) => {
      const r = recs.get(u.id);
      return [u.username, u.name, u.email, r?.status ?? "absent", r ? stamp(r.checkedInAt).time : "", r?.method ?? ""];
    }),
  ]);
}

function courseCsv(db: DB, c: Course, sessions: AttendanceSession[], records: AttendanceRecord[]) {
  const cell = new Map(records.map((r) => [`${r.sessionId}|${r.studentId}`, r.status]));
  return toCsv([
    ["Student number", "Name", ...sessions.map((s) => `${stamp(s.startedAt).ymd} ${stamp(s.startedAt).time}`), "Attended", "Excused", "Attendance %"],
    ...studentsOf(db, c.id).map((u) => {
      const r = rate(sessions, records, u.id);
      return [u.username, u.name, ...sessions.map((s) => SHORT[(cell.get(`${s.id}|${u.id}`) ?? "absent") as Mark]), r.came, r.excused, r.pct === null ? "" : r.pct];
    }),
  ]);
}
