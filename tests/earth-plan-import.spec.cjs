const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PLAN_PDF = path.join(FIX, 'synthetic-site-plan.pdf');
const PHOTO = path.join(FIX, 'site-photo.jpg');

function makePdf(filePath) {
  const stream = '0.95 0.93 0.86 rg 0 0 400 400 re f\n0.20 0.27 0.40 RG 2 w 24 24 352 352 re S\n0.45 0.58 0.70 rg 48 220 140 110 re f\n0.35 0.52 0.40 rg 210 60 140 130 re f\n';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Contents 4 0 R /Resources << >> >>',
    '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + 'endstream'
  ];
  let body = '%PDF-1.4\n';
  const offsets = [0];
  objs.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body));
    body += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const xref = Buffer.byteLength(body);
  body += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= objs.length; i++) body += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  body += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  fs.writeFileSync(filePath, body);
}

function makePhoto() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x3d6b8a:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
}

function doc(id, name, extra) {
  const ext = (String(name).match(/\.[a-z0-9]+$/i) || ['.pdf'])[0].toLowerCase();
  const image = ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp' || ext === '.gif';
  return Object.assign({
    id: id,
    projectId: 'demo-mawar',
    name: name,
    type: image ? 'image/jpeg' : (ext === '.pdf' ? 'application/pdf' : 'application/octet-stream'),
    size: 12000,
    storagePath: 'pm/projects/demo-mawar/' + id + ext,
    uploadedAt: '2026-03-01T00:00:00.000Z'
  }, extra || {});
}

async function hideToast(page) {
  await page.evaluate(() => {
    const t = document.getElementById('toast');
    if (t) t.hidden = true;
    const snow = document.getElementById('iht-xmas-snow');
    if (snow) snow.remove();
  });
}

async function shot(page, name) {
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

async function seedFile(page, storagePath, file, type) {
  const bytes = Array.from(fs.readFileSync(file));
  await page.evaluate(({ storagePath, bytes, type }) => {
    window.__iht.seedCloudFile(storagePath, bytes, type);
  }, { storagePath, bytes, type });
}

async function openEarth(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('new-earth').click();
  await expect(page.getByTestId('add-site-plan')).toBeVisible();
}

async function tapDrawing(page, nx, ny) {
  await page.waitForFunction(() => window.__earthHit && window.__earthHit.width > 20);
  const hit = await page.evaluate(() => window.__earthHit);
  await page.mouse.click(hit.left + hit.width * nx, hit.top + hit.height * ny);
}

function pdfPages(pdfPath) {
  const out = execFileSync('python3', ['-c',
    'import sys,pymupdf,json\n' +
    'd=pymupdf.open(sys.argv[1])\n' +
    'pages=[p.get_text() for p in d]\n' +
    'print(d.page_count)\n' +
    'print("---")\n' +
    'print(json.dumps(pages))\n',
    pdfPath
  ], { encoding: 'utf8' });
  const split = out.indexOf('---\n');
  const pages = JSON.parse(out.slice(split + 4));
  return { count: Number(out.slice(0, split).trim()), text: pages.join('\n'), pages: pages };
}

async function savePdf(page, filename) {
  await page.evaluate(() => { window.__lastPdf = null; });
  await page.getByTestId('pdf').click();
  await page.waitForFunction(() => window.__lastPdf && window.__lastPdf.byteLength > 800);
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const pdf = path.join(ART, filename);
  fs.writeFileSync(pdf, Buffer.from(b64, 'base64'));
  return pdf;
}

test('import a project PDF as a site plan, pin it, and show it in the PDF', async ({ page }) => {
  test.setTimeout(180000);
  makePdf(PLAN_PDF);
  makePhoto();

  await openEarth(page);
  await expect(page.getByTestId('earth-plan-import')).toBeVisible();
  await page.getByTestId('earth-plans').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-from-project-button.png');

  const plan = doc('site-plan', 'Synthetic site layout.pdf', { uploadedAt: '2026-04-02T08:00:00.000Z', size: fs.statSync(PLAN_PDF).size });
  const photo = doc('site-photo', 'Pump house photo.jpg', { uploadedAt: '2026-03-20T08:00:00.000Z' });
  const notes = doc('notes', 'minutes.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    uploadedAt: '2026-04-10T08:00:00.000Z'
  });
  await page.evaluate(async (next) => { await window.__iht.setDocuments(next); }, {
    [plan.id]: plan,
    [photo.id]: photo,
    [notes.id]: notes
  });
  await seedFile(page, plan.storagePath, PLAN_PDF, 'application/pdf');
  await seedFile(page, photo.storagePath, PHOTO, 'image/jpeg');

  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('1.2');

  await page.getByTestId('earth-plan-import').click();
  await expect(page.getByRole('heading', { name: 'Project files' })).toBeVisible();
  await expect(page.getByTestId('plan-doc-pick')).toHaveCount(2);
  expect(await page.locator('[data-testid="plan-doc-pick"] .doc-name').allTextContents()).toEqual([
    'Synthetic site layout.pdf',
    'Pump house photo.jpg'
  ]);
  await expect(page.getByTestId('plan-doc-pick').first()).toContainText('PDF');
  await expect(page.getByTestId('plan-doc-pick').first()).toContainText('02/04/2026');
  await expect(page.getByText('minutes.docx')).toHaveCount(0);
  await shot(page, 'phone-earth-project-files-sheet.png');

  await page.getByTestId('plan-doc-pick').first().click();
  await expect(page.locator('[data-testid="earth-drawing-caption"][value="Synthetic site layout.pdf"]')).toBeVisible();
  await expect(page.getByTestId('earth-drawing')).toHaveCount(1);
  await page.getByTestId('earth-plans').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-imported-drawing.png');

  const imported = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    const drawing = (rec.drawings || [])[0];
    const file = s.files.find(f => drawing && f.id === drawing.id);
    return {
      caption: drawing && drawing.caption,
      kind: drawing && drawing.kind,
      path: drawing && drawing.path,
      sourceDocId: drawing && drawing.sourceDocId,
      fileType: file && file.type,
      filePath: file && file.path
    };
  });
  expect(imported.caption).toBe('Synthetic site layout.pdf');
  expect(imported.kind).toBe('site-plan');
  expect(imported.sourceDocId).toBe('site-plan');
  expect(imported.path).toMatch(/^pm\/tests\/demo-mawar\/[^/]+\/[^/]+\.jpg$/);
  expect(imported.fileType).toBe('image/jpeg');
  expect(imported.filePath).toBe(imported.path);

  await page.getByTestId('earth-pin-0').click();
  await expect(page.getByTestId('earth-pin-overlay')).toBeVisible();
  await tapDrawing(page, 0.35, 0.40);
  await page.getByTestId('earth-pin-done').click();
  await expect(page.getByTestId('earth-pin-overlay')).toHaveCount(0);
  await expect(page.getByTestId('earth-unmarked-0')).toHaveCount(0);
  await page.getByTestId('earth-plans').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-imported-drawing-pin.png');

  await page.evaluate(() => window.__iht.flush());
  const pdf = await savePdf(page, 'pdf-earthing-imported-site-plan.pdf');
  const parsed = pdfPages(pdf);
  expect(parsed.text).toContain('EARTHING TEST REPORT');
  expect(parsed.text).toContain('Synthetic site layout.pdf');
  expect(parsed.text).toContain('Marked: E1');
  const planAt = parsed.pages.findIndex(t => t.indexOf('Synthetic site layout.pdf') >= 0);
  expect(planAt).toBeGreaterThan(0);
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdf, path.join(ART, 'pdf-earth-imported-site-plan.png'), path.join(ART, 'pdf-earth-imported-site-plan.txt'), String(planAt)]);
});

