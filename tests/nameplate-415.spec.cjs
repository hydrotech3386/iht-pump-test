const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const PLATE = path.join(__dirname, 'fixtures', 'plate-415.jpg');
fs.mkdirSync(path.dirname(PLATE), { recursive: true });
fs.mkdirSync(ART, { recursive: true });

test('motor nameplate review uses the 415 V 50 Hz values', async ({ page }) => {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x335577:s=640x400', '-frames:v', '1', PLATE], { stdio: 'ignore' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.evaluate(() => {
    window.__iht.stub('readNameplate', () => ({
      motorBrand: 'Grundfos',
      motorModel: 'MG160MD2-42FF300-H3',
      power: '15.0',
      pole: '2',
      ratedV: '380-415/660-690',
      ratedA: '28,0-26,0/16,2-15,6',
      imax: '31,0-28,5/17,8-17,2',
      powerFactor: '0,89-0,87',
      motorEff: '91.9',
      rpm: '2930-2950',
      notes: '50 Hz column. 60 Hz ignored.'
    }));
  });
  await page.getByTestId('scan-motor').setInputFiles(PLATE);
  await expect(page.getByTestId('ai-ratedV')).toHaveValue('415');
  await expect(page.getByTestId('ai-fla')).toHaveValue('26');
  await expect(page.getByTestId('ai-imax')).toHaveValue('28.5');
  await expect(page.getByTestId('ai-powerFactor')).toHaveValue('0.87');
  await expect(page.getByTestId('ai-rpm')).toHaveValue('2950');
  await expect(page.getByTestId('ai-motorEff')).toHaveValue('91.9');
  await page.getByTestId('ai-imax').evaluate(el => {
    const sheet = el.closest('.sheet');
    if (sheet) sheet.scrollTop = Math.max(0, el.offsetTop - 120);
  });
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, 'phone_nameplate_415.png'), fullPage: false, scale: 'css' });
  await page.getByTestId('ai-apply').click();
  await expect(page.locator('#mamp')).toHaveValue('28.5');
  await expect(page.locator('#mfla')).toHaveValue('26');
  await expect(page.locator('#mpf')).toHaveValue('0.87');
  await expect(page.locator('#mvolt')).toHaveValue('415');
  await expect(page.locator('#mspeed')).toHaveValue('2950');
  await expect(page.locator('#meff')).toHaveValue('91.9');
});
