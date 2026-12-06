const crypto = require('node:crypto');
const { query } = require('../../../../../packages/db/src/client.ts');

const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MS = 8 * 3600 * 1000;

const PAGE_LABELS = {
  index: '首页',
  map: '校园地图',
  recipe: '食堂菜谱',
  dish: '菜品详情',
  shops: '三元坊必吃榜',
  shop: '店铺详情',
  'shop-new': '推荐店铺',
  wiki: '校园 Wiki',
  'wiki-edit': '编辑 Wiki',
  announcements: '更新公告',
  inbox: '消息箱',
  profile: '个人中心',
  user: '用户主页',
  settings: '网站设置',
  ticket: '工单详情',
  about: '关于我们',
  download: '下载 App',
  terms: '用户协议',
  privacy: '隐私政策',
  login: '登录页',
};

const DEVICE_LABELS = {
  mobile: '手机',
  tablet: '平板',
  desktop: '桌面端',
  other: '其他设备',
};

const CLIENT_LABELS = {
  web: 'Web 浏览器',
  ios_app: 'iOS 客户端',
  android_app: 'Android 客户端',
};

const ROLE_LABELS = {
  operator: '运营者',
  admin: '管理员',
  teacher: '教师',
  student: '学生',
  user: '普通用户',
};

const UNPROVIDED_LABEL = '未提供';
const OTHER_GRADE_LABEL = '其他';
const GRADE_ORDER = ['高一', '高二', '高三', '少预', '初一', '初二', '初三', '伟长'];

function normalizeClassName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

function extractGrade(rawClassName) {
  const name = normalizeClassName(rawClassName);
  if (!name) return UNPROVIDED_LABEL;

  if (/高(?:中)?[一1]|(?:10|十)年级|(?:\bgrade\s*10\b|^g1(?:\b|[^\d]))/i.test(name)) return '高一';
  if (/高(?:中)?[二2]|(?:11|十一)年级|(?:\bgrade\s*11\b|^g2(?:\b|[^\d]))/i.test(name))
    return '高二';
  if (/高(?:中)?[三3]|(?:12|十二)年级|(?:\bgrade\s*12\b|^g3(?:\b|[^\d]))/i.test(name))
    return '高三';

  if (/初(?:中)?[一1]|(?:7|七)年级|(?:\bgrade\s*7\b)/i.test(name)) return '初一';
  if (/初(?:中)?[二2]|(?:8|八)年级|(?:\bgrade\s*8\b)/i.test(name)) return '初二';
  if (/初(?:中)?[三3]|(?:9|九)年级|(?:\bgrade\s*9\b)/i.test(name)) return '初三';

  if (/少预|少年班预科/.test(name)) return '少预';
  if (/伟长/.test(name)) return '伟长';

  const fullYear = name.match(/(?:高|初)?(20\d{2})\s*([级届])/);
  if (fullYear) return `${fullYear[1]}${fullYear[2]}`;
  const shortYear = name.match(/(?:^|[^\d])(\d{2})\s*([级届])/);
  if (shortYear) return `20${shortYear[1]}${shortYear[2]}`;

  return OTHER_GRADE_LABEL;
}

function gradeRank(grade) {
  const idx = GRADE_ORDER.indexOf(grade);
  if (idx !== -1) return idx;
  if (/^20\d{2}[级届]$/.test(grade)) return 20;
  if (grade === OTHER_GRADE_LABEL) return 90;
  if (grade === UNPROVIDED_LABEL) return 99;
  return 50;
}

