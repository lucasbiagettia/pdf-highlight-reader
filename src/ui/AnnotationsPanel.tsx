import { useMemo, useState } from "react";
import { KIND_LABEL, type AnnotationItem } from "../pdf/AnnotationStore";
import { colorLabel, type PaletteColor } from "../util/color";
import { TEXT_NOTICE, NO_CHAPTER } from "../export/exporters";
import { Icon } from "./Icon";

export interface AnnotationsPanelProps {
  items: AnnotationItem[];
  palette: PaletteColor[];
  selectedKey: string | null;
  manualSelection: Set<string>;
  onToggleManual: (key: string) => void;
  onSetManual: (keys: Set<string>) => void;
  onNavigate: (it: AnnotationItem) => void;
  onComment: (it: AnnotationItem) => void;
  onRecolor: (it: AnnotationItem, hex: string) => void;
  onDelete: (it: AnnotationItem) => void;
  onExport: () => void;
}

type Sort = "position" | "date";

export function AnnotationsPanel(p: AnnotationsPanelProps) {
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [chapter, setChapter] = useState<string>("");
  const [fromPage, setFromPage] = useState("");
  const [toPage, setToPage] = useState("");
  const [onlyCommented, setOnlyCommented] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("position");
  const [selecting, setSelecting] = useState(false);

  const chapters = useMemo(() => [...new Set(p.items.map((i) => i.chapter ?? NO_CHAPTER))], [p.items]);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const from = Number(fromPage) || 1;
    const to = Number(toPage) || Infinity;
    const list = p.items.filter((it) => {
      if (colorFilter && colorLabel(it.color, p.palette) !== colorFilter) return false;
      if (chapter && (it.chapter ?? NO_CHAPTER) !== chapter) return false;
      if (it.pageIndex + 1 < from || it.pageIndex + 1 > to) return false;
      if (onlyCommented && !it.comment) return false;
      if (q && !`${it.text ?? ""} ${it.comment ?? ""}`.toLocaleLowerCase().includes(q)) return false;
      return true;
    });
    if (sort === "date") list.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    return list;
  }, [p.items, p.palette, colorFilter, chapter, fromPage, toPage, onlyCommented, query, sort]);

  const colorNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const c of p.palette) names.set(c.name, c.hex);
    for (const it of p.items) {
      const n = colorLabel(it.color, p.palette);
      if (!names.has(n) && it.color) names.set(n, it.color);
    }
    return [...names];
  }, [p.items, p.palette]);

  const filtersActive = !!(colorFilter || chapter || fromPage || toPage || onlyCommented || query);

  return (
    <section className="annotations" aria-label="Anotaciones" data-testid="annotations-panel">
      <div className="ann-head">
        <h2>
          Anotaciones <span className="count">{filtered.length !== p.items.length ? `${filtered.length} de ${p.items.length}` : p.items.length}</span>
        </h2>
        <div className="ann-head-actions">
          <button type="button" className={`text-btn ${selecting ? "active" : ""}`} onClick={() => setSelecting(!selecting)} title="Elegir anotaciones para exportar">
            {selecting ? `Elegidas: ${p.manualSelection.size}` : "Elegir"}
          </button>
          <button type="button" className="icon-btn" onClick={p.onExport} title="Exportar (E)" aria-label="Exportar anotaciones">
            <Icon name="export" />
          </button>
        </div>
      </div>

      <div className="ann-filters">
        <input className="ann-search" type="search" placeholder="Filtrar por texto…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filtrar por texto" />
        <div className="chips" role="group" aria-label="Filtrar por color">
          {colorNames.map(([name, hex]) => (
            <button key={name} type="button" className={`chip ${colorFilter === name ? "active" : ""}`} onClick={() => setColorFilter(colorFilter === name ? null : name)} title={name} aria-pressed={colorFilter === name}>
              <span className="chip-dot" style={{ background: hex }} />
              {name}
            </button>
          ))}
        </div>
        <div className="ann-row">
          <select value={chapter} onChange={(e) => setChapter(e.target.value)} aria-label="Filtrar por capítulo">
            <option value="">Todos los capítulos</option>
            {chapters.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="ann-row">
          <label className="mini">
            Págs.
            <input inputMode="numeric" value={fromPage} onChange={(e) => setFromPage(e.target.value.replace(/\D/g, ""))} placeholder="desde" aria-label="Desde la página" />
            –
            <input inputMode="numeric" value={toPage} onChange={(e) => setToPage(e.target.value.replace(/\D/g, ""))} placeholder="hasta" aria-label="Hasta la página" />
          </label>
          <label className="mini check">
            <input type="checkbox" checked={onlyCommented} onChange={(e) => setOnlyCommented(e.target.checked)} /> Con comentario
          </label>
        </div>
        <div className="ann-row">
          <label className="mini">
            Ordenar
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar">
              <option value="position">por posición</option>
              <option value="date">por fecha</option>
            </select>
          </label>
          {filtersActive && (
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setColorFilter(null);
                setChapter("");
                setFromPage("");
                setToPage("");
                setOnlyCommented(false);
                setQuery("");
              }}
            >
              Limpiar filtros
            </button>
          )}
          {selecting && (
            <button type="button" className="text-btn" onClick={() => p.onSetManual(new Set(filtered.map((i) => i.key)))}>
              Elegir visibles
            </button>
          )}
        </div>
      </div>

      <ol className="ann-list">
        {filtered.length === 0 && <li className="panel-empty">{p.items.length ? "Ninguna anotación coincide con los filtros." : "Selecciona texto y presiona 1–5 para subrayar."}</li>}
        {filtered.map((it) => (
          <li key={it.key} className={`ann-item ${p.selectedKey === it.key ? "selected" : ""}`} data-testid="annotation-item" data-page={it.pageIndex + 1}>
            {selecting && (
              <input type="checkbox" className="ann-check" checked={p.manualSelection.has(it.key)} onChange={() => p.onToggleManual(it.key)} aria-label="Incluir en la exportación" />
            )}
            <button type="button" className="ann-body" onClick={() => p.onNavigate(it)}>
              <span className="ann-bar" style={{ background: it.color ?? "var(--muted)" }} />
              <span className="ann-meta">
                <span>p. {it.pageLabel}</span>
                <span>· {colorLabel(it.color, p.palette)}</span>
                {it.kind !== "highlight" && <span>· {KIND_LABEL[it.kind]}</span>}
                {it.chapter && <span className="ann-chapter" title={it.section ?? it.chapter}>· {it.chapter}</span>}
              </span>
              {it.kind !== "note" && (
                <span className={`ann-text ${it.text ? "" : "missing"}`} data-testid="annotation-text">
                  {it.textStatus === "pending" ? "…" : it.text ?? TEXT_NOTICE[it.textStatus] ?? TEXT_NOTICE.unavailable}
                </span>
              )}
              {it.comment && (
                <span className="ann-comment" data-testid="annotation-comment">
                  {it.comment}
                </span>
              )}
              <span className="ann-date">
                {it.createdAt ? it.createdAt.toLocaleString() : ""}
                {it.author ? ` · ${it.author}` : ""}
              </span>
            </button>
            {it.editable && (
              <div className="ann-actions">
                {p.palette.slice(0, 5).map((c) => (
                  <button key={c.id} type="button" className="mini-swatch" style={{ background: c.hex }} onClick={() => p.onRecolor(it, c.hex)} title={`Cambiar a ${c.name}`} aria-label={`Cambiar a ${c.name}`} />
                ))}
                <button type="button" className="icon-btn sm" onClick={() => p.onComment(it)} title="Comentario" aria-label="Editar comentario">
                  <Icon name="comment" size={15} />
                </button>
                <button type="button" className="icon-btn sm" onClick={() => p.onDelete(it)} title="Eliminar" aria-label="Eliminar anotación">
                  <Icon name="trash" size={15} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
