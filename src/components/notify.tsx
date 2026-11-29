"use client";
// Notify Students: a professor writes to the students of one of their courses — all of them, only the
// enrolled ones, or only those waiting on a seat request. A floating window on a computer; its own page on a phone.
import { useEffect, useMemo, useState } from "react";
import { Megaphone, Send, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { messageRecipients, postCourseMessage, professorView, type MessageAudience } from "@/lib/logic";

export function NotifyForm({ onCancel, onSent, initialCourse }: { onCancel?: () => void; onSent?: () => void; initialCourse?: string }) {
  const { school, user, act } = useStore();
  const t = useT();
  const courses = useMemo(() => (user ? professorView(school, user.professorId).courses : []), [school, user]);
  const [courseId, setCourseId] = useState(initialCourse ?? "");
  const [audience, setAudience] = useState<MessageAudience>("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  useEffect(() => {
    if (!courses.some((c) => c.id === courseId)) setCourseId(courses[0]?.id ?? "");
  }, [courses, courseId]);
  const course = courses.find((c) => c.id === courseId);
  const prog = course && school.programmes.find((p) => p.id === course.programmeId);
  const count = (a: MessageAudience) => (course ? messageRecipients(school, course.id, a).length : 0);
  if (!courses.length) return <p className="text-sm text-ink/55">{t("The DSI team links you to the courses you teach.")}</p>;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (course && act((d, n, me) => postCourseMessage(d, me, course.id, title, body, n, audience))) {
          setTitle("");
          setBody("");
          onSent?.();
        }
      }}
    >
      {courses.length > 1 && (
        <label className="block">
          <span className="label">{t("Course")}</span>
          <select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {school.programmes.find((p) => p.id === c.programmeId)?.short} · {t("Year")} {c.year}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block">
        <span className="label">{t("Recipients")}</span>
        <select className="input" value={audience} onChange={(e) => setAudience(e.target.value as MessageAudience)}>
          <option value="all">{t("All course applicants")} ({count("all")})</option>
          <option value="enrolled">{t("Enrolled students only")} ({count("enrolled")})</option>
          <option value="pending">{t("Pending seat requests")} ({count("pending")})</option>
        </select>
        {audience === "pending" && <span className="mt-1 block text-xs text-ink/50">{t("Sent to their inbox only — it isn't posted on Calendar & news.")}</span>}
      </label>
      <label className="block">
        <span className="label">{t("Subject")}</span>
        <input className="input" placeholder={t("e.g. First seminar schedule & room info")} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
      </label>
      <label className="block">
        <span className="label">{t("Message")}</span>
        <textarea className="input min-h-28" placeholder={`${t("Write your announcement to")} ${prog?.short ?? ""} ${t("students…")}`} value={body} onChange={(e) => setBody(e.target.value)} required />
      </label>
      <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
        {onCancel && (
          <button type="button" className="px-2 text-sm font-semibold text-ink/65 hover:text-ink" onClick={onCancel}>
            {t("Cancel")}
          </button>
        )}
        <button className="btn-brand py-2 text-sm" disabled={count(audience) === 0} title={count(audience) === 0 ? t("Nobody to send to yet.") : ""}>
          <Send className="size-4" /> {t("Send Notification")}
        </button>
      </div>
    </form>
  );
}

/** The floating window (computer). */
export function NotifyDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="card w-full max-w-md overflow-hidden shadow-2xl" role="dialog" aria-modal aria-label={t("Notify Students")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Megaphone className="size-4 text-brand" />
          <h2 className="flex-1 font-display font-bold">{t("Notify Students")}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-ink/45 hover:bg-paper hover:text-ink" aria-label={t("Close")}>
            <X className="size-4" />
          </button>
        </div>
        <div className="p-5">
          <NotifyForm onCancel={onClose} onSent={onClose} />
        </div>
      </div>
    </div>
  );
}
