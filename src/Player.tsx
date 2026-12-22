import { useEffect, useRef, useState } from "react";
import {
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  LockKeyhole,
  Bookmark,
  BookmarkCheck,
  Play,
} from "lucide-react";
import { api, db, check, message, type Episode } from "./lib";
import { HlsVideo } from "./RsPlayer";
import { LiveSubtitles } from "./LiveSubtitles";
import { useApp } from "./useRain";
function Video({ ep, end }: { ep: Episode; end: () => void }) {
  const { history, progress, t, player } = useApp();
  const ref = useRef<HTMLVideoElement>(null),
    time = useRef(0),
    stamp = useRef(0),
    start = useRef(history[ep.id]?.seconds || 0);
  const [src, set] = useState(""),
    [err, error] = useState(""),
    [cc, track] = useState(""),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true,
      object = "",
      cap = "";
    if (ep.captions) {
      cap = URL.createObjectURL(new Blob([ep.captions], { type: "text/vtt" }));
      track(cap);
    }
    if (ep.file) {
      object = URL.createObjectURL(ep.file);
      set(object);
    } else if (ep.video_url) set(ep.video_url);
    else if (ep.media_path)
      void api("play", { id: ep.id })
        .then((x) => {
          if (live) set(x.url);
        })
        .catch((e) => {
          if (live) error(message(e));
        });
    else error(t("Энэ ангид видео нэмээгүй байна.", "No video available."));
    return () => {
      live = false;
      if (cap) URL.revokeObjectURL(cap);
      if (object) URL.revokeObjectURL(object);
      if (time.current > 0) progress(ep, time.current);
    };
  }, [attempt]);
  function record(force = false) {
    if (!ref.current) return;
    time.current = ref.current.currentTime;
    if (force || Date.now() - stamp.current > 10000) {
      stamp.current = Date.now();
      progress(ep, time.current);
    }
  }
  return (
    <div className="screen">
      {err ? (
        <div className="empty">
          {err}
          <button
            className="secondary"
            onClick={() => {
              set("");
              error("");
              retry(attempt + 1);
            }}
          >
            {t("Дахин оролдох", "Retry")}
          </button>
        </div>
      ) : src ? (
        <>
          <HlsVideo
            ref={ref}
            crossOrigin="anonymous"
            src={src}
            autoPlay
            playsInline
            controls
            poster={player?.film.poster_url}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (start.current > 0 && start.current < v.duration - 1)
                v.currentTime = start.current;
            }}
            onTimeUpdate={() => record()}
            onPause={() => record(true)}
            onEnded={() => {
              record(true);
              end();
            }}
            onError={() =>
              error(
                t(
                  "Видео ачаалсангүй. Сүлжээ, формат, CORS тохиргоог шалгана уу.",
                  "Playback failed. Check network, file and CORS.",
                ),
              )
            }
          >
            {cc && (
              <track
                default
                srcLang="mn"
                label="Монгол"
                kind="subtitles"
                src={cc}
              />
            )}
          </HlsVideo>
          {!player?.film.sample && <LiveSubtitles videoRef={ref} />}
        </>
      ) : (
        <span>…</span>
      )}
    </div>
  );
}
export function Player() {
  const {
    player,
    watch,
    films,
    allowed,
    saved,
    mark,
    t,
    notify,
    user,
    setAuth,
    go,
    wallet,
    account,
    history,
  } = useApp();
  const { film, reels } = player!,
    ep = player?.ep || film.episodes[0];
  const [busy, set] = useState(false),
    touch = useRef(0),
    wheel = useRef(0);
  const list = reels ? films.flatMap((f) => f.episodes) : film.episodes;
  const index = list.findIndex((x) => x.id === ep?.id);
  function step(n: number) {
    const next = list[index + n];
    if (!next) return;
    watch({
      film: films.find((f) => f.id === next.series_id)!,
      ep: next,
      reels,
    });
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        step(e.key === "ArrowDown" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  });
  async function unlock(whole = false) {
    if (!user || !db) {
      setAuth(true);
      return;
    }
    set(true);
    try {
      check(await db.rpc("unlock_content", { target: ep.id, whole }));
      await account();
      notify(t("Үзэх эрх нээгдлээ", "Unlocked"));
    } catch (e) {
      notify(message(e));
    } finally {
      set(false);
    }
  }
  const own = saved.includes(film.id);
  return (
    <div
      className={"overlay watch " + (reels ? "reels" : "")}
      role="dialog"
      aria-modal="true"
      aria-label={film.title}
    >
      <button
        className="circle exit"
        aria-label={t("Буцах", "Back")}
        onClick={() => watch(null)}
      >
        <ArrowLeft />
      </button>
      <div
        className="stage"
        onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          const dy = touch.current - e.changedTouches[0].clientY;
          if (Math.abs(dy) > 70) step(dy > 0 ? 1 : -1);
        }}
        onWheel={(e) => {
          if (
            reels &&
            Math.abs(e.deltaY) > 28 &&
            Date.now() > wheel.current + 600
          ) {
            step(Math.sign(e.deltaY));
            wheel.current = Date.now();
          }
        }}
      >
        {!ep ? (
          <div className="empty">
            <h2>{film.title}</h2>
            {film.source_url &&
            /^https:\/\/www\.reelshort\.com\/movie\//.test(film.source_url) ? (
              <a
                className="primary"
                href={film.source_url}
                target="_blank"
                rel="noreferrer"
              >
                {t("Эх сайтаас үзэх", "Watch on source site")} ↗
              </a>
            ) : (
              t("Анги удахгүй нэмэгдэнэ", "Episodes coming soon")
            )}
          </div>
        ) : allowed(ep) ? (
          <Video ep={ep} key={ep.id} end={() => step(1)} />
        ) : (
          <div className="empty paywall">
            <LockKeyhole />
            <h2>{t("Үзэх эрх", "Unlock")}</h2>
            <p>
              {wallet.balance} {t("зоос", "coins")}
            </p>
            {user ? (
              <>
                <button
                  className="primary"
                  disabled={busy || wallet.balance < ep.coins}
                  onClick={() => void unlock()}
                >
                  {t("Нэг анги", "Episode")} · {ep.coins} {t("зоос", "coins")}
                </button>
                <button
                  className="secondary"
                  disabled={busy || wallet.balance < 49}
                  onClick={() => void unlock(true)}
                >
                  {t("Бүтэн цуврал", "Series")} · 49 {t("зоос", "coins")}
                </button>
                <button onClick={() => go("shop")}>
                  {t("Цэнэглэх эсвэл VIP авах", "Top up / VIP")}
                </button>
              </>
            ) : (
              <button className="primary" onClick={() => setAuth(true)}>
                {t("Нэвтрэх", "Sign in")}
              </button>
            )}
          </div>
        )}
        {list.length > 1 && (
          <div className="steps">
            <button
              className="circle"
              aria-label="Previous episode"
              disabled={index <= 0}
              onClick={() => step(-1)}
            >
              <ChevronUp />
            </button>
            <button
              className="circle"
              aria-label="Next episode"
              disabled={index >= list.length - 1}
              onClick={() => step(1)}
            >
              <ChevronDown />
            </button>
          </div>
        )}
      </div>
      <aside>
        <div className="between">
          <div>
            <small>
              {film.sample ? t("ТАНИЛЦУУЛГА", "PREVIEW") : film.genre} ·{" "}
              {ep?.number || 0}/{film.episodes.length}
            </small>
            <h2>{film.title}</h2>
          </div>
          <button
            aria-label="Save"
            className="circle"
            onClick={() => void mark(film)}
          >
            {own ? <BookmarkCheck /> : <Bookmark />}
          </button>
        </div>
        <p>{film.description}</p>
        <div className="episodes">
          {film.episodes.map((e) => (
            <button
              className={ep.id === e.id ? "chosen" : ""}
              key={e.id}
              onClick={() => watch({ film, ep: e, reels })}
            >
              {allowed(e) ? <Play size={15} /> : <LockKeyhole size={15} />}
              {e.number}. {e.title}
              <small>
                {!allowed(e)
                  ? e.coins + " 🪙"
                  : history[e.id]
                    ? history[e.id].seconds + "s"
                    : ""}
              </small>
            </button>
          ))}
        </div>
        {!reels && (
          <div className="suggestions">
            <h3>{t("Дараа үзэх", "Up next")}</h3>
            {films
              .filter((f) => f.id !== film.id)
              .sort(
                (a, b) =>
                  Number(b.genre === film.genre) -
                  Number(a.genre === film.genre),
              )
              .slice(0, 3)
              .map((f) => (
                <button key={f.id} onClick={() => watch({ film: f })}>
                  <img src={f.poster_url} alt="" />
                  {f.title}
                </button>
              ))}
          </div>
        )}
      </aside>
    </div>
  );
}
