import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { runtime, root } from "./runtime.mjs";
const jar = join(root, "backend", "target", "purchase-request.jar");
if (!existsSync(jar))
  throw new Error("Jalankan npm run build terlebih dahulu.");
const { java, env } = runtime();
const child = spawn(java, ["-jar", jar, ...process.argv.slice(2)], {
  cwd: root,
  env,
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
