import { useEffect, useState, type FormEvent } from "react";
import { Plus, UploadCloud, ArrowRight, Settings2 } from "lucide-react";
import { useApp } from "./useRain";
import { QuickAdd } from "./QuickAdd";
import { CatalogImport } from "./CatalogImport";
import {
  check,
  localFilms,
  db,
  message,
  vtt,
  api,
  type Film,
  type Episode,
} from "./lib";

type Submission = {
  id: string;
  title: string;
  episode_title: string;
  number: number;
  coins: number;
  state: string;
  description: string;
  poster_url: string;
  series_id?: string;
};
type Stats = {
  users: number;
  views: number;
  income: number;
  orders: number;
  episodes: number;
  pending: number;
};
function Publisher({ done }: { done: () => Promise<void> }) {
  const { user, admin, all, t, notify } = useApp();
  const [busy, setBusy] = useState(false),
    [id, choose] = useState(""),
    [direct, set] = useState(false);
  const series = all.find((f) => f.id === id);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form),
      get = (k: string) => String(data.get(k) || "").trim();
    const file = data.get("media") as File,
      subs = data.get("captions") as File;
    setBusy(true);
    try {
      if (subs?.size > 280000) throw new Error("Хадмал хэт том байна.");
      const captions = subs?.size ? vtt(await subs.text()) : "";
      const art = data.get("art") as File;
      let image = "";
      if (!db && art?.size) {
        if (
          art.size > 4000000 ||
          !["image/jpeg", "image/webp", "image/png"].includes(art.type)
        )
          throw new Error("JPG, PNG, WebP · 4 MB");
        image = await new Promise<string>((ok, no) => {
          const reader = new FileReader();
          reader.onload = () => ok(String(reader.result));
          reader.onerror = () => no(reader.error);
          reader.readAsDataURL(art);
        });
      }
      const title = series?.title || get("title"),
        genre = series?.genre || get("genre"),
        description = series?.description || get("description"),
        poster_url =
          series?.poster_url || image || get("poster") || "/icon.svg";
      const episode_title = get("episode"),
        number = Number(get("number")),
        coins = Number(get("coins"));
      if (!episode_title || !title)
        throw new Error(t("Нэр оруулна уу", "Title required"));
      if (series?.episodes.some((e) => e.number === number))
        throw new Error(
          t("Ангийн дугаар давхардлаа.", "Episode number taken."),
        );
      if (!db) {
        const sid = id || crypto.randomUUID();
        const episode: Episode = {
          id: crypto.randomUUID(),
          number,
          coins: 0,
          series_id: sid,
          title: episode_title,
          published: true,
          file,
          captions,
        };
        await localFilms({
          id: sid,
          title,
          genre,
          poster_url,
          description,
          published: true,
          featured: series?.featured || false,
          created_at: new Date().toISOString(),
          episodes: [...(series?.episodes || []), episode].sort(
            (a, b) => a.number - b.number,
          ),
        });
      } else if (direct && admin && series) {
        check(
          await db
            .from("episodes")
            .insert({
              title: episode_title,
              number,
              series_id: id,
              video_url: get("video"),
              published: true,
              captions,
            }),
        );
      } else {
        if (
          !user ||
          !file?.size ||
          file.size > 104857600 ||
          !["video/mp4", "video/webm"].includes(file.type)
        )
          throw new Error("MP4 / WebM · 100 MB");
        const media_path =
          user.id +
          "/" +
          crypto.randomUUID() +
          (file.type === "video/webm" ? ".webm" : ".mp4");
        check(
          await db.storage
            .from("rainy-private")
            .upload(media_path, file, {
              contentType: "video/mp4",
              upsert: false,
            }),
        );
        check(
          await db
            .from("submissions")
            .insert({
              series_id: id || null,
              title,
              genre,
              description,
              poster_url,
              number,
              coins,
              episode_title,
              media_path,
              captions,
            }),
        );
      }
      form.reset();
      choose("");
      set(false);
      await done();
      notify(
        db && !direct
          ? t("Админд хянуулахаар илгээлээ", "Sent for review")
          : t("Кино санд нэмлээ", "Added to library"),
      );
    } catch (e) {
      notify(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel" onSubmit={(e) => void submit(e)}>
      <h3>
        <UploadCloud /> {t("Анги нэмэх", "Upload episode")}
      </h3>
      <p>
        {db
          ? t(
              "Нийтлэхээс өмнө админ хянана. MP4, WebM файл 100 МБ хүртэл.",
              "MP4, WebM up to 100 MB. Admin approval required.",
            )
          : t(
              "Кино зөвхөн энэ хөтөч дээр хадгалагдана.",
              "Movies are stored only in this browser.",
            )}
      </p>
      <label>
        {t("Цуврал", "Series")}
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            set(false);
          }}
        >
          <option value="">{t("Шинэ цуврал", "New series")}</option>
          {all
            .filter((f) => !f.sample)
            .map((f) => (
              <option value={f.id} key={f.id}>
                {f.title}
              </option>
            ))}
        </select>
      </label>
      {!series && (
        <>
          <div className="pair">
            <label>
              {t("Цувралын нэр", "Series name")}
              <input name="title" maxLength={200} required />
            </label>
            <label>
              {t("Төрөл", "Genre")}
              <select name="genre">
                {[
                  "Драм",
                  "Романтик",
                  "Триллер",
                  "Хөгжим",
                  "Инээдэм",
                  "Адал явдал",
                  "Баримтат",
                  "Бусад",
                ].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            {t("Тайлбар", "Description")}
            <textarea name="description" maxLength={2500} />
          </label>
          <label>
            {t("Постерын холбоос", "Poster URL")}
            <input
              type="url"
              name="poster"
              pattern="https://.*"
              required={!!db}
              placeholder="https://"
            />
          </label>
          {!db && (
            <label>
              {t("Эсвэл зураг сонгох", "Or choose an image")}
              <input
                name="art"
                type="file"
                accept="image/jpeg,image/webp,image/png"
              />
            </label>
          )}
        </>
      )}
      <div className="pair">
        <label>
          {t("Ангийн дугаар", "Number")}
          <input
            key={id}
            type="number"
            name="number"
            min="1"
            max="9999"
            required
            defaultValue={
              1 + Math.max(0, ...(series?.episodes.map((e) => e.number) || []))
            }
          />
        </label>
        <label>
          {t("Ангийн нэр", "Episode title")}
          <input name="episode" maxLength={200} required />
        </label>
      </div>
      {admin && series && (
        <label className="check">
          <input
            type="checkbox"
            checked={direct}
            onChange={(e) => set(e.target.checked)}
          />
          {t(
            "Нээлттэй MP4 эсвэл HLS холбоосоор шууд нийтлэх",
            "Publish public MP4 or HLS link directly",
          )}
        </label>
      )}
      {direct ? (
        <label>
          MP4 / HLS
          <input name="video" type="url" pattern="https://.*" required />
        </label>
      ) : (
        <label>
          {t("Киноны файл", "Video")}
          <input
            name="media"
            type="file"
            accept={db ? "video/mp4,video/webm" : "video/*"}
            required
          />
        </label>
      )}
      {db && !direct && (
        <label>
          {t("Үнэ · зоосоор (0 бол үнэгүй)", "Coins (0 for free)")}
          <input
            type="number"
            name="coins"
            min="0"
            max="5000"
            defaultValue={0}
            required
          />
        </label>
      )}
      <label>
        {t("Хадмал · заавал биш", "Optional subtitles")}
        <input name="captions" type="file" accept=".srt,.vtt" />
      </label>
      <label className="check">
        <input type="checkbox" required />
        {t(
          "Энэ видеог ашиглах эрхтэй.",
          "I have the rights to use this video.",
        )}
      </label>
      <button disabled={busy} className="primary">
        {busy
          ? "…"
          : db && !direct
            ? t("Хянуулах", "Submit")
            : t("Нэмэх", "Add")}
        <ArrowRight size={17} />
      </button>
    </form>
  );
}
export default function Manage() {
  const { admin, user, all, t, notify, setAuth, reload, page, go, history } =
    useApp();
  const [stats, report] = useState<Stats>(),
    [queue, list] = useState<Submission[]>([]),
    [preview, show] = useState(""),
    [busy, run] = useState(false);
  const manage = page === "admin" && (admin || !db);
  async function update() {
    try {
      if (db && user) {
        if (manage) report(check(await db.rpc("rainy_stats")));
        list(
          check(
            await db
              .from("submissions")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(100),
          ),
        );
      }
    } catch (e) {
      notify(message(e));
    }
  }
  async function refresh() {
    await Promise.all([update(), reload()]);
  }
  useEffect(() => {
    void update();
  }, [manage, user]);
  async function action(fn: () => Promise<unknown>) {
    run(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      notify(message(e));
    } finally {
      run(false);
    }
  }
  async function feature(f: Film) {
    if (db)
      check(
        await db
          .from("series")
          .update({ featured: !f.featured })
          .eq("id", f.id),
      );
    else await localFilms({ ...f, featured: !f.featured });
  }
  if (db && !user)
    return (
      <div className="empty">
        <h2>{t("Кино нэмэх", "Upload a movie")}</h2>
        <button className="primary" onClick={() => setAuth(true)}>
          {t("Нэвтрэх", "Sign in")}
        </button>
      </div>
    );
  return (
    <main className="section wrap narrow">
      <div className="between">
        <h2>
          {manage ? t("Удирдлага", "Management") : t("Уран бүтээлч", "Creator")}
        </h2>
        {(admin || !db) && (
          <button
            className="secondary small"
            onClick={() => go(manage ? "creator" : "admin")}
          >
            <Settings2 />
            {manage ? t("Кино нэмэх", "Upload") : t("Удирдлага", "Manage")}
          </button>
        )}
      </div>
      {manage ? (
        <>
          <div className="stats">
            {(stats
              ? [
                  [t("Хэрэглэгч", "Users"), stats.users],
                  [t("Үзсэн анги", "Episode views"), stats.views],
                  [t("Орлого", "Sales"), stats.income + " ₮"],
                  [t("Төлбөр", "Payments"), stats.orders],
                  [t("Нийт анги", "Episodes"), stats.episodes],
                  [t("Хүсэлт", "Pending"), stats.pending],
                ]
              : [
                  [t("Цуврал", "Series"), all.length],
                  [
                    t("Анги", "Episodes"),
                    all.flatMap((f) => f.episodes).length,
                  ],
                  [
                    t("Үзсэн анги", "Episode views"),
                    Object.keys(history).length,
                  ],
                ]
            ).map(([label, n]) => (
              <div key={label} className="panel">
                <small>{label}</small>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <p>
            {t(
              "Үзэлт нь түүхэнд хадгалсан хэрэглэгч, ангийн хосын тоо.",
              "Views count distinct viewer and episode pairs in history.",
            )}
          </p>
        </>
      ) : (
        <Publisher done={refresh} />
      )}
      {db && (
        <section className="panel">
          <h3>
            {manage
              ? t("Нийтлэх хүсэлтүүд", "Review queue")
              : t("Миний хүсэлтүүд", "My submissions")}
          </h3>
          {queue.length === 0 && (
            <small>{t("Одоогоор хүсэлт алга.", "No submissions yet.")}</small>
          )}
          {queue.map((s) => (
            <div key={s.id} className="line">
              <strong>
                {s.title} · {s.number}. {s.episode_title}
              </strong>
              <p>{s.description}</p>
              <small>
                {s.state} · {s.coins} {t("зоос", "coins")}
              </small>
              {manage && s.state === "pending" && (
                <div className="row">
                  <a href={s.poster_url} target="_blank" rel="noreferrer">
                    Постер ↗
                  </a>
                  <button
                    className="secondary"
                    onClick={() =>
                      void api("play", { id: s.id, review: true })
                        .then((v) => show(v.url))
                        .catch((e) => notify(message(e)))
                    }
                  >
                    Үзэх
                  </button>
                  {[true, false].map((accept) => (
                    <button
                      className={accept ? "primary" : "secondary"}
                      disabled={busy}
                      key={String(accept)}
                      onClick={() => {
                        if (
                          confirm(
                            s.title +
                              " · " +
                              (accept ? "Нийтлэх үү?" : "Татгалзах уу?"),
                          )
                        )
                          void action(async () =>
                            check(
                              await db!.rpc("review_submission", {
                                item: s.id,
                                accept,
                              }),
                            ),
                          );
                      }}
                    >
                      {accept ? "Нийтлэх" : "Татгалзах"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {preview && (
            <div className="overlay preview">
              <video controls autoPlay src={preview} />
              <button className="primary" onClick={() => show("")}>
                Хаах
              </button>
            </div>
          )}
        </section>
      )}
      {manage && (
        <>
          <section className="panel">
            <h3>{t("Цуврал удирдах", "Manage series")}</h3>
            {all
              .filter((f) => !f.sample)
              .map((f) => (
                <details key={f.id}>
                  <summary>
                    {f.title} · {f.episodes.length}
                  </summary>
                  <div className="row">
                    <button
                      disabled={busy}
                      className="secondary"
                      onClick={() => void action(() => feature(f))}
                    >
                      {f.featured ? "Онцлохоос хасах" : "Онцлох"}
                    </button>
                    {!db && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (confirm(f.title + " · Устгах уу?"))
                            void action(() => localFilms(f.id));
                        }}
                      >
                        {t("Устгах", "Delete")}
                      </button>
                    )}
                  </div>
                  {f.episodes.map((e) => (
                    <div key={e.id} className="line between">
                      {e.number}. {e.title}
                      {db && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void action(async () =>
                              check(
                                await db!
                                  .from("episodes")
                                  .update({ published: !e.published })
                                  .eq("id", e.id),
                              ),
                            )
                          }
                        >
                          {e.published ? "Нуух" : "Нийтлэх"}
                        </button>
                      )}
                    </div>
                  ))}
                </details>
              ))}
            <button className="secondary" onClick={() => go("creator")}>
              <Plus />
              {t("Кино нэмэх", "Upload")}
            </button>
          </section>
          {db && (
            <>
              <details className="panel">
                <summary>Холбоос оруулах · Нийтлэх / нуух</summary>
                <QuickAdd films={all} reload={refresh} />
              </details>
              <details className="panel">
                <summary>Каталог импортлох</summary>
                <CatalogImport reload={refresh} />
              </details>
            </>
          )}
        </>
      )}
    </main>
  );
}
