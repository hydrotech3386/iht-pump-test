const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const CURVE = path.join(FIX, 'synthetic-grundfos-curve.png');
const PDF = path.join(FIX, 'synthetic-grundfos-curve.pdf');

const IMG = { w: 800, h: 600, L: 80, T: 40, R: 740, B: 520, qMax: 80, hMax: 40 };

function xOf(q) { return IMG.L + (q / IMG.qMax) * (IMG.R - IMG.L); }
function yOf(h) { return IMG.B - (h / IMG.hMax) * (IMG.B - IMG.T); }

function makeCurveFiles(title) {
  execFileSync('python3', ['-c', `
import pymupdf, sys
png, pdf, title = sys.argv[1], sys.argv[2], sys.argv[3]
w, h = 800, 600
L, T, R, B = 80, 40, 740, 520
doc = pymupdf.open()
page = doc.new_page(width=w, height=h)
page.draw_rect(page.rect, color=(1,1,1), fill=(1,1,1))
page.draw_line((L, T), (L, B), color=(0.1,0.1,0.1), width=2)
page.draw_line((L, B), (R, B), color=(0.1,0.1,0.1), width=2)
for q in (0, 20, 40, 60, 80):
    x = L + (q / 80) * (R - L)
    page.draw_line((x, B), (x, B + 8), color=(0.1,0.1,0.1), width=1)
    page.insert_text((x - 8, B + 24), str(q), fontsize=12, color=(0.1,0.1,0.1))
for hv in (0, 10, 20, 30, 40):
    y = B - (hv / 40) * (B - T)
    page.draw_line((L - 8, y), (L, y), color=(0.1,0.1,0.1), width=1)
    page.insert_text((28, y + 4), str(hv), fontsize=12, color=(0.1,0.1,0.1))
pts = [(0, 40), (20, 36), (45, 30.6), (70, 15)]
xy = []
for q, hv in pts:
    xy.append((L + (q / 80) * (R - L), B - (hv / 40) * (B - T)))
for i in range(1, len(xy)):
    page.draw_line(xy[i-1], xy[i], color=(0.05, 0.35, 0.7), width=3)
page.insert_text((220, 28), title, fontsize=14, color=(0.1,0.1,0.1))
page.insert_text((340, 575), "Q m3/h", fontsize=12, color=(0.1,0.1,0.1))
page.insert_text((8, 24), "H m", fontsize=12, color=(0.1,0.1,0.1))
pix = page.get_pixmap(matrix=pymupdf.Matrix(1, 1), alpha=False)
pix.save(png)
doc.save(pdf)
doc.close()
`, CURVE, PDF, title || 'Synthetic Q-H curve'], { encoding: 'utf8' });
}

const CURVE_READING = {
  pumpModel: 'CP-45',
  ratedFlow: 45,
  ratedHead: 30.6,
  speedRpm: 1450,
  minFlow: 0,
  maxFlow: 70,
  notes: 'Synthetic curve for the test.',
  curve: [
    { flow: 0, head: 40, eff: 0, powerKw: 2.2 },
    { flow: 20, head: 36, eff: 60, powerKw: 4.1 },
    { flow: 45, head: 30.6, eff: 75, powerKw: 5.5 },
    { flow: 70, head: 15, eff: 55, powerKw: 7.4 }
  ]
};

async function tapNorm(page, nx, ny) {
  await page.waitForFunction(() => window.__markHit && window.__markHit.width > 20);
  const box = await page.evaluate(() => window.__markHit);
  await page.mouse.click(box.left + nx * box.width, box.top + ny * box.height);
}

async function enterMark(page, nx, ny, value) {
  await tapNorm(page, nx, ny);
  await expect(page.getByTestId('mark-value')).toBeVisible();
  await page.getByTestId('mark-value').fill(String(value));
  await page.getByTestId('mark-next').click();
}

async function overlayMarks(page, testId) {
  return page.getByTestId(testId).evaluateAll(els => els.map(el => ({
    n: el.dataset.n,
    duty: el.dataset.duty || '0',
    x: Number(el.dataset.x),
    y: Number(el.dataset.y)
  })));
}

