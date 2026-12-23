const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PLAN1 = path.join(FIX, 'site-plan-1.jpg');
const PLAN2 = path.join(FIX, 'site-plan-2.jpg');
const PHOTO = path.join(FIX, 'earth-plan-point.jpg');

function makePlans() {
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'color=c=0xf3efe4:s=800x800',
    '-vf', 'drawbox=x=40:y=40:w=720:h=720:color=0x334466:t=6,drawbox=x=90:y=90:w=260:h=200:color=0x88a0b8:t=4,drawbox=x=430:y=420:w=240:h=220:color=0x6d8f72:t=4',
    '-frames:v', '1', PLAN1
  ], { stdio: 'ignore' });
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'color=c=0xe8eef6:s=800x800',
    '-vf', 'drawbox=x=50:y=50:w=700:h=700:color=0x1f3b5a:t=6,drawbox=x=120:y=140:w=220:h=180:color=0xc47b12:t=4,drawbox=x=420:y=360:w=250:h=240:color=0x3d6b8a:t=4',
    '-frames:v', '1', PLAN2
  ], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x1f7a4d:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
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

async function openEarth(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('new-earth').click();
  await expect(page.getByTestId('add-site-plan')).toBeVisible();
}

async function addPlan(page, file, caption) {
  await page.getByTestId('add-site-plan').click();
  await page.getByTestId('earth-plan-file').setInputFiles({
    name: path.basename(file),
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(file)
  });
  await expect(page.locator('[data-testid="earth-drawing-caption"][value="' + caption + '"]')).toBeVisible();
}

async function tapDrawing(page, nx, ny) {
  await page.waitForFunction(() => window.__earthHit && window.__earthHit.width > 20);
  const hit = await page.evaluate(() => window.__earthHit);
  await page.mouse.click(hit.left + hit.width * nx, hit.top + hit.height * ny);
}

async function pinRow(page, index, drawingIndex, nx, ny) {
  await page.getByTestId('earth-pin-' + index).click();
  const picks = page.getByTestId('earth-pick-drawing');
  if (await picks.count()) await picks.nth(drawingIndex).click();
  await expect(page.getByTestId('earth-pin-overlay')).toBeVisible();
  await tapDrawing(page, nx, ny);
  if (index === 0 && drawingIndex === 0) await shot(page, 'phone-earth-placing-pin.png');
  await page.getByTestId('earth-pin-done').click();
  await expect(page.getByTestId('earth-pin-overlay')).toHaveCount(0);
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

function pageIndex(pages, needle) {
  return pages.findIndex(t => t.indexOf(needle) >= 0);
}

function renderPdfPage(pdfPath, pageIndex, pngPath) {
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdfPath, pngPath, pngPath.replace(/\.png$/, '.txt'), String(pageIndex)]);
}

