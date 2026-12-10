import { useMemo, useState } from "react";
import type { OutlineNode } from "../pdf/outline";
import { flattenOutline } from "../pdf/outline";
import { Icon } from "./Icon";

export function OutlinePanel({ outline, currentPage, onNavigate }: { outline: OutlineNode[]; currentPage: number; onNavigate: (n: OutlineNode) => void }) {
  // Current entry: last one whose page is <= current page.
  const currentId = useMemo(() => {
    let id: string | null = null;
    for (const { node } of flattenOutline(outline).filter((e) => e.node.pageIndex !== null).sort((a, b) => a.node.pageIndex! - b.node.pageIndex!)) {
      if (node.pageIndex! <= currentPage - 1) id = node.id;
    }
    return id;
  }, [outline, currentPage]);

  if (!outline.length) {
    return <p className="panel-empty">Este documento no tiene índice (marcadores). Usa las miniaturas o la búsqueda para navegar.</p>;
  }
  return (
    <nav className="outline" aria-label="Índice del documento" data-testid="outline">
      <ul>
        {outline.map((n) => (
          <OutlineItem key={n.id} node={n} currentId={currentId} onNavigate={onNavigate} />
        ))}
      </ul>
    </nav>
  );
}

function OutlineItem({ node, currentId, onNavigate }: { node: OutlineNode; currentId: string | null; onNavigate: (n: OutlineNode) => void }) {
  const [open, setOpen] = useState(node.depth < 1);
  const has = node.children.length > 0;
  return (
    <li>
      <div className={`outline-row ${node.id === currentId ? "current" : ""}`} style={{ paddingLeft: 6 + node.depth * 14 }}>
        {has ? (
          <button type="button" className="outline-twisty" aria-label={open ? "Contraer" : "Expandir"} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? "down" : "right"} size={14} />
          </button>
        ) : (
          <span className="outline-twisty" />
        )}
        <button type="button" className="outline-link" onClick={() => onNavigate(node)} title={node.title}>
          <span className="outline-title">{node.title}</span>
          {node.pageIndex !== null && <span className="outline-page">{node.pageIndex + 1}</span>}
        </button>
      </div>
      {has && open && (
        <ul>
          {node.children.map((c) => (
            <OutlineItem key={c.id} node={c} currentId={currentId} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </li>
  );
}
