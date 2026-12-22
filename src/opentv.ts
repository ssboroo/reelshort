export type Scene = { prompt: string; dialogue: string; seconds: number };
export type Plan = { title: string; scenes: Scene[] };
export type Model = {
  id: string;
  providerId: string;
  name: string;
  displayName?: string;
  available: boolean;
  supportedModes?: string[];
  categories?: string[];
  isUserDefault?: boolean;
  priceLabel?: string;
  inputContract?: { supportedModes?: string[] };
};
export type RenderJob = {
  id: string;
  canvasId: string;
  projectId: string;
  kind: string;
  progress: number;
  status: string;
  error?: string;
  totalCostUsd?: number;
};
export type Asset = {
  kind: string;
  relativePath: string;
  durationSec?: number;
};
type Shot = {
  id: string;
  type: string;
  data: {
    status: string;
    prompt: string;
    model?: string;
    providerId?: string;
    durationSec?: number;
    aspectRatio?: string;
    mode?: string;
    errorMessage?: string;
    outputAssets?: Asset[];
  };
};
type Graph = {
  canvas: {
    nodes: Shot[];
    id: string;
    projectId: string;
    revision?: string;
    edges?: unknown[];
  };
  canvasRevision?: string;
};
export type Project = {
  projectId: string;
  canvasId: string;
  title: string;
  scenes: Scene[];
  ids: string[];
  providerId?: string;
  model?: string;
  result?: string;
  attempt?: string;
};
export type Snapshot = {
  revision: string;
  shots: Shot[];
  job?: RenderJob;
  modified?: boolean;
};
const active = ["queued", "running", "waiting"];
export function inProgress(status?: string) {
  return !!status && active.includes(status);
}
export function videoFile(s: Shot) {
  return s.data.outputAssets?.find((v) => v.kind === "video" && v.relativePath);
}
export function runnable(m: Model) {
  const modes = m.supportedModes || m.inputContract?.supportedModes || [];
  return !!(
    m.available &&
    m.id &&
    m.providerId &&
    (modes.includes("text-to-video") || m.categories?.includes("TEXT-TO-VIDEO"))
  );
}
export function pending(p: Project, s: Snapshot) {
  if (
    s.modified ||
    s.shots.length !== p.ids.length ||
    !s.revision ||
    inProgress(s.job?.status) ||
    !p.providerId ||
    !p.model ||
    p.attempt
  )
    return [];
  if (
    s.shots.some(
      (shot, i) =>
        shot.id !== p.ids[i] ||
        shot.type !== "video" ||
        (shot.data.mode && shot.data.mode !== "text-to-video") ||
        shot.data.prompt !== p.scenes[i].prompt ||
        shot.data.aspectRatio !== "9:16" ||
        shot.data.durationSec !== p.scenes[i].seconds ||
        shot.data.providerId !== p.providerId ||
        shot.data.model !== p.model ||
        inProgress(shot.data.status),
    )
  )
    return [];
  return s.shots
    .filter((n) => n.data.status === "idle" && !videoFile(n))
    .map((n) => n.id);
}
export class OpenTV {
  private session = "";
  private t: (mn: string, en: string) => string;
  constructor(t: (mn: string, en: string) => string) {
    this.t = t;
  }
  private async request<T>(name: string, args: object = {}): Promise<T> {
    const res = await fetch("/_rainy/opentv", {
      method: "POST",
      redirect: "error",
      headers: { "X-Rainy-Studio": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ session: this.session, name, args }),
      signal: AbortSignal.timeout(
        ["run_workflow", "stitch_video"].includes(name) ? 3600000 : 45000,
      ),
    });
    if (!res.ok) {
      if (res.status === 503)
        throw Error(
          this.t(
            "OpenTV олдсонгүй. Энэ компьютер дээр OpenTV Desktop-оо нээгээд дахин холбоно уу.",
            "Open OpenTV Desktop on this computer, then reconnect.",
          ),
        );
      if (res.status === 401 || res.status === 404)
        throw Error(
          this.t(
            "OpenTV холболт дууссан эсвэл файл олдсонгүй. Дахин холбоно уу.",
            "Session expired or file missing. Reconnect to OpenTV.",
          ),
        );
      throw Error(
        this.t("OpenTV хүсэлт амжилтгүй. ", "OpenTV request failed. ") +
          res.status,
      );
    }
    if (name === "init") this.session = res.headers.get("mcp-session-id") || "";
    if (name === "ready" || name === "close") return undefined as T;
    if (name === "movie") {
      if (!res.headers.get("Content-Type")?.startsWith("video/mp4"))
        throw Error("MP4 unavailable");
      return (await res.blob()) as T;
    }
    if (!res.headers.get("Content-Type")?.includes("application/json"))
      throw Error(
        this.t(
          "Rainy Reel 2.1 Desktop дээр нээнэ үү.",
          "Open Rainy Reel Desktop 2.1.",
        ),
      );
    const { result, error } = await res.json();
    if (error || result?.isError)
      throw Error(
        String(
          error?.message || result?.content?.[0]?.text || "OpenTV error",
        ).slice(0, 320),
      );
    if (!result) throw Error("OpenTV · " + name);
    return (
      result.structuredContent ??
      (result.content ? JSON.parse(result.content[0].text) : result)
    );
  }
  async connect() {
    const hello = await this.request<{
      serverInfo: { name: string; version: string };
    }>("init");
    if (
      !this.session ||
      !hello.serverInfo?.name?.toLowerCase().includes("opentv")
    )
      throw Error("OpenTV MCP unavailable");
    await this.request("ready");
    const { tools } = await this.request<{ tools: { name: string }[] }>(
      "tools",
    );
    for (const name of [
      "create_project",
      "batch_build_workflow",
      "get_canvas",
      "list_models",
      "run_workflow",
      "list_jobs",
      "stitch_video",
      "open_preview",
    ]) {
      if (!tools.some((t) => t.name === "opentv_" + name))
        throw Error("OpenTV · " + name + " unavailable");
    }
    return hello.serverInfo.version;
  }
  async close() {
    if (this.session) {
      try {
        await this.request("close");
      } catch {}
      this.session = "";
    }
  }
  async models(refresh = false) {
    const { models } = await this.request<{ models: Model[] }>("list_models", {
      modality: "video",
      limit: 500,
      refresh,
    });
    return models
      .filter(runnable)
      .sort((a, b) => Number(!!b.isUserDefault) - Number(!!a.isUserDefault));
  }
  async create(
    plan: Plan,
    model: Model | undefined,
    onDraft: (p: Project) => void,
  ) {
    const { title, scenes } = plan;
    if (
      !title.trim() ||
      !scenes.length ||
      scenes.length > 30 ||
      scenes.some(
        (s) =>
          !s.prompt.trim() ||
          s.prompt.length > 3500 ||
          !Number.isInteger(s.seconds) ||
          s.seconds < 1 ||
          s.seconds > 60,
      )
    )
      throw Error("Invalid storyboard");
    const result = await this.request<{
      project: { id: string };
      canvas: { id: string };
    }>("create_project", {
      name: title,
      kind: "short-drama",
      aspectRatio: "9:16",
      tags: ["Rainy Reel Movie"],
    });
    const scope = { projectId: result.project.id, canvasId: result.canvas.id };
    if (!scope.projectId || !scope.canvasId)
      throw Error("Missing OpenTV project");
    const draft = {
      ...scope,
      title,
      scenes,
      model: model?.id,
      providerId: model?.providerId,
      ids: [] as string[],
    };
    onDraft(draft);
    const nodes = scenes.map((s, i) => ({
      key: "rainy-" + (i + 1),
      type: "video",
      label: "Scene " + (i + 1),
      mode: "text-to-video",
      model: model?.id,
      providerId: model?.providerId,
      prompt: s.prompt,
      durationSec: s.seconds,
      aspectRatio: "9:16",
      position: { x: (i % 4) * 410, y: Math.floor(i / 4) * 520 },
    }));
    const graph = await this.request<Graph & { idMap: Record<string, string> }>(
      "batch_build_workflow",
      { ...scope, nodes },
    );
    const ids = nodes.map((node) => graph.idMap?.[node.key]);
    if (!ids.every(Boolean) || new Set(ids).size !== nodes.length)
      throw Error("Missing OpenTV scenes");
    const project = { ...draft, ids };
    onDraft(project);
    return this.snapshot(project, graph);
  }
  private scope(p: Project) {
    return { projectId: p.projectId, canvasId: p.canvasId };
  }
  private snapshot(p: Project, g: Graph, job?: RenderJob): Snapshot {
    if (g.canvas.projectId !== p.projectId || g.canvas.id !== p.canvasId)
      throw Error("OpenTV project changed");
    const shots = p.ids
      .map((id) => g.canvas.nodes.find((n) => n.id === id))
      .filter((x): x is Shot => !!x);
    if (shots.length !== p.ids.length)
      throw Error(
        this.t(
          "Үзэгдэл өөрчлөгдсөн байна. OpenTV дотроос шалгана уу.",
          "Scenes changed. Review in OpenTV.",
        ),
      );
    return {
      modified:
        g.canvas.nodes.length !== p.ids.length || !!g.canvas.edges?.length,
      revision: g.canvasRevision || g.canvas.revision || "",
      shots,
      job,
    };
  }
  async inspect(p: Project) {
    const [g, { jobs }] = await Promise.all([
      this.request<Graph>("get_canvas", this.scope(p)),
      this.request<{ jobs: RenderJob[] }>("list_jobs", {
        projectId: p.projectId,
        limit: 100,
      }),
    ]);
    const job = jobs.filter(
      (j) =>
        j.projectId === p.projectId &&
        j.canvasId === p.canvasId &&
        j.kind === "workflow",
    );
    return this.snapshot(p, g, job.find((j) => inProgress(j.status)) || job[0]);
  }
  async render(p: Project, view: Snapshot, key: string) {
    const nodeIds = pending(p, view);
    if (!nodeIds.length) throw Error("No pending scenes.");
    const graph = await this.request<Graph & { job: RenderJob }>(
      "run_workflow",
      {
        ...this.scope(p),
        nodeIds,
        expectedRevision: view.revision,
        idempotencyKey: key,
        requiredProviderId: p.providerId,
        concurrency: 1,
        stopOnError: true,
      },
    );
    return this.snapshot(p, graph, graph.job);
  }
  async cancel(job: RenderJob) {
    return this.request<{ cancelled: boolean }>("cancel_job", {
      jobId: job.id,
    });
  }
  settings() {
    return this.request("open_preview", {
      view: "settings",
      openBrowser: true,
    });
  }
  open(p: Project) {
    return this.request("open_preview", {
      ...this.scope(p),
      view: "canvas",
      openBrowser: true,
    });
  }
  async stitch(p: Project, view: Snapshot, cc: boolean) {
    const clips = view.shots.map(videoFile);
    if (
      !clips.length ||
      clips.length !== p.scenes.length ||
      clips.some((c) => !c)
    )
      throw Error("Missing video clips");
    let time = 0;
    const subtitles = clips
      .map((clip, i) => {
        const startSec = time;
        time += clip?.durationSec || p.scenes[i].seconds;
        return { startSec, endSec: time, text: p.scenes[i].dialogue };
      })
      .filter((s) => s.text);
    const filename = "rainy-" + crypto.randomUUID() + ".mp4";
    const { asset } = await this.request<{ asset: Asset }>("stitch_video", {
      ...this.scope(p),
      clipPaths: clips.map((c) => c!.relativePath),
      width: 720,
      height: 1280,
      fps: 24,
      keepClipAudio: true,
      outputFilename: filename,
      ...(cc && subtitles.length ? { subtitles } : {}),
    });
    if (asset?.relativePath !== "assets/videos/" + filename)
      throw Error(
        this.t(
          "Файлын нэрийг OpenTV дотроос шалгана уу.",
          "Check the output file in OpenTV.",
        ),
      );
    return asset.relativePath;
  }
  movie(p: Project) {
    return this.request<Blob>("movie", {
      projectId: p.projectId,
      path: p.result,
    });
  }
}
