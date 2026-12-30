import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
export const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
export function runtime() {
  const candidates = [
    process.env.JAVA_HOME,
    process.env.ProgramFiles &&
      join(process.env.ProgramFiles, "Java", "jdk-17"),
    process.env.USERPROFILE &&
      join(process.env.USERPROFILE, "Documents", "jdk-17"),
  ].filter(Boolean);
  for (const home of candidates) {
    const executable = join(
      home,
      "bin",
      process.platform === "win32" ? "java.exe" : "java",
    );
    if (!existsSync(executable)) continue;
    const check = spawnSync(executable, ["-version"], { encoding: "utf8" });
    const major = Number(
      (check.stderr + check.stdout).match(/version "(\d+)/)?.[1],
    );
    if (major >= 17)
      return {
        java: executable,
        env: {
          ...process.env,
          JAVA_HOME: home,
          PATH:
            join(home, "bin") +
            (process.platform === "win32" ? ";" : ":") +
            process.env.PATH,
          DATABASE_PATH:
            process.env.DATABASE_PATH ||
            join(root, "data", "purchase-request.sqlite"),
        },
      };
  }
  const check = spawnSync("java", ["-version"], { encoding: "utf8" });
  if (Number((check.stderr + check.stdout).match(/version "(\d+)/)?.[1]) >= 17)
    return {
      java: "java",
      env: {
        ...process.env,
        DATABASE_PATH:
          process.env.DATABASE_PATH ||
          join(root, "data", "purchase-request.sqlite"),
      },
    };
  throw new Error(
    "Java 17+ diperlukan. Atur JAVA_HOME ke JDK 17 atau lebih baru.",
  );
}
