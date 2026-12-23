/* Earthing site-plan drawings: zoom, pan, crop, and numbered pin marks. */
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

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function normalizeCrop(crop) {
    if (!crop) return null;
    let x = clamp01(crop.x);
    let y = clamp01(crop.y);
    let w = Number(crop.w);
    let h = Number(crop.h);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    w = Math.min(1 - x, Math.max(0.02, w));
    h = Math.min(1 - y, Math.max(0.02, h));
    if (x + w > 1) x = Math.max(0, 1 - w);
    if (y + h > 1) y = Math.max(0, 1 - h);
    return { x: x, y: y, w: w, h: h };
  }

  function pinInCrop(pin, crop) {
    const c = normalizeCrop(crop);
    if (!c || !pin || pin.x == null || pin.y == null) return true;
    const x = clamp01(pin.x), y = clamp01(pin.y);
    return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h;
  }

  function pinsOutsideCrop(pins, crop) {
    return (pins || []).filter(function (p) {
      return p && p.x != null && p.y != null && !pinInCrop(p, crop);
    });
  }

  /* Half the old filled-circle size, with a pointer so the exact spot stays visible. */
  function pinMetrics(width, height, scale, active) {
    const screen = !!(scale && scale > 0);
    if (screen) {
      const r = (active ? 9 : 8) / scale;
      return { r: r, pointer: 8 / scale, font: 11 / scale, line: 1.5 / scale, screen: true };
    }
    const old = Math.max(16, Math.max(width, height) * 0.034);
    const r = (active ? old * 1.12 : old) * 0.5;
    return { r: r, pointer: r * 0.95, font: Math.max(10, r * 1.05), line: Math.max(1.5, r * 0.14), screen: false };
  }

  function drawPins(ctx, width, height, pins, scale) {
    (pins || []).forEach(function (p) {
      if (!p || p.x == null || p.y == null) return;
      const x = clamp01(p.x) * width;
      const y = clamp01(p.y) * height;
      const m = pinMetrics(width, height, scale, !!p.active);
      const cy = y - m.pointer - m.r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - m.r * 0.42, cy + m.r * 0.62);
      ctx.lineTo(x + m.r * 0.42, cy + m.r * 0.62);
      ctx.closePath();
      ctx.fillStyle = p.active ? '#e94560' : '#0f3460';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, cy, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = m.line;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + m.font + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.label || ''), x, cy + (m.screen ? 0.4 / scale : 0.4));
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

  function remapPins(pins, crop) {
    const c = normalizeCrop(crop);
    return (pins || []).map(function (p) {
      if (!p || p.x == null || p.y == null) return null;
      if (!c) return { label: p.label, x: clamp01(p.x), y: clamp01(p.y), active: !!p.active };
      if (!pinInCrop(p, c)) return null;
      return {
        label: p.label,
        x: (clamp01(p.x) - c.x) / c.w,
        y: (clamp01(p.y) - c.y) / c.h,
        active: !!p.active
      };
    }).filter(Boolean);
  }

  async function markedJpeg(blob, pins, crop) {
    const page = await blobToCanvas(blob);
    const c = normalizeCrop(crop);
    let canvas = page;
    if (c) {
      const sx = Math.round(c.x * page.width);
      const sy = Math.round(c.y * page.height);
      const sw = Math.max(1, Math.round(c.w * page.width));
      const sh = Math.max(1, Math.round(c.h * page.height));
      const target = 1800;
      const outScale = Math.max(1, target / Math.max(sw, sh, 1));
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * outScale));
      canvas.height = Math.max(1, Math.round(sh * outScale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(page, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    }
    drawPins(canvas.getContext('2d'), canvas.width, canvas.height, remapPins(pins, c), 0);
    return canvas.toDataURL('image/jpeg', c ? 0.9 : 0.84);
  }

  function zoomButtonsHtml() {
    return '<div class="earth-zoom" data-testid="earth-zoom">' +
      '<button class="btn ghost" type="button" data-earth-zoom="in" data-testid="earth-zoom-in" aria-label="Zoom in">+</button>' +
      '<button class="btn ghost" type="button" data-earth-zoom="out" data-testid="earth-zoom-out" aria-label="Zoom out">−</button>' +
      '<button class="btn ghost" type="button" data-earth-zoom="fit" data-testid="earth-zoom-fit">Fit</button>' +
      '</div>';
  }

  function openStage(opts) {
    opts = opts || {};
    const overlay = document.createElement('div');
    overlay.className = 'overlay mark-overlay earth-plan-overlay';
    overlay.dataset.testid = opts.overlayTestid || 'earth-plan-overlay';
    overlay.innerHTML = opts.chrome;
    document.body.append(overlay);

    const stage = overlay.querySelector('.mark-stage');
    const view = overlay.querySelector('canvas');
    const ctx = view.getContext('2d');
    let crop = normalizeCrop(opts.crop);
    let pageCanvas = null;
    let scale = 1, tx = 0, ty = 0, fit = 1, fitWhole = 1;
    const pointers = new Map();
    let pinch = null;
    let pan = null;
    let dragPin = false;
    let moved = false;

    function stageSize() {
      const r = stage.getBoundingClientRect();
      return { w: r.width, h: r.height, left: r.left, top: r.top };
    }

    function fitWholeView() {
      if (!pageCanvas) return;
      const s = stageSize();
      fitWhole = Math.min(s.w / pageCanvas.width, s.h / pageCanvas.height);
      fit = fitWhole;
      scale = fit;
      tx = (s.w - pageCanvas.width * scale) / 2;
      ty = (s.h - pageCanvas.height * scale) / 2;
    }

    function fitCropView() {
      if (!pageCanvas) return;
      if (!crop) {
        fitWholeView();
        return;
      }
      const s = stageSize();
      fitWhole = Math.min(s.w / pageCanvas.width, s.h / pageCanvas.height);
      const cw = crop.w * pageCanvas.width;
      const ch = crop.h * pageCanvas.height;
      fit = Math.min(s.w / cw, s.h / ch);
      scale = fit;
      tx = (s.w - cw * scale) / 2 - crop.x * pageCanvas.width * scale;
      ty = (s.h - ch * scale) / 2 - crop.y * pageCanvas.height * scale;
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
        height: b.y - a.y,
        scale: scale,
        crop: crop
      };
    }

    function visibleCrop() {
      if (!pageCanvas) return null;
      const s = stageSize();
      const tl = stageToImage(0, 0);
      const br = stageToImage(s.w, s.h);
      const x1 = clamp01(Math.min(tl.x, br.x));
      const y1 = clamp01(Math.min(tl.y, br.y));
      const x2 = clamp01(Math.max(tl.x, br.x));
      const y2 = clamp01(Math.max(tl.y, br.y));
      return normalizeCrop({ x: x1, y: y1, w: Math.max(0.02, x2 - x1), h: Math.max(0.02, y2 - y1) }) ||
        { x: x1, y: y1, w: Math.max(0.02, x2 - x1), h: Math.max(0.02, y2 - y1) };
    }

    function zoomAt(clientX, clientY, factor) {
      if (!pageCanvas) return;
      const s = stageSize();
      const cx = clientX - s.left;
      const cy = clientY - s.top;
      const ix = (cx - tx) / scale;
      const iy = (cy - ty) / scale;
      const next = clamp(scale * factor, fitWhole * 0.7, fitWhole * 16);
      scale = next;
      tx = cx - ix * scale;
      ty = cy - iy * scale;
      draw();
    }

    function zoomCentre(factor) {
      const s = stageSize();
      zoomAt(s.left + s.w / 2, s.top + s.h / 2, factor);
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
      if (opts.drawExtra) opts.drawExtra(ctx, pageCanvas, scale, crop);
      ctx.restore();
      publishHit();
    }

    overlay.querySelectorAll('[data-earth-zoom]').forEach(function (btn) {
      btn.onclick = function () {
        const kind = btn.getAttribute('data-earth-zoom');
        if (kind === 'in') zoomCentre(1.25);
        else if (kind === 'out') zoomCentre(1 / 1.25);
        else {
          fitCropView();
          draw();
        }
      };
    });

    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(e.clientX, e.clientY, e.ctrlKey ? (e.deltaY < 0 ? 1.18 : 1 / 1.18) : factor);
    }, { passive: false });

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
        if (opts.hitPin && opts.hitPin(e.clientX, e.clientY, api)) {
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
        const next = clamp(pinch.scale * (d / Math.max(pinch.d, 1)), fitWhole * 0.7, fitWhole * 16);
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
        if (opts.onDragPin) opts.onDragPin(e.clientX, e.clientY, api);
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
      if (was === 1 && !moved && !dragPin && opts.onTap) opts.onTap(e.clientX, e.clientY, api);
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

    const api = {
      overlay: overlay,
      stage: stage,
      getCrop: function () { return crop; },
      setCrop: function (next) {
        crop = normalizeCrop(next);
        fitCropView();
        draw();
      },
      visibleCrop: visibleCrop,
      stageSize: stageSize,
      imageToStage: imageToStage,
      stageToImage: stageToImage,
      draw: draw,
      close: function () {
        overlay.remove();
        root.__earthHit = null;
      }
    };

    blobToCanvas(opts.blob).then(function (canvas) {
      pageCanvas = canvas;
      fitCropView();
      draw();
      if (opts.onReady) opts.onReady(api);
    }).catch(function (e) {
      const hint = overlay.querySelector('[data-earth-hint]');
      if (hint) hint.textContent = e.message || 'Could not open that drawing.';
    });

    root.addEventListener('resize', function onResize() {
      if (!overlay.isConnected) {
        root.removeEventListener('resize', onResize);
        return;
      }
      fitCropView();
      draw();
    });

    return api;
  }

  function openMarker(opts) {
    opts = opts || {};
    const pins = (opts.pins || []).map(function (p) {
      return { label: p.label, x: p.x == null ? null : clamp01(p.x), y: p.y == null ? null : clamp01(p.y), active: !!p.active };
    });
    let active = pins.find(function (p) { return p.active; }) || null;
    if (!active && opts.label) {
      active = { label: opts.label, x: null, y: null, active: true };
    }

    function visiblePins() {
      const list = pins.filter(function (p) { return p && p.x != null && p.y != null && !p.active; });
      if (active && active.x != null && active.y != null) list.push(active);
      return list;
    }

    const stageApi = openStage({
      blob: opts.blob,
      crop: opts.crop,
      overlayTestid: 'earth-pin-overlay',
      chrome:
        '<div class="cap" data-testid="earth-pin-instruction">' + (opts.caption || 'Site plan') + '</div>' +
        '<p class="note earth-plan-hint" data-earth-hint data-testid="earth-pin-hint">Tap the drawing to mark ' +
          (opts.label || 'this point') + '. Scroll or pinch to zoom. Drag to pan.</p>' +
        zoomButtonsHtml() +
        '<div class="mark-stage earth-plan-stage" data-testid="earth-pin-stage">' +
          '<canvas data-testid="earth-pin-canvas"></canvas>' +
        '</div>' +
        '<div class="mark-bar earth-plan-bar">' +
          '<button class="btn ghost" type="button" id="earthPinClear" data-testid="earth-pin-clear">Clear pin</button>' +
          '<button class="btn primary" type="button" id="earthPinDone" data-testid="earth-pin-done">Done</button>' +
        '</div>',
      drawExtra: function (ctx, pageCanvas, scale) {
        drawPins(ctx, pageCanvas.width, pageCanvas.height, visiblePins(), scale);
      },
      hitPin: function (clientX, clientY, api) {
        if (!active || active.x == null) return false;
        const s = api.stageSize();
        const pt = api.imageToStage(active.x, active.y);
        const dx = clientX - s.left - pt.x;
        const dy = clientY - s.top - (pt.y - 16);
        return (dx * dx + dy * dy) <= 22 * 22;
      },
      onDragPin: function (clientX, clientY, api) {
        placeAt(clientX, clientY, api);
      },
      onTap: function (clientX, clientY, api) {
        placeAt(clientX, clientY, api);
      }
    });

    function placeAt(clientX, clientY, api) {
      const s = api.stageSize();
      const img = api.stageToImage(clientX - s.left, clientY - s.top);
      if (img.x < -0.02 || img.x > 1.02 || img.y < -0.02 || img.y > 1.02) return;
      active.x = clamp01(img.x);
      active.y = clamp01(img.y);
      api.draw();
    }

    stageApi.overlay.querySelector('#earthPinDone').onclick = function () {
      const placed = active && active.x != null && active.y != null
        ? { x: active.x, y: active.y }
        : null;
      stageApi.close();
      if (opts.onDone) opts.onDone(placed);
    };
    stageApi.overlay.querySelector('#earthPinClear').onclick = function () {
      if (active) { active.x = null; active.y = null; }
      stageApi.draw();
      if (opts.onClear) opts.onClear();
    };

    return { close: function () { stageApi.close(); if (opts.onClose) opts.onClose(); } };
  }

  function cropWarnText(pins, crop) {
    const out = pinsOutsideCrop(pins, crop);
    if (!out.length) return '';
    return out.map(function (p) { return p.label; }).join(', ') +
      (out.length === 1 ? ' is' : ' are') + ' outside the crop.';
  }

  function openViewer(opts) {
    opts = opts || {};
    const pins = opts.pins || [];
    const stageApi = openStage({
      blob: opts.blob,
      crop: opts.crop,
      overlayTestid: 'earth-drawing-view',
      chrome:
        '<div class="cap">' + (opts.caption || 'Site plan') + '</div>' +
        '<p class="note earth-plan-hint" data-earth-hint data-testid="earth-view-hint">Scroll or pinch to zoom. Drag to pan.</p>' +
        '<p class="note earth-crop-warn" data-testid="earth-crop-warn" hidden></p>' +
        zoomButtonsHtml() +
        '<div class="mark-stage earth-plan-stage" data-testid="earth-view-stage">' +
          '<canvas data-testid="earth-view-canvas"></canvas>' +
        '</div>' +
        '<div class="mark-bar earth-view-bar">' +
          '<button class="btn ghost" type="button" data-testid="earth-crop-set">Use this view as crop</button>' +
          '<button class="btn ghost" type="button" data-testid="earth-crop-clear">Clear crop</button>' +
          '<button class="btn primary" type="button" data-testid="earth-view-close">Close</button>' +
        '</div>',
      drawExtra: function (ctx, pageCanvas, scale) {
        drawPins(ctx, pageCanvas.width, pageCanvas.height, pins, scale);
      },
      onReady: function (api) { paintWarn(api); }
    });

    function paintWarn(api) {
      const el = stageApi.overlay.querySelector('[data-testid="earth-crop-warn"]');
      if (!el) return;
      const text = cropWarnText(pins, api.getCrop());
      el.hidden = !text;
      el.textContent = text;
    }

    stageApi.overlay.querySelector('[data-testid="earth-crop-set"]').onclick = function () {
      const next = stageApi.visibleCrop();
      stageApi.setCrop(next);
      paintWarn(stageApi);
      if (opts.onCrop) opts.onCrop(stageApi.getCrop());
    };
    stageApi.overlay.querySelector('[data-testid="earth-crop-clear"]').onclick = function () {
      stageApi.setCrop(null);
      paintWarn(stageApi);
      if (opts.onClearCrop) opts.onClearCrop();
    };
    stageApi.overlay.querySelector('[data-testid="earth-view-close"]').onclick = function () {
      stageApi.close();
      if (opts.onClose) opts.onClose();
    };

    return { close: function () { stageApi.close(); } };
  }

  root.IHTEarthPlan = {
    drawPins: drawPins,
    markedJpeg: markedJpeg,
    openMarker: openMarker,
    openViewer: openViewer,
    normalizeCrop: normalizeCrop,
    pinInCrop: pinInCrop,
    pinsOutsideCrop: pinsOutsideCrop
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
