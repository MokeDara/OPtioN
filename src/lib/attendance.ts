"use client";
// Attendance: sessions, check-ins and records. Kept apart from the main store because it changes every
// few seconds during a class; it has its own Realtime channel and only loads what a screen needs.
// The database decides every check-in (see supabase/migrations/20261127000000_attendance.sql).
import { useCallback, useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { friendly } from "./supabase/data";

export type AttendanceStatus = "present" | "late" | "excused";
export type Mark = AttendanceStatus | "absent";

export interface AttendanceSession {
  id: string;
  courseId: string;
  startedBy?: string;
  place?: string; // "A1.04 · Complexo Pedagógico", from the timetable
  startedAt: string;
  closesAt: string;
  lateAfterMin: number;
  strict: boolean;
  endedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  studentId: string;
  status: AttendanceStatus;
  method: "tap" | "code" | "hand";
  checkedInAt: string;
  distanceM?: number;
  accuracyM?: number;
}

export interface CheckinAttempt {
  id: number;
  sessionId: string;
  studentId: string;
  at: string;
  outcome: string;
  reason?: string;
  distanceM?: number;
  accuracyM?: number;
}

/** A session a student may see: one of their courses, and they're in the building's radius. */
export interface NearSession {
  id: string;
  courseId: string;
  place?: string;
  startedAt: string;
  closesAt: string;
  strict: boolean;
  status?: AttendanceStatus;
  checkedInAt?: string;
}

/** A professor's course with its timetable room, and whether it's on the timetable right now. */
export interface CourseRoom {
  courseId: string;
  place?: string;
  isNow: boolean;
  weekday?: number; // 1 = Monday … 7 = Sunday
  starts?: string; // "09:00"
  ends?: string;
}

/** A student's next class on the timetable (or the one on now). */
export type NextClass = CourseRoom;

const toCourseRoom = (r: Row): CourseRoom => ({
  courseId: String(r.course_id),
  place: opt(r.place),
  isNow: !!r.is_now,
  weekday: opt(r.weekday),
  starts: opt(r.starts),
  ends: opt(r.ends),
});

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** "Thu 09:00", or "Today 09:00" / "Tomorrow 09:00". */
export function slotLabel(r: CourseRoom, now = new Date()) {
  if (!r.weekday || !r.starts) return "";
  const today = ((now.getDay() + 6) % 7) + 1;
  const day = r.weekday === today ? "Today" : r.weekday === (today % 7) + 1 ? "Tomorrow" : DAYS[r.weekday];
  return `${day} ${r.starts}`;
}

export type CheckInResult = {
  result: "present" | "late" | "code" | "rejected" | "already" | "closed";
  status?: AttendanceStatus;
  reason?: string;
  distance_m?: number;
};

type Row = Record<string, unknown>;
const opt = <T,>(v: unknown) => (v === null || v === undefined ? undefined : (v as T));

const toSession = (r: Row): AttendanceSession => ({
  id: String(r.id),
  courseId: String(r.course_id),
  startedBy: opt(r.started_by),
  place: opt(r.place),
  startedAt: String(r.started_at),
  closesAt: String(r.closes_at),
  lateAfterMin: Number(r.late_after_min),
  strict: !!r.strict_mode,
  endedAt: opt(r.ended_at),
});
const toRecord = (r: Row): AttendanceRecord => ({
  id: String(r.id),
  sessionId: String(r.session_id),
  studentId: String(r.student_id),
  status: r.status as AttendanceStatus,
  method: r.method as AttendanceRecord["method"],
  checkedInAt: String(r.checked_in_at),
  distanceM: opt(r.distance_m),
  accuracyM: opt(r.accuracy_m),
});
const toAttempt = (r: Row): CheckinAttempt => ({
  id: Number(r.id),
  sessionId: String(r.session_id),
  studentId: String(r.student_id),
  at: String(r.at),
  outcome: String(r.outcome),
  reason: opt(r.reason),
  distanceM: opt(r.distance_m),
  accuracyM: opt(r.accuracy_m),
});

/** Is the check-in window still open at this moment? */
export const isLive = (s: AttendanceSession, now = Date.now()) => !s.endedAt && new Date(s.closesAt).getTime() > now;

/** A stable id for this browser/phone, so the server can tell a new phone from a known one. */
export function deviceId(): string {
  const KEY = "option-device";
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, "");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return "no-storage";
  }
}

