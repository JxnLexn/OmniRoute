import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function safeModuleDir(moduleUrl: string): string | null {
  try {
    return path.dirname(fileURLToPath(moduleUrl));
  } catch {
    return null;
  }
}

export function resolveDbWorkerEntry(
  moduleUrl: string,
  kind: "health" | "export"
): { workerFile: string; execArgv: string[] } {
  const moduleDir = safeModuleDir(moduleUrl);
  const name = kind === "health" ? "healthCheckWorker" : "exportCopyWorker";
  const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  const candidates = [
    moduleDir ? path.join(moduleDir, `${name}.js`) : null,
    path.join(entryDir, `src/lib/db/${name}.js`),
    path.resolve(`src/lib/db/${name}.js`),
    moduleDir ? path.join(moduleDir, `${name}.ts`) : null,
    path.resolve(`src/lib/db/${name}.ts`),
  ];
  for (const workerFile of candidates) {
    // Explicit packaging owns these files; keep the dynamic probe opaque to Next tracing.
    if (workerFile && Reflect.apply(fs.existsSync, fs, [workerFile])) {
      return { workerFile, execArgv: workerFile.endsWith(".ts") ? ["--import", "tsx/esm"] : [] };
    }
  }
  throw new Error(`Database ${kind} worker is missing`);
}
