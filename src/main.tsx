import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense } from "react";
import {
  Play,
  Search,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Film as FilmIcon,
  Clapperboard,
  Crown,
  UserRound,
  House,
  Plus,
  X,
  Check,
  Globe,
  LogOut,
  LayoutGrid,
  Layers,
  MonitorPlay,
  Wallet,
  Settings2,
} from "lucide-react";
import { db, type Film } from "./lib";
import { useApp, Rain, useRain } from "./useRain";
import { Auth } from "./Auth";
import { Player } from "./Player";
import "./style.css";
const Studio = lazy(() => import("./Studio")),
  Manage = lazy(() => import("./Manage")),
  Shop = lazy(() => import("./Shop"));

function Top() {
  const { user, admin, go, page, t, setAuth, language, english, films, watch } =
    useApp();
  const [menu, set] = useState(false);
  const items: [string, string, typeof House][] = [
    ["home", t("Нүүр", "Home"), House],
    ["catalog", t("Кино сан", "Explore"), LayoutGrid],
    ["reels", "Reels", Clapperboard],
    ["saved", t("Миний сан", "My list"), Bookmark],
    ["studio", t("Студи", "Studio"), MonitorPlay],
  ];
  function move(key: string) {
    set(false);
    if (key === "reels") {
      const film = films.find((f) => f.episodes.length);
      if (film) watch({ film, ep: film.episodes[0], reels: true });
      else go("catalog");
    } else go(key);
  }
  const links = items.map(([key, label, Icon]) => (
    <button
      key={key}
      className={page === key ? "active" : ""}
      onClick={() => move(key)}
    >
      <Icon size={19} />
      {label}
    </button>
  ));
  return (
    <>
      <header>
        <div className="wrap top">
          <button className="brand" onClick={() => move("home")}>
            <img width="37" src="/icon.svg" alt="" />
            <span>
              Rainy<span>Reel</span>
              <em>MOVIE</em>
            </span>
          </button>
          <nav>{links}</nav>
          <div className="actions">
            <button
              className="square"
              title={t("Хайх", "Search")}
              onClick={() => {
                move("catalog");
                setTimeout(() => document.querySelector("input")?.focus(), 100);
              }}
            >
              <Search size={21} />
            </button>
            <button className="vip" onClick={() => move("shop")}>
              <Crown size={16} />
              VIP
            </button>
            <button
              aria-label={t("Хувийн цэс", "Profile")}
              className="profile"
              onClick={() => set(!menu)}
            >
              <UserRound size={19} />
              <ChevronDown size={14} />
            </button>
          </div>
          {menu && (
            <>
              <button
                className="scrim"
                aria-label="Close"
                onClick={() => set(false)}
              />
              <div className="menu">
                <small>
                  {user?.email || user?.phone || t("Зочин", "Guest")}
                </small>
                <button onClick={() => move("shop")}>
                  <Wallet />
                  {t("Хэтэвч ба VIP", "Wallet & VIP")}
                </button>
                <button onClick={() => move("creator")}>
                  <Plus />
                  {t("Кино нэмэх", "Upload")}
                </button>
                {(admin || !db) && (
                  <button onClick={() => move("admin")}>
                    <Settings2 />
                    {t("Удирдлага", "Manage")}
                  </button>
                )}
                <button onClick={language}>
                  <Globe />
                  {english ? "Монгол" : "English"}
                </button>
                {db &&
                  (user ? (
                    <button
                      onClick={() => {
                        set(false);
                        void db?.auth.signOut();
                      }}
                    >
                      <LogOut />
                      {t("Гарах", "Sign out")}
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        set(false);
                        setAuth(true);
                      }}
                    >
                      <UserRound />
                      {t("Нэвтрэх", "Sign in")}
                    </button>
                  ))}
              </div>
            </>
          )}
        </div>
      </header>
      <div className="mobile-nav">{links}</div>
    </>
  );
}