function inspectManufacturerJpeg(pdfPath, measured, targets) {
  return execFileSync('python3', ['-c', `
import json, pymupdf, sys
pdf, measured, targets = sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3])
doc = pymupdf.open(pdf)
page_text = None
pix = None
for page in doc:
    t = page.get_text()
    if 'Test points on manufacturer curve' in t:
        page_text = t
        images = page.get_images()
        if not images:
            raise SystemExit('manufacturer curve page has no image')
        pix = pymupdf.Pixmap(doc, images[0][0])
        if pix.alpha or pix.n > 3:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        break
if pix is None:
    raise SystemExit('manufacturer curve page not found')
low = page_text.lower()
for word in ('recommended', 'target'):
    if word in low:
        raise SystemExit('manufacturer curve page mentions ' + word)

def sample(nx, ny):
    x = min(pix.width - 1, max(0, int(round(nx * pix.width))))
    y = min(pix.height - 1, max(0, int(round(ny * pix.height))))
    best = None
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            xx = min(pix.width - 1, max(0, x + dx))
            yy = min(pix.height - 1, max(0, y + dy))
            c = pix.pixel(xx, yy)
            if best is None:
                best = c
            # Prefer the marker fill over JPEG fringe.
            if abs(c[0] - 196) + abs(c[1] - 123) + abs(c[2] - 18) < abs(best[0] - 196) + abs(best[1] - 123) + abs(best[2] - 18):
                best = c
    return best

def dist(a, b):
    return ((a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2) ** 0.5

m = sample(measured['x'], measured['y'])
if dist(m, (196, 123, 18)) > 55:
    raise SystemExit('measured marker missing at %s: %s' % (measured, m))
for t in targets:
    c = sample(t['x'], t['y'])
    if dist(c, (233, 69, 96)) < 55:
        raise SystemExit('duty/target red marker still present at %s: %s' % (t, c))
    if dist(c, (15, 52, 96)) < 45:
        raise SystemExit('target blue marker still present at %s: %s' % (t, c))
print('ok', pix.width, pix.height)
`, pdfPath, JSON.stringify(measured), JSON.stringify(targets)], { encoding: 'utf8' });
}

