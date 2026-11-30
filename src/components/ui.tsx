"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BookOpen, CalendarDays, CheckCircle2, ChevronRight, ClipboardCheck, Clock3, GraduationCap, LayoutDashboard, LogOut, Megaphone, Menu, Moon, PanelLeft, Sun, UserRound, X, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { LangSwitch, PrefsToggle, ThemeSwitch, usePrefs, useT } from "@/lib/prefs";
import { Avatar } from "@/components/profile";
import { LiveClassAlert } from "@/components/attendance";
import { currentRound, currentSemester, groupEcts, groupsForYear, pendingCount, professorView, roundState, studentTerm } from "@/lib/logic";
import { NotifyDialog } from "@/components/notify";
import type { Role, Round, SelectionStatus, User } from "@/lib/types";

/** The department line shown on the home page and the professor access page. */
export const DEPARTMENT_LINE = "Department of Information Systems | University of Minho";

export function Logo({ className = "", inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={`whitespace-nowrap font-display text-2xl font-bold tracking-tight ${className}`}>
      OPtioN
      <span className={`ml-0.5 inline-block -rotate-6 rounded-md px-1.5 ${inverted ? "bg-white text-brand" : "bg-brand text-white"}`}>!</span>
    </span>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-24 right-5 z-50 flex w-[min(380px,calc(100vw-2.5rem))] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${
            t.kind === "ok" ? "bg-ink text-white" : "bg-rose-600 text-white"
          }`}
        >
          {t.kind === "ok" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismissToast(t.id)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

const STATUS: Record<SelectionStatus, { label: string; cls: string }> = {
  enrolled: { label: "Enrolled", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  pending: { label: "Awaiting director", cls: "bg-amber-100 text-amber-800 ring-amber-200" },
  rejected: { label: "Not accepted", cls: "bg-rose-100 text-rose-800 ring-rose-200" },
};

export function StatusBadge({ status }: { status: SelectionStatus }) {
  const s = STATUS[status];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${s.cls}`}>{s.label}</span>;
}

export function SeatMeter({ taken, capacity, pending = 0 }: { taken: number; capacity: number; pending?: number }) {
  const left = Math.max(0, capacity - taken);
  const pct = Math.min(100, (taken / capacity) * 100);
  const tone = left === 0 ? "bg-rose-500" : left / capacity <= 0.2 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className={`font-semibold ${left === 0 ? "text-rose-600" : "text-ink"}`}>
          {left === 0 ? "Full" : `${left} seat${left === 1 ? "" : "s"} left`}
        </span>
        <span className="text-ink/50">
          {taken}/{capacity} admitted{pending > 0 && ` · ${pending} pending`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60) };
}

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const { d, h, m } = parts(new Date(to).getTime() - now);
  return (
    <span className="font-display tabular-nums">
      {d}d {h}h {m}m
    </span>
  );
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function RoundPill({ round }: { round: Round }) {
  const { now } = useStore();
  const t = useT();
  const st = roundState(round, now);
  const cls =
    st === "open" ? "bg-emerald-100 text-emerald-800" : st === "upcoming" ? "bg-sky-100 text-sky-800" : "bg-ink/10 text-ink/60";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {st === "open" && <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />}
      {t(st === "open" ? "Open" : st === "upcoming" ? "Opens soon" : "Closed")}
    </span>
  );
}

