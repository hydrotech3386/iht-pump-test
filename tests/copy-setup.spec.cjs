const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}

test('a new performance test can copy another pump and leave the unit blank', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pno').fill('1');
  await page.locator('#serial').fill('SN-1');
  await page.locator('#pmake').fill('Acme');
  await page.locator('#pmodel').fill('CP-100');
  await page.locator('#pcap').fill('36');
  await page.locator('#mamp').fill('28.5');
  await page.locator('#mfla').fill('26');
  await page.locator('#mpf').fill('0.87');
  await page.locator('#meff').fill('91.9');
  await page.locator('#mvolt').fill('415');
  await page.evaluate(() => window.__iht.flush());
  await page.locator('#bk').click();

  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('copy-from')).toHaveCount(0);
  await page.getByTestId('use-points').click();
  await expect(page.getByTestId('target-0')).toBeVisible();
  await page.locator('#bk').click();

  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('copy-from-pick')).toBeVisible();
  await expect(page.getByTestId('copy-from-pick')).toContainText('Start blank');
  await expect(page.getByTestId('copy-note')).toContainText('Copied from Pump 1');
  await expect(page.locator('[data-pi="0"][data-pk="flowAvg"]')).toHaveValue('');
  await expect(page.getByTestId('target-0')).toBeVisible();
  await page.getByTestId('copy-from').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await shot(page, 'phone_copy_choice.png');

  await page.locator('#bk').click();
  await page.getByRole('button', { name: /Pump \?/ }).click();
  await expect(page.locator('#pno')).toHaveValue('');
  await expect(page.locator('#serial')).toHaveValue('');
  await expect(page.locator('#pmodel')).toHaveValue('CP-100');
  await expect(page.locator('#mamp')).toHaveValue('28.5');
  await expect(page.locator('#mfla')).toHaveValue('26');
  await expect(page.locator('#mpf')).toHaveValue('0.87');
  await expect(page.getByTestId('copied-note')).toContainText('Copied from Pump 1');
  await page.locator('#pno').evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await shot(page, 'phone_copied_pump.png');
});
