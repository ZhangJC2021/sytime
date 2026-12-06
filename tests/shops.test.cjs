const test=require('node:test'),assert=require('node:assert/strict');const shopStore=require('../apps/api/src/domain/shops/store');const {fixture,SHOP}=require('./helpers/accounts-fixture.cjs');
test("已配置覆盖区域多边形后端限制上传坐标（边界点允许）", () => {
  const polygon = [[31.3, 120.61], [31.31, 120.61], [31.31, 120.63], [31.3, 120.63]];
  assert.equal(shopStore.insidePolygon(31.3065, 120.6221, polygon), true);
  assert.equal(shopStore.insidePolygon(31.32, 120.6221, polygon), false);
  assert.equal(shopStore.insidePolygon(31.3, 120.6221, polygon), true);
  assert.throws(() => shopStore.validate({
    name: "区域外店铺", address: "十梓街 1 号", type: "面馆", lat: 31.32, lng: 120.6221,
    campus_distance_m: 100, campus_walk_min: 2,
    metro_station: "乐桥", metro_exit: "1 号口", metro_distance_m: 100, metro_walk_min: 2
  }, polygon), (error) => error.status === 422 && /不在苏州市姑苏区行政范围内/.test(error.fields.lat));
});
test('店铺字段校验与审核发布后列表、筛选、详情、互动',async t=>{
 const f=await fixture(t),admin=await f.account('shop_admin','admin'),student=await f.account('shop_student','student'),user=await f.account('shop_user');
 assert.equal((await f.api('/api/shops')).data.shops.length,0);
 assert.equal((await f.api('/api/shops/meta',{token:user.token})).data.can_create,false);
 for(const fields of [{address:'没有门牌'},{campus_distance_m:-1},{metro_walk_min:-1},{dianping_url:'https://evil.example/'}])assert.equal((await f.api('/api/shops',{method:'POST',token:student.token,body:{...SHOP,...fields}})).status,422);
 const submitted=await f.api('/api/shops',{method:'POST',token:student.token,body:SHOP});assert.equal(submitted.status,202);assert.equal((await f.api('/api/shops')).data.total,0);
 const approved=await f.decide(admin,submitted.data.id);assert.equal(approved.status,200);const id=approved.data.published_id;
 assert.equal((await f.api('/api/shops/'+id)).data.shop.name,SHOP.name);
 for(const name of ['阿婆面馆','Blue Cup咖啡']){const s=await f.api('/api/shops',{method:'POST',token:student.token,body:{...SHOP,name,type:name.startsWith('Blue')?'饮品':'面馆'}});assert.equal((await f.decide(admin,s.data.id)).status,200);}
 assert.equal((await f.api('/api/shops?type='+encodeURIComponent('饮品'))).data.shops.length,1);
 const duplicate=await f.api('/api/shops',{method:'POST',token:student.token,body:SHOP});assert.equal(duplicate.status,409);assert.equal(duplicate.data.existing_id,id);
 assert.equal((await f.api('/api/shops/'+id+'/like',{method:'POST',token:user.token})).status,403);
 assert.equal((await f.api('/api/shops/'+id+'/like',{method:'POST',token:student.token})).data.liked,true);
 assert.equal((await f.api('/api/shops/'+id+'/like',{method:'POST',token:student.token})).data.liked,false);
 for(const value of ['no-id','99999999','-1'])assert.equal((await f.api('/api/shops/'+value)).status,404);
});
test('高德 JS 地图海量点位按视口聚合渲染，不卡死主线程且支持簇展开与重合列表', async () => {
  const { ShopsMap } = await import('../apps/web/src/maps/shops.js');
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  let addedBatches = [];
  let openedInfo = null;
  let zoomState = 11;
  let centerState = { lat: 31.3177, lng: 120.598 };
  const handlers = {};
  class FakePixel {
    constructor(x, y) { this.x = x; this.y = y; }
  }
  class FakeBounds {
    constructor(sw, ne) { this.sw = sw; this.ne = ne; }
    getSouthWest() { return { lat: this.sw[1], lng: this.sw[0] }; }
    getNorthEast() { return { lat: this.ne[1], lng: this.ne[0] }; }
  }
  class FakeMarker {
    constructor(opts) { this.opts = opts; this.listeners = {}; }
    on(ev, fn) { this.listeners[ev] = fn; }
    getPosition() { return this.opts.position; }
    trigger(ev) { if (this.listeners[ev]) this.listeners[ev](); }
  }
  class FakeInfoWindow {
    constructor() { this.content = ''; }
    setContent(html) { this.content = html; }
    open(_map, pos) { openedInfo = { content: this.content, pos }; }
    close() { openedInfo = null; }
  }
  class FakeMap {
    constructor(_el, opts) {
      zoomState = opts.zoom;
      centerState = { lat: opts.center[1], lng: opts.center[0] };
      this.overlays = new Set();
    }
    add(items) {
      const list = Array.isArray(items) ? items : [items];
      addedBatches.push(list.length);
      list.forEach((m) => this.overlays.add(m));
    }
    remove(items) {
      const list = Array.isArray(items) ? items : [items];
      list.forEach((m) => this.overlays.delete(m));
    }
    getZoom() { return zoomState; }
    getCenter() { return centerState; }
    getSize() { return { width: 900, height: 310 }; }
    getBounds() {
      const span = 0.25 / Math.pow(2, zoomState - 11);
      return new FakeBounds(
        [centerState.lng - span, centerState.lat - span * 0.5],
        [centerState.lng + span, centerState.lat + span * 0.5],
      );
    }
    setZoomAndCenter(z, c) {
      zoomState = z;
      centerState = { lng: c[0], lat: c[1] };
      (handlers.zoomend || []).forEach((fn) => fn());
    }
    zoomIn() { zoomState = Math.min(18, zoomState + 1); }
    zoomOut() { zoomState = Math.max(9, zoomState - 1); }
    on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); }
    off(ev, fn) { handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn); }
    destroy() { this.overlays.clear(); }
  }
  const makeNode = () => ({
    className: '',
    innerHTML: '',
    textContent: '',
    parentNode: null,
    children: [],
    setAttribute() {},
    addEventListener() {},
    appendChild(child) { child.parentNode = this; this.children.push(child); },
    removeChild(child) { child.parentNode = null; },
  });
  globalThis.window = {
    AMap: { Map: FakeMap, Marker: FakeMarker, InfoWindow: FakeInfoWindow, Pixel: FakePixel, Bounds: FakeBounds },
  };
  globalThis.document = { createElement: makeNode };
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const shops = [];
    for (let i = 0; i < 6000; i += 1) {
      shops.push({
        id: i + 1,
        name: '测试店铺' + (i + 1),
        type: i % 2 === 0 ? '面馆' : '饮品',
        lat: 31.26 + ((i * 7919) % 1000) * 0.00011,
        lng: 120.54 + ((i * 6271) % 1000) * 0.00011,
      });
    }
    const started = performance.now();
    const res = ShopsMap.render(makeNode(), {
      center: { lat: 31.3177, lng: 120.598, zoom: 11 },
      shops,
    });
    const elapsed = performance.now() - started;
    assert.equal(res.ok, true);
    assert.ok(elapsed < 500, `6000 点位聚合渲染耗时过长: ${elapsed.toFixed(1)}ms`);
    assert.ok(
      res.map.__szzxMarkers.length > 0 && res.map.__szzxMarkers.length < 200,
      `实际挂载标记数应远小于 6000，当前为 ${res.map.__szzxMarkers.length}`,
    );
    assert.equal(addedBatches.length, 1, '应批量一次性挂载可见标记');
    // 点击簇标记放大展开
    const cluster = res.map.__szzxMarkers.find((m) => m.opts.content.includes('shop-map__amap-cluster'));
    assert.ok(cluster, '应存在聚合簇标记');
    cluster.trigger('click');
    assert.ok(zoomState > 11, '点击聚合簇后应放大地图');
    // 位置完全重合的多家店铺点击后弹出列表
    const sameSpot = [
      { id: 9001, name: '同楼甲店', type: '面馆', lat: 31.3, lng: 120.62 },
      { id: 9002, name: '同楼乙店', type: '饮品', lat: 31.3, lng: 120.62 },
    ];
    ShopsMap.update(res.map, sameSpot, { center: { lat: 31.3, lng: 120.62, zoom: 16 } });
    assert.equal(res.map.__szzxMarkers.length, 1);
    res.map.__szzxMarkers[0].trigger('click');
    assert.ok(openedInfo && openedInfo.content.includes('同楼甲店') && openedInfo.content.includes('同楼乙店'));
    res.map.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});
