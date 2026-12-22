const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PHOTO = path.join(FIX, 'pump-switch-point.jpg');

function makePhoto() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x1f6f4a:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
}

async function hideToast(page) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
}
async function pin(locator) {
  await locator.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
}
async function shot(page, name) {
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}
function point(page, i, key) {
  return page.locator('[data-pi="' + i + '"][data-pk="' + key + '"]');
}
async function fillPoint(page, i, values) {
  for (const [key, value] of Object.entries(values)) await point(page, i, key).fill(String(value));
}
async function readPoint(page, i) {
  const keys = ['flowAvg', 'p1', 'p2', 'volts', 'amps'];
  const out = {};
  for (const key of keys) out[key] = await point(page, i, key).inputValue();
  return out;
}
async function pressedPump(page, n, qty) {
  await expect(page.getByRole('button', { name: new RegExp('Pump ' + n + ' of ' + qty) })).toHaveAttribute('aria-pressed', 'true');
}

const PUMP1 = [
  { flowAvg: '41.2', p1: '1.1', p2: '34.0', volts: '401', amps: '18.4' },
  { flowAvg: '36.0', p1: '1.0', p2: '36.5', volts: '400', amps: '17.1' },
  { flowAvg: '31.5', p1: '0.9', p2: '38.2', volts: '399', amps: '16.0' },
  { flowAvg: '24.0', p1: '0.8', p2: '40.1', volts: '398', amps: '14.2' },
  { flowAvg: '18.0', p1: '0.7', p2: '41.4', volts: '397', amps: '12.6' }
];
const PUMP2 = [
  { flowAvg: '28.4', p1: '2.2', p2: '22.0', volts: '388', amps: '11.5' },
  { flowAvg: '25.0', p1: '2.1', p2: '23.4', volts: '387', amps: '10.8' },
  { flowAvg: '21.5', p1: '2.0', p2: '24.8', volts: '386', amps: '10.1' },
  { flowAvg: '17.0', p1: '1.9', p2: '26.0', volts: '385', amps: '9.4' },
  { flowAvg: '12.5', p1: '1.8', p2: '27.1', volts: '384', amps: '8.7' }
];

