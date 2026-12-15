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
  assert.equal(calc.videoProblem(calc.VIDEO_MAX_BYTES, 122), '');
  assert.match(calc.videoProblem(calc.VIDEO_MAX_BYTES + 1, 10), /100 MB/);
  assert.match(calc.videoProblem(1000, 180), /shorter clip/);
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
