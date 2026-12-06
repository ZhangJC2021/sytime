/* 用户主页、头像入口、拾光号、昵称与统一账号管理入口。 */
import assert from 'node:assert/strict';
import path from 'node:path';
import database from './helpers/database.cjs';
import { browserFixture } from './helpers/browser-v2.mjs';
const f = await browserFixture('szzx-user-ui-v2-');
try {
  const operator = await f.account('profile_operator', 'operator');
  const user = await f.account('profile_user', 'student');
  const nickname = '校园同学';
  const signature = '个人签名经审核后展示';
  for (const [field, value] of [
    ['nickname', nickname],
    ['signature', signature],
  ]) {
    const request = await f.site.api('/api/user/' + field, {
      method: 'PUT',
      token: user.token,
      body: { [field]: value },
    });
    assert.equal(request.status, 202);
    assert.equal(
      (
        await f.site.api(`/api/admin/reviews/${request.data.id}/decision`, {
          method: 'POST',
          token: operator.token,
          body: { decision: 'approve' },
        })
      ).status,
      200,
    );
  }
  for (const [width, theme] of [
    [360, 'light'],
    [1280, 'dark'],
  ]) {
    const other = await f.context(operator, { width, theme });
    // Legacy /user.html?id=... redirects to /user/@username
    await other.page.goto(f.site.base + `/user.html?id=${user.user.id}`, {
      waitUntil: 'networkidle',
    });
    f.check(
      new URL(other.page.url()).pathname === `/user/@${user.username}`,
      'legacy user.html redirects to /user/@username',
    );
    f.check(
      (await other.page.locator('#heroUsername').innerText()) === user.username,
      'public heading uses username',
    );
    f.check(
      (await other.page.locator('.profile-hero__id').innerText()) === `@${user.username}`,
      'handle is displayed with @ prefix',
    );
    f.check(
      (await other.page.locator('#heroNickname').innerText()) === nickname,
      'approved nickname',
    );
    f.check(
      (await other.page.locator('#heroSignature').innerText()) === signature,
      'approved signature',
    );
    f.check(await other.page.locator('#manageNav').isVisible(), 'staff management entry');
    await other.page.locator('[data-panel=titles]').click();
    f.check((await other.page.locator('#wearSubmit').count()) === 0, 'other titles read only');
    await other.page.locator('[data-panel=manage]').click();
    f.check(
      (await other.page.getByRole('link', { name: '前往用户管理' }).getAttribute('href')) ===
        '/admin#users',
      'unified account management',
    );
    await f.audit(other.page, 'user profile ' + width + theme);
    await other.ctx.close();
    const guest = await f.context(null, { width, theme });
    await guest.page.goto(f.site.base + `/user/@${user.username}`, {
      waitUntil: 'networkidle',
    });
    f.check(
      !(await guest.page.locator('#manageNav').isVisible()),
      'anonymous profile is read only',
    );
    await f.audit(guest.page, 'anonymous profile ' + width + theme);
    await guest.ctx.close();
  }
  const self = await f.context(user);
  await self.page.goto(f.site.base + `/user/@${user.username}`);
  await self.page.waitForURL('**/profile');
  f.check(true, 'own public profile redirects to personal centre');
  for (const panel of ['home', 'favorites', 'titles', 'submissions']) {
    await self.page.locator(`[data-panel=${panel}]`).click();
    await self.page.waitForTimeout(100);
    await f.audit(self.page, 'profile ' + panel);
  }
  await self.ctx.close();
  await f.site.api('/api/user/settings', {
    token: user.token,
    method: 'PUT',
    body: { show_role: 0 },
  });
  const hidden = await f.context(operator);
  await hidden.page.goto(f.site.base + `/user/@${user.username}`, {
    waitUntil: 'networkidle',
  });
  f.check(
    (await hidden.page.locator('#heroRole').innerText()).trim() === '',
    'role privacy setting',
  );
  await hidden.ctx.close();

  // Empty nickname/signature placeholders on own profile & click-to-edit 拾光号 for SSO students
  const blankLocal = await f.account('blank_local', 'student');
  const db = new database.DatabaseSync(path.join(f.site.directory, 'data.db'));
  try {
    db.prepare('UPDATE users SET nickname = NULL, signature = NULL WHERE id = ?').run(
      blankLocal.user.id,
    );
    db.prepare(
      'UPDATE users SET sso_subject = ?, sso_profile_synced_at = 1700000000, real_name = ?, username = NULL, nickname = NULL, signature = NULL WHERE id = ?',
    ).run('sso-inline-test', '拾光同学', user.user.id);
  } finally {
    db.close();
  }
  const blankSelf = await f.context(blankLocal);
  await blankSelf.page.goto(f.site.base + '/profile', { waitUntil: 'networkidle' });
  f.check(
    await blankSelf.page.locator('.profile-hero__placeholder', { hasText: '编辑昵称' }).isVisible(),
    'empty nickname shows edit placeholder with icon',
  );
  f.check(
    await blankSelf.page
      .locator('.profile-hero__placeholder', { hasText: '编辑个性签名' })
      .isVisible(),
    'empty signature shows edit placeholder with icon',
  );
  f.check(
    (await blankSelf.page.locator('#heroDisplayId').count()) === 0,
    'local account handle is not inline editable',
  );
  await f.audit(blankSelf.page, 'blank local profile');
  await blankSelf.ctx.close();

  const blankOther = await f.context(operator);
  await blankOther.page.goto(f.site.base + `/user/@${blankLocal.username}`, {
    waitUntil: 'networkidle',
  });
  f.check(
    (await blankOther.page.locator('.profile-hero__placeholder').count()) === 0,
    'other user empty profile hides edit placeholders',
  );
  await blankOther.ctx.close();

  const ssoSelf = await f.context(user);
  await ssoSelf.page.goto(f.site.base + '/profile', { waitUntil: 'networkidle' });
  f.check(
    (await ssoSelf.page.locator('#view-home input[name=username]').count()) === 0,
    'no separate username form below profile hero',
  );
  f.check(
    (await ssoSelf.page.locator('#heroDisplayId').innerText()) === `UID ${user.user.id}`,
    'SSO student without custom handle shows UID button',
  );
  await ssoSelf.page.locator('#heroDisplayId').click();
  await ssoSelf.page.locator('#heroDisplayIdInput').waitFor();
  await ssoSelf.page.locator('#heroDisplayIdInput').fill('temp_cancel');
  await ssoSelf.page.locator('#heroDisplayIdInput').press('Escape');
  f.check(
    (await ssoSelf.page.locator('#heroDisplayId').innerText()) === `UID ${user.user.id}`,
    'Escape cancels inline handle edit',
  );
  await ssoSelf.page.locator('#heroDisplayId').click();
  await ssoSelf.page.locator('#heroDisplayIdInput').fill('sso_student_1');
  await ssoSelf.page.locator('#heroDisplayIdInput').press('Enter');
  const confirmDialog = ssoSelf.page.getByRole('dialog');
  await confirmDialog.getByText('是否将拾光号修改为 @sso_student_1？', { exact: true }).waitFor();
  const handleReq = ssoSelf.page.waitForResponse(
    (r) => r.url().endsWith('/api/user/username') && r.request().method() === 'PUT',
  );
  await confirmDialog.getByRole('button', { name: '保存', exact: true }).click();
  f.check((await handleReq).status() === 202, 'inline handle edit submits username review');
  await f.audit(ssoSelf.page, 'sso inline handle profile');
  await ssoSelf.ctx.close();

  console.log(`${f.checks} user profile browser checks passed.`);
} finally {
  await f.close();
}