function beijingDay(ms = Date.now()) {
  return new Date(Number(ms) + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

function beijingHour(ms = Date.now()) {
  return new Date(Number(ms) + BEIJING_OFFSET_MS).getUTCHours();
}

function shiftDay(day, offset) {
  return new Date(Date.parse(day + 'T00:00:00Z') + offset * DAY_MS).toISOString().slice(0, 10);
}

function dayStartUnix(day) {
  return Math.floor(Date.parse(day + 'T00:00:00+08:00') / 1000);
}

function normalizePage(raw) {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim().split('?')[0].split('#')[0];
  cleaned = cleaned
    .replace(/^\/+/, '')
    .replace(/\.html$/i, '')
    .toLowerCase();
  if (cleaned === '' || cleaned === 'home') cleaned = 'index';
  if (cleaned === 'login-password') cleaned = 'login';
  if (cleaned.startsWith('user/')) cleaned = 'user';
  return Object.hasOwn(PAGE_LABELS, cleaned) ? cleaned : '';
}

function isBotUserAgent(ua) {
  if (!ua || typeof ua !== 'string') return false;
  return /(?:googlebot|bingbot|baiduspider|yandexbot|bytespider|gptbot|ahrefsbot|semrushbot|facebookexternalhit|bingpreview|lighthouse|mediapartners|spider|crawler|slurp|\bbot\b)/i.test(
    ua,
  );
}

function parseUserAgent(ua = '', clientHint = '') {
  const raw = typeof ua === 'string' ? ua.trim() : '';
  const hint = typeof clientHint === 'string' ? clientHint.trim().toLowerCase() : '';
  if (isBotUserAgent(raw)) {
    return { isBot: true, os: '其他', device_type: 'other', browser: '其他', client_type: 'web' };
  }

  // Native iOS App (URLSession / CFNetwork / Sytime iOS)
  if (
    hint === 'ios_app' ||
    hint === 'ios' ||
    (/\b(Sytime-iOS|Sytime\/[\d.]+|CFNetwork|Darwin)\b/i.test(raw) && !/Mozilla\/5\.0/i.test(raw))
  ) {
    return {
      isBot: false,
      os: /iPad/i.test(raw) ? 'iPadOS' : 'iOS',
      device_type: /iPad/i.test(raw) ? 'tablet' : 'mobile',
      browser: '原生 App',
      client_type: 'ios_app',
    };
  }

  // Native Android App (OkHttp / Dalvik / Sytime Android)
  if (
    hint === 'android_app' ||
    hint === 'android' ||
    (/\b(Sytime-Android|SytimeAndroid|okhttp|Dalvik)\b/i.test(raw) && !/Mozilla\/5\.0/i.test(raw))
  ) {
    return {
      isBot: false,
      os: /HarmonyOS|OpenHarmony/i.test(raw) ? 'HarmonyOS' : 'Android',
      device_type: 'mobile',
      browser: '原生 App',
      client_type: 'android_app',
    };
  }

  let os = '其他';
  if (/HarmonyOS|OpenHarmony/i.test(raw)) os = 'HarmonyOS';
  else if (/iPad|iPadOS/i.test(raw)) os = 'iPadOS';
  else if (/iPhone|iPod|CPU iPhone OS/i.test(raw)) os = 'iOS';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/Macintosh|Mac OS X/i.test(raw)) os = hint === 'ipad' ? 'iPadOS' : 'macOS';
  else if (/Windows NT|Win64|Win32|Windows/i.test(raw)) os = 'Windows';
  else if (/CrOS/i.test(raw)) os = 'ChromeOS';
  else if (/Linux|X11|Ubuntu|Debian|Fedora/i.test(raw)) os = 'Linux';

  let device_type = 'other';
  if (
    os === 'iPadOS' ||
    /iPad|Tablet|PlayBook|Silk/i.test(raw) ||
    (os === 'Android' && !/Mobile/i.test(raw))
  ) {
    device_type = 'tablet';
  } else if (
    os === 'iOS' ||
    /Mobile|iPhone|iPod|Android|HarmonyOS|OpenHarmony|Windows Phone/i.test(raw)
  ) {
    device_type = 'mobile';
  } else if (['macOS', 'Windows', 'Linux', 'ChromeOS'].includes(os)) {
    device_type = 'desktop';
  }

  let browser = '其他';
  if (/MicroMessenger/i.test(raw)) browser = '微信';
  else if (/\bQQ\/|MQQBrowser/i.test(raw)) browser = 'QQ';
  else if (/Quark/i.test(raw)) browser = '夸克';
  else if (/UCBrowser|UCWEB/i.test(raw)) browser = 'UC';
  else if (/EdgA\/|EdgiOS\/|Edg\//i.test(raw)) browser = 'Edge';
  else if (/Firefox\/|FxiOS\//i.test(raw)) browser = 'Firefox';
  else if (/OPR\/|Opera/i.test(raw)) browser = 'Opera';
  else if (/Chrome\/|CriOS\/|Chromium\//i.test(raw)) browser = 'Chrome';
  else if (/Safari\//i.test(raw)) browser = 'Safari';

  return { isBot: false, os, device_type, browser, client_type: 'web' };
}

function anonymousVisitorKey(secret, day, ip, ua) {
  const hash = crypto
    .createHash('sha256')
    .update(`${secret}|${day}|${ip || ''}|${ua || ''}`)
    .digest('hex')
    .slice(0, 16);
  return `g:${hash}`;
}

function migrate(db) {
  db.$client.exec(`
    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_key TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL DEFAULT 'pageview',
      page TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '其他',
      device_type TEXT NOT NULL DEFAULT 'other',
      browser TEXT NOT NULL DEFAULT '其他',
      client_type TEXT NOT NULL DEFAULT 'web',
      day TEXT NOT NULL,
      hour INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_analytics_day ON analytics_events(day, event_type);
    CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
    CREATE INDEX IF NOT EXISTS idx_analytics_visitor_day ON analytics_events(day, visitor_key);
    CREATE INDEX IF NOT EXISTS idx_analytics_user_day ON analytics_events(day, user_id);
  `);
}

function recordEvent(
  db,
  {
    visitorKey,
    userId = null,
    eventType = 'pageview',
    page = '',
    ua = '',
    clientHint = '',
    at = Date.now(),
  },
) {
  const parsed = parseUserAgent(ua, clientHint);
  if (parsed.isBot) return false;
  const ms = Number(at) > 1e12 ? Number(at) : Number(at) * 1000;
  const createdAt = Math.floor(ms / 1000);
  const day = beijingDay(ms);
  const hour = beijingHour(ms);
  query(
    db,
    `INSERT INTO analytics_events(visitor_key,user_id,event_type,page,os,device_type,browser,client_type,day,hour,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    String(visitorKey),
    userId ?? null,
    eventType,
    page || '',
    parsed.os,
    parsed.device_type,
    parsed.browser,
    parsed.client_type,
    day,
    hour,
    createdAt,
  );
  return true;
}

function roundShare(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function withShare(rows, valueKey = 'visitors') {
  const sum = rows.reduce((acc, row) => acc + Number(row[valueKey] || 0), 0);
  return rows.map((row) => ({
    ...row,
    share: roundShare(Number(row[valueKey] || 0), sum),
  }));
}

function countActiveInWindow(db, fromDay, toDay) {
  const visitors = query(
    db,
    `SELECT COUNT(DISTINCT visitor_key) n FROM (
       SELECT visitor_key FROM analytics_events WHERE day >= ? AND day <= ?
       UNION
       SELECT 'u:' || user_id AS visitor_key FROM user_login_days WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
     )`,
  ).get(fromDay, toDay, fromDay, toDay).n;
  const loggedIn = query(
    db,
    `SELECT COUNT(DISTINCT user_id) n FROM (
       SELECT user_id FROM analytics_events WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
       UNION
       SELECT user_id FROM user_login_days WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
     )`,
  ).get(fromDay, toDay, fromDay, toDay).n;
  return { visitors: Number(visitors || 0), loggedIn: Number(loggedIn || 0) };
}

const VISIT_EXPR = `(event_type IN ('pageview','login') OR (event_type='api' AND client_type<>'web'))`;

function getAnalytics(db, { range = '30d', nowMs = Date.now() } = {}) {
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const today = beijingDay(nowMs);
  const startDay = shiftDay(today, -(days - 1));
  const day7Start = shiftDay(today, -6);
  const day30Start = shiftDay(today, -29);
  const rangeStartUnix = dayStartUnix(startDay);
  const todayStartUnix = dayStartUnix(today);
  const tomorrowStartUnix = dayStartUnix(shiftDay(today, 1));

  const totalAccounts = Number(query(db, 'SELECT count(*) n FROM users').get().n || 0);
  const activeAccountsEver = Number(
    query(
      db,
      `SELECT COUNT(DISTINCT id) n FROM (
         SELECT id FROM users WHERE first_login_at IS NOT NULL
         UNION
         SELECT user_id AS id FROM user_login_days WHERE user_id IS NOT NULL
         UNION
         SELECT user_id AS id FROM analytics_events WHERE user_id IS NOT NULL
       )`,
    ).get().n || 0,
  );
  const totalVisitorsEver = Number(
    query(
      db,
      `SELECT COUNT(DISTINCT visitor_key) n FROM (
         SELECT visitor_key FROM analytics_events
         UNION
         SELECT 'u:' || user_id AS visitor_key FROM user_login_days WHERE user_id IS NOT NULL
         UNION
         SELECT 'u:' || id AS visitor_key FROM users WHERE first_login_at IS NOT NULL
       )`,
    ).get().n || 0,
  );

  const dauStats = countActiveInWindow(db, today, today);
  const wauStats = countActiveInWindow(db, day7Start, today);
  const mauStats = countActiveInWindow(db, day30Start, today);
  const rangeStats = countActiveInWindow(db, startDay, today);

  const visitSummary = query(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN day = ? AND ${VISIT_EXPR} THEN 1 ELSE 0 END), 0) AS visits_today,
       COALESCE(SUM(CASE WHEN ${VISIT_EXPR} THEN 1 ELSE 0 END), 0) AS visits_in_range,
       COALESCE(SUM(CASE WHEN day = ? AND event_type = 'login' THEN 1 ELSE 0 END), 0) AS logins_today,
       COALESCE(SUM(CASE WHEN event_type = 'login' THEN 1 ELSE 0 END), 0) AS logins_in_range
     FROM analytics_events
     WHERE day >= ? AND day <= ?`,
  ).get(today, today, startDay, today);

  const newAccountsToday = Number(
    query(db, 'SELECT count(*) n FROM users WHERE created_at >= ? AND created_at < ?').get(
      todayStartUnix,
      tomorrowStartUnix,
    ).n || 0,
  );
  const newAccountsInRange = Number(
    query(db, 'SELECT count(*) n FROM users WHERE created_at >= ? AND created_at < ?').get(
      rangeStartUnix,
      tomorrowStartUnix,
    ).n || 0,
  );

  // Daily trend
  const trendActiveVisitors = new Map();
  for (const row of query(
    db,
    `SELECT day, COUNT(DISTINCT visitor_key) n FROM (
       SELECT day, visitor_key FROM analytics_events WHERE day >= ? AND day <= ?
       UNION
       SELECT day, 'u:' || user_id AS visitor_key FROM user_login_days WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
     ) GROUP BY day`,
  ).all(startDay, today, startDay, today)) {
    trendActiveVisitors.set(row.day, Number(row.n));
  }

  const trendActiveUsers = new Map();
  for (const row of query(
    db,
    `SELECT day, COUNT(DISTINCT user_id) n FROM (
       SELECT day, user_id FROM analytics_events WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
       UNION
       SELECT day, user_id FROM user_login_days WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
     ) GROUP BY day`,
  ).all(startDay, today, startDay, today)) {
    trendActiveUsers.set(row.day, Number(row.n));
  }

  const trendVisits = new Map();
  for (const row of query(
    db,
    `SELECT day,
       COALESCE(SUM(CASE WHEN ${VISIT_EXPR} THEN 1 ELSE 0 END), 0) AS visits,
       COALESCE(SUM(CASE WHEN event_type = 'login' THEN 1 ELSE 0 END), 0) AS logins
     FROM analytics_events
     WHERE day >= ? AND day <= ?
     GROUP BY day`,
  ).all(startDay, today)) {
    trendVisits.set(row.day, { visits: Number(row.visits), logins: Number(row.logins) });
  }

  const trendNewAccounts = new Map();
  for (const row of query(
    db,
    `SELECT strftime('%Y-%m-%d', created_at + 28800, 'unixepoch') AS day, count(*) n
     FROM users
     WHERE created_at >= ? AND created_at < ?
     GROUP BY day`,
  ).all(rangeStartUnix, tomorrowStartUnix)) {
    trendNewAccounts.set(row.day, Number(row.n));
  }

  const daily_trend = [];
  for (let i = 0; i < days; i++) {
    const day = shiftDay(startDay, i);
    const v = trendVisits.get(day) || { visits: 0, logins: 0 };
    daily_trend.push({
      day,
      active_visitors: trendActiveVisitors.get(day) || 0,
      active_users: trendActiveUsers.get(day) || 0,
      visits: v.visits,
      logins: v.logins,
      new_accounts: trendNewAccounts.get(day) || 0,
    });
  }

  // Hourly distribution (0..23 Beijing time)
  const hourlyMap = new Map();
  for (const row of query(
    db,
    `SELECT hour,
       COALESCE(SUM(CASE WHEN ${VISIT_EXPR} THEN 1 ELSE 0 END), 0) AS visits,
       COUNT(DISTINCT visitor_key) AS active_visitors,
       COUNT(DISTINCT user_id) AS logged_in_users
     FROM analytics_events
     WHERE day >= ? AND day <= ?
     GROUP BY hour`,
  ).all(startDay, today)) {
    hourlyMap.set(Number(row.hour), {
      visits: Number(row.visits),
      active_visitors: Number(row.active_visitors),
      logged_in_users: Number(row.logged_in_users),
    });
  }
  const hourly_distribution = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    ...(hourlyMap.get(hour) || { visits: 0, active_visitors: 0, logged_in_users: 0 }),
  }));

  // System / Device / Client / Browser breakdowns
  const queryBreakdown = (column) =>
    query(
      db,
      `SELECT ${column} AS key,
         COUNT(DISTINCT visitor_key) AS visitors,
         COALESCE(SUM(CASE WHEN ${VISIT_EXPR} THEN 1 ELSE 0 END), 0) AS visits
       FROM analytics_events
       WHERE day >= ? AND day <= ?
       GROUP BY ${column}
       ORDER BY visitors DESC, visits DESC, key ASC`,
    )
      .all(startDay, today)
      .map((row) => ({
        key: row.key,
        name: row.key,
        visitors: Number(row.visitors),
        visits: Number(row.visits),
      }));

  const os = withShare(queryBreakdown('os'));
  const device = withShare(
    queryBreakdown('device_type').map((row) => ({
      ...row,
      name: DEVICE_LABELS[row.key] || row.key,
    })),
  );
  const client = withShare(
    queryBreakdown('client_type').map((row) => ({
      ...row,
      name: CLIENT_LABELS[row.key] || row.key,
    })),
  );
  const browser = withShare(queryBreakdown('browser'));

  // Top pages
  const topPagesRaw = query(
    db,
    `SELECT page, COUNT(*) AS visits, COUNT(DISTINCT visitor_key) AS visitors
     FROM analytics_events
     WHERE day >= ? AND day <= ? AND event_type = 'pageview' AND page <> ''
     GROUP BY page
     ORDER BY visits DESC, visitors DESC, page ASC
     LIMIT 12`,
  )
    .all(startDay, today)
    .map((row) => ({
      page: row.page,
      label: PAGE_LABELS[row.page] || row.page,
      visits: Number(row.visits),
      visitors: Number(row.visitors),
    }));
  const top_pages = withShare(topPagesRaw, 'visits');

  // Account composition
  const byRoleRaw = query(
    db,
    'SELECT role AS key, count(*) AS count FROM users GROUP BY role ORDER BY count DESC',
  )
    .all()
    .map((row) => ({
      key: row.key,
      label: ROLE_LABELS[row.key] || row.key,
      count: Number(row.count),
    }));

  const bySourceRaw = query(
    db,
    `SELECT CASE WHEN sso_subject IS NULL THEN 'local' ELSE 'sso' END AS key, count(*) AS count
     FROM users
     GROUP BY key
     ORDER BY count DESC`,
  )
    .all()
    .map((row) => ({
      key: row.key,
      label: row.key === 'sso' ? '社盟单点登录' : '本地账号密码',
      count: Number(row.count),
    }));

  const byStatusRaw = query(
    db,
    'SELECT status AS key, count(*) AS count FROM users GROUP BY status ORDER BY count DESC',
  )
    .all()
    .map((row) => ({
      key: row.key,
      label: row.key === 'active' ? '正常' : '已封禁',
      count: Number(row.count),
    }));

  const loggedInCount = Number(
    query(db, 'SELECT count(*) n FROM users WHERE first_login_at IS NOT NULL').get().n || 0,
  );

  // Grade & class demographics (student / SSO / classed accounts)
  const studentRows = query(
    db,
    `SELECT id, class_name, first_login_at
     FROM users
     WHERE role = 'student' OR sso_subject IS NOT NULL OR TRIM(COALESCE(class_name, '')) <> ''`,
  ).all();

  const activeUserIdsInRange = new Set(
    query(
      db,
      `SELECT user_id FROM analytics_events WHERE day >= ? AND day <= ? AND user_id IS NOT NULL
       UNION
       SELECT user_id FROM user_login_days WHERE day >= ? AND day <= ? AND user_id IS NOT NULL`,
    )
      .all(startDay, today, startDay, today)
      .map((r) => Number(r.user_id)),
  );

  const userVisitsInRange = new Map();
  for (const row of query(
    db,
    `SELECT user_id, COUNT(*) AS visits
     FROM analytics_events
     WHERE day >= ? AND day <= ? AND user_id IS NOT NULL AND ${VISIT_EXPR}
     GROUP BY user_id`,
  ).all(startDay, today)) {
    userVisitsInRange.set(Number(row.user_id), Number(row.visits));
  }

  const gradeMap = new Map();
  const classMap = new Map();
  let classedAccounts = 0;
  let activeStudentsInRange = 0;

  for (const row of studentRows) {
    const uid = Number(row.id);
    const normalizedClass = normalizeClassName(row.class_name);
    const classLabel = normalizedClass || UNPROVIDED_LABEL;
    const gradeLabel = extractGrade(normalizedClass);
    const isLoggedIn = row.first_login_at != null ? 1 : 0;
    const isActive = activeUserIdsInRange.has(uid) ? 1 : 0;
    const visits = userVisitsInRange.get(uid) || 0;

    if (normalizedClass) classedAccounts += 1;
    if (isActive) activeStudentsInRange += 1;

    let gradeEntry = gradeMap.get(gradeLabel);
    if (!gradeEntry) {
      gradeEntry = { name: gradeLabel, accounts: 0, logged_in: 0, active_users: 0, visits: 0 };
      gradeMap.set(gradeLabel, gradeEntry);
    }
    gradeEntry.accounts += 1;
    gradeEntry.logged_in += isLoggedIn;
    gradeEntry.active_users += isActive;
    gradeEntry.visits += visits;

    let classEntry = classMap.get(classLabel);
    if (!classEntry) {
      classEntry = {
        name: classLabel,
        grade: gradeLabel,
        accounts: 0,
        logged_in: 0,
        active_users: 0,
        visits: 0,
      };
      classMap.set(classLabel, classEntry);
    }
    classEntry.accounts += 1;
    classEntry.logged_in += isLoggedIn;
    classEntry.active_users += isActive;
    classEntry.visits += visits;
  }

  const studentAccounts = studentRows.length;
  const by_grade = Array.from(gradeMap.values())
    .sort(
      (a, b) =>
        b.accounts - a.accounts ||
        b.active_users - a.active_users ||
        gradeRank(a.name) - gradeRank(b.name) ||
        a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
    )
    .map((item) => ({
      ...item,
      share: roundShare(item.accounts, studentAccounts),
      active_share: roundShare(item.active_users, activeStudentsInRange),
    }));

  const by_class = Array.from(classMap.values())
    .sort(
      (a, b) =>
        b.accounts - a.accounts ||
        b.active_users - a.active_users ||
        gradeRank(a.grade) - gradeRank(b.grade) ||
        a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
    )
    .map((item) => ({
      ...item,
      share: roundShare(item.accounts, studentAccounts),
      active_share: roundShare(item.active_users, activeStudentsInRange),
    }));

  const gradeCount = by_grade.filter(
    (g) => g.name !== UNPROVIDED_LABEL && g.name !== OTHER_GRADE_LABEL,
  ).length;
  const classCount = by_class.filter((c) => c.name !== UNPROVIDED_LABEL).length;

  // Community metrics
  const dishReviewsTotal = Number(
    query(db, 'SELECT count(*) n FROM recipes WHERE is_weekly = 0').get().n || 0,
  );
  const dishReviewsInRange = Number(
    query(db, 'SELECT count(*) n FROM recipes WHERE is_weekly = 0 AND created_at >= ?').get(
      rangeStartUnix,
    ).n || 0,
  );
  const shopsTotal = Number(query(db, 'SELECT count(*) n FROM shops').get().n || 0);
  const shopReviewsTotal = Number(query(db, 'SELECT count(*) n FROM shop_reviews').get().n || 0);
  const shopReviewsInRange = Number(
    query(db, 'SELECT count(*) n FROM shop_reviews WHERE created_at >= ?').get(rangeStartUnix).n ||
      0,
  );
  const wikiEntriesTotal = Number(
    query(db, 'SELECT count(*) n FROM wiki_entries WHERE deleted_at IS NULL').get().n || 0,
  );
  const ticketsTotal = Number(query(db, 'SELECT count(*) n FROM tickets').get().n || 0);
  const ticketsInRange = Number(
    query(db, 'SELECT count(*) n FROM tickets WHERE created_at >= ?').get(rangeStartUnix).n || 0,
  );
  const pendingReviews = Number(
    query(db, "SELECT count(*) n FROM moderation_requests WHERE status = 'pending'").get().n || 0,
  );

  return {
    range: days === 7 ? '7d' : days === 90 ? '90d' : '30d',
    days,
    timezone: 'Asia/Shanghai',
    generated_at: Math.floor(nowMs / 1000),
    today,
    summary: {
      total_accounts: totalAccounts,
      active_accounts_ever: activeAccountsEver,
      total_visitors: rangeStats.visitors,
      total_visitors_ever: totalVisitorsEver,
      dau: dauStats.visitors,
      dau_logged_in: dauStats.loggedIn,
      wau: wauStats.visitors,
      wau_logged_in: wauStats.loggedIn,
      mau: mauStats.visitors,
      mau_logged_in: mauStats.loggedIn,
      dau_mau_ratio: roundShare(dauStats.visitors, mauStats.visitors),
      visits_today: Number(visitSummary?.visits_today || 0),
      visits_in_range: Number(visitSummary?.visits_in_range || 0),
      logins_today: Number(visitSummary?.logins_today || 0),
      logins_in_range: Number(visitSummary?.logins_in_range || 0),
      new_accounts_today: newAccountsToday,
      new_accounts_in_range: newAccountsInRange,
    },
    daily_trend,
    hourly_distribution,
    breakdowns: {
      os,
      device,
      client,
      browser,
    },
    demographics: {
      student_accounts: studentAccounts,
      classed_accounts: classedAccounts,
      unclassed_accounts: Math.max(0, studentAccounts - classedAccounts),
      active_students_in_range: activeStudentsInRange,
      grade_count: gradeCount,
      class_count: classCount,
      by_grade,
      by_class,
    },
    top_pages,
    accounts: {
      by_role: withShare(byRoleRaw, 'count'),
      by_source: withShare(bySourceRaw, 'count'),
      by_status: withShare(byStatusRaw, 'count'),
      logged_in_count: loggedInCount,
      never_logged_in_count: Math.max(0, totalAccounts - loggedInCount),
    },
    community: {
      dish_reviews_total: dishReviewsTotal,
      dish_reviews_in_range: dishReviewsInRange,
      shops_total: shopsTotal,
      shop_reviews_total: shopReviewsTotal,
      shop_reviews_in_range: shopReviewsInRange,
      wiki_entries_total: wikiEntriesTotal,
      tickets_total: ticketsTotal,
      tickets_in_range: ticketsInRange,
      pending_reviews: pendingReviews,
    },
  };
}

module.exports = {
  PAGE_LABELS,
  DEVICE_LABELS,
  CLIENT_LABELS,
  migrate,
  normalizePage,
  normalizeClassName,
  extractGrade,
  parseUserAgent,
  anonymousVisitorKey,
  beijingDay,
  beijingHour,
  recordEvent,
  getAnalytics,
};
