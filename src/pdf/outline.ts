import type { PDFDocumentProxy } from "./pdfjs";

export interface OutlineNode {
  id: string;
  title: string;
  dest: unknown;
  url: string | null;
  pageIndex: number | null;
  /** Top of the destination in user space (null = top of the page). */
  top: number | null;
  depth: number;
  children: OutlineNode[];
}

export interface FlatOutlineEntry {
  node: OutlineNode;
  /** Path of titles from the root, e.g. ["Capítulo 1", "1.1 Colores"]. */
  path: string[];
}

async function resolveDest(doc: PDFDocumentProxy, dest: unknown): Promise<{ pageIndex: number | null; top: number | null }> {
  try {
    let explicit = dest;
    if (typeof dest === "string") explicit = await doc.getDestination(dest);
    if (!Array.isArray(explicit) || explicit.length === 0) return { pageIndex: null, top: null };
    const ref = explicit[0];
    let pageIndex: number | null = null;
    if (typeof ref === "object" && ref !== null) pageIndex = await doc.getPageIndex(ref as never);
    else if (Number.isInteger(ref)) pageIndex = ref as number;
    const kind = (explicit[1] as { name?: string } | undefined)?.name;
    let top: number | null = null;
    if (kind === "XYZ" && typeof explicit[3] === "number") top = explicit[3];
    else if ((kind === "FitH" || kind === "FitBH") && typeof explicit[2] === "number") top = explicit[2];
    else if (kind === "FitR" && typeof explicit[5] === "number") top = explicit[5];
    return { pageIndex, top };
  } catch {
    return { pageIndex: null, top: null };
  }
}

export async function loadOutline(doc: PDFDocumentProxy): Promise<OutlineNode[]> {
  const raw = (await doc.getOutline()) ?? [];
  let counter = 0;
  const convert = async (items: typeof raw, depth: number): Promise<OutlineNode[]> =>
    Promise.all(
      items.map(async (item) => {
        const { pageIndex, top } = item.dest ? await resolveDest(doc, item.dest) : { pageIndex: null, top: null };
        return {
          id: `o${counter++}`,
          title: (item.title || "").trim() || "(sin título)",
          dest: item.dest,
          url: item.url ?? null,
          pageIndex,
          top,
          depth,
          children: await convert(item.items ?? [], depth + 1),
        };
      }),
    );
  return convert(raw, 0);
}

export function flattenOutline(nodes: OutlineNode[], path: string[] = []): FlatOutlineEntry[] {
  const out: FlatOutlineEntry[] = [];
  for (const n of nodes) {
    const p = [...path, n.title];
    out.push({ node: n, path: p });
    out.push(...flattenOutline(n.children, p));
  }
  return out;
}

/**
 * Locates chapters for positions in the document.
 *
 * "Chapter" is the top-level outline entry, except when the outline has a
 * single root with children (typical "Book title > chapters" structure), in
 * which case the second level is used. "Section" is the deepest entry.
 */
export class ChapterLocator {
  private entries: { pageIndex: number; top: number; path: string[] }[];
  private chapterDepth: number;

  constructor(outline: OutlineNode[]) {
    this.chapterDepth = outline.length === 1 && outline[0].children.length > 0 ? 1 : 0;
    this.entries = flattenOutline(outline)
      .filter((e) => e.node.pageIndex !== null)
      .map((e) => ({ pageIndex: e.node.pageIndex!, top: e.node.top ?? Infinity, path: e.path }))
      // Reading order: page ascending, then top descending (PDF y axis up).
      .sort((a, b) => a.pageIndex - b.pageIndex || b.top - a.top);
  }

  get isEmpty() {
    return this.entries.length === 0;
  }

  locate(pageIndex: number, top: number): { chapter: string | null; section: string | null } {
    let found: { path: string[] } | null = null;
    for (const e of this.entries) {
      if (e.pageIndex < pageIndex || (e.pageIndex === pageIndex && e.top >= top - 2)) found = e;
      else break;
    }
    if (!found) return { chapter: null, section: null };
    const chapter = found.path[Math.min(this.chapterDepth, found.path.length - 1)] ?? null;
    const section = found.path[found.path.length - 1] ?? null;
    return { chapter, section };
  }
}
