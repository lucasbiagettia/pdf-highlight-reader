#!/usr/bin/env python3
"""
Independent inspection of a PDF produced by Marginalia, using pypdf
(not PDF.js). Prints a JSON report with, per page, the native annotations
(/Subtype, /QuadPoints, /Rect, /C, /Contents, /Popup, /AP), the extracted
text, plus the document outline and metadata.

Usage:
  .venv-test/bin/python tests/pdf/inspect_pdf.py file.pdf [--expect expectations.json]

With --expect, the script also validates the report and exits with status 1
when a check fails. Expectations (all optional):
  {
    "min_highlights": 3,
    "highlight_colors": [[1, 0.88, 0.3]],          # approx. (±0.02) RGB present
    "highlight_pages": [3, 4],                       # 1-based pages with /Highlight
    "contents_contains": ["Mi comentario"],          # some annotation /Contents
    "text_contains": {"1": ["Lectura activa"]},      # page -> substrings
    "outline_titles": ["Capítulo 1. Subrayar con criterio"],
    "metadata": {"/Title": "Lectura activa: un libro de prueba"},
    "preexisting_contents": ["Comentario previo"],
    "subtypes_present": ["/Underline", "/Text", "/Link"],
    "multi_quad_highlight": true                     # a highlight with >1 quad
  }
"""
import json
import sys

from pypdf import PdfReader
from pypdf.generic import IndirectObject


def resolve(o):
    return o.get_object() if isinstance(o, IndirectObject) else o


def num_list(a):
    if a is None:
        return None
    return [float(x) for x in resolve(a)]


def outline_titles(reader):
    titles = []

    def walk(items):
        for it in items:
            if isinstance(it, list):
                walk(it)
            else:
                titles.append(str(it.title))

    walk(reader.outline)
    return titles


def report(path):
    reader = PdfReader(path)
    pages = []
    for i, page in enumerate(reader.pages):
        annots = []
        for a in resolve(page.get("/Annots")) or []:
            d = resolve(a)
            subtype = str(d.get("/Subtype"))
            ap = resolve(d.get("/AP"))
            annots.append(
                {
                    "subtype": subtype,
                    "rect": num_list(d.get("/Rect")),
                    "quadPoints": num_list(d.get("/QuadPoints")),
                    "color": num_list(d.get("/C")),
                    "opacity": float(d.get("/CA")) if d.get("/CA") is not None else None,
                    "contents": str(d.get("/Contents")) if d.get("/Contents") is not None else None,
                    "hasPopup": d.get("/Popup") is not None,
                    "hasAP": ap is not None and resolve(ap).get("/N") is not None,
                    "creationDate": str(d.get("/CreationDate")) if d.get("/CreationDate") is not None else None,
                }
            )
        pages.append({"page": i + 1, "rotate": int(page.get("/Rotate", 0) or 0), "annotations": annots, "text": page.extract_text() or ""})
    meta = {k: str(v) for k, v in (reader.metadata or {}).items()}
    return {"file": path, "numPages": len(reader.pages), "metadata": meta, "outline": outline_titles(reader), "pages": pages}


def close(c1, c2, tol=0.02):
    return c1 is not None and len(c1) >= 3 and all(abs(a - b) <= tol for a, b in zip(c1[:3], c2[:3]))


def validate(rep, exp):
    failures = []
    highlights = [(p["page"], a) for p in rep["pages"] for a in p["annotations"] if a["subtype"] == "/Highlight"]
    for _, a in highlights:
        q = a["quadPoints"]
        if not q or len(q) % 8 != 0:
            failures.append(f"Highlight without valid /QuadPoints: {a}")
        if not a["rect"] or len(a["rect"]) != 4:
            failures.append(f"Highlight without /Rect: {a}")
        if not a["color"]:
            failures.append(f"Highlight without /C: {a}")
    if "min_highlights" in exp and len(highlights) < exp["min_highlights"]:
        failures.append(f"Expected >= {exp['min_highlights']} highlights, found {len(highlights)}")
    for col in exp.get("highlight_colors", []):
        if not any(close(a["color"], col) for _, a in highlights):
            failures.append(f"No highlight with color ~{col}; colors: {[a['color'] for _, a in highlights]}")
    for pg in exp.get("highlight_pages", []):
        if not any(p == pg for p, _ in highlights):
            failures.append(f"No highlight on page {pg}")
    all_contents = [a["contents"] or "" for p in rep["pages"] for a in p["annotations"]]
    for s in exp.get("contents_contains", []) + exp.get("preexisting_contents", []):
        if not any(s in c for c in all_contents):
            failures.append(f"No annotation /Contents containing {s!r}")
    for pg, subs in exp.get("text_contains", {}).items():
        text = rep["pages"][int(pg) - 1]["text"]
        for s in subs:
            if s not in text:
                failures.append(f"Page {pg} text lacks {s!r}")
    for t in exp.get("outline_titles", []):
        if t not in rep["outline"]:
            failures.append(f"Outline lacks {t!r}")
    for k, v in exp.get("metadata", {}).items():
        if rep["metadata"].get(k) != v:
            failures.append(f"Metadata {k} = {rep['metadata'].get(k)!r}, expected {v!r}")
    present = {a["subtype"] for p in rep["pages"] for a in p["annotations"]}
    for st in exp.get("subtypes_present", []):
        if st not in present:
            failures.append(f"No annotation of subtype {st}")
    if exp.get("multi_quad_highlight") and not any(len(a["quadPoints"] or []) >= 16 for _, a in highlights):
        failures.append("No multi-line highlight (>= 2 quads)")
    return failures


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(2)
    rep = report(args[0])
    if "--expect" in args:
        exp = json.loads(open(args[args.index("--expect") + 1], encoding="utf-8").read())
        failures = validate(rep, exp)
        rep["failures"] = failures
        print(json.dumps(rep, ensure_ascii=False, indent=1))
        sys.exit(1 if failures else 0)
    print(json.dumps(rep, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
