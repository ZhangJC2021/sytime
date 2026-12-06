import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import database from './helpers/database.cjs';
import { browserFixture, PASSWORD } from './helpers/browser-v2.mjs';
const f = await browserFixture('accounts-ui-v2-');
const output = path.join(f.site.root, 'output/playwright/accounts-v2');
fs.mkdirSync(output, { recursive: true });
try {
  const operator = await f.account('ui_operator', 'operator'),
    admin = await f.account('ui_admin', 'admin'),
    user = await f.account('ui_user'),
    studentA = await f.account('ui_student_a', 'student'),
    studentB = await f.account('ui_student_b', 'student');
  {
    const db = new database.DatabaseSync(path.join(f.site.directory, 'data.db'));
    try {
      db.prepare('UPDATE users SET class_name=? WHERE id=?').run('高一(1)班', studentA.user.id);
      db.prepare('UPDATE users SET class_name=? WHERE id=?').run('高二(3)班', studentB.user.id);
    } finally {
      db.close();
    }
  }
  const auditTitle = await f.site.api('/api/admin/titles', {
    method: 'POST', token: operator.token, body: { name: '审计展示头衔', hue: 'teal' },
  });
  assert.equal(auditTitle.status, 201);
  for (let index = 0; index < 21; index++) {
    assert.equal((await f.site.api(`/api/admin/titles/${auditTitle.data.title.id}`, {
      method: 'PUT', token: operator.token,
      body: { description: `第 ${index + 1} 次调整：` + '较长的变更说明'.repeat(4) },
    })).status, 200);
  }
  const request = await f.site.api('/api/user/nickname', {
    method: 'PUT',
    token: user.token,
    body: { nickname: 'campus_ui' },
  });
  assert.equal(request.status, 202);
  for (const [width, theme] of [
    [1280, 'light'],
    [390, 'light'],
    [1280, 'dark'],
    [390, 'dark'],
  ]) {
    const { ctx, page } = await f.context(null, { width, theme });
    await page.goto(f.site.base + '/login');
    f.check(await page.getByRole('button', { name: '通过社盟账号登录', exact: true }).isVisible(), 'SSO login is visible');
    f.check((await page.locator('#loginForm,input[name=username],input[name=password]').count()) === 0, 'login selection has no credential inputs');
    f.check((await page.getByRole('link', { name: '立即注册', exact: true }).count()) === 0, 'registration entry removed');
    await page.locator('#loginConsent').check();
    await page.getByRole('link', { name: '使用账号密码登录', exact: true }).click();
    f.check((await page.locator('.password-checks').count()) === 0, 'login has no strength checks');
    await page.locator('#password').fill(PASSWORD);
    await f.audit(page, 'login ' + width + theme);
    await page.locator('#username').fill(operator.username);
    await page.locator('#loginConsent').check();
    await page.locator('#submitBtn').click();
    await page.waitForURL(f.site.base + '/');
    f.check(
      (await page.evaluate(() => localStorage.getItem('token'))) === 'session',
      'JWT is not stored in localStorage',
    );
    const cookies = await ctx.cookies();
    f.check(
      cookies.some((c) => c.name === 'sytime_session' && c.httpOnly && c.sameSite === 'Lax'),
      'HttpOnly SameSite session',
    );
    await page.goto(f.site.base + '/admin');
    await page.locator('.admin-welcome').waitFor();
    await f.audit(page, 'admin overview ' + width + theme);
    await page.screenshot({
      path: path.join(output, `admin-${width}-${theme}.png`),
      fullPage: true,
    });
    for (const panel of [
      '审核中心',
      '用户管理',
      '工单处理',
      '站点内容',
      '头衔管理',
      '统计分析',
      '操作记录',
    ]) {
      await page.getByRole('button', { name: panel, exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.loading'));
      await page.waitForTimeout(100);
      if (panel === '用户管理') {
        await page.getByRole('columnheader', { name: '首次登录', exact: true }).waitFor();
        await page.getByRole('columnheader', { name: '最后登录', exact: true }).waitFor();
        f.check(
          (await page.locator('.admin-table tbody .admin-time').count()) >= 2,
          'users table displays formatted first and last login timestamps',
        );
      }
      if (panel === '统计分析') {
        await page.getByRole('heading', { name: '运营统计分析', exact: true }).waitFor();
        const iconHref = await page
          .getByRole('button', { name: '统计分析', exact: true })
          .locator('svg use')
          .getAttribute('href');
        f.check(
          Boolean(iconHref && /^\/img\/icons\.svg\?v=[a-f0-9]+#i-bar-chart$/.test(iconHref)),
          'analytics nav icon uses versioned sprite href',
        );
        if (iconHref) {
          const spriteRes = await page.request.get(f.site.base + iconHref.split('#')[0]);
          const spriteText = await spriteRes.text();
          f.check(
            spriteRes.status() === 200 && spriteText.includes('id="i-bar-chart"'),
            'versioned icons sprite serves i-bar-chart symbol',
          );
        }
        await page.getByText('今日活跃 (DAU)', { exact: true }).waitFor();
        await page.getByText('近 30 日活跃 (MAU)', { exact: true }).waitFor();
        await page.getByRole('heading', { name: '访问时段分布（0–23 时）', exact: true }).waitFor();
        await page.getByRole('heading', { name: '系统与终端分布', exact: true }).waitFor();
        await page.getByRole('heading', { name: '年级与班级分布', exact: true }).waitFor();
        await page.getByText('高一(1)班', { exact: true }).first().waitFor();
        await page.getByRole('combobox', { name: '按年级筛选班级', exact: true }).selectOption('高二');
        await page.getByText('高二(3)班', { exact: true }).first().waitFor();
        await page.getByRole('combobox', { name: '按年级筛选班级', exact: true }).selectOption('');
        await page.getByText(/查看全部班级明细表/).click();
        await page.getByRole('columnheader', { name: '所属年级', exact: true }).waitFor();
        await page.getByRole('tab', { name: '按周期活跃', exact: true }).click();
        await page.getByRole('tab', { name: '按注册人数', exact: true }).click();
        await page.getByRole('tab', { name: '近 7 天', exact: true }).click();
        await page.getByRole('heading', { name: '活跃趋势（近 7 天）', exact: true }).waitFor();
        await page.getByRole('tab', { name: '近 30 天', exact: true }).click();
        await page.getByRole('heading', { name: '活跃趋势（近 30 天）', exact: true }).waitFor();
        await page.screenshot({
          path: path.join(output, `analytics-${width}-${theme}.png`),
          fullPage: true,
        });
      }
      if (panel === '操作记录') {
        await page.getByRole('cell', { name: /修改头衔$/ }).first().waitFor();
        f.check((await page.getByRole('cell', { name: 'session.created', exact: true }).count()) === 0, 'daily login is excluded from audit');
        f.check((await page.locator('.admin-table tbody tr').count()) === 20, 'audit first page is bounded');
        await page.getByRole('button', { name: '下一页', exact: true }).click();
        await page.getByRole('cell', { name: /创建头衔$/ }).waitFor();
        await page.getByRole('combobox', { name: '记录分类', exact: true }).selectOption('accounts');
        await page.getByText('暂无操作记录', { exact: true }).waitFor();
        await page.getByRole('combobox', { name: '记录分类', exact: true }).selectOption('titles');
        await page.getByRole('cell', { name: /修改头衔$/ }).first().waitFor();
        f.check((await page.locator('.admin-table tbody tr').count()) === 20, 'changing audit category resets pagination');
        await page.getByRole('button', { name: '刷新', exact: true }).last().click();
        await page.getByRole('cell', { name: /修改头衔$/ }).first().waitFor();
        f.check(await page.locator('.admin-audit__detail').first().isVisible(), 'audit details remain visible');
        if (width < 700) f.check(await page.locator('.admin-audit .admin-table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'mobile audit needs no horizontal scrolling');
        await page.screenshot({ path: path.join(output, `audit-${width}-${theme}.png`), fullPage: true });
      }
      await f.audit(page, panel + width + theme);
    }
    await page.getByRole('button', { name: '审核中心', exact: true }).click();
    await page.getByRole('button', { name: '查看详情', exact: true }).first().waitFor();
    f.check(
      await page.locator('.review-item').first().getByText('ui_user', { exact: false }).first().isVisible(),
      'review list shows applicant display name',
    );
    f.check(
      await page.locator('.review-item').first().getByText('campus_ui', { exact: false }).isVisible(),
      'review list shows submitted content preview',
    );
    await page.screenshot({
      path: path.join(output, `reviews-${width}-${theme}.png`),
      fullPage: true,
    });
    await page.getByRole('button', { name: '查看详情', exact: true }).first().click();
    await page.locator('#reviewDetail .admin-detail').waitFor();
    await page.screenshot({
      path: path.join(output, `review-detail-${width}-${theme}.png`),
    });
    await f.audit(page, 'review dialog ' + width + theme);
    await page.keyboard.press('Escape');
    f.check((await page.locator('#reviewDetail').count()) === 0, 'Escape closes review details');
    await ctx.close();
  }
  const { ctx, page } = await f.context(operator, { cookie: true });
  await page.goto(f.site.base + '/admin#reviews');
  await page.getByRole('button', { name: /昵称/ }).click();
  f.check(
    (await page.getByRole('button', { name: /昵称/ }).getAttribute('aria-pressed')) === 'true',
    'scope chip activates selected review kind',
  );
  await page.getByRole('button', { name: '查看详情', exact: true }).click();
  await page.locator('#reviewDetail .admin-detail').waitFor();
  await page.getByRole('button', { name: '审核通过', exact: true }).click();
  f.check(
    await page.locator('.dialog--confirm').getByText('campus_ui', { exact: false }).isVisible(),
    'approval confirmation displays submitted content',
  );
  f.check(
    await page.locator('.dialog--confirm').getByText('ui_user', { exact: false }).first().isVisible(),
    'approval confirmation displays applicant name',
  );
  await page.locator('.dialog--confirm button[type=submit]').click();
  await page.waitForFunction(() => !document.querySelector('#reviewDetail'));
  f.check(
    (await f.site.api('/api/users/' + user.user.id + '/profile')).data.user.nickname ===
      'campus_ui',
    'approval publishes nickname',
  );
  await page.getByRole('tab', { name: /已通过/ }).click();
  await page.locator('.review-item').first().waitFor();
  f.check(
    await page
      .locator('.review-item')
      .first()
      .locator('.review-item__title')
      .getByText('campus_ui', { exact: true })
      .isVisible(),
    'approved list item still displays submitted content',
  );
  f.check(
    await page.locator('.review-item').first().getByText('ui_operator', { exact: false }).first().isVisible(),
    'approved list item displays reviewer name',
  );
  await page.getByRole('button', { name: '查看详情', exact: true }).first().click();
  await page.locator('#reviewDetail .admin-detail').waitFor();
  f.check(
    await page.locator('#reviewDetail').getByText('campus_ui', { exact: false }).first().isVisible(),
    'approved detail dialog displays submitted content',
  );
  f.check(
    await page.locator('#reviewDetail').getByText('ui_operator', { exact: false }).first().isVisible(),
    'approved detail dialog displays reviewer name',
  );
  await page.screenshot({ path: path.join(output, 'review-approved-detail.png') });
  await f.audit(page, 'approved review detail');
  await page.keyboard.press('Escape');
  await ctx.close();
  const regular = await f.context(user, { cookie: true, width: 390 });
  await regular.page.goto(f.site.base + '/profile');
  await regular.page.locator('#submissionsNav').click();
  await regular.page.getByRole('heading', { name: '我的申请', exact: true }).waitFor();
  const approvedPill = regular.page
    .locator('.review-item .review-status')
    .getByText('已通过', { exact: true });
  await approvedPill.waitFor();
  f.check(await approvedPill.isVisible(), 'owner sees approved history in dedicated submissions tab');
  await regular.page.getByRole('button', { name: /查看详情/ }).first().click();
  await regular.page.locator('#submissionDetail').waitFor();
  await f.audit(regular.page, 'profile submission detail dialog');
  await regular.page.keyboard.press('Escape');
  await f.audit(regular.page, 'profile applications');
  f.check((await regular.page.locator('a[href="/student_verify.html"]').count()) === 0, 'student verification links removed');
  await regular.page.goto(f.site.base + '/admin');
  await regular.page.getByText('暂无权限访问管理后台', { exact: true }).waitFor();
  f.check(
    await regular.page.getByText('暂无权限访问管理后台', { exact: true }).isVisible(),
    'user cannot open admin',
  );
  await regular.ctx.close();
  const staff = await f.context(admin, { cookie: true });
  await staff.page.goto(f.site.base + '/admin#audit');
  await staff.page.getByRole('heading', { name: '工作概览', exact: true }).waitFor();
  f.check((await staff.page.getByRole('button', { name: '操作记录', exact: true }).count()) === 0, 'admin has no audit navigation');
  f.check((await staff.page.getByRole('button', { name: '统计分析', exact: true }).count()) === 1, 'admin has analytics navigation');
  await staff.page.goto(f.site.base + '/admin#analytics');
  await staff.page.getByRole('heading', { name: '运营统计分析', exact: true }).waitFor();
  f.check(
    await staff.page.getByRole('heading', { name: '运营统计分析', exact: true }).isVisible(),
    'admin can access analytics panel via direct hash',
  );
  await staff.page.goto(f.site.base + '/admin');
  await staff.page.getByRole('heading', { name: '工作概览', exact: true }).waitFor();
  await staff.page.getByRole('button', { name: /今日已处理/ }).click();
  await staff.page.getByRole('heading', { name: '审核中心', exact: true }).waitFor();
  await staff.page.goto(f.site.base + '/admin#users');
  await staff.page.getByPlaceholder('真实姓名、昵称、拾光号或 UID').fill('ui_operator');
  await staff.page.getByText('没有匹配的账号', { exact: true }).waitFor();
  f.check(
    (await staff.page.getByText('@ui_operator', { exact: false }).count()) === 0,
    'admin cannot see operator in user management',
  );
  await staff.ctx.close();
  const banned = await f.site.api('/api/admin/users/ban', {
    method: 'PUT',
    token: operator.token,
    body: { userId: user.user.id, ban_reason: '浏览器申诉测试', allow_appeal: false },
  });
  assert.equal(banned.status, 200);
  const ban = await f.context(null);
  await ban.page.goto(f.site.base + '/login');
  await ban.page.locator('#loginConsent').check();
  await ban.page.getByRole('link', { name: '使用账号密码登录', exact: true }).click();
  await ban.page.locator('#username').fill(user.username);
  await ban.page.locator('#password').fill(PASSWORD);
  await ban.page.locator('#loginConsent').check();
  await ban.page.locator('#submitBtn').click();
  await ban.page.getByText('账号已被封禁', { exact: true }).waitFor();
  f.check(!(await ban.page.locator('#appealBox').isVisible()), 'disabled appeal hidden');
  await ban.ctx.close();
  console.log(
    `${f.checks} account/admin browser checks passed; keyboard, private approval, cookies, 390/1280px light/dark, axe and overflow.`,
  );
} finally {
  await f.close();
}
