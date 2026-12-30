import { spawnSync } from "node:child_process";
import { runtime, root } from "./runtime.mjs";
const { env } = runtime();
const result = spawnSync(
  process.platform === "win32" ? "mvn.cmd" : "mvn",
  process.argv.slice(2),
  { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" },
);
if (result.error)
  console.error("Maven 3.6.3+ diperlukan:", result.error.message);
process.exit(result.status ?? 1);