export function Inbox({ user, plain = false }: { user: User; plain?: boolean }) {
  const { db } = useStore();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const mails = db.emails.filter((e) => e.to.includes(user.id));
  useEffect(() => {
    try {
      setSeen(Number(localStorage.getItem(`option-seen-${user.id}`) ?? 0));
    } catch {}
  }, [user.id]);
  const unread = Math.max(0, mails.length - seen);
  const toggle = () => {
    setOpen((o) => !o);
    setSeen(mails.length);
    try {
      localStorage.setItem(`option-seen-${user.id}`, String(mails.length));
    } catch {}
  };
  return (
    <div className="relative">
      <button
        onClick={toggle}
        className={`relative rounded-xl p-2 ${plain ? "border border-line text-ink/70 hover:bg-paper hover:text-ink" : "hover:bg-white/10"}`}
        aria-label="Notifications"
      >
        <Bell className={plain ? "size-4" : "size-5"} />
        {unread > 0 && (
          <span className={`absolute -right-1 -top-1 grid size-4 place-items-center rounded-full text-[10px] font-bold ${plain ? "bg-brand text-white" : "bg-white text-brand"}`}>
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="font-semibold">Email notifications</span>
            <span className="text-xs text-ink/50">sent to {user.email}</span>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {mails.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink/50">No emails yet.</p>}
            {mails.map((m) => (
              <div key={m.id} className="border-b border-line px-4 py-3 last:border-0">
                <div className="flex justify-between gap-3">
                  <p className="text-sm font-semibold">{m.subject}</p>
                  <span className="shrink-0 text-xs text-ink/40">{fmtDate(m.sentAt)}</span>
                </div>
                <p className="mt-1 text-sm text-ink/70">{m.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export const homeFor = (role: Role) => (role === "student" ? "/student" : role === "admin" ? "/portal" : role === "professor" ? "/my-courses" : "/director");
export const signInFor = (role: Role) => (role === "student" ? "/login" : role === "admin" ? "/portal" : "/staff");

// ── Dual-hat: a course director (or assistant) who also teaches switches between two workspaces. ──
const VIEW_KEY = "option-staff-view";
type StaffView = "courses" | "programme";
/** Directors/assistants linked to a professor record wear two hats. */
export const isDualHat = (u: User) => (u.role === "director" || u.role === "assistant") && !!u.professorId;
function savedView(): StaffView {
  try {
    return localStorage.getItem(VIEW_KEY) === "courses" ? "courses" : "programme";
  } catch {
    return "programme";
  }
}
function saveView(v: StaffView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {}
}
/** Where this person lands after sign-in: dual-hat staff return to the workspace they used last. */
export const homeForUser = (u: User) => (isDualHat(u) && savedView() === "courses" ? "/my-courses" : homeFor(u.role));

const ROLE_LABEL: Record<Role, string> = { student: "Student", director: "Course director", assistant: "Programme assistant", professor: "Professor", admin: "Department of Information Systems" };

const CALENDAR = { href: "/calendar", label: "Calendar & news" };
const PROGRAMME_NAV = [{ href: "/director", label: "Dashboard" }, { href: "/professors", label: "Professors" }, CALENDAR];
const COURSES_NAV = [{ href: "/my-courses", label: "My courses" }, { href: "/attendance", label: "Attendance" }];
const NAV: Record<Role, { href: string; label: string }[]> = {
  student: [{ href: "/student", label: "My options" }, CALENDAR],
  director: PROGRAMME_NAV,
  assistant: PROGRAMME_NAV,
  professor: COURSES_NAV,
  admin: [{ href: "/portal", label: "Portal" }],
};

/** One button, like the day/night switch: flips between My Courses (professor view) and Programme Management (director view). */
function WorkspaceSwitch({ view }: { view: StaffView }) {
  const t = useT();
  const router = useRouter();
  const next: StaffView = view === "courses" ? "programme" : "courses";
  const label = next === "courses" ? t("Switch to My Courses (professor view)") : t("Switch to Programme Management (director view)");
  const Icon = view === "courses" ? BookOpen : LayoutDashboard;
  return (
    <button
      type="button"
      onClick={() => {
        saveView(next);
        router.push(next === "courses" ? "/my-courses" : "/director");
      }}
      className="grid size-8 place-items-center rounded-lg border border-white/25 bg-white/10 text-white/75 transition hover:text-white"
      aria-label={label}
      title={label}
    >
      <Icon className="size-4" />
    </button>
  );
}

/** The ☰ side menu: Profile, Calendar & news, Attendance, Log out, then day/night. */
function SideMenu({ user }: { user: User }) {
  const { logout } = useStore();
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const teaches = user.role === "professor" || isDualHat(user);
  const items = [
    ...(user.role !== "admin" ? [{ href: "/profile", label: "Profile", icon: UserRound }] : []),
    ...(user.role !== "admin" ? [{ href: "/calendar", label: "Calendar & news", icon: CalendarDays }] : []),
    ...(user.role === "student" || teaches ? [{ href: "/attendance", label: "Attendance", icon: ClipboardCheck }] : []),
    ...(teaches ? [{ href: "/notify", label: "Notify Students", icon: Megaphone }] : []),
  ];

  return (
    <>
      <button onClick={() => setOpen(true)} className="ml-1 rounded-xl p-2 hover:bg-white/10" aria-label={t("Menu")} aria-expanded={open} title={t("Menu")}>
        <Menu className="size-5" />
      </button>
      {mounted && createPortal(
      // Rendered on <body>, not inside the red header, so night mode styles it like the rest of the page.
      <div className={`side-menu fixed inset-0 z-[60] ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
        <div className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`} onClick={() => setOpen(false)} />
        <aside
          role="dialog"
          aria-label={t("Menu")}
          className={`absolute bottom-3 right-3 top-3 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col rounded-3xl border border-line bg-white p-4 text-ink shadow-2xl transition-transform duration-300 ease-out ${
            open ? "translate-x-0" : "translate-x-[calc(100%+1.5rem)]"
          }`}
        >
          <div className="flex items-center justify-between px-2 pt-1">
            <Logo className="text-xl" />
            <button onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full border border-line text-ink/55 hover:text-ink" aria-label={t("Close")}>
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-2xl bg-paper px-3 py-3">
            <Avatar user={user} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-ink/50">{user.role === "student" ? user.username : t(ROLE_LABEL[user.role])}</p>
            </div>
          </div>

          <nav className="mt-4 space-y-1">
            {items.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] font-semibold transition ${path === href ? "bg-brand text-white shadow" : "text-ink hover:bg-paper"}`}
              >
                <Icon className="size-[18px]" /> {t(label)}
              </Link>
            ))}
            <button
              onClick={() => {
                setOpen(false);
                router.push(signInFor(user.role));
                void logout();
              }}
              className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[15px] font-semibold text-ink transition hover:bg-paper hover:text-brand"
            >
              <LogOut className="size-[18px]" /> {t("Log out")}
            </button>
          </nav>

          <div className="mt-auto px-1 pb-1">
            <ThemeSwitch />
          </div>
        </aside>
      </div>,
      document.body,
      )}
    </>
  );
}

// ───────────── Student frame: a left sidebar that folds to icons, and a slim top bar ─────────────

const RAIL_KEY = "option-student-rail";
const NEWS_KEY = (id: string) => `option-news-seen-${id}`;

/** Students and professors: a left sidebar that folds to icons, and a slim top bar. */
function RailShell({ user }: { user: User }) {
  const faculty = user.role !== "student";
  const { db, school, now, logout } = useStore();
  const t = useT();
  const path = usePathname();
  const router = useRouter();
  const { theme, setTheme, lang, setLang } = usePrefs();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [notify, setNotify] = useState(false);
  const [newsSeen, setNewsSeen] = useState<string | null>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(RAIL_KEY) === "1");
      setNewsSeen(localStorage.getItem(NEWS_KEY(user.id)) ?? "");
    } catch {}
  }, [user.id]);
  // Pages keep their own layout; the body just makes room for the sidebar on a computer.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("student-rail");
    html.style.setProperty("--rail", collapsed ? "76px" : "248px");
    return () => {
      html.classList.remove("student-rail");
      html.style.removeProperty("--rail");
    };
  }, [collapsed]);
  useEffect(() => setDrawer(false), [path]);
  const latest = db.announcements.reduce((m, a) => (a.createdAt > m ? a.createdAt : m), "");
  useEffect(() => {
    if (path === "/calendar" && latest) {
      try {
        localStorage.setItem(NEWS_KEY(user.id), latest);
      } catch {}
      setNewsSeen(latest);
    }
  }, [path, latest, user.id]);
  const toggle = () =>
    setCollapsed((v) => {
      try {
        localStorage.setItem(RAIL_KEY, v ? "0" : "1");
      } catch {}
      return !v;
    });

  const year = user.year;
  const slots = year ? groupsForYear(db, year) : [];
  const chosen = slots.filter((g) => groupEcts(db, user.id, g.id) > 0).length;
  const round = year ? currentRound(db, year, now) : undefined;
  const st = round ? roundState(round, now) : undefined;
  const news = newsSeen !== null && !!latest && latest > newsSeen;

  // Professor: what they teach, seat requests waiting, who directs those Master's, their department.
  const teach = faculty ? professorView(school, user.professorId) : null;
  const requests = teach ? teach.courses.reduce((n, c) => n + pendingCount(school, c.id), 0) : 0;
  const deptName = teach?.courses.length ? school.programmes.find((p) => p.id === teach.courses[0].programmeId)?.department : db.programme.department;
  const dept = school.departments.find((d) => d.name === deptName)?.short ?? "DSI";
  const teaching = teach ? [...new Set(teach.courses.map((c) => c.name))] : [];
  // Notify Students: a floating window on a computer, its own page on a phone.
  const openNotify = () => (window.matchMedia("(min-width: 768px)").matches ? setNotify(true) : router.push("/notify"));
  const sem = currentSemester(now);
  const ay = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  const PAGE: Record<string, string> = { "/my-courses": "My courses", "/attendance": "Attendance", "/calendar": "Calendar & news", "/notify": "Notify Students", "/profile": "Profile" };

  const items: { href: string; label: string; icon: typeof BookOpen; badge?: string; dot?: boolean; onClick?: () => void }[] = faculty
    ? [
        { href: "/my-courses", label: "My courses", icon: BookOpen, badge: requests ? `${requests} ${t("req")}` : undefined },
        { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
        { href: "/calendar", label: "Calendar & news", icon: CalendarDays, dot: news },
        { href: "/notify", label: "Notify Students", icon: Megaphone, onClick: openNotify },
        { href: "/profile", label: "Profile", icon: UserRound },
      ]
    : [
        { href: "/student", label: "My options", icon: BookOpen, badge: slots.length ? `${chosen}/${slots.length}` : undefined },
        { href: "/calendar", label: "Calendar & news", icon: CalendarDays, dot: news },
        { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
        { href: "/profile#programme", label: "About my Master's", icon: GraduationCap },
        { href: "/profile", label: "Profile", icon: UserRound },
      ];
  const active = (href: string) => (href.includes("#") ? false : path === href);

  const side = (c: boolean) => (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-2 py-4 ${c ? "flex-col px-2" : "px-4"}`}>
        <Link href={faculty ? "/my-courses" : "/student"} className="shrink-0" aria-label="OPtioN!">
          {c ? <span className="grid size-9 place-items-center rounded-lg bg-brand font-display text-lg font-bold text-white">!</span> : <Logo className="text-xl" />}
        </Link>
        {!c && <span className="rounded-md border border-line px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink/60">{faculty ? t("Faculty") : t("Student")}</span>}
        <button onClick={toggle} className={`hidden rounded-lg p-1.5 text-ink/50 hover:bg-paper hover:text-ink md:block ${c ? "" : "ml-auto"}`} aria-label={c ? t("Expand the menu") : t("Collapse the menu")} title={c ? t("Expand the menu") : t("Collapse the menu")}>
          <PanelLeft className="size-4" />
        </button>
      </div>

      <Link href="/profile" className={`mx-3 flex items-center gap-3 rounded-xl border border-line bg-paper/60 ${c ? "justify-center p-2" : "p-3"}`} title={c ? user.name : undefined}>
        <span className="relative shrink-0">
          <Avatar user={user} size={c ? 36 : 40} />
          <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-emerald-500" />
        </span>
        {!c && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            {faculty ? (
              <>
                <span className="block truncate text-[11px] text-ink/50">
                  {t(user.role === "professor" ? "Professor" : "Course director")} · {dept}
                </span>
                {teaching.length > 0 && (
                  <span className="mt-0.5 line-clamp-2 text-[11px] font-semibold leading-snug text-brand" title={teaching.join(", ")}>
                    {teaching.join(" · ")}
                  </span>
                )}
              </>
            ) : (
              <span className="block truncate font-mono text-[11px] text-ink/50">
                {user.username} · {db.programme.short}
              </span>
            )}
          </span>
        )}
      </Link>

      <nav className={`mt-5 flex-1 overflow-y-auto ${c ? "px-2" : "px-3"}`}>
        {!c && <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">{t(faculty ? "Teaching portal" : "Navigation")}</p>}
        {items.map(({ href, label, icon: Icon, badge, dot, onClick }) => {
          const on = active(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={
                onClick
                  ? (e) => {
                      e.preventDefault();
                      onClick();
                    }
                  : undefined
              }
              title={c ? t(label) : undefined}
              className={`relative mb-1 flex items-center rounded-lg py-2.5 text-sm transition ${c ? "justify-center" : "gap-3 px-3"} ${
                on ? "bg-brand/10 font-semibold text-ink ring-1 ring-brand/40" : "text-ink/70 hover:bg-paper hover:text-ink"
              }`}
            >
              {on && !c && <span className="absolute -left-3 bottom-1.5 top-1.5 w-1 rounded-r bg-brand" />}
              <Icon className={`${c ? "size-5" : "size-4"} ${on ? "text-brand" : ""}`} />
              {!c && <span className="flex-1">{t(label)}</span>}
              {badge && !c && <span className="rounded-md bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-bold text-black">{badge}</span>}
              {dot && <span className={`size-2 rounded-full bg-brand ${c ? "absolute right-2 top-2" : ""}`} />}
            </Link>
          );
        })}
        {teach && teach.directors.length > 0 && !c && (
          <div className="mt-6">
            <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">{t("Course director")}</p>
            {teach.directors.map(({ programme, director }) => (
              <div key={programme.id} className="mb-2 rounded-xl border border-line bg-paper/60 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-brand">{programme.short}</p>
                <p className="text-sm font-semibold leading-snug">{director?.name ?? programme.contacts?.find((x) => x.role === "Course Director")?.name ?? "—"}</p>
                {director?.email ? (
                  <a href={`mailto:${director.email}`} className="block truncate text-[11px] text-ink/50 hover:text-brand">{director.email}</a>
                ) : (
                  <p className="truncate text-[11px] text-ink/45">{t(programme.department)}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </nav>

      <div className={`space-y-2 border-t border-line ${c ? "p-2" : "p-3"}`}>
        {c ? (
          <>
            <button className="grid h-9 w-full place-items-center rounded-lg border border-line text-ink/70 hover:text-ink" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title={theme === "dark" ? t("Day mode") : t("Night mode")} aria-label={theme === "dark" ? t("Day mode") : t("Night mode")}>
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button className="grid h-9 w-full place-items-center rounded-lg border border-line text-[11px] font-bold uppercase text-ink/70 hover:text-ink" onClick={() => setLang(lang === "pt" ? "en" : "pt")} title={lang === "pt" ? "Switch to English" : "Mudar para português"}>
              {lang}
            </button>
          </>
        ) : (
          <div className="flex items-center justify-between">
            <ThemeSwitch />
            <LangSwitch />
          </div>
        )}
        <button
          onClick={() => {
            router.push(faculty ? "/staff" : "/login");
            void logout();
          }}
          className={`flex w-full items-center rounded-lg py-2 text-sm text-ink/65 hover:bg-paper hover:text-brand ${c ? "justify-center" : "gap-3 px-3"}`}
          title={t("Log out")}
          aria-label={t("Log out")}
        >
          <LogOut className="size-4" /> {!c && t("Log out")}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className={`student-side fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-white transition-[width] duration-200 md:block ${collapsed ? "w-[76px]" : "w-[248px]"}`}>{side(collapsed)}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="student-side absolute inset-y-0 left-0 w-72 border-r border-line bg-white shadow-2xl">{side(false)}</aside>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-5">
          <button className="rounded-lg border border-line p-2 md:hidden" onClick={() => setDrawer(true)} aria-label={t("Menu")}>
            <Menu className="size-4" />
          </button>
          <nav className="flex min-w-0 items-center gap-1.5 text-sm" aria-label="Breadcrumb">
            <span className="font-bold text-brand">{faculty ? `${dept} · ${t("Faculty").toUpperCase()}` : db.programme.short}</span>
            <ChevronRight className="size-3.5 shrink-0 text-ink/35" />
            <span className="truncate text-ink/65">{faculty ? t(PAGE[path] ?? "") : t(studentTerm(user, now).label)}</span>
          </nav>
          <span className="flex-1" />
          {faculty && (
            <>
              <span className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink/70 sm:flex">
                <span className="size-1.5 rounded-full bg-emerald-500" /> {ay}/{ay + 1} · {sem}
              </span>
              <button onClick={openNotify} className="btn-brand py-1.5 text-xs">
                <Megaphone className="size-3.5" /> <span className="hidden sm:inline">{t("Notify Students")}</span>
              </button>
            </>
          )}
          {!faculty && round && (st === "open" || st === "upcoming") && (
            <span className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-ink/60 sm:flex">
              <Clock3 className={`size-3.5 ${st === "open" ? "text-amber-600" : ""}`} />
              {st === "open" ? t("Closes in") : t("Opens in")} <b className="text-ink"><Countdown to={st === "open" ? round.closesAt : round.opensAt} /></b>
            </span>
          )}
          {!faculty && <Inbox user={user} plain />}
        </div>
        {!faculty && <LiveClassAlert user={user} />}
      </header>
      {notify && <NotifyDialog onClose={() => setNotify(false)} />}
    </>
  );
}

export function AppHeader({ user, children }: { user: User; children?: React.ReactNode }) {
  const t = useT();
  const path = usePathname();
  // Students and professors get the sidebar frame; directors, assistants and the DSI team keep the red header.
  if (user.role === "student" || user.role === "professor") return <RailShell user={user} />;
  const dual = isDualHat(user);
  const view: StaffView = path === "/my-courses" || path === "/attendance" || path === "/notify" ? "courses" : "programme";
  const nav = dual && view === "courses" ? COURSES_NAV : NAV[user.role];
  return (
    <header className="sticky top-0 z-30 bg-brand text-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5">
        <Link href={homeForUser(user)} className="shrink-0">
          <Logo className="text-white" inverted />
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition ${path === n.href ? "bg-white/20 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}
            >
              {t(n.label)}
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
        <div className="flex shrink-0 items-center gap-2">
          {dual && <WorkspaceSwitch view={view} />}
          <PrefsToggle onBrand theme={false} className="mr-1" />
          {user.role !== "admin" ? (
            <Link href="/profile" className="flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 hover:bg-white/10" title="My profile">
              <Avatar user={user} size={34} className="ring-2 ring-white/40" />
              <span className="hidden max-w-[11rem] text-left xl:block">
                <span className="block truncate whitespace-nowrap text-sm font-semibold leading-tight">{user.name}</span>
                <span className="block truncate whitespace-nowrap text-xs text-white/60">{t(ROLE_LABEL[user.role])}</span>
              </span>
            </Link>
          ) : (
            <span className="hidden text-sm font-semibold sm:inline">{t(ROLE_LABEL.admin)}</span>
          )}
          <SideMenu user={user} />
        </div>
      </div>
      {/* mobile nav */}
      <nav className="flex gap-1 overflow-x-auto px-5 pb-2 md:hidden">
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={`whitespace-nowrap rounded-lg px-3 py-1 text-sm font-semibold ${path === n.href ? "bg-white/20" : "text-white/75"}`}>
            {t(n.label)}
          </Link>
        ))}
      </nav>
    </header>
  );
}

/** Redirects to the right sign-in page unless the signed-in user has one of the given roles. */
export function useRequireRole(roles: Role | Role[], signIn?: string) {
  const list = Array.isArray(roles) ? roles : [roles];
  const { user } = useStore();
  const router = useRouter();
  const allowed = !!user && list.includes(user.role);
  useEffect(() => {
    if (!user) router.replace(signIn ?? signInFor(list[0]));
    else if (!list.includes(user.role)) router.replace(homeForUser(user));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, router, list.join(), signIn]);
  return allowed ? user : null;
}

export function Empty({ icon: Icon = Clock3, title, text }: { icon?: typeof Clock3; title: string; text?: string }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <Icon className="size-8 text-ink/30" />
      <p className="mt-3 font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-md text-sm text-ink/60">{text}</p>}
    </div>
  );
}
