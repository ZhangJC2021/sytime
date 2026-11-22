'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp } = require('./helpers/app-fixture.cjs');
const { createDatabase } = require('../packages/db/src/client.ts');
const shopStore = require('../apps/api/src/domain/shops/store.js');
const seedAccount = require('./helpers/seed-account.cjs');

test('全站静态资源缓存、Brotli/Gzip 压缩、API ETag/304 与必吃榜分页/地图点位', async () => {
  const site = await startApp('sytime-http-cache-');
  let db;
  try {
    // 1. HTML shell: no-cache + ETag + 304 + Brotli
    const htmlRes = await fetch(site.base + '/', { headers: { 'Accept-Encoding': 'br, gzip' } });
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('cache-control'), 'no-cache');
    const htmlEtag = htmlRes.headers.get('etag');
    assert.ok(htmlEtag, 'HTML includes ETag');
    const html304 = await fetch(site.base + '/', {
      headers: { 'If-None-Match': htmlEtag, 'Accept-Encoding': 'br, gzip' },
    });
    assert.equal(html304.status, 304);
    assert.equal(html304.headers.get('x-frame-options'), 'DENY');

    // 2. Hashed asset: 1-year immutable + pre-compressed .br + 304 + direct .br blocked
    const assetsDir = path.join(site.root, 'apps/web/dist/assets');
    const jsAsset = fs
      .readdirSync(assetsDir)
      .find((name) => name.endsWith('.js') && fs.existsSync(path.join(assetsDir, name + '.br')));
    assert.ok(jsAsset, 'Vite build generated pre-compressed .br asset');
    const assetRes = await fetch(site.base + '/assets/' + jsAsset, {
      headers: { 'Accept-Encoding': 'br, gzip' },
    });
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.match(assetRes.headers.get('vary') || '', /Accept-Encoding/i);
    const assetEtag = assetRes.headers.get('etag');
    assert.ok(assetEtag);
    const asset304 = await fetch(site.base + '/assets/' + jsAsset, {
      headers: { 'If-None-Match': assetEtag },
    });
    assert.equal(asset304.status, 304);
    const sidecarRes = await fetch(site.base + '/assets/' + jsAsset + '.br');
    assert.equal(sidecarRes.status, 404);

    // 3. Fonts cached 30 days
    const fontRes = await fetch(site.base + '/fonts/NotoSansSC.woff2', { method: 'HEAD' });
    assert.equal(fontRes.status, 200);
    assert.match(fontRes.headers.get('cache-control') || '', /max-age=2592000/);

    // 4. Shops pagination, map-points, ETag/304, and immediate invalidation on write
    db = createDatabase(path.join(site.directory, 'data.db'));
    seedAccount(db, 'cache_student', 'student', '缓存测试');
    const config = shopStore.loadConfig(site.directory);
    for (let i = 0; i < 25; i++) {
      shopStore.create(
        db,
        {
          name: `缓存测试店${String(i).padStart(2, '0')}`,
          address: `十梓街 ${i + 1} 号`,
          type: i % 2 === 0 ? '面馆' : '饮品',
          lat: 31.3004 + i * 0.0001,
          lng: 120.6226 + i * 0.0001,
          campus_distance_m: 100 + i * 20,
          campus_walk_min: 2 + i,
          metro_station: '乐桥',
          metro_exit: '1 号口',
          metro_distance_m: 120 + i * 10,
          metro_walk_min: 3 + i,
        },
        { id: 1, username: 'cache_student' },
        config,
      );
    }

    const page1 = await fetch(site.base + '/api/shops?limit=20&page=1&sort=campus&order=asc');
    assert.equal(page1.status, 200);
    assert.equal(page1.headers.get('cache-control'), 'private, no-cache');
    const page1Etag = page1.headers.get('etag');
    assert.ok(page1Etag);
    const page1Body = await page1.json();
    assert.equal(page1Body.total, 25);
    assert.equal(page1Body.shops.length, 20);
    assert.equal(page1Body.page, 1);
    assert.equal(page1Body.limit, 20);

    const page1Again = await fetch(site.base + '/api/shops?limit=20&page=1&sort=campus&order=asc', {
      headers: { 'If-None-Match': page1Etag },
    });
    assert.equal(page1Again.status, 304);

    const page2 = await (
      await fetch(site.base + '/api/shops?limit=20&page=2&sort=campus&order=asc')
    ).json();
    assert.equal(page2.total, 25);
    assert.equal(page2.shops.length, 5);

    // Lightweight map-points endpoint returns minimal fields for all filtered shops
    const pointsRes = await fetch(site.base + '/api/shops/map-points?type=' + encodeURIComponent('面馆'));
    assert.equal(pointsRes.status, 200);
    assert.equal(pointsRes.headers.get('cache-control'), 'private, no-cache');
    const pointsBody = await pointsRes.json();
    assert.equal(pointsBody.total, 13);
    assert.equal(pointsBody.points.length, 13);
    assert.deepEqual(Object.keys(pointsBody.points[0]).sort(), ['id', 'lat', 'lng', 'name', 'type']);

    // Immediate invalidation when a new shop is added
    shopStore.create(
      db,
      {
        name: '缓存新增测试店',
        address: '十梓街 999 号',
        type: '面馆',
        lat: 31.3005,
        lng: 120.6227,
        campus_distance_m: 50,
        campus_walk_min: 1,
        metro_station: '乐桥',
        metro_exit: '1 号口',
        metro_distance_m: 80,
        metro_walk_min: 2,
      },
      { id: 1, username: 'cache_student' },
      config,
    );
    const afterAdd = await fetch(site.base + '/api/shops?limit=20&page=1&sort=campus&order=asc', {
      headers: { 'If-None-Match': page1Etag },
    });
    assert.equal(afterAdd.status, 200);
    assert.equal((await afterAdd.json()).total, 26);

    // 5. Menu API: private, no-cache + ETag + 304
    const menu1 = await fetch(site.base + '/api/menu');
    assert.equal(menu1.status, 200);
    assert.equal(menu1.headers.get('cache-control'), 'private, no-cache');
    const menuEtag = menu1.headers.get('etag');
    assert.ok(menuEtag);
    const menu304 = await fetch(site.base + '/api/menu', {
      headers: { 'If-None-Match': menuEtag },
    });
    assert.equal(menu304.status, 304);

    // 6. Sensitive auth endpoints remain no-store
    const profileRes = await fetch(site.base + '/api/user/profile');
    assert.equal(profileRes.headers.get('cache-control'), 'no-store');
  } finally {
    db?.$client.close();
    await site.stop();
  }
});
