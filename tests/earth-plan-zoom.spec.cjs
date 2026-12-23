const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PLAN = path.join(FIX, 'site-plan-zoom.jpg');

function makePlan() {
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'color=c=0xf4efe2:s=1600x1100',
    '-vf', [
      'drawbox=x=40:y=40:w=1520:h=1020:color=0x334466:t=8',
      'drawbox=x=120:y=140:w=280:h=220:color=0x88a0b8:t=5',
      'drawbox=x=980:y=620:w=360:h=280:color=0x6d8f72:t=5',
      'drawbox=x=520:y=360:w=180:h=140:color=0xc47b12:t=4',
      'drawbox=x=700:y=180:w=90:h=90:color=0x8b3a3a:t=4'
    ].join(','),
    '-frames:v', '1', PLAN
  ], { stdio: 'ignore' });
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
  await page.screenshot({ path: path.join(ART, name), fullPage: false, scale: 'css' });
}

async function openEarth(page, size) {
  await page.setViewportSize(size);
  await page.goto('/?e2e=1&fresh=1&xmas=0');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('new-earth').click();
  await expect(page.getByTestId('add-site-plan')).toBeVisible();
}

async function addPlan(page) {
  await page.getByTestId('add-site-plan').click();
  await page.getByTestId('earth-plan-file').setInputFiles({
    name: 'site-plan-zoom.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PLAN)
  });
  await expect(page.getByTestId('earth-drawing')).toHaveCount(1);
}

async function tapDrawing(page, nx, ny) {
  await page.waitForFunction(() => window.__earthHit && window.__earthHit.width > 20);
  const hit = await page.evaluate(() => window.__earthHit);
  await page.mouse.click(hit.left + hit.width * nx, hit.top + hit.height * ny);
}

async function pinAt(page, index, nx, ny) {
  await page.getByTestId('earth-pin-' + index).click();
  await expect(page.getByTestId('earth-pin-overlay')).toBeVisible();
  await tapDrawing(page, nx, ny);
  await page.getByTestId('earth-pin-done').click();
  await expect(page.getByTestId('earth-pin-overlay')).toHaveCount(0);
}

async function openViewer(page) {
  await page.getByTestId('earth-drawing-thumb').click();
  await expect(page.getByTestId('earth-drawing-view')).toBeVisible();
  await page.waitForFunction(() => window.__earthHit && window.__earthHit.width > 20);
}

async function zoomIn(page, times) {
  for (let i = 0; i < times; i++) await page.getByTestId('earth-zoom-in').click();
}

async function panStage(page, dx, dy) {
  const box = await page.getByTestId('earth-view-stage').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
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
  const pdfPath = path.join(ART, filename);
  const b64 = await page.evaluate(() => {
    const buf = new Uint8Array(window.__lastPdf);
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  return pdfPath;
}

test('laptop zoom, crop, outside-pin warning, and cropped PDF page', async ({ page }) => {
  test.setTimeout(180000);
  makePlan();
  await openEarth(page, { width: 1280, height: 800 });
  await addPlan(page);
  await pinAt(page, 0, 0.22, 0.28);
  await pinAt(page, 1, 0.78, 0.72);

  await openViewer(page);
  await expect(page.getByTestId('earth-zoom-in')).toBeVisible();
  await expect(page.getByTestId('earth-zoom-out')).toBeVisible();
  await expect(page.getByTestId('earth-zoom-fit')).toBeVisible();
  const fitScale = await page.evaluate(() => window.__earthHit.scale);
  await zoomIn(page, 4);
  await panStage(page, 220, 160);
  const zoomScale = await page.evaluate(() => window.__earthHit.scale);
  expect(zoomScale).toBeGreaterThan(fitScale * 1.8);
  await shot(page, 'laptop-earth-plan-zoomed.png');

  await page.getByTestId('earth-crop-set').click();
  await expect(page.getByTestId('earth-crop-warn')).toBeVisible();
  await expect(page.getByTestId('earth-crop-warn')).toContainText('E2');
  await shot(page, 'laptop-earth-plan-crop.png');

  await page.getByTestId('earth-view-close').click();
  await expect(page.getByTestId('earth-drawing-view')).toHaveCount(0);
  await expect(page.getByTestId('earth-crop-outside-0')).toContainText('E2');

  await page.evaluate(() => window.__iht.flush());
  const saved = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return rec.drawings[0].crop;
  });
  expect(saved.w).toBeGreaterThan(0.05);
  expect(saved.w).toBeLessThan(0.85);
  expect(saved.h).toBeGreaterThan(0.05);
  expect(saved.h).toBeLessThan(0.85);

  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&xmas=0' + hash);
  await expect(page.getByTestId('earth-crop-outside-0')).toContainText('E2');
  const reloaded = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return rec.drawings[0].crop;
  });
  expect(reloaded.x).toBeCloseTo(saved.x, 5);
  expect(reloaded.w).toBeCloseTo(saved.w, 5);

  const pdf = await savePdf(page, 'pdf-earth-plan-crop.pdf');
  const parsed = pdfPages(pdf);
  expect(parsed.text).toContain('Marked: E1, E2');
  const planAt = parsed.pages.findIndex(t => t.indexOf('Site plan 1') >= 0);
  expect(planAt).toBeGreaterThan(0);
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdf, path.join(ART, 'pdf-earth-plan-crop.png'), path.join(ART, 'pdf-earth-plan-crop.txt'), String(planAt)]);

  await openViewer(page);
  await page.getByTestId('earth-crop-clear').click();
  await expect(page.getByTestId('earth-crop-warn')).toBeHidden();
  await page.getByTestId('earth-view-close').click();
  await expect(page.getByTestId('earth-crop-outside-0')).toHaveCount(0);
  const cleared = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = s.records.find(r => r.type === 'earth' && !r.deleted);
    return rec.drawings[0].crop || null;
  });
  expect(cleared).toBeNull();
});

test('phone site plan viewer zooms and a drag does not place a pin', async ({ page }) => {
  test.setTimeout(120000);
  makePlan();
  await openEarth(page, { width: 390, height: 844 });
  await addPlan(page);

  await page.getByTestId('earth-pin-0').click();
  await expect(page.getByTestId('earth-pin-overlay')).toBeVisible();
  await page.waitForFunction(() => window.__earthHit && window.__earthHit.width > 20);
  const stage = await page.getByTestId('earth-pin-stage').boundingBox();
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width / 2 + 40, stage.y + stage.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId('earth-pin-done').click();
  await expect(page.getByTestId('earth-unmarked-0')).toHaveText('not marked');

  await pinAt(page, 0, 0.24, 0.30);
  await openViewer(page);
  await zoomIn(page, 3);
  const phoneStage = await page.getByTestId('earth-view-stage').boundingBox();
  await page.mouse.move(phoneStage.x + phoneStage.width / 2, phoneStage.y + phoneStage.height / 2);
  await page.mouse.down();
  await page.mouse.move(phoneStage.x + phoneStage.width / 2 + 70, phoneStage.y + phoneStage.height / 2 + 50, { steps: 6 });
  await page.mouse.up();
  await shot(page, 'phone-earth-plan-zoomed.png');
  await page.getByTestId('earth-crop-set').click();
  await shot(page, 'phone-earth-plan-crop.png');
  await page.getByTestId('earth-view-close').click();
  await expect(page.getByTestId('earth-drawing-thumb')).toBeVisible();
});
