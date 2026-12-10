import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createReadStream, existsSync, statSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join, resolve, normalize } from "node:path";

/**
 * Serves the PDF.js binary resources (CMaps, standard fonts, wasm decoders,
 * ICC profiles) under /pdfjs/ during development and copies them into the
 * build output. They are needed for CJK text, non-embedded fonts and
 * JPEG2000/JBIG2 images.
 */
function pdfjsAssets(): Plugin {
  const root = resolve("node_modules/pdfjs-dist");
  const dirs = ["cmaps", "standard_fonts", "wasm", "iccs"];
  let outDir = "dist";
  return {
    name: "pdfjs-assets",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const url = decodeURIComponent(((req as { url?: string }).url ?? "").split("?")[0]);
        const file = normalize(join(root, url));
        if (!file.startsWith(root) || !dirs.some((d) => file.startsWith(join(root, d)))) return next();
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        createReadStream(file).pipe(res);
      });
    },
    async closeBundle() {
      for (const d of dirs) {
        await cp(join(root, d), join(outDir, "pdfjs", d), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  server: { port: 5173, strictPort: true },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2500,
  },
  worker: { format: "es" },
});
