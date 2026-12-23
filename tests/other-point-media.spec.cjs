const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PHOTO = path.join(FIX, 'other-point-photo.jpg');

function makePhoto() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x1f7a4d:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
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

async function startProject(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme Pumps');
  await page.locator('#pmodel').fill('CP-45');
  await page.locator('#bk').click();
}

async function addPointPhoto(page, cam, badge) {
  await expect(page.getByTestId(cam)).toBeVisible();
  await expect(page.getByTestId(badge)).toHaveCount(0);
  await page.getByTestId(cam).click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'site-point.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.getByTestId(badge)).toHaveText('📷 1');
  await expect(page.getByTestId('media-section').getByText('No photos or videos yet.')).toBeVisible();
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
  const rendered = execFileSync('python3', ['-c', `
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
`, pdfPath, pngPath, needleA, needleB], { encoding: 'utf8' });
  return rendered.trim();
}

test('vibration keeps a photo on one pump position, shows the live table, and does not copy the photo', async ({ page }) => {
  test.setTimeout(120000);
  makePhoto();
  await startProject(page);
  await page.getByTestId('new-vib').click();
  await page.getByRole('button', { name: '2 pumps', exact: true }).click();

  await expect(page.getByTestId('point-cam-v:0:dePump')).toBeVisible();
  await expect(page.getByTestId('point-cam-v:0:ndePump')).toBeVisible();
  await expect(page.getByTestId('point-cam-v:1:body')).toBeVisible();
  await expect(page.locator('[data-testid^="point-cam-v:"]')).toHaveCount(12);

  await page.locator('[data-pump="0"][data-part="0"][data-axis="x"]').fill('1.1');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="y"]').fill('2.5');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="z"]').fill('0.4');
  await page.locator('[data-pump="0"][data-part="0"][data-axis="temp"]').fill('71');
  await page.locator('[data-noise="0"]').fill('68');
  await expect(page.getByTestId('vib-0-0-max')).toHaveText('2.5');
  await expect(page.getByTestId('vib-0-0-temp')).toHaveClass(/hot/);
  await expect(page.getByTestId('vib-0-1-x')).toHaveText('');
  await expect(page.getByTestId('vib-0-1-max')).toHaveText('');
  await expect(page.getByTestId('vib-noise-0')).toHaveText('Noise 68 dB');
  await pin(page.getByTestId('live-results'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_vib_live_table.png'), fullPage: false, scale: 'css' });

  await addPointPhoto(page, 'point-cam-v:0:dePump', 'point-badge-v:0:dePump');
  await pin(page.getByTestId('point-cam-v:0:dePump'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_vib_camera_badge.png'), fullPage: false, scale: 'css' });

  const recId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.goto('/?e2e=1#/t/' + recId);
  await expect(page.getByTestId('point-badge-v:0:dePump')).toHaveText('📷 1', { timeout: 15000 });
  const stored = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'vib' && !r.deleted);
    const media = rec && rec.pumps && rec.pumps[0] && rec.pumps[0].parts && rec.pumps[0].parts[0] && rec.pumps[0].parts[0].media;
    return { count: media ? media.length : 0, path: media && media[0] && media[0].path };
  });
  expect(stored.count).toBe(1);
  expect(stored.path).toMatch(/^pm\/tests\/demo-mawar\/[^/]+\/[^/]+\.jpg$/);

  await page.getByTestId('point-badge-v:0:dePump').click();
  await expect(page.getByTestId('point-media-sheet')).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_vib_media_sheet.png'), fullPage: false, scale: 'css' });
  await page.getByRole('button', { name: 'Close' }).click();

  const pdfPath = await grabPdf(page, 'pdf-vib-point.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Test point photos');
  expect(text).toContain('Pump 1 · Drive end pump');
  expect(text).toContain('Results');
  expect(text).toContain('2.5');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf_vib_point_photo.png'), 'Test point photos', 'Drive end pump')).toBe('390');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf_vib_results.png'), 'Results', 'Max')).toBe('390');

  await page.locator('#bk').click();
  await page.getByTestId('new-vib').click();
  await page.getByRole('button', { name: '2 pumps', exact: true }).click();
  await expect(page.getByTestId('point-cam-v:0:dePump')).toBeVisible();
  await expect(page.getByTestId('point-badge-v:0:dePump')).toHaveCount(0);
  const copied = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const recs = s.records.filter(r => r.type === 'vib' && !r.deleted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const rec = recs[0];
    const media = rec.pumps[0] && rec.pumps[0].parts[0] && rec.pumps[0].parts[0].media;
    return { n: recs.length, media: media || [] };
  });
  expect(copied.n).toBe(2);
  expect(copied.media).toEqual([]);
});

