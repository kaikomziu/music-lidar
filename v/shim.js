// 昔のバージョン(/v/<版>/)の HTML の先頭で読む。tools/old_versions.py が差し込む
// - localStorage / sessionStorage / IndexedDB を版ごとに分ける(今のセーブを読んだり壊したりしない)
// - Supabase などサーバーとの通信を止める(ゲスト専用。ランキング・ログインは使えない)
// - Service Worker を登録させない・消させない
// - audio/ video/ を今のファイル(中身が同じ物)か /v/media/ へ振り向ける
// - 画面の上に「昔のバージョン」の帯を出す
(function () {
  'use strict';
  var O = window.__OLDV || {};
  var VER = O.v || (location.pathname.split('/')[2] || 'old');
  var MEDIA = O.media || {};
  var P = 'mlidar-old:' + VER + ':';

  // ---- 保存領域を分ける ----
  try {
    var S = Storage.prototype;
    var gi = S.getItem, si = S.setItem, ri = S.removeItem, ky = S.key;
    var lenGet = Object.getOwnPropertyDescriptor(S, 'length').get;
    var own = function (st) {
      var a = [], n = lenGet.call(st);
      for (var i = 0; i < n; i++) { var k = ky.call(st, i); if (k && k.indexOf(P) === 0) a.push(k.slice(P.length)); }
      return a;
    };
    S.getItem = function (k) { return gi.call(this, P + k); };
    S.setItem = function (k, v) { return si.call(this, P + k, v); };
    S.removeItem = function (k) { return ri.call(this, P + k); };
    S.key = function (i) { var a = own(this); return i < a.length ? a[i] : null; };
    S.clear = function () { var self = this; own(this).forEach(function (k) { ri.call(self, P + k); }); };
    Object.defineProperty(S, 'length', { configurable: true, get: function () { return own(this).length; } });
    // 旧アドレスからの引っ越し(新しめの版の先頭のスクリプト)を走らせない
    localStorage.setItem('mlidar:moved', '1');
  } catch (e) { }
  try {
    var F = IDBFactory.prototype, io = F.open, idel = F.deleteDatabase;
    F.open = function (n, v) { return v === undefined ? io.call(this, P + n) : io.call(this, P + n, v); };
    F.deleteDatabase = function (n) { return idel.call(this, P + n); };
  } catch (e) { }
  try {
    var C = CacheStorage.prototype, co = C.open, cd = C['delete'], ch = C.has, ck = C.keys;
    C.open = function (n) { return co.call(this, P + n); };
    C['delete'] = function (n) { return cd.call(this, P + n); };
    C.has = function (n) { return ch.call(this, P + n); };
    C.keys = function () { return ck.call(this).then(function (a) { return a.filter(function (k) { return k.indexOf(P) === 0; }).map(function (k) { return k.slice(P.length); }); }); };
  } catch (e) { }

  // ---- Service Worker(今の版の物を消されないように、何も見せない)----
  try {
    var SW = ServiceWorkerContainer.prototype;
    SW.register = function () { return new Promise(function () { }); };
    SW.getRegistrations = function () { return Promise.resolve([]); };
    SW.getRegistration = function () { return Promise.resolve(undefined); };
  } catch (e) { }

  // ---- 通信 ----
  var BLOCK = /(^|\.)(supabase\.co|supabase\.in|daily\.co|peerjs\.com)$/i;
  var resolve = function (u) {
    var abs; try { abs = new URL(u, document.baseURI); } catch (e) { return { url: u }; }
    if (BLOCK.test(abs.hostname)) return { block: true };
    var m = abs.pathname.match(/^\/v\/[^/]+\/((?:audio|video)\/.+)$/);
    if (m) { var k = decodeURIComponent(m[1]); if (MEDIA[k]) return { url: MEDIA[k] }; }
    return { url: u };
  };
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || String(input);
    var r = resolve(u);
    if (r.block) return Promise.reject(new TypeError('old version: offline'));
    if (r.url !== u) return of.call(this, r.url, init);
    return of.apply(this, arguments);
  };
  try {
    var xo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, u) {
      var r = resolve(String(u)), a = Array.prototype.slice.call(arguments);
      a[1] = r.block ? 'data:,' : r.url;
      return xo.apply(this, a);
    };
  } catch (e) { }
  if (navigator.sendBeacon) {
    var sb = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (u, d) { return resolve(String(u)).block ? true : sb(u, d); };
  }
  if (window.WebSocket) {
    var WS = window.WebSocket;
    var W2 = function (u, p) { if (resolve(String(u)).block) throw new Error('old version: offline'); return p === undefined ? new WS(u) : new WS(u, p); };
    W2.prototype = WS.prototype; W2.CONNECTING = 0; W2.OPEN = 1; W2.CLOSING = 2; W2.CLOSED = 3;
    window.WebSocket = W2;
  }

  // ---- 帯 ----
  var bar = function () {
    if (document.getElementById('oldv-bar')) return;
    var st = document.createElement('style');
    st.textContent = '#oldv-bar{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:2147483000;display:flex;gap:10px;align-items:center;' +
      'padding:4px 6px 4px 12px;border:1px solid rgba(255,210,94,.6);border-radius:999px;background:rgba(10,8,0,.82);color:#ffe7a8;' +
      'font:600 12px/1.4 system-ui,sans-serif;box-shadow:0 0 14px rgba(255,210,94,.25);white-space:nowrap;transition:opacity .4s}' +
      '#oldv-bar a{color:#fff;text-decoration:underline}#oldv-bar button{border:0;background:none;color:#ffe7a8;font-size:14px;cursor:pointer;padding:0 6px}' +
      '#oldv-bar.mini .oldv-x{display:none}#oldv-bar.mini{opacity:.55;padding:2px 10px}#oldv-bar.mini:hover{opacity:1}' +
      '@media (max-width:600px){#oldv-bar{font-size:10px;top:2px}}';
    document.head.appendChild(st);
    var b = document.createElement('div');
    b.id = 'oldv-bar';
    b.innerHTML = '<span>⏪ 昔のバージョン <b>v' + VER + '</b></span>' +
      '<span class="oldv-x">記録・ランキング・ログインはありません ・ <a href="/v/">ほかの版</a> ・ <a href="/">最新版へ</a></span>' +
      '<button type="button" class="oldv-x" aria-label="小さくする">×</button>';
    b.querySelector('button').onclick = function () { b.classList.add('mini'); };
    b.onclick = function (e) { if (b.classList.contains('mini') && e.target.tagName !== 'A') b.classList.remove('mini'); };
    document.body.appendChild(b);
    setTimeout(function () { b.classList.add('mini'); }, 8000);
  };
  if (document.body) bar(); else document.addEventListener('DOMContentLoaded', bar);
})();
