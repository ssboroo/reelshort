import {
  defineConfig,
  loadEnv,
  type Plugin,
  type PreviewServer,
  type ViteDevServer,
} from "vite";
import { bridge } from "./server/opentv.mjs";
import react from "@vitejs/plugin-react";
import { Readable } from "node:stream";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

// Mount the same fetch handlers as Vercel on the local dev and preview servers.
function routes(server: ViteDevServer | PreviewServer) {
  server.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/_rainy/opentv") {
      await bridge(req, res);
      return;
    }
    const path = url.pathname.match(
      /^\/api\/(metadata|subtitles|voice|pay|play)$/,
    )?.[1];
    if (!path) return next();
    try {
      const handler = (await import(`./api/${path}.mjs`)).default;
      const body = ["GET", "HEAD"].includes(req.method!)
        ? undefined
        : Readable.toWeb(req);
      const request = new Request(url, {
        method: req.method,
        headers: new Headers(
          Object.entries(req.headers).flatMap(([key, value]) =>
            value ? [[key, String(value)]] : [],
          ),
        ),
        body,
        duplex: "half",
      } as RequestInit);
      const response = await handler.fetch(request);
      res.statusCode = response.status;
      response.headers.forEach((value: string, key: string) =>
        res.setHeader(key, value),
      );
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.statusCode = 500;
      res.end("API request failed");
    }
  });
}
const local: Plugin = {
  name: "rainy-reel-api",
  configureServer: routes,
  configurePreviewServer: routes,
  configResolved(c) {
    const env = loadEnv(c.mode, process.cwd(), "");
    for (const [k, v] of Object.entries(env))
      if (process.env[k] === undefined) process.env[k] = v;
  },
  writeBundle(options) {
    const packages = [
      "react",
      "react-dom",
      "scheduler",
      "@fontsource-variable/manrope",
      "lucide-react",
      "hls.js",
      "@supabase/supabase-js",
      "@supabase/realtime-js",
      "@supabase/auth-js",
      "@supabase/functions-js",
      "@supabase/storage-js",
      "@supabase/postgrest-js",
      "@supabase/phoenix",
      "tslib",
      "iceberg-js",
    ];
    const licenses = packages.map((pkg) => {
      const file = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENSE.md.txt"]
        .map((f) => "node_modules/" + pkg + "/" + f)
        .find((f) => existsSync(f));
      return file ? pkg + "\n" + readFileSync(file, "utf8") : "";
    });
    writeFileSync(
      (options.dir || "dist") + "/NOTICE.txt",
      licenses.join("\n\n"),
    );
  },
};
export default defineConfig({
  plugins: [react(), local],
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
});
