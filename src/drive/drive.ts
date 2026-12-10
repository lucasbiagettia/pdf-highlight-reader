/**
 * Google Drive integration (optional).
 *
 *  - Authentication: Google Identity Services token model, scope
 *    `drive.file` (access only to files the user picks or the app creates).
 *  - File selection: official Google Picker.
 *  - Content: Drive REST API v3 (download with alt=media, in-place update
 *    with uploadType=media on the same file id, multipart create for copies).
 *  - Access tokens live in memory only (never LocalStorage/IndexedDB).
 *  - Conflicts: before each upload the remote md5Checksum/version is compared
 *    with the one we last saw; a mismatch raises ConflictError so the UI can
 *    offer overwrite / save a copy / keep local.
 *
 * Without VITE_GOOGLE_* variables the integration is disabled and the app
 * works fully in local mode.
 */
import { AuthError, ConflictError, OfflineError } from "../save/errors";

const env = import.meta.env;
export const driveConfig = {
  clientId: (env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || "",
  apiKey: (env.VITE_GOOGLE_API_KEY as string | undefined)?.trim() || "",
  appId: (env.VITE_GOOGLE_APP_ID as string | undefined)?.trim() || "",
};

export const isDriveConfigured = () => !!(driveConfig.clientId && driveConfig.apiKey && driveConfig.appId);

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const META_FIELDS = "id,name,mimeType,version,modifiedTime,md5Checksum,size,parents,capabilities(canEdit)";

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  version?: string;
  modifiedTime?: string;
  md5Checksum?: string;
  size?: string;
  parents?: string[];
  capabilities?: { canEdit?: boolean };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
    gapi?: any;
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing?.dataset.loaded) return resolve();
    const s = existing ?? document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    if (!existing) document.head.appendChild(s);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DriveClient {
  private token: { value: string; expiresAt: number } | null = null;
  private tokenClient: any = null;
  private loading: Promise<void> | null = null;

  get signedIn() {
    return !!this.token && this.token.expiresAt > Date.now();
  }

  private async ensureGis() {
    if (!window.google?.accounts?.oauth2) await loadScript("https://accounts.google.com/gsi/client");
  }

  private async ensurePicker() {
    if (window.google?.picker) return;
    if (!window.gapi) await loadScript("https://apis.google.com/js/api.js");
    await new Promise<void>((resolve, reject) =>
      window.gapi.load("picker", { callback: () => resolve(), onerror: () => reject(new Error("No se pudo cargar Google Picker")) }),
    );
  }

  load() {
    if (!isDriveConfigured()) return Promise.reject(new Error("Google Drive no está configurado"));
    this.loading ??= Promise.all([this.ensureGis(), this.ensurePicker()]).then(() => undefined);
    this.loading.catch(() => (this.loading = null));
    return this.loading;
  }

  /** Obtains an access token. `interactive` allows showing the consent popup. */
  async getToken(interactive: boolean): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    await this.load();
    return new Promise<string>((resolve, reject) => {
      this.tokenClient ??= window.google.accounts.oauth2.initTokenClient({
        client_id: driveConfig.clientId,
        scope: SCOPE,
        callback: () => {},
      });
      this.tokenClient.callback = (resp: any) => {
        if (resp?.error || !resp?.access_token) {
          reject(new AuthError(resp?.error_description || resp?.error || "No se pudo obtener autorización de Google"));
          return;
        }
        this.token = { value: resp.access_token, expiresAt: Date.now() + (Number(resp.expires_in ?? 3600) - 60) * 1000 };
        resolve(resp.access_token);
      };
      this.tokenClient.error_callback = (err: any) => reject(new AuthError(err?.message || err?.type || "Autorización cancelada"));
      try {
        this.tokenClient.requestAccessToken({ prompt: interactive && !this.token ? "consent" : "" });
      } catch (e) {
        reject(new AuthError((e as Error).message));
      }
    });
  }

  signOut() {
    const t = this.token?.value;
    this.token = null;
    if (t) window.google?.accounts?.oauth2?.revoke?.(t, () => {});
  }

  /** Opens the Google Picker restricted to PDF files. */
  async pickPdf(): Promise<{ id: string; name: string } | null> {
    const token = await this.getToken(true);
    await this.load();
    const g = window.google;
    return new Promise((resolve) => {
      const view = new g.picker.DocsView(g.picker.ViewId.DOCS).setMimeTypes("application/pdf").setIncludeFolders(true).setSelectFolderEnabled(false);
      const picker = new g.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(token)
        .setDeveloperKey(driveConfig.apiKey)
        .setAppId(driveConfig.appId)
        .setLocale("es")
        .setTitle("Selecciona un PDF")
        .setCallback((data: any) => {
          const action = data[g.picker.Response.ACTION];
          if (action === g.picker.Action.PICKED) {
            const doc = data[g.picker.Response.DOCUMENTS][0];
            resolve({ id: doc[g.picker.Document.ID], name: doc[g.picker.Document.NAME] });
          } else if (action === g.picker.Action.CANCEL) resolve(null);
        })
        .build();
      picker.setVisible(true);
    });
  }

  /** fetch with auth, token refresh on 401 and retries on transient errors. */
  private async request(url: string, init: RequestInit = {}, opts: { interactive?: boolean; retries?: number } = {}): Promise<Response> {
    const retries = opts.retries ?? 4;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw new OfflineError();
      let token: string;
      try {
        token = await this.getToken(!!opts.interactive);
      } catch (e) {
        if (e instanceof AuthError) throw e;
        throw new AuthError((e as Error).message);
      }
      let res: Response;
      try {
        res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
      } catch (e) {
        if (attempt < retries) {
          await sleep(500 * 2 ** attempt);
          continue;
        }
        if (typeof navigator !== "undefined" && navigator.onLine === false) throw new OfflineError();
        throw new Error(`Error de red con Google Drive: ${(e as Error).message}`);
      }
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        this.token = null;
        continue;
      }
      if (res.status === 401) throw new AuthError();
      const transient = res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit|userRateLimit/i.test(await res.clone().text()));
      if (transient && attempt < retries) {
        await sleep(500 * 2 ** attempt + Math.random() * 250);
        continue;
      }
      if (!res.ok) {
        let detail = "";
        try {
          detail = (await res.json())?.error?.message ?? "";
        } catch {
          /* ignore */
        }
        throw new Error(`Google Drive respondió ${res.status}${detail ? `: ${detail}` : ""}`);
      }
      return res;
    }
  }

  async getMetadata(id: string, interactive = false): Promise<DriveFileMeta> {
    const res = await this.request(`${API}/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(META_FIELDS)}&supportsAllDrives=true`, {}, { interactive });
    return res.json();
  }

  async download(id: string, interactive = false): Promise<Uint8Array> {
    const res = await this.request(`${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {}, { interactive });
    return new Uint8Array(await res.arrayBuffer());
  }

  /**
   * Replaces the content of an existing file (same file id). Throws
   * ConflictError when the remote content changed since `known`.
   */
  async update(id: string, bytes: Uint8Array, known: Pick<DriveFileMeta, "md5Checksum" | "version"> | null, opts: { interactive: boolean; force?: boolean }): Promise<DriveFileMeta> {
    if (known && !opts.force) {
      const remote = await this.getMetadata(id, opts.interactive);
      const changed = known.md5Checksum && remote.md5Checksum ? known.md5Checksum !== remote.md5Checksum : !!known.version && known.version !== remote.version;
      if (changed) {
        throw new ConflictError({
          remoteModified: remote.modifiedTime ?? null,
          remoteVersion: remote.version ?? null,
          detail: "El archivo de Google Drive cambió desde que lo abriste (por ejemplo, desde otro dispositivo).",
        });
      }
    }
    const res = await this.request(
      `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&supportsAllDrives=true&fields=${encodeURIComponent(META_FIELDS)}`,
      { method: "PATCH", headers: { "Content-Type": "application/pdf" }, body: bytes as unknown as BodyInit },
      { interactive: opts.interactive },
    );
    return res.json();
  }

  /** Creates a new PDF file (used for "save a copy" on conflicts). */
  async create(name: string, bytes: Uint8Array, parents?: string[]): Promise<DriveFileMeta> {
    const boundary = `ar-${Math.random().toString(36).slice(2)}`;
    const meta = JSON.stringify({ name, mimeType: "application/pdf", ...(parents?.length ? { parents } : {}) });
    const head = new TextEncoder().encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`);
    const tail = new TextEncoder().encode(`\r\n--${boundary}--`);
    const body = new Uint8Array(head.length + bytes.length + tail.length);
    body.set(head, 0);
    body.set(bytes, head.length);
    body.set(tail, head.length + bytes.length);
    const res = await this.request(
      `${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=${encodeURIComponent(META_FIELDS)}`,
      { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body: body as unknown as BodyInit },
      { interactive: true },
    );
    return res.json();
  }
}

export const drive = new DriveClient();
