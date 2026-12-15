const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PLATE = path.join(FIX, 'plate.jpg');
const CURVE = path.join(FIX, 'curve.jpg');
const CLIP = path.join(FIX, 'clip.webm');

function mediaFiles() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0xcc3333:s=800x500', '-frames:v', '1', PLATE], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x228855:s=900x600', '-frames:v', '1', CURVE], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x2244aa:s=160x120:d=1', '-c:v', 'libvpx-vp9', '-t', '1', CLIP], { stdio: 'ignore' });
}

const CURVE_READING = {
  pumpModel: 'CP-45',
  ratedFlow: 45,
  ratedHead: 30.6,
  speedRpm: 1450,
  minFlow: 0,
  maxFlow: 70,
  notes: 'Synthetic curve for the test.',
  curve: [
    { flow: 0, head: 40, eff: 0, powerKw: 2.2 },
    { flow: 20, head: 36, eff: 60, powerKw: 4.1 },
    { flow: 45, head: 30.6, eff: 75, powerKw: 5.5 },
    { flow: 70, head: 15, eff: 55, powerKw: 7.4 }
  ]
};

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

test('nameplate scan, offline media, and pump-curve flows', async ({ page }) => {
  test.setTimeout(180000);
  mediaFiles();
  page.on('dialog', d => {
    if (/Delete/.test(d.message())) d.accept();
    else d.dismiss();
  });

  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pno').fill('1');

  await page.evaluate(() => {
    window.__iht.stub('readNameplate', () => {
      const e = new Error('missing');
      e.code = 'not-found';
      throw e;
    });
  });
  await page.getByTestId('scan-pump').setInputFiles(PLATE);
  await expect(page.getByText('The AI reader is not available right now.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('read-again-pump')).toBeVisible();

  const callsAfterError = await page.evaluate(() => window.__iht.calls().length);
  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('scan-pump').setInputFiles(PLATE);
  await expect(page.getByText('Tap Read again when you have signal.')).toBeVisible();
  expect(await page.evaluate(() => window.__iht.calls().length)).toBe(callsAfterError);
  await page.evaluate(() => window.__iht.setOnline(true));

  await page.evaluate(() => {
    window.__iht.stub('readNameplate', () => ({
      pumpBrand: 'Acme Pumps',
      pumpModel: 'CP-45',
      pumpFlow: 36,
      pumpHead: 20,
      notes: 'Flow was printed as 36 m3/h.'
    }));
  });
  await page.getByTestId('read-again-pump').click();
  await expect(page.getByTestId('ai-photo')).toBeVisible();
  await expect(page.getByTestId('ai-notes')).toHaveText('Flow was printed as 36 m3/h.');
  await expect(page.getByTestId('ai-pumpBrand')).toHaveValue('Acme Pumps');
  await page.getByTestId('ai-photo').scrollIntoViewIfNeeded();
  await shot(page, 'phone_nameplate_review.png');
  await page.getByTestId('ai-apply').click();
  await expect(page.locator('#pmake')).toHaveValue('Acme Pumps');
  await expect(page.locator('#pmodel')).toHaveValue('CP-45');
  await expect(page.locator('#pcap')).toHaveValue('36');
  await expect(page.locator('#phead')).toHaveValue('20');

  await page.evaluate(() => {
    window.__iht.stub('readNameplate', () => ({
      pumpBrand: null,
      pumpModel: 'CP-45B',
      pumpFlow: null,
      pumpHead: 22,
      notes: ''
    }));
  });
  await page.getByTestId('read-again-pump').click();
  await expect(page.getByTestId('ai-pumpBrand')).toHaveValue('Acme Pumps');
  await page.getByTestId('ai-apply').click();
  await expect(page.locator('#pmake')).toHaveValue('Acme Pumps');
  await expect(page.locator('#pmodel')).toHaveValue('CP-45B');
  await expect(page.locator('#pcap')).toHaveValue('36');
  await expect(page.locator('#phead')).toHaveValue('22');

  await page.locator('#mpf').fill('0.91');
  await page.evaluate(() => {
    window.__iht.stub('readNameplate', data => {
      if (data.kind !== 'motor') throw new Error('expected a motor plate');
      return {
        motorBrand: 'Acme Motors', motorModel: 'M-55', rpm: 1450, pole: 4,
        power: 5.5, motorEff: 90, ratedV: 400, ratedA: 11,
        notes: 'Poles taken from 1450 rpm.'
      };
    });
  });
  await page.getByTestId('scan-motor').setInputFiles(PLATE);
  await expect(page.getByTestId('ai-extra')).toContainText('1450');
  await expect(page.getByTestId('ai-extra')).toContainText('Poles');
  await expect(page.getByTestId('ai-extra')).toContainText('400');
  await expect(page.getByTestId('ai-power')).toHaveValue('5.5');
  await page.getByTestId('ai-apply').click();
  await expect(page.locator('#mmake')).toHaveValue('Acme Motors');
  await expect(page.locator('#mkw')).toHaveValue('5.5');
  await expect(page.locator('#mamp')).toHaveValue('11');
  await expect(page.locator('#meff')).toHaveValue('90');
  await expect(page.locator('#mpf')).toHaveValue('0.91');

  const plateCalls = await page.evaluate(() => window.__iht.calls().filter(c => c.name === 'readNameplate'));
  expect(plateCalls.some(c => c.data.kind === 'pump')).toBe(true);
  expect(plateCalls.some(c => c.data.kind === 'motor')).toBe(true);
  for (const c of plateCalls) {
    expect(c.data.images.length).toBeGreaterThan(0);
    expect(c.data.images.length).toBeLessThanOrEqual(3);
    for (const img of c.data.images) {
      expect(img.startsWith('data:')).toBe(false);
      expect(img.length).toBeGreaterThan(50);
    }
  }

  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files.length > 0 && s.files.every(f => f.status === 'done');
  })).toBe(true);

  await page.evaluate(reading => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, CURVE_READING);
  await page.getByTestId('curve-import').click();
  await page.getByTestId('doc-pick').click();
  await expect(page.getByTestId('curve-chart')).toBeVisible();
  await expect(page.getByTestId('curve-notes')).toHaveText('Synthetic curve for the test.');
  await page.getByTestId('curve-chart').scrollIntoViewIfNeeded();
  await shot(page, 'phone_curve_review.png');
  await page.getByTestId('curve-apply').click();
  await expect(page.getByTestId('curve-saved')).toContainText('45');

  const imported = await page.evaluate(() => window.__iht.calls().filter(c => c.name === 'readPumpCurve').pop());
  expect(imported.data.storagePath).toBe('pm/projects/demo-mawar/synthetic-pump-curve.pdf');
  expect(imported.data.images).toBeFalsy();
  expect(imported.data.hints.pumpModel).toBe('CP-45B');
  expect(imported.data.hints.ratedFlow).toBe(36);

  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('rated-flow')).toHaveValue('45');
  await expect(page.getByTestId('reco-0')).toContainText('31.5');
  await expect(page.getByTestId('reco-0')).toContainText('33.52');
  await expect(page.getByTestId('reco-1')).toContainText('38.25');
  await expect(page.getByTestId('reco-1')).toContainText('32.06');
  await expect(page.getByTestId('reco-2')).toContainText('45');
  await expect(page.getByTestId('reco-2')).toContainText('30.6');
  await expect(page.getByTestId('reco-3')).toContainText('51.75');
  await expect(page.getByTestId('reco-3')).toContainText('26.39');
  await expect(page.getByTestId('reco-4')).toContainText('58.5');
  await expect(page.getByTestId('reco-4')).toContainText('22.18');
  await page.getByTestId('pct-0').fill('60');
  await expect(page.getByTestId('reco-0')).toContainText('27');
  await page.getByTestId('pct-0').fill('70');
  await expect(page.getByTestId('reco-0')).toContainText('31.5');
  await page.getByTestId('reco-0').scrollIntoViewIfNeeded();
  await shot(page, 'phone_flow_recommendation.png');
  await page.getByTestId('use-points').click();
  await expect(page.getByTestId('target-0')).toContainText('31.5');
  await expect(page.getByTestId('target-0')).toContainText('33.52');
  await expect(page.getByTestId('target-4')).toContainText('58.5');

  const perfId = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.records.find(r => r.type === 'perf' && !r.deleted).id;
  });

  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('media-caption').fill('Site gauge');
  await page.getByTestId('media-photo').setInputFiles({ name: 'gauge.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(PLATE) });
  await expect(page.getByText('Site gauge')).toBeVisible();
  await page.getByTestId('media-caption').fill('Run-up clip');
  await page.getByTestId('media-video').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: fs.readFileSync(CLIP) });
  await expect(page.getByText('Run-up clip')).toBeVisible();
  await expect(page.locator('[data-file-status]').first()).toContainText('Waiting to upload');

  await page.locator('#bk').click();
  await page.locator('[data-set]').click();
  await page.getByTestId('curve-upload').setInputFiles({ name: 'curve-shot.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(CURVE) });
  await expect(page.getByTestId('curve-file')).toBeVisible();
  await expect(page.getByText('Tap Read curve')).toBeVisible();

  await page.goto('/?e2e=1&startOffline=1#/t/' + perfId);
  await expect(page.getByText('Site gauge')).toBeVisible();
  await expect(page.getByText('Run-up clip')).toBeVisible();
  await expect(page.locator('[data-file-status]').first()).toContainText('Waiting to upload');
  const queued = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return {
      waiting: s.files.filter(f => f.status === 'queued').map(f => f.path),
      cloudFiles: s.cloudFiles
    };
  });
  expect(queued.cloudFiles).toEqual([]);
  expect(queued.waiting.some(p => /\/curve-.+\.jpg$/.test(p))).toBe(true);
  expect(queued.waiting.filter(p => /\.jpg$/.test(p)).length).toBeGreaterThan(0);
  expect(queued.waiting.some(p => /\.webm$/.test(p))).toBe(true);
  await page.getByTestId('media-section').scrollIntoViewIfNeeded();
  await shot(page, 'phone_media_section.png');

  await page.evaluate(() => window.__iht.setOnline(true));
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files.every(f => f.status === 'done') && s.cloudFiles.some(p => /\/curve-.+\.jpg$/.test(p));
  }), { timeout: 20000 }).toBe(true);

  const synced = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const id = location.hash.split('/')[2];
    const rec = s.cloud['pm/tests/records'][id];
    return { media: rec.media, files: s.cloudFiles };
  });
  const media = Object.values(synced.media);
  const photo = media.find(m => m.caption === 'Site gauge');
  const video = media.find(m => m.caption === 'Run-up clip');
  expect(photo.type).toBe('image/jpeg');
  expect(photo.path).toContain('pm/tests/demo-mawar/');
  expect(photo.uploadedBy).toBe('tech@example.com');
  expect(photo.size).toBeGreaterThan(100);
  expect(typeof photo.takenAt).toBe('number');
  expect(synced.files).toContain(photo.path);
  expect(video.type).toBe('video/webm');
  expect(video.path).toContain('pm/tests/demo-mawar/');
  expect(synced.files).toContain(video.path);

  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const pdfPath = path.join(ART, 'pdf-with-photos.pdf');
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  const pdfText = execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdfPath, path.join(ART, 'pdf-with-photos-p0.png'), path.join(ART, 'pdf-with-photos.txt')], { encoding: 'utf8' });
  const text = fs.readFileSync(path.join(ART, 'pdf-with-photos.txt'), 'utf8');
  expect(text).toContain('Photos');
  expect(text).toContain('Site gauge');
  expect(text).toContain('Run-up clip');
  expect(text).toContain('Videos (not printed)');
  expect(text).toContain('Recommended test points');
  expect(text).toContain('Target flow');
  expect(text).toContain('Expected head');
  expect(text).toContain('31.5');
  expect(text).toContain('33.52');
  expect(text).toContain('Pump curve');
  expect(text).toContain('Synthetic curve for the test.');
  const photoPage = execFileSync('python3', ['-c', `
import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
out = sys.argv[2]
found = False
for i, page in enumerate(doc):
    t = page.get_text()
    if 'Photos' in t and 'Site gauge' in t:
        page.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6)).save(out)
        print(i)
        found = True
        break
if not found:
    raise SystemExit('photo page not found')
`, pdfPath, path.join(ART, 'pdf_photo_page.png')], { encoding: 'utf8' });
  expect(photoPage.trim()).toMatch(/^\d+$/);
  expect(pdfText).toMatch(/\d+/);

  await page.getByRole('button', { name: 'View Site gauge' }).click();
  await expect(page.getByTestId('photo-viewer')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'View Run-up clip' }).click();
  await expect(page.getByTestId('video-player')).toBeVisible();
  expect(await page.getByTestId('video-player').getAttribute('src')).toBeTruthy();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByTestId('media-item').filter({ hasText: 'Site gauge' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Site gauge')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(async (p) => {
    const s = await window.__iht.snapshot();
    return s.cloudFiles.includes(p) || s.files.some(f => f.path === p);
  }, photo.path)).toBe(false);

  await page.locator('#bk').click();
  await page.locator('[data-set]').click();
  await page.evaluate(reading => {
    window.__iht.stub('readPumpCurve', () => JSON.parse(JSON.stringify(reading)));
  }, CURVE_READING);
  await page.getByTestId('curve-read').click();
  await expect(page.getByTestId('curve-chart')).toBeVisible();
  const direct = await page.evaluate(() => window.__iht.calls().filter(c => c.name === 'readPumpCurve').pop());
  expect(Array.isArray(direct.data.images)).toBe(true);
  expect(direct.data.images).toHaveLength(1);
  expect(direct.data.images[0].startsWith('data:')).toBe(false);
  expect(direct.data.storagePath).toBeFalsy();
  expect(direct.data.hints.ratedFlow).toBe(36);
});
