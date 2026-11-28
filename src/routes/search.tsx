import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Hash, Play, Search } from "lucide-react";
import { BackButton } from "@/components/vyzun/BackButton";
import { ChatAvatar } from "@/components/vyzun/ChatAvatar";
import { supabase } from "@/integrations/supabase/client";
import { useDebounced } from "@/hooks/use-debounced";

export const Route = createFileRoute("/search")({
  head: () => ({ meta: [
    { title: "Search & Explore — VYZUN" },
    { name: "description", content: "Find people, trending Reels and tags on VYZUN." },
    { property: "og:title", content: "Search & Explore — VYZUN" },
    { property: "og:description", content: "Find people, trending Reels and tags on VYZUN." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SearchPage,
});

/** Strip characters that would act as wildcards or filter syntax. */
const clean = (q: string) => q.trim().replace(/^[@#]/, "").replace(/[%_,()*\\]/g, "").slice(0, 40);

function useTrending() {
  return useQuery({
    queryKey: ["explore-trending"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("reels").select("id,thumbnail_url,cover_path,caption,hashtags,views_count").eq("is_published", true).eq("moderation_state", "approved").eq("visibility", "public").order("views_count", { ascending: false }).limit(30);
      if (error) throw error;
      const paths = (data ?? []).filter(r => !r.thumbnail_url && r.cover_path).map(r => r.cover_path as string);
      const signed: Record<string, string> = {};
      if (paths.length) { const { data: s } = await supabase.storage.from("reel-media").createSignedUrls(paths, 3600); for (const x of s ?? []) if (x.path && x.signedUrl) signed[x.path] = x.signedUrl; }
      const counts: Record<string, number> = {};
      for (const r of data ?? []) for (const t of r.hashtags) { const k = t.replace(/^#/, "").toLowerCase(); counts[k] = (counts[k] ?? 0) + 1; }
      return {
        reels: (data ?? []).map(r => ({ id: r.id, caption: r.caption, thumb: r.thumbnail_url ?? (r.cover_path ? signed[r.cover_path] ?? null : null) })),
        tags: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t),
      };
    },
  });
}

function SearchPage() {
  const [q, setQ] = useState("");
  const term = clean(useDebounced(q, 180));
  const trending = useTrending();
  const results = useQuery({
    queryKey: ["global-search", term], enabled: term.length >= 1, staleTime: 30_000, placeholderData: keepPreviousData,
    queryFn: async () => {
      const like = `%${term}%`;
      const [people, reels] = await Promise.all([
        supabase.from("profiles").select("id,username,display_name,avatar_url").or(`username.ilike.${like},display_name.ilike.${like}`).limit(10),
        supabase.from("reels").select("id,caption,hashtags").eq("is_published", true).eq("moderation_state", "approved").or(`caption.ilike.${like},hashtags.cs.{${term.toLowerCase()}}`).order("created_at", { ascending: false }).limit(10),
      ]);
      if (people.error || reels.error) throw people.error ?? reels.error;
      return { people: people.data ?? [], reels: reels.data ?? [] };
    },
  });
  const d = results.data;

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 pb-28 pt-[max(12px,env(safe-area-inset-top))]">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-background py-3">
        <BackButton />
        <label className="flex flex-1 items-center gap-2 rounded-full border border-glass-border px-4 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search people, Reels, #tags" aria-label="Search" maxLength={40} className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        </label>
      </header>

      {term ? (
        <div className="space-y-2" aria-live="polite">
          {results.isError && <p className="text-sm text-destructive">Search couldn't connect. Try again.</p>}
          {!d && results.isFetching && Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />)}
          {d && !d.people.length && !d.reels.length && <p className="py-10 text-center text-sm text-muted-foreground">No results for “{term}”.</p>}
          {d?.people.map(p => (
            <Link key={p.id} to="/profile" search={{ u: p.username }} className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted">
              <ChatAvatar username={p.username} avatarUrl={p.avatar_url} className="h-11 w-11" />
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">@{p.username}</span><span className="block truncate text-xs text-muted-foreground">{p.display_name}</span></span>
            </Link>
          ))}
          {d?.reels.map(r => (
            <Link key={r.id} to="/reels" search={{ reel: r.id }} className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted">
              <span className="bg-gradient-brand grid h-11 w-11 place-items-center rounded-xl text-primary-foreground"><Play className="h-4 w-4" /></span>
              <span className="line-clamp-2 text-sm">{r.caption || r.hashtags.map(t => `#${t.replace(/^#/, "")}`).join(" ") || "Reel"}</span>
            </Link>
          ))}
        </div>
      ) : (
        <>
          {!!trending.data?.tags.length && <section className="mb-4"><h2 className="mb-2 text-sm font-semibold">Trending tags</h2>
            <div className="flex flex-wrap gap-2">{trending.data.tags.map(t => <button key={t} onClick={() => setQ(`#${t}`)} className="flex items-center gap-1 rounded-full border border-glass-border px-3 py-1.5 text-xs"><Hash className="h-3 w-3" />{t}</button>)}</div></section>}
          <h2 className="mb-2 text-sm font-semibold">Trending Reels</h2>
          <div className="grid grid-cols-3 gap-0.5">
            {trending.isLoading && Array.from({ length: 9 }).map((_, i) => <div key={i} className="aspect-[9/16] animate-pulse bg-muted" />)}
            {trending.data?.reels.map(r => (
              <Link key={r.id} to="/reels" search={{ reel: r.id }} aria-label={r.caption || "Open Reel"} className="relative aspect-[9/16] overflow-hidden bg-muted">
                {r.thumb ? <img src={r.thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <span className="bg-gradient-brand grid h-full place-items-center text-primary-foreground"><Play className="h-5 w-5" /></span>}
              </Link>
            ))}
          </div>
          {trending.isSuccess && !trending.data.reels.length && <p className="py-10 text-center text-sm text-muted-foreground">No trending Reels yet — be the first to post.</p>}
        </>
      )}
    </div>
  );
}
