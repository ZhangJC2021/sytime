const { settleNotifications, submissionTarget } = require('./notifications');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { setCookie, deleteCookie } = require('hono/cookie');
const { query } = require('../../../../../packages/db/src/client.ts');
const { normalizeDefaultPage, validHandle } = require('../../../../../packages/shared/src/index.ts');
const { withUpload } = require('../../upload');
const { createModeration, image, labels } = require('./moderation');
const {
  action,
  error,
  text,
  password,
  notify,
  audit,
  revoke,
  limited,
  target,
  verifyPassword,
  now,
} = require('./security');
const dishes = require('../dishes/store');
const dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);
module.exports = function mountAccounts(app, services) {
  const { db, root, JWT_SECRET, JWT_EXPIRES_IN, checkRole, requireLogin, recordLogin, analytics } =
    services;
  const staff = checkRole('admin');
  const moderation = createModeration(db, root);
  const body = (c) => c.get('body') || {};
  const current = (c) => c.get('user');
  const secure = (c) =>
    new URL(c.req.url).protocol === 'https:' || process.env.NODE_ENV === 'production';
  const consume = (c, operation, max = 10) => limited(db, operation + ':' + c.get('clientIp'), max);
  const sessionUser = (user) => ({
    id: user.id,
    real_name: user.real_name || '',
    username: user.username || null,
    nickname: user.nickname || '',
    role: user.role,
    default_page: normalizeDefaultPage(user.default_page),
    auth_source: user.sso_subject ? 'sso' : 'local',
  });
  const localAllowed = (user) => !user.sso_subject;
  function verifyLocal(id) {
    if (query(db, 'SELECT sso_subject FROM users WHERE id=?').get(id)?.sso_subject)
      throw error(403, '该账号由社盟管理，不支持此操作');
  }
  function verifySso(id) {
    if (!query(db, 'SELECT sso_subject FROM users WHERE id=?').get(id)?.sso_subject)
      throw error(403, '账号密码登录的账号拾光号固定为登录用户名，不可修改');
  }
  function issueSession(c, user) {
    const sid = crypto.randomBytes(32).toString('hex');
    const token = jwt.sign({ id: user.id, sid }, JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'sytime',
      audience: 'sytime-web',
      expiresIn: JWT_EXPIRES_IN,
    });
    const expires = jwt.decode(token).exp;
    const loginAt = now();
    db.$client.transaction(() => {
      query(db, 'DELETE FROM account_sessions WHERE expires_at<=?').run(loginAt);
      query(db, 'INSERT INTO account_sessions(id,user_id,version,expires_at) VALUES(?,?,?,?)').run(
        sid,
        user.id,
        user.session_version,
        expires,
      );
      audit(db, user.id, user.id, 'session.created');
      recordLogin(user.id, loginAt);
    })();
    analytics?.recordLogin(c, user.id);
    setCookie(c, 'sytime_session', token, {
      httpOnly: true,
      secure: secure(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: expires - now(),
    });
    return token;
  }
  const sso = require('./sso')(app, { ...services, issueSession, sessionUser, localAllowed });
  app.post(
    '/api/login',
    action((c) => {
      consume(c, 'login', 30);
      const value = body(c);
      const username = text(value.username, '拾光号', 32).toLowerCase();
      limited(db, 'login-account:' + username, 10);
      const user = query(db, 'SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
      const candidate =
        typeof value.password === 'string' && Buffer.byteLength(value.password) <= 72
          ? value.password
          : '';
      const correct = bcrypt.compareSync(candidate, user?.password_hash || dummyHash);
      if (!user || !correct || !localAllowed(user)) throw error(401, '拾光号或密码不正确');
      if (user.status === 'banned')
        return c.json(
          {
            error: 'banned',
            ban_reason: user.ban_reason,
            ban_image: user.ban_image,
            allow_appeal: user.allow_appeal,
            last_appeal:
              query(
                db,
                "SELECT status,reason,reviewed_at FROM moderation_requests WHERE user_id=? AND kind='appeal' ORDER BY id DESC LIMIT 1",
              ).get(user.id) || null,
          },
          403,
        );
      if (!['user', 'student', 'teacher', 'admin', 'operator'].includes(user.role))
        throw error(403, '账号角色无效，请联系运营者');
      const token = issueSession(c, user);
      return c.json({ token, user: sessionUser(user) });
    }),
  );
  app.post(
    '/api/logout',
    requireLogin,
    action((c) => {
      query(db, 'DELETE FROM account_sessions WHERE id=?').run(current(c).session_id);
      deleteCookie(c, 'sytime_session', { path: '/' });
      return c.json({
        ok: true,
        logout_url: current(c).auth_source === 'sso' ? sso.logoutUrl() : '',
      });
    }),
  );
  app.post(
    '/api/user/sessions/revoke',
    requireLogin,
    action((c) => {
      verifyLocal(current(c).id);
      verifyPassword(db, current(c).id, body(c).password);
      revoke(db, current(c).id);
      deleteCookie(c, 'sytime_session', { path: '/' });
      return c.json({ ok: true });
    }),
  );
  app.get('/api/me', checkRole(), (c) => c.json({ user: current(c) }));
  app.put(
    '/api/user/password',
    requireLogin,
    action((c) => {
      limited(db, 'password:' + current(c).id, 10);
      const value = body(c);
      verifyLocal(current(c).id);
      verifyPassword(db, current(c).id, value.oldPassword || value.old_password);
      const hash = bcrypt.hashSync(password(value.newPassword || value.new_password), 12);
      db.$client.transaction(() => {
        query(db, 'UPDATE users SET password_hash=? WHERE id=?').run(hash, current(c).id);
        revoke(db, current(c).id);
        audit(db, current(c).id, current(c).id, 'password.changed');
        notify(db, current(c).id, '密码已修改', '所有设备的登录已失效，请使用新密码重新登录。');
      })();
      deleteCookie(c, 'sytime_session', { path: '/' });
      return c.json({ ok: true, reauthenticate: true });
    }),
  );
  for (const field of ['username', 'nickname', 'signature'])
    app.put(
      '/api/user/' + field,
      requireLogin,
      action((c) => {
        if (field === 'username') verifySso(current(c).id);
        const value = text(
          body(c)[field],
          field === 'username' ? '拾光号' : field === 'nickname' ? '昵称' : '个性签名',
          field === 'username' ? 24 : field === 'nickname' ? 20 : 200,
          field === 'nickname' || field === 'signature',
        );
        if (field === 'username' && !validHandle(value))
          throw error(422, '拾光号须为 3–24 位字母、数字或下划线，且至少包含一个字母');
        if (
          field === 'username' &&
          query(db, 'SELECT id FROM users WHERE username=? COLLATE NOCASE AND id<>?').get(
            value,
            current(c).id,
          )
        )
          throw error(409, '拾光号已被使用');
        const result = moderation.submit(current(c), field, { value });
        return c.json(result, result.published ? 200 : 202);
      }),
    );
  const uploadPolicy = { memory: true, maxBytes: 2 * 1024 * 1024, maxFields: 12 };
  app.post(
    '/api/user/avatar',
    requireLogin,
    action((c) =>
      withUpload(c, uploadPolicy, 'avatar', async (err) => {
        if (err) throw error(422, err.message);
        if (!c.get('file')) throw error(422, '请选择头像图片');
        const result = moderation.submit(current(c), 'avatar', {
          image_data: await image(c.get('file')),
        });
        c.res = c.json(result, result.published ? 200 : 202);
      }),
    ),
  );
  app.post(
    '/api/recipes',
    checkRole('student'),
    action((c) =>
      withUpload(c, uploadPolicy, 'image', async (err) => {
        if (err) throw error(422, err.message);
        const value = body(c);
        const dish = dishes.findDish(db, value.dish_id);
        if (!dish) throw error(422, '请从下拉列表选择已有菜品');
        const rating = Number(value.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5)
          throw error(422, '评分必须是 1 到 5 的整数');
        const result = moderation.submit(
          current(c),
          'dish_review',
          {
            dish_id: dish.id,
            name: dish.name,
            rating,
            comment: text(value.comment, '评论', 500, true),
            image_data: await image(c.get('file')),
          },
          String(dish.id),
        );
        c.res = c.json(result, result.published ? 201 : 202);
      }),
    ),
  );
  app.post(
    '/api/user/appeal',
    action((c) => {
      consume(c, 'appeal', 15);
      const value = body(c);
      let owner = sso.appealOwner(c);
      if (!owner) {
        const username = text(value.username, '用户名', 32).toLowerCase();
        owner = query(db, 'SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
        const correct = bcrypt.compareSync(
          typeof value.password === 'string' && Buffer.byteLength(value.password) <= 72
            ? value.password
            : '',
          owner?.password_hash || dummyHash,
        );
        if (!owner || !correct || !localAllowed(owner)) throw error(403, '账号或密码不正确');
      }
      if (owner.status !== 'banned' || !owner.allow_appeal)
        throw error(403, '此账号不允许在线申诉，请联系运营者');
      const imageData = null;
      if (value.appeal_image) {
        if (
          typeof value.appeal_image !== 'string' ||
          !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value.appeal_image) ||
          value.appeal_image.length > 2_800_000
        )
          throw error(422, '申诉图片无效');
        const buffer = Buffer.from(value.appeal_image.split(',')[1], 'base64');
        return image({
          buffer,
          size: buffer.length,
          mimetype: value.appeal_image.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
        }).then((result) =>
          c.json(
            moderation.submit(owner, 'appeal', {
              appeal_reason: text(value.appeal_reason, '申诉理由', 500),
              image_data: result,
            }),
            202,
          ),
        );
      }
      return c.json(
        moderation.submit(owner, 'appeal', {
          appeal_reason: text(value.appeal_reason, '申诉理由', 500),
          image_data: imageData,
        }),
        202,
      );
    }),
  );
  function page(c) {
    return {
      limit: Math.min(50, Math.max(1, Math.trunc(Number(c.req.query('limit'))) || 20)),
      offset: Math.max(0, Math.trunc(Number(c.req.query('offset')) || 0)),
    };
  }
  function loadReviewLookups(parsed) {
    const shopIds = [
      ...new Set(
        parsed
          .filter((item) => item.row.kind === 'shop_review' && item.payload.shop_id)
          .map((item) => Number(item.payload.shop_id)),
      ),
    ];
    const dishIds = [
      ...new Set(
        parsed
          .filter((item) => item.row.kind === 'dish_review' && item.payload.dish_id)
          .map((item) => Number(item.payload.dish_id)),
      ),
    ];
    const approvedRecipeIds = [
      ...new Set(
        parsed
          .filter(
            (item) =>
              item.row.kind === 'dish_review' &&
              item.row.status === 'approved' &&
              item.row.published_id &&
              !item.payload.image_url,
          )
          .map((item) => Number(item.row.published_id)),
      ),
    ];
    const wikiEditEntryIds = [
      ...new Set(
        parsed
          .filter((item) => item.row.kind === 'wiki_edit')
          .map((item) => Number(item.payload.entry_id) || Number(item.row.subject_key) || 0)
          .filter((id) => id > 0),
      ),
    ];
    const lookups = {
      shops: new Map(),
      dishes: new Map(),
      recipeImages: new Map(),
      shopReviewImages: new Map(),
      liveWikiEntries: new Set(),
    };
    if (shopIds.length) {
      const marks = shopIds.map(() => '?').join(',');
      for (const s of query(db, `SELECT id,name,type FROM shops WHERE id IN (${marks})`).all(
        ...shopIds,
      ))
        lookups.shops.set(Number(s.id), s);
      for (const sr of query(
        db,
        `SELECT shop_id,user_id,image_url FROM shop_reviews WHERE shop_id IN (${marks}) AND image_url<>''`,
      ).all(...shopIds))
        lookups.shopReviewImages.set(`${sr.shop_id}:${sr.user_id}`, sr.image_url);
    }
    if (dishIds.length) {
      const marks = dishIds.map(() => '?').join(',');
      for (const d of query(db, `SELECT id,name FROM dishes WHERE id IN (${marks})`).all(
        ...dishIds,
      ))
        lookups.dishes.set(Number(d.id), d.name);
    }
    if (approvedRecipeIds.length) {
      const marks = approvedRecipeIds.map(() => '?').join(',');
      for (const rec of query(
        db,
        `SELECT id,image_url FROM recipes WHERE id IN (${marks}) AND COALESCE(image_url,'')<>''`,
      ).all(...approvedRecipeIds))
        lookups.recipeImages.set(Number(rec.id), rec.image_url);
    }
    if (wikiEditEntryIds.length) {
      const marks = wikiEditEntryIds.map(() => '?').join(',');
      for (const entry of query(
        db,
        `SELECT id FROM wiki_entries WHERE deleted_at IS NULL AND id IN (${marks})`,
      ).all(...wikiEditEntryIds))
        lookups.liveWikiEntries.add(Number(entry.id));
    }
    return lookups;
  }
  function buildReviewContext(request, payload) {
    const target =
      request.status === 'approved' ? submissionTarget(db, { ...request, payload }) : '';
    const context = {
      target_url: target && !target.startsWith('/profile') ? target : '',
    };
    if (request.kind === 'username') context.current_value = request.username || '';
    if (request.kind === 'nickname') context.current_value = request.nickname || '';
    if (request.kind === 'signature') context.current_value = request.current_signature || '';
    if (request.kind === 'avatar') {
      context.current_value = request.avatar_url || '';
      if (request.status === 'approved' && !payload.image_url && request.avatar_url) {
        context.published_image_url = safeImagePreviewUrl(request.avatar_url);
        context.image_from_current_profile = true;
      }
    }
    if (request.kind === 'shop_review' && payload.shop_id) {
      const shop = query(db, 'SELECT id,name,type,address FROM shops WHERE id=?').get(
        payload.shop_id,
      );
      context.shop_exists = !!shop;
      if (shop) {
        context.shop_name = shop.name;
        context.shop_type = shop.type;
        context.shop_address = shop.address;
      }
      if (request.status === 'approved' && !payload.image_url) {
        const rev = query(
          db,
          'SELECT image_url FROM shop_reviews WHERE shop_id=? AND user_id=?',
        ).get(payload.shop_id, request.user_id);
        if (rev?.image_url) context.published_image_url = safeImagePreviewUrl(rev.image_url);
      }
    }
    if (request.kind === 'dish_review' && payload.dish_id) {
      const dish = query(db, 'SELECT id,name FROM dishes WHERE id=?').get(payload.dish_id);
      context.dish_exists = !!dish;
      if (dish) context.dish_name = dish.name;
      if (request.status === 'approved' && !payload.image_url && request.published_id) {
        const rec = query(db, 'SELECT image_url FROM recipes WHERE id=?').get(
          request.published_id,
        );
        if (rec?.image_url) context.published_image_url = safeImagePreviewUrl(rec.image_url);
      }
    }
    if (request.kind === 'appeal') {
      context.ban_reason = request.ban_reason || '';
      context.allow_appeal = Boolean(request.allow_appeal);
    }
    if (request.kind === 'wiki_edit') {
      const entryId = Number(request.subject_key) || Number(payload.entry_id) || 0;
      if (entryId) {
        const entry = query(
          db,
          'SELECT id,manual_locked,lock_reason,deleted_at FROM wiki_entries WHERE id=?',
        ).get(entryId);
        if (entry) {
          context.wiki_entry_id = entry.id;
          context.wiki_manual_locked = Boolean(entry.manual_locked);
          context.wiki_lock_reason = entry.lock_reason || '';
          context.wiki_deleted = Boolean(entry.deleted_at);
        }
      }
    }
    return context;
  }
  app.get(
    '/api/user/submissions',
    requireLogin,
    action((c) => {
      const { limit, offset } = page(c);
      const userId = current(c).id;
      const requestedId = Number(c.req.query('id')) || null;
      const status = c.req.query('status') || 'all';
      const kind = c.req.query('kind') || '';
      const sort = c.req.query('sort') || 'newest';
      const q = text(c.req.query('q') || '', '搜索', 60, true);
      if (!['pending', 'approved', 'rejected', 'withdrawn', 'all'].includes(status))
        throw error(422, '审核状态无效');
      if (kind && !labels[kind]) throw error(422, '审核类型无效');
      if (!['newest', 'oldest'].includes(sort)) throw error(422, '排序方式无效');

      const searchFilter = () => {
        if (!q) return { clause: '', params: [] };
        const numericId = q.replace(/^#/, '').trim();
        const like = `%${q}%`;
        return {
          clause: `(
            CAST(r.id AS TEXT) = ?
            OR COALESCE(r.reason, '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.value'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.title'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.name'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.comment'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.content'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.appeal_reason'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.address'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.summary'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.folder_path'), '') LIKE ?
            OR (r.kind='shop_review' AND EXISTS (
              SELECT 1 FROM shops s WHERE s.id = CAST(json_extract(r.payload, '$.shop_id') AS INTEGER) AND s.name LIKE ?
            ))
          )`,
          params: [
            numericId,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
          ],
        };
      };
      const buildWhere = ({ includeStatus = true, includeKind = true } = {}) => {
        const clauses = ['r.user_id=?'];
        const params = [userId];
        if (requestedId) {
          clauses.push('r.id=?');
          params.push(requestedId);
        }
        if (includeStatus && status !== 'all') {
          clauses.push('r.status=?');
          params.push(status);
        }
        if (includeKind && kind) {
          clauses.push('r.kind=?');
          params.push(kind);
        }
        const search = searchFilter();
        if (search.clause) {
          clauses.push(search.clause);
          params.push(...search.params);
        }
        return {
          where: `WHERE ${clauses.join(' AND ')}`,
          params,
        };
      };

      const mainFilter = buildWhere({ includeStatus: true, includeKind: true });
      const orderDir = sort === 'oldest' ? 'ASC' : 'DESC';
      const rows = query(
        db,
        `SELECT r.id,r.user_id,r.kind,r.subject_key,r.status,r.reason,r.reviewer_id,r.created_at,r.reviewed_at,r.published_id,r.payload,
          u.username,u.nickname,u.avatar_url
         FROM moderation_requests r
         JOIN users u ON u.id=r.user_id
         ${mainFilter.where}
         ORDER BY r.id ${orderDir} LIMIT ? OFFSET ?`,
      ).all(...mainFilter.params, limit, offset);
      const parsed = rows.map((row) => ({
        row,
        payload: JSON.parse(row.payload || '{}'),
      }));
      const lookups = loadReviewLookups(parsed);

      const requests = parsed.map(({ row, payload }) => {
        const { payload: _raw, username: _u, nickname: _n, avatar_url: _a, ...rest } = row;
        const { preview } = buildReviewPreview(row, payload, lookups);
        if (!preview.image_url && typeof payload.image_data === 'string' && payload.image_data) {
          preview.image_url = payload.image_data;
        }
        const entryId = Number(payload.entry_id) || Number(row.subject_key) || 0;
        return {
          ...rest,
          ...(row.kind.startsWith('wiki_') ? { payload } : {}),
          ...(row.kind === 'wiki_edit'
            ? { entry_exists: lookups.liveWikiEntries.has(entryId) }
            : {}),
          target_url: submissionTarget(db, { ...row, user_id: userId, payload }),
          summary:
            payload.title ||
            payload.value ||
            payload.content ||
            payload.comment ||
            payload.name ||
            payload.appeal_reason ||
            '头像变更',
          preview,
        };
      });

      const total = query(
        db,
        `SELECT count(*) n FROM moderation_requests r ${mainFilter.where}`,
      ).get(...mainFilter.params).n;

      const statusFilter = buildWhere({ includeStatus: false, includeKind: true });
      const status_counts = { all: 0, pending: 0, approved: 0, rejected: 0, withdrawn: 0 };
      for (const s of query(
        db,
        `SELECT r.status,count(*) n FROM moderation_requests r ${statusFilter.where} GROUP BY r.status`,
      ).all(...statusFilter.params)) {
        if (Object.hasOwn(status_counts, s.status)) status_counts[s.status] = Number(s.n);
        status_counts.all += Number(s.n);
      }

      const kindFilter = buildWhere({ includeStatus: true, includeKind: false });
      const kind_counts = {};
      for (const k of query(
        db,
        `SELECT r.kind,count(*) n FROM moderation_requests r ${kindFilter.where} GROUP BY r.kind`,
      ).all(...kindFilter.params)) {
        kind_counts[k.kind] = Number(k.n);
      }

      return c.json({
        requests,
        total,
        status_counts,
        kind_counts,
      });
    }),
  );
  app.get(
    '/api/user/submissions/:id',
    requireLogin,
    action((c) => {
      const rawId = c.req.param('id');
      if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId)))
        throw error(404, '申请不存在');
      const request = query(
        db,
        `SELECT r.*,
          u.real_name,u.username,u.nickname,u.avatar_url,u.role,u.status AS applicant_status,
          CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
          u.ban_reason,u.allow_appeal,u.signature AS current_signature
         FROM moderation_requests r
         JOIN users u ON u.id=r.user_id
         WHERE r.id=? AND r.user_id=?`,
      ).get(Number(rawId), current(c).id);
      if (!request) throw error(404, '申请不存在');
      const payload = JSON.parse(request.payload || '{}');
      const context = buildReviewContext(request, payload);
      const entryId =
        request.kind === 'wiki_edit'
          ? Number(payload.entry_id) || Number(request.subject_key) || 0
          : 0;
      const entry_exists =
        request.kind === 'wiki_edit'
          ? !!query(db, 'SELECT id FROM wiki_entries WHERE id=? AND deleted_at IS NULL').get(
              entryId,
            )
          : undefined;
      return c.json({
        request: {
          ...request,
          payload,
          context,
          ...(entry_exists !== undefined ? { entry_exists } : {}),
        },
      });
    }),
  );
  app.post(
    '/api/user/submissions/:id/withdraw',
    requireLogin,
    action((c) =>
      db.$client.transaction(() => {
        const request = query(db, 'SELECT * FROM moderation_requests WHERE id=? AND user_id=?').get(
          c.req.param('id'),
          current(c).id,
        );
        if (!request) throw error(404, '申请不存在');
        if (request.status !== 'pending') throw error(409, '申请已处理');
        const payload = JSON.parse(request.payload);
        delete payload.image_data;
        query(
          db,
          "UPDATE moderation_requests SET status='withdrawn',reviewed_at=unixepoch(),payload=? WHERE id=?",
        ).run(JSON.stringify(payload), request.id);
        audit(db, current(c).id, current(c).id, 'submission.withdrawn', { id: request.id });
        settleNotifications(db, 'moderation_pending', request.id);
        notify(db, current(c).id, '申请已撤回', labels[request.kind] + '申请已取消。', {
          kind: 'moderation_result',
          id: request.id,
        });
        return c.json({ ok: true });
      })(),
    ),
  );
  function safeImagePreviewUrl(url) {
    return typeof url === 'string' && /^\/(uploads|api\/wiki\/images)\//.test(url) ? url : '';
  }
  function buildReviewPreview(row, payload, lookups) {
    const hasPendingData = typeof payload.image_data === 'string' && payload.image_data.length > 0;
    const directUrl = safeImagePreviewUrl(payload.image_url);
    const wikiImages = Array.isArray(payload.images) ? payload.images : [];
    const target = row.status === 'approved' ? submissionTarget(db, { ...row, payload }) : '';
    const target_url = target && !target.startsWith('/profile') ? target : '';
    let publishedImageUrl = directUrl;
    if (!publishedImageUrl && row.status === 'approved') {
      if (row.kind === 'dish_review' && row.published_id) {
        publishedImageUrl = safeImagePreviewUrl(lookups.recipeImages.get(row.published_id));
      } else if (row.kind === 'shop_review' && payload.shop_id) {
        publishedImageUrl = safeImagePreviewUrl(
          lookups.shopReviewImages.get(`${payload.shop_id}:${row.user_id}`),
        );
      } else if (row.kind === 'avatar') {
        publishedImageUrl = safeImagePreviewUrl(row.avatar_url);
      }
    }
    const image_url =
      publishedImageUrl || (wikiImages.length ? `/api/wiki/images/${wikiImages[0]}` : '');
    const image_count = wikiImages.length || (hasPendingData || image_url ? 1 : 0);
    const has_image = image_count > 0;
    let title;
    let detail = '';
    const meta = {};
    switch (row.kind) {
      case 'username':
        title = payload.value ? `@${payload.value}` : '';
        detail =
          row.status === 'approved'
            ? row.username === payload.value
              ? '已生效为当前拾光号'
              : row.username
                ? `当前拾光号：@${row.username}`
                : ''
            : row.username
              ? `当前拾光号：@${row.username}`
              : '首次设置拾光号';
        break;
      case 'nickname':
        title = String(payload.value || '') || '清空昵称';
        detail =
          row.status === 'approved'
            ? (row.nickname || '') === (payload.value || '')
              ? '已生效为当前昵称'
              : row.nickname
                ? `当前昵称：${row.nickname}`
                : ''
            : row.nickname
              ? `当前昵称：${row.nickname}`
              : '首次设置昵称';
        break;
      case 'signature':
        title = String(payload.value || '') || '清空个性签名';
        break;
      case 'avatar':
        title =
          row.status === 'approved'
            ? '头像变更已生效'
            : row.status === 'pending'
              ? '上传新头像图片'
              : '头像变更申请';
        detail = hasPendingData
          ? '包含待审核头像图片'
          : image_url
            ? '可预览已发布头像'
            : '原待审核图片已清理';
        break;
      case 'dish_review': {
        const dishName = lookups.dishes.get(Number(payload.dish_id)) || String(payload.name || '');
        title = dishName || `菜品 #${payload.dish_id ?? ''}`;
        detail = String(payload.comment || '').trim() || '仅评分，未填写文字评价';
        if (payload.rating != null) meta.rating = Number(payload.rating);
        if (payload.dish_id != null) meta.dish_id = Number(payload.dish_id);
        break;
      }
      case 'shop': {
        title = String(payload.name || '');
        detail = [payload.address, payload.location_note].filter(Boolean).join(' · ');
        if (payload.type) meta.shop_type = String(payload.type);
        if (payload.campus_distance_m != null)
          meta.campus_distance_m = Number(payload.campus_distance_m);
        if (payload.campus_walk_min != null) meta.campus_walk_min = Number(payload.campus_walk_min);
        break;
      }
      case 'shop_review': {
        const shop = lookups.shops.get(Number(payload.shop_id));
        title = shop?.name || `店铺 #${payload.shop_id ?? ''}`;
        detail = String(payload.content || '').trim() || '仅评分，未填写文字评价';
        if (payload.rating != null) meta.rating = Number(payload.rating);
        if (payload.shop_id != null) meta.shop_id = Number(payload.shop_id);
        if (payload.guests != null) meta.guests = Number(payload.guests);
        if (payload.total_price != null) meta.total_price = Number(payload.total_price);
        if (payload.guests && payload.total_price != null && Number(payload.guests) > 0)
          meta.per_person =
            Math.round((Number(payload.total_price) / Number(payload.guests)) * 10) / 10;
        break;
      }
      case 'appeal':
        title = '封禁解封申诉';
        detail = String(payload.appeal_reason || '');
        break;
      case 'wiki_create':
      case 'wiki_edit':
        title = String(payload.title || '');
        detail = String(payload.summary || '');
        if (payload.folder_path) meta.folder_path = String(payload.folder_path);
        break;
      default:
        title = String(payload.title || payload.name || payload.value || '');
        detail = String(payload.comment || payload.content || payload.summary || '');
    }
    const summary = [title, detail].filter(Boolean).join(' · ');
    return {
      summary,
      target_url,
      preview: {
        title,
        detail,
        has_image,
        image_url,
        image_count,
        ...meta,
      },
    };
  }
  app.get(
    '/api/admin/reviews',
    staff,
    action((c) => {
      const { limit, offset } = page(c);
      const status = c.req.query('status') || 'pending';
      const kind = c.req.query('kind') || '';
      const sort = c.req.query('sort') || 'newest';
      const q = text(c.req.query('q') || '', '搜索', 60, true);
      if (!['pending', 'approved', 'rejected', 'withdrawn', 'all'].includes(status))
        throw error(422, '审核状态无效');
      if (kind && !labels[kind]) throw error(422, '审核类型无效');
      if (!['newest', 'oldest'].includes(sort)) throw error(422, '排序方式无效');

      const searchFilter = () => {
        if (!q) return { clause: '', params: [] };
        const numericId = q.replace(/^#/, '').trim();
        const like = `%${q}%`;
        return {
          clause: `(
            CAST(r.id AS TEXT) = ?
            OR CAST(u.id AS TEXT) = ?
            OR COALESCE(u.real_name, '') LIKE ?
            OR COALESCE(u.username, '') LIKE ?
            OR COALESCE(u.nickname, '') LIKE ?
            OR COALESCE(r.reason, '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.value'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.title'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.name'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.comment'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.content'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.appeal_reason'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.address'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.summary'), '') LIKE ?
            OR COALESCE(json_extract(r.payload, '$.folder_path'), '') LIKE ?
            OR (r.kind='shop_review' AND EXISTS (
              SELECT 1 FROM shops s WHERE s.id = CAST(json_extract(r.payload, '$.shop_id') AS INTEGER) AND s.name LIKE ?
            ))
          )`,
          params: [
            numericId,
            numericId,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
            like,
          ],
        };
      };
      const buildWhere = ({ includeStatus = true, includeKind = true } = {}) => {
        const clauses = [];
        const params = [];
        if (includeStatus && status !== 'all') {
          clauses.push('r.status=?');
          params.push(status);
        }
        if (includeKind && kind) {
          clauses.push('r.kind=?');
          params.push(kind);
        }
        const search = searchFilter();
        if (search.clause) {
          clauses.push(search.clause);
          params.push(...search.params);
        }
        return {
          where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
          params,
        };
      };

      const mainFilter = buildWhere({ includeStatus: true, includeKind: true });
      const orderDir = sort === 'oldest' ? 'ASC' : 'DESC';
      const rows = query(
        db,
        `SELECT r.id,r.user_id,r.kind,r.subject_key,r.status,r.reason,r.created_at,r.reviewed_at,r.reviewer_id,r.published_id,r.payload,
          u.real_name,u.username,u.nickname,u.avatar_url,u.role,u.student_number,u.class_name,u.status AS applicant_status,
          CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
          rv.real_name AS reviewer_real_name,rv.username AS reviewer_username,rv.nickname AS reviewer_nickname,rv.role AS reviewer_role,
          CASE WHEN rv.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS reviewer_auth_source
         FROM moderation_requests r
         JOIN users u ON u.id=r.user_id
         LEFT JOIN users rv ON rv.id=r.reviewer_id
         ${mainFilter.where}
         ORDER BY r.id ${orderDir} LIMIT ? OFFSET ?`,
      ).all(...mainFilter.params, limit, offset);

      const parsed = rows.map((row) => ({
        row,
        payload: JSON.parse(row.payload || '{}'),
      }));
      const lookups = loadReviewLookups(parsed);

      const requests = parsed.map(({ row, payload }) => {
        const { payload: _raw, ...rest } = row;
        return {
          ...rest,
          ...buildReviewPreview(row, payload, lookups),
        };
      });

      const total = query(
        db,
        `SELECT count(*) n FROM moderation_requests r JOIN users u ON u.id=r.user_id ${mainFilter.where}`,
      ).get(...mainFilter.params).n;

      const statusFilter = buildWhere({ includeStatus: false, includeKind: true });
      const status_counts = { all: 0, pending: 0, approved: 0, rejected: 0, withdrawn: 0 };
      for (const s of query(
        db,
        `SELECT r.status,count(*) n FROM moderation_requests r JOIN users u ON u.id=r.user_id ${statusFilter.where} GROUP BY r.status`,
      ).all(...statusFilter.params)) {
        if (Object.hasOwn(status_counts, s.status)) status_counts[s.status] = Number(s.n);
        status_counts.all += Number(s.n);
      }

      const kindFilter = buildWhere({ includeStatus: true, includeKind: false });
      const kind_counts = {};
      for (const k of query(
        db,
        `SELECT r.kind,count(*) n FROM moderation_requests r JOIN users u ON u.id=r.user_id ${kindFilter.where} GROUP BY r.kind`,
      ).all(...kindFilter.params)) {
        kind_counts[k.kind] = Number(k.n);
      }

      return c.json({
        requests,
        total,
        status_counts,
        kind_counts,
      });
    }),
  );
  app.get(
    '/api/admin/reviews/:id',
    staff,
    action((c) => {
      const request = query(
        db,
        `SELECT r.*,
          u.real_name,u.username,u.nickname,u.avatar_url,u.role,u.student_number,u.class_name,u.status AS applicant_status,
          CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
          u.ban_reason,u.allow_appeal,u.signature AS current_signature,
          rv.real_name AS reviewer_real_name,rv.username AS reviewer_username,rv.nickname AS reviewer_nickname,rv.role AS reviewer_role,rv.avatar_url AS reviewer_avatar_url,
          CASE WHEN rv.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS reviewer_auth_source
         FROM moderation_requests r
         JOIN users u ON u.id=r.user_id
         LEFT JOIN users rv ON rv.id=r.reviewer_id
         WHERE r.id=?`,
      ).get(c.req.param('id'));
      if (!request) throw error(404, '申请不存在');
      const payload = JSON.parse(request.payload || '{}');
      const context = buildReviewContext(request, payload);
      return c.json({ request: { ...request, payload, context } });
    }),
  );
  app.post(
    '/api/admin/reviews/:id/decision',
    staff,
    action((c) =>
      c.json(
        moderation.review(current(c), Number(c.req.param('id')), body(c).decision, body(c).reason),
      ),
    ),
  );
  app.get(
    '/api/admin/overview',
    staff,
    action((c) =>
      c.json({
        counts: query(
          db,
          "SELECT kind,count(*) count FROM moderation_requests WHERE status='pending' GROUP BY kind",
        ).all(),
        users: query(db, 'SELECT count(*) n FROM users').get().n,
        pending: query(
          db,
          "SELECT count(*) n FROM moderation_requests WHERE status='pending'",
        ).get().n,
        tickets: query(
          db,
          "SELECT count(*) n FROM tickets WHERE status IN ('pending','in_progress') AND (visibility='admin' OR ?='operator')",
        ).get(current(c).role).n,
        reviewed_today: query(
          db,
          "SELECT count(*) n FROM moderation_requests WHERE reviewed_at>=unixepoch('now','+8 hours','start of day','-8 hours') AND status IN ('approved','rejected')",
        ).get().n,
      }),
    ),
  );
  app.get(
    '/api/admin/audit',
    checkRole('operator'),
    action((c) => {
      const { limit, offset } = page(c);
      const category = c.req.query('category') || '';
      if (!['', 'accounts', 'reviews', 'content', 'wiki', 'titles', 'tickets'].includes(category))
        throw error(422, '记录分类无效');
      return c.json(require('./audit').list(db, { limit, offset, category }));
    }),
  );
  app.get(
    '/api/admin/users',
    staff,
    action((c) => {
      const { limit, offset } = page(c);
      const rawSearch = text(c.req.query('search') || '', '搜索', 50, true);
      const search = '%' + rawSearch + '%';
      const numericId = rawSearch.replace(/^(?:UID\s*|#)/i, '').trim();
      return c.json({
        users: query(
          db,
          "SELECT CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END auth_source,u.id,u.real_name,u.username,u.nickname,u.student_number,u.class_name,u.role,u.status,u.allow_appeal,u.ban_reason,u.created_at,u.first_login_at,u.last_login_at FROM users u WHERE (u.role<>'operator' OR ?='operator') AND (COALESCE(u.username,'') LIKE ? OR COALESCE(u.real_name,'') LIKE ? OR COALESCE(u.nickname,'') LIKE ? OR CAST(u.id AS TEXT) = ?) ORDER BY u.id DESC LIMIT ? OFFSET ?",
        ).all(current(c).role, search, search, search, numericId, limit, offset),
        total: query(
          db,
          "SELECT count(*) n FROM users WHERE (role<>'operator' OR ?='operator') AND (COALESCE(username,'') LIKE ? OR COALESCE(real_name,'') LIKE ? OR COALESCE(nickname,'') LIKE ? OR CAST(id AS TEXT) = ?)",
        ).get(current(c).role, search, search, search, numericId).n,
      });
    }),
  );
  app.get(
    '/api/admin/users/:id',
    staff,
    action((c) => {
      const user = query(
        db,
        "SELECT CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END auth_source,id,real_name,username,nickname,student_number,class_name,role,status,created_at,first_login_at,last_login_at FROM users WHERE id=?",
      ).get(Number(c.req.param('id')));
      if (!user || (user.role === 'operator' && current(c).role !== 'operator'))
        throw error(404, '用户不存在');
      return c.json({
        user: {
          ...user,
          titles: require('../titles/store').titlesByUserMap(db, [user.id]).get(user.id) || [],
        },
      });
    }),
  );
  app.post(
    '/api/admin/users',
    checkRole('operator'),
    action((c) =>
      db.$client.transaction(() => {
        const value = body(c);
        const role = value.role === undefined || value.role === '' ? 'teacher' : value.role;
        if (role !== 'teacher') throw error(403, '仅支持在此新建教师账号');
        const username = text(value.username, '拾光号', 32).toLowerCase();
        if (!/^[a-z][a-z0-9_-]{2,31}$/.test(username))
          throw error(422, '拾光号须为 3–32 位小写字母、数字、下划线或连字符，且以字母开头');
        if (query(db, 'SELECT id FROM users WHERE username=? COLLATE NOCASE').get(username))
          throw error(409, '拾光号已被使用');
        const nickname = text(value.nickname, '昵称', 20);
        const hash = bcrypt.hashSync(password(value.password), 12);
        const id = Number(
          query(
            db,
            "INSERT INTO users(username,real_name,nickname,password_hash,role,default_page,recipe_default_view) VALUES (?,'',?,?,'teacher','/','daily')",
          ).run(username, nickname, hash).lastInsertRowid,
        );
        const titleStore = require('../titles/store');
        titleStore.grantMentorTitle(db, id, current(c).id);
        audit(db, current(c).id, id, 'teacher.created', {
          username,
          nickname,
          role: 'teacher',
        });
        notify(db, id, '欢迎加入拾光酥糕', '运营者已为你创建教师账号，并自动授予「师者」头衔。');
        const created = query(
          db,
          "SELECT CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END auth_source,id,real_name,username,nickname,student_number,class_name,role,status,created_at,first_login_at,last_login_at FROM users WHERE id=?",
        ).get(id);
        return c.json(
          {
            user: {
              ...created,
              titles: titleStore.titlesByUserMap(db, [id]).get(id) || [],
            },
          },
          201,
        );
      })(),
    ),
  );
  app.put(
    '/api/admin/users/role',
    staff,
    action((c) =>
      db.$client.transaction(() => {
        const value = body(c);
        const user = target(db, current(c), Number(value.userId));
        const role = value.newRole;
        if (
          !['user', 'student', 'teacher', 'admin'].includes(role) ||
          (['admin', 'teacher'].includes(role) && current(c).role !== 'operator')
        )
          throw error(403, role === 'teacher' ? '仅运营者可设置教师角色' : '仅运营者可任命管理员');
        if (user.sso_subject || role === 'student') throw error(409, '学生角色由社盟登录身份确定');
        query(db, 'UPDATE users SET role=? WHERE id=?').run(role, user.id);
        if (role === 'teacher') {
          require('../titles/store').grantMentorTitle(db, user.id, current(c).id);
        }
        revoke(db, user.id);
        audit(db, current(c).id, user.id, 'role.changed', { from: user.role, to: role });
        notify(db, user.id, '账号角色已变更', `当前角色为 ${role}，请重新登录。`);
        return c.json({ ok: true });
      })(),
    ),
  );
  for (const operation of ['ban', 'unban'])
    app.put(
      '/api/admin/users/' + operation,
      staff,
      action((c) =>
        db.$client.transaction(() => {
          const value = body(c);
          const user = target(db, current(c), Number(value.userId));
          const reason =
            operation === 'ban'
              ? text(value.ban_reason, '封禁原因', 500)
              : text(value.reason || '管理员解封', '处理说明', 500);
          const allow = value.allow_appeal === false || value.allow_appeal === 0 ? 0 : 1;
          query(
            db,
            "UPDATE users SET status=?,ban_reason=?,ban_image='',allow_appeal=? WHERE id=?",
          ).run(
            operation === 'ban' ? 'banned' : 'active',
            operation === 'ban' ? reason : '',
            operation === 'ban' ? allow : 1,
            user.id,
          );
          revoke(db, user.id);
          audit(db, current(c).id, user.id, 'account.' + operation, {
            reason,
            ...(operation === 'ban' ? { allow_appeal: allow } : {}),
          });
          notify(db, user.id, operation === 'ban' ? '账号已被封禁' : '账号已解封', reason);
          return c.json({ ok: true });
        })(),
      ),
    );
  return { moderation };
};
