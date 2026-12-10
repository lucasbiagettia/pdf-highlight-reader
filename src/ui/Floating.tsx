import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PaletteColor } from "../util/color";
import { Icon } from "./Icon";

/** Positions a floating element above (or below) an anchor rect, inside a container. */
function useAnchoredPosition(anchor: DOMRect | null, container: HTMLElement | null, deps: unknown[] = []) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!anchor || !el || !container) return setPos(null);
    const c = container.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = anchor.left + anchor.width / 2 - w / 2 - c.left;
    left = Math.max(8, Math.min(left, c.width - w - 8));
    let top = anchor.top - h - 10 - c.top;
    if (top < 8) top = anchor.bottom + 10 - c.top;
    top = Math.max(8, Math.min(top, c.height - h - 8));
    setPos({ left, top });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor?.left, anchor?.top, anchor?.width, anchor?.height, container, ...deps]);
  return { ref, pos };
}

export function SelectionMenu({
  anchor,
  container,
  palette,
  onColor,
  onComment,
  onCopy,
}: {
  anchor: DOMRect;
  container: HTMLElement | null;
  palette: PaletteColor[];
  onColor: (hex: string, id: string) => void;
  onComment: () => void;
  onCopy: () => void;
}) {
  const { ref, pos } = useAnchoredPosition(anchor, container);
  return (
    <div ref={ref} className="float-menu" style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }} role="toolbar" aria-label="Subrayar selección" data-testid="selection-menu" onMouseDown={(e) => e.preventDefault()}>
      {palette.slice(0, 9).map((c, i) => (
        <button key={c.id} type="button" className="swatch" style={{ "--swatch": c.hex } as React.CSSProperties} onClick={() => onColor(c.hex, c.id)} title={`${c.name} (${i + 1})`} aria-label={`Subrayar en ${c.name}`} />
      ))}
      <span className="float-sep" />
      <button type="button" className="icon-btn sm" onClick={onComment} title="Subrayar y comentar (C)" aria-label="Subrayar y comentar">
        <Icon name="comment" size={16} />
      </button>
      <button type="button" className="icon-btn sm" onClick={onCopy} title="Copiar texto" aria-label="Copiar texto">
        <Icon name="copy" size={16} />
      </button>
    </div>
  );
}

export function AnnotationMenu({
  getAnchor,
  container,
  palette,
  currentColor,
  onColor,
  onComment,
  onDelete,
  scrollTick,
}: {
  getAnchor: () => DOMRect | null;
  container: HTMLElement | null;
  palette: PaletteColor[];
  currentColor: string | null;
  onColor: (hex: string) => void;
  onComment: () => void;
  onDelete: () => void;
  scrollTick: number;
}) {
  const anchor = getAnchor();
  const { ref, pos } = useAnchoredPosition(anchor, container, [scrollTick]);
  if (!anchor) return null;
  return (
    <div ref={ref} className="float-menu" style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }} role="toolbar" aria-label="Anotación seleccionada" data-testid="annotation-menu" onMouseDown={(e) => e.preventDefault()}>
      {palette.slice(0, 9).map((c) => (
        <button key={c.id} type="button" className={`swatch ${currentColor?.toUpperCase() === c.hex.toUpperCase() ? "active" : ""}`} style={{ "--swatch": c.hex } as React.CSSProperties} onClick={() => onColor(c.hex)} title={c.name} aria-label={`Cambiar a ${c.name}`} />
      ))}
      <span className="float-sep" />
      <button type="button" className="icon-btn sm" onClick={onComment} title="Comentario (C)" aria-label="Comentario">
        <Icon name="comment" size={16} />
      </button>
      <button type="button" className="icon-btn sm" onClick={onDelete} title="Eliminar (Supr)" aria-label="Eliminar anotación" data-testid="annotation-delete">
        <Icon name="trash" size={16} />
      </button>
    </div>
  );
}

export function CommentEditor({
  anchor,
  container,
  initial,
  quote,
  onSave,
  onCancel,
}: {
  anchor: DOMRect | null;
  container: HTMLElement | null;
  initial: string;
  quote: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const { ref, pos } = useAnchoredPosition(anchor ?? (container ? centerRect(container) : null), container);
  useEffect(() => {
    const t = setTimeout(() => taRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <div ref={ref} className="comment-editor" style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }} role="dialog" aria-label="Comentario" data-testid="comment-editor">
      {quote && <blockquote className="comment-quote">{quote.length > 220 ? `${quote.slice(0, 220)}…` : quote}</blockquote>}
      <textarea
        ref={taRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Escribe tu comentario…"
        rows={4}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onSave(text);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        data-testid="comment-textarea"
      />
      <div className="comment-actions">
        <span className="hint">Ctrl+Intro para guardar</span>
        {initial && (
          <button type="button" className="text-btn danger" onClick={() => onSave("")}>
            Quitar
          </button>
        )}
        <button type="button" className="text-btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="primary-btn" onClick={() => onSave(text)} data-testid="comment-save">
          Guardar
        </button>
      </div>
    </div>
  );
}

function centerRect(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return new DOMRect(r.left + r.width / 2, r.top + r.height / 3, 0, 0);
}

export function SearchBar({
  state,
  onSearch,
  onClose,
  inputRef,
}: {
  state: { query: string; current: number; total: number; status: string };
  onSearch: (q: string, opts: { again?: boolean; previous?: boolean; caseSensitive?: boolean; entireWord?: boolean }) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [q, setQ] = useState(state.query);
  const [caseSensitive, setCase] = useState(false);
  const [entireWord, setWord] = useState(false);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputRef]);
  const run = (opts: { again?: boolean; previous?: boolean } = {}) => onSearch(q, { ...opts, caseSensitive, entireWord });
  return (
    <div className="search-bar" role="search" data-testid="search-bar">
      <Icon name="search" size={16} />
      <input
        ref={inputRef}
        value={q}
        placeholder="Buscar en el libro"
        aria-label="Buscar en el libro"
        onChange={(e) => {
          setQ(e.target.value);
          onSearch(e.target.value, { caseSensitive, entireWord });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            run({ again: true, previous: e.shiftKey });
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
        data-testid="search-input"
      />
      <span className="search-count" aria-live="polite">
        {q ? (state.status === "notfound" ? "Sin resultados" : state.total ? `${state.current} de ${state.total}` : state.status === "pending" ? "…" : "") : ""}
      </span>
      <button type="button" className={`text-btn ${caseSensitive ? "active" : ""}`} title="Distinguir mayúsculas" aria-pressed={caseSensitive} onClick={() => { setCase(!caseSensitive); onSearch(q, { caseSensitive: !caseSensitive, entireWord }); }}>
        Aa
      </button>
      <button type="button" className={`text-btn ${entireWord ? "active" : ""}`} title="Palabras completas" aria-pressed={entireWord} onClick={() => { setWord(!entireWord); onSearch(q, { caseSensitive, entireWord: !entireWord }); }}>
        «ab»
      </button>
      <button type="button" className="icon-btn sm" onClick={() => run({ again: true, previous: true })} title="Anterior (Mayús+Intro)" aria-label="Resultado anterior">
        <Icon name="up" size={16} />
      </button>
      <button type="button" className="icon-btn sm" onClick={() => run({ again: true })} title="Siguiente (Intro)" aria-label="Resultado siguiente">
        <Icon name="down" size={16} />
      </button>
      <button type="button" className="icon-btn sm" onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar búsqueda">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
