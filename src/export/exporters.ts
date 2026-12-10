/**
 * Export of annotations / highlighted fragments: Markdown, TXT, JSON, CSV.
 * Text that could not be reconstructed is never invented: it is replaced by
 * an explicit notice.
 */
import type { AnnotationItem } from "../pdf/AnnotationStore";
import { KIND_LABEL } from "../pdf/annotationMeta";
import { colorLabel, type PaletteColor } from "../util/color";

export type ExportFormat = "markdown" | "txt" | "json" | "csv";
export type GroupBy = "chapter" | "color" | "page" | "none";

export interface ExportFilter {
  scope: "all" | "chapter" | "pages" | "color" | "commented" | "manual";
  chapter?: string;
  fromPage?: number; // 1-based, inclusive
  toPage?: number;
  colorHex?: string;
  manualKeys?: Set<string>;
  includeNotes?: boolean;
}

export interface BookMeta {
  title: string;
  author: string | null;
  fileName: string;
  numPages: number;
}

export const NO_CHAPTER = "Sin capítulo";

export const TEXT_NOTICE: Record<string, string> = {
  unavailable: "[Texto no disponible: no se pudo reconstruir el fragmento a partir de la capa de texto del PDF]",
  "no-text-layer": "[Texto no disponible: la página no tiene capa de texto (documento escaneado). La extracción requiere OCR]",
  pending: "[Texto no disponible: no se completó la reconstrucción]",
};

export function filterItems(items: AnnotationItem[], f: ExportFilter, palette: PaletteColor[]): AnnotationItem[] {
  return items.filter((it) => {
    if (!f.includeNotes && (it.kind === "note" || it.kind === "freetext" || it.kind === "ink") && !it.comment) return false;
    switch (f.scope) {
      case "chapter":
        return (it.chapter ?? NO_CHAPTER) === f.chapter;
      case "pages": {
        const p = it.pageIndex + 1;
        return p >= (f.fromPage ?? 1) && p <= (f.toPage ?? Number.MAX_SAFE_INTEGER);
      }
      case "color":
        return !!f.colorHex && colorLabel(it.color, palette) === colorLabel(f.colorHex, palette);
      case "commented":
        return !!it.comment;
      case "manual":
        return !!f.manualKeys?.has(it.key);
      default:
        return true;
    }
  });
}

function groupKey(it: AnnotationItem, by: GroupBy, palette: PaletteColor[]) {
  switch (by) {
    case "chapter":
      return it.chapter ?? NO_CHAPTER;
    case "color":
      return colorLabel(it.color, palette);
    case "page":
      return `Página ${it.pageLabel}`;
    default:
      return "";
  }
}

function groups(items: AnnotationItem[], by: GroupBy, palette: PaletteColor[]) {
  const map = new Map<string, AnnotationItem[]>();
  for (const it of items) {
    const k = groupKey(it, by, palette);
    map.set(k, [...(map.get(k) ?? []), it]);
  }
  return [...map];
}

export function textWithStatus(it: AnnotationItem): string {
  if (!it.text) return TEXT_NOTICE[it.textStatus] ?? TEXT_NOTICE.unavailable;
  if (it.textStatus === "partial") return `${it.text} [reconstrucción parcial: parte del área marcada no contiene texto extraíble]`;
  return it.text;
}

function fmtDate(d: Date | null) {
  if (!d) return "";
  return d.toISOString();
}

function heading(it: AnnotationItem, palette: PaletteColor[]) {
  const kind = it.kind === "highlight" ? "" : ` (${KIND_LABEL[it.kind]})`;
  return `Página ${it.pageLabel} — ${colorLabel(it.color, palette)}${kind}`;
}

