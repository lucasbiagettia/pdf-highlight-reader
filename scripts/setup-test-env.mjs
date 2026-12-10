#!/usr/bin/env node
/**
 * Prepares everything the test suites need besides npm packages:
 *  - .venv-test: Python virtualenv with pypdf (independent PDF verification);
 *  - Playwright's Chromium build.
 * Usage: npm run test:setup
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { venvPython } from "./venv.mjs";

const root = resolve(import.meta.dirname, "..");
const venv = resolve(root, ".venv-test");
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit", cwd: root });

if (!existsSync(venvPython(root))) {
  const candidates = process.platform === "win32" ? ["py", "python"] : ["python3", "python"];
  let created = false;
  for (const py of candidates) {
    try {
      run(py, ["-m", "venv", venv]);
      created = true;
      break;
    } catch {
      /* try the next interpreter */
    }
  }
  if (!created) {
    console.error("No se encontró Python 3 (python3/python). Instálalo para ejecutar las verificaciones con pypdf.");
    process.exit(1);
  }
}
run(venvPython(root), ["-m", "pip", "install", "--quiet", "-r", resolve(root, "tests/pdf/requirements.txt")]);
run(process.platform === "win32" ? "npx.cmd" : "npx", ["playwright", "install", "chromium"]);
console.log("Entorno de pruebas listo.");