function Hero() {
  const { films, t, mark, saved, watch, last } = useApp();
  const [idx, set] = useState(0);
  const items = [...films]
    .sort((a, b) => Number(b.featured) - Number(a.featured))
    .slice(0, 6);
  const n = idx % items.length,
    film = items[n];
  if (!film) return null;
  const own = saved.includes(film.id),
    ep = last(film);
  return (
    <section className="hero">
      <img key={film.id} className="cover" src={film.poster_url} alt="" />
      <div className="wrap hero-content">
        <div className="kicker">
          <i />
          {film.sample
            ? "RAINY ORIGINAL"
            : t("ОНЦЛОХ ЦУВРАЛ", "FEATURED SERIES")}
        </div>
        <h1 className={film.title.length > 22 ? "long" : ""}>{film.title}</h1>
        <div className="facts">
          <span>{film.genre}</span>
          <i />
          {film.episodes.length || film.episode_count || 0}{" "}
          {t("анги", "episodes")}
          <i />
          {film.sample ? t("Танилцуулга", "Preview") : t("Цуврал", "Series")}
          {film.episodes.some((e) => e.captions) && <b>CC</b>}
        </div>
        <p>{film.description}</p>
        <div className="row">
          <button className="primary" onClick={() => watch({ film, ep })}>
            <Play size={18} fill="currentColor" />
            {ep ? t("Үргэлжлүүлэх", "Resume") : t("Одоо үзэх", "Play now")}
          </button>
          <button className="secondary" onClick={() => void mark(film)}>
            {own ? <Check size={20} /> : <Plus size={20} />}
            {own ? t("Хадгалсан", "Saved") : t("Миний сан", "My list")}
          </button>
        </div>
        {items.length > 1 && (
          <div className="slider">
            <div>
              {items.map((f, i) => (
                <button
                  key={f.id}
                  aria-label={f.title}
                  onClick={() => set(i)}
                  className={i === n ? "on" : ""}
                />
              ))}
            </div>
            <div>
              <button
                className="circle"
                aria-label="Previous"
                onClick={() => set((n + items.length - 1) % items.length)}
              >
                <ChevronLeft />
              </button>
              <button
                className="circle"
                aria-label="Next"
                onClick={() => set((n + 1) % items.length)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
function Cards({
  films,
  strip = false,
  resume = false,
}: {
  films: Film[];
  strip?: boolean;
  resume?: boolean;
}) {
  const { saved, mark, watch, last, t, history } = useApp();
  return (
    <div className={"cards " + (strip ? "strip" : "")}>
      {films.map((f) => {
        const ep = last(f),
          count = f.episodes.length || f.episode_count;
        return (
          <article key={f.id}>
            <button className="card" onClick={() => watch({ film: f, ep })}>
              <div className="poster">
                <img loading="lazy" src={f.poster_url} alt="" />
                {count ? (
                  <span className="badge">
                    <Layers size={12} />
                    {count} {t("анги", "eps")}
                  </span>
                ) : null}
                <span className="hoverplay">
                  <Play fill="white" />
                </span>
                {resume && ep && (
                  <span className="resume">
                    {ep.number}
                    {t("-р анги", " · Ep")} · {history[ep.id].seconds}
                    {t(" сек", "s")}
                  </span>
                )}
              </div>
              <strong>{f.title}</strong>
              <small>
                {f.genre}
                {f.sample ? " · " + t("Танилцуулга", "Preview") : ""}
              </small>
            </button>
            <button
              className="save"
              aria-label={t("Хадгалах", "Save") + " " + f.title}
              onClick={() => void mark(f)}
            >
              {saved.includes(f.id) ? (
                <BookmarkCheck size={17} fill="#fa4562" />
              ) : (
                <Bookmark size={17} />
              )}
            </button>
          </article>
        );
      })}
    </div>
  );
}
function Browse() {
  const { films, t, go, page, saved, last, history } = useApp();
  const [q, query] = useState(""),
    [g, genre] = useState(""),
    [az, sort] = useState(false);
  const resume = films
    .filter((f) => last(f))
    .sort((a, b) =>
      history[last(b).id].updated_at.localeCompare(
        history[last(a).id].updated_at,
      ),
    );
  const filtered = films.filter(
    (f) =>
      (page !== "saved" || saved.includes(f.id)) &&
      (!g || g === f.genre) &&
      [f.title, f.genre, f.description]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  if (az) filtered.sort((a, b) => a.title.localeCompare(b.title, "mn"));
  const again = resume.length > 0 && (
    <>
      <h2>{t("Үргэлжлүүлэн үзэх", "Continue watching")}</h2>
      <Cards films={resume} strip resume />
    </>
  );
  if (page === "home" && films.length)
    return (
      <>
        <Hero />
        <main className="wrap shelf">
          {again}
          <div className="between">
            <h2>{t("Онцлох цувралууд", "Featured series")}</h2>
            <button className="more" onClick={() => go("catalog")}>
              {t("Бүгдийг үзэх", "See all")}
              <ChevronRight size={17} />
            </button>
          </div>
          <Cards films={[...films.slice(1, 6), films[0]]} strip />
        </main>
      </>
    );
  return (
    <main className="wrap section">
      <div className="between">
        <h2>
          {page === "saved"
            ? t("Миний сан", "My list")
            : t("Кино сан", "Explore")}
        </h2>
        <button className="secondary small" onClick={() => sort(!az)}>
          {az ? t("А → Я", "A → Z") : t("Шинэ эхэнд", "Newest")}
        </button>
      </div>
      <div className="search">
        <Search size={19} />
        <input
          aria-label="Search"
          type="search"
          placeholder={t(
            "Киноны нэр, төрөл, тайлбараар хайх",
            "Search by title, genre or description",
          )}
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      </div>
      <div className="tabs">
        {["", ...new Set(films.map((f) => f.genre))].map((k) => (
          <button
            className={g === k ? "chosen" : ""}
            key={k}
            onClick={() => genre(k)}
          >
            {k || t("Бүгд", "All")}
          </button>
        ))}
      </div>
      {filtered.length ? (
        <Cards films={filtered} />
      ) : (
        <div className="empty">
          <FilmIcon />
          <h3>
            {page === "saved"
              ? t("Хадгалсан кино олдсонгүй", "No saved movies")
              : t("Кино олдсонгүй", "No movies found")}
          </h3>
          <button
            className="secondary"
            onClick={() => {
              genre("");
              query("");
              go(films.length ? "catalog" : "creator");
            }}
          >
            {films.length
              ? t("Бүх кино", "Browse all")
              : t("Кино нэмэх", "Add film")}
          </button>
        </div>
      )}
      {page === "saved" && again}
    </main>
  );
}
function App() {
  const value = useRain(),
    {
      notice,
      notify,
      page,
      auth,
      setAuth,
      player,
      watch,
      go,
      busy,
      error,
      reload,
      t,
    } = value;
  useEffect(() => {
    document.documentElement.lang = value.english ? "en" : "mn";
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        watch(null);
        setAuth(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [value.english]);
  return (
    <Rain.Provider value={value}>
      <Top />
      {error && (
        <div className="error">
          {error}{" "}
          <button onClick={() => void reload()}>
            {t("Дахин ачаалах", "Retry")}
          </button>
        </div>
      )}
      <Suspense fallback={<div className="empty">…</div>}>
        {page === "studio" ? (
          <Studio />
        ) : page === "creator" || page === "admin" ? (
          <Manage key={page} />
        ) : page === "shop" ? (
          <Shop />
        ) : busy ? (
          <div className="empty">…</div>
        ) : (
          <Browse key={page} />
        )}
      </Suspense>
      <footer className="wrap between">
        <small>
          © Rainy Reel Movie · 2.0{" "}
          {!db && " · " + t("Төхөөрөмжийн горим", "Local mode")}
        </small>
        <button onClick={() => go("creator")}>
          {t("Кино нэмэх", "Upload")}
        </button>
        <button onClick={value.language}>
          {value.english ? "Монгол" : "English"}
        </button>
      </footer>
      {player && <Player />}
      {auth && <Auth close={() => setAuth(false)} />}
      {notice && (
        <button className="toast" role="status" onClick={() => notify("")}>
          {notice}
          <X size={18} />
        </button>
      )}
    </Rain.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (
  location.protocol !== "file:" &&
  "serviceWorker" in navigator &&
  import.meta.env.PROD
)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
if (location.host === "127.0.0.1:41739") {
  const keepAlive = () =>
    void fetch("/_rainy", { cache: "no-store" }).catch(() => {});
  keepAlive();
  window.setInterval(keepAlive, 30000);
}
