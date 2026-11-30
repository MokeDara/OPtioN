"use client";
// DSI portal → Rooms & timetable: rooms, and the weekly classes (day, time, room) of every course, on a week grid.
// A professor's "Start session" takes the room (and its building) from here.
import { useMemo, useState } from "react";
import { CalendarDays, DoorOpen, MapPin, Plus, Search, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { yearsOf } from "@/lib/logic";
import { DAY_SHORT, WEEKDAYS, slotText, timetable, useTimetable, type Room, type Slot } from "@/lib/timetable";
import type { Course, Semester, Year } from "@/lib/types";

function Rooms({ rooms, buildings, slots, run }: { rooms: Room[]; buildings: { id: string; name: string; label?: string; campus: string }[]; slots: Slot[]; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const building = (id: string) => {
    const b = buildings.find((x) => x.id === id);
    return b ? b.label ?? b.name : "";
  };
  return (
    <details className="group/rooms card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <DoorOpen className="size-4 text-brand" /> Rooms ({rooms.length})
        <span className="ml-auto text-xs font-normal text-ink/50 group-open/rooms:hidden">Add or remove classrooms</span>
      </summary>
      <div className="px-5 pb-4">
        {buildings.length === 0 ? (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            No buildings yet. The building outlines are loaded once in the backend (supabase/campus.sql, step 1); then rooms can be added here.
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const b = buildings.find((x) => x.id === zone);
              if (!name.trim() || !b) return;
              void run(async () => {
                await timetable.addRoom(name, b.id, b.campus);
                setName("");
              });
            }}
          >
            <label className="min-w-32 flex-1">
              <span className="label">Room</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. A1.04" required />
            </label>
            <label className="min-w-48 flex-[2]">
              <span className="label">Building</span>
              <select className="input" value={zone} onChange={(e) => setZone(e.target.value)} required>
                <option value="" disabled>Choose…</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label ?? b.name} ({b.campus})
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-primary">
              <Plus className="size-4" /> Add room
            </button>
          </form>
        )}
        {rooms.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {rooms.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pl-3 pr-1 text-sm">
                <b>{r.name}</b> <span className="text-ink/50">{building(r.zoneId)}</span>
                <button
                  type="button"
                  className="grid size-6 place-items-center rounded-full text-ink/40 hover:bg-paper hover:text-brand"
                  aria-label={`Remove room ${r.name}`}
                  title={slots.some((s) => s.roomId === r.id) ? "On the timetable — remove its classes first" : `Remove ${r.name}`}
                  onClick={() => confirm(`Remove room ${r.name}?`) && void run(() => timetable.deleteRoom(r.id))}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

/** Read-only: a course's weekly classes, for professors. */
export function ClassTimes({ slots, rooms }: { slots: Slot[]; rooms: Room[] }) {
  if (!slots.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {slots.map((s) => (
        <span key={s.id} className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink/65">
          <CalendarDays className="size-3" /> {slotText(s, rooms)}
        </span>
      ))}
    </span>
  );
}

export { DAY_SHORT };

// ───────────── Workspace: pick a course, set its classes, see the week ─────────────

const TONES = [
  "bg-rose-100 border-rose-400 text-rose-950",
  "bg-sky-100 border-sky-400 text-sky-950",
  "bg-amber-100 border-amber-400 text-amber-950",
  "bg-emerald-100 border-emerald-400 text-emerald-950",
  "bg-violet-100 border-violet-400 text-violet-950",
  "bg-lime-100 border-lime-500 text-lime-950",
  "bg-orange-100 border-orange-400 text-orange-950",
  "bg-teal-100 border-teal-400 text-teal-950",
];
const tone = (id: string) => TONES[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TONES.length];
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const HOUR_PX = 56;

export function TimetableWorkspace() {
  const { school, viewProgramme, setViewProgramme } = useStore();
  const tt = useTimetable();
  const [year, setYear] = useState<Year>(1);
  const [sem, setSem] = useState<Exclude<Semester, "A">>("S1");
  const [q, setQ] = useState("");
  const [courseId, setCourseId] = useState("");
  const [error, setError] = useState("");
  const programmeId = viewProgramme || school.programmes[0]?.id || "";

  const courses = school.courses
    .filter((c) => c.programmeId === programmeId && c.year === year && (c.semester === sem || c.semester === "A"))
    .sort((a, b) => Number(!!a.groupId) - Number(!!b.groupId) || a.name.localeCompare(b.name));
  const found = courses.filter((c) => (c.name + " " + c.code).toLowerCase().includes(q.toLowerCase()));
  const course = courses.find((c) => c.id === courseId);
  const ids = new Set(courses.map((c) => c.id));
  const week = tt.slots.filter((s) => ids.has(s.courseId));

  const run = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
      await tt.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-lg font-bold">
          <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand">
            <CalendarDays className="size-4" />
          </span>
          Rooms &amp; timetable
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select className="input w-auto py-1.5 text-sm font-semibold" value={programmeId} onChange={(e) => { setViewProgramme(e.target.value); setCourseId(""); }} aria-label="Master's degree">
            {school.programmes.map((p) => (
              <option key={p.id} value={p.id}>{p.short} — {p.name}</option>
            ))}
          </select>
          <Seg value={year} options={yearsOf(school.programmes.find((p) => p.id === programmeId)).map((y) => [y, `Year ${y}`] as [Year, string])} onChange={(v) => { setYear(v); setCourseId(""); }} />
          <Seg value={sem} options={[["S1", "Semester 1"], ["S2", "Semester 2"]]} onChange={(v) => { setSem(v); setCourseId(""); }} />
        </div>
      </div>

      {tt.error ? (
        <p className="card p-5 text-sm text-red-700">
          {tt.error} — run the attendance migrations in Supabase first (20261127000000_attendance.sql, then 20261128000000_teaching.sql).
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="card p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/45">Set a class</p>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
                <input className="input py-1.5 pl-9 text-sm" placeholder="Search a course" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
                {found.length === 0 && <p className="px-2 py-3 text-sm text-ink/45">No course matches.</p>}
                {found.map((c) => {
                  const n = week.filter((s) => s.courseId === c.id).length;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setCourseId(c.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ${c.id === courseId ? "bg-brand/10 font-semibold ring-1 ring-brand/40" : "hover:bg-paper"}`}
                    >
                      <span className={`size-2.5 shrink-0 rounded-full border ${tone(c.id)}`} />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className={`text-[11px] ${n ? "text-ink/45" : "font-semibold text-amber-600"}`}>{n ? `${n}×` : "none"}</span>
                    </button>
                  );
                })}
              </div>
              {course ? (
                <SlotForm key={course.id} course={course} slots={week.filter((s) => s.courseId === course.id)} rooms={tt.rooms} run={run} />
              ) : (
                <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs text-ink/55">Pick a course to set its day, time and room — or click a class on the grid.</p>
              )}
              {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
            </div>
            <Rooms rooms={tt.rooms} buildings={tt.buildings} run={run} slots={tt.slots} />
          </div>

          <WeekGrid slots={week} rooms={tt.rooms} courses={courses} selected={courseId} onSelect={setCourseId} loaded={tt.loaded} />
        </div>
      )}
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-line bg-white p-0.5 text-xs">
      {options.map(([v, label]) => (
        <button key={String(v)} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1 font-semibold ${value === v ? "bg-brand text-white" : "text-ink/55"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function SlotForm({ course: c, slots, rooms, run }: { course: Course; slots: Slot[]; rooms: Room[]; run: (fn: () => Promise<void>) => Promise<void> }) {
  const { school } = useStore();
  const [day, setDay] = useState(slots[0]?.weekday ?? 1);
  const [starts, setStarts] = useState(slots[0]?.starts ?? "09:00");
  const [ends, setEnds] = useState(slots[0]?.ends ?? "11:00");
  const [roomId, setRoomId] = useState(slots[0]?.roomId ?? "");
  const prof = school.professors.find((p) => p.id === c.professorId);
  const group = school.groups.find((g) => g.id === c.groupId);
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="font-semibold leading-tight">{c.name}</p>
      <p className="text-xs text-ink/50">
        {c.code} · {group ? group.name : "Mandatory"} · {prof?.name ?? "no professor"}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {slots.map((s) => (
          <span key={s.id} className={`inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-xs font-semibold ${tone(c.id)}`}>
            {slotText(s, rooms)}
            <button type="button" className="grid size-5 place-items-center rounded-full hover:bg-black/10" aria-label="Remove this class" onClick={() => void run(() => timetable.deleteSlot(s.id))}>
              <Trash2 className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-3 grid grid-cols-2 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => timetable.addSlot({ courseId: c.id, weekday: day, starts, ends, roomId }));
        }}
      >
        <label className="col-span-2">
          <span className="label">Day</span>
          <select className="input py-1.5 text-sm" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {WEEKDAYS.slice(1).map((d, i) => (
              <option key={d} value={i + 1}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Starts</span>
          <input type="time" className="input py-1.5 text-sm" value={starts} onChange={(e) => setStarts(e.target.value)} required />
        </label>
        <label>
          <span className="label">Ends</span>
          <input type="time" className="input py-1.5 text-sm" value={ends} onChange={(e) => setEnds(e.target.value)} required />
        </label>
        <label className="col-span-2">
          <span className="label">Room</span>
          <select className="input py-1.5 text-sm" value={roomId} onChange={(e) => setRoomId(e.target.value)} required>
            <option value="" disabled>{rooms.length ? "Choose a room…" : "Add a room first (below)"}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <button className="btn-brand col-span-2 py-1.5 text-sm" disabled={!rooms.length}>
          <Plus className="size-4" /> Add class
        </button>
      </form>
    </div>
  );
}

function WeekGrid({
  slots, rooms, courses, selected, onSelect, loaded,
}: { slots: Slot[]; rooms: Room[]; courses: Course[]; selected: string; onSelect: (id: string) => void; loaded: boolean }) {
  const { school } = useStore();
  const days = slots.some((s) => s.weekday >= 6) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
  const first = Math.min(8 * 60, ...slots.map((s) => Math.floor(mins(s.starts) / 60) * 60));
  const last = Math.max(20 * 60, ...slots.map((s) => Math.ceil(mins(s.ends) / 60) * 60));
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first / 60 + i);

  // Side-by-side lanes when two classes overlap on the same day.
  const placed = useMemo(() => {
    const out: (Slot & { lane: number; lanes: number })[] = [];
    for (const d of days) {
      const list = slots.filter((s) => s.weekday === d).sort((a, b) => mins(a.starts) - mins(b.starts));
      const ends: number[] = [];
      const group: (Slot & { lane: number; lanes: number })[] = [];
      let groupEnd = -1;
      const flush = () => {
        const n = Math.max(1, ...group.map((g) => g.lane + 1));
        group.forEach((g) => out.push({ ...g, lanes: n }));
        group.length = 0;
        ends.length = 0;
      };
      for (const s of list) {
        if (mins(s.starts) >= groupEnd) flush();
        let lane = ends.findIndex((e) => e <= mins(s.starts));
        if (lane < 0) lane = ends.length;
        ends[lane] = mins(s.ends);
        groupEnd = Math.max(groupEnd, mins(s.ends));
        group.push({ ...s, lane, lanes: 1 });
      }
      flush();
    }
    return out;
  }, [slots, days.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid border-b border-line bg-paper/60 text-xs font-bold uppercase tracking-wide text-ink/55" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
            <span />
            {days.map((d) => (
              <span key={d} className="border-l border-line px-2 py-2.5 text-center">{WEEKDAYS[d]}</span>
            ))}
          </div>
          <div className="relative grid" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
            <div>
              {hours.map((h) => (
                <div key={h} className="relative border-b border-line/60 pr-2 text-right text-[11px] text-ink/40" style={{ height: HOUR_PX }}>
                  <span className="relative -top-2">{String(h).padStart(2, "0")}:00</span>
                </div>
              ))}
            </div>
            {days.map((d) => (
              <div key={d} className="relative border-l border-line">
                {hours.map((h) => (
                  <div key={h} className="border-b border-line/60" style={{ height: HOUR_PX }} />
                ))}
                {placed
                  .filter((s) => s.weekday === d)
                  .map((s) => {
                    const c = courses.find((x) => x.id === s.courseId);
                    const room = rooms.find((r) => r.id === s.roomId);
                    const prof = school.professors.find((p) => p.id === c?.professorId);
                    const top = ((mins(s.starts) - first) / 60) * HOUR_PX;
                    const height = Math.max(28, ((mins(s.ends) - mins(s.starts)) / 60) * HOUR_PX - 3);
                    return (
                      <button
                        key={s.id}
                        onClick={() => onSelect(s.courseId)}
                        title={`${c?.name} · ${s.starts}–${s.ends}${room ? ` · ${room.name}` : ""}`}
                        className={`absolute overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm transition hover:z-10 hover:shadow-md ${tone(s.courseId)} ${selected === s.courseId ? "ring-2 ring-brand" : ""}`}
                        style={{ top: top + 1, height, left: `calc(${(s.lane / s.lanes) * 100}% + 2px)`, width: `calc(${100 / s.lanes}% - 4px)` }}
                      >
                        <span className="block font-bold">{c?.name ?? "?"}</span>
                        <span className="block opacity-75">{s.starts}–{s.ends}</span>
                        {room && (
                          <span className="flex items-center gap-0.5 opacity-75">
                            <MapPin className="size-2.5" /> {room.name}
                          </span>
                        )}
                        {prof && <span className="block truncate opacity-60">{prof.name}</span>}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>
      {loaded && slots.length === 0 && <p className="border-t border-line px-4 py-3 text-sm text-ink/50">No classes yet for this year and semester. Pick a course on the left to add one.</p>}
    </div>
  );
}
