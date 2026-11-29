"use client";
// Rooms and the weekly timetable. The DSI team fills them in the portal (Courses → Rooms & timetable);
// everyone signed in can read them. Building outlines (zones) are loaded in the backend (supabase/campus.sql)
// and only their names reach the portal, to pick a room's building.
import { useCallback, useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { friendly } from "./supabase/data";

export interface Room {
  id: string;
  name: string;
  zoneId: string;
  campus: string;
}
export interface Slot {
  id: string;
  courseId: string;
  weekday: number; // 1 = Monday … 7 = Sunday
  starts: string; // "14:00"
  ends: string;
  roomId: string;
}
export interface Building {
  id: string;
  name: string;
  label?: string;
  campus: string;
}

export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const DAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hhmm = (t: unknown) => String(t ?? "").slice(0, 5);

type Row = Record<string, unknown>;

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(friendly(e.message));
};

/** Rooms, slots (all, or only for the given courses) and — for the DSI team — building names. */
export function useTimetable(courseIds?: string[]) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const key = courseIds?.join(",");

  const load = useCallback(async () => {
    const sb = createClient();
    let q = sb.from("timetable").select("*").order("weekday").order("starts");
    if (key !== undefined) q = q.in("course_id", key ? key.split(",") : ["-"]);
    const [r, t, z] = await Promise.all([sb.from("rooms").select("*").order("name"), q, sb.from("zones").select("id, name, label, campus").order("name")]);
    if (r.error || t.error) {
      setError(friendly((r.error ?? t.error)!.message));
      setLoaded(true);
      return;
    }
    setError("");
    setRooms(((r.data ?? []) as Row[]).map((x) => ({ id: String(x.id), name: String(x.name), zoneId: String(x.zone_id), campus: String(x.campus) })));
    setSlots(
      ((t.data ?? []) as Row[]).map((x) => ({
        id: String(x.id), courseId: String(x.course_id), weekday: Number(x.weekday), starts: hhmm(x.starts), ends: hhmm(x.ends), roomId: String(x.room_id),
      })),
    );
    setBuildings(((z.data ?? []) as Row[]).map((x) => ({ id: String(x.id), name: String(x.name), label: (x.label as string) ?? undefined, campus: String(x.campus) })));
    setLoaded(true);
  }, [key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { rooms, slots, buildings, loaded, error, reload: load };
}

export const timetable = {
  addRoom: async (name: string, zoneId: string, campus: string) => {
    const { error } = await createClient().from("rooms").insert({ name: name.trim(), zone_id: zoneId, campus });
    if (error?.code === "23505") throw new Error(`There is already a room called ${name.trim()}.`);
    fail(error);
  },
  deleteRoom: async (id: string) => {
    const { error } = await createClient().from("rooms").delete().eq("id", id);
    if (error?.code === "23503") throw new Error("This room is on the timetable. Remove its classes first.");
    fail(error);
  },
  addSlot: async (s: Omit<Slot, "id">) => {
    if (!s.roomId) throw new Error("Choose a room.");
    if (!s.starts || !s.ends || s.ends <= s.starts) throw new Error("The class must end after it starts.");
    const { error } = await createClient().from("timetable").insert({ course_id: s.courseId, weekday: s.weekday, starts: s.starts, ends: s.ends, room_id: s.roomId });
    if (error?.code === "23505") throw new Error("This course already has a class starting then on that day.");
    fail(error);
  },
  deleteSlot: async (id: string) => fail((await createClient().from("timetable").delete().eq("id", id)).error),
};

/** "Tue 14:00–16:00 · A1.04" */
export const slotText = (s: Slot, rooms: Room[]) => `${DAY_SHORT[s.weekday]} ${s.starts}–${s.ends}${rooms.find((r) => r.id === s.roomId) ? ` · ${rooms.find((r) => r.id === s.roomId)!.name}` : ""}`;
