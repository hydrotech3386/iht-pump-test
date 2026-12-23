const { test } = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../js/calc.js');

/* Worked example, synthetic. Same grouping as the Excel masters:
   V = Q / 3600 / (pi * (Dmm/1000/2)^2)
   velocity head = (V2^2 - V1^2) / (2 * g) with g = 9.81
   water power = head * Q * 9.81 / 3600
   input power = A * V * 1.732 * PF * inverterEff / 1000
   overall = water / input, pump = overall / motorEff
   Equal pipe diameters, so velocity head is zero and the g change
   does not move the result. The second case checks that it does. */
const equal = {
  flowAvg: '36', p1: '1', p2: '21', dh: '0.5', volts: '400', amps: '10'
};
const equalSpec = { suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90', inverterEff: '0.97' };

test('equal diameters: powers and efficiencies', () => {
  const r = calc.calcPoint(equal, equalSpec);
  assert.ok(Math.abs(r.v1 - 1.2732395447) < 1e-6);
  assert.ok(Math.abs(r.v2 - r.v1) < 1e-9);
  assert.equal(r.dp, 20);
  assert.equal(r.vh, 0);
  assert.equal(r.head, 20.5);
  assert.ok(Math.abs(r.water - 2.01105) < 1e-9);
  assert.ok(Math.abs(r.input - 5.712136) < 1e-9);
  assert.ok(Math.abs(r.overall - 0.3520661973) < 1e-8);
  assert.ok(Math.abs(r.pump - 0.3911846637) < 1e-8);
  assert.ok(Math.abs(r.a1 - Math.PI * 0.05 * 0.05) < 1e-12);
});

test('different diameters use g = 9.81, not the sheet value 9.8', () => {
  const r = calc.calcPoint(
    { flowAvg: '100', p1: '2', p2: '30', dh: '0.4', volts: '415', amps: '18' },
    { suctionDia: '200', dischargeDia: '100', motorPf: '0.86', motorEff: '92', inverterEff: '98' }
  );
  assert.ok(Math.abs(r.v1 - 0.8841941283) < 1e-6);
  assert.ok(Math.abs(r.v2 - 3.5367765132) < 1e-6);
  assert.ok(Math.abs(r.vh - 0.5977058536) < 1e-6);
  const sheet = calc.velocityHeadSheet(r.v1, r.v2);
  assert.ok(Math.abs(sheet - 0.5983157575) < 1e-6);
  assert.ok(Math.abs(r.vh - sheet) > 0.0005);
  assert.ok(Math.abs(r.head - 28.9977058536) < 1e-6);
  assert.ok(Math.abs(r.water - 7.9018748451) < 1e-6);
  assert.ok(Math.abs(r.input - 10.904180112) < 1e-6);
  assert.equal(calc.asFraction('92'), 0.92);
  assert.equal(calc.asFraction('0.86'), 0.86);
});

test('blank inputs stay blank, and min/max flow are ignored', () => {
  const r = calc.calcPoint({ flowMin: '1', flowMax: '99', flowAvg: '', p1: '1', p2: '5', dh: '0' }, equalSpec);
  assert.equal(r.v1, null);
  assert.equal(r.water, null);
  assert.equal(r.dp, 4);
});

const SAMPLE_CURVE = [
  { flow: 0, head: 40, eff: 0, powerKw: 2.2 },
  { flow: 20, head: 36, eff: 60, powerKw: 4.1 },
  { flow: 45, head: 30.6, eff: 75, powerKw: 5.5 },
  { flow: 70, head: 15, eff: 55, powerKw: 7.4 }
];

test('recommended flows stay on the default percentages and interpolate the curve', () => {
  const r = calc.recommendFlows({
    ratedFlow: 45,
    points: SAMPLE_CURVE,
    minFlow: 0,
    maxFlow: 70
  });
  assert.equal(r.squeezed, false);
  assert.deepEqual(r.flows.map(f => f.flow), [31.5, 38.25, 45, 51.75, 58.5]);
  assert.deepEqual(r.flows.map(f => f.percent), [70, 85, 100, 115, 130]);
  assert.equal(r.flows[2].head, 30.6);
  assert.equal(r.flows[0].head, 33.52);
  assert.equal(r.flows[1].head, 32.06);
  assert.equal(r.flows[3].head, 26.39);
  assert.equal(r.flows[4].head, 22.18);
  assert.equal(r.flows[0].eff, 66.9);
  assert.equal(r.flows[2].eff, 75);
  assert.ok(r.flows.some(f => f.flow === 45));
});

test('clamped flows that pile up are spread across the curve and still include duty', () => {
  const r = calc.recommendFlows({
    ratedFlow: 45,
    points: [
      { flow: 0, head: 40 },
      { flow: 45, head: 30 },
      { flow: 70, head: 15 }
    ]
  });
  assert.equal(r.squeezed, true);
  assert.equal(r.lo, 45);
  assert.equal(r.hi, 70);
  assert.deepEqual(r.flows.map(f => f.flow), [45, 51.25, 57.5, 63.75, 70]);
  assert.ok(r.flows.some(f => f.flow === 45));
});

test('a rated flow with no curve still gives the five percentage points', () => {
  const r = calc.recommendFlows({ ratedFlow: '100', percents: [70, 85, 100, 115, 130] });
  assert.deepEqual(r.flows.map(f => f.flow), [70, 85, 100, 115, 130]);
  assert.ok(r.flows.every(f => f.head === null));
  const forced = calc.recommendFlows({ ratedFlow: 80, percents: [50, 60, 70, 80, 90] });
  assert.ok(forced.flows.some(f => f.flow === 80));
});

test('video limits reject a huge file and a long clip', () => {
  assert.equal(calc.videoProblem(10 * 1024 * 1024, 90), '');
  assert.equal(calc.videoProblem(calc.VIDEO_MAX_BYTES - 1, 122), '');
  assert.match(calc.videoProblem(calc.VIDEO_MAX_BYTES, 10), /100 MB/);
  assert.match(calc.videoProblem(calc.VIDEO_MAX_BYTES + 1, 10), /100 MB/);
  assert.match(calc.videoProblem(1000, 180), /shorter clip/);
});

function curveDoc(name, extra) {
  return Object.assign({
    id: name,
    name: name,
    type: 'application/pdf',
    storagePath: 'pm/projects/demo/' + name
  }, extra || {});
}

test('a pump curve file ranks first and is the only recommendation', () => {
  const ranked = calc.rankCurveDocuments([
    curveDoc('quotation.pdf'),
    curveDoc('MSB drawing.pdf'),
    curveDoc('site photo.jpg', { type: 'image/jpeg' }),
    curveDoc('PK Lee - Pump Curve CR125-2-2 (99142432).pdf'),
    curveDoc('AAA technical data sheet.pdf'),
    curveDoc('pump curve notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
  ], 'CR125-2-2');
  assert.deepEqual(ranked.map(r => r.doc.name), [
    'PK Lee - Pump Curve CR125-2-2 (99142432).pdf',
    'AAA technical data sheet.pdf',
    'MSB drawing.pdf',
    'quotation.pdf',
    'site photo.jpg'
  ]);
  assert.equal(ranked[0].recommend, true);
  assert.equal(ranked.filter(r => r.recommend).length, 1);
  assert.equal(ranked[0].modelHit, true);
  assert.equal(ranked[0].score, 160);
  assert.equal(ranked[1].score, 30);
  assert.equal(ranked[1].recommend, false);
  assert.ok(ranked.every(r => !/\.docx$/.test(r.doc.name)));
});

test('CR125 matches CR 125, and a model match is recommended below a score of 100', () => {
  const spaced = calc.rankCurveDocuments([
    curveDoc('quotation.pdf'),
    curveDoc('CR 125 datasheet.pdf')
  ], 'CR125-2-2');
  assert.equal(spaced[0].doc.name, 'CR 125 datasheet.pdf');
  assert.equal(spaced[0].modelHit, true);
  assert.equal(spaced[0].recommend, true);
  assert.equal(spaced[0].score, 80);
  const hyphen = calc.scoreCurveDocument(curveDoc('CR-125 brochure.pdf'), 'CR125-2-2');
  assert.equal(hyphen.modelHit, true);
  assert.equal(hyphen.score, 60);
  const other = calc.scoreCurveDocument(curveDoc('CR1250 manual.pdf'), 'CR125-2-2');
  assert.equal(other.modelHit, false);
  const short = calc.scoreCurveDocument(curveDoc('page 2.pdf'), 'CR125-2-2');
  assert.equal(short.modelHit, false);
});

test('curve words in the title or description outrank a plain PDF', () => {
  const ranked = calc.rankCurveDocuments([
    curveDoc('quotation.pdf'),
    curveDoc('scan.pdf', { title: 'Performance curve' }),
    curveDoc('plot.pdf', { description: 'Q-H characteristic' }),
    curveDoc('PUMP CURVE.PDF')
  ], 'CR125-2-2');
  assert.deepEqual(ranked.map(r => r.doc.name), [
    'plot.pdf',
    'PUMP CURVE.PDF',
    'scan.pdf',
    'quotation.pdf'
  ]);
  assert.equal(ranked[0].score, 110);
  assert.equal(ranked[0].recommend, true);
  assert.equal(ranked[3].recommend, false);
  const named = calc.scoreCurveDocument(curveDoc('pump characteristic.jpg', { type: 'image/jpeg' }), '');
  assert.equal(named.score, 110);
});

test('with no curve or pump-model match, name order stays and nothing is recommended', () => {
  const ranked = calc.rankCurveDocuments([
    curveDoc('quotation.pdf'),
    curveDoc('site photo.jpg', { type: 'image/jpeg' }),
    curveDoc('MSB drawing.pdf'),
    curveDoc('AAA technical data sheet.pdf'),
    curveDoc('notes.docx', { type: 'application/msword' })
  ], 'CR125-2-2');
  assert.deepEqual(ranked.map(r => r.doc.name), [
    'AAA technical data sheet.pdf',
    'MSB drawing.pdf',
    'quotation.pdf',
    'site photo.jpg'
  ]);
  assert.ok(ranked.every(r => r.recommend === false));
  assert.equal(ranked[0].score, 30);
  assert.equal(ranked[2].score, 10);
});

test('CP-45 matches the whole model, not the short pieces', () => {
  const ranked = calc.rankCurveDocuments([
    curveDoc('CP.pdf'),
    curveDoc('45.pdf'),
    curveDoc('CP 45 manual.pdf'),
    curveDoc('CP45.pdf')
  ], 'CP-45');
  assert.equal(ranked[0].doc.name, 'CP 45 manual.pdf');
  assert.equal(ranked[0].modelHit, true);
  assert.equal(ranked[0].recommend, true);
  assert.equal(ranked[1].doc.name, 'CP45.pdf');
  assert.equal(ranked[1].modelHit, true);
  assert.equal(ranked[1].recommend, false);
  assert.equal(ranked[2].modelHit, false);
  assert.equal(ranked[3].modelHit, false);
});

test('equal scores keep the previous name order', () => {
  const ranked = calc.rankCurveDocuments([
    curveDoc('zeta.pdf'),
    curveDoc('alpha.pdf'),
    curveDoc('mid.pdf')
  ], '');
  assert.deepEqual(ranked.map(r => r.doc.name), ['alpha.pdf', 'mid.pdf', 'zeta.pdf']);
  assert.ok(ranked.every(r => r.score === 10 && r.recommend === false));
});

function cellsOf(row) {
  return Object.fromEntries(row.cells.map(c => [c.key, c]));
}
const fullPoint = {
  n: 1, flowMin: '30', flowMax: '40', flowAvg: '36', p1: '1', p2: '21', dh: '0.5', volts: '400', amps: '10'
};

test('a blank inverter efficiency no longer blanks input power', () => {
  const table = calc.performanceTable([fullPoint], {
    suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90'
  }, 36);
  const c = cellsOf(table.rows[0]);
  assert.equal(c.min.pdf, '30');
  assert.equal(c.max.pdf, '40');
  assert.equal(c.avg.pdf, '36');
  assert.equal(c.water.live, '2.011');
  assert.equal(c.water.pdf, '2.011');
  assert.equal(c.input.live, '5.889');
  assert.equal(c.input.pdf, '5.889');
  assert.equal(c.overall.live, '34.2%');
  assert.equal(c.pump.live, '37.9%');
  assert.equal(table.rows[0].duty, true);
  assert.equal(table.columns.length, 18);
  assert.deepEqual(table.columns.map(col => col.label), [
    'No.', 'Min', 'Max', 'Avg', 'P1 (m)', 'P2 (m)', 'P2-P1', 'H2-H1', 'V1 m/s', 'V2 m/s',
    'Vel. head', 'Total head', 'Volt', 'Amp', 'Water kW', 'Input kW', 'Overall', 'Pump eff'
  ]);
});

test('missing power factor and motor efficiency are named, and an incomplete row stays dashed', () => {
  const noPf = calc.performanceTable([fullPoint], {
    suctionDia: '100', dischargeDia: '100', motorEff: '90'
  }, 36);
  const a = cellsOf(noPf.rows[0]);
  assert.equal(a.input.live, 'enter PF');
  assert.equal(a.input.pdf, '');
  assert.equal(a.overall.live, 'enter PF');
  assert.equal(a.pump.live, 'enter PF');
  assert.equal(a.water.live, '2.011');

  const noMotor = calc.performanceTable([fullPoint], {
    suctionDia: '100', dischargeDia: '100', motorPf: '0.85'
  }, 36);
  const b = cellsOf(noMotor.rows[0]);
  assert.equal(b.input.live, '5.889');
  assert.equal(b.overall.pdf, '34.2%');
  assert.equal(b.pump.live, 'enter motor eff');
  assert.equal(b.pump.pdf, '');

  const partial = calc.performanceTable([{
    n: 2, flowMin: '', flowMax: '', flowAvg: '', p1: '1', p2: '5', dh: '0', volts: '', amps: ''
  }], { suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.9' }, 36);
  const d = cellsOf(partial.rows[0]);
  assert.equal(d.dp.live, '4.00');
  assert.equal(d.water.live, '—');
  assert.equal(d.input.live, '—');
  assert.equal(d.min.live, '—');
  assert.equal(partial.rows[0].duty, false);
});

test('rated efficiency is interpolated on the efficiency curve and deviation is signed', () => {
  const curve = {
    efficiency: [{ flow: 10, eta: 50 }, { flow: 30, eta: 70 }, { flow: 50, eta: 60 }]
  };
  const at = calc.ratedEfficiencyAt(curve, 36);
  assert.equal(at.hint, '');
  assert.ok(Math.abs(at.eta - 67) < 1e-9);
  assert.equal(calc.ratedEfficiencyAt(curve, 10).eta, 50);
  assert.equal(calc.ratedEfficiencyAt(curve, 50).eta, 60);
  assert.equal(calc.ratedEfficiencyAt(curve, 9).hint, 'out of range');
  assert.equal(calc.ratedEfficiencyAt(curve, 51).hint, 'out of range');
  assert.equal(calc.ratedEfficiencyAt(curve, '').hint, '');
  assert.equal(calc.ratedEfficiencyAt(curve, '').eta, null);

  const fromHead = calc.ratedEfficiencyAt({
    points: [{ flow: 0, head: 40, eff: 40 }, { flow: 40, head: 20, eff: 80 }]
  }, 20);
  assert.equal(fromHead.eta, 60);
  assert.equal(calc.ratedEfficiencyAt({
    efficiency: [{ flow: 36, eta: 50 }],
    points: [{ flow: 0, head: 40, eff: 40 }, { flow: 40, head: 20, eff: 80 }]
  }, 20).eta, 60);
  assert.equal(calc.ratedEfficiencyAt({
    efficiency: [{ flow: 36, eta: 55 }, { flow: 40, eta: 50 }],
    points: [{ flow: 0, head: 40, eff: 90 }, { flow: 40, head: 20, eff: 90 }]
  }, 36).eta, 55);
  assert.equal(calc.ratedEfficiencyAt({
    points: [{ flow: 0, head: 40, eff: null }, { flow: 40, head: 10, eff: null }]
  }, 20).hint, 'no eff curve');
  assert.equal(calc.hasEfficiencyCurve({ points: [{ flow: 0, head: 40 }] }), false);

  const table = calc.performanceTable([fullPoint], {
    suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90'
  }, 36, curve);
  const extra = Object.fromEntries(table.rows[0].extra.map(c => [c.key, c]));
  assert.equal(extra.ratedEff.live, '67.0%');
  assert.equal(extra.ratedEff.pdf, '');
  assert.equal(extra.deviation.live, '\u2212' + '29.1');
  assert.equal(extra.deviation.pdf, '');
  assert.equal(extra.deviation.negative, true);
  assert.equal(table.columns.length, 18);
  assert.deepEqual(table.liveColumns.map(c => c.label), ['Rated eff', 'Deviation']);
  assert.equal(table.liveColumns.every(c => c.keyView), true);

  const high = calc.formatDeviation(0.5, 40);
  assert.equal(high.text, '+10.0');
  assert.equal(high.negative, false);
  assert.equal(calc.formatDeviation(0.379, 37.9).text, '0.0');
  assert.equal(calc.formatDeviation(null, 67).text, '');

  const missing = calc.performanceTable([fullPoint], {
    suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90'
  }, 36, { points: [{ flow: 0, head: 30, eff: null }, { flow: 40, head: 10, eff: null }] });
  const blank = Object.fromEntries(missing.rows[0].extra.map(c => [c.key, c]));
  assert.equal(blank.ratedEff.live, '— no eff curve');
  assert.equal(blank.deviation.live, '—');
  const outside = calc.performanceTable([{
    n: 1, flowAvg: '80', p1: '1', p2: '21', dh: '0.5', volts: '400', amps: '10'
  }], {
    suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90'
  }, 36, curve);
  const out = Object.fromEntries(outside.rows[0].extra.map(c => [c.key, c]));
  assert.equal(out.ratedEff.live, '— out of range');
  assert.equal(out.deviation.live, '—');
});

test('the duty mark is the row nearest the rated flow', () => {
  const table = calc.performanceTable([
    { n: 1, flowAvg: '30', p1: '', p2: '', dh: '0', volts: '', amps: '' },
    { n: 2, flowAvg: '40', p1: '', p2: '', dh: '0', volts: '', amps: '' }
  ], { motorPf: '0.85' }, 36);
  assert.equal(table.rows[0].duty, false);
  assert.equal(table.rows[1].duty, true);
});

test('a nameplate power factor is chosen from voltage and frequency and kept in range', () => {
  assert.equal(calc.selectPowerFactor('0.86 at 400 V 50 Hz; 0.82 at 380 V 60 Hz', 400, 50), 0.86);
  assert.equal(calc.selectPowerFactor('0.86 at 400 V 50 Hz; 0.82 at 380 V 60 Hz', 380, 60), 0.82);
  assert.equal(calc.selectPowerFactor('0.84 at 415 V 50 Hz; 0.80 at 400 V 50 Hz', 400, 50), 0.80);
  assert.equal(calc.selectPowerFactor('0.90 at 400 V 60 Hz; 0.88 at 400 V 50 Hz', 400, 50), 0.88);
  assert.equal(calc.selectPowerFactor('0.85/0.82', null, null), 0.85);
  assert.equal(calc.selectPowerFactor('85', null, null), 0.85);
  assert.equal(calc.selectPowerFactor('0.86', 400, 50), 0.86);
  assert.equal(calc.selectPowerFactor(1, null, null), 1);
  assert.equal(calc.selectPowerFactor(0.5, null, null), 0.5);
  assert.equal(calc.selectPowerFactor('0.4', null, null), null);
  assert.equal(calc.selectPowerFactor('1.2', null, null), null);
  assert.equal(calc.selectPowerFactor('', null, null), null);
  assert.equal(calc.selectPowerFactor(null, 400, 50), null);
});

const PLATE_50_60 = [
  'Grundfos MG160MD2-42FF300-H3',
  '15.0 kW',
  '2 pole',
  '50 Hz',
  'Nom.Eff IE3 91.9%',
  'U 380-415/660-690 V',
  'I1/1(FLA) 28,0-26,0/16,2-15,6 A',
  'Imax 31,0-28,5/17,8-17,2 A',
  'n 2930-2950 min-1',
  'Cos phi 0,89-0,87',
  '60 Hz',
  'U 400-480/690 V',
  'FLA 26,9-22,4/15,6',
  'Imax 29,7-24,6/17,2',
  'n 3530-3550',
  'Cos phi 0,89-0,86'
].join('\n');

test('a 50 Hz nameplate is read at 415 V and the 60 Hz column is ignored', () => {
  const r = calc.readMotorPlate(PLATE_50_60);
  assert.equal(r.hz, 50);
  assert.equal(r.voltage, 415);
  assert.equal(r.fla, 26);
  assert.equal(r.imax, 28.5);
  assert.equal(r.pf, 0.87);
  assert.equal(r.speed, 2950);
  assert.equal(r.eff, 91.9);
  assert.equal(r.power, 15);
  assert.equal(r.poles, 2);
  const fields = calc.normalizeMotorPlate({
    ratedV: '380-415/660-690',
    ratedA: '28,0-26,0/16,2-15,6',
    imax: '31,0-28,5/17,8-17,2',
    powerFactor: '0,89-0,87',
    motorEff: '91.9',
    rpm: '2930-2950'
  });
  assert.equal(fields.ratedV, '415');
  assert.equal(fields.fla, '26');
  assert.equal(fields.imax, '28.5');
  assert.equal(fields.powerFactor, '0.87');
  assert.equal(fields.motorEff, '91.9');
  assert.equal(fields.rpm, '2950');
  const onlyFla = calc.normalizeMotorPlate({ ratedV: '400', ratedA: '11' });
  assert.equal(onlyFla.imax, '11');
  assert.equal(onlyFla.fla, '11');
});

test('copying a pump keeps the setup and drops the unit-specific data', () => {
  const setup = calc.copyPumpSetup({
    pumpNo: '1', serial: 'SN-9',
    pump: { make: 'Acme', model: 'CP-100', capacity: '36', head: '20' },
    motor: { make: 'Acme', model: 'M-55', kW: '5.5', maxAmp: '28.5', fla: '26', pf: '0.87', eff: '91.9', voltage: '415', speed: '2950' },
    inverter: { hz: '50', eff: '0.97' },
    suctionDia: '100', dischargeDia: '80',
    media: { photo1: { path: 'secret' } },
    curve: { ratedFlow: 36, points: [{ flow: 0, head: 40 }] },
    curveSource: { source: 'project', storagePath: 'pm/projects/demo/curve.pdf', name: 'curve.pdf', mediaId: 'local-file' }
  }, {
    date: '2020-01-01',
    ratedFlow: 36,
    flowPercents: [70, 85, 100, 115, 130],
    points: [{ n: 1, flowAvg: '36', p1: '1', targetFlow: 31.5, expectedHead: 33.5, expectedEff: 70, targetPercent: 70, media: [{ id: 'pt-photo', path: 'pm/tests/demo/rec/pt.jpg' }] }],
    signatures: { contractor: { image: 'data:image/png' } }
  });
  assert.equal(setup.pump.model, 'CP-100');
  assert.equal(setup.motor.maxAmp, '28.5');
  assert.equal(setup.motor.fla, '26');
  assert.equal(setup.motor.pf, '0.87');
  assert.equal(setup.motor.voltage, '415');
  assert.equal(setup.motor.speed, '2950');
  assert.equal(setup.curve.points[0].head, 40);
  assert.equal(setup.curveSource.storagePath, 'pm/projects/demo/curve.pdf');
  assert.equal(setup.curveSource.mediaId, '');
  assert.equal(setup.perf.ratedFlow, 36);
  assert.equal(setup.perf.points[0].targetFlow, 31.5);
  assert.equal(setup.perf.points[0].flowAvg, '');
  assert.equal(setup.perf.points[0].p1, '');
  assert.deepEqual(setup.perf.points[0].media, []);
  assert.equal(setup.pumpNo, undefined);
  assert.equal(setup.serial, undefined);
  assert.equal(setup.media, undefined);
});

test('a pump set quantity numbers the pumps, and an older set keeps its pump number', () => {
  assert.deepEqual(calc.pumpUnits({ qty: '3', pumpNo: '1' }), ['1', '2', '3']);
  assert.deepEqual(calc.pumpUnits({ qty: 1, pumpNo: '9' }), ['1']);
  assert.deepEqual(calc.pumpUnits({ pumpNo: '7' }), ['7']);
  assert.deepEqual(calc.pumpUnits({}), ['1']);
});

test('a typed head back-calculates discharge P2 and round-trips to 2 decimals', () => {
  const equalSpec = { suctionDia: '100', dischargeDia: '100', motorPf: '0.85', motorEff: '0.90', inverterEff: '0.97' };
  const point = { flowAvg: '36', p1: '1', p2: '21', dh: '0.5', volts: '400', amps: '10' };
  const equal = calc.p2ForHead(point, equalSpec, '22.50');
  assert.equal(equal.ok, true);
  assert.equal(equal.p2, '23');
  const afterEqual = calc.calcPoint(Object.assign({}, point, { p2: equal.p2 }), equalSpec);
  assert.equal(Number(afterEqual.head).toFixed(2), '22.50');

  const unevenSpec = { suctionDia: '200', dischargeDia: '100', motorPf: '0.86', motorEff: '92', inverterEff: '98' };
  const uneven = { flowAvg: '100', p1: '2', p2: '30', dh: '0.4', volts: '415', amps: '18' };
  const typed = calc.p2ForHead(uneven, unevenSpec, '29.00');
  assert.equal(typed.ok, true);
  const afterUneven = calc.calcPoint(Object.assign({}, uneven, { p2: typed.p2 }), unevenSpec);
  assert.equal(Number(afterUneven.head).toFixed(2), '29.00');
  assert.equal(uneven.p1, '2');
  assert.equal(uneven.dh, '0.4');

  const missingP1 = calc.p2ForHead({ flowAvg: '36', p1: '', p2: '21', dh: '0.5' }, equalSpec, '22.50');
  assert.equal(missingP1.ok, false);
  assert.equal(missingP1.hint, 'enter P1');
  const missingFlow = calc.p2ForHead({ flowAvg: '', p1: '1', p2: '21', dh: '0.5' }, equalSpec, '22.50');
  assert.equal(missingFlow.ok, false);
  assert.equal(missingFlow.hint, 'enter flow');
  const missingDia = calc.p2ForHead(point, { motorPf: '0.85' }, '22.50');
  assert.equal(missingDia.ok, false);
  assert.equal(missingDia.hint, 'enter pipe dia');
});

test('alignment tolerance and bearing temperature limit', () => {
  assert.equal(calc.ALIGN_TOL_MM, 0.25);
  assert.equal(calc.TEMP_LIMIT_C, 70);
  assert.equal(calc.overAlign('0.25'), false);
  assert.equal(calc.overAlign('0.26'), true);
  assert.equal(calc.overAlign('-0.30'), true);
  assert.equal(calc.overAlign(''), false);
  assert.equal(calc.overTemp('69.9'), false);
  assert.equal(calc.overTemp('70'), true);
  assert.equal(calc.overTemp('N/A'), false);
  assert.equal(calc.VIB_PARTS.length, 6);
  assert.equal(calc.VIB_PARTS[4].temp, false);
  assert.equal(calc.VIB_PARTS[5].temp, false);
});

test('vibration table takes the highest of X Y Z and leaves blanks blank', () => {
  assert.deepEqual(calc.vibMax({ x: '1.2', y: '3.4', z: '2.0' }), { n: 3.4, text: '3.4' });
  assert.deepEqual(calc.vibMax({ x: '', y: '0.8', z: '' }), { n: 0.8, text: '0.8' });
  assert.deepEqual(calc.vibMax({ x: '', y: '', z: '' }), { n: null, text: '' });
  const table = calc.vibrationTable({
    pumps: [{
      noise: '68',
      parts: [
        { x: '1.1', y: '2.5', z: '0.4', temp: '71' },
        { x: '', y: '', z: '', temp: '' },
        { x: '0.2', y: '0.2', z: '0.1', temp: '65' },
        { x: '', y: '', z: '', temp: '' },
        { x: '0.5', y: '', z: '0.3', temp: '' },
        { x: '', y: '', z: '', temp: '' }
      ]
    }]
  });
  assert.equal(table.length, 1);
  assert.equal(table[0].noise, '68');
  assert.equal(table[0].rows[0].max, '2.5');
  assert.equal(table[0].rows[0].hot, true);
  assert.equal(table[0].rows[0].temp, '71');
  assert.equal(table[0].rows[1].x, '');
  assert.equal(table[0].rows[1].max, '');
  assert.equal(table[0].rows[1].hot, false);
  assert.equal(table[0].rows[4].temp, '');
  assert.equal(table[0].rows[4].hasTemp, false);
  assert.equal(table[0].rows[4].max, '0.5');
  assert.equal(table[0].rows[2].hot, false);
});

test('alignment table marks the largest offset and earthing lists each ohm reading', () => {
  const align = calc.alignmentTable({
    parallel: {
      A: { top: '0.10', side: '-0.40' },
      B: { top: '', side: '0.05' },
      C: { top: '0.40', side: '' },
      D: { top: '', side: '' }
    },
    angular: {
      A: { top: '', side: '' },
      B: { top: '0.12', side: '' },
      C: { top: '', side: '' },
      D: { top: '', side: '' }
    }
  });
  assert.equal(align.parallel.largest.text, '-0.40');
  assert.equal(align.parallel.rows[0].sidePeak, true);
  assert.equal(align.parallel.rows[2].topPeak, true);
  assert.equal(align.parallel.rows[0].topPeak, false);
  assert.equal(align.parallel.rows[1].top, '');
  assert.equal(align.angular.largest.pt, 'B');
  assert.equal(align.angular.rows[1].topPeak, true);
  assert.equal(calc.alignmentTable({}).parallel.largest, null);

  const earth = calc.earthingTable({
    rows: [
      { location: 'MSB', position: 'Point 1', ohm: '1.2' },
      { location: 'Pump house', position: 'Point 2', ohm: 'N/A' },
      { location: 'Tank', position: 'Point 3', ohm: '3.5' },
      { location: 'Tank', position: 'Point 4', ohm: '' }
    ]
  });
  assert.equal(earth.rows[2].ohm, '3.5');
  assert.equal(earth.rows[0].ohm, '1.2');
  assert.equal(earth.rows[1].ohm, 'N/A');
  assert.equal(earth.rows[3].ohm, '');
  assert.equal(Object.prototype.hasOwnProperty.call(earth.rows[2], 'peak'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(earth, 'highest'), false);
  assert.equal(calc.earthingTable({ rows: [{ ohm: '' }] }).rows[0].ohm, '');
});

test('earthing ohm limits match MSB and DB tokens and pass at the limit value', () => {
  assert.equal(calc.EARTH_MSB_DB_LIMIT, 5);
  assert.equal(calc.EARTH_OTHER_LIMIT, 10);
  ['MSB', 'msb', 'MSB 1', 'DB-2', 'Pump house DB', 'Main switch board (MSB)', 'db', 'MSB1'].forEach(loc => {
    assert.equal(calc.earthBoardLocation(loc), true, loc);
    assert.equal(calc.earthOhmLimit(loc), 5, loc);
    assert.equal(calc.earthOhmLimitText(loc), '≤ 5', loc);
  });
  ['SSB', 'Dbox', 'Pump house', 'MSBoard', 'ADBoard', ''].forEach(loc => {
    assert.equal(calc.earthBoardLocation(loc), false, loc);
    assert.equal(calc.earthOhmLimit(loc), 10, loc);
    assert.equal(calc.earthOhmLimitText(loc), '≤ 10', loc);
  });
  assert.equal(calc.overEarthOhm('MSB', '5.0'), false);
  assert.equal(calc.overEarthOhm('MSB', '5'), false);
  assert.equal(calc.overEarthOhm('MSB', '5.01'), true);
  assert.equal(calc.overEarthOhm('DB-2', '6'), true);
  assert.equal(calc.overEarthOhm('Pump house', '6'), false);
  assert.equal(calc.overEarthOhm('Pump house', '10.0'), false);
  assert.equal(calc.overEarthOhm('Pump house', '10'), false);
  assert.equal(calc.overEarthOhm('Pump house', '10.01'), true);
  assert.equal(calc.overEarthOhm('MSB', 'N/A'), false);
  assert.equal(calc.overEarthOhm('MSB', ''), false);
  assert.equal(calc.overEarthOhm('Pump house', 'N/A'), false);

  const table = calc.earthingTable({
    rows: [
      { location: 'MSB', position: 'Point 1', ohm: '6' },
      { location: 'Pump house', position: 'Point 2', ohm: '6' },
      { location: 'DB-2', position: 'Point 3', ohm: '5.0' },
      { location: 'Suction tank', position: 'Point 4', ohm: 'N/A' },
      { location: 'MSB 1', position: 'Point 5', ohm: '5.01' },
      { location: 'Tank', position: 'Point 6', ohm: '10.0' },
      { location: 'Tank', position: 'Point 7', ohm: '10.01' }
    ]
  });
  assert.equal(table.rows[0].limitText, '≤ 5');
  assert.equal(table.rows[0].over, true);
  assert.equal(table.rows[1].limitText, '≤ 10');
  assert.equal(table.rows[1].over, false);
  assert.equal(table.rows[2].over, false);
  assert.equal(table.rows[3].over, false);
  assert.equal(table.rows[4].over, true);
  assert.equal(table.rows[5].over, false);
  assert.equal(table.rows[6].over, true);
  assert.equal(table.rows[6].ohm, '10.01');
});