test('calibrate the original curve; set page keeps targets, performance overlay is measured only', async ({ page }) => {
  test.setTimeout(120000);
  makeCurveFiles();
  await page.setViewportSize({ width: 400, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme Pumps');
  await page.locator('#pmodel').fill('CP-45B');
  await page.locator('#pcap').fill('45');
  await page.locator('#phead').fill('30.6');
  await page.locator('#mpf').fill('0.85');
  await page.locator('#meff').fill('0.90');
  await page.locator('#ieff').fill('0.97');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.evaluate(reading => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, CURVE_READING);
  await page.getByTestId('curve-upload').setInputFiles({
    name: 'synthetic-grundfos-curve.png',
    mimeType: 'image/png',
    buffer: fs.readFileSync(CURVE)
  });
  await expect(page.getByTestId('mark-curve')).toBeVisible();
  await page.getByTestId('curve-read').click();
  await expect(page.getByTestId('recommended-flows')).toBeVisible({ timeout: 15000 });

  await page.getByTestId('mark-curve').click();
  await expect(page.getByTestId('mark-calibrator')).toBeVisible();
  await expect(page.getByTestId('mark-instruction')).toHaveText('Tap the 1st flow-axis mark');
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, 'phone_calibration_step.png'), fullPage: false, scale: 'css' });

  await enterMark(page, xOf(20) / IMG.w, yOf(0) / IMG.h, 20);
  await expect(page.getByTestId('mark-instruction')).toHaveText('Tap the 2nd flow-axis mark');
  await enterMark(page, xOf(60) / IMG.w, yOf(0) / IMG.h, 60);
  await expect(page.getByTestId('mark-instruction')).toHaveText('Tap the 1st head-axis mark');
  await enterMark(page, xOf(0) / IMG.w, yOf(10) / IMG.h, 10);
  await enterMark(page, xOf(0) / IMG.w, yOf(30) / IMG.h, 30);

  await expect(page.getByTestId('mark-calibrator')).toHaveCount(0);
  await expect(page.getByTestId('curve-view')).toBeVisible();
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('orig-target')).toHaveCount(5);
  await expect(page.getByTestId('orig-target').nth(2)).toHaveAttribute('data-duty', '1');
  await expect(page.getByTestId('check-calibration')).toHaveCount(0);

  const duty = page.getByTestId('orig-target').nth(2);
  const dx = Number(await duty.getAttribute('data-x'));
  const dy = Number(await duty.getAttribute('data-y'));
  expect(Math.abs(dx - xOf(45) / IMG.w)).toBeLessThan(0.02);
  expect(Math.abs(dy - yOf(30.6) / IMG.h)).toBeLessThan(0.02);

  const saved = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const set = s.pumpSets.find(p => !p.deleted);
    return set && set.curve && set.curve.mark;
  });
  expect(saved.page).toBe(1);
  expect(saved.map.origin).toBeTruthy();
  expect(saved.flow).toHaveLength(2);
  expect(saved.head).toHaveLength(2);

  await page.locator('#curveCard').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, 'phone_marked_original_curve.png'), fullPage: false, scale: 'css' });

  await page.getByRole('button', { name: 'Our chart' }).click();
  await expect(page.getByTestId('original-curve')).toBeHidden();
  await page.getByRole('button', { name: 'Original curve' }).click();
  await expect(page.getByTestId('original-curve')).toBeVisible();

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  const point = key => page.locator('[data-pi="0"][data-pk="' + key + '"]');
  await point('flowAvg').fill('40');
  await point('p1').fill('1');
  await point('p2').fill('33');
  await point('dh').fill('0');
  await page.evaluate(() => window.__iht.flush());

  await page.locator('#bk').click();
  await page.getByRole('button', { name: 'Pump 1 · Acme Pumps · CP-45B' }).click();
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('orig-target')).toHaveCount(5);
  await expect(page.getByTestId('orig-measured')).toHaveCount(0);
  const setTargets = await overlayMarks(page, 'orig-target');
  await page.locator('#curveCard').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, 'phone_marked_original_curve.png'), fullPage: false, scale: 'css' });

  await page.locator('#bk').click();
  await page.locator('[data-test]').click();
  await expect(page.getByTestId('perf-orig-card')).toBeVisible();
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 1');
  await page.getByTestId('perf-orig-fold').locator('summary').click();
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('orig-target')).toHaveCount(0);
  await expect(page.getByTestId('orig-measured')).toHaveCount(1, { timeout: 15000 });
  await expect(page.getByTestId('orig-measured')).toHaveAttribute('data-n', '1');
  const measuredMark = (await overlayMarks(page, 'orig-measured'))[0];
  await page.getByTestId('perf-orig-card').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, 'phone_perf_original_curve.png'), fullPage: false, scale: 'css' });
  await page.screenshot({ path: path.join(ART, 'pump_page_original_curve_measured.png'), fullPage: false, scale: 'css' });

  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const pdfPath = path.join(ART, 'pdf-manufacturer-curve.pdf');
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  const rendered = execFileSync('python3', ['-c', `
import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
out = sys.argv[2]
found = False
for page in doc:
    t = page.get_text()
    if 'Test points on manufacturer curve' in t:
        zoom = 400 / float(page.rect.width)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        if pix.width != 400:
            zoom = zoom * 400 / pix.width
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        pix.save(out)
        print(pix.width)
        found = True
        break
if not found:
    raise SystemExit('manufacturer curve page not found')
`, pdfPath, path.join(ART, 'pdf_manufacturer_curve_page.png')], { encoding: 'utf8' });
  expect(rendered.trim()).toBe('400');
  expect(inspectManufacturerJpeg(pdfPath, measuredMark, setTargets).trim()).toMatch(/^ok /);
});

async function pin(locator) {
  await locator.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
}

async function hideToast(page) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
}

async function fillPoint(page, values) {
  const point = key => page.locator('[data-pi="0"][data-pk="' + key + '"]');
  await point('flowAvg').fill(String(values.flow));
  await point('p1').fill(String(values.p1));
  await point('p2').fill(String(values.p2));
  await point('dh').fill(String(values.dh));
  await page.evaluate(() => window.__iht.flush());
}

async function openPerfCurve(page) {
  await expect(page.getByTestId('perf-orig-fold')).toBeVisible({ timeout: 15000 });
  const fold = page.getByTestId('perf-orig-fold');
  if (!(await fold.evaluate(el => el.open))) await fold.locator('summary').click();
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
}

