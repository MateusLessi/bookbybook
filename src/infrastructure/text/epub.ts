import { unzipSync } from 'fflate';
import type { TextChapter } from '../../domain/reading';

/**
 * Minimal EPUB 2/3 reader: container → OPF (metadata, manifest, spine) → TOC
 * (EPUB 3 nav or EPUB 2 NCX). Untrusted input: only parses, never executes.
 */
export interface EpubBook {
  title: string | null;
  author: string | null;
  language: string | null;
  /** Content documents in reading order (zip paths). */
  spine: { path: string; mediaType: string }[];
  toc: (TextChapter & { depth: number })[];
  coverPath: string | null;
  /** All files of the archive by path. */
  files: ReadonlyMap<string, Uint8Array>;
}

export class EpubError extends Error {}

const BASE = 'https://epub.invalid/';
const MAX_UNCOMPRESSED = 600 * 1024 * 1024;

/** Resolves `href` relative to the file at `from` (zip paths, no leading slash). */
export function resolvePath(from: string, href: string): { path: string; fragment: string | null } {
  const url = new URL(href, BASE + from.split('/').map(encodeURIComponent).join('/'));
  return {
    path: decodeURIComponent(url.pathname.replace(/^\//, '')),
    fragment: url.hash ? decodeURIComponent(url.hash.slice(1)) : null,
  };
}

const text = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder('utf-8').decode(bytes) : '');

function parseXml(source: string): Document {
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    // Some EPUBs are not well-formed XML; HTML parsing is forgiving.
    return new DOMParser().parseFromString(source, 'text/html');
  }
  return doc;
}

/** Elements by local name, ignoring namespaces/prefixes (dc:title, opf:item…). */
function byName(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === name);
}

export function openEpub(bytes: Uint8Array): EpubBook {
  let total = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (total > MAX_UNCOMPRESSED) throw new EpubError('EPUB grande demais depois de descompactado.');
        return !f.name.endsWith('/');
      },
    });
  } catch (error) {
    if (error instanceof EpubError) throw error;
    throw new EpubError('Arquivo EPUB corrompido.');
  }
  const files = new Map(Object.entries(entries));
  if (
    files.has('META-INF/encryption.xml') &&
    /EncryptedData/.test(text(files.get('META-INF/encryption.xml')))
  ) {
    // Font obfuscation also uses encryption.xml; real DRM encrypts content documents.
    const enc = parseXml(text(files.get('META-INF/encryption.xml')));
    const fontOnly = byName(enc, 'EncryptionMethod').every((m) =>
      /idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/.test(m.getAttribute('Algorithm') ?? ''),
    );
    if (!fontOnly) throw new EpubError('drm');
  }

  const container = parseXml(text(files.get('META-INF/container.xml')));
  const opfPath = byName(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath || !files.has(opfPath)) throw new EpubError('EPUB sem arquivo de pacote (OPF).');
  const opf = parseXml(text(files.get(opfPath)));

  const first = (name: string) => byName(opf, name)[0]?.textContent.replace(/\s+/g, ' ').trim() || null;
  const manifest = new Map<string, { path: string; mediaType: string; properties: string }>();
  for (const item of byName(opf, 'item')) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (!id || !href) continue;
    manifest.set(id, {
      path: resolvePath(opfPath, href).path,
      mediaType: item.getAttribute('media-type') ?? '',
      properties: item.getAttribute('properties') ?? '',
    });
  }

  const spine = byName(opf, 'itemref')
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => manifest.get(ref.getAttribute('idref') ?? ''))
    .filter((m): m is NonNullable<typeof m> => !!m && files.has(m.path))
    .map(({ path, mediaType }) => ({ path, mediaType }));
  if (spine.length === 0) throw new EpubError('EPUB sem conteúdo legível.');

  const coverMeta = byName(opf, 'meta')
    .find((m) => m.getAttribute('name') === 'cover')
    ?.getAttribute('content');
  const cover =
    [...manifest.values()].find((m) => m.properties.split(/\s+/).includes('cover-image')) ??
    (coverMeta ? manifest.get(coverMeta) : undefined);

  const sectionOf = new Map(spine.map((s, i) => [s.path, i]));
  const toc: EpubBook['toc'] = [];
  const add = (label: string, href: string, from: string, depth: number) => {
    const { path, fragment } = resolvePath(from, href);
    const section = sectionOf.get(path);
    const title = label.replace(/\s+/g, ' ').trim();
    if (section === undefined || !title) return;
    toc.push({ title, section, depth, ...(fragment ? { fragment } : {}) });
  };

  const nav = [...manifest.values()].find((m) => m.properties.split(/\s+/).includes('nav'));
  if (nav && files.has(nav.path)) {
    const doc = parseXml(text(files.get(nav.path)));
    const tocNav =
      byName(doc, 'nav').find((n) =>
        /\btoc\b/.test(n.getAttribute('epub:type') ?? n.getAttribute('type') ?? ''),
      ) ?? byName(doc, 'nav')[0];
    const walk = (list: Element, depth: number) => {
      for (const li of Array.from(list.children).filter((c) => c.localName === 'li')) {
        const a = Array.from(li.children).find((c) => c.localName === 'a');
        const href = a?.getAttribute('href');
        if (a && href) add(a.textContent, href, nav.path, depth);
        const sub = Array.from(li.children).find((c) => c.localName === 'ol');
        if (sub) walk(sub, depth + 1);
      }
    };
    const ol = tocNav && byName(tocNav, 'ol')[0];
    if (ol) walk(ol, 0);
  }
  if (toc.length === 0) {
    const ncxId = byName(opf, 'spine')[0]?.getAttribute('toc');
    const ncx =
      (ncxId ? manifest.get(ncxId) : undefined) ??
      [...manifest.values()].find((m) => m.mediaType === 'application/x-dtbncx+xml');
    if (ncx && files.has(ncx.path)) {
      const doc = parseXml(text(files.get(ncx.path)));
      const walk = (parent: Element, depth: number) => {
        for (const point of Array.from(parent.children).filter((c) => c.localName === 'navPoint')) {
          const label = byName(point, 'text')[0]?.textContent ?? '';
          const src = byName(point, 'content')[0]?.getAttribute('src');
          if (src) add(label, src, ncx.path, depth);
          walk(point, depth + 1);
        }
      };
      const navMap = byName(doc, 'navMap')[0];
      if (navMap) walk(navMap, 0);
    }
  }
  // No usable TOC: one entry per spine item.
  const finalToc =
    toc.length > 0 ? toc : spine.map((_, i) => ({ title: String(i + 1), section: i, depth: 0 }));

  return {
    title: first('title'),
    author: first('creator'),
    language: first('language'),
    spine,
    toc: finalToc,
    coverPath: cover && files.has(cover.path) ? cover.path : null,
    files,
  };
}
