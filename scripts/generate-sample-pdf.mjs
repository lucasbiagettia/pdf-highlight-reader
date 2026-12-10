#!/usr/bin/env node
/**
 * Generates the sample book used by the app ("Abrir PDF de prueba") and by the
 * automated tests.
 *
 * Features covered by the sample:
 *  - several chapters + a native /Outlines tree (navigable index)
 *  - multi-line paragraphs, a two-column page, a rotated page (/Rotate 90),
 *    a landscape page with a different MediaBox
 *  - accents and Latin-1 / WinAnsi symbols (á é í ó ú ñ ü ¿ ¡ « » — € œ ß)
 *  - pre-existing annotations made "by another reader": two /Highlight (one
 *    with /Contents comment and /Popup, one without /AP), one /Underline and
 *    one /Text sticky note
 *  - an internal /GoTo link, an external /URI link and document metadata
 *
 * Usage: node scripts/generate-sample-pdf.mjs [outFile] [--pages N]
 *   --pages N  generates a long book (N pages) for performance testing.
 */
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  PDFDocument,
  PDFName,
  PDFString,
  PDFHexString,
  StandardFonts,
  degrees,
  rgb,
} from "pdf-lib";

const args = process.argv.slice(2);
const pagesFlag = args.indexOf("--pages");
const longPages = pagesFlag >= 0 ? Number(args[pagesFlag + 1]) : 0;
const positional = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--pages");
const outFile = resolve(
  positional[0] ??
    (longPages ? `samples/libro-largo-${longPages}.pdf` : "public/samples/libro-de-prueba.pdf"),
);

const A4 = [595.28, 841.89];
const MARGIN = 72;
const FONT_SIZE = 11.5;
const LEADING = 16.5;

const PARAGRAPHS = {
  c1: [
    "La lectura activa consiste en dialogar con el texto: subrayar las ideas centrales, anotar objeciones y reconstruir el argumento del autor con nuestras propias palabras. No se trata de colorear páginas, sino de seleccionar con criterio aquello que merece ser recordado.",
    "Un buen subrayado es breve y preciso. Cuando todo está resaltado, nada lo está. Por eso conviene distinguir colores según la función: amarillo para las tesis, verde para las definiciones, azul para los ejemplos, rojo para los desacuerdos y violeta para las preguntas abiertas.",
    "Las notas al margen cumplen otra función: registran la reacción del lector en el momento de la lectura. Más tarde, al exportarlas, se convierten en materia prima para reseñas, artículos y discusiones académicas.",
    "El lector técnico enfrenta además fórmulas, diagramas y referencias cruzadas. Necesita navegar rápidamente entre capítulos, volver a la página anterior y buscar términos concretos sin perder el hilo de la argumentación.",
  ],
  c2: [
    "Los artículos científicos suelen componerse en dos columnas. La selección de texto debe respetar el orden de lectura de cada columna y no saltar de una a otra de manera arbitraria.",
    "En la primera columna se presenta el problema: ¿cómo conservar los subrayados dentro del propio archivo PDF para que cualquier lector compatible pueda mostrarlos?",
    "En la segunda columna se discute la solución: anotaciones nativas del estándar PDF, con el subtipo Highlight, sus QuadPoints y un color definido en el diccionario de la anotación.",
    "Cuando el documento se abre en otro programa, las marcas siguen allí. Esa es la diferencia entre una anotación real y una simple capa visual.",
  ],
  c3: [
    "Algunas páginas están giradas o tienen un tamaño distinto. Las coordenadas de la pantalla y las coordenadas internas del PDF dejan de coincidir de manera trivial, y el programa debe convertir unas en otras con exactitud.",
    "Esta página apaisada tiene un ancho mayor que su altura. Subrayar aquí debe producir rectángulos alineados con el texto, sin cubrir las líneas vecinas.",
  ],
  c4: [
    "Caracteres especiales: «comillas latinas», el guion largo —como este—, signos de apertura ¿qué? y ¡sí!, la diéresis de pingüino y cigüeña, la eñe de año y España, la ligadura œ de œuvre, la ß alemana y el símbolo del euro: 25 €.",
    "La exportación a Markdown debe conservar todos estos caracteres sin alterarlos, porque las notas de lectura se reutilizan luego en otros documentos y en conversaciones con modelos de lenguaje.",
    "Fin del libro de prueba. Gracias por leer con atención.",
  ],
};

