import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MenuItem {
  label: string;
  hint?: string;
  onSelect?: () => void;
  checked?: boolean;
  disabled?: boolean;
  separator?: boolean;
}

/** Small dropdown menu (click outside / Esc closes). */
export function Menu({ button, items, align = "right", label }: { button: ReactNode; items: MenuItem[]; align?: "left" | "right"; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref} data-menu-open={open || undefined}>
      <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {button}
      </button>
      {open && (
        <div className={`menu menu-${align}`} role="menu">
          {items.map((it, i) =>
            it.separator ? (
              <div key={i} className="menu-sep" role="separator" />
            ) : (
              <button
                key={i}
                type="button"
                role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                aria-checked={it.checked}
                className="menu-item"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.onSelect?.();
                }}
              >
                <span className="menu-check" aria-hidden="true">{it.checked ? "✓" : ""}</span>
                <span className="menu-label">{it.label}</span>
                {it.hint && <kbd>{it.hint}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
