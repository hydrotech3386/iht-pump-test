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

async function openFilledPerf(page) {
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pcap').fill('36');
  await page.locator('#mpf').fill('0.85');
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
}

async function commitCell(page, col, value) {
  await page.getByTestId('cell-0-' + col).click();
  const input = page.getByTestId('edit-0-' + col);
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute('inputmode', 'decimal');
  await input.fill(value);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
}

test('Key view shows Volt and table edits update the card and persist', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 844 });
  await openFilledPerf(page);

  const headers = page.locator('[data-testid="results-table"] thead th');
  await expect(headers).toHaveText(['No.', 'Flow', 'Head', 'Amp', 'Volt', 'Water kW', 'Input kW', 'Pump eff', 'Rated eff', 'Deviation']);
  await expect(page.getByTestId('cell-0-volts')).toHaveText('400');
  await expect(page.getByTestId('cell-0-avg')).toHaveClass(/edit/);

  await page.getByTestId('cell-0-avg').click();
  await expect(page.getByTestId('edit-0-avg')).toBeVisible();
  await shot(page, 'phone_400_key_edit.png');
  await page.getByTestId('edit-0-avg').press('Escape');
  await expect(page.getByTestId('edit-0-avg')).toHaveCount(0);
  await expect(page.getByTestId('cell-0-avg')).toHaveText('36');

  await commitCell(page, 'avg', '38');
  await commitCell(page, 'amps', '11');
  await commitCell(page, 'volts', '415');
  await expect(page.locator('[data-pi="0"][data-pk="flowAvg"]')).toHaveValue('38');
  await expect(page.locator('[data-pi="0"][data-pk="amps"]')).toHaveValue('11');
  await expect(page.locator('[data-pi="0"][data-pk="volts"]')).toHaveValue('415');
  await expect(page.getByTestId('cell-0-avg')).toHaveText('38');
  await expect(page.getByTestId('cell-0-amps')).toHaveText('11');
  await expect(page.getByTestId('cell-0-volts')).toHaveText('415');
  await expect(page.getByTestId('cell-0-input')).not.toHaveText('5.889');
  await shot(page, 'phone_400_key_after.png');

  await page.getByRole('button', { name: 'All columns' }).click();
  await expect(page.getByTestId('cell-0-volts')).toHaveClass(/edit/);
  await commitCell(page, 'volts', '410');
  await expect(page.locator('[data-pi="0"][data-pk="volts"]')).toHaveValue('410');
  await page.getByRole('button', { name: 'Key' }).click();

  await page.evaluate(() => window.__iht.flush());
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1' + hash);
  await expect(page.locator('[data-pi="0"][data-pk="flowAvg"]')).toHaveValue('38');
  await expect(page.locator('[data-pi="0"][data-pk="amps"]')).toHaveValue('11');
  await expect(page.locator('[data-pi="0"][data-pk="volts"]')).toHaveValue('410');
  await expect(page.getByTestId('cell-0-avg')).toHaveText('38');
  await expect(page.getByTestId('cell-0-volts')).toHaveText('410');

  await page.setViewportSize({ width: 1024, height: 800 });
  await page.getByTestId('cell-0-amps').click();
  await expect(page.getByTestId('edit-0-amps')).toBeVisible();
  await shot(page, 'desktop_1024_key_edit.png');
  await page.getByTestId('edit-0-amps').fill('12');
  await page.getByTestId('edit-0-amps').press('Enter');
  await expect(page.locator('[data-pi="0"][data-pk="amps"]')).toHaveValue('12');
  await shot(page, 'desktop_1024_key_after.png');
});

test('editing Head changes P2 and the head cell shows the typed value', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 844 });
  await openFilledPerf(page);
  await expect(page.getByTestId('cell-0-head')).toHaveText('20.50');

  await commitCell(page, 'head', '22.50');
  await expect(page.getByTestId('cell-0-head')).toHaveText('22.50');
  await expect(page.locator('[data-pi="0"][data-pk="p1"]')).toHaveValue('1');
  await expect(page.locator('[data-pi="0"][data-pk="dh"]')).toHaveValue('0.5');
  await expect(page.locator('[data-pi="0"][data-pk="p2"]')).toHaveValue('23');
  await expect(page.getByTestId('cell-0-water')).not.toHaveText('2.011');

  await page.locator('[data-pi="0"][data-pk="p1"]').fill('');
  await page.getByTestId('cell-0-head').click();
  await page.getByTestId('edit-0-head').fill('24.00');
  await page.getByTestId('edit-0-head').press('Enter');
  await expect(page.getByTestId('results-hint')).toHaveText('enter P1');
  await expect(page.locator('[data-pi="0"][data-pk="p2"]')).toHaveValue('23');
});
