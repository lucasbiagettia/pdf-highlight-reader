import { useMemo, useState } from "react";
import { Modal } from "./Modal";
import { ACTIONS, RESERVED, comboFromEvent, findConflicts, prettyCombo, resolveBindings, type ActionId } from "../keyboard/shortcuts";
import { DEFAULT_PREFS, type Preferences } from "../storage/prefs";
import { DEFAULT_PALETTE, normalizeHex } from "../util/color";

type Tab = "shortcuts" | "colors" | "general";

export function SettingsDialog({ prefs, onChange, onClose, initialTab = "shortcuts" }: { prefs: Preferences; onChange: (p: Preferences) => void; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <Modal title="Configuración" onClose={onClose} wide testId="settings-dialog">
      <div className="tabs" role="tablist">
        {(
          [
            ["shortcuts", "Atajos de teclado"],
            ["colors", "Colores"],
            ["general", "General"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "shortcuts" && <ShortcutsEditor prefs={prefs} onChange={onChange} />}
      {tab === "colors" && <ColorsEditor prefs={prefs} onChange={onChange} />}
      {tab === "general" && <GeneralEditor prefs={prefs} onChange={onChange} />}
    </Modal>
  );
}

function ShortcutsEditor({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  const bindings = useMemo(() => resolveBindings(prefs.shortcuts), [prefs.shortcuts]);
  const conflicts = useMemo(() => findConflicts(bindings), [bindings]);
  const [capturing, setCapturing] = useState<{ id: ActionId; index: number } | null>(null);
  const [filter, setFilter] = useState("");

  const setFor = (id: ActionId, combos: string[]) => {
    const def = ACTIONS.find((a) => a.id === id)!.defaults;
    const same = combos.length === def.length && combos.every((c, i) => c === def[i]);
    const next = { ...prefs.shortcuts };
    if (same) delete next[id];
    else next[id] = combos;
    onChange({ ...prefs, shortcuts: next });
  };

  const groups = [...new Set(ACTIONS.map((a) => a.group))];
  const f = filter.trim().toLowerCase();
  return (
    <div className="shortcuts-editor">
      <div className="se-top">
        <input type="search" placeholder="Buscar acción…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Buscar acción" />
        <button type="button" className="text-btn" onClick={() => onChange({ ...prefs, shortcuts: {} })} data-testid="shortcuts-reset">
          Restaurar todos los valores predeterminados
        </button>
      </div>
      {conflicts.size > 0 && (
        <p className="warn" role="alert" data-testid="shortcut-conflict">
          Conflictos: {[...conflicts].map(([c, ids]) => `${prettyCombo(c)} → ${ids.map((i) => ACTIONS.find((a) => a.id === i)!.label).join(" / ")}`).join("; ")}. Solo se ejecutará la primera acción.
        </p>
      )}
      {groups.map((g) => {
        const actions = ACTIONS.filter((a) => a.group === g && (!f || a.label.toLowerCase().includes(f)));
        if (!actions.length) return null;
        return (
          <div key={g} className="se-group">
            <h3>{g}</h3>
            <table>
              <tbody>
                {actions.map((a) => {
                  const combos = bindings[a.id];
                  return (
                    <tr key={a.id} data-action={a.id}>
                      <td className="se-label">{a.label}</td>
                      <td className="se-keys">
                        {combos.length === 0 && <span className="muted">Desactivado</span>}
                        {combos.map((c, i) =>
                          capturing?.id === a.id && capturing.index === i ? (
                            <CaptureBox key={i} onDone={(combo) => {
                              setCapturing(null);
                              if (combo) setFor(a.id, combos.map((x, j) => (j === i ? combo : x)));
                            }} />
                          ) : (
                            <span key={i} className={`kbd-chip ${conflicts.has(c) ? "conflict" : ""}`} title={RESERVED[c] ? `Reservado por el navegador: ${RESERVED[c]}` : conflicts.has(c) ? "En conflicto con otra acción" : ""}>
                              <button type="button" className="kbd-edit" onClick={() => setCapturing({ id: a.id, index: i })} title="Cambiar">
                                <kbd>{prettyCombo(c)}</kbd>
                              </button>
                              <button type="button" className="kbd-remove" onClick={() => setFor(a.id, combos.filter((_, j) => j !== i))} aria-label={`Quitar ${prettyCombo(c)}`} title="Quitar">
                                ×
                              </button>
                              {RESERVED[c] && <span className="reserved">⚠</span>}
                            </span>
                          ),
                        )}
                        {capturing?.id === a.id && capturing.index === combos.length && (
                          <CaptureBox onDone={(combo) => {
                            setCapturing(null);
                            if (combo && !combos.includes(combo)) setFor(a.id, [...combos, combo]);
                          }} />
                        )}
                      </td>
                      <td className="se-actions">
                        <button type="button" className="text-btn" onClick={() => setCapturing({ id: a.id, index: combos.length })} data-testid={`add-shortcut-${a.id}`}>
                          Agregar
                        </button>
                        {combos.length > 0 && (
                          <button type="button" className="text-btn" onClick={() => setFor(a.id, [])}>
                            Desactivar
                          </button>
                        )}
                        {prefs.shortcuts[a.id] && (
                          <button type="button" className="text-btn" onClick={() => setFor(a.id, a.defaults)}>
                            Predeterminado
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="muted small">
        Limitaciones del navegador: Ctrl+W, Ctrl+T, Ctrl+N, Ctrl+Tab y Ctrl+Q no pueden reasignarse. En pantalla completa, Esc queda disponible para la aplicación cuando el navegador
        soporta Keyboard Lock (Chromium); de lo contrario, Esc sale de la pantalla completa. Consulta KEYBOARD_SHORTCUTS.md.
      </p>
    </div>
  );
}

function CaptureBox({ onDone }: { onDone: (combo: string | null) => void }) {
  return (
    <input
      className="capture"
      autoFocus
      readOnly
      value="Presiona la combinación…"
      data-capture="1"
      data-testid="shortcut-capture"
      onBlur={() => onDone(null)}
      onKeyDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) return onDone(null);
        const combo = comboFromEvent(e.nativeEvent);
        if (combo) onDone(combo);
      }}
    />
  );
}

function ColorsEditor({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  const update = (i: number, patch: Partial<{ name: string; hex: string }>) =>
    onChange({ ...prefs, palette: prefs.palette.map((c, j) => (j === i ? { ...c, ...patch, hex: patch.hex ? normalizeHex(patch.hex) : c.hex } : c)) });
  return (
    <div className="colors-editor">
      <p className="muted small">Los colores 1–5 se asignan a los atajos 1–5. Los cambios se aplican a los subrayados nuevos; los colores de la paleta del editor de PDF.js se actualizan al reabrir el documento.</p>
      {prefs.palette.map((c, i) => (
        <div key={c.id} className="color-row">
          <span className="color-index">{i + 1}</span>
          <input type="color" value={c.hex.toLowerCase()} onChange={(e) => update(i, { hex: e.target.value })} aria-label={`Color ${i + 1}`} />
          <input type="text" value={c.name} onChange={(e) => update(i, { name: e.target.value })} aria-label={`Nombre del color ${i + 1}`} />
          <code>{c.hex}</code>
        </div>
      ))}
      <button type="button" className="text-btn" onClick={() => onChange({ ...prefs, palette: DEFAULT_PALETTE })}>
        Restaurar colores predeterminados
      </button>
    </div>
  );
}

function GeneralEditor({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  return (
    <div className="general-editor">
      <label className="row">
        Tema
        <select value={prefs.theme} onChange={(e) => onChange({ ...prefs, theme: e.target.value as Preferences["theme"] })}>
          <option value="light">Claro</option>
          <option value="sepia">Sepia</option>
          <option value="dark">Oscuro</option>
        </select>
      </label>
      <label className="row check">
        <input type="checkbox" checked={prefs.autosave} onChange={(e) => onChange({ ...prefs, autosave: e.target.checked })} />
        Autoguardado
      </label>
      <label className="row">
        Esperar antes de autoguardar
        <select value={prefs.autosaveDelayMs} onChange={(e) => onChange({ ...prefs, autosaveDelayMs: Number(e.target.value) })}>
          {[1000, 2500, 5000, 10000, 30000].map((ms) => (
            <option key={ms} value={ms}>
              {ms / 1000} s
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        Vista predeterminada
        <select value={prefs.defaultSpread} onChange={(e) => onChange({ ...prefs, defaultSpread: e.target.value as Preferences["defaultSpread"] })}>
          <option value="single">Una página</option>
          <option value="double">Dos páginas</option>
        </select>
      </label>
      <label className="row">
        Desplazamiento predeterminado
        <select value={prefs.defaultScroll} onChange={(e) => onChange({ ...prefs, defaultScroll: e.target.value as Preferences["defaultScroll"] })}>
          <option value="continuous">Continuo</option>
          <option value="paged">Página por página</option>
        </select>
      </label>
      <label className="row check">
        <input type="checkbox" checked={prefs.coverAlone} onChange={(e) => onChange({ ...prefs, coverAlone: e.target.checked })} />
        En dos páginas, mostrar la portada sola
      </label>
      <label className="row check">
        <input type="checkbox" checked={prefs.showSelectionMenu} onChange={(e) => onChange({ ...prefs, showSelectionMenu: e.target.checked })} />
        Mostrar menú de colores al seleccionar texto
      </label>
      <label className="row check">
        <input type="checkbox" checked={prefs.revealToolbarOnEdge} onChange={(e) => onChange({ ...prefs, revealToolbarOnEdge: e.target.checked })} />
        En pantalla completa, mostrar la barra al acercar el puntero al borde superior
      </label>
      <button type="button" className="text-btn" onClick={() => onChange({ ...DEFAULT_PREFS, shortcuts: prefs.shortcuts, palette: prefs.palette })}>
        Restaurar preferencias generales
      </button>
    </div>
  );
}