test('earth site plans, pins, offline reload, row delete, and PDF pages', async ({ page }) => {
  test.setTimeout(180000);
  makePlans();
  page.on('dialog', d => {
    if (/Delete|Replace/.test(d.message())) d.accept();
    else d.dismiss();
  });

  await openEarth(page);
  const order = await page.evaluate(() => {
    const plans = document.querySelector('[data-testid="earth-plans"]');
    const results = document.querySelector('[data-testid="live-results"]');
    const row = document.querySelector('[data-testid="earth-row"]');
    const following = Node.DOCUMENT_POSITION_FOLLOWING;
    return {
      plansBeforeResults: !!(plans && results && (plans.compareDocumentPosition(results) & following)),
      resultsBeforeRow: !!(results && row && (results.compareDocumentPosition(row) & following))
    };
  });
  expect(order.plansBeforeResults).toBe(true);
  expect(order.resultsBeforeRow).toBe(true);
  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.locator('[data-ri="0"][data-rf="position"]').fill('Point 2');
  await page.locator('[data-ri="0"][data-rf="ohm"]').fill('1.2');
  await page.locator('[data-ri="1"][data-rf="location"]').fill('Suction tank');
  await page.locator('[data-ri="1"][data-rf="ohm"]').fill('0.8');
  await page.locator('[data-ri="2"][data-rf="location"]').fill('MSB');
  await page.locator('[data-ri="2"][data-rf="ohm"]').fill('N/A');

  await expect(page.getByTestId('earth-unmarked-0')).toHaveText('not marked');
  await addPlan(page, PLAN1, 'Site plan 1');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'phone-earth-plans-above-results.png');
  await addPlan(page, PLAN2, 'Site plan 2');
  await expect(page.getByTestId('earth-drawing')).toHaveCount(2);
  await expect(page.getByTestId('earth-pin-0')).toBeVisible();
  await expect(page.locator('[data-testid^="point-cam-e:"]').first()).toBeVisible();
  await expect(page.getByTestId('live-results')).toBeVisible();
  await expect(page.getByTestId('earth-table')).toBeVisible();
  await page.getByTestId('earth-pin-0').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-pin-buttons.png');
  await page.getByTestId('live-results').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-results.png');
  await page.getByTestId('earth-plans').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-drawings.png');

  await pinRow(page, 0, 0, 0.28, 0.32);
  await pinRow(page, 1, 1, 0.62, 0.58);
  await expect(page.getByTestId('earth-unmarked-0')).toHaveCount(0);
  await expect(page.getByTestId('earth-unmarked-1')).toHaveCount(0);
  await expect(page.getByTestId('earth-unmarked-2')).toHaveText('not marked');

  await page.locator('[data-testid^="point-cam-e:"]').first().click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'earth-point.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.locator('[data-testid^="point-badge-e:"]').first()).toHaveText('📷 1');

  await page.getByTestId('earth-plans').scrollIntoViewIfNeeded();
  await shot(page, 'phone-earth-two-drawings-pins.png');

  await page.evaluate(() => window.__iht.flush());
  const pdf = await savePdf(page, 'pdf-earthing-site-plans.pdf');
  const parsed = pdfPages(pdf);
  expect(parsed.count).toBe(5);
  expect(parsed.text).toContain('EARTHING TEST REPORT');
  expect(parsed.text).toContain('Pump house');
  expect(parsed.text).toContain('Results');
  expect(parsed.text).not.toContain('Highest reading');
  expect(parsed.text).toContain('Test point photos');
  expect(parsed.text).toContain('Site plan 1');
  expect(parsed.text).toContain('Site plan 2');
  expect(parsed.text).toContain('Marked: E1');
  expect(parsed.text).toContain('Marked: E2');
  const resultsAt = pageIndex(parsed.pages, 'Results');
  const photosAt = pageIndex(parsed.pages, 'Test point photos');
  const plan1At = pageIndex(parsed.pages, 'Site plan 1');
  const plan2At = pageIndex(parsed.pages, 'Site plan 2');
  expect(resultsAt).toBeGreaterThan(0);
  expect(photosAt).toBeGreaterThan(resultsAt);
  expect(plan1At).toBeGreaterThan(photosAt);
  expect(plan2At).toBe(plan1At + 1);
  renderPdfPage(pdf, plan1At, path.join(ART, 'pdf-earth-site-plan-1.png'));
  renderPdfPage(pdf, plan2At, path.join(ART, 'pdf-earth-site-plan-2.png'));

  await page.evaluate(() => window.__iht.flush());
  const before = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return {
      drawings: (rec.drawings || []).map(d => ({ id: d.id, caption: d.caption, path: d.path, kind: d.kind })),
      pins: (rec.rows || []).map(r => r.pin || null),
      files: s.files.filter(f => rec.drawings.some(d => d.id === f.id)).map(f => ({ id: f.id, path: f.path, status: f.status, type: f.type }))
    };
  });
  expect(before.drawings).toHaveLength(2);
  expect(before.drawings[0].caption).toBe('Site plan 1');
  expect(before.drawings[1].caption).toBe('Site plan 2');
  expect(before.drawings[0].kind).toBe('site-plan');
  expect(before.drawings[0].path).toMatch(/^pm\/tests\/demo-mawar\/[^/]+\/[^/]+\.jpg$/);
  expect(before.pins[0]).toMatchObject({ drawingId: before.drawings[0].id });
  expect(before.pins[1]).toMatchObject({ drawingId: before.drawings[1].id });
  expect(before.pins[0].x).toBeGreaterThan(0.2);
  expect(before.pins[0].x).toBeLessThan(0.4);
  expect(before.pins[1].y).toBeGreaterThan(0.5);
  expect(before.pins[2]).toBeNull();
  expect(before.files).toHaveLength(2);
  expect(before.files.every(f => f.type === 'image/jpeg')).toBe(true);

  await page.evaluate(() => window.__iht.setOnline(false));
  await page.evaluate(() => window.__iht.flush());
  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&startOffline=1&xmas=0' + hash);
  await expect(page.getByTestId('earth-drawing')).toHaveCount(2);
  await expect(page.getByTestId('earth-drawing-caption').nth(0)).toHaveValue('Site plan 1');
  await expect(page.getByTestId('earth-unmarked-0')).toHaveCount(0);
  await expect(page.getByTestId('earth-unmarked-2')).toHaveText('not marked');
  const reloaded = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return (rec.rows || []).map(r => r.pin || null);
  });
  expect(reloaded[0].drawingId).toBe(before.drawings[0].id);
  expect(reloaded[1].drawingId).toBe(before.drawings[1].id);
  expect(reloaded[2]).toBeNull();

  await page.locator('[data-del-row="0"]').click();
  await expect(page.getByTestId('earth-row')).toHaveCount(2);
  await expect(page.locator('[data-ri="0"][data-rf="location"]')).toHaveValue('Suction tank');
  await expect(page.getByTestId('earth-unmarked-0')).toHaveCount(0);
  await expect(page.getByTestId('earth-unmarked-1')).toHaveText('not marked');
  const afterDelete = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return {
      pins: (rec.rows || []).map(r => r.pin || null),
      labels: [...document.querySelectorAll('.planpin')].map(el => el.textContent)
    };
  });
  expect(afterDelete.pins).toHaveLength(2);
  expect(afterDelete.pins[0].drawingId).toBe(before.drawings[1].id);
  expect(afterDelete.pins[1]).toBeNull();
  expect(afterDelete.labels).toEqual(['E1']);

  await page.evaluate(() => window.__iht.setOnline(true));
  const pdfAfter = await savePdf(page, 'pdf-earthing-site-plans-after-delete.pdf');
  const parsedAfter = pdfPages(pdfAfter);
  expect(parsedAfter.count).toBe(4);
  expect(parsedAfter.text).toContain('Marked: E1');
  expect(parsedAfter.text).not.toContain('Marked: E2');
  expect(parsedAfter.text).not.toContain('Highest reading');
  expect(pageIndex(parsedAfter.pages, 'Site plan 1')).toBeGreaterThan(pageIndex(parsedAfter.pages, 'Results'));
});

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
