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
      return { n: n, flowMin: '', flowMax: '', flowAvg: '', p1: '', p2: '', dh: '0', volts: '', amps: '' };
    });
  }

  function emptyPart() {
    return { x: '', y: '', z: '', temp: '' };
  }

  function emptyVibPump(pumpSetId) {
    return {
      pumpSetId: pumpSetId || '',
      noise: '',
      parts: VIB_PARTS.map(function () { return emptyPart(); })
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

  function videoProblem(size, durationSec) {
    if (typeof size === 'number' && size > VIDEO_MAX_BYTES) {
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
    velocityHeadSheet: velocityHeadSheet,
    overAlign: overAlign,
    overTemp: overTemp,
    emptyPoints: emptyPoints,
    emptyPart: emptyPart,
    emptyVibPump: emptyVibPump,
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
    videoProblem: videoProblem
  };
});
