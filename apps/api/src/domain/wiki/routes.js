const crypto = require('node:crypto');
const sharp = require('sharp');
const { query } = require('../../../../../packages/db/src/client.ts');
const { action, error, text, audit, limited } = require('../accounts/security');
const { setPublicRevalidateHeaders } = require('../../http-cache');
const store = require('./store');

function mountWikiRoutes(app, db, { checkRole, moderation, attachAuthors }) {
  const student = checkRole('student');
  const staff = checkRole('admin');
  const body = (c) => c.get('body') || {};
  const folders = () =>
    query(db, 'SELECT * FROM wiki_folders WHERE deleted_at IS NULL ORDER BY position,id').all();
  app.get(
    '/api/wiki',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const all = store.list(db);
      const q = (c.req.query('q') || '').normalize('NFKC').trim().toLowerCase().slice(0, 100);
      const folderId = c.req.query('folder');
      const directory = folders();
      if (folderId) store.folder(db, folderId);
      const filtered = all.filter(
        (e) =>
          (!q || e.search_text.includes(q.replace(/\s+/g, '')) || e.search_text.includes(q)) &&
          (!folderId ||
            e.folder_id === Number(folderId) ||
            directory.some((f) => f.id === e.folder_id && f.parent_id === Number(folderId))),
      );
      const publicItem = ({ markdown, search_text: _search, ...e }) => {
        const at = markdown.toLowerCase().indexOf(q);
        const snippet = markdown.slice(Math.max(0, at - 35), Math.max(0, at - 35) + 180);
        return { ...e, snippet, path: store.folderPath(db, e.folder_id) };
      };
      const homeEntry =
        all.find((e) => e.title === '欢迎来到苏州中学' && e.folder_id == null) ||
        all.find((e) => e.title === '欢迎来到苏州中学') ||
        all.find((e) => e.folder_id == null) ||
        null;
      return c.json({
        home_entry_id: homeEntry ? homeEntry.id : null,
        folders: directory.map((f) => ({
          ...f,
          count: all.filter(
            (e) =>
              e.folder_id === f.id ||
              directory.some((child) => child.id === e.folder_id && child.parent_id === f.id),
          ).length,
        })),
        entries: filtered.map(publicItem),
        total: all.length,
        recent: [...all]
          .sort((a, b) => b.updated_at - a.updated_at || b.id - a.id)
          .slice(0, 8)
          .map(publicItem),
      });
    }),
  );
  app.get(
    '/api/wiki/random',
    action((c) => {
      const entries = store.list(db);
      if (!entries.length) throw error(404, '暂无公开词条');
      return c.json({ id: entries[crypto.randomInt(entries.length)].id });
    }),
  );
  app.get(
    '/api/wiki/entries/:id',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const entry = store.entry(db, c.req.param('id'));
      const contributors = query(
        db,
        `SELECT DISTINCT u.id AS user_id FROM users u JOIN wiki_revisions r ON r.user_id=u.id WHERE r.entry_id=?`,
      ).all(entry.id);
      attachAuthors(contributors);
      const tree = folders();
      const entries = store.list(db);
      const ordered = [...entries.filter((e) => e.folder_id == null)];
      for (const top of tree.filter((f) => !f.parent_id)) {
        ordered.push(...entries.filter((e) => e.folder_id === top.id));
        for (const sub of tree.filter((f) => f.parent_id === top.id))
          ordered.push(...entries.filter((e) => e.folder_id === sub.id));
      }
      const index = ordered.findIndex((e) => e.id === entry.id);
      const neighbor = (e) => (e ? { id: e.id, title: e.title } : null);
      return c.json({
        entry: { ...entry, contributors },
        previous: neighbor(ordered[index - 1]),
        next: neighbor(ordered[index + 1]),
      });
    }),
  );
  app.get(
    '/api/wiki/entries/:id/history',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const entry = store.entry(db, c.req.param('id'));
      const revisions = query(
        db,
        `SELECT id,entry_id,title,user_id,summary,created_at FROM wiki_revisions WHERE entry_id=? AND hidden=0 ORDER BY id DESC`,
      ).all(entry.id);
      attachAuthors(revisions);
      return c.json({ revisions });
    }),
  );
  app.get(
    '/api/wiki/entries/:id/revisions/:revision',
    action((c) => {
      setPublicRevalidateHeaders(c, false);
      const entry = store.entry(db, c.req.param('id'));
      const row = query(
        db,
        'SELECT * FROM wiki_revisions WHERE entry_id=? AND id=? AND hidden=0',
      ).get(entry.id, Number(c.req.param('revision')) || 0);
      if (!row) throw error(404, '历史版本不存在或已隐藏');
      return c.json({ revision: store.decode(row) });
    }),
  );
  for (const kind of ['wiki_create', 'wiki_edit']) {
    app.post(
      kind === 'wiki_create' ? '/api/wiki/entries' : '/api/wiki/entries/:id/submissions',
      student,
      action((c) => {
        const result = db.$client
          .transaction(() => {
            const user = c.get('user');
            const isOperator = user.role === 'operator';
            const target = kind === 'wiki_edit' ? store.entry(db, c.req.param('id')) : null;
            if (target?.auto_locked || (target?.manual_locked && !isOperator))
              throw error(
                409,
                target.auto_locked
                  ? '词条正在审核，暂时不能编辑'
                  : `词条已手动锁定：${target.lock_reason}`,
              );
            if (!isOperator) {
              const day = require('../menu/schedule').localDay(Date.now());
              const start = Math.floor(Date.parse(day + 'T00:00:00+08:00') / 1000);
              if (
                query(
                  db,
                  "SELECT count(*) n FROM moderation_requests WHERE user_id=? AND kind IN ('wiki_create','wiki_edit') AND created_at>=? AND created_at<?",
                ).get(user.id, start, start + 86400).n >= 10
              )
                throw error(429, '每天最多提交 10 次 Wiki 申请，请明天再来');
            }
            const payload = store.validate(db, user, body(c), target);
            if (isOperator) {
              const publishedId = store.publish(
                db,
                { id: null, kind, user_id: user.id },
                payload,
                user,
              );
              audit(
                db,
                user.id,
                null,
                kind === 'wiki_create' ? 'wiki.entry.created' : 'wiki.entry.published',
                { id: publishedId, title: payload.title, summary: payload.summary },
              );
              return { id: publishedId, entry_id: publishedId, published: true };
            }
            return moderation.submit(
              user,
              kind,
              payload,
              target ? String(target.id) : store.normalize(payload.title),
            );
          })
          .immediate();
        if (result.published) {
          return c.json(
            {
              ...result,
              message: kind === 'wiki_create' ? '词条已直接发布' : '词条修改已直接发布',
            },
            200,
          );
        }
        return c.json(
          { ...result, message: kind === 'wiki_create' ? '词条已提交审核' : '词条修改已提交审核' },
          202,
        );
      }),
    );
  }
  function buildResubmittedMap(userId) {
    const rows = query(
      db,
      "SELECT id,kind,subject_key,status,payload FROM moderation_requests WHERE user_id=? AND kind IN ('wiki_create','wiki_edit') ORDER BY id ASC",
    ).all(userId);
    const resubmittedMap = new Map();
    const openByKey = new Map();
    for (const row of rows) {
      const value = JSON.parse(row.payload || '{}');
      const sourceId = Number(value.source_submission_id) || 0;
      if (sourceId > 0 && sourceId < row.id) {
        resubmittedMap.set(sourceId, row.id);
      }
      const key = `${row.kind}:${row.subject_key}`;
      const prior = openByKey.get(key);
      if (prior && prior.length) {
        for (const priorId of prior) {
          if (!resubmittedMap.has(priorId)) resubmittedMap.set(priorId, row.id);
        }
        openByKey.delete(key);
      }
      if (row.status === 'rejected' || row.status === 'withdrawn') {
        openByKey.set(key, [...(openByKey.get(key) || []), row.id]);
      }
    }
    return resubmittedMap;
  }
  function formatWikiSubmission(row, userId, resubmittedMap) {
    const raw = JSON.parse(row.payload || '{}');
    const entryId =
      row.kind === 'wiki_edit' ? Number(raw.entry_id) || Number(row.subject_key) || null : null;
    const liveEntry = entryId
      ? query(
          db,
          `SELECT e.id,e.current_revision_id,e.manual_locked,e.lock_reason,r.title
           FROM wiki_entries e JOIN wiki_revisions r ON r.id=e.current_revision_id
           WHERE e.id=? AND e.deleted_at IS NULL`,
        ).get(entryId)
      : null;
    const entryAutoLocked = liveEntry
      ? !!query(
          db,
          "SELECT id FROM moderation_requests WHERE kind='wiki_edit' AND subject_key=? AND status='pending'",
        ).get(String(liveEntry.id))
      : false;
    const folderId = raw.folder_id == null || raw.folder_id === '' ? null : Number(raw.folder_id);
    const folderExists =
      folderId == null
        ? true
        : !!query(db, 'SELECT id FROM wiki_folders WHERE id=? AND deleted_at IS NULL').get(
            folderId,
          );
    const images = Array.isArray(raw.images) ? raw.images : [];
    const ownedImages = images.length
      ? query(
          db,
          `SELECT id FROM wiki_images WHERE user_id=? AND id IN (${images.map(() => '?').join(',')})`,
        )
          .all(userId, ...images)
          .map((img) => img.id)
      : [];
    const resubmittedId = resubmittedMap.get(row.id) || null;
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      recoverable: row.status === 'rejected' || row.status === 'withdrawn',
      reason: row.reason || '',
      created_at: row.created_at,
      reviewed_at: row.reviewed_at || null,
      published_id: row.published_id || null,
      entry_id: entryId,
      entry_exists: row.kind === 'wiki_edit' ? !!liveEntry : false,
      entry_title: liveEntry ? liveEntry.title : null,
      entry_revision_id: liveEntry ? liveEntry.current_revision_id : null,
      entry_auto_locked: entryAutoLocked,
      entry_manual_locked: liveEntry ? !!liveEntry.manual_locked : false,
      entry_lock_reason: liveEntry ? liveEntry.lock_reason || '' : '',
      folder_exists: folderExists,
      resubmitted: resubmittedId !== null,
      resubmitted_id: resubmittedId,
      owned_images: ownedImages,
      payload: {
        title: String(raw.title || ''),
        aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
        markdown: String(raw.markdown || ''),
        sources: Array.isArray(raw.sources) ? raw.sources : [],
        images,
        summary: String(raw.summary || ''),
        folder_id: folderId,
        folder_path: String(raw.folder_path || (folderId == null ? '根目录' : '')),
        entry_id: entryId,
        base_revision_id: raw.base_revision_id ?? null,
      },
    };
  }
  app.get(
    '/api/wiki/submissions',
    student,
    action((c) => {
      const userId = c.get('user').id;
      const resubmittedMap = buildResubmittedMap(userId);
      const rows = query(
        db,
        `SELECT id,kind,subject_key,status,reason,created_at,reviewed_at,published_id,payload
         FROM moderation_requests
         WHERE user_id=? AND kind IN ('wiki_create','wiki_edit') AND status IN ('rejected','withdrawn')
         ORDER BY id DESC LIMIT 50`,
      ).all(userId);
      return c.json({
        submissions: rows.map((row) => formatWikiSubmission(row, userId, resubmittedMap)),
      });
    }),
  );
  app.get(
    '/api/wiki/submissions/:id',
    student,
    action((c) => {
      const rawId = c.req.param('id');
      if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId)))
        throw error(404, '申请不存在或无权访问');
      const userId = c.get('user').id;
      const row = query(
        db,
        `SELECT id,kind,subject_key,status,reason,created_at,reviewed_at,published_id,payload
         FROM moderation_requests
         WHERE id=? AND user_id=? AND kind IN ('wiki_create','wiki_edit')`,
      ).get(Number(rawId), userId);
      if (!row) throw error(404, '申请不存在或无权访问');
      const resubmittedMap = buildResubmittedMap(userId);
      return c.json({ submission: formatWikiSubmission(row, userId, resubmittedMap) });
    }),
  );
  app.post(
    '/api/wiki/submissions/batch',
    student,
    action((c) => {
      const user = c.get('user');
      const isOperator = user.role === 'operator';
      const raw = body(c);
      const changes = Array.isArray(raw.changes) ? raw.changes : null;
      if (!changes || !changes.length) throw error(422, '请至少选择一项待提交的词条更改');
      const maxBatch = isOperator ? 50 : 10;
      if (changes.length > maxBatch) throw error(422, `单次最多一并提交 ${maxBatch} 项 Wiki 更改`);
      const submissions = db.$client
        .transaction(() => {
          if (!isOperator) {
            const day = require('../menu/schedule').localDay(Date.now());
            const start = Math.floor(Date.parse(day + 'T00:00:00+08:00') / 1000);
            const used = query(
              db,
              "SELECT count(*) n FROM moderation_requests WHERE user_id=? AND kind IN ('wiki_create','wiki_edit') AND created_at>=? AND created_at<?",
            ).get(user.id, start, start + 86400).n;
            if (used + changes.length > 10) {
              const left = Math.max(0, 10 - used);
              throw error(
                429,
                left
                  ? `每天最多提交 10 次 Wiki 申请，今日剩余 ${left} 次`
                  : '每天最多提交 10 次 Wiki 申请，请明天再来',
              );
            }
          }
          const seenTargets = new Set();
          const created = [];
          for (const item of changes) {
            const kind =
              item?.kind === 'wiki_edit'
                ? 'wiki_edit'
                : item?.kind === 'wiki_create'
                  ? 'wiki_create'
                  : null;
            if (!kind) throw error(422, '更改类型无效');
            const label =
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : '未命名词条';
            try {
              const target = kind === 'wiki_edit' ? store.entry(db, item.entry_id) : null;
              if (target) {
                if (seenTargets.has(target.id)) throw error(422, '同一词条不能重复提交');
                seenTargets.add(target.id);
                if (target.auto_locked || (target.manual_locked && !isOperator))
                  throw error(
                    409,
                    target.auto_locked
                      ? '词条正在审核，暂时不能编辑'
                      : `词条已手动锁定：${target.lock_reason}`,
                  );
              }
              const summary =
                typeof item.summary === 'string' && item.summary.trim()
                  ? item.summary
                  : raw.summary;
              const payload = store.validate(db, user, { ...item, summary }, target);
              if (isOperator) {
                const publishedId = store.publish(
                  db,
                  { id: null, kind, user_id: user.id },
                  payload,
                  user,
                );
                audit(
                  db,
                  user.id,
                  null,
                  kind === 'wiki_create' ? 'wiki.entry.created' : 'wiki.entry.published',
                  { id: publishedId, title: payload.title, summary: payload.summary },
                );
                created.push({
                  id: publishedId,
                  kind,
                  title: payload.title,
                  entry_id: publishedId,
                  published: true,
                });
              } else {
                const result = moderation.submit(
                  user,
                  kind,
                  payload,
                  target ? String(target.id) : store.normalize(payload.title),
                );
                created.push({
                  id: result.id,
                  kind,
                  title: payload.title,
                  entry_id: target ? target.id : null,
                });
              }
            } catch (e) {
              if (changes.length > 1 && e && typeof e.message === 'string') {
                e.message = `「${label}」：${e.message}`;
              }
              throw e;
            }
          }
          return created;
        })
        .immediate();
      if (isOperator) {
        const message =
          submissions.length === 1
            ? submissions[0].kind === 'wiki_create'
              ? '词条已直接发布'
              : '词条修改已直接发布'
            : `已直接发布 ${submissions.length} 项 Wiki 更改`;
        return c.json(
          {
            id: submissions[0].id,
            entry_id: submissions[0].entry_id,
            published: true,
            count: submissions.length,
            submissions,
            message,
          },
          200,
        );
      }
      const message =
        submissions.length === 1
          ? submissions[0].kind === 'wiki_create'
            ? '词条已提交审核'
            : '词条修改已提交审核'
          : `已一并提交 ${submissions.length} 项 Wiki 更改审核`;
      return c.json(
        {
          id: submissions[0].id,
          published: false,
          count: submissions.length,
          submissions,
          message,
        },
        202,
      );
    }),
  );
  app.post(
    '/api/wiki/images',
    student,
    action(async (c) => {
      limited(db, 'wiki-images:' + c.get('user').id, 30);
      const data = await c.req.parseBody();
      const file = data.image;
      if (
        !file ||
        typeof file === 'string' ||
        !file.size ||
        file.size > 2 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      )
        throw error(422, '请选择单张不超过 2 MB 的 JPG、PNG 或 WebP 图片');
      let buffer;
      try {
        const original = Buffer.from(await file.arrayBuffer());
        const meta = await sharp(original, { limitInputPixels: 20_000_000 }).metadata();
        if (!['jpeg', 'png', 'webp'].includes(meta.format)) throw new Error('format');
        buffer = await sharp(original, { limitInputPixels: 20_000_000, animated: false })
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .webp()
          .toBuffer();
      } catch {
        throw error(422, '图片损坏、格式不支持或尺寸过大');
      }
      const id = crypto.randomUUID();
      query(db, 'INSERT INTO wiki_images(id,user_id,data) VALUES(?,?,?)').run(
        id,
        c.get('user').id,
        buffer.toString('base64'),
      );
      return c.json({ id, url: '/api/wiki/images/' + id }, 201);
    }),
  );
  app.get(
    '/api/wiki/images/:id',
    checkRole(),
    action((c) => {
      const id = c.req.param('id');
      const row = query(db, 'SELECT * FROM wiki_images WHERE id=?').get(id);
      if (!row) throw error(404, '图片不存在');
      const published = query(
        db,
        `SELECT r.images FROM wiki_revisions r JOIN wiki_entries e ON e.id=r.entry_id WHERE r.hidden=0 AND e.deleted_at IS NULL`,
      )
        .all()
        .some((r) => JSON.parse(r.images).includes(id));
      const user = c.get('user');
      if (!published && row.user_id !== user.id && !['admin', 'operator'].includes(user.role))
        throw error(404, '图片不存在');
      c.header('Content-Type', 'image/webp');
      c.header('Cache-Control', published ? 'private, max-age=86400' : 'private, no-store');
      return c.body(Buffer.from(row.data, 'base64'));
    }),
  );
  function manage(method, path, handler) {
    app[method](
      path,
      staff,
      action((c) => {
        const result = db.$client
          .transaction(() => {
            const detail = handler(c, body(c));
            audit(db, c.get('user').id, null, 'wiki.' + detail.action, detail);
            return detail;
          })
          .immediate();
        return c.json({ ok: true, ...result });
      }),
    );
  }
  function folderValues(value, id) {
    const name = text(value.name, '文件夹名称', 80);
    const parentId = value.parent_id ? Number(value.parent_id) : null;
    if (parentId) {
      if (parentId === id || store.folder(db, parentId).parent_id)
        throw error(422, '文件夹最多两级，不能循环嵌套');
      if (
        id &&
        query(db, 'SELECT id FROM wiki_folders WHERE parent_id=? AND deleted_at IS NULL').get(id)
      )
        throw error(409, '含子目录的分区不能移入其他分区');
    }
    const position = Number(value.position || 0);
    if (!Number.isSafeInteger(position) || Math.abs(position) > 1000000)
      throw error(422, '排序须为整数');
    return { name, parentId, position };
  }
  manage('post', '/api/admin/wiki/folders', (_c, value) => {
    const { name, parentId, position } = folderValues(value);
    const id = Number(
      query(db, 'INSERT INTO wiki_folders(name,parent_id,position) VALUES(?,?,?)').run(
        name,
        parentId,
        position,
      ).lastInsertRowid,
    );
    return { action: 'folder.created', id, name, parent_id: parentId, position };
  });
  manage('put', '/api/admin/wiki/folders/:id', (c, value) => {
    const old = store.folder(db, c.req.param('id'));
    const { name, parentId, position } = folderValues(value, old.id);
    query(db, 'UPDATE wiki_folders SET name=?,parent_id=?,position=? WHERE id=?').run(
      name,
      parentId,
      position,
      old.id,
    );
    return {
      action: 'folder.updated',
      id: old.id,
      before: old,
      after: { name, parent_id: parentId, position },
    };
  });
  manage('delete', '/api/admin/wiki/folders/:id', (c) => {
    const old = store.folder(db, c.req.param('id'));
    if (
      query(db, 'SELECT id FROM wiki_folders WHERE parent_id=? AND deleted_at IS NULL').get(
        old.id,
      ) ||
      query(db, 'SELECT id FROM wiki_entries WHERE folder_id=? AND deleted_at IS NULL').get(
        old.id,
      ) ||
      query(
        db,
        "SELECT id FROM moderation_requests WHERE kind IN ('wiki_create','wiki_edit') AND status='pending' AND json_extract(payload,'$.folder_id')=?",
      ).get(old.id)
    )
      throw error(409, '文件夹含词条、子目录或待审核申请，不能删除');
    // Soft-deleted entries keep historical folder references; their directory is no longer public.
    query(db, 'UPDATE wiki_folders SET deleted_at=unixepoch() WHERE id=?').run(old.id);
    return { action: 'folder.deleted', id: old.id, before: old };
  });
  manage('put', '/api/admin/wiki/entries/:id', (c, value) => {
    const old = store.entry(db, c.req.param('id'));
    const folderId =
      value.folder_id === undefined ? old.folder_id : store.optionalFolder(db, value.folder_id);
    const position = Number(value.position ?? old.position);
    if (!Number.isSafeInteger(position) || Math.abs(position) > 1000000)
      throw error(422, '排序须为整数');
    if (value.manual_locked !== undefined && typeof value.manual_locked !== 'boolean')
      throw error(422, '锁定状态无效');
    const locked = value.manual_locked ?? !!old.manual_locked;
    const reason = text(value.lock_reason ?? old.lock_reason, '锁定说明', 500, !locked);
    query(
      db,
      'UPDATE wiki_entries SET folder_id=?,position=?,manual_locked=?,lock_reason=? WHERE id=?',
    ).run(folderId, position, locked ? 1 : 0, locked ? reason : '', old.id);
    return {
      action: 'entry.updated',
      id: old.id,
      before: {
        folder_id: old.folder_id,
        position: old.position,
        manual_locked: old.manual_locked,
        lock_reason: old.lock_reason,
      },
      title: old.title,
      after: {
        folder_id: folderId,
        position,
        manual_locked: locked ? 1 : 0,
        lock_reason: locked ? reason : '',
      },
    };
  });
  manage('post', '/api/admin/wiki/entries/:id/rollback', (c, value) => {
    const old = store.entry(db, c.req.param('id'));
    if (old.auto_locked) throw error(409, '请先处理待审核修改，再回滚版本');
    const revision = query(
      db,
      'SELECT * FROM wiki_revisions WHERE id=? AND entry_id=? AND hidden=0',
    ).get(Number(value.revision_id) || 0, old.id);
    if (!revision) throw error(404, '历史公开版本不存在或已隐藏');
    const payload = store.decode(revision);
    store.validate(
      db,
      { id: c.get('user').id },
      {
        ...payload,
        folder_id: old.folder_id,
        summary: `回滚至版本 #${revision.id}`,
        base_revision_id: old.current_revision_id,
      },
      { ...old, images: [...old.images, ...payload.images] },
    );
    const id = store.appendRevision(
      db,
      old.id,
      {
        ...payload,
        summary: `回滚至版本 #${revision.id}`,
        base_revision_id: old.current_revision_id,
      },
      revision.user_id,
      c.get('user').id,
    );
    return {
      action: 'entry.rolled_back',
      title: old.title,
      id: old.id,
      from: old.current_revision_id,
      source: revision.id,
      revision_id: id,
    };
  });
  manage('post', '/api/admin/wiki/entries/:id/revisions/:revision/hide', (c) => {
    const old = store.entry(db, c.req.param('id'));
    const id = Number(c.req.param('revision')) || 0;
    if (id === old.current_revision_id)
      throw error(409, '不能隐藏当前公开版本，请先回滚或删除词条');
    const row = query(
      db,
      'SELECT id FROM wiki_revisions WHERE id=? AND entry_id=? AND hidden=0',
    ).get(id, old.id);
    if (!row) throw error(404, '版本不存在或已隐藏');
    query(db, 'UPDATE wiki_revisions SET hidden=1 WHERE id=?').run(id);
    return { action: 'revision.hidden', id: old.id, title: old.title, revision_id: id };
  });
  manage('delete', '/api/admin/wiki/entries/:id', (c) => {
    const old = store.entry(db, c.req.param('id'));
    store.invalidate(db, old.id, c.get('user').id);
    query(db, 'UPDATE wiki_entries SET deleted_at=unixepoch() WHERE id=?').run(old.id);
    return { action: 'entry.deleted', id: old.id, title: old.title };
  });
}
module.exports = { mountWikiRoutes };
