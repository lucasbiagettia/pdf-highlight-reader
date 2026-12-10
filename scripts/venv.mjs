import { resolve } from "node:path";

/** Path of the Python interpreter inside .venv-test (POSIX or Windows layout). */
export function venvPython(root) {
  return process.platform === "win32" ? resolve(root, ".venv-test/Scripts/python.exe") : resolve(root, ".venv-test/bin/python");
}
