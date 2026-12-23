const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function hideToast(page) {
  await page.evaluate(() => {
    const t = document.getElementById('toast');
    if (t) t.hidden = true;
    const snow = document.getElementById('iht-xmas-snow');
    if (snow) snow.remove();
  });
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
  await pin(page.getByTestId('live-results'));
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}

async function startProject(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme Pumps');
  await page.locator('#pmodel').fill('CP-45');
  await page.locator('#bk').click();
}

async function commitLive(page, testid, value) {
  await page.getByTestId(testid).click();
  const input = page.getByTestId('live-edit');
  await expect(input).toBeVisible();
  await input.fill(value);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
}

async function grabPdf(page, pdfName) {
  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const pdfPath = path.join(ART, pdfName);
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  return pdfPath;
}

function pdfText(pdfPath) {
  return execFileSync('python3', ['-c', `
import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
print('\\n'.join(page.get_text() for page in doc))
`, pdfPath], { encoding: 'utf8' });
}

test('vibration live table edits update Max, survive reload, and show in the PDF', async ({ page }) => {
  await startProject(page);
  await page.getByTestId('new-vib').click();
  await page.getByRole('button', { name: '2 pumps', exact: true }).click();

  await page.locator('[data-pump="0"][data-part="0"][data-axis="x"]').fill('1.1');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="y"]').fill('2.5');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="z"]').fill('0.4');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]').fill('62');
  await page.locator('[data-noise="0"]').fill('68');
  await expect(page.getByTestId('vib-0-0-max')).toHaveText('2.5');
  await expect(page.getByTestId('vib-0-0-x')).toHaveClass(/edit/);
  await expect(page.getByTestId('vib-0-0-max')).not.toHaveClass(/edit/);
  await expect(page.getByTestId('vib-0-4-temp')).not.toHaveClass(/edit/);

  await page.getByTestId('vib-0-0-y').click();
  await expect(page.getByTestId('live-edit')).toBeVisible();
  await expect(page.getByTestId('live-edit')).toHaveAttribute('inputmode', 'decimal');
  await shot(page, 'phone-vib-live-edit.png');
  await page.getByTestId('live-edit').fill('3.2');
  await page.getByTestId('live-edit').press('Enter');
  await expect(page.getByTestId('live-edit')).toHaveCount(0);
  await expect(page.getByTestId('vib-0-0-y')).toHaveText('3.2');
  await expect(page.getByTestId('vib-0-0-max')).toHaveText('3.2');
  await expect(page.locator('[data-pump="0"][data-part="0"][data-axis="y"]')).toHaveValue('3.2');

  await commitLive(page, 'vib-0-0-temp', '71');
  await expect(page.getByTestId('vib-0-0-temp')).toHaveClass(/hot/);
  await expect(page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]')).toHaveValue('71');
  await expect(page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]')).toHaveClass(/bad/);

  await page.getByTestId('vib-noise-0').click();
  await expect(page.getByTestId('live-edit')).toBeVisible();
  await page.getByTestId('live-edit').fill('72');
  await page.getByTestId('live-edit').press('Enter');
  await expect(page.getByTestId('vib-noise-0')).toHaveText('Noise 72 dB');
  await expect(page.locator('[data-noise="0"]')).toHaveValue('72');

  await page.locator('[data-pump="0"][data-part="0"][data-axis="x"]').fill('1.4');
  await expect(page.getByTestId('vib-0-0-x')).toHaveText('1.4');

  await page.evaluate(() => window.__iht.flush());
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&xmas=0' + hash);
  await expect(page.getByTestId('vib-0-0-y')).toHaveText('3.2');
  await expect(page.getByTestId('vib-0-0-max')).toHaveText('3.2');
  await expect(page.getByTestId('vib-0-0-temp')).toHaveText('71');
  await expect(page.getByTestId('vib-0-0-temp')).toHaveClass(/hot/);
  await expect(page.getByTestId('vib-noise-0')).toHaveText('Noise 72 dB');
  await expect(page.locator('[data-pump="0"][data-part="0"][data-axis="y"]')).toHaveValue('3.2');

  const pdfPath = await grabPdf(page, 'pdf-vib-live-edit.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('3.2');
  expect(text).toContain('71');
  expect(text).toContain('Noise 72 dB');
});

