import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import nextEnv from "@next/env";

const require = createRequire(import.meta.url);
nextEnv.loadEnvConfig(process.cwd(), true);
const backend = resolve("../backend");
const python = resolve(
  backend,
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
);
const children = new Set();
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));

function launch(command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: "inherit" });
  children.add(child);
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    children.delete(child);
    stop(code ?? 1);
  });
}

async function healthy() {
  try {
    const response = await fetch("http://127.0.0.1:8000/health", {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok && (await response.json()).status === "healthy";
  } catch {
    return false;
  }
}

if (!process.env.NEXT_PUBLIC_API_URL && !(await healthy()) && !stopping) {
  if (existsSync(python)) {
    console.log("Starting AgentVerse API on 127.0.0.1:8000");
    launch(
      python,
      [
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        "8000",
      ],
      backend,
    );
    for (let attempt = 0; !stopping && attempt < 100; attempt++) {
      if (await healthy()) break;
      await new Promise((done) => setTimeout(done, 150));
    }
  } else {
    console.warn(
      "Set up backend/.venv using the README or start FastAPI separately.",
    );
  }
}
if (!stopping) {
  launch(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "dev", ...process.argv.slice(2)],
    process.cwd(),
  );
}
