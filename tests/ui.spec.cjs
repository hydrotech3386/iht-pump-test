const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

async function grabPdf(page, filename) {
  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const pdf = path.join(ART, filename);
  fs.writeFileSync(pdf, Buffer.from(b64, 'base64'));
  const png = pdf.replace(/\.pdf$/, '.png');
  const txt = pdf.replace(/\.pdf$/, '.txt');
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdf, png, txt], { encoding: 'utf8' });
  return fs.readFileSync(txt, 'utf8');
}

test('forms, calculations, signature, offline draft and PDFs', async ({ page }) => {
  await page.goto('/?e2e=1&fresh=1');
  await expect(page.getByTestId('project-search')).toBeVisible();
  await expect(page.getByText('Taman Mawar Tank')).toBeVisible();
  await shot(page, 'phone-projects.png');

  await page.getByTestId('project-search').fill('zzzz-none');
  await expect(page.getByText('No project matches.')).toBeVisible();
  await page.getByTestId('project-search').fill('mawar');
  await expect(page.getByTestId('project')).toHaveCount(1);
  await page.getByTestId('project').click();
  await expect(page.getByTestId('add-pump')).toBeVisible();

  await page.getByTestId('add-pump').click();
  await page.locator('#pno').fill('1');
  await page.locator('#pmake').fill('Acme');
  await page.locator('#pmodel').fill('CP-100');
  await page.locator('#pcap').fill('36');
  await page.locator('#phead').fill('20');
  await page.locator('#mmake').fill('Acme Motors');
  await page.locator('#mmodel').fill('M-55');
  await page.locator('#mkw').fill('5.5');
  await page.locator('#mamp').fill('11');
  await page.locator('#mpf').fill('0.85');
  await page.locator('#meff').fill('0.90');
  await page.locator('#ihz').fill('50');
  await page.locator('#ieff').fill('0.97');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.locator('#bk').click();
  await expect(page.getByText('Acme')).toBeVisible();

  await page.getByTestId('new-perf').click();
  const point = key => page.locator('[data-pi="0"][data-pk="' + key + '"]');
  await point('flowAvg').fill('36');
  await point('p1').fill('1');
  await point('p2').fill('21');
  await point('dh').fill('0.5');
  await point('volts').fill('400');
  await point('amps').fill('10');
  await expect(page.getByTestId('cell-0-water')).toHaveText('2.011');
  await expect(page.locator('.outs, [data-calc]')).toHaveCount(0);
  await page.getByTestId('live-results').scrollIntoViewIfNeeded();
  await shot(page, 'phone-performance.png');

  const pad = page.getByTestId('sig-contractor');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 24, box.y + 80);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 50, { steps: 10 });
  await page.mouse.move(box.x + 70, box.y + 110, { steps: 10 });
  await page.mouse.up();
  await shot(page, 'phone-signature.png');
  await page.evaluate(() => window.__iht.flush());
  const sig = await page.evaluate(async () => {
    const snap = await window.__iht.snapshot();
    const rec = snap.records.find(r => r.type === 'perf' && !r.deleted);
    return rec.signatures.contractor.image;
  });
  expect(sig.startsWith('data:image/png')).toBe(true);
  expect(sig.length).toBeGreaterThan(80);

  const perfText = await grabPdf(page, 'pdf-performance.pdf');
  expect(perfText).toContain('PUMP PERFORMANCE TEST RECORD');
  expect(perfText).toContain('CHECKLIST FOR TESTING AND COMMISSIONING');
  expect(perfText).toContain('Taman Mawar Tank');
  expect(perfText).toContain('2.011');
  expect(perfText).toContain('9.81');
  expect(perfText).toContain('Signature');
  expect(perfText).not.toContain('Singature');
  expect(perfText).toContain('Head Calculation');

  await page.locator('#bk').click();
  await page.getByTestId('new-align').click();
  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="top"]').fill('0.40');
  await expect(page.locator('[data-axis="parallel"][data-pt="A"][data-side="top"]')).toHaveClass(/bad/);
  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]').fill('0.10');
  await shot(page, 'phone-alignment.png');
  const alignText = await grabPdf(page, 'pdf-alignment.pdf');
  expect(alignText).toContain('PUMP ALIGNMENT CHECK');
  expect(alignText).toContain('0.25');
  expect(alignText).toContain('Top (mm)');
  expect(alignText).not.toContain('ALLIGNMENT');
  expect(alignText).not.toContain('arrangment');

  await page.locator('#bk').click();
  await page.getByTestId('new-vib').click();
  await page.getByRole('button', { name: '2 pumps' }).click();
  await page.locator('[data-pump="0"][data-part="0"][data-axis="x"]').fill('1.2');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]').fill('71');
  await expect(page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]')).toHaveClass(/bad/);
  await page.locator('[data-noise="0"]').fill('70');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]').scrollIntoViewIfNeeded();
  await shot(page, 'phone-vibration.png');
  const vibText = await grabPdf(page, 'pdf-vibration.pdf');
  expect(vibText).toContain('Drive end pump');
  expect(vibText).toContain('Bearing');
  expect(vibText).not.toContain('pump pset');
  expect(vibText).not.toContain('DRIVEEND');

  await page.locator('#bk').click();
  await page.getByTestId('new-earth').click();
  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('1.2');
  await shot(page, 'phone-earthing.png');
  const earthText = await grabPdf(page, 'pdf-earthing.pdf');
  expect(earthText).toContain('EARTHING TEST REPORT');
  expect(earthText).toContain('Pump house');
  expect(earthText).toContain('1.2');
  expect(earthText).toContain('Lembaga Air Perak');
  expect(earthText).toContain('M&E Consultant');

  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('remarks').fill('Held on the phone');
  await page.evaluate(() => window.__iht.flush());
  await expect(page.locator('#saved')).toContainText('Offline');
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&startOffline=1' + hash);
  await expect(page.getByTestId('remarks')).toHaveValue('Held on the phone');
  await expect(page.locator('#saved')).toContainText('Offline');
  await page.evaluate(() => window.__iht.setOnline(true));
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  const synced = await page.evaluate(async () => {
    const snap = await window.__iht.snapshot();
    const id = location.hash.split('/')[2];
    return snap.cloud['pm/tests/records'][id].remarks;
  });
  expect(synced).toBe('Held on the phone');
});
