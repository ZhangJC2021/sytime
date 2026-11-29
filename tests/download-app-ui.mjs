import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import fixture from './helpers/app-fixture.cjs';
import seedAccount from './helpers/seed-account.cjs';

const app = await fixture.startApp('sytime-download-');
const output = path.join(app.root, 'output/playwright/download');
fs.mkdirSync(output, { recursive: true });
let browser;
let checks = 0;

function check(value, message) {
  assert.ok(value, message);
  checks++;
}

try {
  const dlHtml = await fetch(app.base + '/download.html');
  check(dlHtml.status === 200, 'download.html responds with HTTP 200');

  const apkHead = await fetch(app.base + '/downloads/sytime-android-1.0.2.apk', { method: 'HEAD' });
  check(apkHead.status === 200, 'Android APK responds with HTTP 200');
  check(
    apkHead.headers.get('content-type') === 'application/vnd.android.package-archive',
    'Android APK uses application/vnd.android.package-archive',
  );
  check(
    (apkHead.headers.get('content-disposition') || '').includes('sytime-android-1.0.2.apk'),
    'Android APK sends attachment Content-Disposition',
  );

  browser = await chromium.launch();
  const errors = [];

  // 1. Desktop entry point: footer only, replacing previous slogan
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(app.base + '/index.html');
    await page.locator('.landing').waitFor();
    check(
      (await page.locator('.site-nav a', { hasText: '下载 App' }).count()) === 0,
      'desktop header navigation omits Download App',
    );
    const footerBtn = page.locator('.site-footer .footer-project');
    check((await footerBtn.innerText()).trim() === '下载 App', 'footer badge shows 下载 App');
    check(
      (await footerBtn.getAttribute('href')) === '/download.html',
      'footer badge links to /download.html',
    );
    await footerBtn.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'desktop-footer.png') });
    await footerBtn.click();
    await page.waitForURL('**/download.html');
    await page.locator('.download-hero').waitFor();
    check(await page.getByRole('heading', { level: 1, name: '拾光酥糕' }).isVisible(), 'navigates to Download App page');
    await context.close();
  }

  // 2. Mobile menu entry points: guest (below Login) and signed-in (above Sign Out)
  {
    const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await guestCtx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(app.base + '/index.html');
    await page.locator('.landing').waitFor();
    await page.getByRole('button', { name: '打开菜单', exact: true }).click();
    await page.waitForTimeout(450);
    const panel = page.locator('#navDrawer');
    const guestItems = await panel
      .locator('.mobile-nav__account-link')
      .allTextContents()
      .then((list) => list.map((s) => s.trim()));
    check(
      guestItems.join('|') === '登录|下载 App',
      'guest mobile drawer lists Download App directly below Login',
    );
    const loginIcon = await panel.locator('.mobile-nav__account-link').nth(0).locator('use').getAttribute('href');
    const dlIcon = await panel.locator('.mobile-nav__account-link').nth(1).locator('use').getAttribute('href');
    check(
      loginIcon?.endsWith('#i-login') && dlIcon?.endsWith('#i-download'),
      'guest mobile drawer Download App uses download icon distinct from login icon',
    );
    await page.screenshot({ path: path.join(output, 'mobile-menu-guest.png') });
    await panel.getByRole('link', { name: '下载 App', exact: true }).click();
    await page.waitForURL('**/download.html');
    await page.locator('.download-hero').waitFor();
    await guestCtx.close();

    const dbMod = (await import('./helpers/database.cjs')).default;
    const db = new dbMod.DatabaseSync(path.join(app.directory, 'data.db'));
    try {
      seedAccount(db, 'dl-tester', 'student', '下载测试');
    } finally {
      db.close();
    }
    const login = (
      await app.api('/api/login', {
        method: 'POST',
        body: { username: 'dl-tester', password: 'CampusTest2026' },
      })
    ).data;
    const signedCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await signedCtx.addInitScript((session) => {
      localStorage.setItem('token', session.token);
      localStorage.setItem('user', JSON.stringify(session.user));
    }, login);
    const signedPage = await signedCtx.newPage();
    signedPage.on('pageerror', (e) => errors.push(e.message));
    await signedPage.goto(app.base + '/index.html');
    await signedPage.locator('.landing').waitFor();
    await signedPage.getByRole('button', { name: '打开菜单', exact: true }).click();
    await signedPage.waitForTimeout(450);
    const signedItems = await signedPage
      .locator('#navDrawer .mobile-nav__account-link')
      .allTextContents()
      .then((list) => list.map((s) => s.trim()));
    check(
      signedItems.at(-2) === '下载 App' && signedItems.at(-1) === '退出登录',
      'signed-in mobile drawer places Download App directly above Sign Out',
    );
    await signedPage.screenshot({ path: path.join(output, 'mobile-menu-signed.png') });
    await signedCtx.close();
  }

  // 3. Download page OS detection, direct download / TestFlight, dialog light-dismiss, & axe-core WCAG AA
  for (const scenario of [
    {
      name: 'ios',
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      viewport: { width: 390, height: 844 },
      theme: 'light',
      expectedHref: 'https://testflight.apple.com/join/WuJtewjt',
      expectedLabel: '下载 iOS / iPadOS 版',
    },
    {
      name: 'ipados',
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      maxTouchPoints: 5,
      viewport: { width: 820, height: 1180 },
      theme: 'light',
      expectedHref: 'https://testflight.apple.com/join/WuJtewjt',
      expectedLabel: '下载 iOS / iPadOS 版',
    },
    {
      name: 'android',
      ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Mobile Safari/537.36',
      viewport: { width: 390, height: 844 },
      theme: 'dark',
      expectedHref: '/downloads/sytime-android-1.0.2.apk',
      expectedLabel: '下载 Android 版',
      download: 'sytime-android-1.0.2.apk',
    },
    {
      name: 'desktop',
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 800 },
      theme: 'light',
      expectedHref: null,
      expectedLabel: '下载 App',
    },
  ]) {
    const ctx = await browser.newContext({ viewport: scenario.viewport, userAgent: scenario.ua });
    await ctx.addInitScript(
      ({ theme, maxTouchPoints }) => {
        localStorage.setItem('theme', theme);
        if (maxTouchPoints) {
          Object.defineProperty(navigator, 'maxTouchPoints', { value: maxTouchPoints, configurable: true });
        }
      },
      { theme: scenario.theme, maxTouchPoints: scenario.maxTouchPoints || 0 },
    );
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(app.base + '/download.html');
    await page.locator('.download-hero').waitFor();
    const cta = page.locator('.download-cta');
    check((await cta.innerText()).trim() === scenario.expectedLabel, `CTA label matches ${scenario.name}`);
    if (scenario.expectedHref) {
      check((await cta.getAttribute('href')) === scenario.expectedHref, `CTA href matches ${scenario.name}`);
      if (scenario.download) {
        check((await cta.getAttribute('download')) === scenario.download, `Android CTA sets download attribute`);
      }
    } else {
      await cta.click();
      await page.locator('dialog.download-dialog[open]').waitFor();
      check(
        (await page.locator('dialog.download-dialog').getAttribute('closedby')) === 'any',
        'history dialog declares closedby=any',
      );
      check(
        (await page.evaluate(() => document.documentElement.style.overflow)) !== 'hidden',
        'dialog prevents background scroll via CSS without mutating root overflow',
      );
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('dialog.download-dialog[open]'));
    }

    await page.screenshot({ path: path.join(output, `download-${scenario.name}.png`) });
    await page.getByRole('button', { name: '查看历史版本与其他系统', exact: true }).click();
    await page.locator('dialog.download-dialog[open]').waitFor();
    check(
      (await page.locator('.download-dialog a[href="https://testflight.apple.com/join/WuJtewjt"]').count()) >= 1,
      `dialog includes TestFlight link (${scenario.name})`,
    );
    check(
      (await page.locator('.download-dialog a[href="/downloads/sytime-android-1.0.2.apk"]').count()) >= 1,
      `dialog includes Android APK link (${scenario.name})`,
    );
    await page.addScriptTag({ path: new URL('../node_modules/axe-core/axe.min.js', import.meta.url).pathname });
    const audit = await page.evaluate(() =>
      axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } }),
    );
    check(
      audit.violations.length === 0,
      `WCAG AA passes (${scenario.name}): ${JSON.stringify(audit.violations.map((v) => v.id))}`,
    );
    if (scenario.name === 'desktop' || scenario.name === 'android') {
      await page.screenshot({ path: path.join(output, `download-dialog-${scenario.name}.png`) });
    }
    // Light-dismiss backdrop click
    await page.mouse.click(8, 8);
    await page.waitForFunction(() => !document.querySelector('dialog.download-dialog[open]'));
    await ctx.close();
  }

  assert.deepEqual(errors, []);
  checks++;
  console.log(`${checks} Download App UI checks passed across desktop, iOS, iPadOS, and Android (light & dark).`);
} finally {
  await browser?.close();
  await app.stop();
}
