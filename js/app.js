(function () {
  'use strict';

  var DATA_URL = 'expedition_reports.md';
  var PHOTOS_URL = 'photos.json';
  var ROAD_URL = 'road.geojson';
  var GLACIERS_URL = 'glaciers.geojson';
  var BASEMAP_URL = 'basemap.geojson';
  var UNREPORTED_URL = 'unreported_peaks.geojson';
  var ROAD_STYLE = { casing: '#5d4037', fill: '#ffd54f' };
  var HIGH_PEAK = 5000; // metres; peaks at or above are drawn in a darker colour

  // ---------- Icons (inline SVG, no image files needed) ----------

  var SVG = {
    peak: function (color, stroke) {
      return '<svg width="22" height="20" viewBox="0 0 22 20">' +
        '<path d="M11 1 L21 19 H1 Z" fill="' + color + '" stroke="' + (stroke || '#fff') + '" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<path d="M11 1 L14.2 6.8 L12 6 L11 7.5 L9.8 6 L7.8 6.8 Z" fill="#fff"/></svg>';
    },
    hill: function (color, stroke) {
      return '<svg width="18" height="13" viewBox="0 0 18 13">' +
      '<path d="M1 12 C4 11 5.5 1.5 9 1.5 S14 11 17 12 Z" fill="' + color + '" stroke="' + (stroke || '#fff') + '" stroke-width="1.3" stroke-linejoin="round"/></svg>';
    },
    basecamp: '<svg width="26" height="22" viewBox="0 0 26 22">' +
      '<path d="M13 2 L24 20 H2 Z" fill="#2e7d32" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M13 9 L17 20 H9 Z" fill="#fff"/></svg>',
    pass: '<svg width="24" height="24" viewBox="0 0 24 24">' +
      '<circle cx="12" cy="12" r="10.5" fill="#1565c0" stroke="#fff" stroke-width="1.5"/>' +
      '<path d="M5 9 Q12 17 19 9" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
    mine: '<svg width="24" height="24" viewBox="0 0 24 24">' +
      '<rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#5d4037" stroke="#fff" stroke-width="1.5"/>' +
      '<path d="M7 17 L17 7 M5.5 9 Q10 4 15 5.5 M17 7 L18.5 8.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  function peakColor(elevation) {
    return elevation && elevation >= HIGH_PEAK ? '#b3261e' : '#e07b00';
  }

  function divIcon(svg, w, h, anchorY) {
    return L.divIcon({
      className: 'map-icon',
      html: svg,
      iconSize: [w, h],
      iconAnchor: [w / 2, anchorY == null ? h / 2 : anchorY],
      popupAnchor: [0, -(anchorY == null ? h / 2 : anchorY)]
    });
  }

  var ICONS = {
    'peak-high': divIcon(SVG.peak(peakColor(HIGH_PEAK)), 22, 20, 18),
    'peak-low': divIcon(SVG.peak(peakColor(0)), 22, 20, 18),
    unreported: divIcon(SVG.hill('#7d858c'), 18, 13, 12),
    'peak-neutral': divIcon(SVG.peak('#7d858c'), 22, 20, 18),
    basecamp: divIcon(SVG.basecamp, 26, 22, 20),
    // Known basecamp of another expedition, shown for reference when a selected expedition's basecamp is unknown.
    'basecamp-other': divIcon(SVG.basecamp.replace('#2e7d32', '#9e9e9e'), 26, 22, 20),
    pass: divIcon(SVG.pass, 24, 24),
    mine: divIcon(SVG.mine, 24, 24),
    poi: divIcon(SVG.pass.replace('#1565c0', '#6a1b9a'), 24, 24)
  };

  // ---------- Colour by height ----------
  // 100 m bands; lightness falls steadily with height, so the order also reads without hue.

  var HEAT_BANDS = [
    { from: 0, color: '#ffe48f', label: '<4800' },
    { from: 4800, color: '#fdba4d', label: '4800' },
    { from: 4900, color: '#f58634', label: '4900' },
    { from: 5000, color: '#dc4a2a', label: '5000' },
    { from: 5100, color: '#a31a2c', label: '5100' },
    { from: 5200, color: '#56082c', label: '5200+' }
  ];
  HEAT_BANDS.forEach(function (b) {
    b.reported = divIcon(SVG.peak(b.color, '#3a2018'), 22, 20, 18);
    b.unreported = divIcon(SVG.hill(b.color, '#3a2018'), 18, 13, 12);
  });

  // ---------- Colour by expedition ----------
  // Chosen so that all are distinguishable, also with colour blindness, and expeditions that share
  // a peak contrast most. Keys are the expedition ids made by parser.js from the headings in
  // expedition_reports.md; add a colour here when a new expedition is added.

  var EXPEDITION_COLOURS = {
    'exp-ruska-odprava-2008': '#257de0',
    'exp-anglesko-ameriska-odprava-2010': '#7fd3f7',
    'exp-danska-odprava-2011': '#ec4647',
    'exp-spanska-odprava-2011': '#8c0f1f',
    'exp-odprava-brighton-tremellen-2011': '#008a17',
    'exp-bristol-odprava-2013': '#ffe04d',
    'exp-britansko-novozelandska-odprava-2013': '#c2189b',
    'exp-ameriska-vice-odprava-2013': '#8fd14f',
    'exp-nizozemska-odprava-2018': '#111827',
    'exp-odprava-ao-kamnik-2022': '#5c1a72',
    'exp-poljska-odprava-2024': '#006d77',
    'exp-baskovska-odprava-2025': '#ffb8a0'
  };
  var OTHER_EXPEDITION = '#8a7a5c'; // expeditions without a colour above

  function expeditionColour(exp) {
    return EXPEDITION_COLOURS[exp.id] || OTHER_EXPEDITION;
  }

  // Expeditions that climbed a peak, each once, in the order of the report.
  function peakExpeditions(peak) {
    return peak.ascents.map(function (a) { return a.expedition; })
      .filter(function (exp, i, all) { return all.indexOf(exp) === i; });
  }

  // Peak triangle cut by vertical lines into parts of equal area, one per colour.
  function slicedPeakSvg(colours) {
    function x(t) { return t <= 0.5 ? 1 + 20 * Math.sqrt(t / 2) : 21 - 20 * Math.sqrt((1 - t) / 2); }
    function point(px) { return px.toFixed(2) + ' ' + (1 + 1.8 * Math.abs(px - 11)).toFixed(2); }
    var n = colours.length;
    var parts = colours.map(function (colour, i) {
      var a = x(i / n), b = x((i + 1) / n);
      return '<path d="M' + a.toFixed(2) + ' 19 L' + point(a) + (a < 11 && b > 11 ? ' L11 1' : '') +
        ' L' + point(b) + ' L' + b.toFixed(2) + ' 19 Z" fill="' + colour + '"/>' +
        (i ? '<path d="M' + a.toFixed(2) + ' 19 L' + point(a) + '" stroke="#fff" stroke-width="0.8"/>' : '');
    }).join('');
    return '<svg width="22" height="20" viewBox="0 0 22 20">' + parts +
      '<path d="M11 1 L21 19 H1 Z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  }

  // ---------- Colour mode ----------

  var colourMode = 'standard'; // 'standard', 'height' or 'expedition'
  // { marker, elevation, peak, name, preview() } for every summit on the map; peak is null for unreported ones.
  var summitMarkers = [];

  function summitIcon(elevation, peak) {
    if (colourMode === 'height' && elevation) {
      var band = HEAT_BANDS.filter(function (b) { return elevation >= b.from; }).pop();
      return peak ? band.reported : band.unreported;
    }
    if (!peak) return ICONS.unreported;
    if (colourMode === 'expedition') {
      var exps = peakExpeditions(peak);
      return exps.length ? divIcon(slicedPeakSvg(exps.map(expeditionColour)), 22, 20, 18) : ICONS['peak-neutral'];
    }
    return elevation >= HIGH_PEAK ? ICONS['peak-high'] : ICONS['peak-low'];
  }

  function setupColourModes(data) {
    var scale = document.getElementById('heat-scale');
    scale.setAttribute('aria-label', 'Barvna lestvica višin v metrih, od svetle (nizko) do temne (visoko)');
    scale.innerHTML = HEAT_BANDS.map(function (b) {
      return '<span><i style="background:' + b.color + '"></i>' + esc(b.label) + '</span>';
    }).join('');

    document.getElementById('exp-colours').innerHTML = data.expeditions.filter(function (exp) {
      return data.peaks.some(function (p) { return peakExpeditions(p).indexOf(exp) !== -1; });
    }).map(function (exp) {
      return '<div><i style="background:' + expeditionColour(exp) + '"></i>' + esc(exp.name) + '</div>';
    }).join('');

    var heat = document.getElementById('toggle-heat');
    var byExp = document.getElementById('toggle-exp-colours');
    function update() {
      colourMode = heat.checked ? 'height' : byExp.checked ? 'expedition' : 'standard';
      document.body.classList.toggle('heat-mode', colourMode === 'height');
      document.body.classList.toggle('exp-mode', colourMode === 'expedition');
      summitMarkers.forEach(function (s) {
        s.marker.setIcon(summitIcon(s.elevation, s.peak));
      });
    }
    // Only one colour mode at a time.
    heat.addEventListener('change', function () { if (heat.checked) byExp.checked = false; update(); });
    byExp.addEventListener('change', function () { if (byExp.checked) heat.checked = false; update(); });
    update();
  }

  // ---------- Helpers ----------

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatCoords(lat, lon) {
    return lat.toFixed(5) + '° N, ' + lon.toFixed(5) + '° E';
  }

  // Short, readable label for a long report URL.
  function linkLabel(report) {
    if (report.label) return report.label;
    try {
      var u = new URL(report.url);
      var host = u.hostname.replace(/^www\./, '');
      var last = u.pathname.split('/').filter(Boolean).pop() || '';
      if (last.length > 28) last = last.slice(0, 26) + '…';
      return host + (last ? ' / ' + last : '');
    } catch (e) {
      return report.url;
    }
  }

  // "Poročila:" block: one report inline, several as a bulleted list.
  function reportsHtml(reports) {
    if (!reports.length) return '<div class="reports">Poročila: <span class="none">ni poročila</span></div>';
    var links = reports.map(function (r) {
      return '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(linkLabel(r)) + '</a>';
    });
    if (links.length === 1) return '<div class="reports">Poročila: ' + links[0] + '</div>';
    return '<div class="reports">Poročila:<ul>' + links.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul></div>';
  }

  // Drop the leading "Peak (1234m)," from a climb line, as the popup title already names the peak.
  function routeText(peak, climb) {
    var prefix = new RegExp('^' + peak.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(\\(\\d+\\s*m\\))?\\s*,?\\s*');
    var rest = climb.replace(prefix, '');
    if (rest === climb) return climb; // peak is mentioned later in the line, e.g. a traverse
    return rest || 'smer ni znana';
  }

  // ---------- Photo gallery ----------
  // photos.json is built from the slike/<folder>/ folders by tools/build_photos.py;
  // the folder name is the peak name in lower case with _ instead of spaces.

  function photoFolder(name) {
    return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }

  function photosFor(photos, name) {
    return photos[photoFolder(name)] || photos[name] || [];
  }

  // Caption text with web addresses turned into short links.
  function captionHtml(text) {
    return (text || '').split(/(https?:\/\/[^\s]+)/).map(function (part, i) {
      if (i % 2 === 0) return esc(part);
      var url = part.replace(/[.,;)]+$/, '');
      var tail = part.slice(url.length);
      return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(linkLabel({ url: url })) + '</a>' + esc(tail);
    }).join('');
  }

  // Alt text: the caption without the source note.
  function altText(text) {
    return (text || '').replace(/\s*–\s*(Vir|Foto|Podlaga)[^–]*$/, '').replace(/https?:\/\/\S+/g, '').trim();
  }

  // A gallery item is a photo ({src, caption}) or a YouTube video ({type: 'youtube', id, caption}).
  function youtubeThumb(id) {
    return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg';
  }

  // The large view of one item. A video shows its thumbnail and a play button;
  // the YouTube player is only loaded when the user presses play.
  // Clicking the left/right half of a photo shows the previous/next one.
  function mediaHtml(p) {
    if (p.type === 'youtube') {
      return '<button type="button" class="g-video" data-id="' + esc(p.id) + '" aria-label="Predvajaj video">' +
        '<img class="g-img" src="' + esc(youtubeThumb(p.id)) + '" alt="' + esc(altText(p.caption)) + '">' +
        '<span class="g-play" aria-hidden="true"></span></button>';
    }
    return '<img class="g-img g-photo" src="' + esc(p.src) + '" alt="' + esc(altText(p.caption)) + '">';
  }

  function playVideo(button) {
    var id = button.dataset.id;
    var frame = document.createElement('iframe');
    frame.className = 'g-player';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0';
    frame.title = 'YouTube video';
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    button.replaceWith(frame);
  }

  function thumbsHtml(list, active) {
    return list.map(function (p, i) {
      var video = p.type === 'youtube';
      return '<button type="button" class="g-thumb' + (i === active ? ' active' : '') + (video ? ' is-video' : '') + '" data-i="' + i + '"' +
        ' aria-label="' + (video ? 'Video ' : 'Slika ') + (i + 1) + '">' +
        '<img src="' + esc(video ? youtubeThumb(p.id) : p.src) + '" alt="" loading="lazy"></button>';
    }).join('');
  }

  // Scroll a thumbnail strip so the active thumbnail is visible (never the page or map).
  function revealThumb(strip, t) {
    if (t.offsetLeft < strip.scrollLeft) strip.scrollLeft = t.offsetLeft;
    else if (t.offsetLeft + t.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = t.offsetLeft + t.offsetWidth - strip.clientWidth;
    }
  }

  function galleryItems(gallery) {
    return JSON.parse(gallery.dataset.items);
  }

  function galleryHtml(list, title) {
    if (!list || !list.length) return '';
    list = list.map(function (p) { return typeof p === 'string' ? { src: p, caption: '' } : p; });
    var first = list[0];
    var many = list.length > 1;
    var html = '<div class="gallery' + (many ? '' : ' single') + '" data-index="0" data-title="' + esc(title || '') + '" data-items="' + esc(JSON.stringify(list)) + '">' +
      '<div class="g-frame"><div class="g-media">' + mediaHtml(first) + '</div>' +
      '<button type="button" class="g-expand" title="Odpri galerijo v večjem pogledu" aria-label="Odpri galerijo v večjem pogledu">&#x2922;</button>';
    if (many) {
      html += '<button type="button" class="g-nav g-prev" aria-label="Prejšnja slika">&#8249;</button>' +
        '<button type="button" class="g-nav g-next" aria-label="Naslednja slika">&#8250;</button>' +
        '<span class="g-count">1 / ' + list.length + '</span>';
    }
    html += '</div><div class="g-caption">' + captionHtml(first.caption) + '</div>';
    if (many) html += '<div class="g-thumbs">' + thumbsHtml(list, 0) + '</div>';
    return html + '</div>';
  }

  function showGallerySlide(gallery, i) {
    var items = galleryItems(gallery);
    i = (i + items.length) % items.length;
    var item = items[i];
    gallery.dataset.index = i;
    gallery.querySelector('.g-media').innerHTML = mediaHtml(item); // also stops a playing video
    gallery.querySelector('.g-caption').innerHTML = captionHtml(item.caption);
    var count = gallery.querySelector('.g-count');
    if (count) count.textContent = (i + 1) + ' / ' + items.length;
    var thumbs = gallery.querySelectorAll('.g-thumb');
    thumbs.forEach(function (b, j) { b.classList.toggle('active', j === i); });
    if (thumbs[i]) revealThumb(thumbs[i].parentNode, thumbs[i]);
  }

  // ---------- Large gallery viewer ----------

  var viewer = null;

  function buildViewer() {
    var el = document.createElement('div');
    el.className = 'lightbox';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="lb-box">' +
      '<div class="lb-head"><span class="lb-title"></span><span class="lb-count"></span>' +
      '<button type="button" class="lb-close" title="Zapri (Esc)" aria-label="Zapri">&times;</button></div>' +
      '<div class="lb-stage"><div class="lb-media"></div>' +
      '<button type="button" class="g-nav lb-prev" aria-label="Prejšnja slika">&#8249;</button>' +
      '<button type="button" class="g-nav lb-next" aria-label="Naslednja slika">&#8250;</button></div>' +
      '<div class="lb-caption"></div><div class="lb-thumbs g-thumbs"></div></div>';
    document.body.appendChild(el);

    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.closest('.lb-close')) return closeViewer();
      if (e.target.classList.contains('g-photo')) return showViewerSlide(viewer.index + clickSide(e));
      var btn = e.target.closest('button');
      if (!btn) return;
      if (btn.classList.contains('g-video')) playVideo(btn);
      else if (btn.classList.contains('lb-prev')) showViewerSlide(viewer.index - 1);
      else if (btn.classList.contains('lb-next')) showViewerSlide(viewer.index + 1);
      else if (btn.classList.contains('g-thumb')) showViewerSlide(parseInt(btn.dataset.i, 10));
    });
    document.addEventListener('keydown', function (e) {
      if (el.hidden) return;
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowLeft') showViewerSlide(viewer.index - 1);
      else if (e.key === 'ArrowRight') showViewerSlide(viewer.index + 1);
    });
    return { el: el, items: [], index: 0, gallery: null };
  }

  function showViewerSlide(i) {
    var items = viewer.items;
    i = (i + items.length) % items.length;
    viewer.index = i;
    var el = viewer.el;
    el.querySelector('.lb-media').innerHTML = mediaHtml(items[i]);
    el.querySelector('.lb-caption').innerHTML = captionHtml(items[i].caption);
    el.querySelector('.lb-count').textContent = items.length > 1 ? (i + 1) + ' / ' + items.length : '';
    var thumbs = el.querySelectorAll('.g-thumb');
    thumbs.forEach(function (b, j) { b.classList.toggle('active', j === i); });
    if (thumbs[i]) revealThumb(thumbs[i].parentNode, thumbs[i]);
  }

  function openViewer(gallery) {
    if (!viewer) viewer = buildViewer();
    var items = galleryItems(gallery);
    var index = parseInt(gallery.dataset.index, 10) || 0;
    gallery.querySelector('.g-media').innerHTML = mediaHtml(items[index]); // stop a video playing in the popup
    viewer.items = items;
    viewer.gallery = gallery;
    var el = viewer.el;
    el.querySelector('.lb-title').textContent = gallery.dataset.title;
    el.querySelector('.lb-thumbs').innerHTML = items.length > 1 ? thumbsHtml(items, index) : '';
    el.classList.toggle('single', items.length < 2);
    el.hidden = false;
    document.body.classList.add('lightbox-open');
    showViewerSlide(index);
    el.querySelector('.lb-close').focus();
  }

  function closeViewer() {
    viewer.el.hidden = true;
    viewer.el.querySelector('.lb-media').innerHTML = ''; // stops a playing video
    document.body.classList.remove('lightbox-open');
    // Leave the small gallery on the photo that was last viewed.
    if (viewer.gallery && document.body.contains(viewer.gallery)) showGallerySlide(viewer.gallery, viewer.index);
  }

  // -1 for a click on the left half of an element, +1 for the right half.
  function clickSide(e) {
    var r = e.target.getBoundingClientRect();
    return e.clientX < r.left + r.width / 2 ? -1 : 1;
  }

  document.addEventListener('click', function (e) {
    var photo = e.target.classList && e.target.classList.contains('g-photo') && e.target.closest('.gallery');
    if (photo) {
      e.stopPropagation();
      if (galleryItems(photo).length > 1) showGallerySlide(photo, (parseInt(photo.dataset.index, 10) || 0) + clickSide(e));
      return;
    }
    var btn = e.target.closest && e.target.closest('.gallery button');
    if (!btn) return;
    e.stopPropagation();
    var gallery = btn.closest('.gallery');
    if (btn.classList.contains('g-video')) { playVideo(btn); return; }
    if (btn.classList.contains('g-expand')) { openViewer(gallery); return; }
    var i = parseInt(gallery.dataset.index, 10) || 0;
    if (btn.classList.contains('g-prev')) i -= 1;
    else if (btn.classList.contains('g-next')) i += 1;
    else if (btn.classList.contains('g-thumb')) i = parseInt(btn.dataset.i, 10);
    showGallerySlide(gallery, i);
  });

  // ---------- Popup content ----------

  function ascentsHtml(peak) {
    if (!peak.ascents.length) return '';
    return '<ol>' + peak.ascents.map(function (a) {
      var exp = a.expedition;
      return '<li><span class="exp-name">' + esc(exp.name) + '</span>' +
        (exp.month ? ' <span class="month">(' + esc(exp.month) + ')</span>' : '') +
        '<div class="route">' + esc(routeText(peak, a.route)) + '</div>' +
        reportsHtml(exp.reports) + '</li>';
    }).join('') + '</ol>';
  }

  function peakHtml(peak, photos) {
    var elev = peak.elevation && !/\d{4}/.test(peak.name) ? ' <span class="elev">' + peak.elevation + ' m</span>' : '';
    var html = '<div class="popup peak-popup"><div class="popup-head"><h3>' + esc(peak.name) + elev + '</h3>';
    if (peak.lat != null) html += '<div class="coords">' + formatCoords(peak.lat, peak.lon) + '</div>';
    html += '</div>' + galleryHtml(photosFor(photos, peak.name), peak.name);
    html += '<div class="count">Znani vzponi: ' + peak.ascents.length + '</div>';
    html += ascentsHtml(peak);
    return html + '</div>';
  }

  function basecampHtml(exp, photos) {
    var html = '<div class="popup"><h3>Bazni tabor</h3>' +
      '<div class="exp-name">' + esc(exp.name) + '</div>' +
      '<div class="coords">' + formatCoords(exp.basecamp.lat, exp.basecamp.lon) + '</div>';
    if (exp.month) html += '<div>Mesec: ' + esc(exp.month) + '</div>';
    if (exp.basecamp.note) html += '<div class="note">' + esc(exp.basecamp.note) + '</div>';
    html += '<div class="count">Vzponi odprave: ' + exp.climbs.length + '</div>';
    if (exp.climbs.length) {
      html += '<ul>' + exp.climbs.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>';
    }
    html += reportsHtml(exp.reports);
    html += galleryHtml(photosFor(photos, exp.name), 'Bazni tabor – ' + exp.name);
    return html + '</div>';
  }

  function accessPointHtml(point, photos) {
    return '<div class="popup"><h3>' + esc(point.name) + '</h3>' +
      '<div class="coords">' + formatCoords(point.lat, point.lon) + '</div>' +
      (point.note ? '<div class="note">' + esc(point.note) + '</div>' : '') +
      galleryHtml(photosFor(photos, point.name), point.name) + '</div>';
  }

  // Summit found in elevation models that is not in expedition_reports.md.
  function unreportedHtml(lat, lon, props) {
    return '<div class="popup"><h3>Neimenovan vrh <span class="elev">(~' + esc(props.elevation) + ' m)</span></h3>' +
      '<div class="coords">' + formatCoords(lat, lon) + '</div>' +
      '<div>Relativna višina: ~' + esc(props.prominence) + ' m</div>' +
      '<div class="note">V naših podatkih ni zabeleženega vzpona, kar ne pomeni, da vrh ni bil preplezan. ' +
      'Višina je iz modela reliefa; ostri vrhovi so v resnici pogosto okoli 40 m višji.</div></div>';
  }

  // Short version of the peak popup for the hover card.
  function peakPreviewHtml(peak, photos) {
    var photo = photosFor(photos, peak.name)[0];
    var src = photo && (photo.type === 'youtube' ? youtubeThumb(photo.id) : photo.src);
    var exps = peakExpeditions(peak);
    return (src ? '<img src="' + esc(src) + '" alt="">' : '') +
      '<strong>' + esc(peak.name) + '</strong>' +
      (peak.elevation ? ' <span class="muted">' + esc(peak.elevation) + ' m</span>' : '') +
      exps.map(function (exp) { return '<div>' + esc(exp.name) + '</div>'; }).join('');
  }

  // ---------- Hovering and clicking near peaks ----------

  var HIT_RADIUS = { reported: 20, unreported: 17 }; // px from the middle of the icon

  function addSummit(summit) {
    summitMarkers.push(summit);
    function label() { summit.marker.getElement().setAttribute('aria-label', summit.name); }
    if (summit.marker.getElement()) label();
    summit.marker.on('add', label);
  }

  // The summit under the mouse: the icon itself if the mouse is on one, otherwise the nearest within
  // HIT_RADIUS. (Larger icons would overlap their neighbours and catch clicks meant for them.)
  function summitAt(map, event) {
    var target = event.target;
    if (target.closest('.leaflet-popup, .leaflet-control')) return null;
    var visible = summitMarkers.filter(function (s) { return map.hasLayer(s.marker); });
    var icon = target.closest('.map-icon');
    if (icon) return visible.filter(function (s) { return s.marker.getElement() === icon; })[0] || null;
    var mouse = map.mouseEventToContainerPoint(event);
    var best = null, bestDistance = Infinity;
    visible.forEach(function (s) {
      var d = map.latLngToContainerPoint(s.marker.getLatLng()).subtract([0, s.peak ? 8 : 6]).distanceTo(mouse);
      if (d <= (s.peak ? HIT_RADIUS.reported : HIT_RADIUS.unreported) && d < bestDistance) { best = s; bestDistance = d; }
    });
    return best;
  }

  function setupPeakPointer(map) {
    var container = map.getContainer();
    var card = document.createElement('div');
    card.className = 'hover-card';
    card.hidden = true;
    container.appendChild(card);
    var hovered = null, timer = null, pinned = null;

    function hide() {
      clearTimeout(timer);
      hovered = null;
      card.hidden = true;
      container.classList.remove('near-peak');
    }

    // Beside the icon, on the side with more room, and always fully inside the map.
    function show(summit) {
      if (summit.marker.isPopupOpen()) return;
      card.innerHTML = summit.preview();
      card.hidden = false;
      var p = map.latLngToContainerPoint(summit.marker.getLatLng());
      var size = map.getSize();
      var left = p.x < size.x / 2 ? p.x + 20 : p.x - 20 - card.offsetWidth;
      card.style.left = Math.max(4, Math.min(size.x - card.offsetWidth - 4, left)) + 'px';
      card.style.top = Math.max(4, Math.min(size.y - card.offsetHeight - 4, p.y - 8 - card.offsetHeight / 2)) + 'px';
    }

    container.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || e.buttons) return hide(); // touch has no hover; no card while dragging
      var summit = summitAt(map, e);
      if (summit === hovered) return;
      hide();
      if (!summit) return;
      hovered = summit;
      container.classList.add('near-peak');
      timer = setTimeout(function () { show(summit); }, 80); // not for peaks the mouse only passes over
    });
    container.addEventListener('pointerleave', hide);
    map.on('movestart zoomstart popupopen', hide);

    // A click on an icon is handled by Leaflet (opens the popup, a second click closes it).
    // A click just beside one arrives here as a map click, after Leaflet has closed any open popup.
    map.on('preclick', function () {
      pinned = summitMarkers.filter(function (s) { return s.marker.isPopupOpen(); })[0] || null;
    });
    map.on('click', function (e) {
      var summit = summitAt(map, e.originalEvent);
      if (summit && summit !== pinned) summit.marker.openPopup();
    });
  }

  // ---------- Map ----------

  function createMap() {
    var topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution: 'Podatki: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, ' +
        'SRTM | Slog: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
    });
    var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    var satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 18,
      attribution: 'Slike &copy; Esri, Maxar, Earthstar Geographics'
    });

    // Default base map without any text: Esri hillshade + computed contours + OSM glaciers/water/border
    // (added once basemap.geojson has loaded, see startup). The page background shows through the hillshade.
    var hillshade = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 13, // Esri has real hillshade here only up to z13; higher zooms show "Map data not yet available"
      maxZoom: 18,
      opacity: 0.55,
      attribution: 'Senčenje &copy; Esri'
    });
    var clean = L.layerGroup([hillshade, DjangartTerrain.contourLayer()]);

    var map = L.map('map', { layers: [clean], zoomControl: true, maxZoom: 18 }).setView([41.68, 78.95], 11);
    map.createPane('basemapPane').style.zIndex = 250; // above tiles, below the road and markers
    map.cleanBase = clean;
    L.control.scale({ imperial: false }).addTo(map);
    map.baseLayers = {
      'Topografska brez napisov': clean,
      'Topografska (OpenTopoMap, cirilica)': topo,
      'OpenStreetMap': osm,
      'Satelitska (Esri)': satellite
    };
    return map;
  }

  function lineLengthKm(latlngs) {
    var m = 0;
    for (var i = 1; i < latlngs.length; i++) m += latlngs[i - 1].distanceTo(latlngs[i]);
    return m / 1000;
  }

  // Road drawn as a thin yellow line with a dark edge, so it reads on topo and satellite maps alike.
  function roadLayer(geojson) {
    var group = L.layerGroup();
    (geojson.features || []).forEach(function (f) {
      if (!f.geometry || f.geometry.type !== 'LineString') return;
      var latlngs = f.geometry.coordinates.map(function (c) { return L.latLng(c[1], c[0]); });
      var name = (f.properties && f.properties.name) || 'Cesta';
      var source = (f.properties && f.properties.source) || '';
      L.polyline(latlngs, { color: ROAD_STYLE.casing, weight: 5.5, opacity: 0.85, lineCap: 'round', lineJoin: 'round' }).addTo(group);
      L.polyline(latlngs, { color: ROAD_STYLE.fill, weight: 3, opacity: 1, lineCap: 'round', lineJoin: 'round' })
        .bindPopup('<div class="popup"><h3>' + esc(name) + '</h3>' +
          '<div>Dolžina: ' + lineLengthKm(latlngs).toFixed(1) + ' km</div>' +
          (source ? '<div class="coords">Vir: ' + esc(source) + '</div>' : '') + '</div>')
        .addTo(group);
    });
    return group;
  }

  // Latin glacier names, drawn as plain text labels (the base map writes them in Cyrillic).
  function glacierLayer(geojson) {
    var group = L.layerGroup();
    (geojson.features || []).forEach(function (f) {
      if (!f.geometry || f.geometry.type !== 'Point') return;
      var c = f.geometry.coordinates;
      var props = f.properties || {};
      L.marker([c[1], c[0]], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'glacier-label', html: '<span>' + esc(props.name) + '</span>', iconSize: [0, 0] })
      }).addTo(group);
    });
    return group;
  }

  // Small grey hills, always drawn below the reported peaks; shown or hidden with the sidebar checkbox.
  function setupUnreported(map, geojson) {
    if (!geojson) return;
    var group = L.layerGroup([], { attribution: 'Višine: Copernicus DEM &copy; DLR, Airbus, ESA' });
    (geojson.features || []).forEach(function (f) {
      var c = f.geometry.coordinates;
      var marker = L.marker([c[1], c[0]], { icon: summitIcon(f.properties.elevation, null), zIndexOffset: -2000 })
        .bindPopup(unreportedHtml(c[1], c[0], f.properties), { maxWidth: 280 })
        .addTo(group);
      addSummit({
        marker: marker, elevation: f.properties.elevation, peak: null,
        name: 'Neimenovan vrh (~' + f.properties.elevation + ' m)',
        preview: function () {
          return '<strong>Neimenovan vrh</strong> <span class="muted">~' + esc(f.properties.elevation) + ' m</span>' +
            '<div class="muted">Brez zabeleženega vzpona</div>';
        }
      });
    });
    group.getAttribution = function () { return group.options.attribution; };
    var toggle = document.getElementById('toggle-unreported');
    function update() {
      if (toggle.checked) group.addTo(map); else group.remove();
    }
    toggle.addEventListener('change', update);
    document.getElementById('toggle-unreported-row').hidden = false;
    document.getElementById('legend-unreported').hidden = false;
    update();
  }

  // Popups with photos: 440 px wide, narrower on small screens.
  function popupWidth() {
    return Math.max(240, Math.min(440, window.innerWidth - 90));
  }

  function render(map, data, photos, road, glaciers) {
    var roads = road ? roadLayer(road).addTo(map) : null;
    var glacierNames = glaciers ? glacierLayer(glaciers).addTo(map) : null;
    var peakLayer = L.layerGroup().addTo(map);
    var basecampLayer = L.layerGroup().addTo(map);
    var accessLayer = L.layerGroup().addTo(map);
    var markersByPeak = {};
    var basecampMarkers = {};
    var bounds = [];

    data.peaks.forEach(function (peak) {
      var marker = L.marker([peak.lat, peak.lon], { icon: summitIcon(peak.elevation, peak), riseOnHover: true })
        .bindPopup(function () { return peakHtml(peak, photos); }, {
          maxWidth: popupWidth(),
          minWidth: photosFor(photos, peak.name).length ? popupWidth() : 50,
          maxHeight: Math.min(640, window.innerHeight - 120)
        })
        .bindTooltip(esc(peak.name), { permanent: true, direction: 'right', offset: [8, -8], className: 'peak-label' })
        .addTo(peakLayer);
      markersByPeak[peak.id] = marker;
      addSummit({
        marker: marker, elevation: peak.elevation, peak: peak, name: peak.name,
        preview: function () { return peakPreviewHtml(peak, photos); }
      });
      bounds.push([peak.lat, peak.lon]);
    });

    data.expeditions.forEach(function (exp) {
      if (!exp.basecamp) return;
      basecampMarkers[exp.id] = L.marker([exp.basecamp.lat, exp.basecamp.lon], { icon: ICONS.basecamp, title: 'Bazni tabor – ' + exp.name })
        .bindPopup(function () { return basecampHtml(exp, photos); }, { maxWidth: popupWidth(), maxHeight: Math.min(640, window.innerHeight - 120) })
        .addTo(basecampLayer);
      bounds.push([exp.basecamp.lat, exp.basecamp.lon]);
    });

    data.accessPoints.forEach(function (point) {
      L.marker([point.lat, point.lon], { icon: ICONS[point.kind] || ICONS.poi, title: point.name })
        .bindPopup(function () { return accessPointHtml(point, photos); }, { maxWidth: 300 })
        .addTo(accessLayer);
      bounds.push([point.lat, point.lon]);
    });

    var overlays = { 'Vrhovi': peakLayer, 'Bazni tabori': basecampLayer, 'Prelaz in rudnik': accessLayer };
    if (roads) overlays['Cesta'] = roads;
    if (glacierNames) overlays['Imena ledenikov'] = glacierNames;
    L.control.layers(map.baseLayers, overlays, { collapsed: true }).addTo(map);

    if (bounds.length) map.fitBounds(bounds, { padding: [30, 30] });
    return { peaks: markersByPeak, peakLayer: peakLayer, basecamps: basecampMarkers, basecampLayer: basecampLayer };
  }

  // ---------- Sidebar ----------

  function renderSidebar(map, data, photos, layers) {
    var markersByPeak = layers.peaks;
    document.querySelectorAll('.legend-icon[data-icon]').forEach(function (el) {
      el.innerHTML = ICONS[el.dataset.icon].options.html;
    });

    var list = document.getElementById('peak-list');
    var sortSelect = document.getElementById('peak-sort');
    var filterInput = document.getElementById('peak-filter');
    var basecamps = data.expeditions.filter(function (e) { return e.basecamp; });

    document.getElementById('sort-basecamps').innerHTML = basecamps.map(function (exp, i) {
      return '<option value="basecamp-' + i + '">' + esc(exp.name) + '</option>';
    }).join('');

    // Extra sort criteria ("nato po …"), added with the + button, removed with ×.
    var sortExtra = document.getElementById('sort-extra');
    var sortAdd = document.getElementById('sort-add');
    var MAX_EXTRA_SORTS = 3;

    function sortKeys() {
      var keys = [sortSelect.value];
      sortExtra.querySelectorAll('select').forEach(function (sel) {
        if (keys.indexOf(sel.value) === -1) keys.push(sel.value);
      });
      return keys;
    }

    function updateSortAdd() {
      sortAdd.hidden = sortExtra.children.length >= MAX_EXTRA_SORTS;
    }

    function addSortRow() {
      var used = sortKeys();
      var row = document.createElement('div');
      row.className = 'sort-row';
      row.innerHTML = '<span>nato po:</span><select title="Za vrhove, ki so po prejšnjih merilih enaki">' +
        sortSelect.innerHTML + '</select>' +
        '<button type="button" class="sort-remove" title="Odstrani merilo" aria-label="Odstrani merilo">×</button>';
      var sel = row.querySelector('select');
      // Start with the first criterion that is not used yet.
      var free = Array.prototype.filter.call(sel.options, function (o) { return used.indexOf(o.value) === -1; })[0];
      if (free) sel.value = free.value;
      sel.addEventListener('change', renderList);
      row.querySelector('.sort-remove').addEventListener('click', function () {
        row.remove();
        updateSortAdd();
        renderList();
      });
      sortExtra.appendChild(row);
      updateSortAdd();
      renderList();
      sel.focus();
    }

    function firstAscentYear(peak) {
      var years = peak.ascents.map(function (a) { return parseInt(a.expedition.year, 10); }).filter(isFinite);
      return years.length ? Math.min.apply(null, years) : null;
    }

    function longestRoute(peak) {
      var lengths = peak.ascents.map(function (a) { return a.lengthM; }).filter(function (v) { return v != null; });
      return lengths.length ? Math.max.apply(null, lengths) : null;
    }

    // Slovenian plural: 1 vzpon, 2 vzpona, 3–4 vzponi, 5+ vzponov.
    function ascentsLabel(n) {
      var m = n % 100;
      return n + ' ' + (m === 1 ? 'vzpon' : m === 2 ? 'vzpona' : (m === 3 || m === 4) ? 'vzponi' : 'vzponov');
    }

    function formatKm(m) {
      return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
    }

    // Each sort: hint text, a value per peak (null = unknown, listed last),
    // ascending or not, and how to show the value next to the name.
    function sortSpec(key) {
      if (key.indexOf('basecamp-') === 0) {
        var bc = basecamps[parseInt(key.slice(9), 10)];
        var from = L.latLng(bc.basecamp.lat, bc.basecamp.lon);
        return {
          hint: '(zračna razdalja od baznega tabora: ' + bc.name + ')',
          short: 'razdalji od tabora ' + bc.name,
          value: function (p) { return from.distanceTo([p.lat, p.lon]); },
          asc: true,
          show: formatKm
        };
      }
      var specs = {
        'elevation': { hint: '(od najvišjega)', short: 'višini', value: function (p) { return p.elevation; }, asc: false, show: function (v) { return v + ' m'; } },
        'west-east': { hint: '(od zahoda proti vzhodu)', short: 'legi od zahoda proti vzhodu', value: function (p) { return p.lon; }, asc: true, show: function (v) { return v.toFixed(3) + '° E'; } },
        'north-south': { hint: '(od severa proti jugu)', short: 'legi od severa proti jugu', value: function (p) { return p.lat; }, asc: false, show: function (v) { return v.toFixed(3) + '° N'; } },
        'first-ascent': { hint: '(od najzgodnejšega prvega vzpona)', short: 'letu prvega vzpona', value: firstAscentYear, asc: true, show: function (v) { return String(v); } },
        'ascents': { hint: '(od največ znanih vzponov)', short: 'številu znanih vzponov', value: function (p) { return p.ascents.length; }, asc: false, show: ascentsLabel },
        'route-length': { hint: '(najdaljša znana smer; brez podatka na koncu)', short: 'dolžini najdaljše smeri', value: longestRoute, asc: false, show: function (v) { return v >= 1000 ? formatKm(v) : v + ' m'; } }
      };
      return specs[key] || specs.elevation;
    }

    var openPeaks = {}; // ids of expanded list items, kept when the list is re-sorted

    function peakDetailsHtml(peak) {
      var year = firstAscentYear(peak);
      var first = year == null ? null : peak.ascents.filter(function (a) { return parseInt(a.expedition.year, 10) === year; })
        .map(function (a) { return a.expedition.name; })
        .filter(function (n, i, all) { return all.indexOf(n) === i; });
      var longest = longestRoute(peak);
      var rows = [
        ['Višina', peak.elevation ? peak.elevation + ' m' : '–'],
        ['Koordinate', formatCoords(peak.lat, peak.lon)],
        ['Prvi znani vzpon', first ? year + ' – ' + first.join(', ') : '–'],
        ['Najdaljša znana smer', longest == null ? '–' : (longest >= 1000 ? formatKm(longest) : longest + ' m')]
      ];
      var html = '<table class="facts">' + rows.map(function (r) {
        return '<tr><th>' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>';
      }).join('') + '</table>';
      html += galleryHtml(photosFor(photos, peak.name), peak.name);

      if (basecamps.length) {
        var here = L.latLng(peak.lat, peak.lon);
        html += '<div class="sub">Zračna razdalja do baznih taborov</div><table class="facts">' +
          basecamps.map(function (bc) {
            return '<tr><th>' + esc(bc.name) + '</th><td>' + formatKm(here.distanceTo([bc.basecamp.lat, bc.basecamp.lon])) + '</td></tr>';
          }).join('') + '</table>';
      }

      html += '<div class="sub">Znani vzponi: ' + peak.ascents.length + '</div>' + ascentsHtml(peak);
      html += '<button type="button" class="show-on-map">Pokaži na zemljevidu</button>';
      return '<div class="popup">' + html + '</div>';
    }

    function togglePeakDetails(li, peak, open) {
      var box = li.querySelector('.peak-details');
      var row = li.querySelector('.peak-row');
      if (open == null) open = box.hidden;
      if (open && !box.firstChild) {
        box.innerHTML = peakDetailsHtml(peak);
        box.querySelector('.show-on-map').addEventListener('click', function () { focusPeak(peak); });
      }
      box.hidden = !open;
      li.classList.toggle('open', open);
      row.setAttribute('aria-expanded', String(open));
      if (open) openPeaks[peak.id] = true; else delete openPeaks[peak.id];
    }

    function renderList() {
      var specs = sortKeys().map(sortSpec);
      document.getElementById('sort-hint').textContent = specs[0].hint +
        specs.slice(1).map(function (s) { return ', nato po ' + s.short; }).join('');
      var activeId = (list.querySelector(':scope > li.active') || {}).dataset;
      activeId = activeId && activeId.id;

      // Compare by one criterion; unknown values (null) go last.
      function compareBy(s, a, b) {
        var va = s.value(a), vb = s.value(b);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return va === vb ? 0 : (s.asc ? va - vb : vb - va);
      }

      var peaks = data.peaks.slice().sort(function (a, b) {
        for (var i = 0; i < specs.length; i++) {
          var c = compareBy(specs[i], a, b);
          if (c) return c;
        }
        return (b.elevation || 0) - (a.elevation || 0); // remaining ties: higher peak first
      });

      list.innerHTML = '';
      peaks.forEach(function (peak) {
        // Next to the name: always just the height.
        var detail = peak.elevation ? peak.elevation + ' m' : '–';
        var li = document.createElement('li');
        li.dataset.name = peak.name.toLowerCase();
        li.dataset.id = peak.id;
        if (peak.id === activeId) li.classList.add('active');
        li.innerHTML = '<div class="peak-row" role="button" tabindex="0" aria-expanded="false">' +
          '<span class="caret"></span><span class="name">' + esc(peak.name) + '</span>' +
          '<span class="elev">' + esc(detail) + '</span>' +
          '</div><div class="peak-details" hidden></div>';
        var row = li.firstChild;
        row.addEventListener('click', function () { togglePeakDetails(li, peak); });
        row.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePeakDetails(li, peak); }
        });
        list.appendChild(li);
        if (openPeaks[peak.id]) togglePeakDetails(li, peak, true);
      });
      applyFilter();
    }

    function focusPeak(peak) {
      var marker = peak && markersByPeak[peak.id];
      if (!marker || !map.hasLayer(marker)) return;
      map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 13), { duration: 0.8 });
      map.once('moveend', function () { marker.openPopup(); });
      list.querySelectorAll(':scope > li.active').forEach(function (n) { n.classList.toggle('active', n.dataset.id === peak.id); });
      var li = list.querySelector(':scope > li[data-id="' + peak.id + '"]');
      if (li) li.classList.add('active');
      document.body.classList.remove('sidebar-open');
    }

    // ----- Filters (height, expeditions): applied to the map markers and the list -----

    var highBox = document.getElementById('f-high');
    var lowBox = document.getElementById('f-low');
    var expBox = document.getElementById('f-expeditions');
    var peaksById = {};
    data.peaks.forEach(function (p) { peaksById[p.id] = p; });

    var labelToggle = document.getElementById('toggle-labels');

    // Peaks (with coordinates) linked to each climb line of an expedition.
    function climbPeaks(exp, climb) {
      return data.peaks.filter(function (p) {
        return p.ascents.some(function (a) { return a.expedition === exp && a.route === climb; });
      });
    }

    // Each expedition: a checkbox, plus a dropdown with its climbs; a climb links to its peak on the map.
    expBox.innerHTML = data.expeditions.map(function (exp) {
      var climbs = exp.climbs.map(function (climb) {
        var peaks = climbPeaks(exp, climb);
        var attrs = peaks.length ? ' class="exp-climb" data-peak="' + esc(peaks[0].id) + '" title="Pokaži na zemljevidu"'
                                 : ' class="exp-climb unlinked" title="Vrh ni na zemljevidu"';
        return '<li' + attrs + '>' + esc(climb) + '</li>';
      }).join('');
      return '<details class="exp-row" data-id="' + esc(exp.id) + '">' +
        '<summary><input type="checkbox" value="' + esc(exp.id) + '" checked title="Prikaži na zemljevidu">' +
        '<span class="exp-name">' + esc(exp.name) + ' <span class="muted">(' + exp.climbs.length + ')</span></span></summary>' +
        (climbs ? '<ul class="exp-climbs">' + climbs + '</ul>' : '<div class="exp-climbs muted">ni znanih vzponov</div>') +
        '</details>';
    }).join('');
    var expInputs = Array.prototype.slice.call(expBox.querySelectorAll('input'));
    var expRows = Array.prototype.slice.call(expBox.querySelectorAll('.exp-row'));

    expBox.addEventListener('click', function (e) {
      var item = e.target.closest('.exp-climb[data-peak]');
      if (item) focusPeak(peaksById[item.dataset.peak]);
    });

    function selectedExpeditions() {
      var set = {};
      var n = 0;
      expInputs.forEach(function (i) { if (i.checked) { set[i.value] = true; n++; } });
      return { set: set, all: n === expInputs.length, count: n };
    }

    function peakPassesFilters(peak, exps) {
      var high = peak.elevation != null && peak.elevation >= HIGH_PEAK;
      if (high && !highBox.checked) return false;
      if (!high && !lowBox.checked) return false;
      if (exps.all) return true;
      return peak.ascents.some(function (a) { return exps.set[a.expedition.id]; });
    }

    function applyFilter() {
      var q = filterInput.value.trim().toLowerCase();
      var exps = selectedExpeditions();
      var shown = 0;

      data.peaks.forEach(function (peak) {
        var marker = markersByPeak[peak.id];
        var visible = peakPassesFilters(peak, exps);
        if (visible) {
          shown++;
          if (!layers.peakLayer.hasLayer(marker)) layers.peakLayer.addLayer(marker);
        } else if (layers.peakLayer.hasLayer(marker)) {
          marker.closePopup();
          layers.peakLayer.removeLayer(marker);
        }
      });

      // Basecamps follow the expedition filter. If any selected expedition has no known basecamp,
      // the known basecamps of the other expeditions are shown too, in grey, for reference.
      var missingBasecamp = !exps.all && data.expeditions.some(function (exp) {
        return exps.set[exp.id] && !exp.basecamp;
      });
      data.expeditions.forEach(function (exp) {
        var marker = layers.basecamps[exp.id];
        if (!marker) return;
        var own = !!exps.set[exp.id];
        if (own || missingBasecamp) {
          marker.setIcon(own ? ICONS.basecamp : ICONS['basecamp-other']);
          marker.setZIndexOffset(own ? 0 : -1000);
          if (!layers.basecampLayer.hasLayer(marker)) layers.basecampLayer.addLayer(marker);
        } else if (layers.basecampLayer.hasLayer(marker)) {
          marker.closePopup();
          layers.basecampLayer.removeLayer(marker);
        }
      });
      document.getElementById('legend-basecamp-other').hidden = !missingBasecamp;

      list.querySelectorAll(':scope > li').forEach(function (li) {
        var peak = peaksById[li.dataset.id];
        li.hidden = !peakPassesFilters(peak, exps) || (q && li.dataset.name.indexOf(q) === -1);
      });

      map.getContainer().classList.toggle('show-labels', labelToggle.checked || !exps.all);

      document.getElementById('f-exp-summary').textContent =
        exps.all ? 'vse' : exps.count === 0 ? 'nobena' : exps.count + ' od ' + expInputs.length;
      document.getElementById('filter-count').textContent =
        'Na zemljevidu: ' + shown + ' od ' + data.peaks.length + ' vrhov';
    }

    function setAllExpeditions(checked) {
      expInputs.forEach(function (i) { i.checked = checked; });
      expRows.forEach(function (row) { row.open = false; });
      applyFilter();
    }

    // Ticking a single expedition (while not all are selected) opens its list of climbed peaks.
    expInputs.forEach(function (input, i) {
      input.addEventListener('change', function () {
        expRows[i].open = input.checked && !selectedExpeditions().all;
        if (selectedExpeditions().all) expRows.forEach(function (row) { row.open = false; });
      });
    });

    [highBox, lowBox].concat(expInputs).forEach(function (el) { el.addEventListener('change', applyFilter); });
    document.getElementById('f-exp-all').addEventListener('click', function () { setAllExpeditions(true); });
    document.getElementById('f-exp-none').addEventListener('click', function () { setAllExpeditions(false); });

    sortSelect.addEventListener('change', renderList);
    sortAdd.addEventListener('click', addSortRow);
    filterInput.addEventListener('input', applyFilter);
    renderList();

    if (data.unlocatedPeaks.length) {
      document.getElementById('unlocated-section').hidden = false;
      document.getElementById('unlocated-list').innerHTML = data.unlocatedPeaks.map(function (peak) {
        return '<details><summary>' + esc(peak.name) + (peak.elevation ? ' (' + peak.elevation + ' m)' : '') +
          ' – vzponi: ' + peak.ascents.length + '</summary>' + peakHtml(peak, photos) + '</details>';
      }).join('');
    }

    if (data.unmatchedClimbs.length) {
      document.getElementById('unmatched-section').hidden = false;
      document.getElementById('unmatched-list').innerHTML = data.unmatchedClimbs.map(function (u) {
        return '<li>' + esc(u.climb) + ' <em>(' + esc(u.expedition.name) + ')</em></li>';
      }).join('');
    }

    labelToggle.addEventListener('change', applyFilter);

    document.getElementById('sidebar-toggle').addEventListener('click', function () {
      document.body.classList.toggle('sidebar-open');
    });
  }

  // ---------- Startup ----------

  function showError(html) {
    var el = document.getElementById('error');
    el.innerHTML = html;
    el.hidden = false;
  }

  // Optional JSON file: resolves to null when missing or invalid.
  function loadOptionalJson(url) {
    return fetch(url, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  var map = createMap();

  // Images load after the popup opens: re-fit the popup when they do.
  var openPopup = null;
  map.on('popupopen', function (e) { openPopup = e.popup; });
  map.on('popupclose', function () { openPopup = null; });
  // (popup.update() would rebuild the content and load the images again, so only re-fit it.)
  function refitPopup() {
    if (!openPopup || !openPopup.isOpen()) return;
    openPopup._updateLayout();
    openPopup._updatePosition();
    openPopup._adjustPan();
  }
  document.addEventListener('load', function (e) {
    if (e.target.tagName === 'IMG' && e.target.closest('.leaflet-popup')) refitPopup();
  }, true);
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.leaflet-popup .gallery button')) setTimeout(refitPopup, 0);
  });

  Promise.all([
    fetch(DATA_URL, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }),
    loadOptionalJson(PHOTOS_URL),
    loadOptionalJson(ROAD_URL),
    loadOptionalJson(GLACIERS_URL),
    loadOptionalJson(BASEMAP_URL),
    loadOptionalJson(UNREPORTED_URL)
  ]).then(function (results) {
    if (results[4]) map.cleanBase.addLayer(DjangartTerrain.featuresLayer(results[4], 'basemapPane'));
    var data = DjangartParser.parseReport(results[0]);
    var photos = results[1] || {};
    var layers = render(map, data, photos, results[2], results[3]);
    renderSidebar(map, data, photos, layers);
    setupUnreported(map, results[5]);
    setupColourModes(data);
    setupPeakPointer(map);
    if (data.unmatchedClimbs.length) {
      console.info('Vzponi brez povezanega vrha:', data.unmatchedClimbs.map(function (u) { return u.climb; }));
    }
  }).catch(function (err) {
    console.error(err);
    showError('<strong>Podatkov ni bilo mogoče naložiti</strong> (' + esc(err.message) + ').<br>' +
      'Če stran odpirate neposredno iz datoteke, jo zaženite prek lokalnega strežnika: ' +
      '<code>python3 -m http.server</code> in odprite <code>http://localhost:8000</code>.');
  });
})();
