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
    emptyVibPump: emptyVibPump
  };
});
