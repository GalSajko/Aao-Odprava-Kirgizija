/*
 * Text-free topographic base map:
 *   - contour lines computed in the browser from open elevation tiles
 *     (AWS Terrain Tiles, "terrarium" encoding, SRTM-based),
 *   - glaciers, water and the border drawn from OpenStreetMap data saved in basemap.geojson.
 * Combined in app.js with Esri's hillshade tiles, which have no labels.
 */
(function (root) {
  'use strict';

  var TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

  // Contour interval (m) per zoom; every 5th line is drawn thicker.
  function intervalForZoom(z) {
    if (z <= 10) return 200;
    if (z <= 12) return 100;
    if (z <= 13) return 50;
    return 25;
  }

  function decodeElevations(img) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    var px = ctx.getImageData(0, 0, 256, 256).data;
    var elev = new Float32Array(256 * 256);
    for (var i = 0, j = 0; i < elev.length; i++, j += 4) {
      elev[i] = px[j] * 256 + px[j + 1] + px[j + 2] / 256 - 32768;
    }
    removeSpikes(elev, 1, 256);   // along rows (vertical seams, e.g. the one at 79° E)
    removeSpikes(elev, 256, 1);   // along columns (horizontal seams)
    return elev;
  }

  // The elevation tiles have 1-pixel seams of bad values at source-tile boundaries (here e.g. at
  // exactly 79° E: about -4000 m, or a single wrong pixel at higher zooms). A pixel that differs by
  // more than SPIKE metres from both neighbours, while the neighbours agree, is replaced.
  var SPIKE = 200;
  function removeSpikes(elev, step, lineStep) {
    var N = 256;
    for (var line = 0; line < N; line++) {
      var base = line * lineStep;
      for (var k = 0; k < N; k++) {
        var i = base + k * step;
        var v = elev[i];
        if (k > 0 && k < N - 1) {
          var l = elev[i - step], r = elev[i + step];
          if (Math.abs(l - r) < SPIKE / 2 && Math.abs(v - l) > SPIKE && Math.abs(v - r) > SPIKE) elev[i] = (l + r) / 2;
        } else {
          // Tile edge: extrapolate from the two pixels inside the tile.
          var d = k === 0 ? step : -step;
          var n1 = elev[i + d], n2 = elev[i + 2 * d];
          if (Math.abs(n1 - n2) < SPIKE / 2 && Math.abs(v - n1) > SPIKE) elev[i] = 2 * n1 - n2;
        }
      }
    }
  }

  // Marching squares over the 256x256 grid; segments for regular and index lines are
  // collected into two paths so each is stroked once.
  function drawContours(ctx, elev, interval) {
    var index = interval * 5;
    var thin = new Path2D();
    var thick = new Path2D();
    var N = 256;
    var candidates = []; // possible label spots on index (thick) contours

    function interp(v1, v2, level) {
      return v1 === v2 ? 0.5 : (level - v1) / (v2 - v1);
    }

    for (var y = 0; y < N - 1; y++) {
      for (var x = 0; x < N - 1; x++) {
        var a = elev[y * N + x];           // top-left
        var b = elev[y * N + x + 1];       // top-right
        var c = elev[(y + 1) * N + x + 1]; // bottom-right
        var d = elev[(y + 1) * N + x];     // bottom-left
        var lo = Math.min(a, b, c, d);
        var hi = Math.max(a, b, c, d);
        var level = Math.ceil(lo / interval) * interval;
        if (level === lo) level += interval;
        for (; level < hi; level += interval) {
          var pts = [];
          // Edge crossings: top, right, bottom, left (pixel centres at +0.5).
          if ((a < level) !== (b < level)) pts.push([x + 0.5 + interp(a, b, level), y + 0.5]);
          if ((b < level) !== (c < level)) pts.push([x + 1.5, y + 0.5 + interp(b, c, level)]);
          if ((d < level) !== (c < level)) pts.push([x + 0.5 + interp(d, c, level), y + 1.5]);
          if ((a < level) !== (d < level)) pts.push([x + 0.5, y + 0.5 + interp(a, d, level)]);
          var isIndex = level % index === 0;
          var path = isIndex ? thick : thin;
          for (var k = 0; k + 1 < pts.length; k += 2) {
            path.moveTo(pts[k][0], pts[k][1]);
            path.lineTo(pts[k + 1][0], pts[k + 1][1]);
            if (isIndex && (x + y) % 3 === 0) {
              candidates.push({ x: (pts[k][0] + pts[k + 1][0]) / 2, y: (pts[k][1] + pts[k + 1][1]) / 2, level: level });
            }
          }
        }
      }
    }

    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(150, 95, 40, 0.55)';
    ctx.lineWidth = 0.6;
    ctx.stroke(thin);
    ctx.strokeStyle = 'rgba(130, 75, 25, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.stroke(thick);

    drawLabels(ctx, elev, interval, candidates);
  }

  // Height labels on index contours: spread out, kept away from tile edges (so they are not cut
  // off) and from cliffs (where lines are too dense), turned along the line and always upright.
  var LABEL_MARGIN = 22;
  var LABEL_MIN_DIST = 85;
  var LABEL_MAX = 5;

  function drawLabels(ctx, elev, interval, candidates) {
    var N = 256;
    function at(x, y) {
      x = Math.max(0, Math.min(N - 1, Math.round(x)));
      y = Math.max(0, Math.min(N - 1, Math.round(y)));
      return elev[y * N + x];
    }
    // Deterministic shuffle, so labels do not all bunch at the top of the tile.
    candidates.forEach(function (c) {
      var h = Math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453;
      c.order = h - Math.floor(h);
    });
    candidates.sort(function (a, b) { return a.order - b.order; });

    var placed = [];
    for (var i = 0; i < candidates.length && placed.length < LABEL_MAX; i++) {
      var c = candidates[i];
      if (c.x < LABEL_MARGIN || c.y < LABEL_MARGIN || c.x > N - LABEL_MARGIN || c.y > N - LABEL_MARGIN) continue;
      if (placed.some(function (p) { return (p.x - c.x) * (p.x - c.x) + (p.y - c.y) * (p.y - c.y) < LABEL_MIN_DIST * LABEL_MIN_DIST; })) continue;
      // Uphill direction from the elevation gradient (pixels, y pointing down).
      var gx = (at(c.x + 2, c.y) - at(c.x - 2, c.y)) / 4;
      var gy = (at(c.x, c.y + 2) - at(c.x, c.y - 2)) / 4;
      var g = Math.sqrt(gx * gx + gy * gy);
      if (!g || interval / g < 4) continue; // contours closer than 4 px: too steep for a label
      // Text runs along the contour; flip it if it would be upside down.
      var angle = Math.atan2(gx / g, -gy / g);
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle < -Math.PI / 2) angle += Math.PI;
      c.angle = angle;
      placed.push(c);
    }

    ctx.font = '600 9px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    placed.forEach(function (c) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.strokeStyle = 'rgba(239, 233, 220, 0.95)';
      ctx.lineWidth = 3;
      ctx.strokeText(String(c.level), 0, 0);
      ctx.fillStyle = '#7a4a1e';
      ctx.fillText(String(c.level), 0, 0);
      ctx.restore();
    });
  }

  var ContourLayer = L.GridLayer.extend({
    options: {
      maxNativeZoom: 15,
      maxZoom: 18,
      minZoom: 9,
      attribution: 'Plastnice: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> (SRTM)'
    },

    createTile: function (coords, done) {
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
      var tile = document.createElement('canvas');
      tile.width = tile.height = 256 * ratio;
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var ctx = tile.getContext('2d');
          ctx.scale(ratio, ratio);
          drawContours(ctx, decodeElevations(img), intervalForZoom(coords.z));
          done(null, tile);
        } catch (e) {
          done(e, tile);
        }
      };
      img.onerror = function () { done(new Error('elevation tile failed'), tile); };
      img.src = L.Util.template(TERRARIUM_URL, coords);
      return tile;
    }
  });

  var STYLES = {
    glacier: { color: '#7aa9cc', weight: 0.8, fillColor: '#f4f9fd', fillOpacity: 0.8 },
    water: { color: '#4a90c8', weight: 0.8, fillColor: '#9cc9e8', fillOpacity: 1 },
    river: { color: '#4a90c8', weight: 1.8 },
    stream: { color: '#5c9fd1', weight: 0.9 },
    border: { color: '#8e44ad', weight: 2.2, opacity: 0.75, dashArray: '8 5' }
  };

  // Glaciers first, then water, then lines, so lines stay visible on top of the ice.
  var ORDER = { glacier: 0, water: 1, stream: 2, river: 3, border: 4 };

  function featuresLayer(geojson, pane) {
    var features = (geojson.features || []).slice().sort(function (a, b) {
      return (ORDER[a.properties.kind] || 0) - (ORDER[b.properties.kind] || 0);
    });
    return L.geoJSON({ type: 'FeatureCollection', features: features }, {
      pane: pane,
      interactive: false,
      style: function (f) { return STYLES[f.properties.kind] || STYLES.stream; },
      attribution: 'Ledeniki, vode, meja: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
  }

  root.DjangartTerrain = {
    contourLayer: function (opts) { return new ContourLayer(opts); },
    featuresLayer: featuresLayer
  };
})(this);
