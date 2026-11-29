"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowUpRight, Camera, Cake, Check, Clock3, Copy, GraduationCap, ImagePlus, Layers, Link2, Mail, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { optionFor, studentTerm, yearsOf } from "@/lib/logic";
import { useStore } from "@/lib/store";
import type { DB, User, Year } from "@/lib/types";

// ───────────── images ─────────────

/** Reads an image file and returns a resized JPEG data URL (keeps localStorage small). */
export function resizeImage(file: File, max: number, square = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Please choose an image file."));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (square) {
        const side = Math.min(sw, sh);
        sx = (sw - side) / 2;
        sy = (sh - side) / 2;
        sw = sh = side;
      }
      const scale = Math.min(1, max / Math.max(sw, sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("That image couldn't be read."));
    img.src = url;
  });
}

const AVATAR_TONES = ["bg-rose-200 text-rose-900", "bg-amber-200 text-amber-900", "bg-emerald-200 text-emerald-900", "bg-sky-200 text-sky-900", "bg-violet-200 text-violet-900"];

export function Avatar({ user, size = 40, className = "" }: { user: Pick<User, "name" | "photo">; size?: number; className?: string }) {
  const initials = user.name.replace(/\(.*?\)/g, "").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const tone = AVATAR_TONES[[...user.name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AVATAR_TONES.length];
  return user.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.photo} alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-display font-bold ${tone} ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials || "?"}
    </span>
  );
}

/** Photo picker: upload (resized) or paste a link. */
export function ImageInput({
  value,
  onChange,
  onError,
  shape = "round",
  label = "Photo",
}: {
  value?: string;
  onChange: (v: string | undefined) => void;
  onError: (msg: string) => void;
  shape?: "round" | "wide";
  label?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className={`group relative grid shrink-0 place-items-center overflow-hidden border-2 border-dashed border-line bg-paper text-ink/40 hover:border-brand hover:text-brand ${
          shape === "round" ? "size-24 rounded-full" : "h-24 w-40 rounded-xl"
        }`}
        aria-label={`Upload ${label.toLowerCase()}`}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="absolute inset-0 size-full object-cover" />
        ) : shape === "round" ? (
          <Camera className="size-7" />
        ) : (
          <ImagePlus className="size-7" />
        )}
        {value && <span className="absolute inset-0 grid place-items-center bg-ink/50 text-xs font-semibold text-white opacity-0 transition group-hover:opacity-100">Change</span>}
      </button>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-semibold">{label}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost py-1.5 text-xs" onClick={() => fileRef.current?.click()}>
            Upload
          </button>
          <button
            type="button"
            className="btn-ghost py-1.5 text-xs"
            onClick={() => {
              const url = prompt("Paste an image link (https://…)");
              if (url && /^https?:\/\//.test(url)) onChange(url);
            }}
          >
            <Link2 className="size-3.5" /> Link
          </button>
          {value && (
            <button type="button" className="btn-ghost py-1.5 text-xs text-brand" onClick={() => onChange(undefined)}>
              <Trash2 className="size-3.5" /> Remove
            </button>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            onChange(await resizeImage(f, shape === "round" ? 320 : 1000, shape === "round"));
          } catch (err) {
            onError((err as Error).message);
          }
        }}
      />
    </div>
  );
}

// ───────────── profile form (sign-up + edit) ─────────────

