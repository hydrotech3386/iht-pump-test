const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

async function grabPdf(page, filename) {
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
  const png = pdf.replace(/\.pdf$/, '.png');
  const txt = pdf.replace(/\.pdf$/, '.txt');
  execFileSync('python3', [path.join(__dirname, 'render_pdf.py'), pdf, png, txt], { encoding: 'utf8' });
  return fs.readFileSync(txt, 'utf8');
}

test('LAP/EO list, test-only project, newest tests first', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await expect(page.getByTestId('project-search')).toBeVisible();

  await expect(page.getByText('Taman Mawar Tank')).toBeVisible();
  await expect(page.getByText('Kampung Air Booster')).toBeVisible();
  await expect(page.getByText('Synthetic STP Plant')).toHaveCount(0);
  await expect(page.getByText('Synthetic Other Job')).toHaveCount(0);
  await expect(page.getByTestId('project')).toHaveCount(2);
  const badges = page.getByTestId('type-badge');
  await expect(badges.filter({ hasText: 'LAP' })).toHaveCount(1);
  await expect(badges.filter({ hasText: 'EO' })).toHaveCount(1);
  await shot(page, 'phone-projects-lap-eo.png');

  await page.getByTestId('project-search').fill('stp');
  await expect(page.getByText('No project matches.')).toBeVisible();
  await page.getByTestId('project-search').fill('');

  await page.goto('/?e2e=1#/p/demo-stp');
  await expect(page.getByRole('heading', { name: 'Synthetic STP Plant' })).toBeVisible();
  await expect(page.getByTestId('add-pump')).toBeVisible();

  await page.goto('/?e2e=1');
  await expect(page.getByTestId('new-project')).toBeVisible();
  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('new-project').click();
  await expect(page.getByTestId('np-name')).toBeVisible();
  await expect(page.locator('[data-ptype="LAP"]')).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'phone-new-project-form.png');

  await page.getByTestId('np-save').click();
  await expect(page.locator('#np-err')).toHaveText('Enter a project name');
  await page.getByTestId('np-name').fill('Synthetic Site Trial');
  await page.getByTestId('np-client').fill('Example Client Sdn Bhd');
  await page.getByTestId('np-site').fill('Lot 8, Jalan Contoh, Ipoh');
  await page.getByTestId('np-save').click();
  await expect(page.getByRole('heading', { name: 'Synthetic Site Trial' })).toBeVisible();
  await expect(page.getByTestId('type-badge')).toHaveText('Test only');
  await expect(page.getByTestId('edit-project')).toBeVisible();
  await expect(page.getByTestId('delete-project')).toBeVisible();

  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme');
  await page.locator('#pmodel').fill('CP-20');
  await page.locator('#pcap').fill('36');
  await page.locator('#phead').fill('20');
  await page.locator('#bk').click();
  await expect(page.getByText('Acme')).toBeVisible();

  await page.getByTestId('new-perf').click();
  await page.locator('#dt').fill('2026-01-10');
  await page.locator('[data-pi="0"][data-pk="flowAvg"]').fill('36');
  await page.locator('[data-pi="0"][data-pk="p1"]').fill('1');
  await page.locator('[data-pi="0"][data-pk="p2"]').fill('21');
  await page.evaluate(() => window.__iht.flush());
  const pdfText = await grabPdf(page, 'pdf-test-only-project.pdf');
  expect(pdfText).toContain('Synthetic Site Trial');
  expect(pdfText).toContain('Lot 8, Jalan Contoh, Ipoh');

  await page.locator('#bk').click();
  await expect(page.getByTestId('add-pump')).toBeVisible();
  await page.getByTestId('new-earth').click();
  await page.locator('#dt').fill('2026-12-20');
  await page.locator('[data-ri="0"][data-rf="location"]').fill('Pump house');
  await page.evaluate(() => window.__iht.flush());
  await page.locator('#bk').click();
  await expect(page.getByTestId('add-pump')).toBeVisible();

  const dates = await page.getByTestId('test-item').evaluateAll(els => els.map(el => el.dataset.date));
  expect(dates[0]).toBe('2026-12-20');
  expect(dates[1]).toBe('2026-01-10');
  await expect(page.getByTestId('delete-project')).toHaveCount(0);
  await shot(page, 'phone-test-only-project.png');

  const created = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.testProjects.find(p => p.name === 'Synthetic Site Trial');
  });
  expect(created.source).toBe('test');
  expect(created.createdBy).toBe('test-tech');
  expect(created.projectType).toBe('LAP');
  expect(created.client).toBe('Example Client Sdn Bhd');

  const hash = await page.evaluate(() => location.hash);
  await page.goto('/?e2e=1&startOffline=1' + hash);
  await expect(page.getByRole('heading', { name: 'Synthetic Site Trial' })).toBeVisible();
  await expect(page.getByTestId('test-item')).toHaveCount(2);
  await page.evaluate(() => window.__iht.refreshProjects());
  await expect(page.getByRole('heading', { name: 'Synthetic Site Trial' })).toBeVisible();
  const afterRefresh = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return {
      kept: s.testProjects.some(p => p.name === 'Synthetic Site Trial' && !p.deleted),
      pmHasTrial: s.projects.some(p => p.name === 'Synthetic Site Trial')
    };
  });
  expect(afterRefresh.kept).toBe(true);
  expect(afterRefresh.pmHasTrial).toBe(false);

  await page.locator('#bk').click();
  await expect(page.getByText('Synthetic Site Trial')).toBeVisible();
  await expect(page.getByTestId('type-badge').filter({ hasText: 'Test only' })).toHaveCount(1);

  await page.evaluate(() => window.__iht.setOnline(true));
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  const synced = await page.evaluate(async id => {
    const s = await window.__iht.snapshot();
    return s.cloud['pm/tests/projects'][id];
  }, created.id);
  expect(synced.name).toBe('Synthetic Site Trial');
  expect(synced.source).toBe('test');
  expect(synced.createdBy).toBe('test-tech');

  await page.getByRole('button', { name: /Synthetic Site Trial/ }).click();
  await page.getByTestId('edit-project').click();
  await page.getByTestId('np-name').fill('Synthetic Site Trial Edited');
  await page.locator('[data-ptype="EO"]').click();
  await page.getByTestId('np-save').click();
  await expect(page.getByRole('heading', { name: 'Synthetic Site Trial Edited' })).toBeVisible();
  await expect(page.getByText('EO')).toBeVisible();
});
