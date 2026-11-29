'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { query } = require('../packages/db/src/client.ts');
const { fixture, PASSWORD } = require('./helpers/accounts-fixture.cjs');
const analyticsStore = require('../apps/api/src/domain/analytics/store.js');
const seedAccount = require('./helpers/seed-account.cjs');

test('统计分析权限、数据统计与用户首次/最后登录时间', async (t) => {
  const f = await fixture(t);
  const { api, db, account } = f;

  const operator = await account('ana_operator', 'operator');
  const admin = await account('ana_admin', 'admin');
  const student = await account('ana_student', 'student');
  const user = await account('ana_user', 'user');
  const neverLoggedIn = seedAccount(db, 'never_logged_in', 'user', '从未登录');

  await t.test('统计分析接口仅 admin 与 operator 可访问，其余角色与访客均被拒绝', async () => {
    assert.equal((await api('/api/admin/analytics')).status, 401);
    assert.equal((await api('/api/admin/analytics', { token: user.token })).status, 403);
    assert.equal((await api('/api/admin/analytics', { token: student.token })).status, 403);

    const adminOk = await api('/api/admin/analytics?range=30d', { token: admin.token });
    assert.equal(adminOk.status, 200);
    assert.equal(adminOk.data.range, '30d');
    assert.equal(adminOk.data.days, 30);
    assert.equal(adminOk.data.timezone, 'Asia/Shanghai');

    const ok = await api('/api/admin/analytics?range=30d', { token: operator.token });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.range, '30d');
    assert.equal(ok.data.days, 30);
    assert.equal(ok.data.timezone, 'Asia/Shanghai');

    const bad = await api('/api/admin/analytics?range=365d', { token: operator.token });
    assert.equal(bad.status, 422);
  });

  await t.test('用户管理返回首次登录与最后登录时间，再次登录仅推进最后登录时间', async () => {
    const listBefore = await api('/api/admin/users?search=never_logged_in', {
      token: operator.token,
    });
    assert.equal(listBefore.status, 200);
    const untouched = listBefore.data.users.find((u) => u.id === neverLoggedIn.id);
    assert.ok(untouched);
    assert.equal(untouched.first_login_at, null);
    assert.equal(untouched.last_login_at, null);

    // Backdate ana_user's first_login_at / last_login_at and re-login
    const earlier = Math.floor(Date.now() / 1000) - 7200;
    query(db, 'UPDATE users SET first_login_at=?, last_login_at=? WHERE id=?').run(
      earlier,
      earlier,
      user.id,
    );

    const relogin = await api('/api/login', {
      method: 'POST',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      },
      body: { username: user.username, password: PASSWORD },
    });
    assert.equal(relogin.status, 200);

    const detail = await api(`/api/admin/users/${user.id}`, { token: admin.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.user.first_login_at, earlier);
    assert.ok(detail.data.user.last_login_at >= earlier + 7000);

    const listed = await api(`/api/admin/users?search=${user.username}`, { token: admin.token });
    assert.equal(listed.status, 200);
    const listedUser = listed.data.users.find((u) => u.id === user.id);
    assert.equal(listedUser.first_login_at, earlier);
    assert.equal(listedUser.last_login_at, detail.data.user.last_login_at);
  });

  await t.test('UA 解析准确识别桌面、移动端、微信内置、原生客户端与爬虫', () => {
    assert.deepEqual(
      analyticsStore.parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1',
      ),
      { isBot: false, os: 'iOS', device_type: 'mobile', browser: 'Safari', client_type: 'web' },
    );
    assert.deepEqual(
      analyticsStore.parseUserAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.48',
      ),
      { isBot: false, os: 'Android', device_type: 'mobile', browser: '微信', client_type: 'web' },
    );
    assert.deepEqual(
      analyticsStore.parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
      ),
      { isBot: false, os: 'Windows', device_type: 'desktop', browser: 'Edge', client_type: 'web' },
    );
    assert.deepEqual(
      analyticsStore.parseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15',
        'ipad',
      ),
      { isBot: false, os: 'iPadOS', device_type: 'tablet', browser: 'Safari', client_type: 'web' },
    );
    assert.deepEqual(analyticsStore.parseUserAgent('Sytime/1.0 CFNetwork/1494 Darwin/23.4.0'), {
      isBot: false,
      os: 'iOS',
      device_type: 'mobile',
      browser: '原生 App',
      client_type: 'ios_app',
    });
    assert.deepEqual(analyticsStore.parseUserAgent('okhttp/4.12.0'), {
      isBot: false,
      os: 'Android',
      device_type: 'mobile',
      browser: '原生 App',
      client_type: 'android_app',
    });
    assert.equal(
      analyticsStore.parseUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)').isBot,
      true,
    );
  });

  await t.test('页面访问上报、DAU/WAU/MAU、访问时段、系统与热门页面汇总正确', async () => {
    // 1. Anonymous guest visits /recipe.html via macOS Chrome
    const guestRes = await f.app.request('http://localhost/api/analytics/visit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({ page: '/recipe.html' }),
    });
    assert.equal(guestRes.status, 200);
    const setCookie = guestRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /sytime_vid=[a-f0-9]{32}/);

    // 2. Admin page visits are ignored
    const adminIgnore = await api('/api/analytics/visit', {
      method: 'POST',
      token: operator.token,
      body: { page: '/admin.html' },
    });
    assert.equal(adminIgnore.status, 200);
    assert.equal(adminIgnore.data.ignored, true);

    // 3. Seed historical events across 20 days ago, 5 days ago, and specific Beijing hours
    const nowMs = Date.now();
    const today = analyticsStore.beijingDay(nowMs);
    const fiveDaysAgoMs = nowMs - 5 * 86_400_000;
    const twentyDaysAgoMs = nowMs - 20 * 86_400_000;

    // Seed specific Beijing hour (14:30 CST = 06:30 UTC) today
    const hour14Ms = Date.parse(`${today}T14:30:00+08:00`);
    analyticsStore.recordEvent(db, {
      visitorKey: `u:${student.id}`,
      userId: student.id,
      eventType: 'pageview',
      page: 'shops',
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      at: hour14Ms,
    });
    analyticsStore.recordEvent(db, {
      visitorKey: `u:${student.id}`,
      userId: student.id,
      eventType: 'pageview',
      page: 'shops',
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      at: hour14Ms + 60_000,
    });
    // Native iOS App user 5 days ago (counts in WAU & MAU, not DAU)
    analyticsStore.recordEvent(db, {
      visitorKey: 'v:ios_wau_visitor',
      userId: null,
      eventType: 'api',
      page: '',
      ua: 'Sytime/1.0 CFNetwork/1494 Darwin/23.4.0',
      at: fiveDaysAgoMs,
    });
    // Android visitor 20 days ago (counts in MAU, not WAU/DAU)
    analyticsStore.recordEvent(db, {
      visitorKey: 'v:android_mau_visitor',
      userId: null,
      eventType: 'pageview',
      page: 'wiki',
      ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
      at: twentyDaysAgoMs,
    });

    const report30 = (await api('/api/admin/analytics?range=30d', { token: operator.token })).data;
    assert.equal(report30.daily_trend.length, 30);
    assert.equal(report30.hourly_distribution.length, 24);

    // DAU <= WAU <= MAU
    assert.ok(report30.summary.dau >= 1);
    assert.ok(report30.summary.wau >= report30.summary.dau + 1);
    assert.ok(report30.summary.mau >= report30.summary.wau + 1);
    assert.equal(report30.summary.total_accounts, 5);
    assert.equal(report30.accounts.never_logged_in_count, 1);
    assert.equal(report30.accounts.logged_in_count, 4);

    // Hour 14 has at least the 2 shops visits
    assert.ok(report30.hourly_distribution[14].visits >= 2);
    assert.ok(report30.hourly_distribution[14].active_visitors >= 1);

    // Breakdowns contain expected OS & client categories
    const osNames = report30.breakdowns.os.map((r) => r.name);
    assert.ok(osNames.includes('macOS'));
    assert.ok(osNames.includes('Windows'));
    assert.ok(osNames.includes('iOS'));
    assert.ok(osNames.includes('Android'));

    const clientKeys = report30.breakdowns.client.map((r) => r.key);
    assert.ok(clientKeys.includes('web'));
    assert.ok(clientKeys.includes('ios_app'));

    // Top pages includes shops, recipe, wiki (never admin)
    const pages = report30.top_pages.map((p) => p.page);
    assert.ok(pages.includes('shops'));
    assert.ok(pages.includes('recipe'));
    assert.ok(pages.includes('wiki'));
    assert.ok(!pages.includes('admin'));

    // 7d range returns 7 daily points and excludes 20-day-old wiki visit from top_pages
    const report7 = (await api('/api/admin/analytics?range=7d', { token: operator.token })).data;
    assert.equal(report7.daily_trend.length, 7);
    assert.ok(!report7.top_pages.some((p) => p.page === 'wiki'));

    // 90d range returns 90 daily points
    const report90 = (await api('/api/admin/analytics?range=90d', { token: operator.token })).data;
    assert.equal(report90.daily_trend.length, 90);
  });

  await t.test('年级与班级解析及统计口径准确，区分学生与非学生账号并支持周期活跃筛选', async () => {
    assert.equal(analyticsStore.extractGrade('高一（1）班'), '高一');
    assert.equal(analyticsStore.extractGrade('高1(2)班'), '高一');
    assert.equal(analyticsStore.extractGrade('高二(12)班'), '高二');
    assert.equal(analyticsStore.extractGrade('高三3班'), '高三');
    assert.equal(analyticsStore.extractGrade('伟长初一(2)班'), '初一');
    assert.equal(analyticsStore.extractGrade('伟长1班'), '伟长');
    assert.equal(analyticsStore.extractGrade('少预2班'), '少预');
    assert.equal(analyticsStore.extractGrade('2025级(4)班'), '2025级');
    assert.equal(analyticsStore.extractGrade('24级3班'), '2024级');
    assert.equal(analyticsStore.extractGrade('2026届1班'), '2026届');
    assert.equal(analyticsStore.extractGrade('Grade 10 Class 1'), '高一');
    assert.equal(analyticsStore.extractGrade('道山实验班'), '其他');
    assert.equal(analyticsStore.extractGrade(''), '未提供');
    assert.equal(analyticsStore.extractGrade(null), '未提供');

    // Assign classes to existing student and create additional students across grades/classes
    query(db, 'UPDATE users SET class_name=? WHERE id=?').run('高一（1）班', student.id);
    const s2 = await account('ana_s2', 'student');
    query(db, 'UPDATE users SET class_name=? WHERE id=?').run('高一(1)班', s2.id);
    const s3 = await account('ana_s3', 'student');
    query(db, 'UPDATE users SET class_name=? WHERE id=?').run('高二(3)班', s3.id);
    const s4 = seedAccount(db, 'ana_s4', 'student', '少预同学');
    query(db, 'UPDATE users SET class_name=? WHERE id=?').run('少预1班', s4.id);
    const s5 = seedAccount(db, 'ana_s5', 'student', '未同步班级同学');
    query(db, 'UPDATE users SET class_name=? WHERE id=?').run('', s5.id);

    // Record a 20-day-old pageview for s4 (counts in 30d active, not 7d active)
    const twentyDaysAgoMs = Date.now() - 20 * 86_400_000;
    analyticsStore.recordEvent(db, {
      visitorKey: `u:${s4.id}`,
      userId: s4.id,
      eventType: 'pageview',
      page: 'map',
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
      at: twentyDaysAgoMs,
    });

    const report30 = (await api('/api/admin/analytics?range=30d', { token: operator.token })).data;
    const d30 = report30.demographics;
    assert.equal(d30.student_accounts, 5);
    assert.equal(d30.classed_accounts, 4);
    assert.equal(d30.unclassed_accounts, 1);
    assert.equal(d30.grade_count, 3); // 高一, 高二, 少预
    assert.equal(d30.class_count, 3); // 高一(1)班, 高二(3)班, 少预1班
    assert.equal(d30.active_students_in_range, 4); // student, s2, s3, s4

    // Full-width and half-width 高一(1)班 merged into one class bucket with 2 accounts
    const classG1C1 = d30.by_class.find((c) => c.name === '高一(1)班');
    assert.ok(classG1C1);
    assert.equal(classG1C1.grade, '高一');
    assert.equal(classG1C1.accounts, 2);
    assert.equal(classG1C1.active_users, 2);
    assert.equal(classG1C1.share, 40);

    const gradeG1 = d30.by_grade.find((g) => g.name === '高一');
    assert.ok(gradeG1);
    assert.equal(gradeG1.accounts, 2);
    assert.equal(gradeG1.share, 40);

    const unprovided = d30.by_class.find((c) => c.name === '未提供');
    assert.ok(unprovided);
    assert.equal(unprovided.grade, '未提供');
    assert.equal(unprovided.accounts, 1);
    assert.equal(unprovided.active_users, 0);

    // 7d report excludes s4's 20-day-old activity
    const report7 = (await api('/api/admin/analytics?range=7d', { token: operator.token })).data;
    const shaoyu7 = report7.demographics.by_grade.find((g) => g.name === '少预');
    assert.ok(shaoyu7);
    assert.equal(shaoyu7.accounts, 1);
    assert.equal(shaoyu7.active_users, 0);
    assert.equal(report7.demographics.active_students_in_range, 3);
  });
});