test('alignment keeps a photo on the parallel table, shows the live table, and does not copy the photo', async ({ page }) => {
  test.setTimeout(120000);
  makePhoto();
  await startProject(page);
  await page.getByTestId('new-align').click();

  await expect(page.getByTestId('point-cam-parallel')).toBeVisible();
  await expect(page.getByTestId('point-cam-angular')).toBeVisible();
  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="top"]').fill('0.10');
  await page.locator('[data-axis="parallel"][data-pt="A"][data-side="side"]').fill('-0.40');
  await page.locator('[data-axis="angular"][data-pt="B"][data-side="top"]').fill('0.12');
  await expect(page.getByTestId('parallel-A-side')).toHaveClass(/peak/);
  await expect(page.getByTestId('align-largest-parallel')).toContainText('-0.40');
  await expect(page.getByTestId('angular-B-top')).toHaveClass(/peak/);
  await expect(page.getByTestId('parallel-B-top')).toHaveText('');
  await pin(page.getByTestId('live-results'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_align_live_table.png'), fullPage: false, scale: 'css' });

  await addPointPhoto(page, 'point-cam-parallel', 'point-badge-parallel');
  await pin(page.getByTestId('point-cam-parallel'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_align_camera_badge.png'), fullPage: false, scale: 'css' });

  const recId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.goto('/?e2e=1#/t/' + recId);
  await expect(page.getByTestId('point-badge-parallel')).toHaveText('📷 1', { timeout: 15000 });
  const stored = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'align' && !r.deleted);
    return { count: (rec.parallelMedia || []).length, angular: (rec.angularMedia || []).length };
  });
  expect(stored.count).toBe(1);
  expect(stored.angular).toBe(0);

  await page.getByTestId('point-badge-parallel').click();
  await expect(page.getByTestId('point-media-sheet')).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_align_media_sheet.png'), fullPage: false, scale: 'css' });
  await page.getByRole('button', { name: 'Close' }).click();

  const pdfPath = await grabPdf(page, 'pdf-align-point.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Test point photos');
  expect(text).toContain('Parallel alignment');
  expect(text).toContain('Largest offset');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf_align_results.png'), 'Results', 'Largest offset')).toBe('390');

  await page.locator('#bk').click();
  await page.getByTestId('new-align').click();
  await expect(page.getByTestId('point-badge-parallel')).toHaveCount(0);
  const copied = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const recs = s.records.filter(r => r.type === 'align' && !r.deleted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return { n: recs.length, media: recs[0].parallelMedia || [] };
  });
  expect(copied.n).toBe(2);
  expect(copied.media).toEqual([]);
});

test('earthing keeps a photo on the right row after add and remove, shows the live table, and does not copy the photo', async ({ page }) => {
  test.setTimeout(120000);
  makePhoto();
  page.on('dialog', d => d.accept());
  await startProject(page);
  await page.getByTestId('new-earth').click();

  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('1.2');
  await page.locator('[data-ri="1"][data-rf="location"]').fill('Suction tank');
  await page.locator('[data-ri="1"][data-rf="ohm"]').fill('3.5');
  await page.locator('[data-ri="2"][data-rf="ohm"]').fill('N/A');
  await expect(page.getByTestId('earth-1-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-0-ohm')).not.toHaveClass(/peak/);
  await expect(page.getByTestId('earth-2-ohm')).toHaveText('N/A');
  await expect(page.getByTestId('earth-1-ohm')).toHaveText('3.5');
  await expect(page.getByTestId('earth-highest')).toHaveCount(0);
  await pin(page.getByTestId('live-results'));
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_earth_live_table.png'), fullPage: false, scale: 'css' });

  const firstCam = page.locator('[data-testid^="point-cam-e:"]').first();
  await expect(firstCam).toBeVisible();
  await firstCam.click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'earth-point.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.locator('[data-testid^="point-badge-e:"]').first()).toHaveText('📷 1');
  await expect(page.getByTestId('media-section').getByText('No photos or videos yet.')).toBeVisible();
  await pin(page.locator('[data-testid^="point-cam-e:"]').first());
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_earth_camera_badge.png'), fullPage: false, scale: 'css' });

  await page.locator('#addRow').click();
  await expect(page.locator('[data-testid^="point-cam-e:"]')).toHaveCount(4);
  await page.locator('[data-del-row="3"]').click();
  await expect(page.locator('[data-testid^="point-badge-e:"]').first()).toHaveText('📷 1');

  const recId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.goto('/?e2e=1#/t/' + recId);
  await expect(page.locator('[data-testid^="point-badge-e:"]').first()).toHaveText('📷 1', { timeout: 15000 });
  const stored = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return {
      first: rec.rows[0] && rec.rows[0].media ? rec.rows[0].media.length : 0,
      second: rec.rows[1] && rec.rows[1].media ? rec.rows[1].media.length : 0,
      location: rec.rows[0] && rec.rows[0].location
    };
  });
  expect(stored.first).toBe(1);
  expect(stored.second).toBe(0);
  expect(stored.location).toBe('Pump house');

  await page.locator('[data-testid^="point-badge-e:"]').first().click();
  await expect(page.getByTestId('point-media-sheet')).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_earth_media_sheet.png'), fullPage: false, scale: 'css' });
  await page.getByRole('button', { name: 'Close' }).click();

  const pdfPath = await grabPdf(page, 'pdf-earth-point.pdf');
  const text = pdfText(pdfPath);
  expect(text).toContain('Test point photos');
  expect(text).toContain('Pump house');
  expect(text).toContain('Suction tank');
  expect(text).not.toContain('Highest reading');
  expect(savePdfPage(pdfPath, path.join(ART, 'pdf_earth_results.png'), 'Results', 'Suction tank')).toBe('390');

  await page.locator('#bk').click();
  await page.getByTestId('new-earth').click();
  await expect(page.locator('[data-testid^="point-badge-e:"]')).toHaveCount(0);
  const copied = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const recs = s.records.filter(r => r.type === 'earth' && !r.deleted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const media = recs[0].rows[0] && recs[0].rows[0].media;
    return { n: recs.length, media: media || [] };
  });
  expect(copied.n).toBe(2);
  expect(copied.media).toEqual([]);
});