test('each pump keeps its own readings, results, photos, serial and date', async ({ page }) => {
  test.setTimeout(150000);
  makePhoto();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Grundfos');
  await page.locator('#pmodel').fill('CR95-2-2');
  await page.locator('#pcap').fill('95');
  await page.locator('#phead').fill('32');
  await page.getByTestId('pump-qty').fill('3');
  await page.locator('#mpf').fill('0.86');
  await page.locator('#meff').fill('0.91');
  await page.locator('#ieff').fill('0.97');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();

  await pressedPump(page, 1, 3);
  await page.getByTestId('unit-serial').fill('SYN-P1');
  await page.locator('#dt').fill('2026-12-21');
  for (let i = 0; i < PUMP1.length; i++) await fillPoint(page, i, PUMP1[i]);
  await page.getByTestId('point-cam-0').click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'pump1-point1.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.getByTestId('point-badge-0')).toHaveText('📷 1');
  await expect(page.getByTestId('cell-0-avg')).toHaveText('41.2');
  await page.evaluate(() => window.__iht.flush());
  await pin(page.getByTestId('pump-pick'));
  await shot(page, 'phone_pump1_filled.png');

  const pump1Id = await page.evaluate(() => location.hash.split('/')[2]);

  await page.getByRole('button', { name: /Pump 2 of 3/ }).click();
  await pressedPump(page, 2, 3);
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 2');
  await expect(page.getByTestId('unit-serial')).toHaveValue('');
  for (let i = 0; i < 5; i++) {
    expect(await readPoint(page, i)).toEqual({ flowAvg: '', p1: '', p2: '', volts: '', amps: '' });
  }
  await expect(page.getByTestId('point-badge-0')).toHaveCount(0);
  await expect(page.getByTestId('cell-0-avg')).not.toHaveText('41.2');
  await pin(page.getByTestId('pump-pick'));
  await shot(page, 'phone_pump2_blank.png');

  await page.getByTestId('unit-serial').fill('SYN-P2');
  await page.locator('#dt').fill('2026-12-22');
  for (let i = 0; i < PUMP2.length; i++) await fillPoint(page, i, PUMP2[i]);
  await expect(page.getByTestId('cell-0-avg')).toHaveText('28.4');
  await page.evaluate(() => window.__iht.flush());
  await pin(page.getByTestId('live-results'));
  await shot(page, 'phone_pump2_filled.png');

  await page.getByRole('button', { name: /Pump 1 of 3/ }).click();
  await pressedPump(page, 1, 3);
  await expect(page.locator('#perfOrigTitle')).toHaveText('Original curve – Pump 1');
  await expect(page.getByTestId('unit-serial')).toHaveValue('SYN-P1');
  await expect(page.locator('#dt')).toHaveValue('2026-12-21');
  for (let i = 0; i < PUMP1.length; i++) expect(await readPoint(page, i)).toEqual(PUMP1[i]);
  await expect(page.getByTestId('point-badge-0')).toHaveText('📷 1');
  await expect(page.getByTestId('cell-0-avg')).toHaveText('41.2');
  await pin(page.getByTestId('pump-pick'));
  await shot(page, 'phone_pump1_after_switch_back.png');

  await page.getByRole('button', { name: /Pump 3 of 3/ }).click();
  await pressedPump(page, 3, 3);
  await expect(page.getByTestId('unit-serial')).toHaveValue('');
  expect(await readPoint(page, 0)).toEqual({ flowAvg: '', p1: '', p2: '', volts: '', amps: '' });
  await expect(page.getByTestId('point-badge-0')).toHaveCount(0);

  const beforeReload = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const recs = s.records.filter(r => r.type === 'perf' && !r.deleted)
      .sort((a, b) => String(a.pumpNo).localeCompare(String(b.pumpNo), undefined, { numeric: true }));
    return recs.map(r => ({
      id: r.id,
      pumpNo: r.pumpNo,
      serial: r.serial || '',
      date: r.date || '',
      flow: r.points && r.points[0] ? r.points[0].flowAvg : '',
      media: r.points && r.points[0] && r.points[0].media ? r.points[0].media.length : 0
    }));
  });
  expect(beforeReload.map(r => r.pumpNo)).toEqual(['1', '2', '3']);
  expect(beforeReload[0]).toMatchObject({ id: pump1Id, serial: 'SYN-P1', date: '2026-12-21', flow: '41.2', media: 1 });
  expect(beforeReload[1]).toMatchObject({ serial: 'SYN-P2', date: '2026-12-22', flow: '28.4', media: 0 });
  expect(beforeReload[2]).toMatchObject({ serial: '', flow: '', media: 0 });
  expect(new Set(beforeReload.map(r => r.id)).size).toBe(3);

  await page.goto('/?e2e=1#/t/' + pump1Id);
  await pressedPump(page, 1, 3);
  await expect(page.getByTestId('unit-serial')).toHaveValue('SYN-P1');
  await expect(page.locator('#dt')).toHaveValue('2026-12-21');
  for (let i = 0; i < PUMP1.length; i++) expect(await readPoint(page, i)).toEqual(PUMP1[i]);
  await expect(page.getByTestId('point-badge-0')).toHaveText('📷 1');
  await expect(page.getByTestId('cell-0-avg')).toHaveText('41.2');
  await pin(page.getByTestId('live-results'));
  await shot(page, 'phone_pump1_after_reload.png');

  await page.getByRole('button', { name: /Pump 2 of 3/ }).click();
  await pressedPump(page, 2, 3);
  await expect(page.getByTestId('unit-serial')).toHaveValue('SYN-P2');
  await expect(page.locator('#dt')).toHaveValue('2026-12-22');
  for (let i = 0; i < PUMP2.length; i++) expect(await readPoint(page, i)).toEqual(PUMP2[i]);
  await expect(page.getByTestId('cell-0-avg')).toHaveText('28.4');
  await pin(page.getByTestId('pump-pick'));
  await shot(page, 'phone_pump2_after_reload.png');
});
