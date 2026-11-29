"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, BadgeCheck, Check, Info, LayoutGrid, List, Lock, Megaphone, Plus, ShieldQuestion, Trash2, X } from "lucide-react";
import { AppHeader, Countdown, RoundPill, SeatMeter, StatusBadge, fmtDate, useRequireRole } from "@/components/ui";
import { DAY_SHORT, useTimetable } from "@/lib/timetable";
import { CourseDetail, CourseImage } from "@/components/course-detail";
import { Avatar } from "@/components/profile";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { announcementsFor, currentRound, groupEcts, groupsForYear, optionFor, pendingCount, requiredEcts, roundForGroup, roundState, roundTitle, seatsLeft, seatsTaken, semesterStatus, studentTerm } from "@/lib/logic";
import type { Course, OptionGroup, Round, RoundState, Selection, Semester, Year } from "@/lib/types";

type View = "cards" | "table";
const VIEW_KEY = "option-student-view";
const SEM_LABEL: Record<Semester, string> = { S1: "Semester 1", S2: "Semester 2", A: "Whole year" };

export default function StudentPage() {
  const user = useRequireRole("student");
  const { db, now, pick, drop } = useStore();
  const t = useT();
  const [openCourse, setOpenCourse] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<Course | null>(null);
  const [view, setViewState] = useState<View>("cards");
  // Class times for the mandatory course list (the DSI team's timetable).
  const tt = useTimetable(user?.year ? db.courses.filter((c) => c.year === user.year).map((c) => c.id) : []);
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === "table") setViewState("table");
    } catch {}
  }, []);
  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  if (!user) return null;
  if (!user.year)
    return (
      <>
        <AppHeader user={user} />
        <main className="mx-auto max-w-xl px-5 py-16 text-center">
          <h1 className="font-display text-2xl font-bold">{t("Which year are you in?")}</h1>
          <p className="mt-2 text-ink/60">{t("Add your level to your profile so we can show your options.")}</p>
          <Link href="/profile" className="btn-brand mt-6">{t("Complete my profile")}</Link>
        </main>
      </>
    );

  const year: Year = user.year;
  const term = studentTerm(user, now);
  const round = currentRound(db, year, now)!;
  const state = roundState(round, now);
  const groups = groupsForYear(db, year);
  const need = requiredEcts(db, year);
  const enrolled = groups.reduce((n, g) => n + groupEcts(db, user.id, g.id, ["enrolled"]), 0);
  const pending = groups.reduce((n, g) => n + groupEcts(db, user.id, g.id, ["pending"]), 0);
  const yearCourses = db.courses.filter((c) => c.year === year);
  const pastGroups = db.groups.filter((g) => g.year < year);
  // Semester 1, then Semester 2, then anything that runs all year — skipping empty ones.
  const semesters = (["S1", "S2", "A"] as Semester[]).filter((sem) => yearCourses.some((c) => c.semester === sem) || groups.some((g) => g.semester === sem));

  const mine = (courseId: string) => db.selections.find((s) => s.studentId === user.id && s.courseId === courseId);
  const slotState = (g: OptionGroup) => {
    const r = roundForGroup(db, g);
    return { r, st: r ? roundState(r, now) : ("closed" as const) };
  };

  /** The button/label for one optional course — used on cards, table rows and the detail window. */
  const action = (c: Course, size: "sm" | "lg" = "sm") => {
    const sel = mine(c.id);
    const g = groups.find((g) => g.id === c.groupId)!;
    const { r, st } = slotState(g);
    const isOpen = st === "open";
    const room = g.ects - groupEcts(db, user.id, g.id);
    const big = size === "lg" ? "px-5 py-3 text-base" : "";
    if (sel)
      return (
        <div className="flex items-center gap-2">
          {sel.status === "rejected" ? (
            <StatusBadge status={sel.status} />
          ) : (
            <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${sel.status === "enrolled" ? "border-emerald-400/50 bg-emerald-100 text-emerald-800" : "border-amber-400/50 bg-amber-100 text-amber-800"}`}>
              <Check className="size-3.5" /> {g.name} ({sel.status === "enrolled" ? t("Enrolled") : t("Pending")})
            </span>
          )}
          {isOpen && sel.status !== "rejected" && (
            <button
              onClick={() => confirm(sel.status === "enrolled" ? `Drop ${c.name}? Your seat goes to the next student.` : `Withdraw your request for ${c.name}?`) && drop(sel.id)}
              className="rounded-lg p-1.5 text-ink/40 hover:bg-paper hover:text-brand"
              aria-label={`Drop ${c.name}`}
              title={sel.status === "enrolled" ? "Drop" : "Withdraw request"}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      );
    if (st === "upcoming") return <span className="text-xs font-semibold text-ink/45">{t("Opens")} {r && fmtDay(r.opensAt)}</span>;
    if (!isOpen) return <span className="text-xs font-semibold text-ink/40">{t("Closed")}</span>;
    if (seatsLeft(db, c) === 0) return <button className={`btn-ghost ${big}`} disabled>{t("Full")}</button>;
    if (c.ects > room) return <span className="text-xs text-ink/45">{g.name} {t("already chosen")}</span>;
    if (c.requiresApproval)
      return (
        <button className={`btn-ghost border-brand text-brand ${big}`} onClick={() => setRequesting(c)}>
          {t("Request seat")}
        </button>
      );
    return (
      <button className={`btn-brand ${big}`} onClick={() => pick(c.id)}>
        {t("Choose")}
      </button>
    );
  };

  const detail = openCourse ? db.courses.find((c) => c.id === openCourse) : null;
  const detailGroup = detail ? db.groups.find((g) => g.id === detail.groupId) : undefined;

  return (
    <>
      <AppHeader user={user} />

      <main className="mx-auto max-w-6xl px-5 py-8">
        {/* Who I am, where I am, what's open */}
        <section className="card overflow-hidden bg-[radial-gradient(600px_220px_at_100%_0%,rgba(166,25,46,0.10),transparent_70%)]">
          <div className="flex items-center gap-4 p-6">
            <Avatar user={user} size={60} className="hidden ring-2 ring-brand/60 ring-offset-2 ring-offset-white sm:grid" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
                {db.programme.short} · {t(term.label)}
              </p>
              <div className="mt-1 flex items-center gap-3">
                <h1 className="font-display text-3xl font-bold">{t("Hi")} {user.name.split(" ")[0]}</h1>
                <RoundPill round={round} />
              </div>
              <p className="mt-1 text-sm text-ink/55">
                {t(roundTitle(round))}: {fmtDate(round.opensAt)} → {fmtDate(round.closesAt)}
                <Link href="/profile#programme" className="ml-3 inline-flex items-center gap-0.5 font-semibold text-brand hover:underline">
                  {t("About my Master's")} <ArrowUpRight className="size-3.5" />
                </Link>
              </p>
            </div>
          </div>

          {/* One box per Opção, then the ECTS progress */}
          <div className="grid gap-3 border-t border-line px-6 py-5 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
            {groups.map((g) => {
              const sel = db.selections.find(
                (s) => s.studentId === user.id && s.status !== "rejected" && db.courses.find((c) => c.id === s.courseId)?.groupId === g.id,
              );
              const c = sel && db.courses.find((c) => c.id === sel.courseId);
              const { r, st } = slotState(g);
              const tone = sel?.status === "enrolled" ? "border-emerald-400/60 bg-emerald-50" : sel ? "border-amber-400/70 bg-amber-50" : st === "upcoming" ? "border-line bg-paper text-ink/50" : "border-dashed border-ink/25";
              const jump = () => document.getElementById(`slot-${g.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              return (
                <div key={g.id} className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${tone}`}>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5">
                      <b className={sel ? (sel.status === "enrolled" ? "text-emerald-800" : "text-amber-800") : ""}>{g.name}</b>
                      {sel && (
                        <span className={`rounded px-1.5 py-px text-[10px] font-bold ${sel.status === "enrolled" ? "bg-emerald-200/70 text-emerald-900" : "bg-amber-200/70 text-amber-900"}`}>
                          {sel.status === "enrolled" ? t("enrolled") : t("pending")}
                        </span>
                      )}
                      {!c && st !== "upcoming" && <span className="text-xs text-brand">· {t("choose")} {g.ects} ECTS</span>}
                    </p>
                    {c ? (
                      <p className="truncate text-ink/75">{c.name}</p>
                    ) : st === "upcoming" ? (
                      <p className="inline-flex items-center gap-1 text-xs"><Lock className="size-3" /> {t("opens")} {r && fmtDay(r.opensAt)}</p>
                    ) : null}
                  </div>
                  {c && st === "open" && (
                    <>
                      <button onClick={jump} className="rounded-md border border-amber-500/40 bg-white/70 px-2 py-1 text-xs font-semibold hover:bg-white">{t("Change")}</button>
                      <button
                        onClick={() => confirm(sel!.status === "enrolled" ? `Drop ${c.name}? Your seat goes to the next student.` : `Withdraw your request for ${c.name}?`) && drop(sel!.id)}
                        className="rounded-md p-1 text-ink/45 hover:text-brand"
                        aria-label={`Drop ${c.name}`}
                      >
                        <X className="size-4" />
                      </button>
                    </>
                  )}
                  {!c && st === "open" && (
                    <button onClick={jump} className="inline-flex items-center gap-1 rounded-md border border-brand/40 px-2 py-1 text-xs font-semibold text-brand hover:bg-brand/5">
                      <Plus className="size-3.5" /> {t("Select")}
                    </button>
                  )}
                </div>
              );
            })}
            <div className="flex flex-col justify-center gap-2 text-sm">
              {enrolled >= need ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <BadgeCheck className="size-4" /> {t("All options confirmed")}
                </span>
              ) : (
                <span className="text-ink/60">
                  <b className="text-ink">{enrolled}</b>/{need} {t("option ECTS confirmed")}
                  {pending > 0 && <span className="font-semibold text-amber-600"> · {pending} {t("pending")}</span>}
                </span>
              )}
              <span className="relative h-1.5 overflow-hidden rounded-full bg-line">
                <span className="absolute inset-y-0 left-0 rounded-full bg-emerald-500" style={{ width: `${need ? Math.min(100, (enrolled / need) * 100) : 0}%` }} />
                <span className="absolute inset-y-0 rounded-full bg-amber-400" style={{ left: `${need ? Math.min(100, (enrolled / need) * 100) : 0}%`, width: `${need ? Math.min(100, (pending / need) * 100) : 0}%` }} />
              </span>
            </div>
          </div>
          {db.selections
            .filter((s) => s.studentId === user.id && s.note && db.courses.find((c) => c.id === s.courseId)?.year === year)
            .map((s) => (
              <p key={s.id} className="mx-6 mb-4 rounded-lg bg-paper px-3 py-2 text-sm">
                <b>{db.courses.find((c) => c.id === s.courseId)?.name}</b> — {t("note")}: “{s.note}”
              </p>
            ))}
        </section>

        {/* Announcements */}
        {announcementsFor(db, year).length > 0 && (
          <section className="mt-6 grid gap-3 md:grid-cols-2">
            {announcementsFor(db, year)
              .slice(0, 2)
              .map((a) => (
                <Link key={a.id} href="/calendar" className={`card flex gap-3 p-4 transition hover:shadow-md ${a.pinned ? "border-brand/40" : ""}`}>
                  <Megaphone className="mt-0.5 size-5 shrink-0 text-brand" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{a.title}</span>
                    <span className="line-clamp-2 block text-sm text-ink/65">{a.body}</span>
                  </span>
                </Link>
              ))}
          </section>
        )}

        {/* One block per semester: mandatory courses first, then each Opção */}
        {semesters.map((sem, i) => {
          const status = semesterStatus(sem, now);
          const mandatory = yearCourses.filter((c) => !c.groupId && c.semester === sem).sort((a, b) => a.name.localeCompare(b.name));
          const slots = groups.filter((g) => g.semester === sem);
          const ects = mandatory.reduce((n, c) => n + c.ects, 0) + slots.reduce((n, g) => n + g.ects, 0);
          const badge =
            status === "now"
              ? ["Now", "bg-emerald-100 text-emerald-800"]
              : status === "past"
                ? ["Completed", "bg-ink/10 text-ink/60"]
                : status === "next"
                  ? ["Coming next", "bg-sky-100 text-sky-800"]
                  : ["All year", "bg-violet-100 text-violet-800"];
          return (
            <section key={sem} className={`mt-10 ${status === "past" ? "opacity-80" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-2xl font-bold">
                  {t("Year")} {year} · {t(SEM_LABEL[sem])}
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge[1]}`}>{t(badge[0])}</span>
                <span className="text-sm text-ink/45">· {ects} ECTS {t("total")}</span>
                {i === 0 && (
                  <div className="ml-auto flex gap-1 rounded-xl border border-line bg-white p-1 text-sm" role="group" aria-label={t("View")}>
                    {([
                      ["cards", LayoutGrid, "Cards"],
                      ["table", List, "Table"],
                    ] as const).map(([v, Icon, label]) => (
                      <button
                        key={v}
                        onClick={() => setView(v)}
                        aria-pressed={view === v}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${view === v ? "bg-brand text-white" : "text-ink/60 hover:text-ink"}`}
                      >
                        <Icon className="size-4" /> {t(label)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {mandatory.length > 0 && (
                <div className="mt-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink/50">
                    {t("Mandatory courses")} ({mandatory.reduce((n, c) => n + c.ects, 0)} ECTS)
                  </p>
                  {view === "cards" ? (
                    <div className="mt-2 grid gap-4 md:grid-cols-2">
                      {mandatory.map((c) => {
                        const prof = db.professors.find((p) => p.id === c.professorId);
                        const times = tt.slots.filter((x) => x.courseId === c.id).map((x) => `${t(DAY_SHORT[x.weekday])} · ${x.starts}–${x.ends}`);
                        return (
                          <button key={c.id} onClick={() => setOpenCourse(c.id)} className="card flex flex-col p-4 text-left transition hover:shadow-md">
                            <span className="flex items-start gap-2">
                              <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${areaTone(c.name)}`}>
                                {c.area}
                                {c.code && ` · ${c.code}`}
                              </span>
                              <b className="ml-auto text-xs">{c.ects} ECTS</b>
                            </span>
                            <span className="mt-3 font-display text-base font-bold leading-snug">{c.name}</span>
                            <span className="mt-0.5 truncate text-xs text-ink/50">{[prof && `${prof.title} ${prof.name}`.trim(), ...times].filter(Boolean).join(" · ") || "\u00a0"}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="card mt-2 overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left text-sm">
                        <thead className="border-b border-line bg-band/60 text-xs uppercase tracking-wide text-ink/55">
                          <tr>
                            <th className="px-4 py-3 font-semibold">{t("Course")}</th>
                            <th className="px-4 py-3 font-semibold">{t("Area")}</th>
                            <th className="px-4 py-3 font-semibold">{t("Professor")}</th>
                            <th className="px-4 py-3 font-semibold">{t("Classes")}</th>
                            <th className="px-4 py-3 text-right font-semibold">ECTS</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {mandatory.map((c) => {
                            const prof = db.professors.find((p) => p.id === c.professorId);
                            const times = tt.slots.filter((x) => x.courseId === c.id).map((x) => `${t(DAY_SHORT[x.weekday])} ${x.starts}–${x.ends}`);
                            return (
                              <tr key={c.id} className="hover:bg-paper/60">
                                <td className="px-4 py-3">
                                  <button onClick={() => setOpenCourse(c.id)} className="text-left font-semibold hover:text-brand hover:underline">{c.name}</button>
                                  {c.code && <span className="block text-xs text-ink/45">{c.code}</span>}
                                </td>
                                <td className="px-4 py-3 text-ink/60">{c.area}</td>
                                <td className="px-4 py-3 text-ink/60">{prof ? `${prof.title} ${prof.name}`.trim() : "—"}</td>
                                <td className="px-4 py-3 text-ink/60">{times.join(", ") || "—"}</td>
                                <td className="px-4 py-3 text-right text-ink/60">{c.ects}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {slots.map((g) => (
                <OptionSlot
                  key={g.id}
                  group={g}
                  options={yearCourses.filter((c) => c.groupId === g.id)}
                  view={view}
                  mine={mine}
                  slot={slotState(g)}
                  action={action}
                  onOpen={setOpenCourse}
                />
              ))}

              {mandatory.length === 0 && slots.length === 0 && <p className="mt-4 text-sm text-ink/50">{t("Nothing scheduled this semester.")}</p>}
            </section>
          );
        })}

        {pastGroups.length > 0 && (
          <p className="mt-10 text-sm text-ink/60">
            {t("Completed earlier")}:{" "}
            {pastGroups
              .map((g) => {
                const o = optionFor(db, user, g.id);
                return `${g.name} — ${o ? o.course.name : "not recorded"}`;
              })
              .join(" · ")}
          </p>
        )}
      </main>

      {detail && (
        <CourseDetail course={detail} group={detailGroup} onClose={() => setOpenCourse(null)}>
          {detailGroup && detail.year === year ? (
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <SeatMeter taken={seatsTaken(db, detail.id)} capacity={detail.capacity} pending={detail.requiresApproval ? pendingCount(db, detail.id) : 0} />
                {detail.requiresApproval && (
                  <p className="mt-2 text-xs text-ink/60">Needs the course director&apos;s acceptance. A pending request doesn&apos;t hold a seat.</p>
                )}
              </div>
              <div>{action(detail, "lg")}</div>
            </div>
          ) : !detailGroup ? (
            <p className="text-sm text-ink/70">Mandatory course — every student in Year {detail.year} takes it. Nothing to choose.</p>
          ) : null}
        </CourseDetail>
      )}

      {requesting && (
        <RequestDialog
          course={requesting}
          onClose={() => setRequesting(null)}
          onSubmit={(m) => {
            if (pick(requesting.id, m)) {
              setRequesting(null);
              setOpenCourse(null);
            }
          }}
        />
      )}
    </>
  );
}

/** A calm colour per course for its area badge. */
const AREA_TONES = ["bg-amber-100 border-amber-300 text-amber-900", "bg-sky-100 border-sky-300 text-sky-900", "bg-emerald-100 border-emerald-300 text-emerald-900", "bg-rose-100 border-rose-300 text-rose-900", "bg-violet-100 border-violet-300 text-violet-900"];
const areaTone = (name: string) => AREA_TONES[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AREA_TONES.length];

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** One Opção: its tag, when it opens, and its options as cards or a table. Not-yet-open slots are greyed out. */
function OptionSlot({
  group: g,
  options,
  view,
  mine,
  slot,
  action,
  onOpen,
}: {
  group: OptionGroup;
  options: Course[];
  view: View;
  mine: (courseId: string) => Selection | undefined;
  slot: { r?: Round; st: RoundState };
  action: (c: Course) => React.ReactNode;
  onOpen: (id: string) => void;
}) {
  const { db, user } = useStore();
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const { r, st } = slot;
  const chosen = options.filter((c) => {
    const s = mine(c.id);
    return s && s.status !== "rejected";
  });
  const done = groupEcts(db, user!.id, g.id) >= g.ects;
  const locked = st === "upcoming";
  // Once the window has closed and a choice is made, show just that choice.
  const list = st === "closed" && chosen.length > 0 && !showAll ? chosen : options;

  return (
    <div className="mt-8 scroll-mt-24" id={`slot-${g.id}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className={`rounded-lg px-2.5 py-1 font-display text-base font-bold ${locked ? "bg-ink/10 text-ink/55" : "bg-brand text-white"}`}>{g.name}</span>
        {done && <Check className="size-5 text-emerald-600" />}
        <span className="text-sm text-ink/60">
          {t("choose one")} ({g.ects} ECTS) · {options.length} {t("options")}
        </span>
        <span className="ml-auto text-sm">
          {st === "open" && r && (
            <span className="font-semibold text-emerald-700">
              {t("Open")} · {t("closes in")} <Countdown to={r.closesAt} />
            </span>
          )}
          {st === "upcoming" && r && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink/55">
              <Lock className="size-4" /> {t("Opens")} {fmtDate(r.opensAt)}
            </span>
          )}
          {st === "closed" && <span className="text-ink/45">{t("Selection closed")}</span>}
        </span>
      </div>

      <div className={locked ? "grayscale opacity-60" : ""}>
        {view === "cards" ? (
          <div className="grid gap-4 md:grid-cols-2">
            {list.map((c) => {
              const sel = mine(c.id);
              const active = sel && sel.status !== "rejected";
              const prof = db.professors.find((p) => p.id === c.professorId);
              const left = seatsLeft(db, c);
              return (
                <article
                  key={c.id}
                  className={`card flex flex-col p-4 transition hover:shadow-md ${
                    active ? (sel!.status === "enrolled" ? "border-emerald-400/70 bg-emerald-50/40" : "border-amber-400/80 bg-amber-50/40") : ""
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-bold uppercase tracking-wide text-brand">
                      {c.area}
                      {c.code && ` · ${c.code}`}
                    </span>
                    {c.requiresApproval && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-violet-700" title={t("Needs acceptance")}>
                        <ShieldQuestion className="size-3" />
                      </span>
                    )}
                    <span className={`ml-auto ${left === 0 ? "font-semibold text-brand" : "text-ink/50"}`}>
                      {left} / {c.capacity} {t("spots left")}
                    </span>
                    <b className="text-ink">{c.ects} ECTS</b>
                  </div>
                  <button onClick={() => onOpen(c.id)} className="mt-2 text-left font-display text-base font-bold leading-snug hover:text-brand">
                    {c.name}
                  </button>
                  <p className="mt-1 line-clamp-2 flex-1 text-sm text-ink/60">{c.description}</p>
                  <div className="mt-4 flex min-h-9 items-center gap-2 border-t border-line pt-3">
                    <span className="min-w-0 flex-1 truncate text-xs text-ink/50">{prof ? `${prof.title} ${prof.name}`.trim() : ""}</span>
                    {action(c)}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-line bg-band/60 text-xs uppercase tracking-wide text-ink/55">
                <tr>
                  <th className="px-4 py-3 font-semibold">{t("Course")}</th>
                  <th className="px-4 py-3 font-semibold">{t("Area")}</th>
                  <th className="px-4 py-3 font-semibold">ECTS</th>
                  <th className="w-48 px-4 py-3 font-semibold">{t("Seats")}</th>
                  <th className="px-4 py-3 text-right font-semibold" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((c) => {
                  const sel = mine(c.id);
                  const active = sel && sel.status !== "rejected";
                  return (
                    <tr key={c.id} className={active ? "bg-brand/5" : "hover:bg-paper/60"}>
                      <td className="px-4 py-3">
                        <button onClick={() => onOpen(c.id)} className="flex items-center gap-3 text-left">
                          <CourseImage course={c} className="size-10 shrink-0 rounded-lg" />
                          <span>
                            <span className="block font-semibold hover:text-brand hover:underline">{c.name}</span>
                            {c.requiresApproval && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700">
                                <ShieldQuestion className="size-3" /> {t("Needs acceptance")}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-ink/60">{c.area}</td>
                      <td className="px-4 py-3 text-ink/60">{c.ects}</td>
                      <td className="px-4 py-3">
                        <SeatMeter taken={seatsTaken(db, c.id)} capacity={c.capacity} pending={c.requiresApproval ? pendingCount(db, c.id) : 0} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">{action(c)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {st === "closed" && chosen.length > 0 && options.length > chosen.length && (
        <button className="mt-3 text-sm font-semibold text-brand hover:underline" onClick={() => setShowAll(!showAll)}>
          {showAll ? t("Show only my choice") : `${t("See all")} ${options.length} ${t("options")}`}
        </button>
      )}
    </div>
  );
}

function RequestDialog({ course, onClose, onSubmit }: { course: Course; onClose: () => void; onSubmit: (motivation: string) => void }) {
  const [m, setM] = useState("");
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-ink/50">{course.code} · {course.ects} ECTS</p>
            <h2 className="font-display text-xl font-bold">Request a seat in {course.name}</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-paper" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-3 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          The course director decides on requests here, so there&apos;s no need to email. A pending request doesn&apos;t reserve a seat.
        </p>
        <label className="label mt-5" htmlFor="mot">{course.requestPrompt ?? "Message to the course director (optional)"}</label>
        <textarea id="mot" className="input min-h-28" value={m} onChange={(e) => setM(e.target.value)} />
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-brand" onClick={() => onSubmit(m)}>Send request</button>
        </div>
      </div>
    </div>
  );
}
