import { serve } from '@hono/node-server';
import 'dotenv/config';
import path from 'node:path';
import createApp from './app.js';
import { createHtmlShellResponder, createStaticHandler } from './http-cache.js';
import { query } from '../../../packages/db/src/client';
const root = path.resolve(process.env.APP_ROOT || process.cwd());
const { app, db, menuService } = createApp(root);
const webRoot = path.join(root, 'apps/web/dist');
app.all('/api', (c) => c.json({ error: 'not found' }, 404));
app.all('/api/*', (c) => c.json({ error: 'not found' }, 404));
app.on(
  ['GET', 'HEAD'],
  '/uploads/*',
  createStaticHandler({
    root: path.join(root, 'uploads'),
    rewriteRequestPath: (p) => p.replace(/^\/uploads/, ''),
    cacheControl: (reqPath) =>
      reqPath.startsWith('/uploads/approved/') ||
      reqPath.startsWith('/uploads/shops/') ||
      reqPath.startsWith('/uploads/weekly/')
        ? 'public, max-age=2592000, immutable'
        : 'public, max-age=604800, stale-while-revalidate=86400',
  }),
);
const cleanPageNames = new Set([
  'about',
  'download',
  'terms',
  'privacy',
  'map',
  'recipe',
  'dish',
  'shops',
  'shop',
  'shop-new',
  'announcements',
  'wiki',
  'wiki-edit',
  'inbox',
  'profile',
  'settings',
  'ticket',
  'admin',
  'login',
  'login-password',
  '404',
]);
const pages = new Set(['/', ...Array.from(cleanPageNames, (x) => `/${x}`)]);
app.on(['GET', 'HEAD'], '*', async (c, next) => {
  const reqPath = c.req.path;
  if (reqPath === '/index.html') {
    const qs = new URL(c.req.url).search;
    return c.redirect('/' + qs, 301);
  }
  if (reqPath === '/user.html') {
    const idParam = c.req.query('id') || '';
    if (/^[1-9]\d*$/.test(idParam)) {
      const row = query(db, 'SELECT id, username FROM users WHERE id = ?').get(Number(idParam)) as
        | { id: number; username: string | null }
        | undefined;
      if (row?.username) return c.redirect(`/user/@${encodeURIComponent(row.username)}`, 302);
      return c.redirect(`/user/${idParam}`, 302);
    }
    return c.redirect('/user/0', 302);
  }
  if (reqPath.endsWith('.html')) {
    const base = reqPath.slice(1, -5);
    if (cleanPageNames.has(base)) {
      const qs = new URL(c.req.url).search;
      return c.redirect(`/${base}${qs}`, 301);
    }
  }
  return next();
});
app.on(
  ['GET', 'HEAD'],
  '*',
  createStaticHandler({
    root: webRoot,
    cacheControl: (reqPath, hasVersion) => {
      if (reqPath.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
      if (reqPath.endsWith('.html')) return 'no-cache';
      if (hasVersion) return 'public, max-age=31536000, immutable';
      if (reqPath === '/img/icons.svg') return 'no-cache';
      if (reqPath.startsWith('/downloads/'))
        return 'public, max-age=86400, stale-while-revalidate=86400';
      if (reqPath.startsWith('/fonts/') || reqPath.startsWith('/vendor/'))
        return 'public, max-age=2592000, stale-while-revalidate=86400';
      return 'public, max-age=604800, stale-while-revalidate=86400';
    },
  }),
);
const respondHtml = createHtmlShellResponder(path.join(webRoot, 'index.html'));
const userProfileRoute = /^\/user\/(?:@[A-Za-z0-9_-]{1,32}|[1-9]\d*)$/;
app.on(['GET', 'HEAD'], '*', async (c) => {
  if (
    c.req.path.startsWith('/uploads/') ||
    c.req.path.split('/').some((part) => part.startsWith('.'))
  )
    return c.notFound();
  const isKnown = pages.has(c.req.path) || userProfileRoute.test(c.req.path);
  return respondHtml(c, isKnown ? 200 : 404);
});
app.onError((error, c) => {
  console.error('[api]', error.message);
  return c.json(
    {
      error: 'server error',
    },
    500,
  );
});
const server = serve({ fetch: app.fetch, port: Number(process.env.PORT || 3000) }, () => {
  console.log(`Campus map running at http://localhost:${process.env.PORT || 3000}`);
  menuService.start();
});
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await menuService.close();
  server.close(() => {
    db.$client.close();
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
