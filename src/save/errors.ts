export class NeedsPermissionError extends Error {
  constructor(message = "Se necesita permiso para escribir el archivo") {
    super(message);
    this.name = "NeedsPermissionError";
  }
}

export class OfflineError extends Error {
  constructor(message = "Sin conexión") {
    super(message);
    this.name = "OfflineError";
  }
}

export interface ConflictInfo {
  remoteModified: string | null;
  remoteVersion: string | null;
  detail: string;
}

export class ConflictError extends Error {
  constructor(readonly info: ConflictInfo) {
    super(info.detail);
    this.name = "ConflictError";
  }
}

export class AuthError extends Error {
  constructor(message = "La sesión de Google expiró") {
    super(message);
    this.name = "AuthError";
  }
}