function wrap(text, font, size, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws paragraphs and returns the list of drawn lines with their geometry. */
function drawParagraphs(page, font, paragraphs, { x, y, width, size = FONT_SIZE, leading = LEADING }) {
  const drawn = [];
  for (const p of paragraphs) {
    for (const line of wrap(p, font, size, width)) {
      page.drawText(line, { x, y, size, font, color: rgb(0.1, 0.1, 0.1) });
      drawn.push({ text: line, x, y, size });
      y -= leading;
    }
    y -= leading * 0.6;
  }
  return { lines: drawn, y };
}

/** Quad for `needle` inside a drawn line (UL, UR, LL, LR order). */
function quadFor(font, line, needle) {
  const idx = line.text.indexOf(needle);
  if (idx < 0) throw new Error(`"${needle}" not found in line "${line.text}"`);
  const x1 = line.x + font.widthOfTextAtSize(line.text.slice(0, idx), line.size);
  const x2 = x1 + font.widthOfTextAtSize(needle, line.size);
  const top = line.y + line.size * 0.83;
  const bottom = line.y - line.size * 0.25;
  return [x1, top, x2, top, x1, bottom, x2, bottom];
}

function findLine(lines, needle) {
  const l = lines.find((ln) => ln.text.includes(needle));
  if (!l) throw new Error(`No line contains "${needle}"`);
  return l;
}

function pdfDate(d = new Date("2025-03-14T10:30:00Z")) {
  const p = (n) => String(n).padStart(2, "0");
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

function addAnnot(doc, page, dict) {
  const ref = doc.context.register(doc.context.obj(dict));
  const annots = page.node.lookup(PDFName.of("Annots"));
  if (annots) annots.push(ref);
  else page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
  return ref;
}

function highlightAP(doc, quads, color, rect) {
  const ops = [`${color.join(" ")} rg`, "/GS0 gs"];
  for (let i = 0; i < quads.length; i += 8) {
    const q = quads.slice(i, i + 8);
    ops.push(`${q[0]} ${q[1]} m ${q[2]} ${q[3]} l ${q[6]} ${q[7]} l ${q[4]} ${q[5]} l f`);
  }
  const stream = doc.context.stream(ops.join("\n"), {
    Type: "XObject",
    Subtype: "Form",
    FormType: 1,
    BBox: rect,
    Resources: { ExtGState: { GS0: { Type: "ExtGState", BM: "Multiply" } } },
  });
  return doc.context.register(stream);
}

function rectOfQuads(q) {
  const xs = q.filter((_, i) => i % 2 === 0);
  const ys = q.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function addHighlight(doc, page, quads, color, { contents, withAP = true, author = "Otro lector" } = {}) {
  const rect = rectOfQuads(quads);
  const dict = {
    Type: "Annot",
    Subtype: "Highlight",
    Rect: rect,
    QuadPoints: quads,
    C: color,
    F: 4,
    T: PDFHexString.fromText(author),
    CreationDate: PDFString.of(pdfDate()),
    M: PDFString.of(pdfDate()),
  };
  if (contents) dict.Contents = PDFHexString.fromText(contents);
  if (withAP) dict.AP = { N: highlightAP(doc, quads, color, rect) };
  const ref = addAnnot(doc, page, dict);
  if (contents) {
    const popupRef = addAnnot(doc, page, {
      Type: "Annot",
      Subtype: "Popup",
      Rect: [rect[2] + 10, rect[1] - 80, rect[2] + 190, rect[1]],
      Parent: ref,
      Open: false,
    });
    doc.context.lookup(ref).set(PDFName.of("Popup"), popupRef);
  }
  return ref;
}

function addOutline(doc, entries) {
  // entries: [{ title, page, children: [...] }]
  const ctx = doc.context;
  const outlinesRef = ctx.nextRef();
  const build = (items, parentRef) => {
    const refs = items.map(() => ctx.nextRef());
    items.forEach((item, i) => {
      const dict = {
        Title: PDFHexString.fromText(item.title),
        Parent: parentRef,
        Dest: [item.page.ref, PDFName.of("XYZ"), null, null, null],
      };
      if (i > 0) dict.Prev = refs[i - 1];
      if (i < items.length - 1) dict.Next = refs[i + 1];
      if (item.children?.length) {
        const childRefs = build(item.children, refs[i]);
        dict.First = childRefs[0];
        dict.Last = childRefs[childRefs.length - 1];
        dict.Count = childRefs.length;
      }
      ctx.assign(refs[i], ctx.obj(dict));
    });
    return refs;
  };
  const top = build(entries, outlinesRef);
  ctx.assign(
    outlinesRef,
    ctx.obj({ Type: "Outlines", First: top[0], Last: top[top.length - 1], Count: top.length }),
  );
  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

function addLink(doc, page, rect, action) {
  return addAnnot(doc, page, {
    Type: "Annot",
    Subtype: "Link",
    Rect: rect,
    Border: [0, 0, 0],
    F: 4,
    ...action,
  });
}

function pageNumberFooter(page, font, n) {
  const { width } = page.getSize();
  const label = String(n);
  page.drawText(label, {
    x: width / 2 - font.widthOfTextAtSize(label, 9) / 2,
    y: 36,
    size: 9,
    font,
    color: rgb(0.45, 0.45, 0.45),
  });
}

async function buildSample() {
  const doc = await PDFDocument.create();
  doc.setTitle("Lectura activa: un libro de prueba");
  doc.setAuthor("Equipo Marginalia");
  doc.setSubject("Documento de prueba para subrayado, anotaciones y exportación");
  doc.setKeywords(["lectura activa", "pdf", "subrayado"]);
  doc.setCreator("scripts/generate-sample-pdf.mjs");
  doc.setProducer("pdf-lib");
  doc.setCreationDate(new Date("2025-03-14T10:00:00Z"));

  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const W = A4[0] - MARGIN * 2;
  const pages = [];
  let pageNo = 0;
  const newPage = (size = A4) => {
    const p = doc.addPage(size);
    pages.push(p);
    pageNo++;
    if (pageNo > 1) pageNumberFooter(p, sans, pageNo);
    return p;
  };
  const heading = (page, text, y = A4[1] - MARGIN - 10) => {
    page.drawText(text, { x: MARGIN, y, size: 20, font: serifBold, color: rgb(0.08, 0.08, 0.08) });
    return y - 40;
  };

  // 1. Cover
  const cover = newPage();
  cover.drawText("Lectura activa", { x: MARGIN, y: 560, size: 40, font: serifBold });
  cover.drawText("Un libro de prueba", { x: MARGIN, y: 515, size: 22, font: serif });
  cover.drawText("Equipo Marginalia", { x: MARGIN, y: 470, size: 14, font: sans, color: rgb(0.3, 0.3, 0.3) });

  // 2. Table of contents (internal links)
  const toc = newPage();
  let y = heading(toc, "Índice");
  const tocEntries = [];
  for (const t of ["Capítulo 1. Subrayar con criterio", "Capítulo 2. Texto en dos columnas", "Capítulo 3. Páginas giradas y apaisadas", "Capítulo 4. Unicode y exportación"]) {
    toc.drawText(t, { x: MARGIN, y, size: 13, font: serif });
    tocEntries.push({ y, width: serif.widthOfTextAtSize(t, 13) });
    y -= 24;
  }
  toc.drawText("Sitio de PDF.js: https://mozilla.github.io/pdf.js/", { x: MARGIN, y: y - 20, size: 11, font: sans, color: rgb(0.1, 0.25, 0.6) });
  const urlY = y - 20;

  // Chapter 1: pages 3-5
  const c1p1 = newPage();
  y = heading(c1p1, "Capítulo 1. Subrayar con criterio");
  const c1a = drawParagraphs(c1p1, serif, [...PARAGRAPHS.c1, ...PARAGRAPHS.c1.slice(0, 2)], { x: MARGIN, y, width: W });
  const c1p2 = newPage();
  c1p2.drawText("1.1 Colores con función", { x: MARGIN, y: A4[1] - MARGIN, size: 14, font: serifBold });
  const c1b = drawParagraphs(c1p2, serif, [...PARAGRAPHS.c1.slice(1), PARAGRAPHS.c1[0]], { x: MARGIN, y: A4[1] - MARGIN - 30, width: W });
  const c1p3 = newPage();
  c1p3.drawText("1.2 Notas al margen", { x: MARGIN, y: A4[1] - MARGIN, size: 14, font: serifBold });
  const c1c = drawParagraphs(c1p3, serif, [PARAGRAPHS.c1[2], PARAGRAPHS.c1[3], PARAGRAPHS.c1[0]], { x: MARGIN, y: A4[1] - MARGIN - 30, width: W });

  // Pre-existing annotations (as if made in another reader)
  {
    const l = findLine(c1a.lines, "La lectura activa consiste");
    addHighlight(doc, c1p1, quadFor(serif, l, "La lectura activa consiste en dialogar con el texto"), [1, 0.92, 0.23]);
    const l2 = findLine(c1b.lines, "Un buen subrayado es breve");
    addHighlight(doc, c1p2, quadFor(serif, l2, "Un buen subrayado es breve y preciso."), [0.33, 0.85, 0.45], {
      contents: "Comentario previo: idea central del capítulo.",
      withAP: false,
    });
    const l3 = findLine(c1c.lines, "Las notas al margen cumplen");
    const uq = quadFor(serif, l3, "Las notas al margen");
    addAnnot(doc, c1p3, {
      Type: "Annot",
      Subtype: "Underline",
      Rect: rectOfQuads(uq),
      QuadPoints: uq,
      C: [0.85, 0.2, 0.2],
      F: 4,
      T: PDFHexString.fromText("Otro lector"),
      CreationDate: PDFString.of(pdfDate()),
    });
  }

  // Chapter 2: two columns, pages 6-7
  const c2p1 = newPage();
  y = heading(c2p1, "Capítulo 2. Texto en dos columnas");
  const colW = (W - 24) / 2;
  drawParagraphs(c2p1, serif, [PARAGRAPHS.c2[0], PARAGRAPHS.c2[1], PARAGRAPHS.c2[0]], { x: MARGIN, y, width: colW, size: 10.5, leading: 14.5 });
  drawParagraphs(c2p1, serif, [PARAGRAPHS.c2[2], PARAGRAPHS.c2[3], PARAGRAPHS.c2[2]], { x: MARGIN + colW + 24, y, width: colW, size: 10.5, leading: 14.5 });
  const c2p2 = newPage();
  drawParagraphs(c2p2, serif, [PARAGRAPHS.c2[3], PARAGRAPHS.c2[1], PARAGRAPHS.c2[0], PARAGRAPHS.c2[2]], { x: MARGIN, y: A4[1] - MARGIN, width: colW, size: 10.5, leading: 14.5 });
  drawParagraphs(c2p2, serif, [PARAGRAPHS.c2[2], PARAGRAPHS.c2[0], PARAGRAPHS.c2[3], PARAGRAPHS.c2[1]], { x: MARGIN + colW + 24, y: A4[1] - MARGIN, width: colW, size: 10.5, leading: 14.5 });
  addAnnot(doc, c2p2, {
    Type: "Annot",
    Subtype: "Text",
    Rect: [A4[0] - 60, A4[1] - 90, A4[0] - 40, A4[1] - 70],
    Contents: PDFHexString.fromText("Nota adhesiva previa: revisar la bibliografía de este capítulo."),
    C: [1, 0.8, 0.2],
    Name: PDFName.of("Comment"),
    F: 4,
    T: PDFHexString.fromText("Otro lector"),
    CreationDate: PDFString.of(pdfDate()),
  });

  // Chapter 3: rotated page (8) + landscape page (9)
  const c3p1 = newPage();
  y = heading(c3p1, "Capítulo 3. Páginas giradas y apaisadas");
  drawParagraphs(c3p1, serif, [PARAGRAPHS.c3[0], PARAGRAPHS.c1[1]], { x: MARGIN, y, width: W });
  c3p1.setRotation(degrees(90));
  const landscape = [A4[1], A4[0]];
  const c3p2 = newPage(landscape);
  c3p2.drawText("3.1 Una página apaisada", { x: MARGIN, y: landscape[1] - MARGIN, size: 14, font: serifBold });
  drawParagraphs(c3p2, serif, [PARAGRAPHS.c3[1], PARAGRAPHS.c3[0]], { x: MARGIN, y: landscape[1] - MARGIN - 30, width: landscape[0] - MARGIN * 2 });

  // Chapter 4: pages 10-11
  const c4p1 = newPage();
  y = heading(c4p1, "Capítulo 4. Unicode y exportación");
  drawParagraphs(c4p1, serif, [PARAGRAPHS.c4[0], PARAGRAPHS.c4[1], PARAGRAPHS.c1[3]], { x: MARGIN, y, width: W });
  const c4p2 = newPage();
  drawParagraphs(c4p2, serif, [PARAGRAPHS.c1[2], PARAGRAPHS.c4[2]], { x: MARGIN, y: A4[1] - MARGIN, width: W });

  // Internal links on the TOC page + external link
  const targets = [c1p1, c2p1, c3p1, c4p1];
  tocEntries.forEach((e, i) =>
    addLink(doc, toc, [MARGIN, e.y - 4, MARGIN + e.width, e.y + 13], {
      Dest: [targets[i].ref, PDFName.of("XYZ"), null, null, null],
    }),
  );
  addLink(doc, toc, [MARGIN, urlY - 4, MARGIN + sans.widthOfTextAtSize("Sitio de PDF.js: https://mozilla.github.io/pdf.js/", 11), urlY + 12], {
    A: { Type: "Action", S: "URI", URI: PDFString.of("https://mozilla.github.io/pdf.js/") },
  });

  addOutline(doc, [
    { title: "Portada", page: cover },
    { title: "Índice", page: toc },
    {
      title: "Capítulo 1. Subrayar con criterio",
      page: c1p1,
      children: [
        { title: "1.1 Colores con función", page: c1p2 },
        { title: "1.2 Notas al margen", page: c1p3 },
      ],
    },
    { title: "Capítulo 2. Texto en dos columnas", page: c2p1 },
    { title: "Capítulo 3. Páginas giradas y apaisadas", page: c3p1, children: [{ title: "3.1 Una página apaisada", page: c3p2 }] },
    { title: "Capítulo 4. Unicode y exportación", page: c4p1 },
  ]);

  return doc;
}

async function buildLong(n) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Libro largo de ${n} páginas`);
  doc.setAuthor("Equipo Marginalia");
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const all = [...PARAGRAPHS.c1, ...PARAGRAPHS.c2, ...PARAGRAPHS.c3];
  const chapters = [];
  for (let i = 0; i < n; i++) {
    const page = doc.addPage(A4);
    let y = A4[1] - MARGIN;
    if (i % 25 === 0) {
      const title = `Capítulo ${i / 25 + 1}`;
      page.drawText(title, { x: MARGIN, y, size: 20, font: bold });
      chapters.push({ title, page });
      y -= 40;
    }
    drawParagraphs(page, serif, [all[i % all.length], all[(i + 3) % all.length], all[(i + 5) % all.length], all[(i + 7) % all.length]], { x: MARGIN, y, width: A4[0] - MARGIN * 2 });
    pageNumberFooter(page, serif, i + 1);
  }
  addOutline(doc, chapters);
  return doc;
}

const doc = longPages ? await buildLong(longPages) : await buildSample();
const bytes = await doc.save({ useObjectStreams: false });
await mkdir(dirname(outFile), { recursive: true });
await writeFile(outFile, bytes);
console.log(`Wrote ${outFile} (${doc.getPageCount()} pages, ${bytes.length} bytes)`);
