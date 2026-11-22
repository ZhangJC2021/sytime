const { dbStamp, setPublicRevalidateHeaders } = require('../../http-cache');
const { Hono } = require('hono');
const { catalog } = require('./store');
const { MenuError, cleanError } = require('./schema');
function mountMenuRoutes(app, db) {
  const router = new Hono();
  const responseCache = new Map();
  let lastStamp = '';
  function cachedJson(key, compute) {
    const stamp = dbStamp(db);
    if (stamp !== lastStamp) {
      responseCache.clear();
      lastStamp = stamp;
    }
    let body = responseCache.get(key);
    if (body === undefined) {
      body = JSON.stringify(compute());
      if (responseCache.size >= 32) responseCache.delete(responseCache.keys().next().value);
      responseCache.set(key, body);
    }
    return body;
  }
  const action = (handler) => async (c, next) => {
    try {
      await handler(c);
    } catch (error) {
      if (c.finalized) return next(error);
      c.res = c.json(
        { error: cleanError(error), code: error.code || 'menu_error' },
        error instanceof MenuError ? error.status : 500,
      );
    }
  };
  router.get(
    '/menu',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const ids = c.req.queries('source_id');
      if (ids?.length > 1 || (ids && (!ids[0] || ids[0].length > 100)))
        throw new MenuError('食谱选择无效');
      const all = c.req.queries('all');
      if (all && (all.length !== 1 || all[0] !== '1' || ids))
        throw new MenuError('食谱选择无效', 400);
      const key = all ? 'menu:all' : 'menu:' + (ids?.[0] || 'latest');
      const json = cachedJson(key, () => require('./public').weeklyMenu(db, ids?.[0], !!all));
      c.header('Content-Type', 'application/json; charset=UTF-8');
      c.res = c.body(json, 200);
    }),
  );
  router.get(
    '/dishes',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const json = cachedJson('dishes:catalog', () => catalog(db));
      c.header('Content-Type', 'application/json; charset=UTF-8');
      c.res = c.body(json, 200);
    }),
  );
  app.route('/api', router);
}
module.exports = { mountMenuRoutes };
