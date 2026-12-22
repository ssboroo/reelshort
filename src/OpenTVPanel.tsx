import { useEffect, useRef, useState } from "react";
import {
  Cable,
  ChevronRight,
  Clapperboard,
  CircleCheck,
  CloudOff,
  Download,
  ExternalLink,
  Film,
  LoaderCircle,
  RefreshCw,
  Scissors,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { useApp } from "./useRain";
import { message, save, stored } from "./lib";
import {
  OpenTV,
  inProgress,
  pending,
  videoFile,
  type Plan,
  type Project,
  type Model,
  type Snapshot,
} from "./opentv";
import "./opentv.css";

export function OpenTVPanel({
  plan,
  valid,
  edit,
  compose,
}: {
  plan: Plan;
  valid: boolean;
  edit: (movie: Blob) => void;
  compose: () => void;
}) {
  const { t } = useApp();
  const [client, setClient] = useState<OpenTV>(),
    [models, setModels] = useState<Model[]>([]),
    [choice, select] = useState(0);
  const [project, setProject] = useState<Project | undefined>(() =>
    stored<Project | undefined>("opentv", undefined),
  );
  const [view, show] = useState<Snapshot>(),
    [busy, task] = useState(""),
    [error, report] = useState(""),
    [cc, caption] = useState(true);
  const [movie, setMovie] = useState<Blob>(),
    [src, setSrc] = useState(""),
    [confirm, ask] = useState(false);
  const locked = useRef(false),
    running = useRef(false),
    alive = useRef(true);
  const local =
    location.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(location.hostname);
  const model = models[choice],
    job = view?.job,
    active = busy === "render" || inProgress(job?.status);
  const clips = view?.shots.filter((n) => !!videoFile(n)).length ?? 0;
  const count = project?.ids.length || 0;
  const todo = project && view ? pending(project, view) : [];
  const bound = models.find(
    (m) => m.id === project?.model && m.providerId === project.providerId,
  );
  const pristine =
    project &&
    project.title === plan.title &&
    JSON.stringify(project.scenes) === JSON.stringify(plan.scenes);
  const same =
    !!client &&
    pristine &&
    count > 0 &&
    model?.id === project?.model &&
    model?.providerId === project?.providerId;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (!running.current) void client?.close();
    },
    [client],
  );
  useEffect(() => {
    if (!movie) {
      setSrc("");
      return;
    }
    const url = URL.createObjectURL(movie);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [movie]);
  function remember(p: Project) {
    save("opentv", p);
    setProject(p);
  }
  async function action(kind: string, fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    task(kind);
    report("");
    ask(false);
    try {
      await fn();
    } catch (e) {
      const detail = message(e);
      report(
        (kind === "render"
          ? t(
              "Давтан илгээхээс өмнө OpenTV-д ажлын төлөв, зардлыг шалгана уу. ",
              "Check job status in OpenTV before resubmitting. ",
            )
          : "") + detail,
      );
    } finally {
      locked.current = false;
      task("");
    }
  }
  async function connect() {
    const connection = new OpenTV(t);
    show(undefined);
    setClient(undefined);
    setModels([]);
    select(0);
    try {
      await connection.connect();
    } catch (e) {
      void connection.close();
      throw e;
    }
    if (!alive.current) {
      void connection.close();
      return;
    }
    setClient(connection);
    const catalog = await connection.models();
    setModels(catalog);
    select(
      Math.max(
        0,
        catalog.findIndex(
          (m) => m.providerId === project?.providerId && m.id === project.model,
        ),
      ),
    );
    if (project) show(await connection.inspect(project));
  }
  async function refresh() {
    if (!client || !project) return;
    const snap = await client.inspect(project);
    show(snap);
  }
  useEffect(() => {
    if (!active || !project || !client) return;
    let polling = false,
      dead = false;
    const timer = setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        const snapshot = await client.inspect(project);
        if (!dead) show(snapshot);
      } catch {
        if (!dead)
          report(
            t(
              "Явцыг уншиж чадсангүй. OpenTV дээр төлөвийг шалгана уу.",
              "Could not read progress. Check OpenTV.",
            ),
          );
      } finally {
        polling = false;
      }
    }, 2500);
    return () => {
      dead = true;
      clearInterval(timer);
    };
  }, [active, client, project]);
  async function create() {
    if (!client) return;
    setMovie(undefined);
    show(undefined);
    show(await client.create(plan, model, remember));
  }
  async function render() {
    if (!client || !project || !view || !bound) return;
    const now = await client.inspect(project);
    if (
      stored<Project | undefined>("opentv", undefined)?.attempt ||
      now.revision !== view.revision ||
      !pending(project, now).length
    ) {
      show(now);
      throw Error(t("Төсөл өөрчлөгдсөн байна.", "Project changed."));
    }
    const key = crypto.randomUUID();
    remember({ ...project, attempt: key });
    running.current = true;
    try {
      const snap = await client.render(project, now, key);
      show(snap);
      if (snap.job?.status === "error")
        throw Error(
          snap.job.error || t("Боловсруулалт амжилтгүй.", "Render failed."),
        );
    } finally {
      running.current = false;
      if (!alive.current) void client.close();
    }
  }
  async function stitch() {
    if (!project || !client || !view) return;
    setMovie(undefined);
    const output = {
      ...project,
      result: await client.stitch(project, view, cc),
    };
    remember(output);
    setMovie(await client.movie(output));
  }
  async function cancel() {
    if (!client || !job || !inProgress(job.status)) return;
    try {
      const result = await client.cancel(job);
      if (!result.cancelled)
        report(
          t(
            "OpenTV дээр төлөвөө шалгана уу.",
            "Check OpenTV for current status.",
          ),
        );
    } catch (e) {
      report(message(e));
    }
  }
  const done = count > 0 && clips === count;
  const label = (s: string) =>
    ({
      idle: t("Хүлээж байна", "Ready"),
      queued: t("Дараалалд", "Queued"),
      running: t("Боловсруулж байна", "Rendering"),
      waiting: t("Хүлээж байна", "Waiting"),
      completed: t("Бэлэн", "Complete"),
      error: t("Алдаа", "Error"),
      cancelled: t("Цуцалсан", "Cancelled"),
    })[s] || s;
  const loader = (name: string) =>
    busy === name ? <LoaderCircle className="ot-spin" size={17} /> : null;
  return (
    <div className="ot">
      <div className="panel ot-top">
        <div className="between">
          <h3>
            <Cable /> OpenTV Desktop
          </h3>
          <span className={"ot-indicator " + (client ? "connected" : "")}>
            <i />
            {client
              ? t("Холбогдсон", "Connected")
              : t("Холбоогүй", "Disconnected")}
          </span>
        </div>
        <p>
          {client
            ? t(
                "Загвараа сонгоод доор төсөл үүсгэнэ үү. Үйлчилгээний тохиргоог OpenTV дээр удирдана.",
                "Choose a model, then create the project below. Manage providers in OpenTV.",
              )
            : local
              ? t(
                  "Энэ компьютер дээр OpenTV-г нээгээд холбоно уу. AI үйлчилгээний түлхүүрээ OpenTV-д оруулна.",
                  "Start OpenTV on this computer. Configure AI credentials in OpenTV.",
                )
              : t(
                  "Шууд холболтыг Rainy Reel 2.1 Windows апп эсвэл локал хөгжүүлэлтийн серверээс нээнэ. Зохиолоо JSON файлаар зөөж болно.",
                  "Use the Windows app or the local development server to connect. Transfer your script as JSON.",
                )}
        </p>
        <div className="row">
          {local && (
            <button
              className={client ? "secondary small" : "primary"}
              disabled={!!busy || active}
              onClick={() => void action("connect", connect)}
            >
              {loader("connect") ||
                (client ? <RefreshCw size={16} /> : <Cable size={18} />)}
              {client
                ? t("Дахин холбох", "Reconnect")
                : t("OpenTV холбох", "Connect OpenTV")}
            </button>
          )}
          {client ? (
            <button
              className="ot-link"
              onClick={() =>
                void client.settings().catch((e) => report(message(e)))
              }
            >
              {t("OpenTV тохиргоо", "OpenTV settings")}{" "}
              <ExternalLink size={14} />
            </button>
          ) : (
            <a
              className="ot-link"
              target="_blank"
              rel="noreferrer"
              href="https://github.com/nexu-io/opentv/releases/latest"
            >
              {t("OpenTV татах", "Get OpenTV")} <ExternalLink size={14} />
            </a>
          )}
        </div>
        {client && (
          <>
            <hr />
            <div className="between">
              <b>{t("Текстээс видео үүсгэх загвар", "Text-to-video model")}</b>
              <button
                disabled={!!busy || active}
                onClick={() =>
                  void action("models", async () => {
                    setModels(await client.models(true));
                    select(0);
                  })
                }
              >
                {loader("models") || <RefreshCw size={14} />}
                {t("Шинэчлэх", "Refresh")}
              </button>
            </div>
            {models.length ? (
              <label>
                <select
                  aria-label="OpenTV model"
                  disabled={!!busy || active}
                  value={choice}
                  onChange={(e) => {
                    select(+e.target.value);
                    ask(false);
                  }}
                >
                  {models.map((m, i) => (
                    <option key={m.providerId + m.id} value={i}>
                      {m.displayName || m.name || m.id} · {m.providerId}{" "}
                      {m.priceLabel || ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              !busy && (
                <p className="ot-warning">
                  <CloudOff size={16} />{" "}
                  {t(
                    "Ашиглах боломжтой загвар алга. OpenTV → Settings → Model Manager хэсэгт видео загвар идэвхжүүлээд шинэчилнэ үү. Ноорог үүсгэж болно.",
                    "No usable model. Enable a video provider in OpenTV → Settings → Model Manager and refresh. You can still create a draft.",
                  )}
                </p>
              )
            )}
          </>
        )}
      </div>
      {error && (
        <div role="alert" className="ot-error">
          <TriangleAlert size={17} />
          {error}
        </div>
      )}
      <section className="panel">
        <div className="between">
          <h3>
            <Clapperboard />
            {plan.title || t("Шинэ кино", "New movie")}
          </h3>
          <button className="secondary small" onClick={compose}>
            {t("Зохиол засах", "Edit script")}
            <ChevronRight size={16} />
          </button>
        </div>
        <small>
          9∶16 · {plan.scenes.length} {t("үзэгдэл", "scenes")} ·{" "}
          {plan.scenes.reduce((n, s) => n + s.seconds, 0)} {t("секунд", "s")}
        </small>
        {!valid ? (
          <p>
            {t(
              "Зохиол хэсэгт киноны нэр, 1–30 үзэгдэл бичнэ үү.",
              "Add a title and 1–30 scenes in Script.",
            )}
          </p>
        ) : (
          <div className="ot-scenes">
            {plan.scenes.map((s, i) => (
              <div key={i}>
                <b>{String(i + 1).padStart(2, "0")}</b>
                <span>{s.prompt}</span>
                <small>{s.seconds}s</small>
              </div>
            ))}
          </div>
        )}
        <button
          className="primary"
          disabled={!client || !valid || !!busy || active || !!same}
          onClick={() => void action("create", create)}
        >
          {loader("create") || <Film size={18} />}
          {same
            ? t("Төсөл үүссэн", "Project created")
            : project
              ? t("Шинэ төсөл үүсгэх", "New project")
              : t("Төсөл үүсгэх", "Create project")}
        </button>
        <small className="ot-hint">
          {t(
            "Энэ алхам зөвхөн OpenTV-д үзэгдлүүдийг байрлуулна.",
            "This step only sets up your scenes in OpenTV.",
          )}
        </small>
      </section>
      {project && (
        <section className="panel ot-project">
          <div className="between">
            <h3>{project.title}</h3>
            <button
              className="secondary small"
              disabled={!client || !!busy}
              onClick={() => void action("status", refresh)}
            >
              {loader("status") || <RefreshCw size={15} />}
              {t("Төлөв шалгах", "Check status")}
            </button>
          </div>
          <small>
            {project.projectId} · {project.model || t("Ноорог", "Draft")}
          </small>
          <div className="row">
            <button
              className="secondary small"
              disabled={!client}
              onClick={() =>
                void client?.open(project).catch((e) => report(message(e)))
              }
            >
              {t("OpenTV-д нээх", "Open in OpenTV")}
              <ExternalLink size={15} />
            </button>
          </div>
          {view && (
            <>
              <div className="ot-progress">
                <div className="between">
                  <strong>
                    {clips}/{count} {t("үзэгдэл бэлэн", "clips ready")}
                  </strong>
                  <small>
                    {job ? label(job.status) : ""}{" "}
                    {job?.totalCostUsd != null ? " · $" + job.totalCostUsd : ""}
                  </small>
                </div>
                <progress
                  value={
                    done
                      ? 100
                      : active
                        ? job?.progress || 0
                        : (100 * clips) / Math.max(1, count)
                  }
                  max="100"
                />
              </div>
              {view.shots.map((s, i) => (
                <div key={s.id} className="ot-shot">
                  <small>
                    {videoFile(s) ? <CircleCheck size={14} /> : null} {i + 1}.{" "}
                    {label(s.data.status)} · {s.data.durationSec}s
                  </small>
                  {s.data.errorMessage && (
                    <small className="ot-warning">
                      {s.data.errorMessage.slice(0, 300)}
                    </small>
                  )}
                </div>
              ))}
              {!pristine && (
                <p className="ot-warning">
                  {t(
                    "Зохиол өөрчлөгдсөн байна. Өмнөх төслийг доор харуулав.",
                    "The script has changed. This is the previous project.",
                  )}
                </p>
              )}
              {!done && !active && project.attempt && (
                <p>
                  {t(
                    "Энэ төслийн хүсэлтийг илгээсэн. Давхар төлбөрөөс сэргийлж үргэлжлүүлэхдээ OpenTV дотроос шалгана уу.",
                    "This request was submitted. Check OpenTV before retrying.",
                  )}
                </p>
              )}
              {!done &&
                !active &&
                !project.attempt &&
                (!bound || !todo.length) && (
                  <p>
                    {t(
                      "OpenTV дотроос үргэлжлүүлнэ үү. Эсвэл идэвхтэй загвар сонгож шинэ төсөл үүсгэнэ үү.",
                      "Continue in OpenTV or select an available model and create a new project.",
                    )}
                  </p>
                )}
              {active ? (
                <div className="row">
                  <LoaderCircle className="ot-spin" />
                  {t("Видео үүсгэж байна…", "Rendering…")}
                  {inProgress(job?.status) && (
                    <button className="secondary" onClick={() => void cancel()}>
                      {t("Зогсоох", "Stop")}
                    </button>
                  )}
                </div>
              ) : (
                bound &&
                todo.length > 0 &&
                same && (
                  <div className="ot-cta">
                    {confirm ? (
                      <>
                        <p>
                          {bound.providerId} ·{" "}
                          {bound.displayName || bound.name || bound.id} ·{" "}
                          {todo.length} {t("үзэгдэл", "scenes")}{" "}
                          {bound.priceLabel || ""}
                        </p>
                        <p>
                          {t(
                            "Үзэгдлийн тайлбарыг сонгосон үйлчилгээнд илгээнэ. Үйлчилгээний тарифаар төлбөр гарч болно.",
                            "Scene prompts will be sent to the selected service. Provider charges may apply.",
                          )}
                        </p>
                        <div className="row">
                          <button
                            className="primary"
                            disabled={!!busy}
                            onClick={() => void action("render", render)}
                          >
                            {t("Баталж эхлүүлэх", "Confirm and render")}
                          </button>
                          <button
                            className="secondary"
                            onClick={() => ask(false)}
                          >
                            {t("Буцах", "Back")}
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        className="primary"
                        disabled={!!busy}
                        onClick={() => ask(true)}
                      >
                        <Sparkles size={17} />
                        {t("AI видео үүсгэх", "Generate AI video")}
                      </button>
                    )}
                  </div>
                )
              )}
              {done && !active && (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={cc}
                      onChange={(e) => caption(e.target.checked)}
                    />
                    {t("Монгол хадмал оруулах", "Include subtitles")}
                  </label>
                  <button
                    disabled={!!busy}
                    className="primary"
                    onClick={() => void action("stitch", stitch)}
                  >
                    {loader("stitch") || <Film size={18} />}
                    {t("MP4 болгон нэгтгэх", "Stitch MP4")}
                  </button>
                </>
              )}
            </>
          )}
          {project.result && (
            <>
              <p className="ot-path">{project.result}</p>
              {!src ? (
                <button
                  className="secondary small"
                  disabled={!!busy || !client}
                  onClick={() =>
                    void action("load", async () =>
                      setMovie(await client!.movie(project)),
                    )
                  }
                >
                  {loader("load")}
                  {t("MP4 нээх", "Load MP4")}
                </button>
              ) : (
                <>
                  <video controls playsInline src={src} />
                  <div className="row">
                    <a
                      className="secondary"
                      download="rainy-film.mp4"
                      href={src}
                    >
                      <Download size={17} /> MP4
                    </a>
                    <button className="primary" onClick={() => edit(movie!)}>
                      <Scissors size={17} />
                      {t("Эвлүүлэгт нээх", "Open editor")}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
