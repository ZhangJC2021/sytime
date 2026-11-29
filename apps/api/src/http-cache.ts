import type { Context, MiddlewareHandler } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotliAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const COMPRESSIBLE_CONTENT_TYPE =
  /^(?:text\/|application\/(?:json|javascript|xml|xhtml\+xml|manifest\+json)|image\/svg\+xml|font\/ttf|font\/otf)/i;

const MIME_TYPES: Record<string, string> = {
  '.apk': 'application/vnd.android.package-archive',
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

const PRECOMPRESSIBLE_EXT = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.otf',
  '.svg',
  '.ttf',
  '.txt',
  '.xml',
]);

export function appendVary(headers: Headers, value: string) {
  const existing = headers.get('Vary');
  if (!existing) {
    headers.set('Vary', value);
    return;
  }
  const parts = existing
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const item of value.split(',').map((p) => p.trim())) {
    if (item && !parts.some((p) => p.toLowerCase() === item.toLowerCase())) {
      parts.push(item);
    }
  }
  headers.set('Vary', parts.join(', '));
}

export function pickEncoding(acceptEncoding: string | undefined): 'br' | 'gzip' | null {
  if (!acceptEncoding) return null;
  let brQ = 0;
  let gzipQ = 0;
  for (const rawPart of acceptEncoding.split(',')) {
    const [rawName, ...params] = rawPart.trim().toLowerCase().split(';');
    const name = rawName?.trim();
    if (name !== 'br' && name !== 'gzip') continue;
    let q = 1;
    for (const param of params) {
      const match = param.trim().match(/^q\s*=\s*([0-9.]+)$/);
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    if (name === 'br') brQ = Math.max(brQ, q);
    if (name === 'gzip') gzipQ = Math.max(gzipQ, q);
  }
  if (brQ > 0 && brQ >= gzipQ) return 'br';
  if (gzipQ > 0) return 'gzip';
  return null;
}

export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;
  const target = etag.replace(/^W\//, '');
  return trimmed.split(',').some((candidate) => candidate.trim().replace(/^W\//, '') === target);
}

export function computeEtag(body: Uint8Array): string {
  const hash = crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20);
  return `W/"${body.byteLength.toString(36)}-${hash}"`;
}

function build304Headers(source: Headers): Headers {
  const headers = new Headers();
  for (const name of [
    'cache-control',
    'content-security-policy',
    'etag',
    'expires',
    'last-modified',
    'referrer-policy',
    'strict-transport-security',
    'vary',
    'x-content-type-options',
    'x-frame-options',
  ]) {
    const val = source.get(name);
    if (val !== null) headers.set(name, val);
  }
  return headers;
}

export function setPublicRevalidateHeaders(c: Context, varyAuth = false) {
  c.header('Cache-Control', 'private, no-cache');
  if (varyAuth) c.header('Vary', 'Authorization, Cookie', { append: true });
}

export function dbStamp(db: {
  $client: {
    pragma: (sql: string, opts?: { simple?: boolean }) => unknown;
    prepare: (sql: string) => { get: () => unknown };
  };
}): string {
  const dataVersion = db.$client.pragma('data_version', { simple: true });
  const totalChanges = (db.$client.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
  return `${dataVersion}:${totalChanges}`;
}

export function responseOptimizationMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    const res = c.res;
    if (!res) return;
    const method = c.req.method;
    if (res.status === 204 || res.status === 304 || res.headers.has('Content-Encoding')) return;
    const contentType = res.headers.get('Content-Type') || '';
    const isCompressible = COMPRESSIBLE_CONTENT_TYPE.test(contentType);
    const cacheControl = (res.headers.get('Cache-Control') || '').toLowerCase();
    const allowEtag =
      (method === 'GET' || method === 'HEAD') &&
      res.status === 200 &&
      !cacheControl.includes('no-store');
    if (!isCompressible && !allowEtag) return;

    const rawBytes = new Uint8Array(await res.arrayBuffer());
    const headers = new Headers(res.headers);
    if (isCompressible) {
      appendVary(headers, 'Accept-Encoding');
      c.header('Vary', headers.get('Vary')!);
    }

    if (allowEtag) {
      const etag = headers.get('ETag') || computeEtag(rawBytes);
      headers.set('ETag', etag);
      if (etagMatches(c.req.header('If-None-Match'), etag)) {
        c.res = new Response(null, { status: 304, headers: build304Headers(headers) });
        return;
      }
    }

    if (isCompressible && rawBytes.byteLength >= 1024) {
      const encoding = pickEncoding(c.req.header('Accept-Encoding'));
      if (encoding) {
        const compressed =
          encoding === 'br'
            ? await brotliAsync(rawBytes, {
                params: {
                  [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
                  [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
                },
              })
            : await gzipAsync(rawBytes, { level: 6 });
        if (compressed.byteLength < rawBytes.byteLength) {
          headers.set('Content-Encoding', encoding);
          headers.set('Content-Length', String(compressed.byteLength));
          c.res = new Response(method === 'HEAD' ? null : new Uint8Array(compressed), {
            status: res.status,
            headers,
          });
          return;
        }
      }
    }

    headers.set('Content-Length', String(rawBytes.byteLength));
    c.res = new Response(method === 'HEAD' ? null : rawBytes, {
      status: res.status,
      headers,
    });
  };
}

export interface StaticOptions {
  root: string;
  rewriteRequestPath?: (reqPath: string) => string;
  cacheControl: (reqPath: string, hasVersionQuery: boolean) => string;
}

export function createStaticHandler(options: StaticOptions): MiddlewareHandler {
  const baseDir = path.resolve(options.root);
  const basePrefix = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;

  return async (c, next) => {
    const method = c.req.method;
    if (method !== 'GET' && method !== 'HEAD') return next();

    let reqPath = c.req.path;
    if (options.rewriteRequestPath) reqPath = options.rewriteRequestPath(reqPath);
    try {
      reqPath = decodeURIComponent(reqPath);
    } catch {
      return next();
    }
    if (reqPath.includes('\0')) return next();
    const segments = reqPath.split('/').filter(Boolean);
    if (segments.some((part) => part.startsWith('.'))) return next();

    const rel = segments.join('/');
    if (!rel) return next();
    const target = path.resolve(baseDir, rel);
    if (!target.startsWith(basePrefix)) return next();

    const ext = path.extname(target).toLowerCase();
    // Never serve pre-compressed sidecar files directly.
    if (ext === '.br' || ext === '.gz') return next();

    let stat;
    try {
      stat = await fs.stat(target);
      if (!stat.isFile()) return next();
    } catch {
      return next();
    }

    const etag = `W/"${stat.size.toString(36)}-${Math.trunc(stat.mtimeMs).toString(36)}"`;
    const lastModified = stat.mtime.toUTCString();
    const hasVersion = c.req.query('v') !== undefined;
    const cacheControl = options.cacheControl(c.req.path, hasVersion);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isCompressible = PRECOMPRESSIBLE_EXT.has(ext);

    c.header('Cache-Control', cacheControl);
    c.header('ETag', etag);
    c.header('Last-Modified', lastModified);
    if (isCompressible) appendVary(c.res.headers, 'Accept-Encoding');

    const ifNoneMatch = c.req.header('If-None-Match');
    if (etagMatches(ifNoneMatch, etag)) {
      return c.body(null, 304);
    }
    if (!ifNoneMatch) {
      const ims = c.req.header('If-Modified-Since');
      if (ims) {
        const imsTime = Date.parse(ims);
        if (
          Number.isFinite(imsTime) &&
          Math.floor(stat.mtimeMs / 1000) <= Math.floor(imsTime / 1000)
        ) {
          return c.body(null, 304);
        }
      }
    }

    c.header('Content-Type', contentType);
    if (ext === '.apk') {
      c.header('Content-Disposition', `attachment; filename="${path.basename(target)}"`);
    }
    let fileToRead = target;
    let fileSize = stat.size;
    if (isCompressible && stat.size >= 1024) {
      const encoding = pickEncoding(c.req.header('Accept-Encoding'));
      if (encoding) {
        const sidecar = `${target}.${encoding === 'br' ? 'br' : 'gz'}`;
        try {
          const sideStat = await fs.stat(sidecar);
          if (sideStat.isFile() && sideStat.size < stat.size) {
            fileToRead = sidecar;
            fileSize = sideStat.size;
            c.header('Content-Encoding', encoding);
          }
        } catch {
          // Sidecar absent; responseOptimizationMiddleware will compress on the fly.
        }
      }
    }

    c.header('Content-Length', String(fileSize));
    if (method === 'HEAD') return c.body(null, 200);
    const data = await fs.readFile(fileToRead);
    return c.body(new Uint8Array(data), 200);
  };
}

interface HtmlSnapshot {
  mtimeMs: number;
  raw: Uint8Array<ArrayBuffer>;
  br: Uint8Array<ArrayBuffer>;
  gz: Uint8Array<ArrayBuffer>;
  etag: string;
  lastModified: string;
}

export function createHtmlShellResponder(htmlFile: string) {
  let cached: HtmlSnapshot | null = null;

  async function load(): Promise<HtmlSnapshot> {
    const stat = await fs.stat(htmlFile);
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached;
    const rawBuf = await fs.readFile(htmlFile);
    const raw = new Uint8Array(rawBuf);
    const [brBuf, gzBuf] = await Promise.all([
      brotliAsync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
          [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
        },
      }),
      gzipAsync(raw, { level: 6 }),
    ]);
    cached = {
      mtimeMs: stat.mtimeMs,
      raw,
      br: new Uint8Array(brBuf),
      gz: new Uint8Array(gzBuf),
      etag: computeEtag(raw),
      lastModified: stat.mtime.toUTCString(),
    };
    return cached;
  }

  return async function respondHtml(c: Context, status: 200 | 404) {
    const snap = await load();
    c.header('Content-Type', 'text/html; charset=utf-8');
    c.header('Cache-Control', 'no-cache');
    c.header('ETag', snap.etag);
    c.header('Last-Modified', snap.lastModified);
    appendVary(c.res.headers, 'Accept-Encoding');

    if (status === 200 && etagMatches(c.req.header('If-None-Match'), snap.etag)) {
      return c.body(null, 304);
    }

    const encoding = pickEncoding(c.req.header('Accept-Encoding'));
    let payload = snap.raw;
    if (encoding === 'br' && snap.br.byteLength < snap.raw.byteLength) {
      c.header('Content-Encoding', 'br');
      payload = snap.br;
    } else if (encoding === 'gzip' && snap.gz.byteLength < snap.raw.byteLength) {
      c.header('Content-Encoding', 'gzip');
      payload = snap.gz;
    }
    c.header('Content-Length', String(payload.byteLength));
    if (c.req.method === 'HEAD') return c.body(null, status);
    return c.body(payload, status);
  };
}
