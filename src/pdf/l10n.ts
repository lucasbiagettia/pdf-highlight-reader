/**
 * Minimal localization service for the PDF.js viewer components.
 *
 * PDF.js' GenericL10n fetches Fluent (.ftl) files that pdfjs-dist does not
 * ship. Marginalia renders its own (Spanish) UI around the viewer and hides
 * the few PDF.js widgets that need strings, so a tiny static dictionary is
 * enough and avoids failed network requests.
 */
const STRINGS: Record<string, string> = {
  "pdfjs-editor-highlight-editor": "Subrayado",
  "pdfjs-editor-highlight-added-alert": "Subrayado agregado",
  "pdfjs-editor-remove-highlight-button": "Eliminar subrayado",
  "pdfjs-highlight-floating-button1": "Subrayar",
  "pdfjs-editor-colorpicker-button": "Cambiar color",
  "pdfjs-editor-colorpicker-yellow": "Amarillo",
  "pdfjs-editor-colorpicker-green": "Verde",
  "pdfjs-editor-colorpicker-blue": "Azul",
  "pdfjs-editor-colorpicker-red": "Rojo",
  "pdfjs-editor-colorpicker-purple": "Violeta",
};

export class StaticL10n {
  getLanguage() {
    return "es";
  }
  getDirection() {
    return "ltr";
  }
  async get(ids: string | string[]) {
    if (Array.isArray(ids)) return ids.map((id) => STRINGS[id] ?? "");
    return STRINGS[ids] ?? "";
  }
  async translate(element: HTMLElement) {
    this.translateSync(element);
  }
  async translateOnce(element: HTMLElement) {
    this.translateSync(element);
  }
  private translateSync(element: HTMLElement) {
    const nodes = [element, ...element.querySelectorAll<HTMLElement>("[data-l10n-id]")];
    for (const node of nodes) {
      const id = node.getAttribute("data-l10n-id");
      const s = id && STRINGS[id];
      if (s && !node.hasAttribute("aria-label")) node.setAttribute("aria-label", s);
    }
  }
  async destroy() {}
  pause() {}
  resume() {}
}
