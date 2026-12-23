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

function savePdfPage(pdfPath, pngPath, needleA, needleB) {
  return execFileSync('python3', ['-c', `
import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
out, a, b = sys.argv[2], sys.argv[3], sys.argv[4]
found = False
text = []
for page in doc:
    t = page.get_text()
    text.append(t)
    if a in t and b in t:
        zoom = 390 / float(page.rect.width)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        pix.save(out)
        print(pix.width)
        found = True
        break
if not found:
    raise SystemExit('page not found:\\n' + '\\n'.join(text))
`, pdfPath, pngPath, needleA, needleB], { encoding: 'utf8' }).trim();
}

test('MSB at 6 ohm is over the limit and a pump house at 6 ohm is not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('new-earth').click();

  await expect(page.getByText('Limit: MSB and DB 5 ohm max, others 10 ohm max.')).toBeVisible();
  await expect(page.getByText('There is no ohm limit on this form.')).toHaveCount(0);

  await page.locator('[data-ri="0"][data-rf="location"]').fill('MSB');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 1');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('6');
  await page.locator('[data-ri="1"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="1"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="1"][data-rf="ohm"]').fill('6');
  await page.locator('[data-ri="2"][data-rf="ohm"]').fill('N/A');

  await expect(page.getByTestId('earth-0-limit')).toContainText('≤ 5');
  await expect(page.getByTestId('earth-0-over')).toHaveText('Over limit');
  await expect(page.getByTestId('earth-0-ohm')).toHaveClass(/over/);
  await expect(page.getByTestId('earth-0-ohm')).not.toHaveClass(/peak/);
  await expect(page.locator('[data-ri="0"][data-rf="ohm"]')).toHaveClass(/bad/);

  await expect(page.getByTestId('earth-1-limit')).toContainText('≤ 10');
  await expect(page.getByTestId('earth-1-over')).toHaveCount(0);
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/over/);
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/peak/);
  await expect(page.locator('[data-ri="1"][data-rf="ohm"]')).not.toHaveClass(/bad/);

  await expect(page.getByTestId('earth-2-over')).toHaveCount(0);
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);

  await pin(page.getByTestId('live-results'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone-earth-over-limit.png'), fullPage: false, scale: 'css' });

  const pdfPath = await grabPdf(page, 'pdf-earth-over-limit.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Over limit');
  expect(text).toMatch(/≤\s*5|<=\s*5|<\s*5/);
  expect(text).toMatch(/≤\s*10|<=\s*10|<\s*10/);
  expect(text).toContain('MSB');
  expect(text).toContain('Pump house');
  expect(text).not.toContain('Highest reading');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf-earth-over-limit.png'), 'Results', 'Over limit')).toBe('390');
});

test('highest ohm stays unmarked when another row is over the limit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('new-earth').click();

  await page.locator('[data-ri="0"][data-rf="location"]').fill('MSB');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 1');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('6');
  await page.locator('[data-ri="1"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="1"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="1"][data-rf="ohm"]').fill('8');
  await page.locator('[data-ri="2"][data-rf="ohm"]').fill('N/A');

  await expect(page.getByTestId('earth-0-ohm')).toHaveClass(/over/);
  await expect(page.getByTestId('earth-0-over')).toHaveText('Over limit');
  await expect(page.getByTestId('earth-0-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-1-ohm')).toHaveText('8');
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/over/);
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-1-over')).toHaveCount(0);
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await expect(page.getByText('Highest reading')).toHaveCount(0);

  await pin(page.getByTestId('live-results'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone-earth-highest-no-amber.png'), fullPage: false, scale: 'css' });

  const pdfPath = await grabPdf(page, 'pdf-earth-highest-no-amber.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Over limit');
  expect(text).toContain('Pump house');
  expect(text).toContain('8');
  expect(text).not.toContain('Highest reading');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf-earth-highest-no-amber.png'), 'Results', 'Over limit')).toBe('390');
});
