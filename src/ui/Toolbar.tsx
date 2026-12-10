import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Menu, type MenuItem } from "./Menu";
import { SaveIndicator } from "./SaveIndicator";
import type { SaveState } from "../save/SaveManager";
import type { PaletteColor } from "../util/color";
import type { ScrollKind, SpreadKind, ZoomMode } from "../pdf/ReaderController";
import { prettyCombo, type ActionId, type Bindings } from "../keyboard/shortcuts";

export interface ToolbarProps {
  floating: boolean;
  title: string;
  page: number;
  total: number;
  pageLabel: string | null;
  scale: number;
  zoom: ZoomMode;
  spread: SpreadKind;
  scroll: ScrollKind;
  coverAlone: boolean;
  palette: PaletteColor[];
  activeColorId: string;
  continuous: boolean;
  freehand: boolean;
  leftPanel: "outline" | "thumbnails" | null;
  rightPanel: boolean;
  immersive: boolean;
  saveState: SaveState | null;
  bindings: Bindings;
  canBack: boolean;
  menuItems: MenuItem[];
  onAction: (a: ActionId) => void;
  onColor: (id: string) => void;
  onGoTo: (label: string) => void;
  onZoom: (z: ZoomMode) => void;
  onSaveClick: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}

const ZOOM_OPTIONS: { value: string; label: string }[] = [
  { value: "auto", label: "Automático" },
  { value: "page-width", label: "Ajustar al ancho" },
  { value: "page-height", label: "Ajustar a la altura" },
  { value: "page-fit", label: "Página completa" },
  { value: "page-actual", label: "Tamaño real" },
  { value: "0.5", label: "50 %" },
  { value: "0.75", label: "75 %" },
  { value: "1", label: "100 %" },
  { value: "1.25", label: "125 %" },
  { value: "1.5", label: "150 %" },
  { value: "2", label: "200 %" },
  { value: "3", label: "300 %" },
];

