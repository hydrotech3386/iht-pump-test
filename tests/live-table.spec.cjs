const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.getByTestId('live-results').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}

test('the performance table updates as readings are typed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pcap').fill('36');
  await page.locator('#meff').fill('90');
  await page.locator('#sd').fill('100');
  await page.locator('#dd').fill('100');
  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();

  const point = key => page.locator('[data-pi="0"][data-pk="' + key + '"]');
  await point('flowMin').fill('30');
  await point('flowMax').fill('40');
  await point('flowAvg').fill('36');
  await point('p1').fill('1');
  await point('p2').fill('21');
  await point('dh').fill('0.5');
  await point('volts').fill('400');
  await point('amps').fill('10');

  await expect(page.getByTestId('cell-0-water')).toHaveText('2.011');
  await expect(page.getByTestId('cell-0-input')).toHaveText('enter PF');
  await expect(page.getByTestId('cell-0-pump')).toHaveText('enter PF');
  await expect(page.getByTestId('cell-0-min')).toHaveCount(0);
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  await shot(page, 'phone_live_table_partial.png');

  await page.locator('#bk').click();
  await page.locator('[data-set]').click();
  await page.locator('#mpf').fill('0.85');
  await page.evaluate(() => window.__iht.flush());
  await page.locator('#bk').click();
  await page.locator('[data-test]').click();

  await expect(page.getByTestId('cell-0-input')).toHaveText('5.889');
  await expect(page.getByTestId('cell-0-pump')).toHaveText('37.9%');
  await expect(page.locator('#perfResults tr.duty')).toHaveCount(1);
  await expect(page.getByTestId('result-row-0')).toHaveClass(/duty/);

  await point('amps').fill('11');
  await expect(page.getByTestId('cell-0-input')).toHaveText('6.478');
  await point('amps').fill('10');
  await expect(page.getByTestId('cell-0-input')).toHaveText('5.889');

  await page.getByRole('button', { name: 'All columns' }).click();
  await expect(page.getByTestId('cell-0-overall')).toHaveText('34.2%');
  await expect(page.getByTestId('cell-0-min')).toHaveText('30');
  await expect(page.getByTestId('cell-0-max')).toHaveText('40');
  await expect(page.getByTestId('cell-0-dp')).toHaveText('20.00');
  await page.getByRole('button', { name: 'Key' }).click();
  await expect(page.getByTestId('cell-0-min')).toHaveCount(0);
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  await shot(page, 'phone_live_table_full.png');

  const card = page.getByTestId('point-card').first();
  await expect(card.locator('input')).toHaveCount(8);
  await expect(card.locator('.outs, [data-calc], b')).toHaveCount(0);
  await card.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.screenshot({ path: path.join(ART, 'phone_point_entry.png'), fullPage: false, scale: 'css' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await card.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await page.screenshot({ path: path.join(ART, 'desktop_point_entry.png'), fullPage: false, scale: 'css' });
});
