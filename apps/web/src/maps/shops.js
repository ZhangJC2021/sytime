const formatDistance = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + ' 千米' : n + ' 米');
const formatMinutes = (n) => n + ' 分钟';
import { ShopInteractiveMap } from './interactive';
/* ==========================================================================
   三元坊必吃榜 · shops-map.js
   高德地图（AMap JS API 2.0）：按需加载、店铺标记、范围多边形、步行路线。
   key 由后端从环境变量注入页面运行时；请在高德控制台限制可用域名与服务。
   坐标采用 GCJ-02（高德坐标系）；area.polygon 的点按 [纬度, 经度] 录入。
   ========================================================================== */
export const ShopsMap = (() => {
  'use strict';

  var TYPE_HUES = {
    面馆: 'teal',
    小吃: 'ochre',
    饮品: 'wisteria',
    快餐: 'indigo',
    甜点: 'rose',
    正餐: 'vermilion',
  };
  var HUE_COLORS = {
    teal: '#085628',
    vermilion: '#B8372B',
    ochre: '#8A5A00',
    bamboo: '#2F7D4F',
    wisteria: '#5E4FA2',
    indigo: '#3B5BA5',
    rose: '#A8365F',
    stone: '#5B6468',
  };
  var ANCHORS = [{ key: 'campus', label: '苏州中学本部' }];
  var loading = null;

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseDistance(value) {
    if (typeof value === 'number' && isFinite(value)) return Math.round(value);
    var match = String(value === null || value === undefined ? '' : value).match(
      /([\d.]+)\s*(公里|千米|km|米|m)?/i,
    );
    if (!match) return null;
    var n = parseFloat(match[1]);
    if (!isFinite(n)) return null;
    return /公里|千米|km/i.test(match[2] || '') ? Math.round(n * 1000) : Math.round(n);
  }

  function parseDuration(value) {
    if (typeof value === 'number' && isFinite(value)) return Math.max(1, Math.round(value / 60));
    var text = String(value === null || value === undefined ? '' : value).trim();
    var hours = text.match(/([\d.]+)\s*(小时|时|h)/i);
    var minutes = text.match(/([\d.]+)\s*(分钟|分|min)/i);
    if (hours || minutes)
      return Math.max(
        1,
        Math.round((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0)),
      );
    var plain = Number(text);
    return isFinite(plain) && plain > 0 ? Math.max(1, Math.round(plain)) : null;
  }

  function pointOf(shop) {
    var lat = Number(shop && shop.lat);
    var lng = Number(shop && shop.lng);
    return isFinite(lat) && isFinite(lng) ? { lat: lat, lng: lng } : null;
  }

  function latLng(point) {
    return [point.lng, point.lat];
  }
  function worldPixel(point, zoom) {
    var scale = 256 * Math.pow(2, zoom);
    var lat = Math.max(-85.05112878, Math.min(85.05112878, point.lat));
    var sin = Math.sin((lat * Math.PI) / 180);
    return {
      x: ((point.lng + 180) / 360) * scale,
      y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
    };
  }
  function fromWorldPixel(pixel, zoom) {
    var scale = 256 * Math.pow(2, zoom);
    var n = Math.PI - (2 * Math.PI * pixel.y) / scale;
    return {
      lat: (180 / Math.PI) * Math.atan(Math.sinh(n)),
      lng: (pixel.x / scale) * 360 - 180,
    };
  }
  function normalizePoints(shops) {
    var items = [];
    for (var i = 0; i < (shops || []).length; i += 1) {
      var shop = shops[i];
      var pt = pointOf(shop);
      if (!pt) continue;
      var clampedLat = Math.max(-85.05112878, Math.min(85.05112878, pt.lat));
      var sin = Math.sin((clampedLat * Math.PI) / 180);
      items.push({
        shop: shop,
        lat: pt.lat,
        lng: pt.lng,
        nx: (pt.lng + 180) / 360,
        ny: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
      });
    }
    return items;
  }
  function readCoord(obj) {
    if (!obj) return null;
    var lat = typeof obj.getLat === 'function' ? Number(obj.getLat()) : Number(obj.lat);
    var lng = typeof obj.getLng === 'function' ? Number(obj.getLng()) : Number(obj.lng);
    return isFinite(lat) && isFinite(lng) ? { lat: lat, lng: lng } : null;
  }
  function viewportBounds(map, fallbackCenter, zoom) {
    try {
      var raw = map.getBounds && map.getBounds();
      if (raw) {
        var sw = readCoord(raw.getSouthWest ? raw.getSouthWest() : raw.southwest);
        var ne = readCoord(raw.getNorthEast ? raw.getNorthEast() : raw.northeast);
        if (sw && ne && ne.lat > sw.lat && ne.lng > sw.lng) {
          var latPad = Math.max((ne.lat - sw.lat) * 0.15, 0.002);
          var lngPad = Math.max((ne.lng - sw.lng) * 0.15, 0.002);
          return {
            minLat: sw.lat - latPad,
            maxLat: ne.lat + latPad,
            minLng: sw.lng - lngPad,
            maxLng: ne.lng + lngPad,
          };
        }
      }
    } catch (err) {
      /* fall through to center/size calculation */
    }
    var center = readCoord(map.getCenter && map.getCenter()) ||
      fallbackCenter || { lat: 31.317748, lng: 120.597977 };
    var size = (map.getSize && map.getSize()) || {};
    var width = Math.max(Number(size.width) || 800, 320);
    var height = Math.max(Number(size.height) || 420, 260);
    var mid = worldPixel(center, zoom);
    var halfW = width * 0.65;
    var halfH = height * 0.65;
    var nw = fromWorldPixel({ x: mid.x - halfW, y: mid.y - halfH }, zoom);
    var se = fromWorldPixel({ x: mid.x + halfW, y: mid.y + halfH }, zoom);
    return {
      minLat: Math.min(nw.lat, se.lat),
      maxLat: Math.max(nw.lat, se.lat),
      minLng: Math.min(nw.lng, se.lng),
      maxLng: Math.max(nw.lng, se.lng),
    };
  }
  function clusterVisible(items, bounds, zoom, detail) {
    if (!items.length) return [];
    if (detail) {
      return items.map(function (item) {
        return {
          items: [item],
          count: 1,
          centerLat: item.lat,
          centerLng: item.lng,
          minLat: item.lat,
          maxLat: item.lat,
          minLng: item.lng,
          maxLng: item.lng,
        };
      });
    }
    var scale = 256 * Math.pow(2, zoom);
    var radius = 48;
    var radiusSq = radius * radius;
    var buckets = new Map();
    var groups = [];
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (
        item.lat < bounds.minLat ||
        item.lat > bounds.maxLat ||
        item.lng < bounds.minLng ||
        item.lng > bounds.maxLng
      )
        continue;
      var px = item.nx * scale;
      var py = item.ny * scale;
      var col = Math.floor(px / radius);
      var row = Math.floor(py / radius);
      var nearest = null;
      var bestDistSq = radiusSq;
      for (var dx = -1; dx <= 1; dx += 1) {
        for (var dy = -1; dy <= 1; dy += 1) {
          var key = (col + dx + 1000000) * 2000000 + (row + dy + 1000000);
          var list = buckets.get(key);
          if (!list) continue;
          for (var j = 0; j < list.length; j += 1) {
            var candidate = list[j];
            var ddx = px - candidate.seedX;
            var ddy = py - candidate.seedY;
            var distSq = ddx * ddx + ddy * ddy;
            if (distSq <= bestDistSq) {
              bestDistSq = distSq;
              nearest = candidate;
            }
          }
        }
      }
      if (nearest) {
        nearest.items.push(item);
        nearest.sumLat += item.lat;
        nearest.sumLng += item.lng;
        if (item.lat < nearest.minLat) nearest.minLat = item.lat;
        if (item.lat > nearest.maxLat) nearest.maxLat = item.lat;
        if (item.lng < nearest.minLng) nearest.minLng = item.lng;
        if (item.lng > nearest.maxLng) nearest.maxLng = item.lng;
      } else {
        var group = {
          seedX: px,
          seedY: py,
          sumLat: item.lat,
          sumLng: item.lng,
          minLat: item.lat,
          maxLat: item.lat,
          minLng: item.lng,
          maxLng: item.lng,
          items: [item],
        };
        groups.push(group);
        var cellKey = (col + 1000000) * 2000000 + (row + 1000000);
        var bucket = buckets.get(cellKey);
        if (bucket) bucket.push(group);
        else buckets.set(cellKey, [group]);
      }
    }
    for (var g = 0; g < groups.length; g += 1) {
      var gr = groups[g];
      gr.count = gr.items.length;
      gr.centerLat = gr.sumLat / gr.count;
      gr.centerLng = gr.sumLng / gr.count;
    }
    return groups;
  }

  var M = {
    anchors: ANCHORS,
    hue: function (type) {
      return TYPE_HUES[type] || 'stone';
    },
    color: function (hue) {
      return HUE_COLORS[hue] || HUE_COLORS.stone;
    },
    colorForType: function (type) {
      return M.color(M.hue(type));
    },
    parseDistance: parseDistance,
    parseDuration: parseDuration,
    typeLegend: function (types) {
      return (types || []).map(function (type) {
        return { type: type, hue: M.hue(type), color: M.colorForType(type) };
      });
    },

    /* 按需加载 AMap JS API。浏览器端 key 必然可见，请限制来源域名。 */
    load: function (key, securityCode) {
      if (window.AMap && window.AMap.Map) return Promise.resolve(window.AMap);
      if (loading) return loading;
      loading = new Promise(function (resolve, reject) {
        if (!key) {
          loading = null;
          reject(new Error('missing-key'));
          return;
        }
        var settled = false;
        if (securityCode) window._AMapSecurityConfig = { securityJsCode: securityCode };
        window.__szzxAMapReady = function () {
          settled = true;
          if (window.AMap) resolve(window.AMap);
          else {
            loading = null;
            reject(new Error('api-unavailable'));
          }
        };
        var script = document.createElement('script');
        script.src =
          'https://webapi.amap.com/maps?v=2.0&key=' +
          encodeURIComponent(key) +
          '&callback=__szzxAMapReady';
        script.async = true;
        script.onerror = function () {
          if (settled) return;
          loading = null;
          reject(new Error('script-error'));
        };
        setTimeout(function () {
          if (settled || (window.AMap && window.AMap.Map)) return;
          loading = null;
          reject(new Error('timeout'));
        }, 10000);
        document.head.appendChild(script);
      });
      return loading;
    },

    /* Secure static AMap fallback: the Web Service Key stays server-side, marker links stay interactive. */
    renderStatic: function (el, config) {
      var conf = config || {};
      if (ShopInteractiveMap) {
        return { ok: true, map: ShopInteractiveMap.render(el, conf), static: true };
      }
      var center = conf.center;
      if (!center) return { ok: false, markers: 0, message: '地图中心未配置' };
      var width = 750;
      var height = 420;
      var zoom = Number(center.zoom) || 16;
      var origin = worldPixel({ lat: Number(center.lat), lng: Number(center.lng) }, zoom);
      function pixel(lat, lng) {
        var p = worldPixel({ lat: Number(lat), lng: Number(lng) }, zoom);
        return { x: width / 2 + p.x - origin.x, y: height / 2 + p.y - origin.y };
      }
      el.innerHTML = '';
      el.classList.remove('shop-map--fallback');
      el.classList.add('shop-map--static');
      var frame = document.createElement('div');
      frame.className = 'shop-static-map';
      var image = document.createElement('img');
      image.className = 'shop-static-map__image';
      image.src = '/api/shops/map-image';
      image.alt = '高德地图底图，显示苏州中学周边店铺位置';
      image.width = width;
      image.height = height;
      frame.appendChild(image);
      var polygon = conf.area && conf.area.polygon;
      if (Array.isArray(polygon) && polygon.length >= 3) {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'shop-static-map__area');
        svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        var shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        shape.setAttribute(
          'points',
          polygon
            .map(function (pair) {
              var xy = pixel(pair[0], pair[1]);
              return xy.x.toFixed(1) + ',' + xy.y.toFixed(1);
            })
            .join(' '),
        );
        svg.appendChild(shape);
        frame.appendChild(svg);
      }
      var markers = document.createElement('div');
      markers.className = 'shop-static-map__markers';
      markers.setAttribute('role', 'group');
      markers.setAttribute('aria-label', '地图店铺标记');
      var visible = 0;
      (conf.shops || []).filter(pointOf).forEach(function (shop) {
        var pt = pixel(shop.lat, shop.lng);
        if (pt.x < -12 || pt.x > width + 12 || pt.y < -12 || pt.y > height + 12) return;
        var marker;
        if (/^\d+$/.test(String(shop.id))) {
          marker = document.createElement('a');
          marker.href = '/shop?id=' + encodeURIComponent(shop.id);
          marker.setAttribute('aria-label', shop.name + '，' + shop.type + '，查看详情');
        } else {
          marker = document.createElement('span');
          marker.setAttribute('role', 'img');
          marker.setAttribute('aria-label', shop.name || '苏州中学本部');
        }
        marker.className =
          'shop-static-map__marker' +
          (String(shop.id).indexOf('anchor-') === 0 ? ' shop-static-map__marker--campus' : '');
        marker.title = shop.name || '苏州中学本部';
        marker.style.left = ((pt.x / width) * 100).toFixed(3) + '%';
        marker.style.top = ((pt.y / height) * 100).toFixed(3) + '%';
        marker.style.setProperty('--marker-color', M.colorForType(shop.type));
        marker.innerHTML =
          '<span aria-hidden="true"></span>' +
          (/^\d+$/.test(String(shop.id))
            ? '<span class="sr-only">' + esc(shop.name) + '</span>'
            : '');
        markers.appendChild(marker);
        visible += 1;
      });
      frame.appendChild(markers);
      el.appendChild(frame);
      return { ok: true, markers: visible, map: null, static: true };
    },

    /* 创建交互 JS API 底图、范围和聚合标记；没有中心点时以苏中地址地理编码定位。 */
    render: function (el, config) {
      var conf = config || {};
      var detail = !!conf.detail;
      var shops = (conf.shops || []).filter(pointOf);
      var center = conf.center || null;
      var AMap = window.AMap;
      if (!AMap || !AMap.Map) return { ok: false, map: null, message: '高德地图脚本未加载' };

      var initialCenter = center
        ? { lat: Number(center.lat), lng: Number(center.lng) }
        : shops.length
          ? { lat: Number(shops[0].lat), lng: Number(shops[0].lng) }
          : { lat: 31.31774845, lng: 120.59797698 };
      var initialZoom = Number(center && center.zoom) || (detail ? 17 : 11);

      var map;
      try {
        map = new AMap.Map(el, {
          viewMode: '2D',
          zoom: initialZoom,
          zooms: [9, 18],
          center: [initialCenter.lng, initialCenter.lat],
          resizeEnable: true,
        });
        if (AMap.Scale) map.addControl(new AMap.Scale());
      } catch (err) {
        return { ok: false, map: null, message: '高德地图初始化失败' };
      }

      map.__szzxDetail = detail;
      map.__szzxInitialCenter = initialCenter;
      map.__szzxInitialZoom = initialZoom;
      map.__szzxPoints = [];
      map.__szzxMarkers = [];
      map.__szzxRaf = 0;
      map.__szzxDestroyed = false;
      map.__szzxInfoWindow = AMap.InfoWindow
        ? new AMap.InfoWindow({
            offset: new AMap.Pixel(0, -14),
            autoMove: true,
            closeWhenClickMap: true,
          })
        : null;

      var polygon = conf.area && conf.area.polygon;
      if (Array.isArray(polygon) && polygon.length >= 3) {
        try {
          var areaOverlay = new AMap.Polygon({
            path: polygon.map(function (pair) {
              return [pair[1], pair[0]];
            }),
            strokeColor: '#085628',
            strokeWeight: 2,
            strokeOpacity: 0.8,
            fillColor: '#085628',
            fillOpacity: 0.06,
            bubble: true,
          });
          map.add(areaOverlay);
          map.__szzxArea = areaOverlay;
        } catch (err) {
          /* Invalid polygon does not prevent map markers. */
        }
      }

      var overlayNodes = [];
      if (!detail && el) {
        var controls = document.createElement('div');
        controls.className = 'shop-map__controls shop-map__controls--amap';
        controls.setAttribute('aria-label', '地图控件');
        controls.innerHTML =
          '<button type="button" data-map-action="in" aria-label="放大地图" title="放大">+</button>' +
          '<button type="button" data-map-action="out" aria-label="缩小地图" title="缩小">−</button>' +
          '<button type="button" data-map-action="reset" aria-label="回到姑苏区全域" title="回到全域">⌂</button>';
        var stopEvent = function (ev) {
          ev.stopPropagation();
        };
        controls.addEventListener('pointerdown', stopEvent);
        controls.addEventListener('mousedown', stopEvent);
        controls.addEventListener('dblclick', stopEvent);
        controls.addEventListener('wheel', stopEvent);
        controls.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var btn = ev.target && ev.target.closest && ev.target.closest('[data-map-action]');
          if (!btn || map.__szzxDestroyed) return;
          var action = btn.dataset.mapAction;
          if (action === 'in') map.zoomIn();
          else if (action === 'out') map.zoomOut();
          else if (action === 'reset') {
            if (map.__szzxInfoWindow) map.__szzxInfoWindow.close();
            map.setZoomAndCenter(map.__szzxInitialZoom, [
              map.__szzxInitialCenter.lng,
              map.__szzxInitialCenter.lat,
            ]);
          }
        });
        el.appendChild(controls);
        overlayNodes.push(controls);

        var statusEl = document.createElement('div');
        statusEl.className = 'shop-map__status shop-map__status--amap';
        statusEl.setAttribute('aria-live', 'polite');
        el.appendChild(statusEl);
        overlayNodes.push(statusEl);
        map.__szzxStatusEl = statusEl;
      }

      var scheduleSync = function () {
        if (map.__szzxDestroyed) return;
        if (map.__szzxRaf) cancelAnimationFrame(map.__szzxRaf);
        map.__szzxRaf = requestAnimationFrame(function () {
          map.__szzxRaf = 0;
          if (!map.__szzxDestroyed) M._syncVisible(map);
        });
      };
      map.__szzxScheduleSync = scheduleSync;
      map.on('moveend', scheduleSync);
      map.on('zoomend', scheduleSync);
      map.on('resize', scheduleSync);
      map.on('complete', scheduleSync);

      var baseDestroy = typeof map.destroy === 'function' ? map.destroy.bind(map) : null;
      map.destroy = function () {
        map.__szzxDestroyed = true;
        if (map.__szzxRaf) {
          cancelAnimationFrame(map.__szzxRaf);
          map.__szzxRaf = 0;
        }
        try {
          map.off('moveend', scheduleSync);
          map.off('zoomend', scheduleSync);
          map.off('resize', scheduleSync);
          map.off('complete', scheduleSync);
          if (map.__szzxInfoWindow) map.__szzxInfoWindow.close();
          if (map.__szzxMarkers && map.__szzxMarkers.length) map.remove(map.__szzxMarkers);
        } catch (err) {
          /* ignore */
        }
        map.__szzxMarkers = [];
        map.__szzxPoints = [];
        overlayNodes.forEach(function (node) {
          if (node.parentNode) node.parentNode.removeChild(node);
        });
        overlayNodes = [];
        if (baseDestroy) {
          try {
            baseDestroy();
          } catch (err) {
            /* ignore */
          }
        }
      };

      M.update(map, shops, conf);
      if (!center && !shops.length && AMap.Geocoder) {
        try {
          new AMap.Geocoder({ city: '苏州市' }).getLocation(
            '苏州市姑苏区人民路699号 苏州中学本部',
            function (status, result) {
              if (
                !map.__szzxDestroyed &&
                status === 'complete' &&
                result &&
                result.geocodes &&
                result.geocodes[0]
              ) {
                map.setCenter(result.geocodes[0].location);
                map.setZoom(16);
              }
            },
          );
        } catch (err) {
          /* Keep a Suzhou fallback center. */
        }
      } else if (!center && !shops.length && AMap.plugin) {
        AMap.plugin('AMap.Geocoder', function () {
          if (!AMap.Geocoder || map.__szzxDestroyed) return;
          new AMap.Geocoder({ city: '苏州市' }).getLocation(
            '苏州市姑苏区人民路699号 苏州中学本部',
            function (status, result) {
              if (
                !map.__szzxDestroyed &&
                status === 'complete' &&
                result &&
                result.geocodes &&
                result.geocodes[0]
              )
                map.setCenter(result.geocodes[0].location);
            },
          );
        });
      }
      return { ok: true, map: map, markers: shops.length, message: '' };
    },

    /* 按当前视口裁剪并聚合，只挂载可见的少量标记，避免海量点位卡死主线程。 */
    _syncVisible: function (map) {
      var AMap = window.AMap;
      if (!map || !AMap || map.__szzxDestroyed) return;
      var points = map.__szzxPoints || [];
      var zoom = Number(map.getZoom && map.getZoom());
      if (!isFinite(zoom)) zoom = map.__szzxInitialZoom || 11;
      var bounds = viewportBounds(map, map.__szzxInitialCenter, zoom);
      var groups = clusterVisible(points, bounds, zoom, !!map.__szzxDetail);

      if (map.__szzxMarkers && map.__szzxMarkers.length) {
        try {
          map.remove(map.__szzxMarkers);
        } catch (err) {
          /* ignore */
        }
      }

      var newMarkers = [];
      var visibleShops = 0;
      for (var i = 0; i < groups.length; i += 1) {
        var group = groups[i];
        visibleShops += group.count;
        if (group.count === 1) {
          (function (shop, lat, lng) {
            var marker = new AMap.Marker({
              position: [lng, lat],
              title: shop.name,
              anchor: 'center',
              content:
                '<button type="button" class="shop-map__amap-pin" style="--pin-color:' +
                M.colorForType(shop.type) +
                '" aria-label="' +
                esc(shop.name || '店铺') +
                '"></button>',
            });
            marker.on('click', function () {
              var info =
                map.__szzxInfoWindow ||
                new AMap.InfoWindow({
                  offset: new AMap.Pixel(0, -14),
                  autoMove: true,
                  closeWhenClickMap: true,
                });
              map.__szzxInfoWindow = info;
              info.setContent(M.infoHtml(shop));
              info.open(map, marker.getPosition());
            });
            newMarkers.push(marker);
          })(group.items[0].shop, group.centerLat, group.centerLng);
        } else {
          (function (gr) {
            var sizeClass = gr.count >= 1000 ? ' is-xl' : gr.count >= 100 ? ' is-lg' : '';
            var marker = new AMap.Marker({
              position: [gr.centerLng, gr.centerLat],
              title: gr.count + ' 家店铺',
              anchor: 'center',
              zIndex: 110,
              content:
                '<button type="button" class="shop-map__amap-cluster' +
                sizeClass +
                '" aria-label="' +
                gr.count +
                ' 家店铺">' +
                esc(gr.count.toLocaleString('zh-CN')) +
                '</button>',
            });
            marker.on('click', function () {
              var currentZoom = Number(map.getZoom && map.getZoom());
              if (!isFinite(currentZoom)) currentZoom = zoom;
              var sameSpot = gr.maxLat - gr.minLat < 0.00008 && gr.maxLng - gr.minLng < 0.00008;
              if (sameSpot || currentZoom >= 17.5) {
                var info =
                  map.__szzxInfoWindow ||
                  new AMap.InfoWindow({
                    offset: new AMap.Pixel(0, -16),
                    autoMove: true,
                    closeWhenClickMap: true,
                  });
                map.__szzxInfoWindow = info;
                info.setContent(M.clusterHtml(gr.items));
                info.open(map, [gr.centerLng, gr.centerLat]);
              } else {
                if (map.__szzxInfoWindow) map.__szzxInfoWindow.close();
                var nextZoom = Math.min(18, Math.max(Math.floor(currentZoom) + 2, 13));
                map.setZoomAndCenter(nextZoom, [gr.centerLng, gr.centerLat]);
              }
            });
            newMarkers.push(marker);
          })(group);
        }
      }

      if (newMarkers.length) {
        try {
          map.add(newMarkers);
        } catch (err) {
          /* ignore */
        }
      }
      map.__szzxMarkers = newMarkers;
      if (map.__szzxStatusEl) {
        map.__szzxStatusEl.textContent =
          '视野内 ' +
          visibleShops.toLocaleString('zh-CN') +
          ' / ' +
          points.length.toLocaleString('zh-CN') +
          ' 家店铺 · ' +
          groups.length.toLocaleString('zh-CN') +
          ' 个标记';
      }
    },

    /* 更新标记而保留底图与范围。 */
    update: function (map, shops, config) {
      if (map && map.__staticInteractiveMap && typeof map.setShops === 'function') {
        map.setShops(shops || []);
        return;
      }
      var AMap = window.AMap;
      if (!map || !AMap || map.__szzxDestroyed) return { ok: false, markers: 0 };
      var conf = config || {};
      if (conf.detail !== undefined) map.__szzxDetail = !!conf.detail;
      var prevCount = (map.__szzxPoints || []).length;
      var items = normalizePoints(shops);
      map.__szzxPoints = items;
      if (map.__szzxInfoWindow) {
        try {
          map.__szzxInfoWindow.close();
        } catch (err) {
          /* ignore */
        }
      }
      if (map.__szzxDetail && items.length === 1) {
        try {
          map.setZoomAndCenter(17, [items[0].lng, items[0].lat]);
        } catch (err) {
          /* ignore */
        }
      } else if (!map.__szzxDetail && items.length > 0 && items.length <= 200 && prevCount !== 0) {
        try {
          if (items.length === 1) {
            map.setZoomAndCenter(16, [items[0].lng, items[0].lat]);
          } else {
            var minLat = items[0].lat,
              maxLat = items[0].lat,
              minLng = items[0].lng,
              maxLng = items[0].lng;
            for (var i = 1; i < items.length; i += 1) {
              var it = items[i];
              if (it.lat < minLat) minLat = it.lat;
              if (it.lat > maxLat) maxLat = it.lat;
              if (it.lng < minLng) minLng = it.lng;
              if (it.lng > maxLng) maxLng = it.lng;
            }
            if (maxLat - minLat < 0.0002 && maxLng - minLng < 0.0002) {
              map.setZoomAndCenter(17, [(minLng + maxLng) / 2, (minLat + maxLat) / 2]);
            } else if (AMap.Bounds && typeof map.setBounds === 'function') {
              map.setBounds(
                new AMap.Bounds([minLng, minLat], [maxLng, maxLat]),
                true,
                [36, 36, 36, 36],
              );
            }
          }
        } catch (err) {
          /* ignore */
        }
      }
      M._syncVisible(map);
      return { ok: true, markers: items.length, area: conf.area || null };
    },

    clusterHtml: function (items) {
      var maxShown = 80;
      var shown = items.slice(0, maxShown);
      var rows = shown
        .map(function (entry) {
          var shop = entry.shop;
          var href = /^\d+$/.test(String(shop.id))
            ? '/shop?id=' + encodeURIComponent(shop.id)
            : '';
          var inner =
            '<span class="tag" data-hue="' +
            M.hue(shop.type) +
            '">' +
            esc(shop.type) +
            '</span><span class="map-info__item-name">' +
            esc(shop.name) +
            '</span>';
          return href
            ? '<a class="map-info__item" data-shop-link href="' + href + '">' + inner + '</a>'
            : '<div class="map-info__item">' + inner + '</div>';
        })
        .join('');
      var more =
        items.length > maxShown
          ? '<div class="map-info__more">仅展示前 ' +
            maxShown +
            ' 家，共 ' +
            items.length +
            ' 家店铺，可通过筛选缩小范围</div>'
          : '';
      return (
        '<div class="map-info map-info--cluster"><div class="map-info__head"><strong class="map-info__title">此处共 ' +
        items.length +
        ' 家店铺</strong></div><div class="map-info__list">' +
        rows +
        '</div>' +
        more +
        '</div>'
      );
    },

    infoHtml: function (shop) {
      var rows = M.distanceRows(shop)
        .map(function (row) {
          return (
            '<div class="map-info__row"><span class="map-info__label">' +
            esc(row.label) +
            '</span><span class="map-info__value">' +
            esc(row.text) +
            '</span></div>'
          );
        })
        .join('');
      var addr = shop.address ? '<div class="map-info__addr">' + esc(shop.address) + '</div>' : '';
      var detailLink = /^\d+$/.test(String(shop.id))
        ? '<a class="map-info__link" data-shop-link href="/shop?id=' +
          encodeURIComponent(shop.id) +
          '">查看店铺详情</a>'
        : '';
      return (
        '<div class="map-info"><div class="map-info__head"><span class="tag" data-hue="' +
        M.hue(shop.type) +
        '">' +
        esc(shop.type) +
        '</span><strong class="map-info__title">' +
        esc(shop.name) +
        '</strong></div>' +
        addr +
        rows +
        detailLink +
        '</div>'
      );
    },

    distanceRows: function (shop) {
      var rows = [];
      var hasNum = function (v) {
        return v !== null && v !== undefined && v !== '' && isFinite(Number(v));
      };
      if (hasNum(shop.campus_distance_m) && hasNum(shop.campus_walk_min)) {
        rows.push({
          label: '距苏州中学本部',
          text: M.walkText(Number(shop.campus_distance_m), Number(shop.campus_walk_min)),
        });
      } else {
        if (hasNum(shop.north_gate_distance_m) && hasNum(shop.north_gate_walk_min)) {
          rows.push({
            label: '距北门',
            text: M.walkText(Number(shop.north_gate_distance_m), Number(shop.north_gate_walk_min)),
          });
        }
        if (hasNum(shop.east_gate_distance_m) && hasNum(shop.east_gate_walk_min)) {
          rows.push({
            label: '距东大门',
            text: M.walkText(Number(shop.east_gate_distance_m), Number(shop.east_gate_walk_min)),
          });
        }
      }
      if (hasNum(shop.metro_distance_m) && hasNum(shop.metro_walk_min)) {
        var metro = shop.metro_station
          ? shop.metro_station + (shop.metro_exit ? ' ' + shop.metro_exit : '')
          : '最近地铁站出口';
        rows.push({
          label: metro,
          text: M.walkText(Number(shop.metro_distance_m), Number(shop.metro_walk_min)),
        });
      }
      return rows;
    },

    walkText: function (meters, minutes) {
      var distance = formatDistance(meters);
      var time = formatMinutes(minutes);
      return distance + ' · 步行 ' + time;
    },

    link: function (shop) {
      var point = pointOf(shop);
      if (point) {
        return (
          'https://uri.amap.com/marker?position=' +
          point.lng +
          ',' +
          point.lat +
          '&name=' +
          encodeURIComponent(shop.name || '') +
          '&coordinate=gaode&callnative=0'
        );
      }
      return (
        'https://uri.amap.com/search?keyword=' +
        encodeURIComponent((shop && shop.name) || '') +
        '&city=' +
        encodeURIComponent('苏州市')
      );
    },

    /* 高德 Walking 插件返回 distance（米）和 time（秒）；查询方向为校门到店铺。 */
    walk: function (map, from, to) {
      return new Promise(function (resolve, reject) {
        var AMap = window.AMap;
        if (!AMap || !AMap.plugin) {
          reject(new Error('unsupported'));
          return;
        }
        AMap.plugin('AMap.Walking', function () {
          if (!AMap.Walking) {
            reject(new Error('unsupported'));
            return;
          }
          var walking;
          try {
            walking = new AMap.Walking(map ? { map: map, panel: undefined } : {});
          } catch (err) {
            reject(new Error('init'));
            return;
          }
          walking.search(latLng(from), latLng(to), function (status, result) {
            if (status !== 'complete' || !result || !result.routes || !result.routes.length) {
              reject(new Error('no-route'));
              return;
            }
            var route = result.routes[0];
            var meters = parseDistance(route.distance);
            var minutes = parseDuration(route.time);
            if (meters === null || minutes === null) {
              reject(new Error('parse'));
              return;
            }
            resolve({ meters: meters, minutes: minutes });
          });
        });
      });
    },
  };
  return M;
})();
