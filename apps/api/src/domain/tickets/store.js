const { query } = require('../../../../../packages/db/src/client.ts');
const { stripMarkdown } = require('../../../../../packages/shared/src/index.ts');

const TICKET_STATUSES = ['pending', 'in_progress', 'resolved', 'closed'];
const TICKET_CATEGORIES = ['bug', 'feature', 'account', 'content', 'other'];
const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const TICKET_VISIBILITIES = ['admin', 'operator'];

const PRIORITY_WEIGHT_SQL = `CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END`;

function migrate(db) {
  const columns = query(db, 'PRAGMA table_info(tickets)')
    .all()
    .map((col) => col.name);
  if (!columns.includes('category')) {
    db.$client.exec("ALTER TABLE tickets ADD COLUMN category TEXT NOT NULL DEFAULT 'other'");
  }
  if (!columns.includes('priority')) {
    db.$client.exec("ALTER TABLE tickets ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'");
  }
  if (!columns.includes('updated_at')) {
    db.$client.exec('ALTER TABLE tickets ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0');
  }
  if (!columns.includes('closed_at')) {
    db.$client.exec('ALTER TABLE tickets ADD COLUMN closed_at INTEGER');
  }
  if (!columns.includes('closed_by')) {
    db.$client.exec('ALTER TABLE tickets ADD COLUMN closed_by INTEGER');
  }

  db.$client.exec(`
    CREATE INDEX IF NOT EXISTS idx_tickets_updated ON tickets(updated_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS ticket_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      username TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'reply' CHECK(kind IN ('reply', 'internal_note', 'event')),
      content TEXT NOT NULL DEFAULT '',
      meta TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, id);
    CREATE TABLE IF NOT EXISTS ticket_assignees (
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (ticket_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_ticket_assignees_user ON ticket_assignees(user_id);
  `);

  db.$client.transaction(() => {
    db.$client.exec(
      'UPDATE tickets SET updated_at = COALESCE(replied_at, created_at) WHERE updated_at = 0',
    );
    db.$client.exec(
      "UPDATE tickets SET closed_at = COALESCE(replied_at, created_at) WHERE status IN ('resolved','closed') AND closed_at IS NULL",
    );
    const legacyTickets = query(
      db,
      `SELECT t.id, t.reply_content, t.reply_by, t.replied_at, t.created_at
       FROM tickets t
       WHERE t.reply_content <> ''
         AND NOT EXISTS (SELECT 1 FROM ticket_messages m WHERE m.ticket_id = t.id AND m.kind = 'reply')`,
    ).all();
    for (const row of legacyTickets) {
      const staffUser = row.reply_by
        ? query(db, 'SELECT id, username FROM users WHERE username = ? COLLATE NOCASE').get(
            row.reply_by,
          )
        : null;
      query(
        db,
        `INSERT INTO ticket_messages (ticket_id, user_id, username, kind, content, meta, created_at)
         VALUES (?, ?, ?, 'reply', ?, '{}', ?)`,
      ).run(
        row.id,
        staffUser ? staffUser.id : null,
        staffUser ? staffUser.username : row.reply_by || '管理员',
        row.reply_content,
        row.replied_at || row.created_at,
      );
    }
  })();
}

function displayName(user, fallbackUsername = '') {
  if (user?.auth_source === 'sso' || (user?.real_name && String(user.real_name).trim())) {
    const real = String(user.real_name || '').trim();
    if (real) return real;
  }
  if (user?.username && String(user.username).trim()) return String(user.username).trim();
  if (user?.nickname && String(user.nickname).trim()) return String(user.nickname).trim();
  return fallbackUsername || (user?.id ? `UID ${user.id}` : '未知用户');
}

function loadUsersMap(db, ids, includeStudentMeta = false) {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  const map = new Map();
  if (!unique.length) return map;
  const placeholders = unique.map(() => '?').join(',');
  const rows = query(
    db,
    `SELECT id,
            CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
            real_name, username, nickname, avatar_url, role, show_role, status, student_number, class_name
     FROM users WHERE id IN (${placeholders})`,
  ).all(...unique);
  for (const row of rows) {
    const entry = {
      id: row.id,
      auth_source: row.auth_source || 'local',
      real_name: row.real_name || '',
      username: row.username || null,
      nickname: row.nickname || '',
      avatar_url: row.avatar_url || '',
      role: row.role || 'user',
      show_role: row.show_role ?? 1,
      status: row.status || 'active',
    };
    if (includeStudentMeta) {
      entry.student_number = row.student_number || '';
      entry.class_name = row.class_name || '';
    }
    map.set(row.id, entry);
  }
  return map;
}

