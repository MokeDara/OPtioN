"use client";
// Notify Students: a professor messages the students of one of their courses — and only them.
// It lands on those students' Calendar & news (marked with the course) and in their inbox.
import { useMemo } from "react";
import { BookOpen, Megaphone, Trash2 } from "lucide-react";
import { AppHeader, Empty, fmtDate, useRequireRole } from "@/components/ui";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/prefs";
import { deleteAnnouncement, professorView } from "@/lib/logic";
import { NotifyForm } from "@/components/notify";

export default function NotifyPage() {
  const user = useRequireRole(["professor", "director", "assistant"]);
  const { school, act } = useStore();
  const t = useT();
  const courses = useMemo(() => (user ? professorView(school, user.professorId).courses : []), [school, user]);
  if (!user) return null;

  const sent = school.announcements.filter((a) => a.courseId && courses.some((c) => c.id === a.courseId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const name = (id?: string) => courses.find((c) => c.id === id)?.name ?? "";

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold">
          <Megaphone className="size-7 text-brand" /> {t("Notify Students")}
        </h1>
        <p className="mt-1 text-sm text-ink/60">{t("Only the students of the course you choose receive it — on their Calendar & news and in their inbox.")}</p>

        {courses.length === 0 ? (
          <div className="mt-6">
            <Empty icon={BookOpen} title={t("No courses yet")} text={t("The DSI team links you to the courses you teach.")} />
          </div>
        ) : (
          <div className="card mt-6 p-6">
            <NotifyForm />
          </div>
        )}

        {sent.length > 0 && (
          <section className="mt-10">
            <h2 className="font-display text-xl font-bold">{t("Sent")}</h2>
            <div className="mt-3 space-y-3">
              {sent.map((a) => (
                <article key={a.id} className="card p-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-xs text-ink/50">
                        <span className="font-semibold text-brand">{name(a.courseId)}</span> · {fmtDate(a.createdAt)}
                      </p>
                    </div>
                    {a.authorId === user.id && (
                      <button
                        className="rounded-lg p-1.5 text-ink/40 hover:bg-paper hover:text-brand"
                        aria-label={t("Remove")}
                        title={t("Remove from Calendar & news")}
                        onClick={() => confirm(t("Remove this message from the students' Calendar & news?")) && act((d) => deleteAnnouncement(d, a.id))}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm text-ink/75">{a.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
