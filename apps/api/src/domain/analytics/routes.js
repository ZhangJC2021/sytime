const crypto = require('node:crypto');
const { getCookie, setCookie } = require('hono/cookie');
const { action, error } = require('../accounts/security');
const store = require('./store');

const VID_COOKIE = 'sytime_vid';
const VID_PATTERN = /^[a-f0-9]{16,64}$/;
const TRACKED_API_PREFIXES = [
  '/api/menu',
  '/api/dishes',
  '/api/recipes',
  '/api/shops',
  '/api/wiki',
  '/api/announcements',
  '/api/map',
  '/api/user/profile',
];

function isTrackedApiPath(reqPath) {
  return TRACKED_API_PREFIXES.some(
    (prefix) => reqPath === prefix || reqPath.startsWith(prefix + '/'),
  );
}

module.exports = function mountAnalyticsRoutes(app, services) {
  const { db, checkRole, JWT_SECRET } = services;
  const seenApiHours = new Set();

  function rememberApiHour(key) {
    if (seenApiHours.has(key)) return false;
    if (seenApiHours.size >= 10000) seenApiHours.clear();
    seenApiHours.add(key);
    return true;
  }

  function resolveVisitor(c, { issueCookie = false } = {}) {
    const user = c.get('user');
    if (user?.id) {
      return { visitorKey: `u:${user.id}`, userId: user.id };
    }
    const existing = getCookie(c, VID_COOKIE);
    if (existing && VID_PATTERN.test(existing)) {
      return { visitorKey: `v:${existing}`, userId: null };
    }
    if (issueCookie) {
      const vid = crypto.randomBytes(16).toString('hex');
      const secure =
        new URL(c.req.url).protocol === 'https:' || process.env.NODE_ENV === 'production';
      setCookie(c, VID_COOKIE, vid, {
        httpOnly: true,
        secure,
        sameSite: 'Lax',
        path: '/',
        maxAge: 365 * 24 * 60 * 60,
      });
      return { visitorKey: `v:${vid}`, userId: null };
    }
    const day = store.beijingDay();
    return {
      visitorKey: store.anonymousVisitorKey(
        JWT_SECRET,
        day,
        c.get('clientIp'),
        c.req.header('User-Agent') || '',
      ),
      userId: null,
    };
  }

  function clientHintFromRequest(c, bodyHint = '') {
    return bodyHint || c.req.header('X-Sytime-Client') || c.req.header('X-Client-Platform') || '';
  }

  // Record a login event (Web, iOS, Android)
  function recordLogin(c, userId) {
    try {
      store.recordEvent(db, {
        visitorKey: `u:${userId}`,
        userId,
        eventType: 'login',
        page: 'login',
        ua: c.req.header('User-Agent') || '',
        clientHint: clientHintFromRequest(c),
      });
    } catch {
      /* Analytics must never block authentication. */
    }
  }

  // Lightweight middleware to capture active usage from native apps & direct API readers (max once per visitor/day/hour)
  app.use('/api/*', async (c, next) => {
    await next();
    if (c.req.method !== 'GET' || c.res.status >= 400 || !isTrackedApiPath(c.req.path)) return;
    try {
      const ua = c.req.header('User-Agent') || '';
      const hint = clientHintFromRequest(c);
      const user = c.get('user');
      // Only attach user if already authenticated by route middleware; otherwise fall back to anonymous visitor.
      const { visitorKey, userId } = user?.id
        ? { visitorKey: `u:${user.id}`, userId: user.id }
        : resolveVisitor(c, { issueCookie: false });
      const nowMs = Date.now();
      const dedupeKey = `${visitorKey}|${store.beijingDay(nowMs)}|${store.beijingHour(nowMs)}`;
      if (!rememberApiHour(dedupeKey)) return;
      store.recordEvent(db, {
        visitorKey,
        userId,
        eventType: 'api',
        page: '',
        ua,
        clientHint: hint,
        at: nowMs,
      });
    } catch {
      /* Never interfere with normal API responses. */
    }
  });

  // Web SPA pageview beacon
  app.post(
    '/api/analytics/visit',
    checkRole(),
    action((c) => {
      const body = c.get('body') || {};
      const page = store.normalizePage(body.page);
      if (!page) return c.json({ ok: true, ignored: true });
      const { visitorKey, userId } = resolveVisitor(c, { issueCookie: true });
      const hint =
        typeof body.platform === 'string' && body.platform.length <= 32
          ? body.platform
          : clientHintFromRequest(c);
      store.recordEvent(db, {
        visitorKey,
        userId,
        eventType: 'pageview',
        page,
        ua: c.req.header('User-Agent') || '',
        clientHint: hint,
      });
      return c.json({ ok: true });
    }),
  );

  // Admin & operator analytics dashboard data
  app.get(
    '/api/admin/analytics',
    checkRole('admin'),
    action((c) => {
      const range = c.req.query('range') || '30d';
      if (!['7d', '30d', '90d'].includes(range)) {
        throw error(422, '统计时间范围无效');
      }
      return c.json(store.getAnalytics(db, { range }));
    }),
  );

  return { recordLogin };
};