function loadAssigneesMap(db, ticketIds) {
  const unique = [...new Set(ticketIds.filter((id) => Number.isInteger(id) && id > 0))];
  const map = new Map();
  if (!unique.length) return map;
  const placeholders = unique.map(() => '?').join(',');
  const rows = query(
    db,
    `SELECT a.ticket_id, a.assigned_at, u.id,
            CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
            u.real_name, u.username, u.nickname, u.avatar_url, u.role, u.show_role
     FROM ticket_assignees a
     JOIN users u ON u.id = a.user_id
     WHERE a.ticket_id IN (${placeholders})
     ORDER BY a.assigned_at ASC, a.user_id ASC`,
  ).all(...unique);
  for (const row of rows) {
    const list = map.get(row.ticket_id) || [];
    list.push({
      id: row.id,
      auth_source: row.auth_source || 'local',
      real_name: row.real_name || '',
      username: row.username || null,
      nickname: row.nickname || '',
      avatar_url: row.avatar_url || '',
      role: row.role || 'admin',
      show_role: row.show_role ?? 1,
      assigned_at: row.assigned_at,
    });
    map.set(row.ticket_id, list);
  }
  return map;
}

function loadMessageStatsMap(db, ticketIds, includeNotes = false) {
  const unique = [...new Set(ticketIds.filter((id) => Number.isInteger(id) && id > 0))];
  const map = new Map();
  if (!unique.length) return map;
  const placeholders = unique.map(() => '?').join(',');
  const counts = query(
    db,
    `SELECT ticket_id,
            SUM(CASE WHEN kind = 'reply' THEN 1 ELSE 0 END) AS reply_count,
            SUM(CASE WHEN kind = 'internal_note' THEN 1 ELSE 0 END) AS note_count
     FROM ticket_messages
     WHERE ticket_id IN (${placeholders})
     GROUP BY ticket_id`,
  ).all(...unique);
  for (const row of counts) {
    map.set(row.ticket_id, {
      reply_count: Number(row.reply_count || 0),
      note_count: includeNotes ? Number(row.note_count || 0) : 0,
      last_reply_at: null,
      last_reply_by: '',
      last_reply_user_id: null,
      last_reply_excerpt: '',
    });
  }
  const latestRows = query(
    db,
    `SELECT m.ticket_id, m.user_id, m.username, m.content, m.created_at,
            CASE WHEN u.sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
            u.real_name, u.username AS user_username, u.nickname
     FROM ticket_messages m
     LEFT JOIN users u ON u.id = m.user_id
     WHERE m.id IN (
       SELECT MAX(id) FROM ticket_messages
       WHERE ticket_id IN (${placeholders}) AND kind = 'reply'
       GROUP BY ticket_id
     )`,
  ).all(...unique);
  for (const row of latestRows) {
    const stat = map.get(row.ticket_id) || {
      reply_count: 0,
      note_count: 0,
      last_reply_at: null,
      last_reply_by: '',
      last_reply_user_id: null,
      last_reply_excerpt: '',
    };
    stat.last_reply_at = row.created_at;
    stat.last_reply_by = displayName(
      {
        id: row.user_id,
        auth_source: row.auth_source,
        real_name: row.real_name,
        username: row.user_username || row.username,
        nickname: row.nickname,
      },
      row.username,
    );
    stat.last_reply_user_id = row.user_id || null;
    stat.last_reply_excerpt = excerpt(row.content, 120);
    map.set(row.ticket_id, stat);
  }
  return map;
}

function listEligibleStaff(db, visibility, excludeUserId = null, includeOperators = true) {
  const roleClause = includeOperators
    ? "(role = 'operator' OR (role = 'admin' AND ? = 'admin'))"
    : "(role = 'admin' AND ? = 'admin')";
  const rows = query(
    db,
    `SELECT id,
            CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END AS auth_source,
            real_name, username, nickname, avatar_url, role, show_role
     FROM users
     WHERE status = 'active'
       AND ${roleClause}
       AND (? IS NULL OR id <> ?)
     ORDER BY CASE role WHEN 'operator' THEN 0 ELSE 1 END, id ASC`,
  ).all(visibility, excludeUserId, excludeUserId);
  return rows.map((u) => ({
    id: u.id,
    auth_source: u.auth_source || 'local',
    real_name: u.real_name || '',
    username: u.username || null,
    nickname: u.nickname || '',
    avatar_url: u.avatar_url || '',
    role: u.role,
    show_role: u.show_role ?? 1,
  }));
}

function addEvent(db, ticketId, actor, eventType, payload = {}) {
  query(
    db,
    `INSERT INTO ticket_messages (ticket_id, user_id, username, kind, content, meta, created_at)
     VALUES (?, ?, ?, 'event', '', ?, unixepoch())`,
  ).run(
    ticketId,
    actor.id,
    actor.username || actor.real_name || (actor.id ? `UID ${actor.id}` : ''),
    JSON.stringify({ event: eventType, ...payload }),
  );
}

function excerpt(str, max = 90) {
  const clean = stripMarkdown(str);
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

module.exports = {
  TICKET_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_VISIBILITIES,
  PRIORITY_WEIGHT_SQL,
  migrate,
  displayName,
  loadUsersMap,
  loadAssigneesMap,
  loadMessageStatsMap,
  listEligibleStaff,
  addEvent,
  excerpt,
};
