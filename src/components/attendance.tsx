"use client";
// Student side of attendance. The server decides who sees a session: a student of that course whose phone
// is in the building's radius. Two layouts share one check-in flow:
//   • LiveClassAlert   — a band under the header on every page while a session is open nearby
//   • StudentCheckIn   — the big round button on the Attendance page (like the prototype)
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CalendarClock, CheckCircle2, KeyRound, Loader2, MapPin, MapPinOff, ShieldAlert } from "lucide-react";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { att, fmtTime, slotLabel, useNearbySessions, type CheckInResult, type NearSession, type NextClass } from "@/lib/attendance";
import type { User } from "@/lib/types";

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const openOrDone = (s: NearSession, now: number) => new Date(s.closesAt).getTime() > now || !!s.status;

export function LiveClassAlert({ user }: { user: User }) {
  const path = usePathname();
  const onPage = path === "/attendance"; // the page has its own big button
  const { sessions, reload } = useNearbySessions(user.role === "student" && !onPage ? user.id : undefined);
  const now = useNow(5_000);
  const live = sessions.filter((s) => openOrDone(s, now));
  if (user.role !== "student" || onPage || live.length === 0) return null;
  return (
    <div className="border-b border-violet-200 bg-gradient-to-r from-violet-50 via-white to-violet-50 text-ink dark:from-violet-950 dark:via-paper dark:to-violet-950">
      <div className="mx-auto max-w-6xl space-y-3 px-5 py-4">
        {live.map((s) => (
          <CheckIn key={s.id} session={s} now={now} onDone={reload} variant="band" />
        ))}
      </div>
    </div>
  );
}

