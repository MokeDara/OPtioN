"use client";
import { useState } from "react";
import { BookOpen, Check, ChevronDown, Download, X } from "lucide-react";
import { AppHeader, Empty, fmtDate, useRequireRole } from "@/components/ui";
import { Avatar } from "@/components/profile";
import { download, slug } from "@/components/staff";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { courseListCsv, courseRoster, pendingCount, professorView, seatsLeft, seatsTaken } from "@/lib/logic";
import { ClassTimes } from "@/components/timetable";
import { useTimetable, type Room, type Slot } from "@/lib/timetable";
import type { Course } from "@/lib/types";

/** Professor view: the courses this person teaches — students, seat requests (accept/decline), class times, messages. */
export default function MyCoursesPage() {
  const user = useRequireRole(["professor", "director", "assistant"]);
  const { school } = useStore();
  const t = useT();
  if (!user) return null;
  const { courses } = professorView(school, user.professorId);
  const pending = courses.reduce((n, c) => n + pendingCount(school, c.id), 0);
  const optional = courses.filter((c) => c.groupId);
  const capacity = optional.reduce((n, c) => n + c.capacity, 0);
  const enrolledOptional = optional.reduce((n, c) => n + seatsTaken(school, c.id), 0);
  const enrolledTotal = courses.reduce((n, c) => n + (c.groupId ? seatsTaken(school, c.id) : courseRoster(school, c.id).length), 0);

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <h1 className="font-display text-3xl font-bold">{t("My courses")}</h1>
        <p className="mt-1 text-sm text-ink/60">{t("Manage seat requests, optional course capacity and enrolled students.")}</p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50">{t("Courses I teach")}</p>
            <p className="mt-2 font-display text-3xl font-bold">{courses.length}</p>
            <p className="mt-1 truncate text-xs text-ink/50">
              {[...new Set(courses.map((c) => `${school.programmes.find((p) => p.id === c.programmeId)?.short ?? ""} · ${school.groups.find((g) => g.id === c.groupId)?.name ?? t("Mandatory")}`))].join(", ")}
            </p>
          </div>
          <div className="card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50">{t("Students enrolled")}</p>
            <p className="mt-2 font-display text-3xl font-bold text-emerald-600">
              {enrolledTotal}
              {capacity > 0 && <span className="text-base font-medium text-ink/45"> / {capacity}</span>}
            </p>
            <p className="mt-1 text-xs text-ink/50">{pending > 0 ? t("Awaiting approvals") : t("Up to date")}</p>
          </div>
          <div className="card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50">{t("Seat requests pending")}</p>
            <p className="mt-2 flex items-center gap-2 font-display text-3xl font-bold text-amber-600">
              {pending}
              {pending > 0 && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-amber-800">{t("Action needed")}</span>}
            </p>
            <p className="mt-1 text-xs text-ink/50">{pending > 0 ? t("Review the queue below") : t("Nothing waiting")}</p>
          </div>
          <div className="card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50">{t("Available capacity")}</p>
            <p className="mt-2 font-display text-3xl font-bold">
              {Math.max(0, capacity - enrolledOptional)} <span className="font-sans text-base font-medium text-ink/45">{t("seats left")}</span>
            </p>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${capacity ? (enrolledOptional / capacity) * 100 : 0}%` }} />
            </span>
          </div>
        </div>

        <section className="mt-8 space-y-4">
          {courses.length === 0 ? (
            <Empty icon={BookOpen} title={t("No courses yet")} text={t("The DSI team links you to the courses you teach.")} />
          ) : (
            <CourseList courses={courses} />
          )}
        </section>
      </main>
    </>
  );
}

function CourseList({ courses }: { courses: Course[] }) {
  const tt = useTimetable(courses.map((c) => c.id));
  return (
    <>
      {courses.map((c) => (
        <CourseRoster key={c.id} course={c} slots={tt.slots.filter((s) => s.courseId === c.id)} rooms={tt.rooms} />
      ))}
    </>
  );
}

function CourseRoster({ course: c, slots, rooms }: { course: Course; slots: Slot[]; rooms: Room[] }) {
  const { school, decide } = useStore();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const left = c.groupId ? seatsLeft(school, c) : 1;
  const prog = school.programmes.find((p) => p.id === c.programmeId);
  const group = school.groups.find((g) => g.id === c.groupId);
  const roster = courseRoster(school, c.id);
  const enrolled = roster.filter((r) => r.status !== "pending");
  const requests = roster.filter((r) => r.status === "pending");

  return (
    <div className="card overflow-hidden">
      <button className="block w-full p-5 text-left hover:bg-paper/40" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-content-center rounded-xl bg-gradient-to-br from-brand to-[#d9475a] text-center text-white shadow-sm">
            <span className="text-[9px] font-semibold uppercase opacity-80">{c.area}</span>
            <span className="text-[11px] font-bold leading-none">{c.ects} ECTS</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-display text-lg font-bold leading-tight">{c.name}</span>
              <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                {prog?.short} · {t("Year")} {c.year} · {c.semester === "A" ? t("Annual") : c.semester} · {group ? group.name : t("Mandatory")}
              </span>
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/55">
              {group && <b className="text-ink">{left} {t("seats left")}</b>}
              {c.courseDirector && <span>{t("Course Director")}: {c.courseDirector}</span>}
            </p>
            <div className="mt-1.5">
              <ClassTimes slots={slots} rooms={rooms} />
            </div>
          </div>
          <span className="hidden shrink-0 text-right text-sm sm:block">
            <b className="font-display text-xl">{enrolled.length}</b> <span className="text-ink/50">{t("students")}</span>
            {requests.length > 0 && <span className="block text-xs font-semibold text-amber-600">{requests.length} {t("requesting")}</span>}
          </span>
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line">
            <ChevronDown className={`size-4 text-ink/50 transition ${open ? "rotate-180" : ""}`} />
          </span>
        </div>
        {group && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-ink/55">
              <span>{t("Seat allocation progress")}</span>
              <span>
                <b className="text-ink">{seatsTaken(school, c.id)}/{c.capacity}</b> {t("admitted")} · {requests.length} {t("pending")}
              </span>
            </div>
            <span className="relative mt-1.5 block h-2 overflow-hidden rounded-full bg-line">
              <span className="absolute inset-y-0 left-0 bg-emerald-500" style={{ width: `${c.capacity ? (seatsTaken(school, c.id) / c.capacity) * 100 : 0}%` }} />
              <span
                className="absolute inset-y-0 bg-amber-400"
                style={{ left: `${c.capacity ? (seatsTaken(school, c.id) / c.capacity) * 100 : 0}%`, width: `${c.capacity ? (Math.min(requests.length, left) / c.capacity) * 100 : 0}%` }}
              />
            </span>
          </div>
        )}
      </button>

      {open && (
        <div className="border-t border-line p-4">
          {requests.length > 0 && (
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">{t("Seat requests")} ({requests.length})</p>
              <div className="mt-2 space-y-2">
                {requests.map(({ student, selection }) => (
                  <div key={student.id} className="rounded-xl bg-amber-50 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Avatar user={student} size={28} />
                      <b>{student.name}</b>
                      <span className="font-mono text-xs text-ink/50">· {student.username}</span>
                      <span className="rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-semibold text-ink/60">
                        {school.programmes.find((p) => p.id === student.programmeId)?.short} · {t("Year")} {student.year}
                      </span>
                      <span className="ml-auto text-xs text-ink/50">{selection && fmtDate(selection.createdAt)}</span>
                    </div>
                    {selection?.motivation && <p className="mt-1.5 text-ink/75">“{selection.motivation}”</p>}
                    {selection && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <input
                          className="input min-w-40 flex-1 py-1.5 text-sm"
                          placeholder={t("Note to the student (optional)")}
                          value={notes[selection.id] ?? ""}
                          onChange={(e) => setNotes({ ...notes, [selection.id]: e.target.value })}
                        />
                        <button className="btn-primary py-1.5 text-sm" disabled={left === 0} title={left === 0 ? t("Course is full") : ""} onClick={() => decide(selection.id, true, notes[selection.id])}>
                          <Check className="size-4" /> {t("Accept")}
                        </button>
                        <button className="btn-ghost py-1.5 text-sm text-brand" onClick={() => decide(selection.id, false, notes[selection.id])}>
                          <X className="size-4" /> {t("Decline")}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">
              {group ? t("Enrolled students") : t("Students in this year")} ({enrolled.length})
            </p>
            {group && (
              <button className="btn-ghost py-1.5 text-xs" onClick={() => download(`${slug(c.code + " " + c.name)}-students.csv`, courseListCsv(school, c.id))}>
                <Download className="size-3.5" /> {t("Download list")}
              </button>
            )}
          </div>
          {enrolled.length === 0 ? (
            <p className="mt-3 text-sm text-ink/50">{t("No students yet.")}</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-ink/45">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">ID</th>
                    <th className="py-2 pr-4 font-semibold">{t("Student")}</th>
                    <th className="py-2 font-semibold">Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {enrolled.map(({ student }) => (
                    <tr key={student.id}>
                      <td className="py-2 pr-4 font-mono text-xs">{student.username}</td>
                      <td className="py-2 pr-4">{student.name}</td>
                      <td className="py-2">
                        <a href={`mailto:${student.email}`} className="text-brand hover:underline">{student.email}</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
