const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ART = '/opt/cursor/artifacts';
const FIX = path.join(__dirname, 'fixtures');
fs.mkdirSync(ART, { recursive: true });
fs.mkdirSync(FIX, { recursive: true });

const PHOTO = path.join(FIX, 'sync-photo.jpg');
const CLIP = path.join(FIX, 'sync-clip.webm');

function mediaFiles() {
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x3366aa:s=640x480', '-frames:v', '1', PHOTO], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x2244aa:s=160x120:d=1', '-c:v', 'libvpx-vp9', '-t', '1', CLIP], { stdio: 'ignore' });
}

async function hideToast(page) {
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
}

async function openPerf(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1&fresh=1');
  await page.getByRole('button', { name: /Taman Mawar Tank/ }).click();
  await page.getByTestId('add-pump').click();
  await page.locator('#pmake').fill('Acme Pumps');
  await page.locator('#pmodel').fill('CP-45');
  await page.locator('#pcap').fill('36');
  await page.locator('#bk').click();
  await page.getByTestId('new-perf').click();
  await expect(page.getByTestId('point-cam-0')).toBeVisible();
}

async function addPointPhoto(page) {
  await page.getByTestId('point-cam-0').click();
  await page.getByTestId('point-photo').setInputFiles({
    name: 'point-1.jpg',
    mimeType: 'image/jpeg',
    buffer: fs.readFileSync(PHOTO)
  });
  await expect(page.getByTestId('point-badge-0')).toHaveText('📷 1');
}

async function readStoredBlob(page, fileId) {
  return page.evaluate(async id => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('iht-pump-test');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const f = await new Promise((res, rej) => {
      const t = db.transaction('files', 'readonly');
      const q = t.objectStore('files').get(id);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (!f || !f.blob) return { size: 0, kind: '', status: f && f.status };
    const buf = await f.blob.arrayBuffer();
    return { size: buf.byteLength, kind: f.blob.constructor.name, status: f.status };
  }, fileId);
}

test('a hung upload does not block a later reading from syncing', async ({ page }) => {
  test.setTimeout(90000);
  mediaFiles();
  await openPerf(page);
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
  await page.evaluate(() => window.__iht.holdUploads());
  await addPointPhoto(page);
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files.some(f => f.status === 'uploading' || f.status === 'queued');
  })).toBe(true);
  await page.getByTestId('flow-avg').fill('41.5');
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const rec = Object.values(s.cloud['pm/tests/records'] || {}).find(r => r && r.type === 'perf' && !r.deleted);
    return rec && rec.points && rec.points[0] && rec.points[0].flowAvg;
  }), { timeout: 15000 }).toBe('41.5');
  await page.evaluate(() => window.__iht.releaseUploads());
});

test('overlapping sync triggers upload a file once', async ({ page }) => {
  test.setTimeout(90000);
  mediaFiles();
  await openPerf(page);
  await page.evaluate(() => window.__iht.setUploadDelay(900));
  await addPointPhoto(page);
  await page.evaluate(async () => {
    await Promise.all([
      window.__iht.syncNow(),
      window.__iht.syncNow(),
      window.__iht.syncNow(),
      window.__iht.syncNow(),
      window.__iht.syncNow()
    ]);
  });
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files.length > 0 && s.files.every(f => f.status === 'done');
  }), { timeout: 20000 }).toBe(true);
  const starts = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const path = s.files[0] && s.files[0].path;
    return { path: path, n: (window.__iht.uploadStarts() || {})[path] || 0 };
  });
  expect(starts.n).toBe(1);
});

test('an unreadable file ends as Failed and the header leaves Syncing', async ({ page }) => {
  test.setTimeout(90000);
  mediaFiles();
  page.on('dialog', d => d.dismiss());
  await openPerf(page);
  await page.evaluate(() => window.__iht.setOnline(false));
  await addPointPhoto(page);
  await page.evaluate(() => {
    Blob.prototype.arrayBuffer = function () {
      return Promise.reject(new DOMException('The requested file could not be read', 'NotReadableError'));
    };
  });
  await page.evaluate(() => window.__iht.setOnline(true));
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files[0] && s.files[0].status;
  }), { timeout: 15000 }).toBe('failed');
  const failed = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return { error: s.files[0].error, pendingN: s.pendingN, failedN: s.failedN, header: document.getElementById('saved').textContent };
  });
  expect(failed.error).toMatch(/cannot be read/i);
  expect(failed.pendingN).toBe(0);
  expect(failed.failedN).toBe(1);
  expect(failed.header).toBe('Synced · 1 file failed');
  await expect(page.locator('#saved')).toHaveText('Synced · 1 file failed');
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_header_file_failed.png'), fullPage: false });

  await page.getByTestId('point-badge-0').click();
  await expect(page.getByTestId('point-media-sheet')).toBeVisible();
  await expect(page.getByTestId('point-media-sheet').locator('[data-file-status]')).toContainText('Failed:');
  await expect(page.getByTestId('point-media-retry')).toBeVisible();
  await expect(page.getByTestId('point-media-sheet').getByRole('button', { name: 'Delete' })).toBeVisible();
  await hideToast(page);
  await page.screenshot({ path: path.join(ART, 'phone_point_media_status.png'), fullPage: false });
});

test('Retry sends a failed file after the cause is cleared', async ({ page }) => {
  test.setTimeout(90000);
  mediaFiles();
  await openPerf(page);
  await page.evaluate(() => window.__iht.failUploads('Permission denied', 'storage/unauthorized'));
  await addPointPhoto(page);
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files[0] && s.files[0].status;
  }), { timeout: 15000 }).toBe('failed');
  await expect(page.locator('#saved')).toHaveText('Synced · 1 file failed');
  await page.evaluate(() => window.__iht.allowUploads());
  await page.getByTestId('point-badge-0').click();
  await page.getByTestId('point-media-retry').click();
  await expect.poll(async () => page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    return s.files[0] && s.files[0].status === 'done' && s.cloudFiles.length === 1;
  }), { timeout: 15000 }).toBe(true);
  await expect(page.locator('#saved')).toHaveText('Synced', { timeout: 15000 });
});

test('a stored video can still be read after a reload', async ({ page }) => {
  test.setTimeout(90000);
  mediaFiles();
  await openPerf(page);
  await page.evaluate(() => window.__iht.setOnline(false));
  await page.getByTestId('media-caption').fill('Reload clip');
  await page.getByTestId('media-video').setInputFiles({
    name: 'clip.webm',
    mimeType: 'video/webm',
    buffer: fs.readFileSync(CLIP)
  });
  await expect(page.getByTestId('media-item')).toBeVisible();
  await expect(page.getByText('Reload clip')).toBeVisible();
  const before = await page.evaluate(async () => {
    const s = await window.__iht.snapshot();
    const f = s.files.find(x => /^video\//.test(x.type));
    return f && { id: f.id, size: f.size, kind: f.blobKind, status: f.status };
  });
  expect(before.size).toBeGreaterThan(0);
  expect(before.kind).toBe('Blob');
  const recId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.goto('/?e2e=1&startOffline=1#/t/' + recId);
  await expect(page.getByText('Reload clip')).toBeVisible({ timeout: 15000 });
  const after = await readStoredBlob(page, before.id);
  expect(after.size).toBe(before.size);
  expect(after.size).toBeGreaterThan(0);
  expect(after.status).toBe('queued');
});
