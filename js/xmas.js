/* Temporary Christmas theme. Active 2026-12-21 00:00 through 2026-12-28 23:59
   Malaysia time (UTC+8). ?xmas=1 forces it on; ?xmas=0 forces it off. */
(function () {
  'use strict';

  var MYT_MS = 8 * 60 * 60 * 1000;
  var START = Date.UTC(2026, 11, 20, 16, 0, 0); /* 2026-12-21 00:00 MYT */
  var END = Date.UTC(2026, 11, 28, 15, 59, 59, 999); /* 2026-12-28 23:59:59.999 MYT */
  var DISMISS_KEY = 'iht-xmas-banner-day';
  var FLAKES = 18;

  function malaysiaDay(now) {
    return new Date(now + MYT_MS).toISOString().slice(0, 10);
  }

  function forced() {
    try {
      return new URLSearchParams(location.search).get('xmas');
    } catch (e) {
      return null;
    }
  }

  function isActive() {
    var flag = forced();
    if (flag === '1') return true;
    if (flag === '0') return false;
    var now = Date.now();
    return now >= START && now <= END;
  }

  function bannerDismissed() {
    try {
      return localStorage.getItem(DISMISS_KEY) === malaysiaDay(Date.now());
    } catch (e) {
      return false;
    }
  }

  function dismissBanner() {
    try {
      localStorage.setItem(DISMISS_KEY, malaysiaDay(Date.now()));
    } catch (e) {}
    var el = document.getElementById('iht-xmas-banner');
    if (el) el.remove();
  }

  function injectCss() {
    if (document.getElementById('iht-xmas-css')) return;
    var s = document.createElement('style');
    s.id = 'iht-xmas-css';
    s.textContent =
      'html.iht-xmas header{background:#B3202A;border-bottom:2px solid #1E7B45;color:#fff}' +
      'html.iht-xmas header h1,html.iht-xmas header h1.brand,html.iht-xmas header .hback,html.iht-xmas header .hbtn{color:#fff}' +
      'html.iht-xmas header .hbtn{border-color:rgba(255,255,255,.55)}' +
      'html.iht-xmas header .saved{color:#fff}' +
      'html.iht-xmas header .saved.busy{color:rgba(255,255,255,.8)}' +
      'html.iht-xmas header .saved.off{color:#ffe08a}' +
      'html.iht-xmas .btn.primary{background:#1E7B45;color:#fff}' +
      '#iht-xmas-banner{display:flex;align-items:center;gap:8px;min-height:36px;padding:6px 8px 6px 12px;background:#1E7B45;color:#fff;font-size:14px;font-weight:600;line-height:1.3}' +
      '#iht-xmas-banner span{flex:1;min-width:0}' +
      '#iht-xmas-banner button{flex:none;width:36px;height:36px;border:0;border-radius:8px;background:none;color:#fff;font-size:22px;line-height:1}' +
      '#iht-xmas-snow{position:fixed;inset:0;pointer-events:none;z-index:15;overflow:hidden}' +
      '#iht-xmas-snow i{position:absolute;top:-12px;width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.78);pointer-events:none;animation:iht-xmas-fall linear infinite}' +
      '@keyframes iht-xmas-fall{to{transform:translateY(110vh)}}' +
      '@media (prefers-reduced-motion:reduce){#iht-xmas-snow{display:none}}';
    document.head.appendChild(s);
  }

  function ensureBanner() {
    if (bannerDismissed()) {
      var gone = document.getElementById('iht-xmas-banner');
      if (gone) gone.remove();
      return;
    }
    var header = document.querySelector('header');
    if (!header || !header.parentNode) return;
    var banner = document.getElementById('iht-xmas-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'iht-xmas-banner';
      banner.setAttribute('role', 'status');
      banner.innerHTML = '<span>🎄 Merry Christmas from Ipoh Hydrotech</span>' +
        '<button type="button" aria-label="Dismiss Christmas banner">×</button>';
      banner.querySelector('button').addEventListener('click', dismissBanner);
    }
    if (banner.previousElementSibling !== header) {
      header.insertAdjacentElement('afterend', banner);
    }
  }

  function ensureSnow() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      var old = document.getElementById('iht-xmas-snow');
      if (old) old.remove();
      return;
    }
    if (document.getElementById('iht-xmas-snow')) return;
    var box = document.createElement('div');
    box.id = 'iht-xmas-snow';
    box.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < FLAKES; i++) {
      var flake = document.createElement('i');
      var size = 4 + (i % 4);
      flake.style.left = ((i * 17 + 7) % 100) + '%';
      flake.style.width = size + 'px';
      flake.style.height = size + 'px';
      flake.style.opacity = String(0.45 + (i % 5) * 0.1);
      flake.style.animationDuration = (7 + (i % 6)) + 's';
      flake.style.animationDelay = (-(i * 0.7)) + 's';
      box.appendChild(flake);
    }
    document.body.appendChild(box);
  }

  function apply() {
    if (!isActive()) {
      document.documentElement.classList.remove('iht-xmas');
      var banner = document.getElementById('iht-xmas-banner');
      if (banner) banner.remove();
      var snow = document.getElementById('iht-xmas-snow');
      if (snow) snow.remove();
      return;
    }
    injectCss();
    document.documentElement.classList.add('iht-xmas');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#B3202A');
    ensureBanner();
    ensureSnow();
  }

  function start() {
    apply();
    var root = document.getElementById('app') || document.body;
    if (window.MutationObserver) {
      new MutationObserver(function () { apply(); }).observe(root, { childList: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