export function Toolbar(p: ToolbarProps) {
  const k = (a: ActionId) => (p.bindings[a]?.[0] ? ` (${prettyCombo(p.bindings[a][0])})` : "");
  const [pageInput, setPageInput] = useState(p.pageLabel ?? String(p.page));
  useEffect(() => setPageInput(p.pageLabel ?? String(p.page)), [p.page, p.pageLabel]);
  const zoomValue = typeof p.zoom === "number" ? "custom" : p.zoom;

  return (
    <header className={`toolbar ${p.floating ? "floating" : ""}`} role="toolbar" aria-label="Herramientas" onPointerEnter={p.onPointerEnter} onPointerLeave={p.onPointerLeave} data-testid="toolbar">
      <div className="tb-group">
        <button type="button" className={`icon-btn ${p.leftPanel === "outline" ? "active" : ""}`} onClick={() => p.onAction("panel.outline")} title={`Índice${k("panel.outline")}`} aria-label="Índice" aria-pressed={p.leftPanel === "outline"}>
          <Icon name="sidebar" />
        </button>
        <button type="button" className={`icon-btn hide-sm ${p.leftPanel === "thumbnails" ? "active" : ""}`} onClick={() => p.onAction("panel.thumbnails")} title={`Miniaturas${k("panel.thumbnails")}`} aria-label="Miniaturas" aria-pressed={p.leftPanel === "thumbnails"}>
          <Icon name="grid" />
        </button>
        <span className="tb-title hide-md" title={p.title}>
          {p.title}
        </span>
      </div>

      <div className="tb-group tb-nav">
        <button type="button" className="icon-btn hide-sm" onClick={() => p.onAction("history.back")} disabled={!p.canBack} title={`Volver a la posición anterior${k("history.back")}`} aria-label="Atrás en el historial">
          <Icon name="history" />
        </button>
        <button type="button" className="icon-btn" onClick={() => p.onAction("nav.prevPage")} title={`Página anterior${k("nav.prevPage")}`} aria-label="Página anterior">
          <Icon name="left" />
        </button>
        <form
          className="page-form"
          onSubmit={(e) => {
            e.preventDefault();
            p.onGoTo(pageInput);
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <input className="page-input" aria-label="Página actual" value={pageInput} onChange={(e) => setPageInput(e.target.value)} onFocus={(e) => e.target.select()} inputMode="numeric" data-testid="page-input" />
          <span className="page-total">/ {p.total}</span>
        </form>
        <button type="button" className="icon-btn" onClick={() => p.onAction("nav.nextPage")} title={`Página siguiente${k("nav.nextPage")}`} aria-label="Página siguiente">
          <Icon name="right" />
        </button>
      </div>

      <div className="tb-group tb-colors" role="group" aria-label="Colores de subrayado">
        {p.palette.slice(0, 9).map((c, i) => (
          <button
            key={c.id}
            type="button"
            className={`swatch ${p.activeColorId === c.id ? "active" : ""}`}
            style={{ "--swatch": c.hex } as React.CSSProperties}
            onMouseDown={(e) => e.preventDefault() /* keep the text selection */}
            onClick={() => p.onColor(c.id)}
            title={`${c.name}${p.bindings[`highlight.c${i + 1}` as ActionId]?.[0] ? ` (${prettyCombo(p.bindings[`highlight.c${i + 1}` as ActionId][0])})` : ""}`}
            aria-label={`Subrayar en ${c.name}`}
            aria-pressed={p.activeColorId === c.id}
            data-testid={`swatch-${c.id}`}
          />
        ))}
        <button type="button" className={`icon-btn ${p.continuous ? "active" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => p.onAction("mode.continuous")} title={`Subrayado continuo${k("mode.continuous")}`} aria-label="Subrayado continuo" aria-pressed={p.continuous} data-testid="continuous-toggle">
          <Icon name="highlighter" />
        </button>
        <button type="button" className={`icon-btn hide-sm ${p.freehand ? "active" : ""}`} onClick={() => p.onAction("mode.freehand")} title={`Resaltado manual${k("mode.freehand")}`} aria-label="Resaltado manual" aria-pressed={p.freehand}>
          <Icon name="pen" />
        </button>
      </div>

      <div className="tb-group tb-right">
        <button type="button" className="icon-btn hide-sm" onClick={() => p.onAction("zoom.out")} title={`Reducir${k("zoom.out")}`} aria-label="Reducir zoom">
          <Icon name="minus" />
        </button>
        <select
          className="zoom-select hide-sm"
          aria-label="Zoom"
          value={zoomValue}
          onChange={(e) => {
            const v = e.target.value;
            p.onZoom(/^[\d.]+$/.test(v) ? Number(v) : (v as ZoomMode));
            e.target.blur();
          }}
          data-testid="zoom-select"
        >
          {zoomValue === "custom" && <option value="custom">{Math.round(p.scale * 100)} %</option>}
          {ZOOM_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn hide-sm" onClick={() => p.onAction("zoom.in")} title={`Ampliar${k("zoom.in")}`} aria-label="Aumentar zoom">
          <Icon name="plus" />
        </button>
        <button type="button" className={`icon-btn ${p.spread === "double" ? "active" : ""}`} onClick={() => p.onAction("view.spread")} title={`${p.spread === "double" ? "Ver una página" : "Ver dos páginas"}${k("view.spread")}`} aria-label="Alternar una o dos páginas" aria-pressed={p.spread === "double"} data-testid="spread-toggle">
          <Icon name={p.spread === "double" ? "book" : "page"} />
        </button>
        <button type="button" className={`icon-btn hide-sm ${p.scroll === "paged" ? "active" : ""}`} onClick={() => p.onAction("view.scrollMode")} title={`${p.scroll === "paged" ? "Página por página" : "Desplazamiento continuo"}${k("view.scrollMode")}`} aria-label="Modo de desplazamiento" aria-pressed={p.scroll === "paged"}>
          <Icon name="scroll" />
        </button>
        <button type="button" className="icon-btn" onClick={() => p.onAction("search")} title={`Buscar${k("search")}`} aria-label="Buscar">
          <Icon name="search" />
        </button>
        <button type="button" className={`icon-btn ${p.rightPanel ? "active" : ""}`} onClick={() => p.onAction("panel.annotations")} title={`Anotaciones${k("panel.annotations")}`} aria-label="Anotaciones" aria-pressed={p.rightPanel} data-testid="annotations-toggle">
          <Icon name="list" />
        </button>
        <SaveIndicator state={p.saveState} onClick={p.onSaveClick} compact={p.floating} />
        <Menu label="Más opciones" button={<Icon name="more" />} items={p.menuItems} />
        <button type="button" className="icon-btn" onClick={() => p.onAction("view.fullscreen")} title={`${p.immersive ? "Salir de pantalla completa" : "Pantalla completa"}${k("view.fullscreen")}`} aria-label="Pantalla completa" data-testid="fullscreen-toggle">
          <Icon name={p.immersive ? "shrink" : "expand"} />
        </button>
      </div>
    </header>
  );
}
