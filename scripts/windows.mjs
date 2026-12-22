// Needs Go and github.com/akavel/rsrc installed on the build machine.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const png = readFileSync("public/rainy-192.png");
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico[6] = ico[7] = 192;
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(png.length, 14);
ico.writeUInt32LE(22, 18);
const env = {
  ...process.env,
  GOOS: "windows",
  GOARCH: "amd64",
  GO111MODULE: "off",
  CGO_ENABLED: "0",
};
try {
  writeFileSync("rainy.ico", Buffer.concat([ico, png]));
  execFileSync(
    "rsrc",
    ["-arch", "amd64", "-ico", "rainy.ico", "-o", "rainy_windows_amd64.syso"],
    { stdio: "inherit" },
  );
  execFileSync(
    "go",
    [
      "build",
      "-buildvcs=false",
      "-trimpath",
      "-ldflags",
      "-s -w -H windowsgui",
      "-o",
      "Rainy-Reel-Movie-2.0.exe",
      ".",
    ],
    { env, stdio: "inherit" },
  );
} finally {
  for (const file of ["rainy.ico", "rainy_windows_amd64.syso"])
    rmSync(file, { force: true });
}