/** One position reading (or null when location is off, refused or too slow). */
export function locate(timeout = 8000): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout, maximumAge: 10_000 });
  });
}

const rpc = async <T,>(fn: string, args: Row): Promise<T> => {
  const { data, error } = await createClient().rpc(fn, args);
  if (error) throw new Error(friendly(error.message));
  return data as T;
};

export const att = {
  /** Room, building, window and late time all come from the server (timetable). */
  start: async (courseId?: string) => toSession(await rpc<Row>("start_session", { p_course: courseId ?? null })),
  rooms: async (): Promise<CourseRoom[]> => ((await rpc<Row[]>("attendance_rooms", {})) ?? []).map(toCourseRoom),
  nextClass: async (): Promise<NextClass | null> => {
    const r = await rpc<Row | null>("my_next_class", {});
    return r ? toCourseRoom(r) : null;
  },
  extend: async (sessionId: string, minutes = 5) => toSession(await rpc<Row>("extend_session", { p_session: sessionId, p_minutes: minutes })),
  end: async (sessionId: string) => toSession(await rpc<Row>("end_session", { p_session: sessionId })),
  code: (sessionId: string) => rpc<{ code: string; expires_in: number }>("attendance_code", { p_session: sessionId }),
  mark: (sessionId: string, studentId: string, status: Mark) =>
    rpc<null>("mark_attendance", { p_session: sessionId, p_student: studentId, p_status: status === "absent" ? null : status }),
  checkIn: async (sessionId: string, code?: string): Promise<CheckInResult> => {
    const pos = await locate();
    return rpc<CheckInResult>("check_in", {
      p_session: sessionId,
      p_lat: pos?.coords.latitude ?? null,
      p_lng: pos?.coords.longitude ?? null,
      p_accuracy: pos?.coords.accuracy ?? null,
      p_device: deviceId(),
      p_code: code ?? null,
    });
  },
};

/** Calls `load` now, on every change to the given tables (Realtime) and every `pollMs` as a fallback. */
function useLive(channel: string, tables: string[], load: () => Promise<void>, pollMs: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const sb = createClient();
    void load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 400);
    };
    let ch = tables.length ? sb.channel(`${channel}-${Math.random().toString(36).slice(2)}`) : null;
    for (const table of tables) ch = ch!.on("postgres_changes", { event: "*", schema: "public", table }, soon);
    ch?.subscribe();
    const poll = setInterval(() => void load(), pollMs);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      if (ch) void sb.removeChannel(ch);
    };
  }, [channel, tables.join(), load, pollMs, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Student: open sessions of their own courses that the server lets them see from where they are.
 * The phone's position goes with every ask; away from the building (or with location off) the list is
 * empty, so the alert only ever appears to students in the room.
 */
export function useNearbySessions(studentId?: string) {
  const [sessions, setSessions] = useState<NearSession[]>([]);
  const [location, setLocation] = useState<"unknown" | "on" | "off">("unknown");
  const load = useCallback(async () => {
    if (!studentId || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
    const pos = await locate();
    setLocation(pos ? "on" : "off");
    if (!pos) return setSessions([]);
    const { data, error } = await createClient().rpc("sessions_near_me", {
      p_lat: pos.coords.latitude,
      p_lng: pos.coords.longitude,
      p_accuracy: pos.coords.accuracy,
    });
    if (error) return;
    setSessions(
      ((data ?? []) as Row[]).map((r) => ({
        id: String(r.id),
        courseId: String(r.course_id),
        place: opt(r.place),
        startedAt: String(r.started_at),
        closesAt: String(r.closes_at),
        strict: !!r.strict,
        status: opt(r.status),
        checkedInAt: opt(r.checked_in_at),
      })),
    );
  }, [studentId]);
  useLive("near-attendance", [], load, 15_000, !!studentId);
  return { sessions, location, reload: load };
}

/** Student history: finished sessions of their courses (the database only returns those) and their own records. */
export function useMyAttendance(studentId?: string) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    if (!studentId) return;
    const sb = createClient();
    const [{ data: ss }, { data: rs }] = await Promise.all([
      sb.from("attendance_sessions").select("*").order("started_at", { ascending: false }).limit(2000),
      sb.from("attendance_records").select("*").eq("student_id", studentId).limit(5000),
    ]);
    setSessions(((ss ?? []) as Row[]).map(toSession));
    setRecords(((rs ?? []) as Row[]).map(toRecord));
    setLoaded(true);
  }, [studentId]);
  useLive("my-attendance", ["attendance_records"], load, 60_000, !!studentId);
  return { sessions, records, loaded };
}

