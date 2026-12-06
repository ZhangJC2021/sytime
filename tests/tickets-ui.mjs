import fs from 'node:fs';
import path from 'node:path';
import { browserFixture } from './helpers/browser-v2.mjs';

const f = await browserFixture('sytime-tickets-ui-');
const screenshotDir = process.env.TICKET_SHOTS_DIR || '';
if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

try {
  const adminA = await f.account('tkt_admin_a', 'admin');
  const adminB = await f.account('tkt_admin_b', 'admin');
  const student = await f.account('tkt_student', 'student');

  // 1. Student creates a Markdown ticket from /settings.html#tickets, tests toolbar & live preview, and navigates to its dedicated page
  const studentCtx = await f.context(student, { width: 1280, theme: 'light' });
  await studentCtx.page.goto(f.site.base + '/settings.html#tickets');
  await studentCtx.page.locator('#ticketTitle').fill('校园地图北门标注有误');
  await studentCtx.page.locator('#ticketCategory').selectOption('content');

  // Test Markdown formatting toolbar button inserts syntax
  await studentCtx.page.locator('#ticketForm [data-md-action="bold"]').click();
  f.check(
    (await studentCtx.page.locator('#ticketContent').inputValue()).includes('**加粗文字**'),
    'markdown toolbar bold action inserts bold syntax',
  );

  const ticketMarkdown = [
    '## 问题描述',
    '',
    '北门附近新建的 **自行车棚** 在[校园地图](/map)上还没有标注，`north_gate` 节点缺失。',
    '',
    '- [ ] 补充北门自行车棚坐标',
    '- [x] 已现场核实位置',
    '',
    '```json',
    '{"gate": "north", "bikes": true}',
    '```',
    '',
    '| 区域 | 状态 |',
    '| --- | --- |',
    '| 北门车棚 | 待补充 |',
    '',
    '[危险链接](javascript:alert(1)) <script>window.__xss=1</script>',
  ].join('\n');
  await studentCtx.page.locator('#ticketContent').fill(ticketMarkdown);

  // Switch to Preview tab in new ticket composer and audit rendered output + XSS safety
  await studentCtx.page.locator('#ticketForm').getByRole('tab', { name: '预览' }).click();
  await studentCtx.page.waitForSelector('#ticketForm [data-markdown-preview] strong');
  f.check(
    (await studentCtx.page.locator('#ticketForm [data-markdown-preview] table').count()) === 1,
    'new ticket preview renders GFM table',
  );
  f.check(
    (await studentCtx.page.locator('#ticketForm [data-markdown-preview] a[href^="javascript:"]').count()) ===
      0,
    'new ticket preview blocks javascript: URLs',
  );
  f.check(
    (await studentCtx.page.evaluate(() => Boolean(window.__xss))) === false,
    'new ticket preview escapes raw script tags',
  );
  await f.audit(studentCtx.page, 'settings ticket markdown preview desktop light');

  if (screenshotDir) {
    await studentCtx.page.screenshot({
      path: path.join(screenshotDir, 'settings-ticket-preview-1280-light.png'),
      fullPage: true,
    });
  }

  // Submit directly while preview is active
  await studentCtx.page.locator('#ticketSubmit').click();
  await studentCtx.page.waitForSelector('#myTicketList article');
  const cardExcerpt = (await studentCtx.page.locator('#myTicketList .ticket-card__excerpt').first().textContent()) || '';
  f.check(
    cardExcerpt.includes('问题描述') && cardExcerpt.includes('自行车棚') && !cardExcerpt.includes('##') && !cardExcerpt.includes('**'),
    'settings ticket card excerpt strips markdown syntax',
  );
  await f.audit(studentCtx.page, 'settings tickets list desktop light');

  const ticketLink = studentCtx.page.locator('#myTicketList article a.ticket-card__link').first();
  const href = await ticketLink.getAttribute('href');
  f.check(
    href && /^\/ticket(?:\.html)?\?id=/.test(href),
    'settings ticket links to dedicated page',
  );
  await ticketLink.click();
  await studentCtx.page.waitForURL(/\/ticket(?:\.html)?\?id=/);
  await studentCtx.page.waitForSelector('[data-ticket-opening]');
  const ticketUrl = studentCtx.page.url();
  f.check(
    (await studentCtx.page.locator('h1.ticket-header__title').textContent()).includes(
      '校园地图北门标注有误',
    ),
    'dedicated ticket page displays title',
  );
  f.check(
    (await studentCtx.page.locator('[data-ticket-opening] .ticket-md h3').textContent())?.includes(
      '问题描述',
    ),
    'opening ticket body renders markdown headings',
  );
  f.check(
    (await studentCtx.page.locator('[data-ticket-opening] .ticket-md__codeblock pre code').count()) ===
      1,
    'opening ticket body renders fenced code block with copy header',
  );
  f.check(
    (await studentCtx.page.locator('[data-ticket-opening] .ticket-md input[type="checkbox"]').count()) ===
      2,
    'opening ticket body renders GFM task list checkboxes',
  );
  f.check(
    (await studentCtx.page.locator('[data-ticket-opening] .ticket-md table').count()) === 1,
    'opening ticket body renders GFM table',
  );
  f.check(
    (await studentCtx.page.locator('[data-ticket-opening] a[href^="javascript:"]').count()) === 0,
    'opening ticket body blocks javascript: links',
  );
  await studentCtx.ctx.close();

  // 2. Admin A views /admin.html#tickets list view, filters, claims & opens the dedicated page
  const adminACtx = await f.context(adminA, { width: 1280, theme: 'light' });
  await adminACtx.page.goto(f.site.base + '/admin.html#tickets');
  await adminACtx.page.waitForSelector('table.admin-tickets__table tbody tr');
  const adminSnippet =
    (await adminACtx.page.locator('table.admin-tickets__table .ticket-row__snippet').first().textContent()) ||
    '';
  f.check(
    adminSnippet.includes('问题描述') && !adminSnippet.includes('##') && !adminSnippet.includes('**'),
    'admin list snippet strips markdown syntax',
  );
  if (screenshotDir) {
    await adminACtx.page.screenshot({
      path: path.join(screenshotDir, 'admin-tickets-list-1280-light.png'),
      fullPage: true,
    });
  }
  await f.audit(adminACtx.page, 'admin tickets list 1280 light');

  // Claim from list row
  await adminACtx.page
    .locator('table.admin-tickets__table tbody tr')
    .first()
    .getByRole('button', { name: '认领' })
    .click();
  await adminACtx.page.waitForFunction(() => {
    const txt = document.querySelector('table.admin-tickets__table tbody tr')?.textContent || '';
    return txt.includes('tkt_admin_a') || txt.includes('测试min_a');
  });

  // Enter dedicated ticket page
  await adminACtx.page.locator('table.admin-tickets__table tbody tr a.ticket-row__title').first().click();
  await adminACtx.page.waitForURL(/\/ticket(?:\.html)?\?id=/);
  await adminACtx.page.waitForSelector('[data-ticket-opening]');

  // Assign Admin B to collaborate
  await adminACtx.page.getByRole('button', { name: '指派 / 管理协办人员' }).click();
  await adminACtx.page
    .locator('.ticket-assignee-picker button', { hasText: /tkt_admin_b|测试min_b/ })
    .click();
  await adminACtx.page.waitForFunction(
    () => document.querySelectorAll('.ticket-assignee-list .ticket-assignee-item').length === 2,
  );

  // Set priority to high
  await adminACtx.page.locator('#ticketDetailPriority').selectOption('high');
  await adminACtx.page.waitForSelector('.ticket-priority--high');

  // Add staff-only Markdown internal note with preview check
  await adminACtx.page.getByRole('tab', { name: '内部备注' }).click();
  await adminACtx.page
    .locator('.ticket-composer__textarea')
    .fill('内部同步：请 **adminB** 帮忙核对一下 `CampusPlaces.json` 的北门 CAD 坐标。');
  await adminACtx.page.locator('.ticket-composer').getByRole('tab', { name: '预览' }).click();
  await adminACtx.page.waitForSelector('.ticket-composer [data-markdown-preview] code');
  await f.audit(adminACtx.page, 'ticket detail internal note preview 1280 light');
  await adminACtx.page.getByRole('button', { name: '添加内部备注' }).click();
  await adminACtx.page.waitForSelector('[data-message-kind="internal_note"] .ticket-md code');

  // Quote reply from opening post -> populates blockquote into public reply composer
  await adminACtx.page.getByRole('tab', { name: '公开回复' }).click();
  await adminACtx.page.locator('[data-ticket-opening] .ticket-post__quote-btn').click();
  const quotedDraft = await adminACtx.page.locator('.ticket-composer__textarea').inputValue();
  f.check(quotedDraft.startsWith('> ## 问题描述'), 'quote button populates markdown blockquote');

  // Send Markdown public reply -> auto transitions to 处理中
  await adminACtx.page
    .locator('.ticket-composer__textarea')
    .fill('> 北门附近新建的自行车棚\n\n感谢反馈！我们已经在核对具体位置：\n1. 核实北门测绘坐标\n2. 更新到[校园地图](/map)');
  await adminACtx.page.getByRole('button', { name: '发送回复' }).click();
  await adminACtx.page.waitForSelector('[data-message-kind="reply"] .ticket-md blockquote');
  f.check(
    (await adminACtx.page.locator('.ticket-header .ticket-status').textContent()).includes('处理中'),
    'first staff reply advances ticket status to 处理中',
  );
  if (screenshotDir) {
    await adminACtx.page.screenshot({
      path: path.join(screenshotDir, 'ticket-detail-staff-1280-light.png'),
      fullPage: true,
    });
  }
  await f.audit(adminACtx.page, 'ticket detail staff 1280 light');
  await adminACtx.ctx.close();

  // 3. Admin B opens the same ticket in dark mode: sees internal note + Admin A's reply, tests quoting internal note stays internal, then replies & marks resolved
  const adminBCtx = await f.context(adminB, { width: 1280, theme: 'dark' });
  await adminBCtx.page.goto(ticketUrl);
  await adminBCtx.page.waitForSelector('[data-message-kind="internal_note"]');
  await adminBCtx.page.locator('[data-message-kind="internal_note"] .ticket-post__quote-btn').click();
  f.check(
    (await adminBCtx.page.getByRole('tab', { name: '内部备注' }).getAttribute('aria-selected')) === 'true',
    'quoting an internal note automatically switches composer to internal note mode',
  );
  await adminBCtx.page.getByRole('tab', { name: '公开回复' }).click();
  await f.audit(adminBCtx.page, 'ticket detail staff 1280 dark');
  if (screenshotDir) {
    await adminBCtx.page.screenshot({
      path: path.join(screenshotDir, 'ticket-detail-staff-1280-dark.png'),
      fullPage: true,
    });
  }
  await adminBCtx.page
    .locator('.ticket-composer__textarea')
    .fill('地图数据已补充完成，已同步上线，请刷新**校园地图**查看！');
  await adminBCtx.page.getByRole('button', { name: '回复并标记已解决' }).click();
  await adminBCtx.page.waitForFunction(() =>
    document.querySelector('.ticket-header .ticket-status')?.textContent?.includes('已解决'),
  );
  await adminBCtx.ctx.close();

  // 4. Student opens the ticket on mobile (390px): verifies internal note is hidden, sees both admins' replies, reopens and follows up
  const mobileStudent = await f.context(student, { width: 390, theme: 'light' });
  await mobileStudent.page.goto(ticketUrl);
  await mobileStudent.page.waitForSelector('[data-ticket-closed-banner]');
  f.check(
    (await mobileStudent.page.locator('[data-message-kind="internal_note"]').count()) === 0,
    'internal notes are strictly hidden from submitter',
  );
  f.check(
    (await mobileStudent.page.locator('[data-message-kind="reply"]').count()) === 2,
    'submitter sees replies from both collaborating admins',
  );
  if (screenshotDir) {
    await mobileStudent.page.screenshot({
      path: path.join(screenshotDir, 'ticket-detail-user-390-light.png'),
      fullPage: true,
    });
  }
  await f.audit(mobileStudent.page, 'ticket detail submitter 390 light');

  // Reopen & reply as submitter
  await mobileStudent.page.getByRole('button', { name: '重新打开工单' }).click();
  await mobileStudent.page.waitForSelector('.ticket-composer__textarea');
  await mobileStudent.page.locator('.ticket-composer__textarea').fill('刚看了下已经看到啦，谢谢两位！');
  await mobileStudent.page.getByRole('button', { name: '回复并标记已解决' }).click();
  await mobileStudent.page.waitForSelector('[data-ticket-closed-banner]');
  await mobileStudent.ctx.close();

  // 5. Mobile Admin List view responsiveness & accessibility
  const mobileAdmin = await f.context(adminA, { width: 390, theme: 'dark' });
  await mobileAdmin.page.goto(f.site.base + '/admin.html#tickets');
  await mobileAdmin.page.getByRole('tab', { name: /全部/ }).click();
  await mobileAdmin.page.waitForSelector('table.admin-tickets__table tbody tr');
  if (screenshotDir) {
    await mobileAdmin.page.screenshot({
      path: path.join(screenshotDir, 'admin-tickets-list-390-dark.png'),
      fullPage: true,
    });
  }
  await f.audit(mobileAdmin.page, 'admin tickets list 390 dark');
  await mobileAdmin.ctx.close();

  console.log(`${f.checks} ticket UI & accessibility checks passed.`);
} finally {
  await f.close();
}
