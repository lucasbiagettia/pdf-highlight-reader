/**
 * Single place where PDF.js is configured (worker + binary resources).
 * Everything else imports PDF.js through this module.
 */
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
// pdf_viewer.mjs reads the core library from this global.
(globalThis as unknown as { pdfjsLib: typeof pdfjsLib }).pdfjsLib = pdfjsLib;

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

export const DOCUMENT_PARAMS = {
  cMapUrl: `${base}/pdfjs/cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${base}/pdfjs/standard_fonts/`,
  wasmUrl: `${base}/pdfjs/wasm/`,
  iccUrl: `${base}/pdfjs/iccs/`,
  // Keep the font face API on so text-layer metrics match the canvas.
  disableFontFace: false,
  isEvalSupported: false,
} as const;

export { pdfjsLib };
export const {
  AnnotationEditorType,
  AnnotationEditorParamsType,
  AnnotationType,
  AnnotationMode,
  getDocument,
} = pdfjsLib;
export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy;
export type PDFPageProxy = pdfjsLib.PDFPageProxy;