/** Attendance page, student: next class, a big clock, and the round button (grey until a class is open near you). */
export function StudentCheckIn({ user }: { user: User }) {
  const { school } = useStore();
  const t = useT();
  const { sessions, location, reload } = useNearbySessions(user.id);
  const [next, setNext] = useState<NextClass | null>(null);
  const now = useNow(1_000);
  useEffect(() => {
    att.nextClass().then(setNext).catch(() => setNext(null));
  }, []);
  const live = sessions.filter((s) => openOrDone(s, now));
  const nextName = next && school.courses.find((c) => c.id === next.courseId)?.name;
  const clock = new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="card flex flex-col items-center overflow-hidden px-6 pb-10 pt-6 text-center">
      <div className="w-full rounded-2xl bg-brand-soft px-5 py-4 text-left">
        <p className="font-display text-lg font-bold">{t("Attendance")}</p>
        <p className="mt-1 text-sm text-ink/65">
          {next && nextName ? (
            <>
              {next.isNow ? t("On now") : `${t("Next class")}: ${t(slotLabel(next).split(" ")[0])} ${slotLabel(next).split(" ")[1] ?? ""}`} · {nextName}
              {next.place && <span className="block text-xs text-ink/50">{next.place}</span>}
            </>
          ) : (
            t("No classes on your timetable yet.")
          )}
        </p>
      </div>

      <p className="mt-6 font-display text-6xl font-bold tabular-nums tracking-tight">{clock}</p>

      <div className="mt-8 w-full space-y-8">
        {live.length > 0 ? (
          live.map((s) => <CheckIn key={s.id} session={s} now={now} onDone={reload} variant="big" />)
        ) : (
          <div className="flex flex-col items-center">
            <div className="att-btn grey big" aria-disabled>
              {location === "off" ? (
                <>
                  <MapPinOff className="size-7" />
                  <span>{t("Location is off")}</span>
                  <span className="att-sub">{t("Allow it to check in")}</span>
                </>
              ) : next?.isNow ? (
                <>
                  <CalendarClock className="size-7" />
                  <span>{t("Waiting for the professor")}</span>
                  <span className="att-sub">{t("The button turns purple when the class starts")}</span>
                </>
              ) : (
                <>
                  <span>{t("No class right now")}</span>
                  {next && <span className="att-sub">{t("Next")}: {t(slotLabel(next).split(" ")[0])} {slotLabel(next).split(" ")[1]}</span>}
                </>
              )}
            </div>
            {location === "unknown" && <p className="mt-4 text-xs text-ink/45">{t("Checking your location…")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function CheckIn({ session: s, now, onDone, variant }: { session: NearSession; now: number; onDone: () => Promise<void>; variant: "band" | "big" }) {
  const { school } = useStore();
  const t = useT();
  const course = school.courses.find((c) => c.id === s.courseId);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CheckInResult | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const left = Math.max(0, Math.ceil((new Date(s.closesAt).getTime() - now) / 60_000));
  const status = s.status ?? (res?.result === "present" || res?.result === "late" ? res.result : res?.status);
  const needCode = !status && (res?.result === "code" || s.strict);
  const big = variant === "big";

  const go = async (withCode?: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await att.checkIn(s.id, withCode);
      setRes(r);
      if (r.result === "code" && withCode) setCode("");
      await onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tone = status === "present" || status === "excused" ? "ok" : status === "late" ? "late" : res?.result === "rejected" ? "grey" : "";
  const button = needCode ? (
    <form
      className={`flex items-center gap-2 ${big ? "justify-center" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim().length >= 6) void go(code);
      }}
    >
      <input
        className={`input text-center font-mono uppercase tracking-[0.3em] ${big ? "w-48 text-2xl" : "w-36 text-lg"}`}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
        placeholder="CODE"
        autoComplete="off"
        autoFocus
        aria-label={t("Code on the screen")}
      />
      <button className={`att-btn small ${code.length < 6 ? "opacity-60" : ""}`} disabled={busy || code.length < 6}>
        {busy ? <Loader2 className="size-5 animate-spin" /> : t("Send")}
      </button>
    </form>
  ) : (
    <button className={`att-btn ${big ? "big" : ""} ${tone}`} disabled={busy || !!status || res?.result === "rejected"} onClick={() => void go()}>
      {busy ? (
        <>
          <Loader2 className="size-7 animate-spin" />
          <span className="att-sub">{t("Checking your location…")}</span>
        </>
      ) : status ? (
        <>
          <CheckCircle2 className="size-7" />
          <span>{status === "late" ? t("Checked in · late") : status === "excused" ? t("Excused") : t("You're in")}</span>
          {s.checkedInAt && <span className="att-sub">{fmtTime(s.checkedInAt)}</span>}
        </>
      ) : res?.result === "rejected" ? (
        <>
          <span>{t("Not checked in")}</span>
          <span className="att-sub">{t("Ask your professor")}</span>
        </>
      ) : (
        <>
          <MapPin className="size-7" />
          <span>{t("Check in")}</span>
          <span className="att-sub">{big ? `${t("closes in")} ${left} min` : t("One tap")}</span>
        </>
      )}
    </button>
  );

  const message = (
    <>
      {res?.reason && !status && (
        <p className={`mt-1.5 flex items-start gap-1.5 text-sm ${big ? "justify-center" : ""} ${res.result === "rejected" ? "text-red-700" : "text-violet-800 dark:text-violet-300"}`}>
          {res.result === "rejected" ? <ShieldAlert className="mt-0.5 size-4 shrink-0" /> : <KeyRound className="mt-0.5 size-4 shrink-0" />}
          {t(res.reason)}
        </p>
      )}
      {error && <p className="mt-1.5 text-sm text-red-700">{error}</p>}
    </>
  );

  if (big)
    return (
      <div className="flex flex-col items-center">
        <p className="mb-5 text-sm text-ink/60">
          <b className="text-ink">{course?.name ?? t("Your class")}</b>
          {s.place ? ` · ${s.place}` : ""}
        </p>
        {button}
        <div className="mt-4 max-w-sm">{message}</div>
      </div>
    );

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-violet-700">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-violet-500 opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-violet-600" />
          </span>
          {t("Class in session")}
        </p>
        <p className="truncate font-display text-lg font-bold">{course?.name ?? t("Your class")}</p>
        <p className="text-xs text-ink/55">
          {t("Started")} {fmtTime(s.startedAt)}
          {s.place ? ` · ${s.place}` : ""} · {status ? t("You're checked in") : `${t("Check-in closes in")} ${left} min`}
        </p>
        {message}
      </div>
      {button}
    </div>
  );
}