export function ProfileFields({ u, set, onError }: { u: User; set: (patch: Partial<User>) => void; onError: (m: string) => void }) {
  const { school } = useStore();
  const student = u.role === "student";
  return (
    <div className="space-y-5">
      <ImageInput value={u.photo} onChange={(photo) => set({ photo })} onError={onError} label="Profile picture" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="pf-name">Full name</label>
          <input id="pf-name" className="input" value={u.name} onChange={(e) => set({ name: e.target.value })} placeholder="First and last name" required />
        </div>
        {student ? (
          <div>
            <label className="label" htmlFor="pf-year">Level</label>
            <select id="pf-year" className="input" value={u.year ?? ""} onChange={(e) => set({ year: Number(e.target.value) as Year })} required>
              <option value="" disabled>Choose…</option>
              {yearsOf(school.programmes.find((p) => p.id === u.programmeId)).map((y) => (
                <option key={y} value={y}>{["", "1st", "2nd", "3rd", "4th", "5th"][y]} year</option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <p className="label">Title / role</p>
            <p className="input cursor-not-allowed bg-paper text-ink/60" title="Set by the DSI team in the portal">{u.title ?? "—"}</p>
            <p className="mt-1 text-xs text-ink/45">Set by the DSI team.</p>
          </div>
        )}
        <div>
          <label className="label" htmlFor="pf-dob">Date of birth <span className="normal-case text-ink/35">(optional)</span></label>
          <input id="pf-dob" type="date" className="input" value={u.dob ?? ""} onChange={(e) => set({ dob: e.target.value || undefined })} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="pf-bio">Short bio</label>
          <input id="pf-bio" className="input" maxLength={120} value={u.bio ?? ""} onChange={(e) => set({ bio: e.target.value || undefined })} placeholder="One line about you" />
        </div>
        {student && (
          <>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="pf-asp">What do you want to be in the future?</label>
              <input id="pf-asp" className="input" value={u.aspiration ?? ""} onChange={(e) => set({ aspiration: e.target.value || undefined })} placeholder="e.g. Data & BI consultant" />
            </div>
            <div className="sm:col-span-2 grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-[2fr_2fr_1fr]">
              <p className="text-xs font-bold uppercase tracking-wider text-brand sm:col-span-3">Bachelor&apos;s degree</p>
              <div>
                <label className="label" htmlFor="pf-deg">Degree</label>
                <input id="pf-deg" className="input" value={u.bachelor?.degree ?? ""} onChange={(e) => set({ bachelor: { ...u.bachelor, degree: e.target.value } })} placeholder="Computer Science" required />
              </div>
              <div>
                <label className="label" htmlFor="pf-inst">University</label>
                <input id="pf-inst" className="input" value={u.bachelor?.institution ?? ""} onChange={(e) => set({ bachelor: { degree: u.bachelor?.degree ?? "", ...u.bachelor, institution: e.target.value || undefined } })} />
              </div>
              <div>
                <label className="label" htmlFor="pf-grad">Graduated</label>
                <input id="pf-grad" className="input" inputMode="numeric" maxLength={4} value={u.bachelor?.graduated ?? ""} onChange={(e) => set({ bachelor: { degree: u.bachelor?.degree ?? "", ...u.bachelor, graduated: e.target.value || undefined } })} placeholder="2024" />
              </div>
            </div>
          </>
        )}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="pf-about">About yourself</label>
          <textarea id="pf-about" className="input min-h-28" value={u.about ?? ""} onChange={(e) => set({ about: e.target.value || undefined })} placeholder={student ? "Interests, work experience, what you hope to get from the master's…" : "Research interests, office hours, how students can reach you…"} />
        </div>
      </div>
    </div>
  );
}

// ───────────── profile card (read-only) ─────────────


/** A small card of the profile grid: icon + label, the value, and an optional footer line. */
function Tile({ icon: Icon, label, badge, children, foot }: { icon: typeof Sparkles; label: string; badge?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand">
          <Icon className="size-4" />
        </span>
        <p className="flex-1 text-[11px] font-bold uppercase tracking-wider text-ink/50">{label}</p>
        {badge}
      </div>
      <div className="mt-3 flex-1">{children}</div>
      {foot && <div className="mt-4 flex items-center justify-between gap-2 border-t border-dashed border-line pt-3 text-xs text-ink/50">{foot}</div>}
    </div>
  );
}

function CopyButton({ text, label, className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink/70 hover:text-ink ${className}`}
      title={`Copy ${text}`}
    >
      {done ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      {done ? "Copied" : label ?? text}
    </button>
  );
}

const age = (dob: string) => {
  const d = new Date(dob);
  const now = new Date();
  return now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
};

/** A person's profile: banner + who they are, then their details as cards, then (students) where they stand this semester. */
export function ProfileCard({ db, user, showPrivate = false }: { db: DB; user: User; showPrivate?: boolean }) {
  const { user: me } = useStore();
  const student = user.role === "student";
  const prog = db.programmes.find((p) => p.id === user.programmeId) ?? (student ? db.programme : undefined);
  const term = studentTerm(user, new Date());
  const self = me?.id === user.id;

  // This semester: mandatory ECTS and each Opção of the student's year that runs now (or all year).
  const year = user.year;
  const semCourses = year ? db.courses.filter((c) => c.programmeId === user.programmeId && c.year === year && (c.semester === term.semester || c.semester === "A")) : [];
  const mandatoryEcts = semCourses.filter((c) => !c.groupId).reduce((n, c) => n + c.ects, 0);
  const semSlots = year ? db.groups.filter((g) => g.programmeId === user.programmeId && g.year === year && (g.semester === term.semester || g.semester === "A")) : [];
  const semEcts = mandatoryEcts + semSlots.reduce((n, g) => n + g.ects, 0);
  // Every Opção of the year (both semesters), with every course chosen in it — an Opção can hold several.
  const slots = year
    ? db.groups
        .filter((g) => g.programmeId === user.programmeId && g.year === year)
        .sort((a, b) => a.semester.localeCompare(b.semester) || a.name.localeCompare(b.name))
    : [];
  const picksFor = (groupId: string): { course: { id: string; name: string }; status: "enrolled" | "pending" | "completed" }[] => {
    const live = db.selections
      .filter((x) => x.studentId === user.id && x.status !== "rejected")
      .map((x) => ({ x, c: db.courses.find((c) => c.id === x.courseId) }))
      .filter((p) => p.c?.groupId === groupId)
      .map((p) => ({ course: p.c!, status: p.x.status as "enrolled" | "pending" }));
    if (live.length) return live;
    const past = optionFor(db, user, groupId);
    return past?.status === "completed" ? [{ course: past.course, status: "completed" }] : [];
  };
  const registered = slots.reduce((n, g) => n + picksFor(g.id).length, 0);

  return (
    <div className="space-y-4">
      {/* Banner + identity + bio */}
      <div className="card overflow-hidden">
        <div className="h-28 bg-[linear-gradient(120deg,#a6192e_0%,#d9475a_55%,#f2a65a_100%)]" />
        <div className="px-6 pb-6">
          <div className="-mt-14 flex flex-wrap items-end gap-3">
            <Avatar user={user} size={104} className="ring-4 ring-white" />
            <div className="ml-auto flex flex-wrap items-center gap-2 pb-1">
              {student && <CopyButton text={user.username} className="font-mono" />}
              {student ? (
                <span className="rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand" title="Follows the academic calendar — updates on its own">
                  {term.label}
                </span>
              ) : (
                user.title && <span className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink/65">{user.title}</span>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-bold leading-tight">{user.name}</h2>
            {prog && <span className="rounded-md bg-paper px-2 py-0.5 text-[11px] font-bold text-ink/65">{prog.short}</span>}
          </div>
          <p className="text-sm text-ink/55">{student ? prog?.name : user.title ?? "Staff"}</p>

          {(user.bio || user.about) && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50">About &amp; bio</p>
              {user.bio && <p className="mt-2 text-lg leading-snug">{user.bio}</p>}
              {user.about && <p className="mt-1.5 whitespace-pre-line text-sm text-ink/65">{user.about}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="grid gap-4 sm:grid-cols-2">
        {student && (
          <Tile icon={Sparkles} label="Wants to become">
            {user.aspiration ? <p className="font-display text-lg font-bold">{user.aspiration}</p> : <p className="text-sm text-ink/40">Not added yet</p>}
          </Tile>
        )}
        {student && (
          <Tile icon={GraduationCap} label="Bachelor's" foot={<span>Academic entry qualification</span>}>
            {user.bachelor?.degree ? (
              <>
                <p className="font-display text-lg font-bold">{user.bachelor.degree}</p>
                <p className="text-xs text-ink/55">{[user.bachelor.institution, user.bachelor.graduated].filter(Boolean).join(" · ")}</p>
              </>
            ) : (
              <p className="text-sm text-ink/40">Not added yet</p>
            )}
          </Tile>
        )}
        {showPrivate && user.dob && (
          <Tile
            icon={Cake}
            label="Date of birth"
            badge={<span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-bold">{age(user.dob)} yrs</span>}
            foot={<span>{student ? "Seen by you and your course team" : "Seen by you and the DSI team"}</span>}
          >
            <p className="font-display text-lg font-bold">{new Date(user.dob).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
          </Tile>
        )}
        <Tile
          icon={Mail}
          label="Email"
          badge={<CopyButton text={user.email} label="Copy" />}
          foot={
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <ShieldCheck className="size-3.5" /> {student ? "Visible to course directors & professors" : "Visible to students and staff"}
            </span>
          }
        >
          <p className="break-all font-display text-lg font-bold">{user.email}</p>
        </Tile>
      </div>

      {/* Where the student stands this semester */}
      {student && year && (semEcts > 0 || slots.length > 0) && (
        <div className="card flex flex-wrap items-center gap-4 p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
            <Layers className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              Current enrollment · {prog?.short} · Year {year}
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${registered ? "bg-brand/10 text-brand" : "bg-paper text-ink/55"}`}>
                {registered} option{registered === 1 ? "" : "s"} registered
              </span>
              {semEcts > 0 && (
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  {term.semester}: {mandatoryEcts} / {semEcts} mandatory ECTS
                </span>
              )}
            </p>
            <p className="mt-1.5 flex flex-col gap-1 text-xs">
              {slots.map((g) => {
                const picks = picksFor(g.id);
                const sem = g.semester === "A" ? "Year" : g.semester;
                return picks.length ? (
                  picks.map((o) => (
                    <span key={g.id + o.course.id} className={`inline-flex items-center gap-1 font-semibold ${o.status === "pending" ? "text-amber-700" : "text-emerald-700"}`}>
                      {o.status === "pending" ? <Clock3 className="size-3.5" /> : <Check className="size-3.5" />} {g.name} ({sem}): {o.course.name} ({o.status === "pending" ? "Pending" : o.status === "completed" ? "Completed" : "Enrolled"})
                    </span>
                  ))
                ) : (
                  <span key={g.id} className="text-ink/50">
                    {g.name} ({sem}): {g.ects} ECTS unselected
                  </span>
                );
              })}
              {slots.length === 0 && <span className="text-ink/50">No options to choose this year.</span>}
            </p>
          </div>
          {self && (
            <Link href="/student" className="btn-ghost py-1.5 text-sm">
              Manage options <ArrowUpRight className="size-4" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
