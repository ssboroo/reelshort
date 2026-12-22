import { useEffect, useState } from "react";
import { Clapperboard, Download, Mic, Subtitles, Plus } from "lucide-react";
import { api, db, message, stored, save } from "./lib";
import { useApp } from "./useRain";
import { SubtitleStudio } from "./LiveSubtitles";
import { OpenTVPanel } from "./OpenTVPanel";
import { Editor } from "./Editor";
function download(name: string, data: string) {
  const url = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export default function Studio() {
  const { t, notify, go, admin } = useApp();
  const [sourceMovie, setSourceMovie] = useState<Blob>();
  function openAI() {
    select(4);
    window.scrollTo(0, 0);
  }
  function openEdit(movie: Blob) {
    setSourceMovie(movie);
    select(1);
    window.scrollTo(0, 0);
  }
  async function importPlan(file: File) {
    try {
      if (file.size > 500000) throw Error();
      const info = JSON.parse(await file.text());
      if (
        typeof info.title !== "string" ||
        !info.title.trim() ||
        info.title.length > 180 ||
        !Array.isArray(info.scenes) ||
        !info.scenes.length ||
        info.scenes.length > 30
      )
        throw Error();
      const n = info.scenes[0].seconds;
      if (![4, 5, 6, 8, 10, 12, 15].includes(n)) throw Error();
      const lines = info.scenes
        .map(
          (scene: { prompt: string; dialogue?: string; seconds: number }) => {
            if (
              typeof scene.prompt !== "string" ||
              !scene.prompt.trim() ||
              scene.prompt.length > 3500 ||
              /[|\r\n]/.test(scene.prompt) ||
              scene.seconds !== n ||
              (scene.dialogue !== undefined &&
                (typeof scene.dialogue !== "string" ||
                  /[\r\n]/.test(scene.dialogue)))
            )
              throw Error();
            return (
              scene.prompt +
              (scene.dialogue != null && scene.dialogue !== scene.prompt
                ? " | " + scene.dialogue
                : "")
            );
          },
        )
        .join("\n");
      if (lines.length > 30000) throw Error();
      if (
        script.trim() &&
        !window.confirm(
          t("Одоогийн зохиолыг солих уу?", "Replace current script?"),
        )
      )
        return;
      setTitle(info.title);
      write(lines);
      set(n);
    } catch {
      notify(
        t(
          "Rainy Studio-оос экспортолсон JSON сонгоно уу.",
          "Select a Rainy Studio JSON file.",
        ),
      );
    }
  }
  const [tab, select] = useState(0),
    [title, setTitle] = useState(stored("title", "")),
    [script, write] = useState(stored("script", "")),
    [seconds, set] = useState(stored("seconds", 5)),
    [voice, say] = useState(""),
    [male, gender] = useState(false),
    [src, audio] = useState(""),
    [busy, run] = useState(false);
  const lines = script
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const scenes = lines.map((line) => {
    const [prompt, ...rest] = line.split("|");
    return {
      prompt: prompt.trim(),
      dialogue: (rest.length ? rest.join("|") : prompt).trim(),
      seconds,
    };
  });
  const valid =
    scenes.length > 0 &&
    scenes.length <= 30 &&
    scenes.every((x) => x.prompt && x.prompt.length <= 3500);
  const clock = (s: number) =>
    new Date(s * 1000).toISOString().slice(11, 23).replace(".", ",");
  const srt = scenes
    .map(
      (s, i) =>
        `${i + 1}\n${clock(i * seconds)} --> ${clock((i + 1) * seconds)}\n${s.dialogue}`,
    )
    .join("\n\n");
  useEffect(() => {
    save("title", title);
    save("script", script);
    save("seconds", seconds);
  }, [script, title, seconds]);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  async function create() {
    run(true);
    try {
      const blob = await api("voice", { text: voice, male });
      audio(URL.createObjectURL(blob));
    } catch (e) {
      notify(message(e));
    } finally {
      run(false);
    }
  }
  const tabs = [
    t("Зохиол", "Script"),
    t("Эвлүүлэг", "Edit"),
    t("Дуу оруулга", "Voice"),
    t("Шууд хадмал", "Live captions"),
    "OpenTV AI",
  ];
  return (
    <main className="section wrap narrow">
      <div className="between">
        <h2>
          <Clapperboard /> Rainy Studio
        </h2>
        <button className="secondary small" onClick={() => go("creator")}>
          <Plus />
          {t("Кино нэмэх", "Upload")}
        </button>
      </div>
      <div className="tabs">
        {tabs.map((v, i) => (
          <button
            key={i}
            className={i === tab ? "chosen" : ""}
            onClick={() => select(i)}
          >
            {v}
          </button>
        ))}
      </div>
      <div hidden={tab !== 4}>
        <OpenTVPanel
          plan={{ title: title.trim(), scenes }}
          valid={!!title.trim() && valid}
          edit={openEdit}
          compose={() => select(0)}
        />
      </div>
      {tab === 4 ? null : tab === 0 ? (
        <section className="panel">
          <h3>{t("Босоо кино", "Vertical film")} · 9∶16</h3>
          <label>
            {t("Нэр", "Title")}
            <input
              value={title}
              maxLength={180}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("Киноны нэр", "Movie title")}
            />
          </label>
          <label>
            {t(
              "Мөр бүр нэг үзэгдэл. Дүрслэл, яриаг | тэмдгээр зааглана.",
              "One scene per line. Use | between the visual prompt and the dialogue.",
            )}
            <textarea
              rows={7}
              value={script}
              maxLength={30000}
              onChange={(e) => write(e.target.value)}
              placeholder={t(
                "Бороотой Улаанбаатар. Бүсгүй зогсоол дээр хүлээнэ. | Чи ирэх үү?",
                "A rainy night in Ulaanbaatar. A woman waits. | Are you coming?",
              )}
            />
          </label>
          <div className="between">
            <label>
              {t("Үзэгдэл тус бүр", "Each scene")}
              <select
                value={seconds}
                onChange={(e) => set(Number(e.target.value))}
              >
                {[4, 5, 6, 8, 10, 12, 15].map((n) => (
                  <option value={n} key={n}>
                    {n} s
                  </option>
                ))}
              </select>
            </label>
            <small>
              {lines.length}/30 · {lines.length * seconds} s
            </small>
          </div>
          <div className="row">
            <button className="primary" onClick={openAI}>
              <Clapperboard /> OpenTV AI
            </button>
            <button
              className="secondary"
              disabled={!valid}
              onClick={() => download("rainy.srt", srt)}
            >
              <Subtitles />
              SRT
            </button>
            <button
              className="secondary"
              disabled={!valid}
              onClick={() => {
                say(
                  scenes
                    .map((x) => x.dialogue)
                    .join(" ")
                    .slice(0, 800),
                );
                select(2);
              }}
            >
              <Mic />
              {t("Дуу", "Voice")}
            </button>
          </div>
          <details>
            <summary>
              {t("Зохиол хадгалах эсвэл нээх", "Save or import script")}
            </summary>
            <div className="row">
              <button
                className="secondary small"
                disabled={!title.trim() || !valid}
                onClick={() =>
                  download(
                    "rainy.json",
                    JSON.stringify({ title, scenes }, null, 2),
                  )
                }
              >
                <Download size={16} />
                JSON
              </button>
            </div>
            <label>
              Rainy JSON
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importPlan(f);
                  e.target.value = "";
                }}
              />
            </label>
          </details>
        </section>
      ) : tab === 1 ? (
        <Editor subtitles={srt} sourceMovie={sourceMovie} />
      ) : tab === 2 ? (
        <section className="panel">
          <h3>
            <Mic /> {t("Монгол дуу оруулга", "Mongolian voice")}
          </h3>
          <textarea
            rows={5}
            value={voice}
            maxLength={800}
            onChange={(e) => say(e.target.value)}
            placeholder={t("Уншуулах текст", "Voice-over script")}
          />
          <small>{voice.length}/800</small>
          <div className="tabs">
            {["Есүй", "Батаа"].map((s, i) => (
              <button
                key={s}
                onClick={() => gender(!!i)}
                className={!!i === male ? "chosen" : ""}
              >
                {s}
              </button>
            ))}
          </div>
          <p>
            {!db || !admin
              ? t(
                  "AI дуу үүсгэхэд админы эрх, Azure Speech шаардлагатай. Эвлүүлэг хэсэгт өөрийн аудио файлыг ашиглаж болно.",
                  "Admin access and Azure Speech are required. You can use your own audio in Edit.",
                )
              : t(
                  "Текстийг Azure Speech рүү илгээнэ. Төлбөр тооцогдож болно.",
                  "Sends text to Azure Speech. Charges may apply.",
                )}
          </p>
          <button
            disabled={!admin || busy || !voice.trim()}
            className="primary"
            onClick={() => void create()}
          >
            {busy ? "…" : t("AI дуу үүсгэх", "Generate AI voice")}
          </button>
          {src && (
            <div className="row">
              <audio src={src} controls />
              <a download="rainy.mp3" href={src}>
                MP3 ↓
              </a>
            </div>
          )}
        </section>
      ) : (
        <section className="panel">
          <SubtitleStudio />
        </section>
      )}
    </main>
  );
}
