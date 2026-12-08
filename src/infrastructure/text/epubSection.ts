import { resolvePath, type EpubBook } from './epub';

/** Elements that never make it into the reader (active content, forms, nested browsing contexts). */
const BLOCKED =
  'script, iframe, frame, frameset, object, embed, applet, form, input, button, select, textarea, base, meta[http-equiv], link:not([rel~="stylesheet"])';

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  css: 'text/css',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
};

/**
 * Blob URLs for the files of one open book. SVG images are served as images
 * (scripts inside SVG never run in <img>). Revoke everything with dispose().
 */
export class EpubResources {
  private readonly urls = new Map<string, string>();
  constructor(private readonly book: EpubBook) {}

  url(path: string): string | null {
    const cached = this.urls.get(path);
    if (cached) return cached;
    const bytes = this.book.files.get(path);
    if (!bytes) return null;
    const ext = path.split('.').pop()?.toLowerCase() ?? '';
    const type = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    const content = type === 'text/css' ? this.css(new TextDecoder().decode(bytes), path) : bytes;
    const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
    this.urls.set(path, url);
    return url;
  }

  /** Rewrites url(...) and @import in CSS to blob URLs. */
  css(source: string, from: string): string {
    return source
      .replace(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?[^;]*;/gi, (_, href: string) => {
        const url = this.url(resolvePath(from, href).path);
        return url ? `@import url("${url}");` : '';
      })
      .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _q: string, href: string) => {
        if (/^(data|blob):/i.test(href)) return match;
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return 'none'; // no remote fetches
        const url = this.url(resolvePath(from, href).path);
        return url ? `url("${url}")` : 'none';
      });
  }

  dispose(): void {
    this.urls.forEach((url) => {
      URL.revokeObjectURL(url);
    });
    this.urls.clear();
  }
}

export interface SectionStyle {
  fontSizePercent: number;
  dark: boolean;
}

/**
 * Turns a content document into a safe HTML string for an iframe `srcdoc`:
 * active content removed, event-handler and javascript: attributes stripped,
 * resources rewritten to blob URLs, internal links marked for the reader.
 * The iframe is also sandboxed without allow-scripts and inherits the app CSP.
 */
export function renderSection(
  book: EpubBook,
  index: number,
  resources: EpubResources,
  style: SectionStyle,
): string {
  const entry = book.spine[index];
  if (!entry) return '';
  const path = entry.path;
  const source = new TextDecoder().decode(book.files.get(path));
  let parsed = new DOMParser().parseFromString(source, 'application/xhtml+xml');
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    parsed = new DOMParser().parseFromString(source, 'text/html');
  }
  const doc = document.implementation.createHTMLDocument('');
  const head = parsed.getElementsByTagName('head')[0];
  const body = parsed.getElementsByTagName('body')[0] ?? parsed.documentElement;
  if (head) for (const n of Array.from(head.childNodes)) doc.head.append(doc.importNode(n, true));
  for (const n of Array.from(body.childNodes)) doc.body.append(doc.importNode(n, true));
  for (const attr of Array.from(body.attributes)) {
    if (attr.name === 'class' || attr.name === 'id' || attr.name === 'dir' || attr.name === 'lang') {
      doc.body.setAttribute(attr.name, attr.value);
    }
  }

  doc.querySelectorAll(BLOCKED).forEach((el) => {
    el.remove();
  });
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') el.removeAttribute(attr.name);
      else if (
        /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value) &&
        /href|src|action/.test(name)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }

  const local = (href: string | null) =>
    href && !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#') ? resolvePath(path, href) : null;

  doc.querySelectorAll('link[rel~="stylesheet"]').forEach((link) => {
    const target = local(link.getAttribute('href'));
    const css = target ? book.files.get(target.path) : undefined;
    const styleEl = doc.createElement('style');
    if (css && target) styleEl.textContent = resources.css(new TextDecoder().decode(css), target.path);
    link.replaceWith(styleEl);
  });
  doc.querySelectorAll('style').forEach((s) => {
    s.textContent = resources.css(s.textContent, path);
  });
  for (const el of Array.from(
    doc.querySelectorAll('img[src], source[src], audio[src], video[src], video[poster]'),
  )) {
    for (const name of ['src', 'poster']) {
      const value = el.getAttribute(name);
      if (value === null) continue;
      const target = local(value);
      const url = target ? resources.url(target.path) : null;
      if (url) el.setAttribute(name, url);
      else el.removeAttribute(name);
    }
    el.removeAttribute('srcset');
  }
  for (const el of Array.from(doc.querySelectorAll('image, use'))) {
    for (const name of ['href', 'xlink:href']) {
      const value = el.getAttribute(name);
      if (value === null) continue;
      const target = local(value);
      const url = target ? resources.url(target.path) : null;
      if (url) el.setAttribute(name, url);
      else el.removeAttribute(name);
    }
  }
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
      a.setAttribute('data-bbb-href', `${path}${href}`);
    } else if (/^https?:/i.test(href)) {
      a.setAttribute('data-bbb-external', href);
    } else {
      const target = local(href);
      if (target)
        a.setAttribute('data-bbb-href', `${target.path}${target.fragment ? `#${target.fragment}` : ''}`);
    }
    a.setAttribute('href', '#');
  }

  const base = doc.createElement('style');
  base.textContent = `
    :root { color-scheme: ${style.dark ? 'dark' : 'light'}; font-size: ${String(style.fontSizePercent)}%; }
    html, body { margin: 0; padding: 0; background: transparent !important; overflow: hidden; }
    body { color: ${style.dark ? '#f2ede0' : '#1d2330'}; line-height: 1.6; overflow-wrap: break-word;
      font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif; padding: 0 0.25rem 2rem; }
    ${style.dark ? 'body * { color: inherit !important; background-color: transparent !important; }' : ''}
    a { color: ${style.dark ? '#fd8d14' : '#06395e'}; }
    img, svg, video { max-width: 100%; height: auto; }
    pre { white-space: pre-wrap; }
  `;
  doc.head.append(base);
  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}
