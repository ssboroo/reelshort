import { useEffect, useState, useRef, createContext, useContext } from "react";
import type { User } from "@supabase/supabase-js";
import {
  check,
  db,
  stored,
  save,
  localFilms,
  samples,
  type Film,
  type Episode,
  message,
} from "./lib";
type Progress = Record<string, { seconds: number; updated_at: string }>;
const empty = {
  balance: 0,
  vip_until: "",
  episodes: [] as string[],
  series: [] as string[],
};
export function useRain() {
  const [english, setEn] = useState(stored("en", false)),
    [user, setUser] = useState<User | null>(null),
    [admin, setAdmin] = useState(false),
    [auth, setAuth] = useState(false),
    [wallet, setWallet] = useState(empty);
  const [all, setAll] = useState<Film[]>(db ? [] : samples),
    [saved, setSaved] = useState<string[]>([]),
    [history, setHistory] = useState<Progress>({}),
    [notice, notify] = useState(""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const [page, setPage] = useState("home"),
    [player, watch] = useState<{
      film: Film;
      ep?: Episode;
      reels?: boolean;
    } | null>(null);
  const version = useRef(0),
    profile = useRef(0);
  const t = (mn: string, en: string) => (english ? en : mn);
  function language() {
    save("en", !english);
    setEn(!english);
  }
  function go(p: string) {
    watch(null);
    setPage(p);
    window.scrollTo(0, 0);
  }
  const films = all
    .filter((f) => f.published)
    .map((f) => ({ ...f, episodes: f.episodes.filter((e) => e.published) }));
  async function reload() {
    const v = ++version.current;
    setError("");
    try {
      const data: Film[] = db
        ? check(
            await db
              .from("series")
              .select("*,episodes(*)")
              .order("created_at", { ascending: false })
              .order("number", { referencedTable: "episodes" }),
          )
        : [...(await localFilms()), ...samples];
      if (v === version.current) setAll(data);
    } catch (e) {
      if (v === version.current) setError(message(e));
    } finally {
      if (v === version.current) setBusy(false);
    }
  }
  async function account() {
    const v = ++profile.current;
    if (!user || !db) {
      setHistory(stored<Progress>("history", {}));
      setSaved(stored<string[]>("saved", []));
      setAdmin(false);
      setWallet(empty);
      return;
    }
    try {
      const [s, p, a, w, u, b] = await Promise.all([
        db.from("watchlist").select("series_id"),
        db.from("progress").select("*"),
        db.rpc("is_admin"),
        db.from("wallets").select("*").maybeSingle(),
        db.from("unlocks").select("episode_id"),
        db.from("series_passes").select("series_id"),
      ]);
      if (v !== profile.current) return;
      setAdmin(!!check(a));
      setSaved(check(s).map((x) => x.series_id));
      setHistory(Object.fromEntries(check(p).map((x) => [x.episode_id, x])));
      setWallet({
        ...empty,
        ...check(w),
        episodes: check(u).map((x) => x.episode_id),
        series: check(b).map((x) => x.series_id),
      });
    } catch (e) {
      notify(message(e));
    }
  }
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((event, s) => {
      setUser(s?.user || null);
      if (s) setAuth(false);
      if (event === "SIGNED_OUT") {
        watch(null);
        setPage("home");
        setAll([]);
        setAdmin(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    setHistory({});
    setSaved([]);
    setWallet(empty);
    setAdmin(false);
    void account();
    void reload();
  }, [user?.id]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => notify(""), 4800);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  async function mark(f: Film) {
    const has = saved.includes(f.id),
      next = has ? saved.filter((x) => x !== f.id) : [...saved, f.id];
    try {
      if (user && db)
        check(
          has
            ? await db
                .from("watchlist")
                .delete()
                .eq("user_id", user.id)
                .eq("series_id", f.id)
            : await db
                .from("watchlist")
                .insert({ user_id: user.id, series_id: f.id }),
        );
      else save("saved", next);
      setSaved(next);
      notify(
        has
          ? t("Сангаас хаслаа", "Removed")
          : t("Миний санд хадгаллаа", "Saved"),
      );
    } catch (e) {
      notify(message(e));
    }
  }
  function progress(ep: Episode, seconds: number) {
    if (!isFinite(seconds) || seconds < 0.5) return;
    const entry = {
      seconds: Math.floor(seconds),
      updated_at: new Date().toISOString(),
    };
    setHistory((h) => {
      const next = { ...h, [ep.id]: entry };
      if (!user) save("history", next);
      return next;
    });
    if (user && db)
      void db
        .from("progress")
        .upsert(
          { ...entry, user_id: user.id, episode_id: ep.id },
          { onConflict: "user_id,episode_id" },
        )
        .then((r) => {
          if (r.error) notify(r.error.message);
        });
  }
  function last(f: Film) {
    return f.episodes
      .filter((e) => history[e.id])
      .sort((a, b) =>
        history[b.id].updated_at.localeCompare(history[a.id].updated_at),
      )[0];
  }
  function allowed(e: Episode) {
    return (
      !e.coins ||
      admin ||
      Date.parse(wallet.vip_until) > Date.now() ||
      wallet.episodes.includes(e.id) ||
      wallet.series.includes(e.series_id)
    );
  }
  return {
    user,
    admin,
    wallet,
    auth,
    setAuth,
    saved,
    history,
    mark,
    progress,
    last,
    allowed,
    notice,
    notify,
    page,
    go,
    player,
    watch,
    films,
    all,
    busy,
    error,
    account,
    reload,
    t,
    language,
    english,
  };
}
export const Rain = createContext<ReturnType<typeof useRain>>(null!);
export const useApp = () => useContext(Rain);
