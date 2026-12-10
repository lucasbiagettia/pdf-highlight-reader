import type { RecentDoc } from "../storage/recents";
import { Icon } from "./Icon";

export function StartScreen({
  recents,
  driveConfigured,
  onOpenLocal,
  onOpenDrive,
  onOpenSample,
  onOpenRecent,
  onForgetRecent,
  onHelp,
  onSettings,
}: {
  recents: RecentDoc[];
  driveConfigured: boolean;
  onOpenLocal: () => void;
  onOpenDrive: () => void;
  onOpenSample: () => void;
  onOpenRecent: (r: RecentDoc) => void;
  onForgetRecent: (r: RecentDoc) => void;
  onHelp: () => void;
  onSettings: () => void;
}) {
  return (
    <div className="start" data-testid="start-screen">
      <div className="start-inner">
        <h1 className="brand">Marginalia</h1>
        <p className="tagline">Lectura activa de libros en PDF. Tus subrayados quedan guardados dentro del archivo.</p>
        <div className="dropzone" aria-label="Arrastra un PDF aquí">
          <p>Arrastra un PDF aquí</p>
          <div className="start-actions">
            <button type="button" className="primary-btn big" onClick={onOpenLocal} data-testid="open-local">
              <Icon name="open" /> Abrir PDF <kbd>Ctrl+O</kbd>
            </button>
            <button type="button" className="text-btn big" onClick={onOpenDrive} data-testid="open-drive" title={driveConfigured ? "Abrir desde Google Drive" : "Google Drive no está configurado"}>
              <Icon name="cloud" /> Google Drive{!driveConfigured && <span className="muted"> (configurar)</span>}
            </button>
            <button type="button" className="text-btn big" onClick={onOpenSample} data-testid="open-sample">
              <Icon name="book" /> PDF de prueba
            </button>
          </div>
        </div>
        {recents.length > 0 && (
          <section className="recents" aria-label="Documentos recientes">
            <h2>Recientes</h2>
            <ul>
              {recents.map((r) => (
                <li key={r.key}>
                  <button type="button" className="recent" onClick={() => onOpenRecent(r)} data-testid="recent-item">
                    <span className="recent-name">{r.title || r.name}</span>
                    <span className="recent-meta">
                      {r.source.kind === "drive" ? "Google Drive" : r.source.kind === "local-handle" ? "Archivo local" : r.source.kind === "sample" ? "Ejemplo" : "Copia en el navegador"} · p. {r.page || 1}/{r.numPages} ·{" "}
                      {new Date(r.lastOpened).toLocaleDateString()}
                    </span>
                  </button>
                  <button type="button" className="icon-btn sm" onClick={() => onForgetRecent(r)} aria-label={`Quitar ${r.name} de recientes`} title="Quitar de recientes">
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="start-foot">
          <button type="button" className="text-btn" onClick={onHelp}>
            <Icon name="keyboard" /> Atajos (?)
          </button>
          <button type="button" className="text-btn" onClick={onSettings}>
            <Icon name="settings" /> Configuración
          </button>
        </div>
      </div>
    </div>
  );
}
