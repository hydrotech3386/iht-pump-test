const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const CURVE = path.join(__dirname, 'fixtures', 'eff-curve.jpg');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(path.dirname(CURVE), { recursive: true });
execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x336699:s=800x500', '-frames:v', '1', CURVE], { stdio: 'ignore' });

const WITH_EFF = {
  pumpModel: 'CP-100',
  ratedFlow: 36,
  ratedHead: 20,
  speedRpm: 1450,
  minFlow: 10,
  maxFlow: 50,
  notes: 'Synthetic efficiency curve.',
  curve: [
    { flow: 0, head: 40, eff: null, powerKw: 2 },
    { flow: 20, head: 30, eff: null, powerKw: 3 },
    { flow: 36, head: 20, eff: 90, powerKw: 4 },
    { flow: 50, head: 12, eff: null, powerKw: 5 }
  ],
  efficiency: [
    { flow: 10, eta: 50 },
    { flow: 30, eta: 70 },
    { flow: 50, eta: 60 }
  ]
};

const NO_EFF = {
  pumpModel: 'CP-100',
  ratedFlow: 36,
  ratedHead: 20,
  speedRpm: 1450,
  minFlow: 0,
  maxFlow: 50,
  notes: 'Synthetic curve without efficiency.',
  curve: [
    { flow: 0, head: 40, eff: null, powerKw: 2 },
    { flow: 20, head: 30, eff: null, powerKw: 3 },
    { flow: 36, head: 20, eff: null, powerKw: 4 },
    { flow: 50, head: 12, eff: null, powerKw: 5 }
  ],
  efficiency: []
};

async function shot(page, name, scrollRight) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.evaluate(() => window.__iht.flush());
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  await page.getByTestId('live-results').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  if (scrollRight) {
    await page.getByTestId('results-scroll').evaluate(el => { el.scrollLeft = el.scrollWidth; });
  }
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}

test('rated efficiency and deviation stay on the live table and out of the PDF', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme');
  await page.locator('#pmodel').fill('CP-100');
  await page.locator('#pcap').fill('36');
  await page.locator('#mpf').fill('0.85');
  await page.locator('#meff').fill('0.90');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.getByTestId('curve-upload').setInputFiles({
    name: 'eff-curve.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(CURVE)
  });
  await expect(page.getByTestId('curve-file')).toBeVisible();
  await page.evaluate((reading) => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, WITH_EFF);
  await page.getByTestId('curve-read').click();
  await expect(page.getByTestId('recommended-flows')).toBeVisible();
  const stored = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const set = s.pumpSets.find(p => !p.deleted);
    return set.curve.efficiency.map(p => p.flow + ':' + p.eta).join(',');
  });
  expect(stored).toBe('10:50,30:70,50:60');
  await page.getByTestId('show-curve-points').locator('summary').click();
  await expect(page.getByTestId('eff-line')).toBeVisible();

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  const point = key => page.locator('[data-pi="0"][data-pk="' + key + '"]');
  await point('flowAvg').fill('36');
  await point('p1').fill('1');
  await point('p2').fill('21');
  await point('dh').fill('0.5');
  await point('volts').fill('400');
  await point('amps').fill('10');

  await expect(page.getByTestId('cell-0-pump')).toHaveText('37.9%');
  await expect(page.getByTestId('cell-0-ratedEff')).toHaveText('67.0%');
  await expect(page.getByTestId('cell-0-deviation')).toHaveText('−29.1');
  await expect(page.getByTestId('cell-0-deviation')).toHaveClass(/neg/);
  await expect(page.getByTestId('results-table')).toContainText('Rated eff');
  await expect(page.getByTestId('results-table')).toContainText('Deviation');
  await expect(page.getByTestId('eff-reread')).toHaveCount(0);
  await shot(page, 'phone_rated_eff.png', true);

  await page.getByRole('button', { name: 'All columns' }).click();
  await expect(page.getByTestId('cell-0-ratedEff')).toHaveText('67.0%');
  await expect(page.getByTestId('cell-0-deviation')).toHaveText('−29.1');
  await expect(page.getByTestId('cell-0-overall')).toHaveText('34.2%');
  await page.getByRole('button', { name: 'Key' }).click();

  await page.setViewportSize({ width: 1280, height: 800 });
  await shot(page, 'desktop_rated_eff.png');
  await page.setViewportSize({ width: 390, height: 844 });

  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const pdfPath = path.join(ART, 'pdf-rated-eff-check.pdf');
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdfPath, path.join(ART, 'pdf-rated-eff-check.png'), path.join(ART, 'pdf-rated-eff-check.txt')], { encoding: 'utf8' });
  const pdfText = fs.readFileSync(path.join(ART, 'pdf-rated-eff-check.txt'), 'utf8');
  expect(pdfText).toContain('Pump eff');
  expect(pdfText).toContain('37.9%');
  expect(pdfText).not.toContain('Rated eff');
  expect(pdfText).not.toContain('Deviation');
  expect(pdfText).not.toContain('67.0%');

  await point('flowAvg').fill('80');
  await expect(page.getByTestId('cell-0-ratedEff')).toHaveText('— out of range');
  await expect(page.getByTestId('cell-0-deviation')).toHaveText('—');
  await point('flowAvg').fill('36');
  await expect(page.getByTestId('cell-0-ratedEff')).toHaveText('67.0%');

  await page.locator('#bk').click();
  await page.locator('[data-set]').click();
  await page.evaluate((reading) => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, NO_EFF);
  await page.getByTestId('curve-read').click();
  await expect(page.getByTestId('recommended-flows')).toBeVisible();
  await page.locator('#bk').click();
  await page.locator('[data-test]').click();
  await expect(page.getByTestId('cell-0-ratedEff')).toHaveText('— no eff curve');
  await expect(page.getByTestId('eff-reread')).toContainText('Read the curve again');
});
