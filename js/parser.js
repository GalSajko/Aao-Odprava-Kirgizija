/*
 * Parses expedition_reports.md into structured data for the map.
 *
 * Expected structure of the markdown (see expedition_reports.md):
 *   ## Dostop in pomembne lokacije        -> access points ("* Name: 41.67N, 78.81E")
 *   ## <expedition name + year>           -> one expedition, with fields:
 *        * Mesec: ...
 *        * Poročilo: /   or sub-items "  - [text](url)"
 *        * Basecamp: /   or "41.74N, 78.94E" (optionally followed by a note)
 *        * Vzponi: /     or sub-items "  - Peak (5000m), route, grade, length"
 *   ## Vrhovi z znanimi vzponi ...        -> peaks with coordinates ("* Name (5000m), 41.6N, 78.8E")
 *   ### Vrhovi z neznano lokacijo         -> peaks without coordinates ("* Name (5000m)")
 *
 * Climbs are linked to peaks by searching each climb line for the peak names,
 * so a traverse line that names several peaks counts as an ascent of each.
 */
(function (root) {
  'use strict';

  var COORD_RE = /(-?\d+(?:\.\d+)?)\s*N\s*,\s*(-?\d+(?:\.\d+)?)\s*E/;
  var LINK_RE = /\[([^\]]*)\]\(([^)\s]+)\)/;
  var URL_RE = /(https?:\/\/[^\s)]+)/;

  // Strip markdown emphasis/underline markers and surrounding whitespace.
  function clean(text) {
    return text
      .replace(/<\/?u>/gi, '')
      .replace(/\*\*/g, '')
      .replace(/\+\+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isEmpty(value) {
    return !value || /^\/?$/.test(value.trim());
  }

  function slugify(text) {
    return text
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function splitSections(md) {
    var sections = [];
    var current = null;
    md.split(/\r?\n/).forEach(function (line) {
      var h = line.match(/^(#{2,3})\s+(.*?)\s*$/);
      if (h) {
        current = { level: h[1].length, title: clean(h[2]).replace(/:$/, ''), lines: [] };
        sections.push(current);
      } else if (current) {
        current.lines.push(line);
      }
    });
    return sections;
  }

  // "Pik Alexandra (5290m)" -> { name, elevation }; "Pik 5207" -> elevation 5207.
  function parseNameAndElevation(text) {
    text = text.replace(/[\s,;]+$/, '').trim();
    var m = text.match(/^(.*?)\s*\((\d{3,4})\s*m\)$/);
    if (m) return { name: m[1].trim(), elevation: parseInt(m[2], 10) };
    var e = text.match(/(\d{4})/);
    return { name: text, elevation: e ? parseInt(e[1], 10) : null };
  }

  function parseAccessPoints(section) {
    var points = [];
    section.lines.forEach(function (line) {
      var m = line.match(/^\*\s+([^:]+):\s*(.*)$/);
      if (!m) return;
      var c = m[2].match(COORD_RE);
      if (!c) return;
      var label = clean(m[1]);
      var kind = /prelaz|pass/i.test(label) ? 'pass' : /rudnik|mine/i.test(label) ? 'mine' : 'poi';
      var nameMatch = label.match(/^(.*?)\s*\((.*)\)\s*$/);
      points.push({
        id: 'poi-' + slugify(label),
        name: nameMatch ? nameMatch[1] : label,
        note: nameMatch ? nameMatch[2] : '',
        kind: kind,
        lat: parseFloat(c[1]),
        lon: parseFloat(c[2])
      });
    });
    return points;
  }

  function parseExpedition(section) {
    var exp = {
      id: 'exp-' + slugify(section.title),
      name: section.title,
      year: (section.title.match(/(\d{4})/) || [])[1] || '',
      month: '',
      reports: [],
      basecamp: null,
      climbs: []
    };
    var field = null;

    section.lines.forEach(function (line) {
      var top = line.match(/^\*\s+([^:]+):\s*(.*)$/);
      if (top) {
        field = clean(top[1]).toLowerCase();
        var value = clean(top[2]);
        if (field === 'mesec') {
          exp.month = isEmpty(value) ? '' : value;
        } else if (field === 'basecamp') {
          var c = value.match(COORD_RE);
          var note = value.replace(COORD_RE, '').replace(/^[\s\/,]+|[\s,]+$/g, '').replace(/^\((.*)\)$/, '$1');
          if (c) {
            exp.basecamp = { lat: parseFloat(c[1]), lon: parseFloat(c[2]), note: note };
          } else if (note) {
            exp.basecampNote = note;
          }
        } else if (field.indexOf('poro') === 0) {
          addReport(exp, value);
        } else if (field === 'vzponi' && !isEmpty(value)) {
          exp.climbs.push(value);
        }
        return;
      }
      var sub = line.match(/^\s+[-*]\s+(.*)$/);
      if (sub && field) {
        var text = clean(sub[1]);
        if (field.indexOf('poro') === 0) addReport(exp, text);
        else if (field === 'vzponi' && !isEmpty(text)) exp.climbs.push(text);
      }
    });
    return exp;
  }

  function addReport(exp, text) {
    if (isEmpty(text)) return;
    var link = text.match(LINK_RE);
    var url = link ? link[2] : (text.match(URL_RE) || [])[1];
    if (url && !exp.reports.some(function (r) { return r.url === url; })) {
      exp.reports.push({ url: url, label: link && link[1] !== url ? link[1] : '' });
    }
  }

  function parsePeakList(section, withCoords) {
    var peaks = [];
    section.lines.forEach(function (line) {
      var m = line.match(/^\*\s+(.*)$/);
      if (!m) return;
      var text = clean(m[1]);
      var c = text.match(COORD_RE);
      if (withCoords && !c) return;
      var ne = parseNameAndElevation(c ? text.slice(0, c.index) : text);
      peaks.push({
        id: 'peak-' + slugify(ne.name),
        name: ne.name,
        elevation: ne.elevation,
        lat: c ? parseFloat(c[1]) : null,
        lon: c ? parseFloat(c[2]) : null,
        ascents: []
      });
    });
    return peaks;
  }

  // Route length in metres from a climb line, e.g. "700m", "1,300m", "2.5km traverse",
  // "450hm, 600m climbing" (the largest value is used). Peak heights in brackets and
  // peak names such as "Pik 4887" are removed first, so they are not mistaken for lengths.
  function routeLength(climb, matchers) {
    var text = climb;
    matchers.forEach(function (m) { text = text.replace(m.reGlobal, ' '); });
    text = text.replace(/\(\s*\d{3,4}\s*m\s*\)?/g, ' ');
    var best = null;
    var re = /(\d+(?:[.,]\d+)?)\s*(km|hm|m)(?![a-z])/gi;
    var m;
    while ((m = re.exec(text))) {
      var raw = m[1];
      // "1,300" is a thousands separator, "2.5" / "2,5" a decimal.
      var value = /^\d{1,2}[.,]\d{3}$/.test(raw) ? parseFloat(raw.replace(/[.,]/, '')) : parseFloat(raw.replace(',', '.'));
      if (m[2].toLowerCase() === 'km') value *= 1000;
      if (best === null || value > best) best = value;
    }
    return best;
  }

  function linkClimbsToPeaks(expeditions, peaks) {
    var matchers = peaks.map(function (p) {
      var pattern = '(^|[^\\w])' + escapeRegExp(p.name) + '(?![\\w])';
      return { peak: p, re: new RegExp(pattern), reGlobal: new RegExp(pattern, 'g') };
    });
    var unmatched = [];
    expeditions.forEach(function (exp) {
      exp.climbs.forEach(function (climb) {
        var hits = matchers.filter(function (m) { return m.re.test(climb); });
        var length = routeLength(climb, matchers);
        if (!hits.length) unmatched.push({ expedition: exp, climb: climb });
        hits.forEach(function (m) {
          m.peak.ascents.push({ expedition: exp, route: climb, lengthM: length });
        });
      });
    });
    return unmatched;
  }

  function parseReport(md) {
    var sections = splitSections(md);
    var data = { accessPoints: [], expeditions: [], peaks: [], unlocatedPeaks: [], unmatchedClimbs: [] };

    sections.forEach(function (s) {
      if (/^dostop/i.test(s.title)) {
        data.accessPoints = data.accessPoints.concat(parseAccessPoints(s));
      } else if (/^vrhovi z neznano/i.test(s.title)) {
        data.unlocatedPeaks = data.unlocatedPeaks.concat(parsePeakList(s, false));
      } else if (/^vrhovi/i.test(s.title)) {
        data.peaks = data.peaks.concat(parsePeakList(s, true));
      } else if (s.level === 2) {
        data.expeditions.push(parseExpedition(s));
      }
    });

    data.unmatchedClimbs = linkClimbsToPeaks(data.expeditions, data.peaks.concat(data.unlocatedPeaks));
    return data;
  }

  var api = { parseReport: parseReport, slugify: slugify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DjangartParser = api;
})(this);
