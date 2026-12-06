const { query } = require('../../../../packages/db/src/client.ts');
const { action, error, text, notify, audit, limited } = require('../domain/accounts/security');
const { settleNotifications } = require('../domain/accounts/notifications');
const {
  TICKET_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_VISIBILITIES,
  PRIORITY_WEIGHT_SQL,
  displayName,
  loadUsersMap,
  loadAssigneesMap,
  loadMessageStatsMap,
  listEligibleStaff,
  addEvent,
  excerpt,
} = require('../domain/tickets/store');

const STATUS_LABELS = {
  pending: '待处理',
  in_progress: '处理中',
  resolved: '已解决',
  closed: '已关闭',
};

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getAccess(ticket, viewer) {
  const isAuthor = ticket.user_id === viewer.id;
  const hasStaffVisibility =
    viewer.role === 'operator' || (viewer.role === 'admin' && ticket.visibility === 'admin');
  const canView = isAuthor || hasStaffVisibility;
  const canActAsStaff = hasStaffVisibility && !isAuthor;
  return { isAuthor, hasStaffVisibility, canView, canActAsStaff };
}

function notifyStaffIds(db, ticket, excludeIds, title, body, targetKind = 'ticket_update') {
  const excluded = new Set(excludeIds.filter(Boolean));
  const assignees = query(db, 'SELECT user_id FROM ticket_assignees WHERE ticket_id = ?')
    .all(ticket.id)
    .map((r) => r.user_id);
  const recipients = assignees.length
    ? assignees
    : query(
        db,
        "SELECT id FROM users WHERE status='active' AND (role='operator' OR (role='admin' AND ?='admin'))",
      )
        .all(ticket.visibility)
        .map((r) => r.id);
  for (const uid of new Set(recipients)) {
    if (!excluded.has(uid)) {
      notify(db, uid, title, body, { kind: targetKind, id: ticket.id });
    }
  }
}

function notifyOtherAssignees(db, ticket, actorId, title, body) {
  const rows = query(
    db,
    'SELECT user_id FROM ticket_assignees WHERE ticket_id = ? AND user_id <> ?',
  ).all(ticket.id, actorId);
  for (const row of rows) {
    notify(db, row.user_id, title, body, { kind: 'ticket_update', id: ticket.id });
  }
}

function buildTicketDetail(db, ticket, viewer) {
  const access = getAccess(ticket, viewer);
  const rawMessages = query(
    db,
    'SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY id ASC',
  ).all(ticket.id);

  const visibleMessages = rawMessages.filter((m) => {
    if (m.kind === 'internal_note' && !access.canActAsStaff) return false;
    if (m.kind === 'event' && !access.canActAsStaff) {
      try {
        const meta = JSON.parse(m.meta || '{}');
        if (meta.event === 'priority_changed') return false;
      } catch {
        // ignore malformed meta
      }
    }
    return true;
  });

  const userIds = [ticket.user_id];
  if (ticket.closed_by) userIds.push(ticket.closed_by);
  for (const m of visibleMessages) {
    if (m.user_id) userIds.push(m.user_id);
  }
  const usersMap = loadUsersMap(db, userIds, access.canActAsStaff);
  const assigneesMap = loadAssigneesMap(db, [ticket.id]);
  const assignees = assigneesMap.get(ticket.id) || [];

  const authorUser = usersMap.get(ticket.user_id) || {
    id: ticket.user_id,
    auth_source: 'local',
    real_name: '',
    username: ticket.username || null,
    nickname: '',
    avatar_url: '',
    role: 'user',
    show_role: 1,
    status: 'active',
  };

  const timeline = visibleMessages.map((m) => {
    let meta;
    try {
      meta = JSON.parse(m.meta || '{}') || {};
    } catch {
      meta = {};
    }
    const u = m.user_id ? usersMap.get(m.user_id) : null;
    const isAuthorMsg = m.user_id === ticket.user_id;
    const isStaffMsg = !isAuthorMsg && (u ? ['admin', 'operator'].includes(u.role) : true);
    return {
      id: m.id,
      kind: m.kind,
      content: m.content,
      meta,
      created_at: m.created_at,
      author: {
        id: m.user_id || null,
        auth_source: u?.auth_source || 'local',
        real_name: u?.real_name || '',
        username: u?.username ?? (m.username || null),
        nickname: u?.nickname || '',
        avatar_url: u?.avatar_url || '',
        role: u?.role || (isStaffMsg ? 'admin' : 'user'),
        show_role: u?.show_role ?? 1,
        is_author: isAuthorMsg,
        is_staff: isStaffMsg,
      },
    };
  });

  const participantMap = new Map();
  participantMap.set(authorUser.id, {
    id: authorUser.id,
    auth_source: authorUser.auth_source,
    real_name: authorUser.real_name,
    username: authorUser.username,
    nickname: authorUser.nickname,
    avatar_url: authorUser.avatar_url,
    role: authorUser.role,
    show_role: authorUser.show_role,
    is_author: true,
    is_staff: false,
  });
  for (const item of timeline) {
    if (item.kind === 'reply' && item.author.id && !participantMap.has(item.author.id)) {
      participantMap.set(item.author.id, {
        id: item.author.id,
        auth_source: item.author.auth_source,
        real_name: item.author.real_name,
        username: item.author.username,
        nickname: item.author.nickname,
        avatar_url: item.author.avatar_url,
        role: item.author.role,
        show_role: item.author.show_role,
        is_author: item.author.is_author,
        is_staff: item.author.is_staff,
      });
    }
  }

  const replyCount = rawMessages.filter((m) => m.kind === 'reply').length;
  const noteCount = access.canActAsStaff
    ? rawMessages.filter((m) => m.kind === 'internal_note').length
    : 0;

  return {
    ticket: {
      id: ticket.id,
      user_id: ticket.user_id,
      username: ticket.username,
      title: ticket.title,
      content: ticket.content,
      visibility: ticket.visibility,
      category: ticket.category || 'other',
      priority: ticket.priority || 'normal',
      status: ticket.status,
      created_at: ticket.created_at,
      updated_at: ticket.updated_at || ticket.replied_at || ticket.created_at,
      replied_at: ticket.replied_at,
      reply_by: ticket.reply_by,
      reply_content: ticket.reply_content,
      reply_image: ticket.reply_image,
      closed_at: ticket.closed_at,
      author: authorUser,
      assignees,
      participants: [...participantMap.values()],
      reply_count: replyCount,
      note_count: noteCount,
    },
    timeline,
    permissions: {
      is_author: access.isAuthor,
      can_staff: access.canActAsStaff,
      can_reply: access.canView,
      can_note: access.canActAsStaff,
      can_change_status: access.canView,
      can_assign: access.canActAsStaff,
      can_change_visibility:
        access.canActAsStaff && (viewer.role === 'operator' || ticket.visibility === 'admin'),
    },
    ...(access.canActAsStaff
      ? {
          eligible_staff: listEligibleStaff(
            db,
            ticket.visibility,
            ticket.user_id,
            viewer.role === 'operator',
          ),
        }
      : {}),
  };
}

