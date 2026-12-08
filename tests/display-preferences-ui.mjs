import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import fixture from './helpers/app-fixture.cjs';

const site = await fixture.startApp('sytime-display-preferences-');
const channel = process.platform === 'win32' ? 'msedge' : 'chromium';

async function checkFontSize(defaultFontSize) {
  const prefix = 'sytime-font-profile-';
  const profile = mkdtempSync(path.join(tmpdir(), prefix));
  let context;
  try {
    mkdirSync(path.join(profile, 'Default'));
    // This is Chromium's browser preference, independent of page styles and zoom.
    writeFileSync(
      path.join(profile, 'Default', 'Preferences'),
      JSON.stringify({ webkit: { webprefs: { default_font_size: defaultFontSize } } }),
    );
    context = await chromium.launchPersistentContext(profile, { channel });
    const page = context.pages()[0];
    const sizeOf = (selector) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto(site.base + '/');
      assert.equal(await sizeOf('html'), defaultFontSize, 'browser default font size');
      assert.equal(await sizeOf('.landing h1'), defaultFontSize * (width < 768 ? 2 : 3));
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'home and footer fit the viewport',
      );
      if (width < 768) {
        await page.locator('.site-header__menu').click();
        assert.equal(await sizeOf('.mobile-nav__link'), defaultFontSize * 1.5);
      }
      await page.goto(site.base + '/wiki');
      assert.equal(await sizeOf('.wiki-material .md-typeset'), defaultFontSize, 'Wiki text');
      await page.goto(site.base + '/login-password');
      assert.equal(
        await sizeOf('input[type="password"]'),
        width < 768 ? Math.max(16, defaultFontSize) : defaultFontSize * 0.875,
      );
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'login fits the viewport',
      );
    }

    await page.setViewportSize({ width: 640, height: 850 });
    await page.goto(site.base + '/download');
    assert.equal(await sizeOf('.download-hero__title'), defaultFontSize === 16 ? 28.8 : 42);

    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto(site.base + '/recipe');
    assert.equal(await sizeOf('.daily-column h2'), defaultFontSize === 16 ? 38.4 : 46.4);
  } finally {
    try {
      await context?.close();
    } finally {
      const resolved = realpathSync(profile);
      assert.equal(path.dirname(resolved), realpathSync(tmpdir()));
      assert.ok(path.basename(resolved).startsWith(prefix));
      rmSync(resolved, { recursive: true, force: true });
    }
  }
}

async function checkTheme() {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({ colorScheme: 'dark', reducedMotion: 'reduce' });
    function appearance() {
      return page.evaluate(() => {
        const themeColor = [...document.querySelectorAll('meta[name="theme-color"]')].find(
          (meta) => !meta.media || matchMedia(meta.media).matches,
        );
        const input = document.querySelector('input[type="password"]');
        return {
          theme: document.documentElement.dataset.theme,
          colorScheme: getComputedStyle(input || document.body).colorScheme,
          themeColor: themeColor.content,
        };
      });
    }

    await page.route('**/assets/index-*.js', (route) => route.abort());
    await page.goto(site.base + '/login-password');
    assert.equal(await page.locator('#siteHeader').count(), 0);
    assert.deepEqual(await appearance(), {
      theme: 'dark',
      colorScheme: 'light dark',
      themeColor: '#14532D',
    });
    await page.unroute('**/assets/index-*.js');
    await page.reload();
    const toggle = page.locator('[data-theme-toggle]');
    await toggle.waitFor();
    await page.locator('input[type="password"]').waitFor();
    await toggle.click();
    assert.deepEqual(await appearance(), {
      theme: 'light',
      colorScheme: 'light only',
      themeColor: '#218653',
    });
    await page.reload();
    await toggle.waitFor();
    assert.equal((await appearance()).theme, 'light', 'explicit choice survives reload');
    await page.locator('[data-theme-choice="auto"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    assert.deepEqual(await appearance(), {
      theme: 'light',
      colorScheme: 'light dark',
      themeColor: '#218653',
    });
  } finally {
    await browser.close();
  }
}

try {
  await checkFontSize(16);
  await checkFontSize(24);
  console.log('Browser font size checks passed at 16px and 24px on desktop and mobile widths.');
  await checkTheme();
  console.log(
    'Native theme checks passed before app startup, after manual selection, and on system changes.',
  );
} finally {
  await site.stop();
}