/** Professor: all sessions, records and attempts of the given courses. */
export function useCourseAttendance(courseIds: string[]) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [attempts, setAttempts] = useState<CheckinAttempt[]>([]);
  const [rooms, setRooms] = useState<CourseRoom[]>([]);
  const [problem, setProblem] = useState("");
  const [loaded, setLoaded] = useState(false);
  const key = courseIds.join(",");
  const load = useCallback(async () => {
    const ids = key ? key.split(",") : [];
    if (!ids.length) return setLoaded(true);
    const sb = createClient();
    const [{ data: ss }, rm] = await Promise.all([
      sb.from("attendance_sessions").select("*").in("course_id", ids).order("started_at", { ascending: false }).limit(2000),
      att.rooms().then(
        (r) => (setProblem(""), r),
        (e: Error) => (setProblem(e.message), [] as CourseRoom[]),
      ),
    ]);
    const list = ((ss ?? []) as Row[]).map(toSession);
    setSessions(list);
    setRooms(rm);
    if (list.length) {
      const sids = list.map((s) => s.id);
      const live = list.filter((s) => isLive(s)).map((s) => s.id);
      const [{ data: rs }, at] = await Promise.all([
        sb.from("attendance_records").select("*").in("session_id", sids).limit(20000),
        live.length ? sb.from("checkin_attempts").select("*").in("session_id", live).order("at", { ascending: false }).limit(500) : Promise.resolve({ data: [] }),
      ]);
      setRecords(((rs ?? []) as Row[]).map(toRecord));
      setAttempts(((at.data ?? []) as Row[]).map(toAttempt));
    } else {
      setRecords([]);
      setAttempts([]);
    }
    setLoaded(true);
  }, [key]);
  useLive("course-attendance", ["attendance_sessions", "attendance_records"], load, 5_000, !!key);
  useEffect(() => {
    if (!key) setLoaded(true);
  }, [key]);
  return { sessions, records, attempts, rooms, problem, loaded, reload: load };
}

/** Attendance % = (present + late) / (sessions − excused). */
export function rate(sessions: AttendanceSession[], records: AttendanceRecord[], studentId: string) {
  const ids = new Set(sessions.map((s) => s.id));
  const mine = records.filter((r) => r.studentId === studentId && ids.has(r.sessionId));
  const came = mine.filter((r) => r.status === "present" || r.status === "late").length;
  const excused = mine.filter((r) => r.status === "excused").length;
  const counted = sessions.length - excused;
  return { came, excused, counted, pct: counted > 0 ? Math.round((came / counted) * 100) : null };
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: (string | number)[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n");

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString([], { day: "2-digit", month: "short" });