module.exports = function mountTickets(app, { db, requireLogin, checkRole }) {
  // Create a new ticket
  app.post(
    '/api/tickets',
    requireLogin,
    action((c) => {
      const value = c.get('body') || {};
      const actor = c.get('user');
      limited(db, 'tickets:' + actor.id, 5);
      const visibility = value.visibility || 'admin';
      if (!TICKET_VISIBILITIES.includes(visibility)) throw error(422, '可见范围无效');
      const category = value.category || 'other';
      if (!TICKET_CATEGORIES.includes(category)) throw error(422, '工单分类无效');
      const title = text(value.title, '标题', 100);
      const content = text(value.content, '内容', 2000);
      return db.$client.transaction(() => {
        const id = Number(
          query(
            db,
            `INSERT INTO tickets(user_id,username,title,content,visibility,category,priority,status,updated_at)
             VALUES(?,?,?,?,?,?,'normal','pending',unixepoch())`,
          ).run(
            actor.id,
            actor.username || actor.real_name || `UID ${actor.id}`,
            title,
            content,
            visibility,
            category,
          ).lastInsertRowid,
        );
        notify(db, actor.id, '工单已提交', `工单 #${id}「${title}」已受理，请等待回复。`, {
          kind: 'ticket_pending',
          id,
        });
        for (const user of query(
          db,
          "SELECT id FROM users WHERE status='active' AND (role='operator' OR (role='admin' AND ?='admin'))",
        ).all(visibility)) {
          if (user.id !== actor.id) {
            notify(db, user.id, '有新的工单待处理', `工单 #${id}「${title}」，请前往处理。`, {
              kind: 'ticket_pending',
              id,
            });
          }
        }
        audit(db, actor.id, actor.id, 'ticket.created', { id, title, category, visibility });
        return c.json(
          { ticket: { id, status: 'pending', category, visibility, priority: 'normal' } },
          201,
        );
      })();
    }),
  );

  // User's own tickets
  app.get('/api/tickets/mine', requireLogin, (c) => {
    const actor = c.get('user');
    const statusFilter = c.req.query('status') || 'all';
    const allRows = query(
      db,
      'SELECT * FROM tickets WHERE user_id = ? ORDER BY COALESCE(NULLIF(updated_at, 0), replied_at, created_at) DESC, id DESC LIMIT 100',
    ).all(actor.id);

    const statusCounts = {
      all: allRows.length,
      open: 0,
      pending: 0,
      in_progress: 0,
      resolved: 0,
      closed: 0,
    };
    for (const row of allRows) {
      if (row.status === 'pending') {
        statusCounts.pending++;
        statusCounts.open++;
      } else if (row.status === 'in_progress') {
        statusCounts.in_progress++;
        statusCounts.open++;
      } else if (row.status === 'resolved') {
        statusCounts.resolved++;
      } else if (row.status === 'closed') {
        statusCounts.closed++;
      }
    }

    const filtered = allRows.filter((row) => {
      if (!statusFilter || statusFilter === 'all') return true;
      if (statusFilter === 'open') return row.status === 'pending' || row.status === 'in_progress';
      return row.status === statusFilter;
    });

    const ids = filtered.map((r) => r.id);
    const statsMap = loadMessageStatsMap(db, ids, false);
    const assigneesMap = loadAssigneesMap(db, ids);

    return c.json({
      tickets: filtered.map((row) => {
        const stat = statsMap.get(row.id) || {
          reply_count: 0,
          last_reply_at: null,
          last_reply_by: '',
          last_reply_excerpt: '',
        };
        return {
          ...row,
          category: row.category || 'other',
          priority: row.priority || 'normal',
          updated_at: row.updated_at || row.replied_at || row.created_at,
          reply_count: stat.reply_count,
          last_reply_at: stat.last_reply_at,
          last_reply_by: stat.last_reply_by,
          last_reply_excerpt: stat.last_reply_excerpt,
          assignees: assigneesMap.get(row.id) || [],
        };
      }),
      status_counts: statusCounts,
    });
  });

  // Admin ticket list with search, filters, counts & pagination
  app.get(
    '/api/admin/tickets',
    checkRole('admin'),
    action((c) => {
      const actor = c.get('user');
      const status = c.req.query('status') || '';
      const category = c.req.query('category') || '';
      const priority = c.req.query('priority') || '';
      const visibility = c.req.query('visibility') || '';
      const assignee = c.req.query('assignee') || '';
      const q = String(c.req.query('q') || '')
        .trim()
        .slice(0, 80);
      const sort = c.req.query('sort') || 'updated';
      const limit = Math.min(100, Math.max(1, Math.trunc(Number(c.req.query('limit'))) || 20));
      const offset = Math.max(0, Math.trunc(Number(c.req.query('offset')) || 0));

      const baseWhere = "(t.visibility = 'admin' OR ? = 'operator')";
      const countRows = query(
        db,
        `SELECT t.status, COUNT(*) AS n FROM tickets t WHERE ${baseWhere} GROUP BY t.status`,
      ).all(actor.role);
      const statusCounts = {
        all: 0,
        open: 0,
        pending: 0,
        in_progress: 0,
        resolved: 0,
        closed: 0,
      };
      for (const row of countRows) {
        const n = Number(row.n || 0);
        statusCounts.all += n;
        if (row.status === 'pending') {
          statusCounts.pending = n;
          statusCounts.open += n;
        } else if (row.status === 'in_progress') {
          statusCounts.in_progress = n;
          statusCounts.open += n;
        } else if (row.status === 'resolved') {
          statusCounts.resolved = n;
        } else if (row.status === 'closed') {
          statusCounts.closed = n;
        }
      }

      const clauses = [baseWhere];
      const params = [actor.role];

      if (status === 'open') {
        clauses.push("t.status IN ('pending','in_progress')");
      } else if (TICKET_STATUSES.includes(status)) {
        clauses.push('t.status = ?');
        params.push(status);
      }

      if (TICKET_CATEGORIES.includes(category)) {
        clauses.push('t.category = ?');
        params.push(category);
      }

      if (TICKET_PRIORITIES.includes(priority)) {
        clauses.push('t.priority = ?');
        params.push(priority);
      }

      if (TICKET_VISIBILITIES.includes(visibility)) {
        if (visibility === 'operator' && actor.role !== 'operator') {
          clauses.push('1 = 0');
        } else {
          clauses.push('t.visibility = ?');
          params.push(visibility);
        }
      }

      if (assignee === 'me') {
        clauses.push(
          'EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id AND a.user_id = ?)',
        );
        params.push(actor.id);
      } else if (assignee === 'unassigned') {
        clauses.push('NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id)');
      } else if (/^\d+$/.test(assignee)) {
        clauses.push(
          'EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id AND a.user_id = ?)',
        );
        params.push(Number(assignee));
      }

      if (q) {
        const numericId = q.replace(/^#/, '');
        const like = `%${q}%`;
        if (/^\d+$/.test(numericId)) {
          clauses.push(
            "(t.id = ? OR t.title LIKE ? OR t.content LIKE ? OR t.username LIKE ? OR COALESCE(u.real_name,'') LIKE ? OR COALESCE(u.username,'') LIKE ? OR COALESCE(u.nickname,'') LIKE ?)",
          );
          params.push(Number(numericId), like, like, like, like, like, like);
        } else {
          clauses.push(
            "(t.title LIKE ? OR t.content LIKE ? OR t.username LIKE ? OR COALESCE(u.real_name,'') LIKE ? OR COALESCE(u.username,'') LIKE ? OR COALESCE(u.nickname,'') LIKE ?)",
          );
          params.push(like, like, like, like, like, like);
        }
      }

      let orderBy =
        "CASE WHEN t.status IN ('pending','in_progress') THEN 0 ELSE 1 END ASC, COALESCE(NULLIF(t.updated_at, 0), t.replied_at, t.created_at) DESC, t.id DESC";
      if (sort === 'newest') {
        orderBy = 't.created_at DESC, t.id DESC';
      } else if (sort === 'oldest') {
        orderBy = 't.created_at ASC, t.id ASC';
      } else if (sort === 'priority') {
        orderBy = `CASE WHEN t.status IN ('pending','in_progress') THEN 0 ELSE 1 END ASC, ${PRIORITY_WEIGHT_SQL} DESC, COALESCE(NULLIF(t.updated_at, 0), t.replied_at, t.created_at) DESC, t.id DESC`;
      }

      const whereSql = clauses.join(' AND ');
      const total = Number(
        query(
          db,
          `SELECT COUNT(*) AS n FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE ${whereSql}`,
        ).get(...params).n,
      );
      const rows = query(
        db,
        `SELECT t.* FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      ).all(...params, limit, offset);

      const ticketIds = rows.map((r) => r.id);
      const userIds = rows.map((r) => r.user_id);
      const usersMap = loadUsersMap(db, userIds, false);
      const assigneesMap = loadAssigneesMap(db, ticketIds);
      const statsMap = loadMessageStatsMap(db, ticketIds, true);

      return c.json({
        tickets: rows.map((row) => {
          const stat = statsMap.get(row.id) || {
            reply_count: 0,
            note_count: 0,
            last_reply_at: null,
            last_reply_by: '',
            last_reply_excerpt: '',
          };
          const author = usersMap.get(row.user_id) || {
            id: row.user_id,
            auth_source: 'local',
            real_name: '',
            username: row.username || null,
            nickname: '',
            avatar_url: '',
            role: 'user',
            show_role: 1,
          };
          return {
            ...row,
            category: row.category || 'other',
            priority: row.priority || 'normal',
            updated_at: row.updated_at || row.replied_at || row.created_at,
            author,
            assignees: assigneesMap.get(row.id) || [],
            reply_count: stat.reply_count,
            note_count: stat.note_count,
            last_reply_at: stat.last_reply_at,
            last_reply_by: stat.last_reply_by,
            last_reply_excerpt: stat.last_reply_excerpt,
          };
        }),
        total,
        status_counts: statusCounts,
        staff: listEligibleStaff(db, 'admin', null, actor.role === 'operator'),
      });
    }),
  );

  // Single ticket detail (standalone page /ticket.html?id=<id>)
  app.get(
    '/api/tickets/:id',
    requireLogin,
    action((c) => {
      const id = parseId(c.req.param('id'));
      if (!id) throw error(404, '工单不存在');
      const ticket = query(db, 'SELECT * FROM tickets WHERE id = ?').get(id);
      if (!ticket) throw error(404, '工单不存在');
      const access = getAccess(ticket, c.get('user'));
      if (!access.canView) throw error(403, '无权查看此工单');
      return c.json(buildTicketDetail(db, ticket, c.get('user')));
    }),
  );

  // Multi-turn reply & staff internal note
  app.post(
    '/api/tickets/:id/replies',
    requireLogin,
    action((c) => {
      const id = parseId(c.req.param('id'));
      if (!id) throw error(404, '工单不存在');
      const actor = c.get('user');
      const value = c.get('body') || {};
      const kind = value.kind === 'internal_note' ? 'internal_note' : 'reply';
      const nextStatus = value.next_status ? String(value.next_status) : '';
      if (nextStatus && !TICKET_STATUSES.includes(nextStatus)) throw error(422, '工单状态无效');

      const content = text(value.content, kind === 'internal_note' ? '内部备注' : '回复内容', 2000);

      return db.$client.transaction(() => {
        const ticket = query(db, 'SELECT * FROM tickets WHERE id = ?').get(id);
        if (!ticket) throw error(404, '工单不存在');
        const access = getAccess(ticket, actor);
        if (!access.canView) throw error(403, '无权操作此工单');
        if (kind === 'internal_note' && !access.canActAsStaff) {
          throw error(403, '仅工作人员可添加内部备注');
        }

        const isEnded = ticket.status === 'resolved' || ticket.status === 'closed';
        if (kind === 'reply' && isEnded && nextStatus !== 'pending') {
          throw error(409, '该工单已结束，请先重新打开后再回复');
        }
        if (nextStatus && !access.canActAsStaff) {
          if (isEnded && nextStatus !== 'pending') throw error(403, '无权变更此状态');
          if (!isEnded && !['resolved', 'closed'].includes(nextStatus)) {
            throw error(403, '无权变更此状态');
          }
        }

        const actorName = displayName(actor, actor.username);
        const messageId = Number(
          query(
            db,
            `INSERT INTO ticket_messages (ticket_id, user_id, username, kind, content, meta, created_at)
             VALUES (?, ?, ?, ?, ?, '{}', unixepoch())`,
          ).run(
            ticket.id,
            actor.id,
            actor.username || actor.real_name || `UID ${actor.id}`,
            kind,
            content,
          ).lastInsertRowid,
        );

        let finalStatus = ticket.status;
        if (kind === 'internal_note') {
          query(db, 'UPDATE tickets SET updated_at = unixepoch() WHERE id = ?').run(ticket.id);
          notifyOtherAssignees(
            db,
            ticket,
            actor.id,
            '工单新增内部备注',
            `${actorName} 在工单 #${ticket.id}「${ticket.title}」中添加了内部备注：${excerpt(content)}`,
          );
          audit(db, actor.id, ticket.user_id, 'ticket.note_added', {
            id: ticket.id,
            title: ticket.title,
            note: excerpt(content, 160),
          });
        } else {
          // Public reply
          let targetStatus = nextStatus || '';
          if (!targetStatus && access.canActAsStaff && ticket.status === 'pending') {
            targetStatus = 'in_progress';
          }

          if (targetStatus && targetStatus !== ticket.status) {
            const closing = targetStatus === 'resolved' || targetStatus === 'closed';
            query(
              db,
              `UPDATE tickets
               SET status = ?,
                   updated_at = unixepoch(),
                   closed_at = CASE WHEN ? THEN unixepoch() ELSE NULL END,
                   closed_by = CASE WHEN ? THEN ? ELSE NULL END
               WHERE id = ?`,
            ).run(targetStatus, closing ? 1 : 0, closing ? 1 : 0, actor.id, ticket.id);
            addEvent(db, ticket.id, actor, 'status_changed', {
              from: ticket.status,
              to: targetStatus,
            });
            finalStatus = targetStatus;
          } else {
            query(db, 'UPDATE tickets SET updated_at = unixepoch() WHERE id = ?').run(ticket.id);
          }

          if (access.canActAsStaff) {
            query(
              db,
              'UPDATE tickets SET reply_content = ?, reply_by = ?, replied_at = unixepoch() WHERE id = ?',
            ).run(content, actorName, ticket.id);
            settleNotifications(db, 'ticket_pending', ticket.id);
            const statusSuffix =
              finalStatus === 'resolved'
                ? '（已标记为已解决）'
                : finalStatus === 'closed'
                  ? '（已关闭）'
                  : '';
            notify(
              db,
              ticket.user_id,
              '工单收到回复',
              `${actorName} 回复了「${ticket.title}」${statusSuffix}：${excerpt(content)}`,
              { kind: 'ticket_result', id: ticket.id },
            );
            notifyOtherAssignees(
              db,
              ticket,
              actor.id,
              '工单有新回复',
              `${actorName} 回复了工单 #${ticket.id}「${ticket.title}」：${excerpt(content)}`,
            );
            audit(db, actor.id, ticket.user_id, 'ticket.replied', {
              id: ticket.id,
              title: ticket.title,
              reply: excerpt(content, 160),
              ...(finalStatus !== ticket.status ? { status: finalStatus } : {}),
            });
          } else {
            // Submitter follow-up reply
            notifyStaffIds(
              db,
              ticket,
              [actor.id],
              '工单收到新回复',
              `${actorName} 在工单 #${ticket.id}「${ticket.title}」中回复：${excerpt(content)}`,
              'ticket_pending',
            );
          }
        }

        const refreshed = query(db, 'SELECT * FROM tickets WHERE id = ?').get(ticket.id);
        return c.json(
          {
            ok: true,
            message_id: messageId,
            status: finalStatus,
            ...buildTicketDetail(db, refreshed, actor),
          },
          201,
        );
      })();
    }),
  );

  // Change ticket status (staff or author)
  app.patch(
    '/api/tickets/:id/status',
    requireLogin,
    action((c) => {
      const id = parseId(c.req.param('id'));
      if (!id) throw error(404, '工单不存在');
      const actor = c.get('user');
      const value = c.get('body') || {};
      const nextStatus = String(value.status || '');
      if (!TICKET_STATUSES.includes(nextStatus)) throw error(422, '工单状态无效');

      return db.$client.transaction(() => {
        const ticket = query(db, 'SELECT * FROM tickets WHERE id = ?').get(id);
        if (!ticket) throw error(404, '工单不存在');
        const access = getAccess(ticket, actor);
        if (!access.canView) throw error(403, '无权操作此工单');

        if (!access.canActAsStaff) {
          const isEnded = ticket.status === 'resolved' || ticket.status === 'closed';
          if (isEnded && nextStatus !== 'pending') {
            throw error(403, '已结束的工单仅支持重新打开');
          }
          if (!isEnded && !['resolved', 'closed'].includes(nextStatus)) {
            throw error(403, '无权将该工单修改为目标状态');
          }
        }

        if (ticket.status === nextStatus) {
          return c.json({ ok: true, changed: false, ...buildTicketDetail(db, ticket, actor) });
        }

        const closing = nextStatus === 'resolved' || nextStatus === 'closed';
        const actorName = displayName(actor, actor.username);

        query(
          db,
          `UPDATE tickets
           SET status = ?,
               updated_at = unixepoch(),
               closed_at = CASE WHEN ? THEN unixepoch() ELSE NULL END,
               closed_by = CASE WHEN ? THEN ? ELSE NULL END
           WHERE id = ?`,
        ).run(nextStatus, closing ? 1 : 0, closing ? 1 : 0, actor.id, ticket.id);

        addEvent(db, ticket.id, actor, 'status_changed', {
          from: ticket.status,
          to: nextStatus,
        });

        if (closing) {
          settleNotifications(db, 'ticket_pending', ticket.id);
        }

        if (access.canActAsStaff) {
          const label = STATUS_LABELS[nextStatus] || nextStatus;
          notify(
            db,
            ticket.user_id,
            `工单状态更新：${label}`,
            `${actorName} 将工单 #${ticket.id}「${ticket.title}」的状态调整为「${label}」。`,
            { kind: 'ticket_result', id: ticket.id },
          );
          notifyOtherAssignees(
            db,
            ticket,
            actor.id,
            '工单状态已变更',
            `${actorName} 将工单 #${ticket.id}「${ticket.title}」标记为「${label}」。`,
          );
          audit(db, actor.id, ticket.user_id, 'ticket.status_changed', {
            id: ticket.id,
            title: ticket.title,
            field: 'status',
            from: ticket.status,
            to: nextStatus,
          });
        } else {
          const label = STATUS_LABELS[nextStatus] || nextStatus;
          notifyStaffIds(
            db,
            ticket,
            [actor.id],
            nextStatus === 'pending' ? '工单已重新打开' : `提交人将工单标记为${label}`,
            `${actorName} 将工单 #${ticket.id}「${ticket.title}」的状态修改为「${label}」。`,
            nextStatus === 'pending' ? 'ticket_pending' : 'ticket_update',
          );
        }

        const refreshed = query(db, 'SELECT * FROM tickets WHERE id = ?').get(ticket.id);
        return c.json({ ok: true, changed: true, ...buildTicketDetail(db, refreshed, actor) });
      })();
    }),
  );

  // Multi-admin collaboration: assign / unassign staff
  app.put(
    '/api/admin/tickets/:id/assignees',
    checkRole('admin'),
    action((c) => {
      const id = parseId(c.req.param('id'));
      if (!id) throw error(404, '工单不存在');
      const actor = c.get('user');
      const value = c.get('body') || {};

      return db.$client.transaction(() => {
        const ticket = query(db, 'SELECT * FROM tickets WHERE id = ?').get(id);
        if (!ticket) throw error(404, '工单不存在');
        const access = getAccess(ticket, actor);
        if (!access.canActAsStaff) throw error(403, '无权调整此工单的负责人');

        const currentIds = query(db, 'SELECT user_id FROM ticket_assignees WHERE ticket_id = ?')
          .all(ticket.id)
          .map((r) => r.user_id);
        const currentSet = new Set(currentIds);

        let nextIds;
        if (Array.isArray(value.assignee_ids)) {
          nextIds = [
            ...new Set(value.assignee_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)),
          ];
        } else if (['add', 'remove', 'toggle'].includes(value.action)) {
          const targetId = value.user_id ? parseId(value.user_id) : actor.id;
          if (!targetId) throw error(422, '目标负责人无效');
          const working = new Set(currentSet);
          if (value.action === 'add') working.add(targetId);
          else if (value.action === 'remove') working.delete(targetId);
          else if (working.has(targetId)) working.delete(targetId);
          else working.add(targetId);
          nextIds = [...working];
        } else {
          throw error(422, '缺少负责人参数');
        }

        const eligible = listEligibleStaff(db, ticket.visibility, ticket.user_id);
        const eligibleMap = new Map(eligible.map((u) => [u.id, u]));
        for (const uid of nextIds) {
          if (!eligibleMap.has(uid)) {
            throw error(422, '存在无权处理此工单或已停用的负责人');
          }
        }

        const nextSet = new Set(nextIds);
        const added = nextIds.filter((uid) => !currentSet.has(uid));
        const removed = currentIds.filter((uid) => !nextSet.has(uid));
        const actorName = displayName(actor, actor.username);

        for (const uid of added) {
          query(
            db,
            'INSERT OR IGNORE INTO ticket_assignees (ticket_id, user_id, assigned_by, assigned_at) VALUES (?, ?, ?, unixepoch())',
          ).run(ticket.id, uid, actor.id);
          const targetUser = eligibleMap.get(uid);
          const targetName = displayName(targetUser, targetUser.username);
          addEvent(db, ticket.id, actor, 'assignee_added', {
            assignee_id: uid,
            assignee_name: targetName,
            self: uid === actor.id,
          });
          if (uid !== actor.id) {
            notify(
              db,
              uid,
              '你被指派协助处理工单',
              `${actorName} 指派你协助处理工单 #${ticket.id}「${ticket.title}」。`,
              { kind: 'ticket_update', id: ticket.id },
            );
          }
        }

        if (removed.length) {
          const removedUsers = loadUsersMap(db, removed, false);
          for (const uid of removed) {
            query(db, 'DELETE FROM ticket_assignees WHERE ticket_id = ? AND user_id = ?').run(
              ticket.id,
              uid,
            );
            const targetUser = removedUsers.get(uid);
            const targetName = displayName(targetUser, `#${uid}`);
            addEvent(db, ticket.id, actor, 'assignee_removed', {
              assignee_id: uid,
              assignee_name: targetName,
              self: uid === actor.id,
            });
          }
        }

        if (added.length || removed.length) {
          query(db, 'UPDATE tickets SET updated_at = unixepoch() WHERE id = ?').run(ticket.id);
          const names = nextIds.map((uid) => displayName(eligibleMap.get(uid), `#${uid}`));
          audit(db, actor.id, ticket.user_id, 'ticket.assigned', {
            id: ticket.id,
            title: ticket.title,
            assignees: names.length ? names.join('、') : '未指派',
          });
        }

        const refreshed = query(db, 'SELECT * FROM tickets WHERE id = ?').get(ticket.id);
        return c.json({ ok: true, ...buildTicketDetail(db, refreshed, actor) });
      })();
    }),
  );

  // Staff metadata updates: priority, category, visibility
  app.patch(
    '/api/admin/tickets/:id',
    checkRole('admin'),
    action((c) => {
      const id = parseId(c.req.param('id'));
      if (!id) throw error(404, '工单不存在');
      const actor = c.get('user');
      const value = c.get('body') || {};

      return db.$client.transaction(() => {
        const ticket = query(db, 'SELECT * FROM tickets WHERE id = ?').get(id);
        if (!ticket) throw error(404, '工单不存在');
        const access = getAccess(ticket, actor);
        if (!access.canActAsStaff) throw error(403, '无权修改此工单属性');

        const before = {};
        const after = {};
        let changed = false;

        let nextPriority = ticket.priority || 'normal';
        if (value.priority !== undefined) {
          if (!TICKET_PRIORITIES.includes(value.priority)) throw error(422, '优先级无效');
          if (value.priority !== nextPriority) {
            before.priority = nextPriority;
            after.priority = value.priority;
            nextPriority = value.priority;
            changed = true;
            addEvent(db, ticket.id, actor, 'priority_changed', {
              from: before.priority,
              to: after.priority,
            });
          }
        }

        let nextCategory = ticket.category || 'other';
        if (value.category !== undefined) {
          if (!TICKET_CATEGORIES.includes(value.category)) throw error(422, '工单分类无效');
          if (value.category !== nextCategory) {
            before.category = nextCategory;
            after.category = value.category;
            nextCategory = value.category;
            changed = true;
            addEvent(db, ticket.id, actor, 'category_changed', {
              from: before.category,
              to: after.category,
            });
          }
        }

        let nextVisibility = ticket.visibility;
        if (value.visibility !== undefined) {
          if (!TICKET_VISIBILITIES.includes(value.visibility)) throw error(422, '可见范围无效');
          if (value.visibility !== nextVisibility) {
            if (value.visibility === 'admin' && actor.role !== 'operator') {
              throw error(403, '仅运营者可调整为管理员可见');
            }
            before.visibility = nextVisibility;
            after.visibility = value.visibility;
            nextVisibility = value.visibility;
            changed = true;
            addEvent(db, ticket.id, actor, 'visibility_changed', {
              from: before.visibility,
              to: after.visibility,
            });
            if (nextVisibility === 'operator') {
              // Remove non-operator assignees when escalating to operator-only
              const removedAdmins = query(
                db,
                `SELECT a.user_id, CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source, u.real_name, u.username, u.nickname FROM ticket_assignees a
                 JOIN users u ON u.id = a.user_id
                 WHERE a.ticket_id = ? AND u.role <> 'operator'`,
              ).all(ticket.id);
              for (const row of removedAdmins) {
                query(db, 'DELETE FROM ticket_assignees WHERE ticket_id = ? AND user_id = ?').run(
                  ticket.id,
                  row.user_id,
                );
                addEvent(db, ticket.id, actor, 'assignee_removed', {
                  assignee_id: row.user_id,
                  assignee_name: displayName(row, row.username),
                  self: false,
                });
              }
              const actorName = displayName(actor, actor.username);
              for (const op of query(
                db,
                "SELECT id FROM users WHERE status = 'active' AND role = 'operator'",
              ).all()) {
                if (op.id !== actor.id && op.id !== ticket.user_id) {
                  notify(
                    db,
                    op.id,
                    '工单已转交运营者处理',
                    `${actorName} 将工单 #${ticket.id}「${ticket.title}」的可见范围调整为仅运营者可见。`,
                    { kind: 'ticket_pending', id: ticket.id },
                  );
                }
              }
            }
          }
        }

        if (changed) {
          query(
            db,
            'UPDATE tickets SET priority = ?, category = ?, visibility = ?, updated_at = unixepoch() WHERE id = ?',
          ).run(nextPriority, nextCategory, nextVisibility, ticket.id);
          audit(db, actor.id, ticket.user_id, 'ticket.updated', {
            id: ticket.id,
            title: ticket.title,
            before,
            after,
          });
        }

        const refreshed = query(db, 'SELECT * FROM tickets WHERE id = ?').get(ticket.id);
        const escalated = nextVisibility === 'operator' && actor.role !== 'operator';
        if (escalated) {
          return c.json({ ok: true, changed, escalated: true });
        }
        return c.json({
          ok: true,
          changed,
          escalated: false,
          ...buildTicketDetail(db, refreshed, actor),
        });
      })();
    }),
  );

  // Legacy single-shot reply endpoint (kept for iOS & backward compatibility)
  app.put(
    '/api/admin/tickets/reply',
    checkRole('admin'),
    action((c) =>
      db.$client.transaction(() => {
        const value = c.get('body') || {};
        const actor = c.get('user');
        const ticket = query(db, 'SELECT * FROM tickets WHERE id=?').get(Number(value.id));
        if (!ticket) throw error(404, '工单不存在');
        if (ticket.visibility === 'operator' && actor.role !== 'operator')
          throw error(403, '此工单仅运营者可见');
        if (ticket.status !== 'pending' && ticket.status !== 'in_progress')
          throw error(409, '此工单已回复');
        if (ticket.user_id === actor.id) throw error(403, '不能处理自己提交的工单');
        const reply = text(value.reply, '回复', 2000);
        const actorName = displayName(actor, actor.username);
        query(
          db,
          `INSERT INTO ticket_messages (ticket_id, user_id, username, kind, content, meta, created_at)
           VALUES (?, ?, ?, 'reply', ?, '{}', unixepoch())`,
        ).run(ticket.id, actor.id, actor.username || actor.real_name || `UID ${actor.id}`, reply);
        addEvent(db, ticket.id, actor, 'status_changed', {
          from: ticket.status,
          to: 'resolved',
        });
        query(
          db,
          `UPDATE tickets
           SET status='resolved',reply_content=?,reply_image='',reply_by=?,replied_at=unixepoch(),
               updated_at=unixepoch(),closed_at=unixepoch(),closed_by=?
           WHERE id=?`,
        ).run(reply, actorName, actor.id, ticket.id);
        audit(db, actor.id, ticket.user_id, 'ticket.replied', {
          id: ticket.id,
          title: ticket.title,
          reply,
          status: 'resolved',
        });
        settleNotifications(db, 'ticket_pending', ticket.id);
        notify(db, ticket.user_id, '工单收到回复', `「${ticket.title}」：${reply}`, {
          kind: 'ticket_result',
          id: ticket.id,
        });
        return c.json({ ok: true });
      })(),
    ),
  );
};
