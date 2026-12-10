import type { SaveState } from "../save/SaveManager";

const LABELS: Record<SaveState["status"], string> = {
  saved: "Guardado",
  saving: "Guardando…",
  dirty: "Cambios pendientes",
  offline: "Sin conexión",
  error: "Error al guardar",
  copy: "Copia descargada",
  conflict: "Conflicto",
  new: "Sin guardar",
};

export function SaveIndicator({ state, onClick, compact }: { state: SaveState | null; onClick: () => void; compact?: boolean }) {
  if (!state) return null;
  const label = LABELS[state.status];
  const title = [
    label,
    state.message,
    state.targetLabel ? `Destino: ${state.targetLabel}` : "Sin destino de guardado: Ctrl+S elige dónde guardar",
    state.lastSavedAt ? `Último guardado: ${new Date(state.lastSavedAt).toLocaleTimeString()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <button type="button" className={`save-indicator st-${state.status}`} onClick={onClick} title={title} aria-label={`Estado de guardado: ${label}. ${state.message}`} data-testid="save-indicator" data-status={state.status}>
      <span className="dot" />
      {!compact && <span className="label">{label}</span>}
    </button>
  );
}
