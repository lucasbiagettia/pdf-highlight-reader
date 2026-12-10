/**
 * PDF.js viewer components. Importing "./pdfjs" first guarantees that
 * globalThis.pdfjsLib exists before pdf_viewer.mjs is evaluated.
 */
import "./pdfjs";
import "pdfjs-dist/web/pdf_viewer.css";
export { EventBus, LinkTarget, PDFFindController, PDFHistory, PDFLinkService, PDFViewer, ScrollMode, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
