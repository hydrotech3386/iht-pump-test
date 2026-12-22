const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const CURVE = path.join(__dirname, 'fixtures', 'curve-view.jpg');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(path.dirname(CURVE), { recursive: true });
execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x228855:s=900x600', '-frames:v', '1', CURVE], { stdio: 'ignore' });

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}
async function pin(locator) {
  await locator.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
}

test('a pump set takes a quantity, tests pick a numbered pump, and the curve file opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();

  await expect(page.locator('#pno')).toHaveCount(0);
  await expect(page.getByTestId('pump-qty')).toHaveValue('1');
  await expect(page.getByTestId('view-curve')).toHaveCount(0);
  await pin(page.locator('label[for="qty"]'));
  await shot(page, 'phone_pump_qty.png');

  await page.locator('#pmake').fill('Acme');
  await page.locator('#pmodel').fill('CP-100');
  await page.getByTestId('pump-qty').fill('3');
  await page.evaluate(() => window.__iht.flush());

  await page.getByTestId('curve-upload').setInputFiles({ name: 'curve-shot.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(CURVE) });
  await expect(page.getByTestId('view-curve')).toBeVisible();
  await pin(page.locator('#curveCard'));
  await shot(page, 'phone_view_curve.png');
  await page.getByTestId('view-curve').click();
  await expect(page.getByTestId('curve-viewer')).toBeVisible();
  await expect(page.getByTestId('curve-image')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('curve-viewer')).toHaveCount(0);

  await page.locator('#bk').click();
  await expect(page.getByRole('button', { name: '3 pumps · Acme · CP-100' })).toBeVisible();
  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('copy-from')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Pump 1 of 3/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Pump 2 of 3/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Pump 3 of 3/ })).toBeVisible();
  await pin(page.getByTestId('pump-pick'));
  await shot(page, 'phone_pump_picker.png');

  await page.getByRole('button', { name: /Pump 2 of 3/ }).click();
  await expect(page.getByRole('button', { name: /Pump 2 of 3/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('unit-serial').fill('SN-2');
  await page.evaluate(() => window.__iht.flush());
  const saved = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'perf' && !r.deleted);
    const set = s.pumpSets.find(p => p.id === rec.pumpSetId);
    return { pumpNo: rec.pumpNo, serial: rec.serial, setPumpNo: set.pumpNo, qty: set.qty, sets: s.pumpSets.filter(p => !p.deleted).length };
  });
  expect(saved).toEqual({ pumpNo: '2', serial: 'SN-2', setPumpNo: '1', qty: '3', sets: 1 });

  const projectId = await page.evaluate(async () => (await window.__iht.snapshot()).projects[0].id);
  await page.evaluate(async (id) => {
    await new Promise((res, rej) => {
      const r = indexedDB.open('iht-pump-test', 2);
      r.onerror = () => rej(r.error);
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('pumpSets', 'readwrite');
        tx.objectStore('pumpSets').put({
          id: 'legacy-set', projectId: id, pumpNo: '7',
          pump: { make: 'Oldco', model: 'L-7', capacity: '', head: '' },
          motor: {}, inverter: {}, suctionDia: '', dischargeDia: '',
          createdAt: 1, updatedAt: 1, syncedAt: 1
        });
        tx.oncomplete = () => { db.close(); res(); };
        tx.onerror = () => rej(tx.error);
      };
    });
  }, projectId);
  await page.goto('/?e2e=1#/p/' + projectId);
  await expect(page.getByRole('button', { name: 'Pump 7 · Oldco · L-7' })).toBeVisible();
  await page.getByRole('button', { name: 'Pump 7 · Oldco · L-7' }).click();
  await expect(page.locator('#pmodel')).toHaveValue('L-7');
  await expect(page.getByTestId('pump-qty')).toHaveValue('1');
  const legacy = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.pumpSets.find(p => p.id === 'legacy-set');
  });
  expect(legacy.pumpNo).toBe('7');
  expect(legacy.qty).toBeUndefined();
});
