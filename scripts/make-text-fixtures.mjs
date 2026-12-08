// Generates synthetic text fixtures (EPUB 3, PDF with outline, TXT): original
// placeholder text, no copyrighted content.
// Usage: node scripts/make-text-fixtures.mjs [outDir]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

const dir = process.argv[2] ?? 'tests/fixtures';
const chapters = [
  {
    title: 'Capítulo 1',
    body: ['Primeiro parágrafo do capítulo um.', 'Segundo parágrafo, com acentuação: ação, coração.'],
  },
  { title: 'Capítulo 2', body: ['Começo do capítulo dois.', 'Um parágrafo longo. '.repeat(80)] },
];

// ── EPUB 3 ──────────────────────────────────────────────────────────────────
const xhtml = (title, inner) => `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR">
<head><title>${title}</title><link rel="stylesheet" href="../css/style.css"/></head>
<body>${inner}</body></html>`;
const files = {
  mimetype: [strToU8('application/epub+zip'), { level: 0 }],
  'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
  'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">urn:uuid:00000000-0000-4000-8000-000000000001</dc:identifier>
<dc:title>Livro Teste</dc:title><dc:creator>Autora Sintética</dc:creator><dc:language>pt-BR</dc:language>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="cover" href="images/cover.png" media-type="image/png" properties="cover-image"/>
<item id="css" href="css/style.css" media-type="text/css"/>
<item id="title" href="text/title.xhtml" media-type="application/xhtml+xml"/>
<item id="c1" href="text/cap1.xhtml" media-type="application/xhtml+xml"/>
<item id="c2" href="text/cap2.xhtml" media-type="application/xhtml+xml"/>
</manifest>
<spine><itemref idref="title"/><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>`),
  'OEBPS/nav.xhtml': strToU8(
    xhtml(
      'Sumário',
      `<nav epub:type="toc"><ol>
<li><a href="text/cap1.xhtml">Capítulo 1</a></li>
<li><a href="text/cap2.xhtml#inicio">Capítulo 2</a></li></ol></nav>`,
    ).replace('../css/style.css', 'css/style.css'),
  ),
  'OEBPS/css/style.css': strToU8('h1 { color: #2888ba; } .capa { background: url("../images/cover.png"); }'),
  'OEBPS/images/cover.png': readFileSync(join(dir, 'cover-64.png')),
  'OEBPS/text/title.xhtml': strToU8(
    xhtml(
      'Livro Teste',
      '<h1>Livro Teste</h1><p><img src="../images/cover.png" alt="Capa"/></p><script>window.parent.pwned = true;</script>',
    ),
  ),
  'OEBPS/text/cap1.xhtml': strToU8(
    xhtml(
      chapters[0].title,
      `<h1>${chapters[0].title}</h1>${chapters[0].body.map((p) => `<p onclick="window.parent.pwned = true">${p}</p>`).join('')}<p><a href="cap2.xhtml#inicio">Ir para o capítulo 2</a></p>`,
    ),
  ),
  'OEBPS/text/cap2.xhtml': strToU8(
    xhtml(
      chapters[1].title,
      `<h1 id="inicio">${chapters[1].title}</h1>${chapters[1].body.map((p) => `<p>${p}</p>`).join('')}`,
    ),
  ),
};
writeFileSync(join(dir, 'livro-teste.epub'), zipSync(files));

// ── TXT ─────────────────────────────────────────────────────────────────────
writeFileSync(
  join(dir, 'livro-teste.txt'),
  `Livro Teste\n\n${chapters.map((c) => `${c.title}\n\n${c.body.join('\n\n')}`).join('\n\n')}\n`,
);

// ── PDF (3 pages, outline: Capítulo 1 → p.2, Capítulo 2 → p.3) ──────────────
const pages = ['Livro Teste', ...chapters.map((c) => `${c.title} - ${c.body[0]}`)];
const objs = [];
const add = (s) => objs.push(s) && objs.length;
const catalog = add(''); // 1
const pagesObj = add(''); // 2
const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
const pageIds = pages.map((txt) => {
  const latin1 = Buffer.from(txt, 'latin1')
    .toString('latin1')
    .replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 18 Tf 72 720 Td (${latin1}) Tj ET`;
  const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  return add(
    `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`,
  );
});
const outlines = add('');
const items = chapters.map(() => add(''));
items.forEach((id, i) => {
  objs[id - 1] =
    `<< /Title (${Buffer.from(chapters[i].title, 'latin1').toString('latin1')}) /Parent ${outlines} 0 R ${
      i > 0 ? `/Prev ${items[i - 1]} 0 R ` : ''
    }${i < items.length - 1 ? `/Next ${items[i + 1]} 0 R ` : ''}/Dest [${pageIds[i + 1]} 0 R /XYZ 0 792 0] >>`;
});
objs[outlines - 1] =
  `<< /Type /Outlines /First ${items[0]} 0 R /Last ${items.at(-1)} 0 R /Count ${items.length} >>`;
objs[catalog - 1] =
  `<< /Type /Catalog /Pages ${pagesObj} 0 R /Outlines ${outlines} 0 R /PageMode /UseOutlines >>`;
objs[pagesObj - 1] =
  `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
const offsets = objs.map((body, i) => {
  const at = Buffer.byteLength(pdf, 'latin1');
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  return at;
});
const xref = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (Livro Teste PDF) >> >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(join(dir, 'livro-teste.pdf'), Buffer.from(pdf, 'latin1'));
console.log(`wrote text fixtures to ${dir}`);
