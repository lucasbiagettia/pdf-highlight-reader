import { useState } from "react";
import { Modal } from "./Modal";
import { ACTIONS, prettyCombo, type Bindings } from "../keyboard/shortcuts";
import type { ConflictInfo } from "../save/errors";

export function HelpDialog({ bindings, onClose, onEdit }: { bindings: Bindings; onClose: () => void; onEdit: () => void }) {
  const groups = [...new Set(ACTIONS.map((a) => a.group))];
  return (
    <Modal
      title="Atajos de teclado"
      onClose={onClose}
      wide
      testId="help-dialog"
      footer={
        <button type="button" className="primary-btn" onClick={onEdit}>
          Personalizar atajos
        </button>
      }
    >
      <div className="help-grid">
        {groups.map((g) => (
          <section key={g}>
            <h3>{g}</h3>
            <dl>
              {ACTIONS.filter((a) => a.group === g).map((a) => (
                <div key={a.id} className="help-row">
                  <dt>{a.label}</dt>
                  <dd>{bindings[a.id].length ? bindings[a.id].map((c) => <kbd key={c}>{prettyCombo(c)}</kbd>) : <span className="muted">—</span>}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="muted small">
        Con texto seleccionado, 1–5 subrayan con ese color. Sin selección, fijan el color activo (o cambian el color del subrayado seleccionado). Los atajos no se ejecutan mientras escribes en
        un campo de texto.
      </p>
    </Modal>
  );
}

export function GoToDialog({ total, onGo, onClose }: { total: number; onGo: (label: string) => boolean; onClose: () => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState(false);
  return (
    <Modal title="Ir a la página" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (onGo(v.trim())) onClose();
          else setErr(true);
        }}
        className="goto-form"
      >
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={`1 – ${total}`} aria-label="Número o etiqueta de página" />
        <button type="submit" className="primary-btn">
          Ir
        </button>
      </form>
      {err && <p className="warn">Página no encontrada.</p>}
    </Modal>
  );
}

export function ConflictDialog({
  info,
  kind,
  onOverwrite,
  onCopy,
  onDownload,
  onCancel,
}: {
  info: ConflictInfo;
  kind: "file" | "drive";
  onOverwrite: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title="El archivo cambió en otro lugar"
      onClose={onCancel}
      testId="conflict-dialog"
      footer={
        <>
          <button type="button" className="text-btn" onClick={onCancel}>
            Decidir después
          </button>
          <button type="button" className="text-btn" onClick={onDownload}>
            Descargar mi versión
          </button>
          <button type="button" className="text-btn" onClick={onCopy} data-testid="conflict-copy">
            {kind === "drive" ? "Guardar como copia en Drive" : "Guardar como…"}
          </button>
          <button type="button" className="primary-btn danger" onClick={onOverwrite} data-testid="conflict-overwrite">
            Sobrescribir
          </button>
        </>
      }
    >
      <p>{info.detail}</p>
      {info.remoteModified && <p className="muted">Modificación remota: {new Date(info.remoteModified).toLocaleString()}</p>}
      <p>
        Tus cambios no se perdieron: están en memoria y en la copia de recuperación local. «Sobrescribir» reemplaza la otra versión con la tuya; «Guardar como copia» conserva ambas.
      </p>
    </Modal>
  );
}

export function RecoveryDialog({ name, savedAt, onRecover, onDiscard }: { name: string; savedAt: number; onRecover: () => void; onDiscard: () => void }) {
  return (
    <Modal
      title="Cambios sin guardar"
      onClose={onDiscard}
      testId="recovery-dialog"
      footer={
        <>
          <button type="button" className="text-btn danger" onClick={onDiscard} data-testid="recovery-discard">
            Descartar
          </button>
          <button type="button" className="primary-btn" onClick={onRecover} data-testid="recovery-accept">
            Recuperar cambios
          </button>
        </>
      }
    >
      <p>
        Se encontró una copia de recuperación de <strong>{name}</strong> del {new Date(savedAt).toLocaleString()} con anotaciones que no llegaron a guardarse en el archivo.
      </p>
      <p className="muted">Al recuperarla, los cambios quedarán pendientes de guardar en el archivo original.</p>
    </Modal>
  );
}

export function ConfirmCloseDialog({ onSave, onDiscard, onCancel }: { onSave: () => void; onDiscard: () => void; onCancel: () => void }) {
  return (
    <Modal
      title="Hay cambios sin guardar"
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="text-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="text-btn danger" onClick={onDiscard}>
            Cerrar sin guardar
          </button>
          <button type="button" className="primary-btn" onClick={onSave}>
            Guardar y cerrar
          </button>
        </>
      }
    >
      <p>El documento tiene anotaciones que todavía no se guardaron en el archivo. Si cierras sin guardar, quedará una copia de recuperación en este navegador.</p>
    </Modal>
  );
}

export function DriveSetupDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Google Drive no está configurado" onClose={onClose} testId="drive-setup-dialog">
      <p>La integración con Google Drive es opcional y requiere tus propias credenciales de Google Cloud (gratuitas). Sin ellas, Marginalia funciona completo en modo local.</p>
      <ol className="steps">
        <li>Crea un proyecto en Google Cloud Console y habilita «Google Drive API» y «Google Picker API».</li>
        <li>Configura la pantalla de consentimiento OAuth y crea un ID de cliente OAuth de tipo «Aplicación web» con el origen autorizado http://localhost:5173.</li>
        <li>Crea una clave de API restringida a Google Picker API y al mismo origen.</li>
        <li>Copia .env.example a .env y completa VITE_GOOGLE_CLIENT_ID, VITE_GOOGLE_API_KEY y VITE_GOOGLE_APP_ID (número de proyecto).</li>
        <li>Reinicia «npm run dev».</li>
      </ol>
      <p className="muted">La guía detallada está en GOOGLE_DRIVE_SETUP.md.</p>
    </Modal>
  );
}

export function ErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <Modal title="No se pudo completar la operación" onClose={onClose}>
      <p className="error-text">{message}</p>
    </Modal>
  );
}
