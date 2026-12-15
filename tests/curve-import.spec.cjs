const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

function doc(id, name, extra) {
  const ext = (String(name).match(/\.[a-z0-9]+$/i) || ['.pdf'])[0].toLowerCase();
  const image = ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp' || ext === '.gif';
  return Object.assign({
    id: id,
    projectId: 'demo-mawar',
    name: name,
    type: image ? 'image/jpeg' : (ext === '.pdf' ? 'application/pdf' : 'application/octet-stream'),
    size: 12000,
    storagePath: 'pm/projects/demo-mawar/' + id + ext
  }, extra || {});
}

async function openPumpSet(page, model) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmodel').fill(model);
}

async function showImport(page, docs) {
  const bag = {};
  for (const d of docs) bag[d.id] = d;
  await page.evaluate(async (next) => { await window.__iht.setDocuments(next); }, bag);
  await page.getByTestId('curve-import').click();
  await expect(page.getByRole('heading', { name: 'Project documents' })).toBeVisible();
}

async function labels(page) {
  return page.locator('[data-testid="doc-pick"] .doc-name').allTextContents();
}

test('import from project puts the pump curve file first with a Recommended badge', async ({ page }) => {
  await openPumpSet(page, 'CR125-2-2');
  await showImport(page, [
    doc('quote', 'quotation.pdf'),
    doc('msb', 'MSB drawing.pdf'),
    doc('photo', 'site photo.jpg'),
    doc('curve', 'PK Lee - Pump Curve CR125-2-2 (99142432).pdf'),
    doc('sheet', 'AAA technical data sheet.pdf'),
    doc('notes', 'pump curve notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
  ]);

  await expect(page.getByTestId('doc-pick')).toHaveCount(5);
  expect(await labels(page)).toEqual([
    'PK Lee - Pump Curve CR125-2-2 (99142432).pdf',
    'AAA technical data sheet.pdf',
    'MSB drawing.pdf',
    'quotation.pdf',
    'site photo.jpg'
  ]);
  await expect(page.getByTestId('doc-recommended')).toHaveCount(1);
  await expect(page.getByTestId('doc-pick').first()).toContainText('Recommended');
  await expect(page.getByTestId('doc-pick').nth(1)).not.toContainText('Recommended');
  await expect(page.getByText('pump curve notes.docx')).toHaveCount(0);

  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.locator('.sheet').evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({
    path: path.join(ART, 'phone_import_recommended.png'),
    fullPage: false,
    scale: 'css'
  });
});

test('import from project shows no Recommended badge when nothing matches', async ({ page }) => {
  await openPumpSet(page, 'CR125-2-2');
  await showImport(page, [
    doc('quote', 'quotation.pdf'),
    doc('photo', 'site photo.jpg'),
    doc('msb', 'MSB drawing.pdf'),
    doc('notes', 'minutes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
  ]);

  expect(await labels(page)).toEqual([
    'MSB drawing.pdf',
    'quotation.pdf',
    'site photo.jpg'
  ]);
  await expect(page.getByTestId('doc-recommended')).toHaveCount(0);
  await expect(page.getByText('minutes.docx')).toHaveCount(0);
});

test('a pump-model match is badged even without the word curve', async ({ page }) => {
  await openPumpSet(page, 'CR125-2-2');
  await showImport(page, [
    doc('quote', 'quotation.pdf'),
    doc('msb', 'MSB drawing.pdf'),
    doc('photo', 'site photo.jpg'),
    doc('model', 'CR 125 brochure.pdf')
  ]);

  expect(await labels(page)).toEqual([
    'CR 125 brochure.pdf',
    'MSB drawing.pdf',
    'quotation.pdf',
    'site photo.jpg'
  ]);
  await expect(page.getByTestId('doc-recommended')).toHaveCount(1);
  await expect(page.getByTestId('doc-pick').first()).toContainText('Recommended');
});