export function toMarkdown(items: AnnotationItem[], meta: BookMeta, by: GroupBy, palette: PaletteColor[]): string {
  const out: string[] = ["# Notas de lectura", "", `**Libro:** ${meta.title}`, ""];
  if (meta.author) out.push(`**Autor:** ${meta.author}`, "");
  if (!items.length) out.push("_No hay anotaciones que coincidan con el filtro._", "");
  for (const [group, list] of groups(items, by, palette)) {
    if (by !== "none") out.push(`## ${group}`, "");
    for (const it of list) {
      out.push(`### ${heading(it, palette)}`, "");
      const showText = it.kind !== "note";
      if (showText) {
        const t = textWithStatus(it);
        out.push(...t.split(/\n/).map((l) => `> ${l}`), "");
      }
      if (it.comment) out.push(`**Comentario:** ${it.comment.replace(/\n+/g, "  \n")}`, "");
    }
    out.push("---", "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export function toTxt(items: AnnotationItem[], meta: BookMeta, by: GroupBy, palette: PaletteColor[]): string {
  const out: string[] = ["NOTAS DE LECTURA", "", `Libro: ${meta.title}`];
  if (meta.author) out.push(`Autor: ${meta.author}`);
  out.push("");
  for (const [group, list] of groups(items, by, palette)) {
    if (by !== "none") out.push(group.toUpperCase(), "=".repeat(Math.min(60, group.length)), "");
    for (const it of list) {
      out.push(heading(it, palette));
      if (it.kind !== "note") out.push(`"${textWithStatus(it)}"`);
      if (it.comment) out.push(`Comentario: ${it.comment}`);
      out.push("");
    }
  }
  return out.join("\n").trimEnd() + "\n";
}

export function toJson(items: AnnotationItem[], meta: BookMeta, palette: PaletteColor[]): string {
  return (
    JSON.stringify(
      {
        book: { title: meta.title, author: meta.author, file: meta.fileName, pages: meta.numPages },
        exportedAt: new Date().toISOString(),
        count: items.length,
        annotations: items.map((it) => ({
          id: it.annotationId ?? it.editorId,
          type: it.kind,
          page: it.pageIndex + 1,
          pageLabel: it.pageLabel,
          chapter: it.chapter,
          section: it.section,
          color: colorLabel(it.color, palette),
          colorHex: it.color,
          text: it.text,
          textStatus: it.textStatus,
          comment: it.comment,
          createdAt: fmtDate(it.createdAt) || null,
          modifiedAt: fmtDate(it.modifiedAt) || null,
          author: it.author,
          rect: it.rect,
          quadPoints: it.quadPoints,
        })),
      },
      null,
      2,
    ) + "\n"
  );
}

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(items: AnnotationItem[], _meta: BookMeta, palette: PaletteColor[]): string {
  const header = ["pagina", "etiqueta_pagina", "capitulo", "seccion", "color", "color_hex", "tipo", "texto", "estado_texto", "comentario", "creado", "modificado", "autor"];
  const rows = items.map((it) =>
    [
      it.pageIndex + 1,
      it.pageLabel,
      it.chapter ?? "",
      it.section ?? "",
      colorLabel(it.color, palette),
      it.color ?? "",
      KIND_LABEL[it.kind],
      it.text ?? (TEXT_NOTICE[it.textStatus] ?? ""),
      it.textStatus,
      it.comment ?? "",
      fmtDate(it.createdAt),
      fmtDate(it.modifiedAt),
      it.author ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  // BOM so spreadsheet apps detect UTF-8 (accents, symbols).
  return "﻿" + [header.join(","), ...rows].join("\r\n") + "\r\n";
}

export function exportAs(format: ExportFormat, items: AnnotationItem[], meta: BookMeta, by: GroupBy, palette: PaletteColor[]) {
  switch (format) {
    case "markdown":
      return { text: toMarkdown(items, meta, by, palette), ext: "md", mime: "text/markdown" };
    case "txt":
      return { text: toTxt(items, meta, by, palette), ext: "txt", mime: "text/plain" };
    case "json":
      return { text: toJson(items, meta, palette), ext: "json", mime: "application/json" };
    case "csv":
      return { text: toCsv(items, meta, palette), ext: "csv", mime: "text/csv" };
  }
}
