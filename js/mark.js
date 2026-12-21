/* Manufacturer curve image: PDF page render, pinch-zoom calibration, overlay. */
(function (root) {
  'use strict';

  function calc() { return root.IHTCalc; }

  function isPdfSource(src, blob) {
    const type = String((src && src.type) || (blob && blob.type) || '');
    const name = String((src && (src.name || src.storagePath)) || '');
    return type === 'application/pdf' || /\.pdf$/i.test(name);
  }

  function pdfLib() {
    const lib = root.pdfjsLib;
    if (!lib) throw new Error('PDF reader is not loaded');
    if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    return lib;
  }

  async function renderCurvePage(blob, src, pageNum) {
    if (!blob) throw new Error('Curve file is missing');
    if (!isPdfSource(src, blob)) {
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return { canvas: canvas, pageCount: 1, page: 1, width: canvas.width, height: canvas.height };
    }
    const data = await blob.arrayBuffer();
    const doc = await pdfLib().getDocument({ data: data }).promise;
    const pageCount = doc.numPages || 1;
    const page = Math.min(Math.max(1, parseInt(pageNum, 10) || 1), pageCount);
    const pg = await doc.getPage(page);
    const base = pg.getViewport({ scale: 1 });
    const scale = Math.min(2.4, 1400 / Math.max(base.width, base.height, 1));
    const viewport = pg.getViewport({ scale: Math.max(1.2, scale) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await pg.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
    return { canvas: canvas, pageCount: pageCount, page: page, width: canvas.width, height: canvas.height };
  }

  function mapOf(mark) {
    if (!mark) return null;
    if (mark.map && mark.map.origin) return mark.map;
    return calc().fitCurveMap(mark);
  }

  function drawOverlay(ctx, width, height, map, targets, measured) {
    if (!ctx || !map) return;
    const C = calc();
    (targets || []).forEach(function (t) {
      const pix = C.mapCurvePoint(map, t.flow, t.head);
      if (!pix) return;
      const x = pix.x * width;
      const y = pix.y * height;
      const r = t.duty ? 13 : 10;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = t.duty ? '#e94560' : '#0f3460';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = t.duty ? '#ffffff' : '#5aa2ff';
      ctx.stroke();
      if (t.duty) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#e94560';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(t.n), x, y + 0.5);
    });
    (measured || []).forEach(function (m) {
      const pix = C.mapCurvePoint(map, m.flow, m.head);
      if (!pix) return;
      const x = pix.x * width;
      const y = pix.y * height;
      const s = 11;
      ctx.fillStyle = '#c47b12';
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.strokeStyle = '#fff4d6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - s / 2, y - s / 2, s, s);
      ctx.fillStyle = '#1a1a2e';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(m.n), x + s / 2 + 3, y);
    });
  }

  function paintMarkedCanvas(pageCanvas, mark, targets, measured) {
    const out = document.createElement('canvas');
    out.width = pageCanvas.width;
    out.height = pageCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(pageCanvas, 0, 0);
    drawOverlay(ctx, out.width, out.height, mapOf(mark), targets, measured);
    return out;
  }

  async function markedJpeg(blob, src, mark, targets, measured) {
    const page = await renderCurvePage(blob, src, mark && mark.page);
    const painted = paintMarkedCanvas(page.canvas, mark, targets, measured);
    return painted.toDataURL('image/jpeg', 0.84);
  }

  function dist(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function openCalibrator(opts) {
    opts = opts || {};
    const blob = opts.blob;
    const src = opts.src || {};
    const existing = opts.existing || null;
    const startPage = (existing && existing.page) || 1;
    const overlay = document.createElement('div');
    overlay.className = 'overlay mark-overlay';
    overlay.dataset.testid = 'mark-calibrator';
    overlay.innerHTML =
      '<div class="cap" data-testid="mark-instruction">Loading curve…</div>' +
      '<div class="mark-pages" id="markPages" hidden></div>' +
      '<div class="mark-stage" data-testid="mark-stage">' +
        '<canvas data-testid="mark-canvas"></canvas>' +
        '<div class="mark-cross" hidden></div>' +
        '<canvas class="mark-loupe" width="120" height="120" hidden></canvas>' +
      '</div>' +
      '<div class="mark-bar">' +
        '<input class="in" id="markValue" data-testid="mark-value" inputmode="decimal" autocomplete="off" hidden>' +
        '<button class="btn primary" type="button" id="markNext" data-testid="mark-next" hidden>Next</button>' +
        '<button class="btn ghost" type="button" id="markClose" data-testid="mark-close">Close</button>' +
      '</div>';
    document.body.append(overlay);

    const stage = overlay.querySelector('.mark-stage');
    const view = overlay.querySelector('[data-testid="mark-canvas"]');
    const cross = overlay.querySelector('.mark-cross');
    const loupe = overlay.querySelector('.mark-loupe');
    const instruction = overlay.querySelector('[data-testid="mark-instruction"]');
    const valueEl = overlay.querySelector('#markValue');
    const nextBtn = overlay.querySelector('#markNext');
    const pagesEl = overlay.querySelector('#markPages');
    const ctx = view.getContext('2d');

    const steps = [
      { axis: 'flow', i: 0, tap: 'Tap the 1st flow-axis mark', ask: 'Flow (m3/h)' },
      { axis: 'flow', i: 1, tap: 'Tap the 2nd flow-axis mark', ask: 'Flow (m3/h)' },
      { axis: 'head', i: 0, tap: 'Tap the 1st head-axis mark', ask: 'Head (m)' },
      { axis: 'head', i: 1, tap: 'Tap the 2nd head-axis mark', ask: 'Head (m)' }
    ];
    const cal = { flow: [null, null], head: [null, null] };
    let step = 0;
    let pending = null;
    let pageCanvas = null;
    let pageCount = 1;
    let page = startPage;
    let scale = 1, tx = 0, ty = 0, fit = 1;
    const pointers = new Map();
    let pinch = null;
    let pan = null;
    let moved = false;

    function close() {
      overlay.remove();
      if (opts.onClose) opts.onClose();
    }
    overlay.querySelector('#markClose').onclick = close;

    function stageSize() {
      const r = stage.getBoundingClientRect();
      return { w: r.width, h: r.height, left: r.left, top: r.top };
    }

    function fitView() {
      if (!pageCanvas) return;
      const s = stageSize();
      fit = Math.min(s.w / pageCanvas.width, s.h / pageCanvas.height);
      scale = fit;
      tx = (s.w - pageCanvas.width * scale) / 2;
      ty = (s.h - pageCanvas.height * scale) / 2;
    }

    function imageToStage(nx, ny) {
      return {
        x: tx + nx * pageCanvas.width * scale,
        y: ty + ny * pageCanvas.height * scale
      };
    }

    function stageToImage(sx, sy) {
      return {
        x: (sx - tx) / (pageCanvas.width * scale),
        y: (sy - ty) / (pageCanvas.height * scale)
      };
    }

    function publishHit() {
      const s = stageSize();
      const a = imageToStage(0, 0);
      const b = imageToStage(1, 1);
      root.__markHit = {
        left: s.left + a.x,
        top: s.top + a.y,
        width: b.x - a.x,
        height: b.y - a.y,
        page: page
      };
    }

    function draw() {
      if (!pageCanvas) return;
      const s = stageSize();
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      view.width = Math.max(1, Math.round(s.w * dpr));
      view.height = Math.max(1, Math.round(s.h * dpr));
      view.style.width = s.w + 'px';
      view.style.height = s.h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, s.w, s.h);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(scale, scale);
      ctx.drawImage(pageCanvas, 0, 0);
      cal.flow.concat(cal.head).forEach(function (p, idx) {
        if (!p) return;
        const x = p.x * pageCanvas.width;
        const y = p.y * pageCanvas.height;
        ctx.beginPath();
        ctx.arc(x, y, 7 / scale, 0, Math.PI * 2);
        ctx.strokeStyle = idx < 2 ? '#5aa2ff' : '#4cd28a';
        ctx.lineWidth = 2 / scale;
        ctx.stroke();
      });
      if (pending) {
        const x = pending.x * pageCanvas.width;
        const y = pending.y * pageCanvas.height;
        ctx.strokeStyle = '#e94560';
        ctx.lineWidth = 1.5 / scale;
        ctx.beginPath();
        ctx.moveTo(x - 16 / scale, y);
        ctx.lineTo(x + 16 / scale, y);
        ctx.moveTo(x, y - 16 / scale);
        ctx.lineTo(x, y + 16 / scale);
        ctx.stroke();
      }
      ctx.restore();
      publishHit();
    }

    function showLoupe(clientX, clientY) {
      if (!pageCanvas) return;
      const s = stageSize();
      const sx = clientX - s.left;
      const sy = clientY - s.top;
      const img = stageToImage(sx, sy);
      loupe.hidden = false;
      cross.hidden = false;
      cross.style.left = sx + 'px';
      cross.style.top = sy + 'px';
      let lx = sx - 70;
      let ly = sy - 150;
      if (ly < 8) ly = sy + 28;
      if (lx < 8) lx = 8;
      if (lx > s.w - 128) lx = s.w - 128;
      loupe.style.left = lx + 'px';
      loupe.style.top = ly + 'px';
      const lctx = loupe.getContext('2d');
      lctx.fillStyle = '#000';
      lctx.fillRect(0, 0, 120, 120);
      const zoom = 3.2;
      lctx.save();
      lctx.beginPath();
      lctx.arc(60, 60, 58, 0, Math.PI * 2);
      lctx.clip();
      lctx.translate(60, 60);
      lctx.scale(zoom, zoom);
      lctx.drawImage(pageCanvas, -img.x * pageCanvas.width, -img.y * pageCanvas.height);
      lctx.restore();
      lctx.strokeStyle = '#e94560';
      lctx.lineWidth = 1.5;
      lctx.beginPath();
      lctx.moveTo(60, 42);
      lctx.lineTo(60, 78);
      lctx.moveTo(42, 60);
      lctx.lineTo(78, 60);
      lctx.stroke();
      lctx.beginPath();
      lctx.arc(60, 60, 58, 0, Math.PI * 2);
      lctx.strokeStyle = '#fff';
      lctx.stroke();
    }

    function hideLoupe() {
      loupe.hidden = true;
      cross.hidden = true;
    }

    function setAsk(on) {
      valueEl.hidden = !on;
      nextBtn.hidden = !on;
      if (on) {
        valueEl.value = '';
        valueEl.placeholder = steps[step].ask;
        instruction.textContent = steps[step].ask;
        setTimeout(function () { valueEl.focus(); }, 30);
      } else if (step < steps.length) {
        instruction.textContent = steps[step].tap;
      }
    }

    function finishCal() {
      const C = calc();
      const flow = cal.flow.map(function (p) { return { x: p.x, y: p.y, value: p.value }; });
      const head = cal.head.map(function (p) { return { x: p.x, y: p.y, value: p.value }; });
      const map = C.fitCurveMap({ flow: flow, head: head });
      if (!map) {
        instruction.textContent = 'Those marks do not make a chart. Try again.';
        step = 0;
        cal.flow = [null, null];
        cal.head = [null, null];
        pending = null;
        setAsk(false);
        draw();
        return;
      }
      const mark = {
        page: page,
        storagePath: src.storagePath || '',
        flow: flow,
        head: head,
        map: map
      };
      overlay.remove();
      if (opts.onSave) opts.onSave(mark, { width: pageCanvas.width, height: pageCanvas.height });
    }

    nextBtn.onclick = function () {
      const n = calc().num(valueEl.value);
      if (n === null || !pending) return;
      const cur = steps[step];
      cal[cur.axis][cur.i] = { x: pending.x, y: pending.y, value: n };
      pending = null;
      step += 1;
      if (step >= steps.length) finishCal();
      else {
        setAsk(false);
        draw();
      }
    };
    valueEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') nextBtn.click();
    });

    function placeAt(clientX, clientY) {
      if (step >= steps.length || !valueEl.hidden) return;
      const s = stageSize();
      const img = stageToImage(clientX - s.left, clientY - s.top);
      if (img.x < -0.02 || img.x > 1.02 || img.y < -0.02 || img.y > 1.02) return;
      pending = {
        x: Math.min(1, Math.max(0, img.x)),
        y: Math.min(1, Math.max(0, img.y))
      };
      setAsk(true);
      draw();
    }

    stage.addEventListener('pointerdown', function (e) {
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinch = { d: dist(pts[0], pts[1]), scale: scale, cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2, tx: tx, ty: ty };
        pan = null;
        hideLoupe();
      } else if (pointers.size === 1) {
        pan = { x: e.clientX, y: e.clientY, tx: tx, ty: ty };
        if (valueEl.hidden) showLoupe(e.clientX, e.clientY);
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && pinch) {
        const pts = Array.from(pointers.values());
        const d = dist(pts[0], pts[1]);
        const next = Math.min(fit * 8, Math.max(fit * 0.6, pinch.scale * (d / Math.max(pinch.d, 1))));
        const s = stageSize();
        const cx = (pts[0].x + pts[1].x) / 2 - s.left;
        const cy = (pts[0].y + pts[1].y) / 2 - s.top;
        const ix = (cx - pinch.tx) / pinch.scale;
        const iy = (cy - pinch.ty) / pinch.scale;
        scale = next;
        tx = cx - ix * scale;
        ty = cy - iy * scale;
        pinch.tx = tx;
        pinch.ty = ty;
        pinch.scale = scale;
        pinch.d = d;
        moved = true;
        draw();
        return;
      }
      if (pan && pointers.size === 1) {
        const dx = e.clientX - pan.x;
        const dy = e.clientY - pan.y;
        if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
        if (moved) {
          tx = pan.tx + dx;
          ty = pan.ty + dy;
          hideLoupe();
          draw();
        } else if (valueEl.hidden) {
          showLoupe(e.clientX, e.clientY);
        }
      }
    });
    function endPointer(e) {
      const was = pointers.size;
      pointers.delete(e.pointerId);
      if (was === 1 && !moved && valueEl.hidden) placeAt(e.clientX, e.clientY);
      hideLoupe();
      pan = null;
      if (pointers.size < 2) pinch = null;
    }
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', function (e) {
      pointers.delete(e.pointerId);
      hideLoupe();
      pan = null;
      pinch = null;
    });

    async function load(pageNum) {
      instruction.textContent = 'Loading curve…';
      const rendered = await renderCurvePage(blob, src, pageNum);
      pageCanvas = rendered.canvas;
      pageCount = rendered.pageCount;
      page = rendered.page;
      if (pageCount > 1) {
        pagesEl.hidden = false;
        pagesEl.innerHTML = '<label class="note" for="markPage">Page</label>' +
          '<select class="in" id="markPage" data-testid="mark-page">' +
          Array.from({ length: pageCount }, function (_, i) {
            const n = i + 1;
            return '<option value="' + n + '"' + (n === page ? ' selected' : '') + '>' + n + '</option>';
          }).join('') + '</select>';
        pagesEl.querySelector('#markPage').onchange = function () {
          step = 0;
          pending = null;
          cal.flow = [null, null];
          cal.head = [null, null];
          setAsk(false);
          load(this.value).catch(function (err) {
            instruction.textContent = err.message || 'Could not open that page';
          });
        };
      } else pagesEl.hidden = true;
      fitView();
      setAsk(false);
      draw();
    }

    load(startPage).catch(function (err) {
      instruction.textContent = err.message || 'Could not open the curve file';
    });
    addEventListener('resize', function onResize() {
      if (!overlay.isConnected) { removeEventListener('resize', onResize); return; }
      fitView();
      draw();
    });
    return overlay;
  }

  async function paintHost(host, opts) {
    if (!host) return;
    opts = opts || {};
    if (!host.querySelector('[data-testid="original-curve"]')) {
      host.innerHTML = '<p class="note">Opening the curve…</p>';
    }
    try {
      const page = await renderCurvePage(opts.blob, opts.src, opts.mark && opts.mark.page);
      const painted = paintMarkedCanvas(page.canvas, opts.mark, opts.targets, opts.measured);
      painted.className = 'mark-preview';
      painted.dataset.testid = 'original-curve';
      painted.setAttribute('role', 'img');
      painted.setAttribute('aria-label', 'Test points on the manufacturer curve');
      host.innerHTML = '';
      host.append(painted);
      const marks = document.createElement('div');
      marks.hidden = true;
      marks.dataset.testid = 'original-marks';
      const C = calc();
      const map = mapOf(opts.mark);
      (opts.targets || []).forEach(function (t) {
        const pix = C.mapCurvePoint(map, t.flow, t.head);
        const el = document.createElement('span');
        el.dataset.testid = 'orig-target';
        el.dataset.n = String(t.n);
        el.dataset.duty = t.duty ? '1' : '0';
        if (pix) { el.dataset.x = pix.x.toFixed(4); el.dataset.y = pix.y.toFixed(4); }
        marks.append(el);
      });
      (opts.measured || []).forEach(function (m) {
        const pix = C.mapCurvePoint(map, m.flow, m.head);
        const el = document.createElement('span');
        el.dataset.testid = 'orig-measured';
        el.dataset.n = String(m.n);
        if (pix) { el.dataset.x = pix.x.toFixed(4); el.dataset.y = pix.y.toFixed(4); }
        marks.append(el);
      });
      host.append(marks);
    } catch (e) {
      host.innerHTML = '<p class="note">This curve file is not on this phone yet. Open it again when you have signal.</p>';
    }
  }

  root.IHTMark = {
    isPdfSource: isPdfSource,
    renderCurvePage: renderCurvePage,
    drawOverlay: drawOverlay,
    paintMarkedCanvas: paintMarkedCanvas,
    markedJpeg: markedJpeg,
    openCalibrator: openCalibrator,
    paintHost: paintHost
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
