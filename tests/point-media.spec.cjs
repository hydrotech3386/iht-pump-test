const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PHOTO = path.join(FIX, 'point-photo.jpg');

function makePhoto() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x3366aa:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
}

async function hideToast(page) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
}

test('a photo on test point 2 stays with that point and is not copied', async ({ page }) => {
  test.setTimeout(120000);
  makePhoto();
  page.on('dialog', d => {
    if (/Delete/.test(d.message())) d.accept();
    else d.dismiss();
  });
  await page.setViewportSize({ width: 400, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme Pumps');
  await page.locator('#pmodel').fill('CP-45');
  await page.locator('#pcap').fill('36');
  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();

  await expect(page.getByTestId('point-cam-1')).toBeVisible();
  await expect(page.getByTestId('point-badge-1')).toHaveCount(0);
  await page.getByTestId('point-cam-1').click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'point-2.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.getByTestId('point-badge-1')).toHaveText('📷 1');
  await expect(page.getByTestId('media-section').getByText('No photos or videos yet.')).toBeVisible();

  const card = page.getByTestId('point-card').nth(1);
  await card.evaluate(el => {
    const header = document.querySelector('header');
    const y = el.getBoundingClientRect().top + window.scrollY - ((header && header.offsetHeight) || 0) - 8;
    window.scrollTo(0, Math.max(0, y));
  });
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_point_camera_badge.png'), fullPage: false, scale: 'css' });

  const recId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.goto('/?e2e=1#/t/' + recId);
  await expect(page.getByTestId('point-badge-1')).toHaveText('📷 1', { timeout: 15000 });
  const stored = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'perf' && !r.deleted);
    const media = rec && rec.points && rec.points[1] && rec.points[1].media;
    return {
      count: media ? media.length : 0,
      path: media && media[0] && media[0].path,
      kind: media && media[0] && media[0].kind,
      files: s.files.filter(f => f.path && f.path.indexOf('/' + rec.id + '/') >= 0).length
    };
  });
  expect(stored.count).toBe(1);
  expect(stored.kind).toBe('photo');
  expect(stored.path).toMatch(/^pm\/tests\/demo-mawar\/[^/]+\/[^/]+\.jpg$/);
  expect(stored.files).toBeGreaterThan(0);

  await page.getByTestId('point-badge-1').click();
  await expect(page.getByTestId('point-media-sheet')).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_point_media_viewer.png'), fullPage: false, scale: 'css' });
  await page.getByTestId('point-media-item').click();
  await expect(page.getByTestId('photo-viewer')).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_point_media_overlay.png'), fullPage: false, scale: 'css' });
  await page.getByRole('button', { name: 'Close' }).click();

  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const pdfPath = path.join(ART, 'pdf-point-photos.pdf');
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  const rendered = execFileSync('python3', ['-c', `
import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
out = sys.argv[2]
found = False
text = []
for page in doc:
    t = page.get_text()
    text.append(t)
    if 'Test point photos' in t and 'Point 2' in t:
        zoom = 400 / float(page.rect.width)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        if pix.width != 400:
            zoom = zoom * 400 / pix.width
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        pix.save(out)
        print(pix.width)
        found = True
        break
if not found:
    raise SystemExit('point photo page not found:\\n' + '\\n'.join(text))
`, pdfPath, path.join(ART, 'pdf_point_photos_page.png')], { encoding: 'utf8' });
  expect(rendered.trim()).toBe('400');
  const pdfText = execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdfPath, path.join(ART, 'pdf-point-photos-p0.png'), path.join(ART, 'pdf-point-photos.txt')], { encoding: 'utf8' });
  expect(pdfText).toMatch(/\d+/);
  const allText = fs.readFileSync(path.join(ART, 'pdf-point-photos.txt'), 'utf8');
  expect(allText).toContain('Point 2');
  expect(allText).toContain('Test point photos');

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('point-cam-1')).toBeVisible();
  await expect(page.getByTestId('point-badge-1')).toHaveCount(0);
  const copied = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const recs = s.records.filter(r => r.type === 'perf' && !r.deleted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const rec = recs[0];
    return {
      n: recs.length,
      media: rec.points[1] && rec.points[1].media,
      readings: rec.points[1] && rec.points[1].flowAvg
    };
  });
  expect(copied.n).toBe(2);
  expect(copied.media || []).toEqual([]);
  expect(copied.readings || '').toBe('');
});
