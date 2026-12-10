import { useEffect, useMemo, useState } from "react";
import { Modal } from "./Modal";
import type { AnnotationItem } from "../pdf/AnnotationStore";
import { exportAs, filterItems, NO_CHAPTER, type BookMeta, type ExportFilter, type ExportFormat, type GroupBy } from "../export/exporters";
import { colorLabel, type PaletteColor } from "../util/color";
import { downloadText } from "../save/localFile";

export function ExportDialog({
  load,
  meta,
  palette,
  manualSelection,
  onClose,
  onToast,
}: {
  load: () => Promise<AnnotationItem[]>;
  meta: BookMeta;
  palette: PaletteColor[];
  manualSelection: Set<string>;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<AnnotationItem[] | null>(null);
  const [format, setFormat] = useState<ExportFormat>("markdown");
  const [scope, setScope] = useState<ExportFilter["scope"]>(manualSelection.size ? "manual" : "all");
  const [chapter, setChapter] = useState("");
  const [fromPage, setFromPage] = useState("1");
  const [toPage, setToPage] = useState(String(meta.numPages));
  const [color, setColor] = useState(palette[0]?.hex ?? "");
  const [groupBy, setGroupBy] = useState<GroupBy>("chapter");
  const [includeNotes, setIncludeNotes] = useState(true);

  useEffect(() => {
    void load().then(setItems);
  }, [load]);

  const chapters = useMemo(() => [...new Set((items ?? []).map((i) => i.chapter ?? NO_CHAPTER))], [items]);
  useEffect(() => {
    if (!chapter && chapters.length) setChapter(chapters[0]);
  }, [chapters, chapter]);

  const result = useMemo(() => {
    if (!items) return null;
    const filtered = filterItems(
      items,
      { scope, chapter, fromPage: Number(fromPage) || 1, toPage: Number(toPage) || meta.numPages, colorHex: color, manualKeys: manualSelection, includeNotes },
      palette,
    );
    return { count: filtered.length, ...exportAs(format, filtered, meta, groupBy, palette) };
  }, [items, scope, chapter, fromPage, toPage, color, manualSelection, includeNotes, format, groupBy, palette, meta]);

  const base = meta.fileName.replace(/\.pdf$/i, "") || "notas";

  return (
    <Modal
      title="Exportar anotaciones"
      onClose={onClose}
      wide
      testId="export-dialog"
      footer={
        <>
          <span className="muted">{result ? `${result.count} anotaciones` : "Reconstruyendo textos…"}</span>
          <button
            type="button"
            className="text-btn"
            disabled={!result}
            onClick={async () => {
              if (!result) return;
              try {
                await navigator.clipboard.writeText(result.text);
                onToast("Copiado al portapapeles");
              } catch {
                onToast("El navegador no permitió copiar al portapapeles");
              }
            }}
            data-testid="export-copy"
          >
            Copiar al portapapeles
          </button>
          <button type="button" className="primary-btn" disabled={!result} onClick={() => result && downloadText(result.text, `${base} - notas.${result.ext}`, result.mime)} data-testid="export-download">
            Descargar
          </button>
        </>
      }
    >
      <div className="export-grid">
        <div className="export-options">
          <fieldset>
            <legend>Formato</legend>
            {(
              [
                ["markdown", "Markdown"],
                ["txt", "Texto (TXT)"],
                ["json", "JSON"],
                ["csv", "CSV"],
              ] as [ExportFormat, string][]
            ).map(([v, l]) => (
              <label key={v} className="radio">
                <input type="radio" name="fmt" checked={format === v} onChange={() => setFormat(v)} /> {l}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Qué exportar</legend>
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} /> Todas
            </label>
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "chapter"} onChange={() => setScope("chapter")} /> Un capítulo
            </label>
            {scope === "chapter" && (
              <select value={chapter} onChange={(e) => setChapter(e.target.value)} aria-label="Capítulo">
                {chapters.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "pages"} onChange={() => setScope("pages")} /> Rango de páginas
            </label>
            {scope === "pages" && (
              <span className="inline">
                <input inputMode="numeric" value={fromPage} onChange={(e) => setFromPage(e.target.value)} aria-label="Desde" /> –
                <input inputMode="numeric" value={toPage} onChange={(e) => setToPage(e.target.value)} aria-label="Hasta" />
              </span>
            )}
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "color"} onChange={() => setScope("color")} /> Un color
            </label>
            {scope === "color" && (
              <select value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color">
                {palette.map((c) => (
                  <option key={c.id} value={c.hex}>
                    {colorLabel(c.hex, palette)}
                  </option>
                ))}
              </select>
            )}
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "commented"} onChange={() => setScope("commented")} /> Solo con comentarios
            </label>
            <label className="radio">
              <input type="radio" name="scope" checked={scope === "manual"} onChange={() => setScope("manual")} /> Selección manual ({manualSelection.size})
            </label>
            {scope === "manual" && manualSelection.size === 0 && <p className="muted small">Usa «Elegir» en el panel de anotaciones para marcar las que quieras exportar.</p>}
          </fieldset>
          {(format === "markdown" || format === "txt") && (
            <fieldset>
              <legend>Agrupar por</legend>
              <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)} aria-label="Agrupar por">
                <option value="chapter">Capítulo</option>
                <option value="color">Color</option>
                <option value="page">Página</option>
                <option value="none">Sin agrupar</option>
              </select>
            </fieldset>
          )}
          <label className="radio">
            <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} /> Incluir notas y dibujos sin texto
          </label>
        </div>
        <textarea className="export-preview" readOnly value={result?.text ?? "Reconstruyendo los fragmentos subrayados…"} aria-label="Vista previa" data-testid="export-preview" />
      </div>
    </Modal>
  );
}
