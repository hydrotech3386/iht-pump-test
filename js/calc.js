/* Pump performance calculations for the LAP water-tank forms.
   The Excel masters compute velocity head with g = 9.8 and water power with
   g = 9.81. This app uses 9.81 for both. Input power still uses the sheet's
   1.732, not a longer square root of 3.
   Velocity is flow / 3600 / pipe area. The area is pi * (diameter / 2)^2.
   Excel stores that with parentheses; a decompiler that drops them prints a
   different expression that does not match the sheet's cached results. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.IHTCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const G = 9.81;
  const SQRT3 = 1.732;
  const ALIGN_TOL_MM = 0.25;
  const TEMP_LIMIT_C = 70;
  const VIB_PARTS = [
    { key: 'dePump', label: 'Drive end pump', temp: true },
    { key: 'ndePump', label: 'Non-drive end pump', temp: true },
    { key: 'deMotor', label: 'Drive end motor', temp: true },
    { key: 'ndeMotor', label: 'Non-drive end motor', temp: true },
    { key: 'base', label: 'Base plate', temp: false },
    { key: 'body', label: 'Body motor', temp: false }
  ];

  function num(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim().replace(',', '.');
    if (!s || s === '-' || /^n\/?a$/i.test(s)) return null;
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }

  /* Power factor and efficiencies are stored as fractions on the sheet
     (0.87, 0.98, 0.936) and printed as percents. Accept either. */
  function asFraction(v) {
    const n = num(v);
    if (n === null) return null;
    return n > 1 ? n / 100 : n;
  }

  function pipeAreaM2(diaMm) {
    const d = num(diaMm);
    if (d === null || d <= 0) return null;
    const r = d / 1000 / 2;
    return Math.PI * r * r;
  }

  function velocity(flowM3h, diaMm) {
    const q = num(flowM3h);
    const a = pipeAreaM2(diaMm);
    if (q === null || a === null) return null;
    return q / 3600 / a;
  }

  /* One performance row. Blank inputs stay blank in the result.
     dh (H2-H1, metres) is part of total head; the form defaults it to 0. */
  function calcPoint(point, spec) {
    const q = num(point && point.flowAvg);
    const p1 = num(point && point.p1);
    const p2 = num(point && point.p2);
    const dh = num(point && point.dh);
    const volts = num(point && point.volts);
    const amps = num(point && point.amps);
    const pf = asFraction(spec && spec.motorPf);
    const motorEff = asFraction(spec && spec.motorEff);
    const inverterEff = asFraction(spec && spec.inverterEff);
    const v1 = velocity(q, spec && spec.suctionDia);
    const v2 = velocity(q, spec && spec.dischargeDia);
    const dp = p1 !== null && p2 !== null ? p2 - p1 : null;
    const vh = v1 !== null && v2 !== null ? (v2 * v2 - v1 * v1) / (2 * G) : null;
    const head = dp !== null && dh !== null && vh !== null ? dp + dh + vh : null;
    const water = head !== null && q !== null ? head * q * G / 3600 : null;
    const input = amps !== null && volts !== null && pf !== null && inverterEff !== null
      ? amps * volts * SQRT3 * pf / 1000 * inverterEff
      : null;
    const overall = water !== null && input ? water / input : null;
    const pump = overall !== null && motorEff ? overall / motorEff : null;
    return {
      dp: dp, v1: v1, v2: v2, vh: vh, head: head,
      water: water, input: input, overall: overall, pump: pump,
      a1: pipeAreaM2(spec && spec.suctionDia),
      a2: pipeAreaM2(spec && spec.dischargeDia)
    };
  }

  /* What the sheet would have produced for velocity head, for tests and notes. */
  function velocityHeadSheet(v1, v2) {
    if (v1 === null || v2 === null) return null;
    return (v2 * v2 - v1 * v1) / 2 / 9.8;
  }

  function overAlign(v) {
    const n = num(v);
    return n !== null && Math.abs(n) > ALIGN_TOL_MM;
  }

  function overTemp(v) {
    const n = num(v);
    return n !== null && n >= TEMP_LIMIT_C;
  }

  function emptyPoints() {
    return [1, 2, 3, 4, 5].map(function (n) {
      return { n: n, flowMin: '', flowMax: '', flowAvg: '', p1: '', p2: '', dh: '0', volts: '', amps: '', media: [] };
    });
  }

  function emptyPart() {
    return { x: '', y: '', z: '', temp: '' };
  }

  function emptyVibPump(pumpSetId) {
    return {
      pumpSetId: pumpSetId || '',
      pumpNo: '1',
      noise: '',
      parts: VIB_PARTS.map(function () { return emptyPart(); })
    };
  }

  function shownText(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim();
  }

  /* Highest of the typed X/Y/Z readings. Blank axes are skipped. All blank stays blank. */
  function vibMax(cell) {
    cell = cell || {};
    let bestN = null;
    let bestText = '';
    ['x', 'y', 'z'].forEach(function (axis) {
      const n = num(cell[axis]);
      if (n === null) return;
      if (bestN === null || n > bestN) {
        bestN = n;
        bestText = shownText(cell[axis]);
      }
    });
    return { n: bestN, text: bestText };
  }

  function vibrationTable(rec) {
    rec = rec || {};
    return (rec.pumps || []).map(function (pump, pi) {
      pump = pump || {};
      const rows = VIB_PARTS.map(function (part, i) {
        const cell = (pump.parts && pump.parts[i]) || {};
        const max = vibMax(cell);
        return {
          key: part.key,
          label: part.label,
          x: shownText(cell.x),
          y: shownText(cell.y),
          z: shownText(cell.z),
          max: max.text,
          temp: part.temp ? shownText(cell.temp) : '',
          hot: !!(part.temp && overTemp(cell.temp)),
          hasTemp: !!part.temp
        };
      });
      return { pump: pi + 1, noise: shownText(pump.noise), rows: rows };
    });
  }

  /* Largest absolute Top/Side reading in one alignment table. Ties keep every matching cell. */
  function alignLargest(block) {
    let best = null;
    ['A', 'B', 'C', 'D'].forEach(function (pt) {
      ['top', 'side'].forEach(function (side) {
        const raw = block && block[pt] ? block[pt][side] : '';
        const n = num(raw);
        if (n === null) return;
        const mag = Math.abs(n);
        if (!best || mag > best.mag) {
          best = { mag: mag, n: n, pt: pt, side: side, text: shownText(raw), keys: [pt + ':' + side] };
        } else if (mag === best.mag) {
          best.keys.push(pt + ':' + side);
        }
      });
    });
    return best;
  }

  function alignmentTable(rec) {
    rec = rec || {};
    function axisTable(name, title) {
      const block = rec[name] || {};
      const largest = alignLargest(block);
      const rows = ['A', 'B', 'C', 'D'].map(function (pt) {
        const cell = block[pt] || {};
        return {
          pt: pt,
          top: shownText(cell.top),
          side: shownText(cell.side),
          topPeak: !!(largest && largest.keys.indexOf(pt + ':top') >= 0),
          sidePeak: !!(largest && largest.keys.indexOf(pt + ':side') >= 0)
        };
      });
      return { name: name, title: title, rows: rows, largest: largest };
    }
    return {
      parallel: axisTable('parallel', 'Parallel alignment'),
      angular: axisTable('angular', 'Angular alignment')
    };
  }

  const EARTH_MSB_DB_LIMIT = 5;
  const EARTH_OTHER_LIMIT = 10;

  /* MSB or DB as a whole word or prefix token. Letters after the token
     (Dbox, MSBoard) do not match. Digits and punctuation may follow (MSB1, DB-2). */
  function earthBoardLocation(location) {
    return /(^|[^A-Za-z])(MSB|DB)(?![A-Za-z])/i.test(String(location || ''));
  }

  function earthOhmLimit(location) {
    return earthBoardLocation(location) ? EARTH_MSB_DB_LIMIT : EARTH_OTHER_LIMIT;
  }

  function earthOhmLimitText(location) {
    return '≤ ' + earthOhmLimit(location);
  }

  function overEarthOhm(location, ohm) {
    const n = num(ohm);
    if (n === null) return false;
    return n > earthOhmLimit(location);
  }

  function earthingTable(rec) {
    rec = rec || {};
    const rows = rec.rows || [];
    let bestN = null;
    rows.forEach(function (row) {
      const n = num(row && row.ohm);
      if (n === null) return;
      if (bestN === null || n > bestN) bestN = n;
    });
    return {
      highest: bestN,
      rows: rows.map(function (row, i) {
        row = row || {};
        const n = num(row.ohm);
        const over = overEarthOhm(row.location, row.ohm);
        return {
          n: i + 1,
          location: shownText(row.location),
          position: shownText(row.position),
          ohm: shownText(row.ohm),
          peak: n !== null && bestN !== null && n === bestN,
          limit: earthOhmLimit(row.location),
          limitText: earthOhmLimitText(row.location),
          over: over
        };
      })
    };
  }

  /* Five test flows around the rated duty. 100% is always one of them.
     Outside the curve they are clamped, and if that piles points on a
     limit they are spread across the range with the duty point kept. */
  const DEFAULT_FLOW_PERCENTS = [70, 85, 100, 115, 130];
  const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
  const VIDEO_MAX_SECONDS = 122;

  function roundTo(n, d) {
    if (n === null || n === undefined || !Number.isFinite(n)) return null;
    const p = Math.pow(10, d);
    return Math.round((n + Number.EPSILON) * p) / p;
  }

  function curvePoints(points) {
    return (points || []).map(function (p) {
      return {
        flow: num(p && p.flow),
        head: num(p && p.head),
        eff: num(p && p.eff),
        powerKw: num(p && p.powerKw)
      };
    }).filter(function (p) {
      return p.flow !== null && p.head !== null;
    }).sort(function (a, b) { return a.flow - b.flow; });
  }

  function interpolateAt(points, flow) {
    const q = num(flow);
    if (q === null || !points.length) return { head: null, eff: null, powerKw: null };
    const lerp = function (x, y, t) {
      if (x === null || y === null) return null;
      return x + (y - x) * t;
    };
    if (q <= points[0].flow) {
      return { head: points[0].head, eff: points[0].eff, powerKw: points[0].powerKw };
    }
    const last = points[points.length - 1];
    if (q >= last.flow) return { head: last.head, eff: last.eff, powerKw: last.powerKw };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (q <= b.flow) {
        const span = b.flow - a.flow;
        const t = span ? (q - a.flow) / span : 0;
        return {
          head: lerp(a.head, b.head, t),
          eff: lerp(a.eff, b.eff, t),
          powerKw: lerp(a.powerKw, b.powerKw, t)
        };
      }
    }
    return { head: null, eff: null, powerKw: null };
  }

  function normalizePercents(percents) {
    let list = (percents || []).map(num).filter(function (n) { return n !== null && n > 0; });
    if (!list.length) list = DEFAULT_FLOW_PERCENTS.slice();
    const hasDuty = list.some(function (p) { return Math.abs(p - 100) < 1e-6; });
    if (!hasDuty) {
      let idx = 0;
      let best = Infinity;
      list.forEach(function (p, i) {
        const d = Math.abs(p - 100);
        if (d < best) { best = d; idx = i; }
      });
      list = list.slice();
      list[idx] = 100;
    }
    return list.slice().sort(function (a, b) { return a - b; });
  }

  function recommendFlows(opts) {
    opts = opts || {};
    const rated = num(opts.ratedFlow);
    if (rated === null || rated <= 0) return { flows: [], squeezed: false, lo: null, hi: null, duty: null };
    const pts = curvePoints(opts.points);
    const percents = normalizePercents(opts.percents);
    let lo = num(opts.minFlow);
    let hi = num(opts.maxFlow);
    if (lo === null) {
      const pos = pts.find(function (p) { return p.flow > 0; });
      lo = pos ? pos.flow : (pts.length ? pts[0].flow : null);
    }
    if (hi === null && pts.length) hi = pts[pts.length - 1].flow;
    const hasRange = lo !== null && hi !== null && hi > lo + 1e-9;
    let raw = percents.map(function (p) { return rated * p / 100; });
    let squeezed = false;
    if (hasRange) {
      raw = raw.map(function (f) { return Math.min(hi, Math.max(lo, f)); });
      const collapsed = raw.some(function (f, i) { return i > 0 && f <= raw[i - 1] + 1e-6; });
      if (collapsed && percents.length > 1) {
        squeezed = true;
        const duty = Math.min(hi, Math.max(lo, rated));
        const n = percents.length;
        const even = [];
        for (let i = 0; i < n; i++) even.push(lo + (hi - lo) * i / (n - 1));
        let idx = 0;
        let best = Infinity;
        even.forEach(function (f, i) {
          const d = Math.abs(f - duty);
          if (d < best) { best = d; idx = i; }
        });
        even[idx] = duty;
        even.sort(function (a, b) { return a - b; });
        raw = even;
      }
    }
    const dutyFlow = hasRange ? Math.min(hi, Math.max(lo, rated)) : rated;
    if (!raw.some(function (f) { return Math.abs(f - dutyFlow) < 1e-4; })) {
      raw.push(dutyFlow);
      raw.sort(function (a, b) { return a - b; });
    }
    const flows = raw.map(function (f, i) {
      const at = interpolateAt(pts, f);
      const pct = (f / rated) * 100;
      return {
        flow: roundTo(f, 2),
        head: at.head === null ? null : roundTo(at.head, 2),
        eff: at.eff === null ? null : roundTo(at.eff, 1),
        percent: squeezed || percents[i] == null ? roundTo(pct, 1) : percents[i],
        nominal: !squeezed && percents[i] != null ? percents[i] : null
      };
    });
    return { flows: flows, squeezed: squeezed, lo: lo, hi: hi, duty: roundTo(dutyFlow, 2) };
  }

  /* Project documents offered as a pump curve. The curve reader accepts a
     PDF or an image; anything else stays off the import list. */
  function isCurveReadable(d) {
    if (!d || !d.storagePath) return false;
    const t = String(d.type || '').toLowerCase();
    const n = String(d.name || '').toLowerCase();
    return t === 'application/pdf' || t.indexOf('image/') === 0 || /\.(pdf|png|jpe?g|webp|gif)$/.test(n);
  }

  function curveDocHaystack(doc) {
    doc = doc || {};
    const fields = [doc.name, doc.fileName, doc.filename, doc.title, doc.description];
    const seen = {};
    const parts = [];
    for (let i = 0; i < fields.length; i++) {
      if (fields[i] == null) continue;
      const s = String(fields[i]).trim();
      if (!s) continue;
      const key = s.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      parts.push(key);
    }
    if (!parts.length && doc.storagePath) {
      const base = String(doc.storagePath).split('/').pop();
      if (base) parts.push(base.toLowerCase());
    }
    return parts.join('\n');
  }

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function hasCurveSignal(text) {
    if (text.indexOf('curve') !== -1) return true;
    if (text.indexOf('characteristic') !== -1) return true;
    return /(^|[^a-z0-9])q[^a-z0-9]{0,3}h(?![a-z])/.test(text);
  }

  function hasSheetSignal(text) {
    if (text.indexOf('datasheet') !== -1) return true;
    if (text.indexOf('technical') !== -1) return true;
    return /data[^a-z0-9]{0,3}sheet/.test(text);
  }

  /* "CR 125-2-2" and "CR125-2-2" share the same chunks. A letter run and the
     digits that follow it stay one token, so "CR125" also matches "CR 125". */
  function modelChunks(model) {
    if (model == null) return [];
    const raw = String(model).trim().toLowerCase();
    if (!raw) return [];
    const collapsed = raw
      .replace(/([a-z])[^a-z0-9]+(\d)/g, '$1$2')
      .replace(/(\d)[^a-z0-9]+([a-z])/g, '$1$2');
    return collapsed.split(/[^a-z0-9]+/).filter(Boolean);
  }

  function chunkBody(chunk) {
    const m = /^([a-z]+)(\d+)$/.exec(chunk);
    const tail = '(?![a-z0-9])';
    if (m) return escapeRe(m[1]) + '[^a-z0-9]{0,3}' + escapeRe(m[2]) + tail;
    return escapeRe(chunk) + tail;
  }

  function hasModelSignal(text, model) {
    const chunks = modelChunks(model);
    if (!chunks.length || !text) return false;
    if (chunks.join('').length >= 3) {
      let full = '(^|[^a-z0-9])';
      for (let i = 0; i < chunks.length; i++) {
        if (i) full += '[^a-z0-9]+';
        full += chunkBody(chunks[i]);
      }
      if (new RegExp(full).test(text)) return true;
    }
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk.length < 3 || !/[a-z]/.test(chunk)) continue;
      if (new RegExp('(^|[^a-z0-9])' + chunkBody(chunk)).test(text)) return true;
    }
    return false;
  }

  function scoreCurveDocument(doc, pumpModel) {
    const text = curveDocHaystack(doc);
    const modelHit = hasModelSignal(text, pumpModel);
    let score = 0;
    if (hasCurveSignal(text)) score += 100;
    if (modelHit) score += 50;
    if (hasSheetSignal(text)) score += 20;
    if (isCurveReadable(doc)) score += 10;
    return { score: score, modelHit: modelHit };
  }

  function byDocumentName(a, b) {
    const name = String(a.name || '').localeCompare(String(b.name || ''));
    if (name) return name;
    return String(a.id || '').localeCompare(String(b.id || ''));
  }

  /* Readable project files, highest score first. Equal scores keep name order,
     which is the order the import list used before ranking. The first row is
     recommended only for a curve keyword (score at least 100) or a pump-model
     match. With neither, the name order is left as it was. */
  function rankCurveDocuments(docs, pumpModel) {
    const readable = (Array.isArray(docs) ? docs : []).filter(isCurveReadable);
    readable.sort(byDocumentName);
    const scored = readable.map(function (doc, order) {
      const s = scoreCurveDocument(doc, pumpModel);
      return { doc: doc, score: s.score, modelHit: s.modelHit, order: order, recommend: false };
    });
    const meaningful = scored.some(function (row) { return row.score >= 100 || row.modelHit; });
    if (meaningful) {
      scored.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
      if (scored.length) scored[0].recommend = true;
    }
    return scored;
  }

  /* A blank inverter efficiency is a pump with no inverter, so it must not
     wipe out input power. A typed efficiency is still applied. */
  function resolvePerformanceSpec(spec) {
    spec = spec || {};
    if (asFraction(spec.inverterEff) === null) return Object.assign({}, spec, { inverterEff: 1 });
    return spec;
  }

  function strictPf(n) {
    const x = typeof n === 'number' ? n : parseFloat(n);
    if (!Number.isFinite(x) || x < 0.5 || x > 1) return null;
    return Math.round(x * 1000) / 1000;
  }

  function parsePfEntry(text) {
    const found = [];
    const re = /(\d+(?:[.,]\d+)?)\s*(%)?/g;
    let m;
    const src = String(text);
    while ((m = re.exec(src))) {
      const x = parseFloat(m[1].replace(',', '.'));
      const pf = m[2] === '%' ? strictPf(x / 100) : strictPf(x);
      if (pf !== null) found.push(pf);
    }
    if (!found.length && /^\s*\d+(?:[.,]\d+)?\s*%?\s*$/.test(src)) {
      const x = parseFloat(src.replace(',', '.'));
      const pf = x > 1 && x <= 100 ? strictPf(x / 100) : strictPf(x);
      if (pf !== null) found.push(pf);
    }
    if (!found.length) return null;
    const volt = src.match(/(\d+(?:\.\d+)?)\s*v\b/i);
    const hz = src.match(/(\d+(?:\.\d+)?)\s*hz\b/i);
    return {
      pf: found[0],
      volt: volt ? parseFloat(volt[1]) : null,
      hz: hz ? parseFloat(hz[1]) : null
    };
  }

  /* One power factor from a nameplate reading. Several values (50/60 Hz or
     different voltages) prefer the scanned voltage, then the scanned
     frequency, then the first value that sits between 0.5 and 1. */
  function selectPowerFactor(raw, voltage, frequencyHz) {
    if (raw == null) return null;
    if (typeof raw === 'number') return strictPf(raw);
    const text = String(raw).trim();
    if (!text) return null;
    const chunks = text.split(/\s*;\s*|\n+/);
    const entries = [];
    chunks.forEach(function (chunk) {
      const slash = chunk.split(/\s*\/\s*/);
      if (slash.length > 1 && slash.every(function (part) { return parsePfEntry(part); })) {
        slash.forEach(function (part) { entries.push(parsePfEntry(part)); });
      } else {
        const one = parsePfEntry(chunk);
        if (one) entries.push(one);
      }
    });
    if (!entries.length) return null;
    const volt = num(voltage);
    const freq = num(frequencyHz);
    function score(entry) {
      let s = 0;
      if (volt !== null && entry.volt !== null) {
        const d = Math.abs(entry.volt - volt);
        if (d < 1) s += 100;
        else if (d <= 20) s += 50;
        else s -= 10;
      }
      if (freq !== null && entry.hz !== null) {
        if (Math.abs(entry.hz - freq) < 1) s += 40;
        else s -= 20;
      }
      return s;
    }
    let best = entries[0];
    let bestScore = score(entries[0]);
    for (let i = 1; i < entries.length; i++) {
      const sc = score(entries[i]);
      if (sc > bestScore && sc > 0) { best = entries[i]; bestScore = sc; }
    }
    return best.pf;
  }

  /* Malaysia supply used for motor nameplates: 415 V, 3-phase, 50 Hz. */
  const SUPPLY_V = 415;
  const SUPPLY_HZ = 50;

  function commaDecimals(s) {
    return String(s == null ? '' : s).replace(/(\d),(\d)/g, '$1.$2');
  }
  function rangeList(token) {
    return commaDecimals(token).split(/\s*-\s*/).map(function (part) {
      const m = String(part).match(/(\d+(?:\.\d+)?)/);
      return m ? parseFloat(m[1]) : null;
    }).filter(function (n) { return n !== null && !Number.isNaN(n); });
  }
  function dyGroups(text) {
    const t = commaDecimals(text);
    const m = t.match(/(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?(?:\s*\/\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)*)/);
    if (!m) return [];
    return m[1].split(/\s*\/\s*/).map(rangeList).filter(function (g) { return g.length; });
  }
  function nearestIndex(values, target) {
    let idx = 0, best = Infinity;
    values.forEach(function (v, i) {
      const d = Math.abs(v - target);
      if (d < best) { best = d; idx = i; }
    });
    return idx;
  }
  /* A slash is delta then star. Inside a range, the first number matches the
     first voltage and the second number matches the second. 415 V picks that end. */
  function pickPaired(voltageText, valueText) {
    if (valueText == null || String(valueText).trim() === '') return null;
    const valueGroups = dyGroups(String(valueText));
    if (!valueGroups.length) return null;
    const voltGroups = dyGroups(String(voltageText || ''));
    let g = 0;
    let idx = 0;
    if (voltGroups.length) {
      let best = Infinity;
      voltGroups.forEach(function (group, i) {
        const d = Math.min.apply(null, group.map(function (v) { return Math.abs(v - SUPPLY_V); }));
        if (d < best) { best = d; g = i; }
      });
      idx = nearestIndex(voltGroups[g], SUPPLY_V);
    }
    const chosen = valueGroups[Math.min(g, valueGroups.length - 1)];
    if (!chosen || !chosen.length) return null;
    if (chosen.length === 1) return chosen[0];
    return chosen[Math.min(idx, chosen.length - 1)];
  }
  function hz50Text(text) {
    const t = String(text || '').replace(/\r/g, '');
    const at = t.search(/50\s*Hz/i);
    if (at < 0) return t;
    const rest = t.slice(at);
    const next = rest.slice(1).search(/60\s*Hz/i);
    return next < 0 ? rest : rest.slice(0, next + 1);
  }
  function lineAfter(section, re) {
    const lines = String(section || '').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(re);
      if (m) return lines[i].slice(m.index + m[0].length);
    }
    return '';
  }
  function fmtAmp(n) {
    if (n == null || Number.isNaN(n)) return null;
    const r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }
  function fmtPlain(n) {
    if (n == null || Number.isNaN(n)) return null;
    const r = Math.round(n * 1000) / 1000;
    return String(r);
  }

  /* 50 Hz column only. Paired ranges are read at 415 V (delta, before the slash). */
  function readMotorPlate(text) {
    const section = hz50Text(text);
    const voltageTail = lineAfter(section, /\bU\s+/i) || section;
    const effLine = lineAfter(section, /Eff(?:iciency)?/i);
    const effPct = commaDecimals(effLine).match(/(\d+(?:\.\d+)?)\s*%/);
    const eff = effPct ? parseFloat(effPct[1]) : null;
    const pf = pickPaired(voltageTail, lineAfter(section, /Cos\s*phi\s*/i));
    const kw = String(text || '').match(/(\d+(?:[.,]\d+)?)\s*kW/i);
    const pole = String(text || '').match(/(\d+)\s*pole/i);
    return {
      hz: /50\s*Hz/i.test(text || '') ? 50 : null,
      voltage: pickPaired(voltageTail, voltageTail),
      fla: pickPaired(voltageTail, lineAfter(section, /FLA\)?\s*/i)),
      imax: pickPaired(voltageTail, lineAfter(section, /Imax\s*/i)),
      pf: pf != null && pf >= 0.5 && pf <= 1 ? Math.round(pf * 1000) / 1000 : null,
      speed: pickPaired(voltageTail, lineAfter(section, /\bn\s+(?=\d)/i)),
      eff: eff,
      power: kw ? parseFloat(commaDecimals(kw[1])) : null,
      poles: pole ? Number(pole[1]) : null
    };
  }

  function normalizeMotorPlate(data) {
    const d = Object.assign({}, data || {});
    const fromText = d.plateText ? readMotorPlate(d.plateText) : null;
    const voltageText = d.ratedV != null && String(d.ratedV).trim() !== ''
      ? String(d.ratedV)
      : (fromText && fromText.voltage != null ? String(fromText.voltage) : '');
    function fromField(value, fallback) {
      if (value != null && String(value).trim() !== '') {
        const n = pickPaired(voltageText || String(value), String(value));
        if (n != null) return n;
      }
      return fallback == null ? null : fallback;
    }
    const voltage = fromField(d.ratedV, fromText && fromText.voltage);
    const fla = fromField(d.ratedA, fromText && fromText.fla);
    const imaxField = d.imax != null && String(d.imax).trim() !== '';
    const imax = imaxField ? fromField(d.imax, null) : (fromText ? fromText.imax : null);
    let pf = null;
    if (d.powerFactor != null && String(d.powerFactor).trim() !== '') {
      const s = String(d.powerFactor);
      if (/hz| at /i.test(s)) pf = selectPowerFactor(s, voltage || SUPPLY_V, SUPPLY_HZ);
      else {
        const n = pickPaired(voltageText || String(voltage || SUPPLY_V), s);
        pf = n != null && n >= 0.5 && n <= 1 ? Math.round(n * 1000) / 1000 : selectPowerFactor(s, voltage || SUPPLY_V, SUPPLY_HZ);
      }
    } else if (fromText) pf = fromText.pf;
    const eff = fromField(d.motorEff, fromText && fromText.eff);
    const speed = fromField(d.rpm, fromText && fromText.speed);
    if (voltage != null) d.ratedV = fmtPlain(voltage);
    if (fla != null) d.fla = fmtAmp(fla);
    if (imax != null) d.imax = fmtAmp(imax);
    else if (fla != null) d.imax = fmtAmp(fla);
    else d.imax = null;
    d.powerFactor = pf != null ? String(pf) : null;
    if (eff != null) d.motorEff = fmtPlain(eff);
    if (speed != null) d.rpm = String(Math.round(speed));
    d.hz = (fromText && fromText.hz) || (/50/.test(String(d.hz || '')) ? 50 : (d.hz || null));
    if (d.hz != null) d.hz = String(d.hz);
    return d;
  }

  /* Units 1..qty. An older set with only pumpNo is a single pump of that number. */
  function pumpUnits(set) {
    const q = parseInt(set && set.qty, 10);
    if (q >= 1) {
      const nums = [];
      for (let i = 1; i <= q; i++) nums.push(String(i));
      return nums;
    }
    return [String((set && set.pumpNo) || '1')];
  }

  /* Reusable pump setup. Omits the unit's own number, serial, readings,
     signatures, photos and dates. Curve points and the five target flows stay. */
  function copyPumpSetup(set, perf) {
    set = set || {};
    const pump = set.pump || {};
    const motor = set.motor || {};
    const inv = set.inverter || {};
    const curve = set.curve ? JSON.parse(JSON.stringify(set.curve)) : null;
    let curveSource = null;
    const src = set.curveSource && set.curveSource.storagePath ? set.curveSource : null;
    if (src) {
      curveSource = {
        source: src.source || 'project',
        storagePath: src.storagePath,
        name: src.name || '',
        type: src.type || '',
        mediaId: ''
      };
    }
    const points = emptyPoints().map(function (pt, i) {
      const s = (perf && perf.points && perf.points[i]) || {};
      pt.targetFlow = s.targetFlow != null ? s.targetFlow : '';
      pt.expectedHead = s.expectedHead != null ? s.expectedHead : '';
      pt.expectedEff = s.expectedEff != null ? s.expectedEff : '';
      pt.targetPercent = s.targetPercent != null ? s.targetPercent : '';
      return pt;
    });
    return {
      pump: {
        make: pump.make || '', model: pump.model || '',
        capacity: pump.capacity || '', head: pump.head || ''
      },
      motor: {
        make: motor.make || '', model: motor.model || '', kW: motor.kW || '',
        maxAmp: motor.maxAmp || '', fla: motor.fla || '', pf: motor.pf || '',
        eff: motor.eff || '', voltage: motor.voltage || '', speed: motor.speed || ''
      },
      inverter: { hz: inv.hz || '', eff: inv.eff || '' },
      suctionDia: set.suctionDia || '',
      dischargeDia: set.dischargeDia || '',
      curve: curve,
      curveSource: curveSource,
      perf: {
        ratedFlow: perf && perf.ratedFlow != null ? perf.ratedFlow : '',
        flowPercents: perf && Array.isArray(perf.flowPercents) ? perf.flowPercents.slice() : null,
        points: points
      }
    };
  }

  const PERF_COLUMNS = [
    { key: 'n', label: 'No.', keyView: true },
    { key: 'min', label: 'Min', meas: true },
    { key: 'max', label: 'Max', meas: true },
    { key: 'avg', label: 'Avg', keyLabel: 'Flow', keyView: true, meas: true },
    { key: 'p1', label: 'P1 (m)', meas: true },
    { key: 'p2', label: 'P2 (m)', meas: true },
    { key: 'dp', label: 'P2-P1' },
    { key: 'dh', label: 'H2-H1', meas: true },
    { key: 'v1', label: 'V1 m/s' },
    { key: 'v2', label: 'V2 m/s' },
    { key: 'vh', label: 'Vel. head' },
    { key: 'head', label: 'Total head', keyLabel: 'Head', keyView: true },
    { key: 'volts', label: 'Volt', meas: true },
    { key: 'amps', label: 'Amp', keyView: true, meas: true },
    { key: 'water', label: 'Water kW', keyView: true },
    { key: 'input', label: 'Input kW', keyView: true },
    { key: 'overall', label: 'Overall' },
    { key: 'pump', label: 'Pump eff', keyView: true }
  ];

  /* Live results only. The PDF report keeps the 18 columns above. */
  const LIVE_COLUMNS = [
    { key: 'ratedEff', label: 'Rated eff', keyView: true },
    { key: 'deviation', label: 'Deviation', keyView: true }
  ];

  function perfText(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim();
  }
  function perfFixed(n, d) {
    if (n === null || n === undefined || Number.isNaN(n)) return '';
    return Number(n).toFixed(d);
  }
  function perfPct(n) {
    if (n === null || n === undefined || Number.isNaN(n)) return '';
    return (n * 100).toFixed(1) + '%';
  }
  function perfCell(key, pdf, hints) {
    const hint = hints[key];
    return { key: key, pdf: pdf, live: hint ? hint : (pdf === '' ? '—' : pdf), hint: !!hint, negative: false };
  }

  /* Efficiency curve samples. A dedicated efficiency array wins. Older curves
     that stored eta on the Q-H points still work. One point is not a curve. */
  function efficiencySamples(curve) {
    curve = curve || {};
    const take = function (list, etaOf) {
      return (list || []).map(function (p) {
        return { flow: num(p && p.flow), eta: num(etaOf(p)) };
      }).filter(function (p) {
        return p.flow !== null && p.eta !== null;
      }).sort(function (a, b) { return a.flow - b.flow; });
    };
    const dedicated = take(curve.efficiency, function (p) {
      return p && (p.eta != null ? p.eta : p.eff);
    });
    if (dedicated.length >= 2) return dedicated;
    const onHead = take(curvePoints(curve.points), function (p) { return p && p.eff; });
    return onHead.length >= 2 ? onHead : [];
  }

  /* Linear interpolation on the efficiency curve. Endpoints count. Outside
     the drawn curve is out of range: do not extrapolate. */
  function ratedEfficiencyAt(curve, flow) {
    const samples = efficiencySamples(curve);
    if (samples.length < 2) return { eta: null, hint: 'no eff curve' };
    const q = num(flow);
    if (q === null) return { eta: null, hint: '' };
    const first = samples[0];
    const last = samples[samples.length - 1];
    if (q < first.flow || q > last.flow) return { eta: null, hint: 'out of range' };
    if (q === first.flow) return { eta: first.eta, hint: '' };
    if (q === last.flow) return { eta: last.eta, hint: '' };
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      if (q <= b.flow) {
        const span = b.flow - a.flow;
        const t = span ? (q - a.flow) / span : 0;
        return { eta: a.eta + (b.eta - a.eta) * t, hint: '' };
      }
    }
    return { eta: null, hint: 'out of range' };
  }

  function hasEfficiencyCurve(curve) {
    return efficiencySamples(curve).length >= 2;
  }

  /* Site pump eff minus rated eff, in percentage points, from the same
     1-decimal figures the table shows. */
  function formatDeviation(siteFraction, ratedPercent) {
    if (siteFraction === null || ratedPercent === null) return { text: '', negative: false };
    const site = roundTo(siteFraction * 100, 1);
    const rated = roundTo(ratedPercent, 1);
    if (site === null || rated === null) return { text: '', negative: false };
    const delta = roundTo(site - rated, 1);
    if (delta === null) return { text: '', negative: false };
    const abs = Math.abs(delta).toFixed(1);
    const text = delta > 0 ? ('+' + abs) : (delta < 0 ? ('\u2212' + abs) : '0.0');
    return { text: text, negative: delta < 0 };
  }

  /* The PDF performance table and the phone preview. pdf is blank when a
     figure cannot be computed; live says what is missing when the row
     already has the readings and a pump-set value is the gap. */
  function performanceTable(points, spec, ratedFlow, curve) {
    spec = spec || {};
    const pf = asFraction(spec.motorPf);
    const motorEff = asFraction(spec.motorEff);
    const diaMissing = num(spec.suctionDia) === null || num(spec.suctionDia) <= 0
      || num(spec.dischargeDia) === null || num(spec.dischargeDia) <= 0;
    const used = resolvePerformanceSpec(spec);
    const rated = num(ratedFlow);
    let dutyIdx = -1;
    if (rated !== null) {
      let best = Infinity;
      (points || []).forEach(function (pt, i) {
        const q = num(pt && pt.flowAvg);
        if (q === null) return;
        const d = Math.abs(q - rated);
        if (d < best) { best = d; dutyIdx = i; }
      });
    }
    const rows = (points || []).map(function (pt, i) {
      pt = pt || {};
      const r = calcPoint(pt, used);
      const q = num(pt.flowAvg);
      const p1 = num(pt.p1);
      const p2 = num(pt.p2);
      const dh = num(pt.dh);
      const volts = num(pt.volts);
      const amps = num(pt.amps);
      const hints = {};
      if (q !== null && diaMissing) {
        hints.v1 = hints.v2 = hints.vh = 'enter pipe dia';
        if (p1 !== null && p2 !== null && dh !== null) hints.head = hints.water = 'enter pipe dia';
      }
      if (volts !== null && amps !== null && pf === null) {
        hints.input = 'enter PF';
        if (r.water !== null) hints.overall = 'enter PF';
        hints.pump = 'enter PF';
      } else if (r.overall !== null && motorEff === null) {
        hints.pump = 'enter motor eff';
      }
      const rated = ratedEfficiencyAt(curve, q);
      const ratedLive = rated.hint ? ('— ' + rated.hint) : (rated.eta === null ? '—' : (roundTo(rated.eta, 1).toFixed(1) + '%'));
      const dev = formatDeviation(r.pump, rated.eta);
      return {
        duty: i === dutyIdx,
        extra: [
          { key: 'ratedEff', pdf: '', live: ratedLive, hint: !!rated.hint, negative: false },
          { key: 'deviation', pdf: '', live: dev.text || '—', hint: false, negative: dev.negative }
        ],
        cells: [
          perfCell('n', perfText(pt.n), hints),
          perfCell('min', perfText(pt.flowMin), hints),
          perfCell('max', perfText(pt.flowMax), hints),
          perfCell('avg', perfText(pt.flowAvg), hints),
          perfCell('p1', perfText(pt.p1), hints),
          perfCell('p2', perfText(pt.p2), hints),
          perfCell('dp', perfFixed(r.dp, 2), hints),
          perfCell('dh', perfText(pt.dh), hints),
          perfCell('v1', perfFixed(r.v1, 2), hints),
          perfCell('v2', perfFixed(r.v2, 2), hints),
          perfCell('vh', perfFixed(r.vh, 2), hints),
          perfCell('head', perfFixed(r.head, 2), hints),
          perfCell('volts', perfText(pt.volts), hints),
          perfCell('amps', perfText(pt.amps), hints),
          perfCell('water', perfFixed(r.water, 3), hints),
          perfCell('input', perfFixed(r.input, 3), hints),
          perfCell('overall', perfPct(r.overall), hints),
          perfCell('pump', perfPct(r.pump), hints)
        ]
      };
    });
    return { columns: PERF_COLUMNS, liveColumns: LIVE_COLUMNS, rows: rows };
  }

  function displayedHead(point, spec) {
    const r = calcPoint(point, resolvePerformanceSpec(spec));
    if (r.head === null || !Number.isFinite(r.head)) return '';
    return Number(r.head).toFixed(2);
  }

  /* Head is linear in P2: H = (P2 - P1) + (H2 - H1) + (V2^2 - V1^2) / (2g).
     Velocity depends on flow and pipe diameters, not on P2, so
     P2 = H + P1 - (H2 - H1) - velocity head. A typed P2 is kept only when
     calcPoint shows the same head to 2 decimals. */
  function p2ForHead(point, spec, targetHead) {
    point = point || {};
    const h = num(targetHead);
    if (h === null) return { ok: false, p2: '', hint: 'enter a number' };
    const p1 = num(point.p1);
    const dh = num(point.dh);
    const q = num(point.flowAvg);
    if (p1 === null) return { ok: false, p2: '', hint: 'enter P1' };
    if (dh === null) return { ok: false, p2: '', hint: 'enter H2-H1' };
    if (q === null) return { ok: false, p2: '', hint: 'enter flow' };
    const used = resolvePerformanceSpec(spec);
    const v1 = velocity(q, used.suctionDia);
    const v2 = velocity(q, used.dischargeDia);
    if (v1 === null || v2 === null) return { ok: false, p2: '', hint: 'enter pipe dia' };
    const vh = (v2 * v2 - v1 * v1) / (2 * G);
    const want = Number(h).toFixed(2);
    const exact = h + p1 - dh - vh;

    function matches(p2s) {
      return displayedHead(Object.assign({}, point, { p2: p2s }), used) === want;
    }

    const tried = {};
    function consider(p2s) {
      if (p2s === '' || tried[p2s]) return null;
      tried[p2s] = true;
      return matches(p2s) ? p2s : null;
    }

    for (let d = 2; d <= 8; d++) {
      const hit = consider(String(Number(exact.toFixed(d))));
      if (hit !== null) return { ok: true, p2: hit, hint: '' };
    }
    const full = consider(String(exact));
    if (full !== null) return { ok: true, p2: full, hint: '' };

    let lo = exact - 1;
    let hi = exact + 1;
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      const shown = displayedHead(Object.assign({}, point, { p2: mid }), used);
      if (!shown) break;
      if (shown === want) {
        const hit = consider(String(mid)) || consider(String(Number(mid.toFixed(8))));
        if (hit !== null) return { ok: true, p2: hit, hint: '' };
      }
      if (Number(shown) < Number(want)) lo = mid;
      else hi = mid;
    }
    return { ok: false, p2: '', hint: 'cannot solve P2' };
  }

  /* Manual calibration of a manufacturer curve image. Two flow-axis marks
     and two head-axis marks, each with the value printed on the chart.
     Linear axes. The fit is affine, so a slightly rotated or skewed photo
     still maps flow and head onto the picture. Coordinates may be pixels
     or fractions of the image; the same units come back from the map. */
  function markPoint(p) {
    if (!p) return null;
    const x = num(p.x);
    const y = num(p.y);
    const value = num(p.value);
    if (x === null || y === null || value === null) return null;
    return { x: x, y: y, value: value };
  }

  function lineIntersect(a, b, c, d) {
    const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return null;
    const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }

  function fitCurveMap(cal) {
    cal = cal || {};
    const flow = (cal.flow || []).map(markPoint);
    const head = (cal.head || []).map(markPoint);
    if (flow.length < 2 || head.length < 2 || !flow[0] || !flow[1] || !head[0] || !head[1]) return null;
    const dQ = flow[1].value - flow[0].value;
    const dH = head[1].value - head[0].value;
    if (Math.abs(dQ) < 1e-9 || Math.abs(dH) < 1e-9) return null;
    const qVec = { x: (flow[1].x - flow[0].x) / dQ, y: (flow[1].y - flow[0].y) / dQ };
    const hVec = { x: (head[1].x - head[0].x) / dH, y: (head[1].y - head[0].y) / dH };
    const det = qVec.x * hVec.y - qVec.y * hVec.x;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-14) return null;
    const origin = lineIntersect(flow[0], flow[1], head[0], head[1]);
    if (!origin) return null;
    const qDen = qVec.x * qVec.x + qVec.y * qVec.y;
    const hDen = hVec.x * hVec.x + hVec.y * hVec.y;
    if (qDen < 1e-18 || hDen < 1e-18) return null;
    const q0 = flow[0].value + ((origin.x - flow[0].x) * qVec.x + (origin.y - flow[0].y) * qVec.y) / qDen;
    const h0 = head[0].value + ((origin.x - head[0].x) * hVec.x + (origin.y - head[0].y) * hVec.y) / hDen;
    return {
      origin: origin,
      qVec: qVec,
      hVec: hVec,
      q0: q0,
      h0: h0,
      flow: flow,
      head: head
    };
  }

  function mapCurvePoint(map, flow, head) {
    const q = num(flow);
    const h = num(head);
    if (!map || !map.origin || !map.qVec || !map.hVec || q === null || h === null) return null;
    return {
      x: map.origin.x + (q - map.q0) * map.qVec.x + (h - map.h0) * map.hVec.x,
      y: map.origin.y + (q - map.q0) * map.qVec.y + (h - map.h0) * map.hVec.y
    };
  }

  function unmapCurvePoint(map, x, y) {
    const px = num(x);
    const py = num(y);
    if (!map || !map.origin || !map.qVec || !map.hVec || px === null || py === null) return null;
    const det = map.qVec.x * map.hVec.y - map.qVec.y * map.hVec.x;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-14) return null;
    const dx = px - map.origin.x;
    const dy = py - map.origin.y;
    const dq = (dx * map.hVec.y - dy * map.hVec.x) / det;
    const dh = (map.qVec.x * dy - map.qVec.y * dx) / det;
    return { flow: map.q0 + dq, head: map.h0 + dh };
  }

  /* After calibration, the saved Q-H points should land on the plot the
     axis taps describe. Inner tick marks do not span the whole chart, so
     the tap box is grown before a point counts as outside. */
  function curveCalibrationOff(map, points, size) {
    const pts = curvePoints(points);
    if (!map || !map.flow || !map.head || pts.length < 2) return false;
    const taps = map.flow.concat(map.head);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    taps.forEach(function (p) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-6);
    const padX = spanX * 0.55;
    const padY = spanY * 0.55;
    minX -= padX; maxX += padX; minY -= padY; maxY += padY;
    const w = size && num(size.width);
    const h = size && num(size.height);
    let bad = 0;
    pts.forEach(function (p) {
      const pix = mapCurvePoint(map, p.flow, p.head);
      let off = !pix;
      if (pix) {
        if (pix.x < minX || pix.x > maxX || pix.y < minY || pix.y > maxY) off = true;
        if (w !== null && h !== null && w > 0 && h > 0) {
          if (pix.x < -0.06 * w || pix.x > w * 1.06 || pix.y < -0.06 * h || pix.y > h * 1.06) off = true;
        }
      }
      if (off) bad += 1;
    });
    return bad > 0;
  }

  function curveMarkReady(mark, storagePath) {
    if (!mark || !mark.map) return false;
    if (storagePath && mark.storagePath && mark.storagePath !== storagePath) return false;
    return !!(mapCurvePoint(mark.map, mark.map.q0, mark.map.h0));
  }

  function videoProblem(size, durationSec) {
    if (typeof size === 'number' && size >= VIDEO_MAX_BYTES) {
      return 'This video is over 100 MB (' + (size / 1048576).toFixed(0) + ' MB). Record a shorter clip.';
    }
    if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > VIDEO_MAX_SECONDS) {
      const m = Math.floor(durationSec / 60);
      const s = Math.round(durationSec % 60);
      return 'This clip is ' + m + ' min ' + s + ' s, longer than about 2 minutes. Record a shorter clip.';
    }
    return '';
  }

  return {
    G: G,
    SQRT3: SQRT3,
    ALIGN_TOL_MM: ALIGN_TOL_MM,
    TEMP_LIMIT_C: TEMP_LIMIT_C,
    VIB_PARTS: VIB_PARTS,
    num: num,
    asFraction: asFraction,
    pipeAreaM2: pipeAreaM2,
    velocity: velocity,
    calcPoint: calcPoint,
    p2ForHead: p2ForHead,
    resolvePerformanceSpec: resolvePerformanceSpec,
    selectPowerFactor: selectPowerFactor,
    readMotorPlate: readMotorPlate,
    normalizeMotorPlate: normalizeMotorPlate,
    copyPumpSetup: copyPumpSetup,
    pumpUnits: pumpUnits,
    performanceTable: performanceTable,
    ratedEfficiencyAt: ratedEfficiencyAt,
    hasEfficiencyCurve: hasEfficiencyCurve,
    formatDeviation: formatDeviation,
    velocityHeadSheet: velocityHeadSheet,
    overAlign: overAlign,
    overTemp: overTemp,
    emptyPoints: emptyPoints,
    emptyPart: emptyPart,
    emptyVibPump: emptyVibPump,
    vibMax: vibMax,
    vibrationTable: vibrationTable,
    alignLargest: alignLargest,
    alignmentTable: alignmentTable,
    earthingTable: earthingTable,
    EARTH_MSB_DB_LIMIT: EARTH_MSB_DB_LIMIT,
    EARTH_OTHER_LIMIT: EARTH_OTHER_LIMIT,
    earthBoardLocation: earthBoardLocation,
    earthOhmLimit: earthOhmLimit,
    earthOhmLimitText: earthOhmLimitText,
    overEarthOhm: overEarthOhm,
    DEFAULT_FLOW_PERCENTS: DEFAULT_FLOW_PERCENTS,
    VIDEO_MAX_BYTES: VIDEO_MAX_BYTES,
    VIDEO_MAX_SECONDS: VIDEO_MAX_SECONDS,
    roundTo: roundTo,
    curvePoints: curvePoints,
    interpolateAt: interpolateAt,
    recommendFlows: recommendFlows,
    isCurveReadable: isCurveReadable,
    scoreCurveDocument: scoreCurveDocument,
    rankCurveDocuments: rankCurveDocuments,
    fitCurveMap: fitCurveMap,
    mapCurvePoint: mapCurvePoint,
    unmapCurvePoint: unmapCurvePoint,
    curveCalibrationOff: curveCalibrationOff,
    curveMarkReady: curveMarkReady,
    videoProblem: videoProblem
  };
});
