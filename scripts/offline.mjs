import { build } from "vite";
import {
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "rainy-"));
try {
  await build({
    define: {
      "import.meta.env.VITE_SUPABASE_URL": '""',
      "import.meta.env.VITE_SUPABASE_ANON_KEY": '""',
    },
    build: {
      outDir: dir,
      emptyOutDir: false,
      copyPublicDir: false,
      assetsInlineLimit: 100000,
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  const file = (ext) =>
    readFileSync(
      join(
        dir,
        "assets",
        readdirSync(join(dir, "assets")).find((x) => x.endsWith(ext)),
      ),
      "utf8",
    );
  const data = (name, type) =>
    "data:" +
    type +
    ";base64," +
    readFileSync("public" + name).toString("base64");
  const icon = data("/icon.svg", "image/svg+xml");
  const media = {};
  for (const name of readdirSync("public/showcase")) {
    const path = "/showcase/" + name;
    media[path] = data(
      path,
      name.endsWith(".mp4") ? "video/mp4" : "image/webp",
    );
  }
  const js = file(".js")
    .replaceAll("/icon.svg", icon)
    .replace(/<\/script/gi, "<\\/script");
  const licenses = readFileSync(join(dir, "NOTICE.txt"), "utf8")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  writeFileSync(
    "Rainy-Reel-Movie-2.1.html",
    `<!doctype html><html lang="mn"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${icon}"><title>Rainy Reel Movie</title><style>${file(".css")}</style><body><div id="root"></div><pre hidden>${licenses}</pre><script type="module">window.rainyAssets=${JSON.stringify(media)};\n${js}</script></body></html>`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