test('each pump keeps its own measured points on the original curve', async ({ page }) => {
  test.setTimeout(150000);
  makeCurveFiles('CR125-2-2 synthetic Q-H curve');
  await page.setViewportSize({ width: 400, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Grundfos');
  await page.locator('#pmodel').fill('CR125-2-2');
  await page.locator('#pcap').fill('45');
  await page.locator('#phead').fill('30.6');
  await page.getByTestId('pump-qty').fill('2');
  await page.locator('#mpf').fill('0.85');
  await page.locator('#meff').fill('0.90');
  await page.locator('#ieff').fill('0.97');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.evaluate(reading => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, Object.assign({}, CURVE_READING, { pumpModel: 'CR125-2-2' }));
  await page.getByTestId('curve-upload').setInputFiles({
    name: 'synthetic-cr125-2-2-curve.png',
    mimeType: 'image/png',
    buffer: fs.readFileSync(CURVE)
  });
  await expect(page.getByTestId('mark-curve')).toBeVisible();
  await page.getByTestId('curve-read').click();
  await expect(page.getByTestId('recommended-flows')).toBeVisible({ timeout: 15000 });

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('perf-orig-note')).toHaveText('Mark the original curve on the pump set page to see readings here.');
  await page.locator('#bk').click();
  await page.locator('[data-set]').click();

  await page.getByTestId('mark-curve').click();
  await expect(page.getByTestId('mark-calibrator')).toBeVisible();
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await enterMark(page, xOf(20) / IMG.w, yOf(0) / IMG.h, 20);
  await enterMark(page, xOf(60) / IMG.w, yOf(0) / IMG.h, 60);
  await enterMark(page, xOf(0) / IMG.w, yOf(10) / IMG.h, 10);
  await enterMark(page, xOf(0) / IMG.w, yOf(30) / IMG.h, 30);
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('orig-target')).toHaveCount(5);
  await expect(page.getByTestId('orig-measured')).toHaveCount(0);

  await page.locator('#bk').click();
  await page.locator('[data-test]').click();
  await page.getByRole('button', { name: /Pump 1 of 2/ }).click();
  await expect(page.getByRole('button', { name: /Pump 1 of 2/ })).toHaveAttribute('aria-pressed', 'true');
  await fillPoint(page, { flow: 40, p1: 1, p2: 33, dh: 0 });
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 1');
  await openPerfCurve(page);
  await expect(page.getByTestId('orig-target')).toHaveCount(0);
  await expect(page.getByTestId('orig-measured')).toHaveCount(1, { timeout: 15000 });
  const pump1x = Number(await page.getByTestId('orig-measured').getAttribute('data-x'));
  const pump1y = Number(await page.getByTestId('orig-measured').getAttribute('data-y'));

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  await page.getByRole('button', { name: /Pump 2 of 2/ }).click();
  await expect(page.getByRole('button', { name: /Pump 2 of 2/ })).toHaveAttribute('aria-pressed', 'true');
  await fillPoint(page, { flow: 20, p1: 1, p2: 22, dh: 0 });
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 2');
  await openPerfCurve(page);
  await expect(page.getByTestId('orig-target')).toHaveCount(0);
  await expect(page.getByTestId('orig-measured')).toHaveCount(1, { timeout: 15000 });
  const pump2x = Number(await page.getByTestId('orig-measured').getAttribute('data-x'));
  const pump2y = Number(await page.getByTestId('orig-measured').getAttribute('data-y'));
  expect(Math.abs(pump1x - pump2x) + Math.abs(pump1y - pump2y)).toBeGreaterThan(0.05);

  await page.locator('#bk').click();
  await page.locator('[data-set]').click();
  await expect(page.getByTestId('original-curve')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('orig-target')).toHaveCount(5);
  await expect(page.getByTestId('orig-measured')).toHaveCount(0);
  await pin(page.locator('#curveCard'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_set_original_curve_targets.png'), fullPage: false, scale: 'css' });

  await page.locator('#bk').click();
  await page.getByRole('button', { name: /Pump 1 of 2/ }).click();
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 1');
  await openPerfCurve(page);
  await expect(page.getByTestId('orig-target')).toHaveCount(0);
  await expect(page.getByTestId('orig-measured')).toHaveCount(1);
  expect(Number(await page.getByTestId('orig-measured').getAttribute('data-x'))).toBeCloseTo(pump1x, 3);
  expect(Number(await page.getByTestId('orig-measured').getAttribute('data-y'))).toBeCloseTo(pump1y, 3);
  await pin(page.getByTestId('perf-orig-card'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_pump1_original_curve.png'), fullPage: false, scale: 'css' });

  await page.locator('#bk').click();
  await page.getByRole('button', { name: /Pump 2 of 2/ }).click();
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 2');
  await openPerfCurve(page);
  await expect(page.getByTestId('orig-target')).toHaveCount(0);
  await expect(page.getByTestId('orig-measured')).toHaveCount(1);
  expect(Number(await page.getByTestId('orig-measured').getAttribute('data-x'))).toBeCloseTo(pump2x, 3);
  expect(Number(await page.getByTestId('orig-measured').getAttribute('data-y'))).toBeCloseTo(pump2y, 3);
  await pin(page.getByTestId('perf-orig-card'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_pump2_original_curve.png'), fullPage: false, scale: 'css' });
});
