const { query } = require('../../../../packages/db/src/client.ts');
const { normalizeDefaultPage } = require('../../../../packages/shared/src/index.ts');
const { normalizeShopSorting } = require('../../../../packages/shared/src/shopSort.ts');
const { resolveUserByIdent } = require('../domain/accounts/security');

const { equippedTitle: equippedTitleOf, ownedTitles } = require('../domain/titles/store');

module.exports = function mountProfileRoutes(app, services) {
  const { requireLogin, db } = services;
  app.get('/api/user/profile', requireLogin, function (c) {
    const user = query(
      db,
      "SELECT CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END auth_source, (sso_subject IS NOT NULL AND sso_profile_synced_at IS NULL) AS sso_sync_required, id, real_name, username, nickname, avatar_url, signature, role, default_page, default_floor, recipe_default_view, shop_default_sort, shop_default_order, shop_default_type, shop_layout, shop_layout_mode, default_collection_shops, collection_default_public, show_role, status FROM users WHERE id = ?",
    ).get(c.get('user').id);
    if (!user) {
      c.res = c.json({ error: 'user not found' }, 404);
      return;
    }
    c.res = c.json({
      user: Object.assign({}, user, {
        real_name: user.real_name || '',
        username: user.username || null,
        nickname: user.nickname || '',
        default_page: normalizeDefaultPage(user.default_page),
        title: equippedTitleOf(db, c.get('user').id),
      }),
    });
  });
  app.get('/api/users/:id/profile', function (c) {
    const found = resolveUserByIdent(db, c.req.param().id);
    if (!found) {
      c.res = c.json({ error: 'user not found' }, 404);
      return;
    }
    const user = query(
      db,
      "SELECT CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END auth_source, id, real_name, username, nickname, avatar_url, signature, role, show_role, status FROM users WHERE id = ?",
    ).get(found.id);
    if (!user) {
      c.res = c.json({ error: 'user not found' }, 404);
      return;
    }
    c.res = c.json({
      user: Object.assign({}, user, {
        real_name: user.real_name || '',
        username: user.username || null,
        nickname: user.nickname || '',
        title: equippedTitleOf(db, found.id),
      }),
    });
  });
  app.get('/api/users/:id/titles', function (c) {
    const found = resolveUserByIdent(db, c.req.param().id);
    if (!found) {
      c.res = c.json({ error: 'user not found' }, 404);
      return;
    }
    const titles = ownedTitles(db, found.id).map(function (t) {
      return {
        id: t.id,
        name: t.name,
        hue: t.hue,
        description: t.description,
        source: t.source,
        equipped: t.equipped,
      };
    });
    c.res = c.json({ titles: titles });
  });
  app.put('/api/user/settings', requireLogin, function (c) {
    const body = c.get('body') || {};
    const current = query(
      db,
      'SELECT default_page, default_floor, recipe_default_view, shop_default_sort, shop_default_order, shop_default_type, shop_layout, shop_layout_mode, collection_default_public, show_role FROM users WHERE id = ?',
    ).get(c.get('user').id);
    if (!current) {
      c.res = c.json({ error: 'user not found' }, 404);
      return;
    }
    let collectionDefaultPublic = current.collection_default_public;
    if (body.collection_default_public !== undefined) {
      if (body.collection_default_public !== 0 && body.collection_default_public !== 1) {
        c.res = c.json({ error: '默认公开设置只能是 0 或 1' }, 400);
        return;
      }
      collectionDefaultPublic = body.collection_default_public;
    }
    let defaultPage = normalizeDefaultPage(current.default_page);
    if (body.default_page !== undefined) {
      defaultPage = normalizeDefaultPage(body.default_page);
    }
    let defaultFloor = current.default_floor;
    if (body.default_floor !== undefined) {
      const floor = parseInt(body.default_floor, 10);
      defaultFloor = isNaN(floor) || floor < 1 || floor > 4 ? 1 : floor;
    }
    let recipeView = current.recipe_default_view;
    if (body.recipe_default_view !== undefined) {
      recipeView =
        ['all', 'reviews', 'weekly', 'daily'].indexOf(body.recipe_default_view) === -1
          ? 'all'
          : body.recipe_default_view;
    }
    const sorting = normalizeShopSorting(
      body.shop_default_sort !== undefined ? body.shop_default_sort : current.shop_default_sort,
      body.shop_default_order !== undefined
        ? body.shop_default_order
        : body.shop_default_sort !== undefined
          ? undefined
          : current.shop_default_order,
    );
    const shopSort = sorting.sort;
    const shopOrder = sorting.order;
    let shopType = current.shop_default_type;
    if (body.shop_default_type !== undefined) {
      shopType =
        typeof body.shop_default_type === 'string'
          ? body.shop_default_type.trim().slice(0, 20)
          : '';
    }
    let shopLayout = current.shop_layout;
    if (body.shop_layout !== undefined) {
      shopLayout = body.shop_layout === 'split' ? 'split' : 'stacked';
    }
    let shopLayoutMode = current.shop_layout_mode;
    if (body.shop_layout_mode !== undefined) {
      shopLayoutMode = body.shop_layout_mode === 'auto' ? 'auto' : 'manual';
    }
    let showRole = current.show_role;
    if (body.show_role !== undefined) {
      showRole = body.show_role === 0 || body.show_role === false || body.show_role === '0' ? 0 : 1;
    }
    query(
      db,
      'UPDATE users SET default_page = ?, default_floor = ?, recipe_default_view = ?, shop_default_sort = ?, shop_default_order = ?, shop_default_type = ?, shop_layout = ?, shop_layout_mode = ?, collection_default_public = ?, show_role = ? WHERE id = ?',
    ).run(
      defaultPage,
      defaultFloor,
      recipeView,
      shopSort,
      shopOrder,
      shopType,
      shopLayout,
      shopLayoutMode,
      collectionDefaultPublic,
      showRole,
      c.get('user').id,
    );
    c.res = c.json({
      default_page: defaultPage,
      default_floor: defaultFloor,
      recipe_default_view: recipeView,
      shop_default_sort: shopSort,
      shop_default_order: shopOrder,
      shop_default_type: shopType,
      shop_layout: shopLayout,
      shop_layout_mode: shopLayoutMode,
      collection_default_public: collectionDefaultPublic,
      show_role: showRole,
    });
  });
};