test('project files sheet searches a long list and hides non PDF or image files', async ({ page }) => {
  await openEarth(page);
  const bag = {};
  for (let i = 1; i <= 7; i++) {
    const d = doc('plan-' + i, 'Layout ' + i + '.pdf', { uploadedAt: '2026-03-' + String(10 + i).padStart(2, '0') + 'T00:00:00.000Z' });
    bag[d.id] = d;
  }
  bag.notes = doc('notes', 'minutes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  await page.evaluate(async (next) => { await window.__iht.setDocuments(next); }, bag);
  await page.getByTestId('earth-plan-import').click();
  await expect(page.getByTestId('plan-doc-search')).toBeVisible();
  await expect(page.getByTestId('plan-doc-pick')).toHaveCount(7);
  expect(await page.locator('[data-testid="plan-doc-pick"] .doc-name').allTextContents()).toEqual([
    'Layout 7.pdf', 'Layout 6.pdf', 'Layout 5.pdf', 'Layout 4.pdf', 'Layout 3.pdf', 'Layout 2.pdf', 'Layout 1.pdf'
  ]);
  await page.getByTestId('plan-doc-search').fill('Layout 3');
  await expect(page.getByTestId('plan-doc-pick')).toHaveCount(1);
  await expect(page.getByTestId('plan-doc-pick')).toContainText('Layout 3.pdf');
});

test('offline or a Storage permission error leaves the earthing record unchanged', async ({ page }) => {
  makePdf(PLAN_PDF);
  await openEarth(page);
  const plan = doc('site-plan', 'Synthetic site layout.pdf');
  await page.evaluate(async (next) => { await window.__iht.setDocuments(next); }, { [plan.id]: plan });
  await seedFile(page, plan.storagePath, PLAN_PDF, 'application/pdf');

  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('earth-plan-import').click();
  await page.getByTestId('plan-doc-pick').click();
  await expect(page.locator('#toast')).toContainText('No signal');
  await expect(page.getByTestId('earth-drawing')).toHaveCount(0);
  let drawings = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return (rec.drawings || []).length;
  });
  expect(drawings).toBe(0);

  await page.evaluate(() => window.__iht.setOnline(true));
  await page.evaluate(() => window.__iht.failDownloads('Permission denied', 'storage/unauthorized'));
  await page.getByTestId('earth-plan-import').click();
  await page.getByTestId('plan-doc-pick').click();
  await expect(page.locator('#toast')).toContainText('Could not download that project file');
  await expect(page.getByTestId('earth-drawing')).toHaveCount(0);
  drawings = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return (rec.drawings || []).length;
  });
  expect(drawings).toBe(0);
});

test('test-only projects hide From project files', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByTestId('new-project').click();
  await page.getByTestId('np-name').fill('Synthetic Site Trial');
  await page.getByTestId('np-save').click();
  await expect(page.getByRole('heading', { name: 'Synthetic Site Trial' })).toBeVisible();
  await page.getByTestId('new-earth').click();
  await expect(page.getByTestId('add-site-plan')).toBeVisible();
  await expect(page.getByTestId('earth-plan-import')).toHaveCount(0);
});
