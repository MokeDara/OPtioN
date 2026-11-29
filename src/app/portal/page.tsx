"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, ArrowUpRight, BookOpen, Building2, CalendarDays, Copy, FileSpreadsheet, GitPullRequestArrow, GraduationCap, Info, KeyRound, LifeBuoy, LogOut, Mail, Menu, Moon, Pencil, Plus, Search, Send, ShieldCheck, Sun, Trash2, UserCheck, UserPlus, UserRound, Users, UserX, X } from "lucide-react";
import { Empty, Logo, fmtDate } from "@/components/ui";
import { PrefsToggle, ThemeSwitch, usePrefs, useT } from "@/lib/prefs";
import { SignInForm } from "@/components/sign-in";
import { Avatar } from "@/components/profile";
import { Courses, ProfileModal, download } from "@/components/staff";
import { Requests, Rounds } from "@/components/programme-admin";
import { CoursePicker, Professors } from "@/components/professors";
import { STATUS, StatusChip, TOPICS, Thread } from "@/components/support";
import { ProgrammeInfo } from "@/components/programme-info";
import { TimetableWorkspace } from "@/components/timetable";
import { useStore } from "@/lib/store";
import { approveAccess, createDepartment, declineAccess, deleteDepartment, setRequestCourses, yearsOf } from "@/lib/logic";
import { activeSelections, assignStaff, scope, createProgramme, generalListCsv, setStaffRole, setStaffTitle, createStaff, directorOf, linkStaffProfessor, replyTicket, resetPassword, setTicketStatus, setUserActive, updateProgramme, type NewProgramme } from "@/lib/logic";
import { STAFF_ROLES, type Programme, type ProgrammeContact, type TicketStatus, type User, type Year } from "@/lib/types";

type Tab = "programmes" | "access" | "students" | "courses" | "timetable" | "rounds" | "professors" | "support" | "mail";
type Creds = { name: string; email: string; username: string; password: string; link: string };
type StaffRole = "director" | "assistant" | "professor" | "admin";
const ROLE: Record<string, { label: string; cls: string }> = {
  director: { label: "Course director", cls: "bg-brand/10 text-brand" },
  assistant: { label: "Assistant", cls: "bg-sky-100 text-sky-800" },
  professor: { label: "Professor", cls: "bg-emerald-100 text-emerald-800" },
  admin: { label: "DSI team", cls: "bg-ink text-white" },
};

