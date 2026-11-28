import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { BackButton } from "@/components/vyzun/BackButton";
import { notificationsKey, useNotifications } from "@/components/vyzun/NotificationsSheet";
import { useVyzunSession } from "@/hooks/use-vyzun-session";
import { useVyzun } from "@/lib/vyzun-store";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/notifications")({
  head: () => ({ meta: [
    { title: "Activity — VYZUN" },
    { name: "description", content: "Your latest VYZUN activity, live." },
    { property: "og:title", content: "Activity — VYZUN" },
    { property: "og:description", content: "Your latest VYZUN activity, live." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ActivityPage,
});

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function ActivityPage() {
  const { session } = useVyzunSession();
  const { update } = useVyzun();
  const uid = session?.user.id;
  const notes = useNotifications(uid);
  const cache = useQueryClient();
  // Show unread dots on arrival, then mark everything read in the background.
  useEffect(() => {
    if (!uid || !notes.data?.some(n => !n.is_read)) return;
    const t = window.setTimeout(() => {
      cache.setQueryData(notificationsKey(uid), (prev: typeof notes.data) => prev?.map(n => ({ ...n, is_read: true })));
      void supabase.from("notifications").update({ is_read: true }).eq("user_id", uid).eq("is_read", false);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [uid, notes.data, cache]);

  const now = new Date();
  const groups = [
    { label: "Today", items: (notes.data ?? []).filter(n => sameDay(new Date(n.created_at), now)) },
    { label: "Earlier", items: (notes.data ?? []).filter(n => !sameDay(new Date(n.created_at), now)) },
  ].filter(g => g.items.length);

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 pb-28 pt-[max(12px,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3 py-3"><BackButton /><h1 className="font-display text-xl font-semibold">Activity</h1></header>
      {!uid && <button onClick={() => update({ onboarded: false })} className="bg-gradient-brand mt-6 w-full rounded-full py-3 text-sm font-semibold text-primary-foreground">Sign in to see your activity</button>}
      {uid && notes.isLoading && <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div>}
      {uid && notes.isError && <p className="text-sm text-destructive">Activity couldn't load. Pull down or try again.</p>}
      {uid && notes.isSuccess && !groups.length && <div className="flex flex-col items-center gap-2 py-16 text-muted-foreground"><Bell className="h-10 w-10" /><p className="text-sm">You're all caught up.</p></div>}
      {groups.map(g => (
        <section key={g.label} className="mb-5">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</h2>
          <div className="space-y-1">{g.items.map(n => (
            <div key={n.id} className="flex items-start gap-3 rounded-2xl p-3 hover:bg-muted">
              <span className="bg-gradient-brand grid h-10 w-10 shrink-0 place-items-center rounded-full text-primary-foreground"><Bell className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{n.title}</p>{n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}<p className="mt-0.5 text-[11px] text-muted-foreground">{g.label === "Today" ? time(new Date(n.created_at)) : new Date(n.created_at).toLocaleDateString()}</p></div>
              {!n.is_read && <span aria-label="Unread" className="bg-gradient-brand mt-2 h-2.5 w-2.5 shrink-0 rounded-full" />}
            </div>
          ))}</div>
        </section>
      ))}
    </div>
  );
}