test('alignment live table edits recompute the largest offset, survive reload, and show in the PDF', async ({ page }) => {
  await startProject(page);
  await page.getByTestId('new-align').click();

  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="top"]').fill('0.10');
  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]').fill('-0.20');
  await expect(page.getByTestId('align-largest-parallel')).toContainText('-0.20');
  await expect(page.getByTestId('parallel-A-side')).toHaveClass(/edit/);

  await page.getByTestId('parallel-A-side').click();
  await expect(page.getByTestId('live-edit')).toBeVisible();
  await expect(page.getByTestId('live-edit')).toHaveAttribute('inputmode', 'decimal');
  await shot(page, 'phone-align-live-edit.png');
  await page.getByTestId('live-edit').fill('-0.40');
  await page.getByTestId('live-edit').press('Enter');
  await expect(page.getByTestId('live-edit')).toHaveCount(0);
  await expect(page.getByTestId('parallel-A-side')).toHaveText('-0.40');
  await expect(page.getByTestId('parallel-A-side')).toHaveClass(/peak/);
  await expect(page.getByTestId('align-largest-parallel')).toContainText('-0.40');
  await expect(page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]')).toHaveValue('-0.40');
  await expect(page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]')).toHaveClass(/bad/);

  await commitLive(page, 'angular-B-top', '0.12');
  await expect(page.locator('[data-axis="angular"][data-pt="B"][data-side="top"]')).toHaveValue('0.12');
  await expect(page.getByTestId('align-largest-angular')).toContainText('0.12');

  await page.locator('[data-axis="parallel"][data-pt="B"][data-side="top"]').fill('0.18');
  await expect(page.getByTestId('parallel-B-top')).toHaveText('0.18');

  await page.evaluate(() => window.__iht.flush());
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&xmas=0' + hash);
  await expect(page.getByTestId('parallel-A-side')).toHaveText('-0.40');
  await expect(page.getByTestId('align-largest-parallel')).toContainText('-0.40');
  await expect(page.getByTestId('angular-B-top')).toHaveText('0.12');
  await expect(page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]')).toHaveValue('-0.40');

  const pdfPath = await grabPdf(page, 'pdf-align-live-edit.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('-0.40');
  expect(text).toContain('Largest offset');
  expect(text).toContain('0.12');
});

test('earthing live table edits update ohm cells, survive reload, and show in the PDF', async ({ page }) => {
  await startProject(page);
  await page.getByTestId('new-earth').click();

  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('1.2');
  await page.locator('[data-ri="1"][data-rf="location"]').fill('Suction tank');
  await page.locator('[data-ri="1"][data-rf="ohm"]').fill('3.5');
  await expect(page.getByTestId('earth-1-ohm')).toHaveText('3.5');
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await expect(page.getByTestId('earth-0-ohm')).toHaveClass(/edit/);

  await page.getByTestId('earth-0-ohm').click();
  await expect(page.getByTestId('live-edit')).toBeVisible();
  await shot(page, 'phone-earth-live-edit.png');
  await page.getByTestId('live-edit').fill('4.1');
  await page.getByTestId('live-edit').press('Enter');
  await expect(page.getByTestId('live-edit')).toHaveCount(0);
  await expect(page.getByTestId('earth-0-ohm')).toHaveText('4.1');
  await expect(page.getByTestId('earth-0-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await expect(page.locator('[data-ri="0"][data-rf="ohm"]')).toHaveValue('4.1');

  await commitLive(page, 'earth-0-location', 'Elevated tank');
  await commitLive(page, 'earth-0-position', 'Point 8');
  await expect(page.locator('[data-ri="0"][data-rf="location"]')).toHaveValue('Elevated tank');
  await expect(page.locator('[data-ri="0"][data-rf="position"]')).toHaveValue('Point 8');

  await commitLive(page, 'earth-1-ohm', 'N/A');
  await expect(page.getByTestId('earth-1-ohm')).toHaveText('N/A');
  await expect(page.getByTestId('earth-0-ohm')).toHaveText('4.1');
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await expect(page.locator('[data-ri="1"][data-rf="ohm"]')).toHaveValue('N/A');

  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('2.2');
  await expect(page.getByTestId('earth-0-ohm')).toHaveText('2.2');
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);

  await page.evaluate(() => window.__iht.flush());
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&xmas=0' + hash);
  await expect(page.getByTestId('earth-0-location')).toHaveText('Elevated tank');
  await expect(page.getByTestId('earth-0-position')).toHaveText('Point 8');
  await expect(page.getByTestId('earth-0-ohm')).toHaveText('2.2');
  await expect(page.getByTestId('earth-1-ohm')).toHaveText('N/A');
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await expect(page.locator('[data-ri="0"][data-rf="ohm"]')).toHaveValue('2.2');

  const pdfPath = await grabPdf(page, 'pdf-earth-live-edit.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Elevated tank');
  expect(text).toContain('Point 8');
  expect(text).toContain('2.2');
  expect(text).toContain('N/A');
  expect(text).not.toContain('Highest reading');
});