export default function PortalPage() {
  const { school, user, logout } = useStore();
  const router = useRouter();
  const t = useT(); // department names follow EN/PT
  const [tab, setTab] = useState<Tab>("programmes");
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { theme, setTheme } = usePrefs();
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("option-portal-rail") === "1");
    } catch {}
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((v) => {
      try {
        localStorage.setItem("option-portal-rail", v ? "0" : "1");
      } catch {}
      return !v;
    });
  const [creating, setCreating] = useState(false);
  const [dept, setDept] = useState("");
  const [newDept, setNewDept] = useState(false);
  const [invite, setInvite] = useState<{ role: StaffRole; programmeId?: string } | null>(null);
  const [creds, setCreds] = useState<Creds | null>(null);

  if (!user || user.role !== "admin")
    return (
      <SignInForm
        roles={["admin"]}
        badge="DSI"
        title="DSI portal"
        subtitle="For the DSI management and technical team: programmes, staff access, courses, professors and support requests."
        idLabel="Username or email"
        idPlaceholder="admin"
        onSignedIn={() => undefined}
        showHome={false}
      />
    );

  const openTickets = school.tickets.filter((t) => t.status !== "resolved").length;
  const pendingAccess = (school.accessRequests ?? []).filter((r) => r.status === "pending").length;
  // With a department picked, every number counts only that department's degrees.
  const inDept = new Set(school.programmes.filter((p) => !dept || p.department === dept).map((p) => p.id));
  const nProgrammes = inDept.size;
  const nStudents = school.users.filter((u) => u.role === "student" && (!dept || inDept.has(u.programmeId ?? ""))).length;
  const nStaff = school.users.filter((u) => STAFF_ROLES.includes(u.role) && u.active !== false && (!dept || inDept.has(u.programmeId ?? ""))).length;
  const nProfessors = dept
    ? new Set(school.courses.filter((c) => inDept.has(c.programmeId) && c.professorId).map((c) => c.professorId)).size
    : school.professors.length;
  const departments = (school.departments.length ? school.departments.map((d) => d.name) : [...new Set(school.programmes.map((p) => p.department))]).sort();
  const deptName = dept || (departments.length === 1 ? departments[0] : school.school);
  const year = school.programmes.find((p) => p.academicYear)?.academicYear;

  const groups: { title: string; items: { id: Tab; label: string; icon: typeof BookOpen; count?: number; badge?: number }[] }[] = [
    {
      title: "Academics",
      items: [
        { id: "programmes", label: "Degrees", icon: GraduationCap, count: nProgrammes },
        { id: "courses", label: "Courses", icon: BookOpen },
        { id: "timetable", label: "Rooms & timetable", icon: CalendarDays },
        { id: "rounds", label: "Rounds & requests", icon: GitPullRequestArrow, badge: school.selections.filter((x) => x.status === "pending").length },
      ],
    },
    {
      title: "People",
      items: [
        { id: "students", label: "All students", icon: Users, count: nStudents },
        { id: "professors", label: "Professors", icon: UserRound, count: nProfessors },
        { id: "access", label: "Staff access", icon: ShieldCheck, count: nStaff, badge: pendingAccess },
      ],
    },
    {
      title: "Communications",
      items: [
        { id: "support", label: "Support", icon: LifeBuoy, count: openTickets },
        { id: "mail", label: "Sent mail", icon: Send },
      ],
    },
  ];
  const go = (t: Tab) => {
    setTab(t);
    setMenu(false);
  };
  const stats: { id: Tab; k: string; v: number; hint: string }[] = [
    { id: "programmes", k: "Programmes", v: nProgrammes, hint: "View all degrees" },
    { id: "students", k: "Students", v: nStudents, hint: "Manage enrolments" },
    { id: "access", k: "Staff", v: nStaff, hint: "Access permissions" },
    { id: "professors", k: "Professors", v: nProfessors, hint: "Faculty directory" },
    { id: "support", k: "Open support", v: openTickets, hint: "Ticket queue" },
  ];

  // c = collapsed: a narrow rail of icons (computer only); the phone drawer is always full.
  const side = (c: boolean) => (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-2 py-4 ${c ? "justify-center px-2" : "px-4"}`}>
        {c ? (
          <span className="grid size-9 place-items-center rounded-lg bg-brand font-display text-lg font-bold text-white">!</span>
        ) : (
          <>
            <Logo className="text-xl" />
            <span className="rounded-md border border-line px-1.5 py-0.5 text-[11px] font-semibold text-ink/60">Portal</span>
          </>
        )}
      </div>
      <div className={c ? "px-2" : "px-3"}>
        {c ? (
          <button
            className="grid h-10 w-full place-items-center rounded-xl border border-line bg-paper/60 text-brand"
            title={t(deptName)}
            aria-label={t(deptName)}
            onClick={toggleCollapsed}
          >
            <Building2 className="size-4" />
          </button>
        ) : (
        <label className="flex items-center gap-2.5 rounded-xl border border-line bg-paper/60 px-3 py-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
            <Building2 className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink/45">Department</span>
            <select
              className="w-full truncate bg-transparent text-sm font-semibold outline-none"
              value={dept}
              onChange={(e) => (e.target.value === "__new" ? setNewDept(true) : setDept(e.target.value))}
              aria-label="Department"
            >
              <option value="">{departments.length === 1 ? t(departments[0]) : t("All departments")}</option>
              {departments.length > 1 && departments.map((d) => <option key={d} value={d}>{t(d)}</option>)}
              <option value="__new">+ New department…</option>
            </select>
          </span>
        </label>
        )}
      </div>
      <nav className={`mt-4 flex-1 overflow-y-auto ${c ? "px-2" : "px-3"}`}>
        {groups.map((g) => (
          <div key={g.title} className="mb-4">
            {c ? <div className="mx-2 mb-2 border-t border-line" /> : <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">{g.title}</p>}
            {g.items.map((it) => {
              const on = tab === it.id;
              return (
                <button
                  key={it.id}
                  onClick={() => go(it.id)}
                  title={c ? it.label : undefined}
                  aria-label={it.label}
                  className={`relative flex w-full items-center rounded-lg py-2 text-left text-sm transition ${c ? "justify-center" : "gap-2.5 px-3"} ${
                    on ? "bg-brand/10 font-semibold text-ink ring-1 ring-brand/40" : "text-ink/65 hover:bg-paper hover:text-ink"
                  }`}
                >
                  {on && !c && <span className="absolute -left-3 top-1.5 bottom-1.5 w-1 rounded-r bg-brand" />}
                  <it.icon className={`${c ? "size-5" : "size-4"} ${on ? "text-brand" : ""}`} />
                  {!c && <span className="flex-1">{it.label}</span>}
                  {!!it.badge &&
                    (c ? (
                      <span className="absolute right-1.5 top-1 size-2 rounded-full bg-amber-400" />
                    ) : (
                      <span className="grid min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-black">{it.badge}</span>
                    ))}
                  {!c && !it.badge && it.count !== undefined && <span className="text-xs text-ink/40">{it.count}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className={`space-y-3 border-t border-line ${c ? "p-2" : "p-3"}`}>
        {c ? (
          <button
            className="grid h-10 w-full place-items-center rounded-xl border border-line text-ink/70 hover:text-ink"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title={theme === "dark" ? t("Day mode") : t("Night mode")}
            aria-label={theme === "dark" ? t("Day mode") : t("Night mode")}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        ) : (
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-ink/55">Appearance</span>
            <ThemeSwitch />
          </div>
        )}
        <div className={`flex items-center rounded-xl bg-paper/60 py-2 ${c ? "flex-col gap-2 px-1" : "gap-2.5 px-3"}`}>
          <Avatar user={user} size={32} />
          {!c && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-ink/45">DSI team</p>
            </div>
          )}
          <button
            className="rounded-lg p-1.5 text-ink/50 hover:bg-paper hover:text-brand"
            aria-label="Log out"
            title="Log out"
            onClick={() => {
              router.push("/portal");
              void logout();
            }}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="portal min-h-screen md:flex">
      {/* Sidebar: fixed on a computer, a drawer on a phone */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 border-r border-line bg-white transition-[width] duration-200 md:block ${collapsed ? "w-[72px]" : "w-64"}`}>
        {side(collapsed)}
      </aside>
      {menu && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-line bg-white shadow-2xl">{side(false)}</aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-paper/90 px-4 py-3 backdrop-blur md:px-8">
          {/* ☰ — on a computer it folds the sidebar to icons and back; on a phone it opens the sidebar */}
          <button
            className="rounded-lg border border-line p-2 hover:bg-paper"
            onClick={() => (window.matchMedia("(min-width: 768px)").matches ? toggleCollapsed() : setMenu(true))}
            aria-label={collapsed ? "Expand the menu" : "Collapse the menu"}
            title={collapsed ? "Expand the menu" : "Collapse the menu"}
          >
            <Menu className="size-5" />
          </button>
          <Logo className="text-lg md:hidden" />
          <span className="flex-1" />
          <span className="hidden max-w-[22rem] items-center gap-1.5 truncate text-sm font-semibold text-ink/70 sm:flex" title={deptName}>
            <Building2 className="size-4 shrink-0 text-brand" /> <span className="truncate">{t(deptName)}</span>
          </span>
          <PrefsToggle theme={false} />
          <button
            className="btn-brand py-1.5 text-sm md:hidden"
            onClick={() => {
              setTab("programmes");
              setCreating(true);
            }}
          >
            <Plus className="size-4" /> New
          </button>
        </div>

        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
                Management portal{year && <span className="text-ink/45"> · {year}</span>}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold md:text-3xl">{t(dept || school.school)}</h1>
            </div>
            <button
              className="btn-primary hidden md:inline-flex"
              onClick={() => {
                setTab("programmes");
                setCreating(true);
              }}
            >
              <Plus className="size-4" /> New degree
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((s) => (
              <button
                key={s.id}
                onClick={() => go(s.id)}
                className={`card group p-4 text-left transition hover:border-brand/50 ${tab === s.id ? "border-brand/60 ring-1 ring-brand/30" : ""}`}
              >
                <p className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-ink/50">
                  {s.k} <ArrowUpRight className={`size-3.5 ${tab === s.id ? "text-brand" : "text-ink/30 group-hover:text-brand"}`} />
                </p>
                <p className="mt-2 flex items-end justify-between gap-2">
                  <span className="font-display text-3xl font-bold">{s.v}</span>
                  <span className="hidden text-[11px] text-ink/40 sm:inline">{s.hint}</span>
                </p>
              </button>
            ))}
          </div>

          <div className="mt-8">
            {tab === "programmes" && <Programmes dept={dept} onDeptRemoved={() => setDept("")} creating={creating} onCreating={setCreating} onInvite={setInvite} onCourses={() => setTab("courses")} />}
            {tab === "access" && <StaffAccess onInvite={setInvite} onCreds={setCreds} />}
            {tab === "students" && <AllStudents />}
            {tab === "courses" && <CoursesTab />}
            {tab === "timetable" && <TimetableWorkspace />}
            {tab === "rounds" && <RoundsAndRequests />}
            {tab === "professors" && <Professors canEdit />}
            {tab === "support" && <Support />}
            {tab === "mail" && <SentMail />}
          </div>
        </main>
      </div>

      {invite && (
        <AddStaff
          initial={invite}
          onClose={() => setInvite(null)}
          onCreated={(c) => {
            setInvite(null);
            setCreds(c);
          }}
        />
      )}
      {creds && <CredentialsDialog creds={creds} onClose={() => setCreds(null)} />}
      {newDept && (
        <DepartmentDialog
          onClose={() => setNewDept(false)}
          onCreated={(name) => {
            setNewDept(false);
            setDept(name);
          }}
        />
      )}
    </div>
  );
}

