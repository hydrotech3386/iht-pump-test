const { test } = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../js/calc.js');

function pix(q, h, origin, qVec, hVec) {
  return {
    x: origin.x + q * qVec.x + h * hVec.x,
    y: origin.y + q * qVec.y + h * hVec.y
  };
}

test('axis-aligned calibration maps a duty point back onto the chart', () => {
  const origin = { x: 80, y: 520 };
  const qVec = { x: 8.25, y: 0 };
  const hVec = { x: 0, y: -12 };
  const at = (q, h) => pix(q, h, origin, qVec, hVec);
  const map = calc.fitCurveMap({
    flow: [
      Object.assign({ value: 20 }, at(20, 0)),
      Object.assign({ value: 60 }, at(60, 0))
    ],
    head: [
      Object.assign({ value: 10 }, at(0, 10)),
      Object.assign({ value: 30 }, at(0, 30))
    ]
  });
  assert.ok(map);
  const duty = calc.mapCurvePoint(map, 45, 30.6);
  const expect = at(45, 30.6);
  assert.ok(Math.abs(duty.x - expect.x) < 1e-6);
  assert.ok(Math.abs(duty.y - expect.y) < 1e-6);
  const back = calc.unmapCurvePoint(map, duty.x, duty.y);
  assert.ok(Math.abs(back.flow - 45) < 1e-6);
  assert.ok(Math.abs(back.head - 30.6) < 1e-6);
});

test('affine fit follows a slightly rotated and skewed photo', () => {
  const origin = { x: 110, y: 430 };
  const qVec = { x: 7.8, y: 0.55 };
  const hVec = { x: 0.42, y: -9.4 };
  const at = (q, h) => pix(q, h, origin, qVec, hVec);
  const map = calc.fitCurveMap({
    flow: [
      Object.assign({ value: 0 }, at(0, 0)),
      Object.assign({ value: 80 }, at(80, 0))
    ],
    head: [
      Object.assign({ value: 0 }, at(0, 0)),
      Object.assign({ value: 40 }, at(0, 40))
    ]
  });
  assert.ok(map);
  [[10, 36], [45, 30.6], [70, 15]].forEach(([q, h]) => {
    const got = calc.mapCurvePoint(map, q, h);
    const want = at(q, h);
    assert.ok(Math.abs(got.x - want.x) < 1e-6, 'x for ' + q);
    assert.ok(Math.abs(got.y - want.y) < 1e-6, 'y for ' + q);
  });
});

test('the same two flow values cannot make a map', () => {
  assert.equal(calc.fitCurveMap({
    flow: [{ x: 10, y: 10, value: 20 }, { x: 80, y: 10, value: 20 }],
    head: [{ x: 10, y: 80, value: 0 }, { x: 10, y: 20, value: 40 }]
  }), null);
});

test('read curve points inside the plot pass, points off the picture fail', () => {
  const map = calc.fitCurveMap({
    flow: [{ x: 0.30, y: 0.87, value: 20 }, { x: 0.72, y: 0.87, value: 60 }],
    head: [{ x: 0.10, y: 0.67, value: 10 }, { x: 0.10, y: 0.27, value: 30 }]
  });
  const inside = [
    { flow: 0, head: 40 },
    { flow: 20, head: 36 },
    { flow: 45, head: 30.6 },
    { flow: 70, head: 15 }
  ];
  assert.equal(calc.curveCalibrationOff(map, inside, { width: 1, height: 1 }), false);
  const swapped = calc.fitCurveMap({
    flow: [{ x: 0.30, y: 0.87, value: 10 }, { x: 0.72, y: 0.87, value: 30 }],
    head: [{ x: 0.10, y: 0.67, value: 20 }, { x: 0.10, y: 0.27, value: 60 }]
  });
  assert.equal(calc.curveCalibrationOff(swapped, inside, { width: 1, height: 1 }), true);
});

test('a saved mark is ready only for the same curve file', () => {
  const map = calc.fitCurveMap({
    flow: [{ x: 0.2, y: 0.8, value: 0 }, { x: 0.8, y: 0.8, value: 80 }],
    head: [{ x: 0.2, y: 0.8, value: 0 }, { x: 0.2, y: 0.2, value: 40 }]
  });
  const mark = { storagePath: 'pm/tests/demo/set/curve.jpg', map: map };
  assert.equal(calc.curveMarkReady(mark, 'pm/tests/demo/set/curve.jpg'), true);
  assert.equal(calc.curveMarkReady(mark, 'pm/tests/demo/set/other.jpg'), false);
  assert.equal(calc.curveMarkReady(null, 'pm/tests/demo/set/curve.jpg'), false);
});
