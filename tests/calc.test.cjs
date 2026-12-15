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