/** DSI team: add a department of the School; its degrees are then created with "New degree". */
function DepartmentDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (name: string) => void }) {
  const { act } = useStore();
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <form
        className="card w-full max-w-md p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (act((d) => createDepartment(d, name, short))) onCreated(name.trim());
        }}
      >
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <Building2 className="size-5 text-brand" /> New department
        </h2>
        <p className="mt-1 text-sm text-ink/60">
          A department of the School, e.g. <i>Department of Production and Systems</i>. Degrees (Master&apos;s, Bachelor&apos;s) are not departments: add those with “New degree”.
        </p>
        <label className="mt-5 block">
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Department of Production and Systems" required autoFocus />
        </label>
        <label className="mt-4 block">
          <span className="label">Short name <span className="normal-case text-ink/40">(optional)</span></span>
          <input className="input" value={short} onChange={(e) => setShort(e.target.value.toUpperCase())} placeholder="DPS" maxLength={12} />
        </label>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-brand"><Plus className="size-4" /> Add department</button>
        </div>
      </form>
    </div>
  );
}

// ───────────── Programmes ─────────────
function Programmes({
  dept, onDeptRemoved, creating, onCreating, onInvite, onCourses,
}: { dept: string; onDeptRemoved: () => void; creating: boolean; onCreating: (v: boolean) => void; onInvite: (i: { role: StaffRole; programmeId?: string }) => void; onCourses: () => void }) {
  const { school, act, setViewProgramme } = useStore();
  const [edit, setEdit] = useState<Programme | null>(null);
  const editing: Programme | "new" | null = creating ? "new" : edit;
  const setEditing = (v: Programme | "new" | null) => {
    onCreating(v === "new");
    setEdit(v === "new" ? null : v);
  };
  const [info, setInfo] = useState<Programme | null>(null);
  const [q, setQ] = useState("");
  const [regime, setRegime] = useState<"all" | "day" | "evening">("all");
  const evening = (p: Programme) => /even|noct|pós-laboral|pos-laboral/i.test(p.regime ?? "");
  const list = school.programmes
    .filter((p) => !dept || p.department === dept)
    .filter((p) => regime === "all" || (regime === "evening" ? evening(p) : !evening(p)))
    .filter((p) => {
      const director = directorOf(school, p.id)?.name ?? p.contacts?.find((c) => c.role === "Course Director")?.name ?? "";
      return (p.short + " " + p.name + " " + director).toLowerCase().includes(q.toLowerCase());
    });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-lg font-bold">
          <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand">
            <GraduationCap className="size-4" />
          </span>
          Degrees ({list.length})
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
            <input className="input w-64 py-1.5 pl-9 text-sm" placeholder="Search acronym, title or director…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex rounded-lg border border-line bg-white p-0.5 text-xs">
            {(["all", "day", "evening"] as const).map((r) => (
              <button key={r} onClick={() => setRegime(r)} className={`rounded-md px-2.5 py-1 font-semibold ${regime === r ? "bg-paper text-ink shadow-sm" : "text-ink/50"}`}>
                {r === "all" ? "All" : r === "day" ? "Daytime" : "Evening"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {list.length === 0 &&
        (dept && !school.programmes.some((p) => p.department === dept) ? (
          <div className="card flex flex-wrap items-center gap-3 p-6 text-sm text-ink/55">
            <span className="flex-1">{dept} has no degrees yet — add one with “New degree”.</span>
            <button
              className="btn-ghost py-1.5 text-xs text-brand"
              onClick={() => confirm(`Remove the department “${dept}”? It has no degrees.`) && act((d) => deleteDepartment(d, dept)) && onDeptRemoved()}
            >
              <Trash2 className="size-3.5" /> Remove this department
            </button>
          </div>
        ) : (
          <p className="card p-6 text-sm text-ink/50">No degree matches.</p>
        ))}
      <div className="grid gap-4 lg:grid-cols-2">
        {list.map((p) => {
          const staff = school.users.filter((u) => STAFF_ROLES.includes(u.role) && u.programmeId === p.id);
          const nStudents = school.users.filter((u) => u.role === "student" && u.programmeId === p.id).length;
          const courses = school.courses.filter((c) => c.programmeId === p.id);
          const hasDirector = !!directorOf(school, p.id);
          const official = p.contacts?.find((c) => c.role === "Course Director");
          return (
            <div key={p.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand">{p.short}</p>
                  <h3 className="mt-1.5 font-display text-[17px] font-bold leading-snug">{p.name}</h3>
                  <p className="mt-0.5 text-xs text-ink/55">
                    {p.degree} · {p.ects} ECTS · {p.regime}
                    {p.academicYear && ` · ${p.academicYear}`}
                  </p>
                  {official && (
                    <p className="text-xs text-ink/40">
                      Official course director: <span className="text-ink/75">{official.name}</span>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0">
                  <button className="rounded-lg p-2 text-ink/50 hover:bg-paper hover:text-ink" onClick={() => setInfo(p)} aria-label={`Official information for ${p.short}`} title="Official information">
                    <Info className="size-4" />
                  </button>
                  <button className="rounded-lg p-2 text-ink/50 hover:bg-paper hover:text-ink" onClick={() => setEditing(p)} aria-label={`Edit ${p.short}`} title="Edit">
                    <Pencil className="size-4" />
                  </button>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  [nStudents, "students"],
                  [courses.filter((c) => c.groupId).length, "optional"],
                  [courses.filter((c) => !c.groupId).length, "mandatory"],
                ].map(([v, k]) => (
                  <div key={k} className="rounded-xl border border-line bg-paper/50 py-2.5">
                    <p className="font-display text-xl font-bold">{v}</p>
                    <p className="text-[11px] text-ink/45">{k}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/45">Programme team</p>
                <div className="mt-2 space-y-1.5">
                  {!hasDirector && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span className="flex-1">No course director account yet.</span>
                      <button className="font-semibold underline" onClick={() => onInvite({ role: "director", programmeId: p.id })}>Invite</button>
                    </div>
                  )}
                  {staff.map((s) => (
                    <div key={s.id} className={`flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm ${s.active === false ? "opacity-50" : ""}`}>
                      <Avatar user={s} size={24} />
                      <span className="flex-1 truncate">{s.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ROLE[s.role].cls}`}>{ROLE[s.role].label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button className="btn-ghost py-1 text-xs" onClick={() => onInvite({ role: "assistant", programmeId: p.id })}>
                  <UserPlus className="size-3.5" /> Assistant
                </button>
                <button
                  className="btn-ghost ml-auto py-1 text-xs"
                  onClick={() => {
                    setViewProgramme(p.id);
                    onCourses();
                  }}
                >
                  <BookOpen className="size-3.5" /> Courses
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {info && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/45 p-4 sm:p-10" onClick={() => setInfo(null)}>
          <div className="relative w-full max-w-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
            <button onClick={() => setInfo(null)} className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-1.5 hover:bg-white" aria-label="Close">
              <X className="size-5" />
            </button>
            <ProgrammeInfo p={info} schoolContact={school.schoolContact} director={directorOf(school, info.id)} />
          </div>
        </div>
      )}
      {editing && (
        <ProgrammeEditor
          p={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={(input, existing) => {
            if (existing) return act((d) => updateProgramme(d, { ...existing, ...input }));
            let id: string | undefined;
            const ok = act((d, n) => {
              const r = createProgramme(d, input, n);
              if (r.ok) id = r.programmeId;
              return r;
            });
            if (ok && id) setViewProgramme(id);
            return ok;
          }}
        />
      )}
    </div>
  );
}

const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
const contactsToText = (cs?: ProgrammeContact[]) => (cs ?? []).map((c) => [c.role, c.name, c.email ?? "", c.phone ?? ""].join(" | ")).join("\n");
const textToContacts = (t: string): ProgrammeContact[] =>
  lines(t).map((l) => {
    const [role, name, email, phone] = l.split("|").map((x) => x.trim());
    return { role: role || "Contact", name: name || role, email: email || undefined, phone: phone || undefined };
  });

function ProgrammeEditor({ p, onClose, onSave }: { p?: Programme; onClose: () => void; onSave: (input: NewProgramme, existing?: Programme) => boolean }) {
  const { school } = useStore();
  const [f, setF] = useState<NewProgramme>(
    p ?? { name: "", short: "", department: school.departments.length === 1 ? school.departments[0].name : "", degree: "Master's degree", years: 2, ects: 120, duration: "4 academic semesters", regime: "Daytime", location: "Azurém Campus, Guimarães" },
  );
  const [contacts, setContacts] = useState(contactsToText(p?.contacts) || "Course Director | ");
  const [outcomes, setOutcomes] = useState((p?.learningOutcomes ?? []).join("\n"));
  const [careers, setCareers] = useState((p?.careers ?? []).join("\n"));
  const departments = school.departments.length ? school.departments.map((d) => d.name) : [...new Set(school.programmes.map((x) => x.department))];
  const set = (patch: Partial<NewProgramme>) => setF({ ...f, ...patch });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" onClick={onClose}>
      <form
        className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (onSave({ ...f, contacts: textToContacts(contacts), learningOutcomes: lines(outcomes), careers: lines(careers) }, p)) onClose();
        }}
      >
        <h2 className="font-display text-xl font-bold">{p ? `Edit ${p.short}` : "New degree"}</h2>
        {!p && <p className="mt-1 text-sm text-ink/60">A selection round is created for each year; adjust their dates later.</p>}

        <p className="mt-6 text-xs font-bold uppercase tracking-wider text-brand">General</p>
        <div className="mt-2 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className="label">Department</label>
            <select className="input" value={f.department} onChange={(e) => set({ department: e.target.value })} required>
              <option value="" disabled>Choose a department…</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-ink/45">Not listed? Add it from the Department menu in the sidebar.</p>
          </div>
          <div>
            <label className="label">Short name</label>
            <input className="input" value={f.short} onChange={(e) => set({ short: e.target.value.toUpperCase() })} placeholder="MEGSI" required />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Full name</label>
            <input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Academic year</label>
            <input className="input" value={f.academicYear ?? ""} onChange={(e) => set({ academicYear: e.target.value || undefined })} placeholder="2026/2027" />
          </div>
          <div>
            <label className="label">Degree</label>
            <select
              className="input"
              value={["Master's degree", "Bachelor's degree"].includes(f.degree) ? f.degree : "other"}
              onChange={(e) =>
                e.target.value === "Bachelor's degree"
                  ? set({ degree: e.target.value, years: 3, ects: 180, duration: "6 academic semesters" })
                  : e.target.value === "Master's degree"
                    ? set({ degree: e.target.value, years: 2, ects: 120, duration: "4 academic semesters" })
                    : set({ degree: "" })
              }
            >
              <option value="Master's degree">Master&apos;s degree</option>
              <option value="Bachelor's degree">Bachelor&apos;s degree</option>
              <option value="other">Other…</option>
            </select>
            {!["Master's degree", "Bachelor's degree"].includes(f.degree) && (
              <input className="input mt-2" value={f.degree} onChange={(e) => set({ degree: e.target.value })} placeholder="e.g. Integrated Master's" required />
            )}
          </div>
          <div>
            <label className="label">Years of study</label>
            <select className="input" value={f.years ?? 2} onChange={(e) => set({ years: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n} year{n === 1 ? "" : "s"}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">ECTS</label>
            <input type="number" className="input" value={f.ects} onChange={(e) => set({ ects: Number(e.target.value) })} />
          </div>
          <div>
            <label className="label">Duration</label>
            <input className="input" value={f.duration} onChange={(e) => set({ duration: e.target.value })} />
          </div>
          <div>
            <label className="label">Regime</label>
            <input className="input" value={f.regime} onChange={(e) => set({ regime: e.target.value })} placeholder="Daytime / Mixed" />
          </div>
          <div>
            <label className="label">Location</label>
            <input className="input" value={f.location ?? ""} onChange={(e) => set({ location: e.target.value || undefined })} />
          </div>
          <div className="sm:col-span-3">
            <label className="label">Predominant scientific area</label>
            <input className="input" value={f.scientificArea ?? ""} onChange={(e) => set({ scientificArea: e.target.value || undefined })} />
          </div>
        </div>

        <p className="mt-8 text-xs font-bold uppercase tracking-wider text-brand">Shown to students on their profile</p>
        <div className="mt-2 space-y-4">
          <div>
            <label className="label">Contacts — one per line: Role | Name | email | phone</label>
            <textarea className="input min-h-20 font-mono text-xs" value={contacts} onChange={(e) => setContacts(e.target.value)} />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input min-h-28" value={f.description ?? ""} onChange={(e) => set({ description: e.target.value || undefined })} />
          </div>
          <div>
            <label className="label">Learning outcomes — one per line</label>
            <textarea className="input min-h-28" value={outcomes} onChange={(e) => setOutcomes(e.target.value)} />
          </div>
          <div>
            <label className="label">Access to higher education</label>
            <textarea className="input min-h-16" value={f.higherEducation ?? ""} onChange={(e) => set({ higherEducation: e.target.value || undefined })} />
          </div>
          <div>
            <label className="label">Career opportunities — one per line</label>
            <textarea className="input min-h-24" value={careers} onChange={(e) => setCareers(e.target.value)} />
          </div>
        </div>

        <div className="sticky bottom-0 -mx-6 -mb-6 mt-6 flex justify-end gap-2 border-t border-line bg-white px-6 py-4">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary">{p ? "Save" : "Create Master's degree"}</button>
        </div>
      </form>
    </div>
  );
}

// ───────────── Staff access ─────────────
function StaffAccess({ onInvite, onCreds }: { onInvite: (i: { role: StaffRole }) => void; onCreds: (c: Creds) => void }) {
  const { school, user: me, act } = useStore();
  const staff = school.users.filter((u) => STAFF_ROLES.includes(u.role) || u.role === "admin");
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // Per Master's: course director, then assistants, then professors A→Z. Unassigned staff and the DSI team last.
  const RANK: Record<string, number> = { director: 0, assistant: 1, professor: 2 };
  const ordered = (list: User[]) => list.slice().sort((x, y) => (RANK[x.role] ?? 9) - (RANK[y.role] ?? 9) || x.name.localeCompare(y.name));
  const sections: { key: string; title: string; people: User[] }[] = [
    ...school.programmes.map((p) => ({ key: p.id, title: `${p.short} — ${p.name}`, people: ordered(staff.filter((u) => u.role !== "admin" && u.programmeId === p.id)) })),
    { key: "none", title: "No Master's yet", people: ordered(staff.filter((u) => u.role !== "admin" && !school.programmes.some((p) => p.id === u.programmeId))) },
    { key: "dsi", title: "DSI team", people: ordered(staff.filter((u) => u.role === "admin")) },
  ].filter((g) => g.people.length);

  const row = (u: User) => (
          <div key={u.id} className={`flex flex-wrap items-center gap-4 p-4 ${u.active === false ? "opacity-55" : ""}`}>
            <Avatar user={u} size={44} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {u.name} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${ROLE[u.role].cls}`}>{ROLE[u.role].label}</span>
                {u.active === false && <span className="ml-1 rounded-full bg-ink/10 px-2 py-0.5 text-xs font-semibold text-ink/60">Disabled</span>}
              </p>
              <p className="text-sm text-ink/55">
                {u.username} · {u.email}
                {u.invitedAt && ` · credentials sent ${fmtDate(u.invitedAt)}`}
              </p>
              <input
                key={u.title ?? ""}
                className="input mt-2 max-w-xs py-1 text-sm"
                defaultValue={u.title ?? ""}
                placeholder="Title, e.g. Programme Director, MEGSI"
                aria-label={`Title shown for ${u.name}`}
                onBlur={(e) => e.target.value.trim() !== (u.title ?? "") && act((d) => setStaffTitle(d, u.id, e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            </div>
            {u.role !== "admin" && (
              <select
                className="input w-auto py-1.5 text-sm"
                value={u.programmeId ?? ""}
                onChange={(e) => e.target.value && act((d) => assignStaff(d, u.id, e.target.value))}
                aria-label={`Programme managed by ${u.name}`}
              >
                <option value="" disabled>No programme</option>
                {school.programmes.map((p) => (
                  <option key={p.id} value={p.id}>{p.short}</option>
                ))}
              </select>
            )}
            {u.role !== "admin" && (
              <select
                className="input w-auto max-w-[11rem] py-1.5 text-sm"
                value={u.professorId ?? ""}
                onChange={(e) => act((d) => linkStaffProfessor(d, u.id, (e.target.value || undefined) as string | undefined))}
                aria-label={`Professor record for ${u.name}`}
                title="Also teaches courses as…"
              >
                <option value="">Doesn&apos;t teach</option>
                <option value="new">Teaches — create professor</option>
                {school.professors
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((p) => (
                    <option key={p.id} value={p.id}>Teaches as {p.name}</option>
                  ))}
              </select>
            )}
            {u.id !== me?.id && u.role !== "admin" && (
              <>
                <button
                  className="btn-ghost py-1.5 text-xs"
                  onClick={() => {
                    if (!confirm(`Create a new password for ${u.name} and email it to ${u.email}? The old one stops working.`)) return;
                    let c: { username: string; password: string } | undefined;
                    act((d, n) => {
                      const r = resetPassword(d, u.id, n, origin);
                      if (r.ok) c = r.credentials;
                      return r;
                    });
                    if (c) onCreds({ name: u.name, email: u.email, link: `${origin}/staff`, ...c });
                  }}
                >
                  <KeyRound className="size-3.5" /> Reset & resend
                </button>
                {u.role === "professor" && (
                  <button
                    className="btn-ghost py-1.5 text-xs text-brand"
                    onClick={() => confirm(`Make ${u.name} course director of ${school.programmes.find((p) => p.id === u.programmeId)?.short ?? "their Master's"}?`) && act((d, n) => setStaffRole(d, u.id, "director", n))}
                  >
                    <ArrowUpCircle className="size-3.5" /> Promote to director
                  </button>
                )}
                {u.role === "director" && (
                  <button className="btn-ghost py-1.5 text-xs" onClick={() => confirm(`Move ${u.name} back to professor?`) && act((d, n) => setStaffRole(d, u.id, "professor", n))}>
                    <ArrowDownCircle className="size-3.5" /> Back to professor
                  </button>
                )}
                <button className="btn-ghost py-1.5 text-xs" onClick={() => act((d) => setUserActive(d, u.id, u.active === false))}>
                  {u.active === false ? (
                    <>
                      <UserCheck className="size-3.5" /> Enable
                    </>
                  ) : (
                    <>
                      <UserX className="size-3.5" /> Disable
                    </>
                  )}
                </button>
              </>
            )}
          </div>
  );

  return (
    <div>
      <AccessRequests onCreds={onCreds} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span />
        <button className="btn-primary" onClick={() => onInvite({ role: "professor" })}>
          <Plus className="size-4" /> Give access
        </button>
      </div>
      <div className="space-y-8">
        {sections.map((g) => (
          <section key={g.key}>
            <h3 className="mb-2 font-display text-lg font-bold">
              {g.title} <span className="text-sm font-normal text-ink/50">· {g.people.length}</span>
            </h3>
            <div className="card divide-y divide-line">{g.people.map(row)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

function AccessRequests({ onCreds }: { onCreds: (c: Creds) => void }) {
  const { school, act } = useStore();
  const [fixing, setFixing] = useState<{ id: string; ids: string[] } | null>(null);
  const all = school.accessRequests ?? [];
  const pending = all.filter((r) => r.status === "pending");
  const handled = all.filter((r) => r.status !== "pending").slice(0, 5);
  if (!all.length) return null;
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <section className="mb-8">
      <h2 className="font-display text-lg font-bold">
        Access requests {pending.length > 0 && <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs text-ink">{pending.length} waiting</span>}
      </h2>
      <div className="mb-3" />
      {pending.length === 0 && <p className="card p-4 text-sm text-ink/55">No requests waiting.</p>}
      <div className="space-y-3">
        {pending.map((r) => {
          const p = school.programmes.find((x) => x.id === r.programmeId);
          const units = [...new Set(r.courseIds.map((id) => school.courses.find((c) => c.id === id)?.name).filter(Boolean))];
          return (
            <div key={r.id} className="card flex flex-wrap items-start gap-4 border-amber-300 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {r.name} <span className="ml-1 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-ink/70">{p?.short ?? "?"}</span> <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Professor</span>
                </p>
                <p className="text-sm text-ink/55">
                  {r.email} · asked {fmtDate(r.createdAt)}
                </p>
                <p className="mt-1 text-sm text-ink/70">
                  Teaches: {units.length ? units.join(", ") : <span className="text-ink/45">no course picked</span>}
                  {fixing?.id !== r.id && (
                    <button className="ml-2 text-xs font-semibold text-brand hover:underline" onClick={() => setFixing({ id: r.id, ids: r.courseIds })}>
                      Change courses
                    </button>
                  )}
                </p>
                {fixing?.id === r.id && (
                  <div className="mt-3 space-y-2">
                    <CoursePicker value={fixing.ids} onChange={(ids) => setFixing({ id: r.id, ids })} />
                    <div className="flex justify-end gap-2">
                      <button className="btn-ghost py-1.5 text-sm" onClick={() => setFixing(null)}>Cancel</button>
                      <button className="btn-primary py-1.5 text-sm" onClick={() => act((d) => setRequestCourses(d, r.id, fixing.ids)) && setFixing(null)}>
                        Save courses
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <button
                className="btn-brand py-1.5 text-sm"
                onClick={() => {
                  let c: { username: string; password: string } | undefined;
                  act((d, n) => {
                    const res = approveAccess(d, r.id, n, origin);
                    if (res.ok) c = res.credentials;
                    return res;
                  });
                  if (c) onCreds({ name: r.name, email: r.email, link: `${origin}/staff`, ...c });
                }}
              >
                <UserCheck className="size-4" /> Approve & send login
              </button>
              <button className="btn-ghost py-1.5 text-sm" onClick={() => confirm(`Decline the request from ${r.name}?`) && act((d, n) => declineAccess(d, r.id, n))}>
                <UserX className="size-4" /> Decline
              </button>
            </div>
          );
        })}
      </div>
      {handled.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-ink/50">
          {handled.map((r) => (
            <li key={r.id}>
              {r.name} ({r.email}) — {r.status === "approved" ? "approved" : "declined"} {r.decidedAt && fmtDate(r.decidedAt)}
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 font-display text-lg font-bold">Staff accounts</h2>
    </section>
  );
}

function AddStaff({ initial, onClose, onCreated }: { initial: { role: StaffRole; programmeId?: string }; onClose: () => void; onCreated: (c: Creds) => void }) {
  const { school, act } = useStore();
  const [f, setF] = useState({ name: "", email: "", title: "", role: initial.role, programmeId: initial.programmeId ?? school.programmes[0]?.id ?? "" });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" onClick={onClose}>
      <form
        className="card w-full max-w-lg p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          let c: { username: string; password: string } | undefined;
          act((d, n) => {
            const r = createStaff(d, { ...f, programmeId: f.role === "admin" ? undefined : f.programmeId }, n, window.location.origin);
            if (r.ok) c = r.credentials;
            return r;
          });
          if (c) onCreated({ name: f.name, email: f.email, link: `${window.location.origin}${f.role === "admin" ? "/portal" : "/staff"}`, ...c });
        }}
      >
        <h2 className="font-display text-xl font-bold">Give access</h2>
        <p className="mt-1 text-sm text-ink/60">We create their login with a temporary password. Give it to them: they can change it under My profile → Edit profile.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Access</label>
            <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as StaffRole })}>
              <option value="director">Course director</option>
              <option value="assistant">Assistant</option>
              <option value="professor">Professor</option>
              <option value="admin">DSI team (portal)</option>
            </select>
          </div>
          {f.role !== "admin" ? (
            <div>
              <label className="label">Programme</label>
              <select className="input" value={f.programmeId} onChange={(e) => setF({ ...f, programmeId: e.target.value })} required>
                {school.programmes.map((p) => (
                  <option key={p.id} value={p.id}>{p.short} — {p.department.replace(/^Department of /, "")}</option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}
          <div className="sm:col-span-2">
            <label className="label">Full name</label>
            <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          </div>
          <div>
            <label className="label">Title (optional)</label>
            <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={f.role === "admin" ? "Technical support" : "Associate Professor"} />
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-brand">
            <Mail className="size-4" /> Create & send
          </button>
        </div>
      </form>
    </div>
  );
}

function CredentialsDialog({ creds, onClose }: { creds: Creds; onClose: () => void }) {
  const text = `Sign in: ${creds.link}\nUsername: ${creds.username}\nPassword: ${creds.password}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" onClick={onClose}>
      <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <div className="flex items-start justify-between">
          <h2 className="font-display text-xl font-bold">Access sent to {creds.name.split(" ")[0]}</h2>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-paper" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-1 text-sm text-ink/60">
          Give these to {creds.name.split(" ")[0]} ({creds.email}). They can sign in with the username or the email, and change the password under My profile. Copy it now: it isn&apos;t shown again.
        </p>
        <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-paper p-4 font-mono text-sm">{text}</pre>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            className="btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {}
            }}
          >
            <Copy className="size-4" /> {copied ? "Copied" : "Copy"}
          </button>
          <a
            className="btn-brand"
            href={`mailto:${creds.email}?subject=${encodeURIComponent("Your OPtioN! access")}&body=${encodeURIComponent(`Hi ${creds.name.split(" ")[0]},\n\nYou now have access to OPtioN!.\n\n${text}\n\nPlease change your password after signing in.`)}`}
          >
            <Mail className="size-4" /> Open in email app
          </a>
        </div>
      </div>
    </div>
  );
}

// ───────────── Courses (per programme) ─────────────
function CoursesTab() {
  const { school, viewProgramme, setViewProgramme } = useStore();
  const [year, setYear] = useState<Year>(1);
  const p = school.programmes.find((x) => x.id === viewProgramme);
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <select className="input w-auto font-semibold" value={viewProgramme} onChange={(e) => setViewProgramme(e.target.value)} aria-label="Programme">
          {school.programmes.map((x) => (
            <option key={x.id} value={x.id}>{x.short} — {x.name}</option>
          ))}
        </select>
        <div className="flex w-fit gap-1 rounded-xl border border-line bg-white p-1 text-sm">
          {yearsOf(p).map((y) => (
            <button key={y} onClick={() => setYear(y)} className={`rounded-lg px-3 py-1.5 font-semibold ${year === y ? "bg-brand text-white" : "text-ink/60"}`}>
              Year {y}
            </button>
          ))}
        </div>
      </div>
      {p ? (
        <Courses year={year} />
      ) : (
        <Empty title="No programme yet" text="Create one under Programmes." />
      )}
    </div>
  );
}

// ───────────── All students (every Master's) ─────────────
function AllStudents() {
  const { school, setViewProgramme } = useStore();
  const [q, setQ] = useState("");
  const [prog, setProg] = useState("");
  const [year, setYear] = useState<0 | Year>(0);
  const [profile, setProfile] = useState<User | null>(null);
  const rows = school.users
    .filter((u) => u.role === "student")
    .filter((u) => (!prog || u.programmeId === prog) && (!year || u.year === year))
    .filter((u) => (u.name + u.username + u.email).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.programmeId ?? "").localeCompare(b.programmeId ?? "") || a.name.localeCompare(b.name));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={prog} onChange={(e) => setProg(e.target.value)} aria-label="Master's">
          <option value="">All Master&apos;s</option>
          {school.programmes.map((p) => (
            <option key={p.id} value={p.id}>{p.short}</option>
          ))}
        </select>
        <div className="flex gap-1 rounded-xl border border-line bg-white p-1 text-sm">
          {([0, 1, 2] as const).map((y) => (
            <button key={y} onClick={() => setYear(y)} className={`rounded-lg px-3 py-1 font-semibold ${year === y ? "bg-brand text-white" : "text-ink/60"}`}>
              {y === 0 ? "All" : `Year ${y}`}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
          <input className="input w-60 pl-9" placeholder="Name, number or email" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="text-sm text-ink/50">{rows.length} students</span>
        {prog && (
          <button
            className="btn-ghost ml-auto"
            onClick={() => download(`option-${prog.toLowerCase()}-students.csv`, generalListCsv(scope(school, prog), year || undefined))}
          >
            <FileSpreadsheet className="size-4" /> Download list
          </button>
        )}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line bg-band/60 text-xs uppercase tracking-wide text-ink/55">
            <tr>
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Student</th>
              <th className="px-4 py-3 font-semibold">Master&apos;s</th>
              <th className="px-4 py-3 font-semibold">Year</th>
              <th className="px-4 py-3 font-semibold">Options</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-ink/50">No students match.</td>
              </tr>
            )}
            {rows.map((u) => {
              const sels = activeSelections(school, u.id);
              const pending = sels.filter((x) => x.status === "pending").length;
              return (
                <tr key={u.id} className="cursor-pointer hover:bg-paper/60" onClick={() => {
                    if (u.programmeId) setViewProgramme(u.programmeId);
                    setProfile(u);
                  }}>
                  <td className="px-4 py-3 font-mono text-xs">{u.username}</td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2.5">
                      <Avatar user={u} size={30} />
                      <span>
                        <span className="block font-medium">{u.name}</span>
                        <span className="block text-xs text-ink/50">{u.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3">{school.programmes.find((p) => p.id === u.programmeId)?.short ?? "—"}</td>
                  <td className="px-4 py-3 text-ink/60">{u.year ?? "—"}</td>
                  <td className="px-4 py-3">
                    {sels.length - pending} enrolled
                    {pending > 0 && <span className="ml-1 text-xs font-semibold text-amber-700">· {pending} pending</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {profile && <ProfileModal user={profile} onClose={() => setProfile(null)} />}
    </div>
  );
}

// ───────────── Rounds & requests (override for any Master's) ─────────────
function RoundsAndRequests() {
  const { school, viewProgramme, setViewProgramme } = useStore();
  return (
    <div>
      <select className="input mb-5 w-auto font-semibold" value={viewProgramme} onChange={(e) => setViewProgramme(e.target.value)} aria-label="Master's">
        {school.programmes.map((x) => (
          <option key={x.id} value={x.id}>{x.short} — {x.name}</option>
        ))}
      </select>
      <h3 className="mb-3 font-display text-lg font-bold">Selection rounds</h3>
      <Rounds />
      <h3 className="mb-3 mt-8 font-display text-lg font-bold">Seat requests</h3>
      <Requests />
    </div>
  );
}

// ───────────── Support ─────────────
function Support() {
  const { school, act } = useStore();
  const [filter, setFilter] = useState<TicketStatus | "all">("all");
  const [openId, setOpenId] = useState<string | null>(school.tickets.find((t) => t.status !== "resolved")?.id ?? null);
  const [reply, setReply] = useState("");
  const list = school.tickets
    .filter((t) => filter === "all" || t.status === filter)
    .sort((a, b) => Number(a.status === "resolved") - Number(b.status === "resolved") || b.updatedAt.localeCompare(a.updatedAt));
  const t = school.tickets.find((x) => x.id === openId);
  const programme = (id?: string) => school.programmes.find((p) => p.id === id)?.short;

  if (school.tickets.length === 0) return <Empty icon={LifeBuoy} title="No support requests" text="Messages sent with the help button on any page arrive here." />;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <div>
        <div className="mb-3 flex gap-1 rounded-xl border border-line bg-white p-1 text-sm">
          {(["all", "open", "in_progress", "resolved"] as const).map((s) => (
            <button key={s} onClick={() => setFilter(s)} className={`flex-1 rounded-lg px-2 py-1 font-semibold ${filter === s ? "bg-ink text-white" : "text-ink/60"}`}>
              {s === "all" ? "All" : STATUS[s].label}
            </button>
          ))}
        </div>
        <div className="card divide-y divide-line">
          {list.length === 0 && <p className="p-6 text-center text-sm text-ink/50">Nothing here.</p>}
          {list.map((x) => (
            <button key={x.id} onClick={() => setOpenId(x.id)} className={`block w-full p-4 text-left ${openId === x.id ? "bg-brand/5" : "hover:bg-paper/60"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{x.subject}</span>
                <StatusChip status={x.status} />
              </div>
              <p className="mt-1 truncate text-xs text-ink/50">
                {x.name}
                {x.role && ` · ${x.role}`}
                {programme(x.programmeId) && ` · ${programme(x.programmeId)}`} · {TOPICS[x.topic]} · {fmtDate(x.updatedAt)}
              </p>
            </button>
          ))}
        </div>
      </div>

      {t ? (
        <div className="card flex flex-col p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">{t.subject}</h2>
              <p className="text-sm text-ink/55">
                {t.name} · <a className="text-brand hover:underline" href={`mailto:${t.email}`}>{t.email}</a>
                {t.role && ` · ${t.role}`}
                {programme(t.programmeId) && ` · ${programme(t.programmeId)}`}
              </p>
              <p className="mt-1 text-xs text-ink/45">
                {TOPICS[t.topic]}
                {t.page && ` · sent from ${t.page}`} · opened {fmtDate(t.createdAt)}
              </p>
            </div>
            <select
              className="input w-auto py-1.5 text-sm"
              value={t.status}
              onChange={(e) => act((d, n) => setTicketStatus(d, t.id, e.target.value as TicketStatus, n))}
              aria-label="Status"
            >
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          <div className="mt-5 flex-1">
            <Thread t={t} />
          </div>
          <form
            className="mt-5 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (act((d, n, me) => replyTicket(d, t.id, reply, me, n))) setReply("");
            }}
          >
            <textarea className="input min-h-24" placeholder={`Reply to ${t.name.split(" ")[0]}… (also emailed)`} value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="flex justify-end gap-2">
              {t.status !== "resolved" && (
                <button type="button" className="btn-ghost" onClick={() => act((d, n) => setTicketStatus(d, t.id, "resolved", n))}>
                  Mark resolved
                </button>
              )}
              <button className="btn-brand">
                <Send className="size-4" /> Send reply
              </button>
            </div>
          </form>
        </div>
      ) : (
        <Empty icon={LifeBuoy} title="Pick a request" />
      )}
    </div>
  );
}

// ───────────── Sent mail ─────────────
function SentMail() {
  const { school } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const mails = school.emails.filter((e) => e.kind && e.kind !== "system");
  const KIND = { invite: "Access", list: "Student list", announcement: "Announcement", support: "Support reply", system: "System" } as const;
  return (
    <div className="card divide-y divide-line">
      {mails.length === 0 && <p className="p-8 text-center text-sm text-ink/50">Nothing sent yet.</p>}
      {mails.map((m) => (
        <button key={m.id} onClick={() => setOpen(open === m.id ? null : m.id)} className="block w-full p-4 text-left hover:bg-paper/60">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold">{KIND[m.kind ?? "system"]}</span>
            <span className="flex-1 font-semibold">{m.subject}</span>
            <span className="text-xs text-ink/45">{fmtDate(m.sentAt)}</span>
          </div>
          <p className="mt-1 text-sm text-ink/55">
            To: {m.toAddresses?.length ? m.toAddresses.join(", ") : `${m.to.length} student${m.to.length === 1 ? "" : "s"}`}
          </p>
          {open === m.id && <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-paper p-3 font-sans text-sm text-ink/80">{m.body}</pre>}
        </button>
      ))}
    </div>
  );
}

