/**
 * Lazily rendered page thumbnails. Only thumbnails near the viewport are
 * rendered (IntersectionObserver), one at a time, and at most MAX_CACHED
 * canvases are kept in memory, so 1000-page books stay cheap.
 */
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "../pdf/pdfjs";

const WIDTH = 132;
const MAX_CACHED = 120;

export function ThumbnailsPanel({ doc, currentPage, onNavigate }: { doc: PDFDocumentProxy; currentPage: number; onNavigate: (page: number) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const rendered = useRef(new Map<number, HTMLCanvasElement>());
  const order = useRef<number[]>([]);
  const queue = useRef<number[]>([]);
  const busy = useRef(false);
  const visible = useRef(new Set<number>());
  const [, force] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void doc.getPage(1).then((p) => {
      const vp = p.getViewport({ scale: 1 });
      if (!cancelled) setRatio(vp.height / vp.width);
    });
    return () => {
      cancelled = true;
      rendered.current.clear();
      order.current = [];
    };
  }, [doc]);

  const pump = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length) {
        const n = queue.current.shift()!;
        if (!visible.current.has(n) || rendered.current.has(n)) continue;
        const page = await doc.getPage(n);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = (WIDTH * (window.devicePixelRatio || 1)) / vp1.width;
        const vp = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        await page.render({ canvas, viewport: vp, annotationMode: 1 }).promise;
        rendered.current.set(n, canvas);
        order.current.push(n);
        while (order.current.length > MAX_CACHED) {
          const old = order.current.shift()!;
          if (!visible.current.has(old)) rendered.current.delete(old);
          else order.current.push(old);
          if (order.current.length > MAX_CACHED * 2) break;
        }
        force((x) => x + 1);
      }
    } catch {
      /* rendering cancelled (document closed) */
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) {
            visible.current.add(n);
            if (!rendered.current.has(n)) queue.current.push(n);
          } else visible.current.delete(n);
        }
        void pump();
      },
      { root, rootMargin: "300px 0px" },
    );
    root.querySelectorAll("[data-page]").forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, ratio]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-page="${currentPage}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [currentPage]);

  const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1);
  return (
    <div className="thumbs" ref={listRef} data-testid="thumbnails">
      {pages.map((n) => (
        <button key={n} type="button" className={`thumb ${n === currentPage ? "current" : ""}`} data-page={n} onClick={() => onNavigate(n)} aria-label={`Página ${n}`}>
          <span className="thumb-img" style={{ width: WIDTH, height: Math.round(WIDTH * ratio) }}>
            <CanvasSlot canvas={rendered.current.get(n)} />
          </span>
          <span className="thumb-num">{n}</span>
        </button>
      ))}
    </div>
  );
}

function CanvasSlot({ canvas }: { canvas?: HTMLCanvasElement }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren(...(canvas ? [canvas] : []));
  }, [canvas]);
  return <span ref={ref} className="thumb-canvas" />;
}
