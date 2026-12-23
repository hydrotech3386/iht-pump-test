/* Earthing site-plan drawings: pinch-zoom pin placement and numbered marks. */
(function (root) {
  'use strict';

  function dist(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function clamp01(n) {
    n = Number(n);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1, Math.max(0, n));
  }

  function drawPins(ctx, width, height, pins, scale) {
    const screen = !!(scale && scale > 0);
    const s = screen ? scale : 1;
    const base = Math.max(16, Math.min(width, height) * 0.034);
    (pins || []).forEach(function (p) {
      if (!p || p.x == null || p.y == null) return;
      const x = clamp01(p.x) * width;
      const y = clamp01(p.y) * height;
      const r = screen ? ((p.active ? 13 : 11) / s) : (p.active ? base * 1.12 : base);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = p.active ? '#e94560' : '#0f3460';
      ctx.fill();
      ctx.lineWidth = screen ? (2 / s) : Math.max(2, r * 0.12);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + (screen ? Math.max(10, 12 / s) : Math.max(12, r * 0.95)) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.label || ''), x, y + (screen ? 0.5 / s : 0.5));
    });
  }

  async function blobToCanvas(blob) {
    if (!blob) throw new Error('The drawing is missing on this phone');
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext('2d').drawImage(bmp, 0, 0);
    if (bmp.close) bmp.close();
    return canvas;
  }

  async function markedJpeg(blob, pins) {
    const page = await blobToCanvas(blob);
    const ctx = page.getContext('2d');
    drawPins(ctx, page.width, page.height, pins, 0);
    return page.toDataURL('image/jpeg', 0.84);
  }

  function openMarker(opts) {
    opts = opts || {};
    const blob = opts.blob;
    const overlay = document.createElement('div');
    overlay.className = 'overlay mark-overlay earth-plan-overlay';
    overlay.dataset.testid = 'earth-pin-overlay';
    overlay.innerHTML =
      '<div class="cap" data-testid="earth-pin-instruction">' + (opts.caption || 'Site plan') + '</div>' +
      '<p class="note earth-plan-hint" data-testid="earth-pin-hint">Tap the drawing to mark ' +
        (opts.label || 'this point') + '. Pinch to zoom. Drag the pin to adjust.</p>' +
      '<div class="mark-stage" data-testid="earth-pin-stage">' +
        '<canvas data-testid="earth-pin-canvas"></canvas>' +
      '</div>' +
      '<div class="mark-bar earth-plan-bar">' +
        '<button class="btn ghost" type="button" id="earthPinClear" data-testid="earth-pin-clear">Clear pin</button>' +
        '<button class="btn primary" type="button" id="earthPinDone" data-testid="earth-pin-done">Done</button>' +
      '</div>';
    document.body.append(overlay);

    const stage = overlay.querySelector('.mark-stage');
    const view = overlay.querySelector('[data-testid="earth-pin-canvas"]');
    const ctx = view.getContext('2d');
    const pins = (opts.pins || []).map(function (p) {
      return { label: p.label, x: clamp01(p.x), y: clamp01(p.y), active: !!p.active };
    });
    let active = pins.find(function (p) { return p.active; }) || null;
    if (!active && opts.label) {
      active = { label: opts.label, x: null, y: null, active: true };
    }

    let pageCanvas = null;
    let scale = 1, tx = 0, ty = 0, fit = 1;
    const pointers = new Map();
    let pinch = null;
    let pan = null;
    let dragPin = false;
    let moved = false;

    function close(saved) {
      overlay.remove();
      root.__earthHit = null;
      if (!saved && opts.onClose) opts.onClose();
    }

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
      if (!pageCanvas) return;
      const s = stageSize();
      const a = imageToStage(0, 0);
      const b = imageToStage(1, 1);
      root.__earthHit = {
        left: s.left + a.x,
        top: s.top + a.y,
        width: b.x - a.x,
        height: b.y - a.y
      };
    }

    function visiblePins() {
      const list = pins.filter(function (p) { return p && p.x != null && p.y != null && !p.active; });
      if (active && active.x != null && active.y != null) list.push(active);
      return list;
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
      drawPins(ctx, pageCanvas.width, pageCanvas.height, visiblePins(), scale);
      ctx.restore();
      publishHit();
    }

    function hitActive(clientX, clientY) {
      if (!active || active.x == null || !pageCanvas) return false;
      const s = stageSize();
      const pt = imageToStage(active.x, active.y);
      const dx = clientX - s.left - pt.x;
      const dy = clientY - s.top - pt.y;
      return (dx * dx + dy * dy) <= 28 * 28;
    }

    function placeAt(clientX, clientY) {
      if (!pageCanvas || !active) return;
      const s = stageSize();
      const img = stageToImage(clientX - s.left, clientY - s.top);
      if (img.x < -0.02 || img.x > 1.02 || img.y < -0.02 || img.y > 1.02) return;
      active.x = clamp01(img.x);
      active.y = clamp01(img.y);
      draw();
    }

    overlay.querySelector('#earthPinDone').onclick = function () {
      const placed = active && active.x != null && active.y != null
        ? { x: active.x, y: active.y }
        : null;
      overlay.remove();
      root.__earthHit = null;
      if (opts.onDone) opts.onDone(placed);
    };
    overlay.querySelector('#earthPinClear').onclick = function () {
      if (active) { active.x = null; active.y = null; }
      draw();
      if (opts.onClear) opts.onClear();
    };

    stage.addEventListener('pointerdown', function (e) {
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      dragPin = false;
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinch = { d: dist(pts[0], pts[1]), scale: scale, cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2, tx: tx, ty: ty };
        pan = null;
      } else if (pointers.size === 1) {
        if (hitActive(e.clientX, e.clientY)) {
          dragPin = true;
          pan = null;
        } else {
          pan = { x: e.clientX, y: e.clientY, tx: tx, ty: ty };
        }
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
      if (dragPin && pointers.size === 1) {
        moved = true;
        placeAt(e.clientX, e.clientY);
        return;
      }
      if (pan && pointers.size === 1) {
        const dx = e.clientX - pan.x;
        const dy = e.clientY - pan.y;
        if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
        if (moved) {
          tx = pan.tx + dx;
          ty = pan.ty + dy;
          draw();
        }
      }
    });
    function endPointer(e) {
      const was = pointers.size;
      pointers.delete(e.pointerId);
      if (was === 1 && !moved && !dragPin) placeAt(e.clientX, e.clientY);
      pan = null;
      dragPin = false;
      if (pointers.size < 2) pinch = null;
    }
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', function (e) {
      pointers.delete(e.pointerId);
      pan = null;
      pinch = null;
      dragPin = false;
    });

    blobToCanvas(blob).then(function (canvas) {
      pageCanvas = canvas;
      fitView();
      draw();
    }).catch(function (e) {
      overlay.querySelector('[data-testid="earth-pin-hint"]').textContent = e.message || 'Could not open that drawing.';
    });

    root.addEventListener('resize', function onResize() {
      if (!overlay.isConnected) {
        root.removeEventListener('resize', onResize);
        return;
      }
      fitView();
      draw();
    });

    return { close: close };
  }

  root.IHTEarthPlan = {
    drawPins: drawPins,
    markedJpeg: markedJpeg,
    openMarker: openMarker
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
