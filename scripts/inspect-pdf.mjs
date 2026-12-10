#!/usr/bin/env node
/**
 * Independent check of a PDF with pypdf: lists annotations (subtype, color,
 * QuadPoints, /Contents, appearance stream), outline, metadata and whether
 * the file was saved as an incremental update.
 * Usage: npm run test:pdf -- [file.pdf] [--expect expectations.json]
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { venvPython } from "./venv.mjs";

const root = resolve(import.meta.dirname, "..");
const py = venvPython(root);
if (!existsSync(py)) {
  console.error("Falta el entorno de Python de pruebas: ejecuta `npm run test:setup`.");
  process.exit(1);
}
const args = process.argv.slice(2);
if (!args.length || args[0].startsWith("--")) args.unshift(resolve(root, "samples/libro-de-prueba-anotado.pdf"));
try {
  execFileSync(py, [resolve(root, "tests/pdf/inspect_pdf.py"), ...args], { stdio: "inherit" });
} catch (e) {
  process.exit(e.status ?? 1);
}
