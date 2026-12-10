// クエスト・ガチャ・編成・アカウント画面
import { createGachaFx } from './gacha-fx.js';
import { createGachaSfx } from './gacha-sfx.js';
import * as acc from './account.js';
import { tweenNumber } from './motion.js';
import { PREVIEW } from './event.js';
import { unitIcon, skillText, skillValue, fxText, stars, KIND_LABEL, KIND_COLOR, KIND_DESC, RARITY_COLOR } from './units.js';
import { load, save } from './storage.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ui = null; // { show, toast, back }

export function initMeta(api) {
  ui = api;
  acc.onChange(() => { renderHeader(); if (ui.current() === 'quest') renderQuest(); if (ui.current() === 'team') renderTeam(); if (ui.current() === 'gacha') renderGachaInfo(); });

  for (const b of document.querySelectorAll('[data-nav]')) b.addEventListener('click', () => openScreen(b.dataset.nav));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => ui.back());

  // アカウント
  $('btn-name').addEventListener('click', openAccount);
  $('account-modal').addEventListener('click', onAccountClick);
  $('account-modal').addEventListener('submit', onAccountSubmit);
  $('btn-acc-logout').addEventListener('click', async () => { await acc.logout(); ui.toast('ログアウトしました'); closeAccount(); });
  $('btn-acc-close').addEventListener('click', closeAccount);

  // クエスト
  for (const t of document.querySelectorAll('.q-tab')) t.addEventListener('click', () => { qTab = t.dataset.tab; renderQuest(); });

  // ガチャ
  $('gacha-tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-b]'); if (b) { gachaSel = b.dataset.b; renderGachaInfo(); } });
  loadBanners();
  $('btn-gacha-1').addEventListener('click', () => pull(1));
  for (const n of [10, 20, 50, 100]) $('btn-gacha-' + n)?.addEventListener('click', () => pull(n)); // 10連・20連・50連・100連(10回ごとに★2以上1体確定)
  // 出たカードは、指・マウスの位置に合わせて少し傾く(軽い3D)
  $('gacha-result').addEventListener('pointermove', (ev) => {
    const card = ev.target.closest?.('.gr-card.done');
    for (const c of $('gacha-result').querySelectorAll('.gr-card.tilt')) if (c !== card) { c.classList.remove('tilt'); c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); }
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
    card.classList.add('tilt');
    card.style.setProperty('--rx', `${(-y * 22).toFixed(1)}deg`); card.style.setProperty('--ry', `${(x * 26).toFixed(1)}deg`);
    card.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(0)}%`); card.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(0)}%`);
  });
  $('gacha-result').addEventListener('pointerleave', () => { for (const c of $('gacha-result').querySelectorAll('.gr-card.tilt')) c.classList.remove('tilt'); });
  $('gacha-result').addEventListener('animationend', (ev) => {
    if (ev.target.classList?.contains('gr-card') && ev.animationName.startsWith('gr-card')) ev.target.classList.add('done');
    if (ev.animationName.startsWith('gr-shake')) $('gacha-result').classList.remove('gr-shake1', 'gr-shake2', 'gr-shake3'); // 画面の揺れが終わった
  });
  $('gacha-result').addEventListener('click', (ev) => {
    if (ev.target.closest('.btn-gacha-skip')) { skipGachaReveal(); return; }
    if (ev.target.closest('.btn-gacha-close')) closeGachaResult();
  });

  // 編成
  $('team-sort').addEventListener('change', renderTeam);
  initTeamDnd();
  renderHeader();
}

// ---------------------------------------------------------------------------
function needLogin() {
  if (acc.isLoggedIn()) return false;
  ui.toast('クエスト・ガチャ・編成はログインすると使えます');
  openAccount();
  return true;
}

export function openScreen(name) {
  if (needLogin()) return;
  ui.show(name);
  if (name === 'quest') renderQuest();
  if (name === 'gacha') { renderGachaInfo(); loadBanners(); }
  if (name === 'team') { teamSlot = null; renderTeam(); }
  acc.refresh().catch(() => {});
}

export function renderHeader() {
  const s = acc.getState();
  $('name-label').textContent = s ? s.name : (load('name', '') || 'ゲスト') + ' (未ログイン)';
  for (const el of document.querySelectorAll('.coin-val')) { if (s) tweenNumber(el, s.coins); else el.textContent = '-'; } // 増減はカウントで見せる
  const n = acc.claimableCount();
  for (const el of document.querySelectorAll('.q-badge')) { el.textContent = n; el.hidden = !n; }
  const fx = acc.teamFx();
  $('team-fx-mini').textContent = s ? '編成: ' + fxText(fx) : '';
}

// ---------------------------------------------------------------------------
// アカウント
// ---------------------------------------------------------------------------
// ログインは「かるわかGAMESアカウント」。ログイン画面の中身は、この下のコードで作る(HTMLの<form>は使わない)。
// 以前のMUSIC LiDARアカウントは、「引き継ぐ」でかるわかGAMESアカウントに紐づけられる。
const accIn = () => $('acc-in');
function accStart() {
  accIn().innerHTML = `
    <h2>ACCOUNT</h2>
    <p class="muted">MUSIC LiDARは「かるわかGAMESアカウント」でログインします。かるわかGAMESのほかのゲームと同じアカウントです。</p>
    <p class="acc-msg" id="acc-msg"></p>
    <div class="modal-actions"><button type="button" id="btn-acc-guest" class="btn-line">ゲストで遊ぶ</button><button type="button" id="btn-acc-ka" class="btn-glow">ログイン / 新規登録</button></div>
    <p class="muted small">ログインするとコイン・ガチャ・編成・クエストが使え、データはサーバーに保存されて別の端末からも続きを遊べます。以前のMUSIC LiDARのアカウントがある人は、ログイン後に引き継げます。</p>`;
}
function accChoice(display) {
  accIn().innerHTML = `
    <h2>ACCOUNT</h2>
    <p class="muted">「${esc(display)}」でログインしました。MUSIC LiDARを遊ぶのは初めてですか？</p>
    <p class="acc-msg" id="acc-msg"></p>
    <div class="modal-actions" style="flex-direction:column;align-items:stretch;gap:8px">
      <button type="button" id="btn-acc-new" class="btn-glow">はじめて遊ぶ(1000コインとキャラ3体をもらう)</button>
      <button type="button" id="btn-acc-claim-open" class="btn-line">以前のMUSIC LiDARのアカウントを引き継ぐ</button>
    </div>`;
}
function accClaim() {
  accIn().innerHTML = `
    <h2>ACCOUNT</h2>
    <p class="muted">以前のMUSIC LiDARで使っていた、プレイヤー名とパスワードを入力してください。コイン・キャラ・記録がそのまま引き継がれます。</p>
    <form id="acc-claim-form" autocomplete="off">
      <label class="f-row"><span>プレイヤー名</span><input type="text" id="acc-claim-name" maxlength="16" autocomplete="off"></label>
      <label class="f-row"><span>パスワード</span><input type="password" id="acc-claim-pass" maxlength="72" autocomplete="off"></label>
      <p class="acc-msg" id="acc-msg"></p>
      <div class="modal-actions"><button type="button" id="btn-acc-back" class="btn-line">戻る</button><button type="submit" id="btn-acc-claim" class="btn-glow">引き継ぐ</button></div>
    </form>`;
  setTimeout(() => $('acc-claim-name')?.focus(), 50);
}
export function openAccount() {
  const s = acc.getState();
  $('acc-in').hidden = !!s;
  $('acc-out').hidden = !s;
  if (s) {
    $('acc-who').textContent = s.name;
    $('acc-stats').textContent = `コイン ${s.coins.toLocaleString()} ・ キャラ ${Object.keys(s.units).length}種類 ・ 累計 ${s.stats.plays || 0} プレイ`;
    renderLinkRow(s);
  } else accStart();
  document.getElementById('account-modal').classList.add('on');
}
function closeAccount() { document.getElementById('account-modal').classList.remove('on'); }
// ログイン中の表示: かるわかGAMESアカウントと紐づいていない(以前のアカウントでログイン中の)人には、引き継ぎを案内する
function renderLinkRow(s) {
  let row = $('acc-link-row');
  if (!row) {
    row = document.createElement('div');
    row.id = 'acc-link-row';
    $('acc-stats').after(row);
  }
  row.innerHTML = s.linked
    ? `<p class="muted small">✅ かるわかGAMESアカウントと連携済み</p>`
    : `<p class="muted small">このアカウントは以前の方式でログイン中です。かるわかGAMESアカウントに引き継ぐと、これからはそちらでログインできます(コイン・キャラ・記録はそのまま)。</p>
       <p class="acc-msg" id="acc-msg"></p>
       <div class="modal-actions"><button type="button" id="btn-acc-link" class="btn-glow">かるわかGAMESアカウントに引き継ぐ</button></div>`;
}
async function accAction(fn, btn) {
  const msg = () => $('acc-msg');
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) { if (msg()) msg().textContent = acc.errText(e); return null; }
  finally { if (btn) btn.disabled = false; }
}
async function onAccountClick(ev) {
  const id = ev.target.closest('button')?.id;
  if (!id) return;
  const btn = $(id);
  if (id === 'btn-acc-guest') { save('nameSkipped', true); closeAccount(); }
  else if (id === 'btn-acc-ka') {
    // かるわかGAMESのログイン画面(ほかのゲームと共通)を出し、ログインできたらMUSIC LiDARにもログインする
    closeAccount();
    const r = await accAction(() => acc.kaLogin());
    if (r === 'ok') ui.toast(`おかえりなさい、${acc.getState().name}`);
    else if (r === 'unlinked') {
      // このかるわかGAMESアカウントでは初めて: 新しく始めるか、以前のアカウントを引き継ぐかを選ばせる
      $('acc-in').hidden = false; $('acc-out').hidden = true;
      accChoice(acc.kaProfile()?.display_name || '');
      document.getElementById('account-modal').classList.add('on');
    }
  }
  else if (id === 'btn-acc-new') {
    const r = await accAction(() => acc.kaNew(), btn);
    if (r) { closeAccount(); ui.toast(`ようこそ、${acc.getState().name}! 1000コインを受け取りました`); }
  }
  else if (id === 'btn-acc-claim-open') accClaim();
  else if (id === 'btn-acc-back') accChoice(acc.kaProfile()?.display_name || '');
  else if (id === 'btn-acc-link') {
    closeAccount();
    const r = await accAction(() => acc.kaLink());
    if (r) ui.toast('かるわかGAMESアカウントに引き継ぎました');
    openAccount();
  }
}
async function onAccountSubmit(ev) {
  if (ev.target.id !== 'acc-claim-form') return;
  ev.preventDefault();
  $('acc-msg').textContent = '通信中…';
  const r = await accAction(() => acc.kaClaim($('acc-claim-name').value.trim(), $('acc-claim-pass').value), $('btn-acc-claim'));
  if (r) { closeAccount(); ui.toast(`引き継ぎました。おかえりなさい、${acc.getState().name}`); }
}

// ---------------------------------------------------------------------------
// クエスト
// ---------------------------------------------------------------------------
let qTab = 'daily';
function renderQuest() {
  const s = acc.getState();
  if (!s) return;
  for (const t of document.querySelectorAll('.q-tab')) t.classList.toggle('sel', t.dataset.tab === qTab);
  const list = s.missions.filter((m) => (qTab === 'daily' ? m.type === 'daily' : m.type !== 'daily'));
  list.sort((a, b) => rankM(a) - rankM(b));
  $('quest-list').innerHTML = list.map((m) => {
    const done = m.progress >= m.goal;
    const pct = Math.round((m.progress / m.goal) * 100);
    return `<li class="quest ${m.claimed ? 'claimed' : done ? 'ready' : ''}">
      <div class="q-main"><div class="q-title">${esc(m.title)}</div>
        <div class="q-bar"><span style="width:${pct}%"></span></div>
        <div class="q-prog">${m.progress.toLocaleString()} / ${m.goal.toLocaleString()}</div></div>
      <div class="q-reward"><span class="coin-ico">◎</span>${m.reward}</div>
      <button class="q-claim" data-id="${m.id}" ${!done || m.claimed ? 'disabled' : ''}>${m.claimed ? '受取済' : done ? '受け取る' : '未達成'}</button>
    </li>`;
  }).join('');
  for (const b of $('quest-list').querySelectorAll('.q-claim:not([disabled])')) {
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { const r = await acc.claim(b.dataset.id); ui.toast(`◎ ${r} コインを受け取りました`); } catch (e) { ui.toast(acc.errText(e)); b.disabled = false; }
    });
  }
  $('q-reset').textContent = qTab === 'daily' ? 'デイリーミッションは毎日0時(日本時間)に更新' : '';
}
const rankM = (m) => (m.claimed ? 2 : m.progress >= m.goal ? 0 : 1);

// ---------------------------------------------------------------------------
// ガチャ
// ---------------------------------------------------------------------------
// ガチャの種類: 通常ガチャ('normal') と、期間限定のイベントガチャ(サーバーの mlidar_banners)
let banners = [], clockOff = 0, gachaSel = 'normal';
const srvNow = () => Date.now() + clockOff;
// ?event=xmas のプレビュー中は、開始前のそのイベントのガチャも見られる(引くのはサーバーが期間内しか受けつけない)
const activeBanners = () => banners.filter((b) => (srvNow() >= b.starts || PREVIEW === b.theme) && srvNow() < b.ends);
const THEME_LABEL = { halloween: '🎃 ', xmas: '🎄 ', newyear: '🎍 ' };
const jst = (ms) => new Date(ms).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
function remainText(ms) {
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `残り ${d}日${h}時間` : h > 0 ? `残り ${h}時間${m}分` : `残り ${m}分`;
}
async function loadBanners() {
  try {
    const r = await acc.fetchBanners();
    clockOff = r.now - Date.now();
    banners = r.banners || [];
  } catch (e) { console.error(e); }
  renderHomeGacha();
  if (ui.current() === 'gacha') renderGachaInfo();
}
// ホームのガチャのタイルに「開催中」を出す
function renderHomeGacha() {
  const el = $('h-gacha');
  if (!el) return;
  const b = activeBanners()[0];
  el.innerHTML = b ? `<span class="h-event">${THEME_LABEL[b.theme] || ''}${esc(b.name)}開催中!</span> ${jst(b.ends - 1).split(' ')[0]}まで` : 'コインで★1〜★4のキャラを集める';
  el.closest('.h-tile')?.classList.toggle('h-event-on', !!b);
}

function renderGachaInfo() {
  const s = acc.getState();
  if (!s) return;
  const act = activeBanners();
  if (gachaSel !== 'normal' && !act.some((b) => b.id === gachaSel)) gachaSel = 'normal';
  $('gacha-tabs').innerHTML = [{ id: 'normal', name: '通常ガチャ' }, ...act].map((b) =>
    `<button class="g-tab ${b.id === gachaSel ? 'sel' : ''} ${b.theme ? 'theme-' + b.theme : ''}" data-b="${b.id}">${THEME_LABEL[b.theme] || ''}${esc(b.name)}${b.ends ? `<small>${remainText(b.ends - srvNow())}</small>` : '<small>いつでも</small>'}</button>`).join('');
  const b = act.find((x) => x.id === gachaSel);
  const cat = acc.getCatalog();
  $('gacha-banner').className = 'gacha-banner' + (b ? ' event theme-' + b.theme : '');
  $('btn-gacha-1').disabled = s.coins < 100;
  for (const n of [10, 20, 50, 100]) { const b = $('btn-gacha-' + n); if (b) b.disabled = s.coins < n * 90; } // 古いページ(ボタンがない)でも止まらないように
  const owned = Object.keys(s.units).length;
  $('gacha-collect').textContent = `図鑑 ${owned} / ${cat.length}`;
  const row = (r, list, label) => `<div class="lineup-row"><b style="color:${RARITY_COLOR[r]}">${label || stars(r)}</b>${
    list.map((u) => `<span class="lineup-u ${s.units[u.id] ? '' : 'unowned'}" title="${esc(u.name)}">${unitIcon(u, 34)}</span>`).join('')}</div>`;
  if (!b) {
    $('gacha-title').innerHTML = 'SCAN<b>UNIT</b>';
    $('gacha-sub').textContent = '点群の奥から新しいユニットを呼び出す';
    $('gacha-period').hidden = true;
    $('gacha-pickup').hidden = true;
    $('gacha-rates').innerHTML = '★4 2% ・ ★3 8% ・ ★2 30% ・ ★1 60%<br>10連ごとに★2以上1体確定(20連なら2体) ・ 100回で★4確定';
    $('gacha-pity').textContent = `★4確定まであと ${100 - s.pity} 回`;
    $('gacha-lineup').innerHTML = [4, 3, 2, 1].map((r) => row(r, cat.filter((u) => u.rarity === r && !u.banner))).join('') +
      (cat.some((u) => u.banner) ? '<p class="muted small">期間限定キャラは、そのイベントガチャでだけ出ます</p>' : '');
    return;
  }
  const lim = cat.filter((u) => u.banner === b.id);
  $('gacha-title').innerHTML = b.theme === 'halloween' ? 'HALLOWEEN<b>SCAN</b>' : b.theme === 'xmas' ? 'CHRISTMAS<b>SCAN</b>' : b.theme === 'newyear' ? 'NEW YEAR<b>SCAN</b>' : `<b>${esc(b.name)}</b>`;
  $('gacha-sub').textContent = b.description;
  $('gacha-period').hidden = false;
  $('gacha-period').innerHTML = `期間限定 ${jst(b.starts)} 〜 ${jst(b.ends - 1)} <b>${remainText(b.ends - srvNow())}</b>`;
  $('gacha-pickup').hidden = false;
  const card = (u) => `<div class="gp-u r${u.rarity}">${unitIcon(u, [0, 40, 48, 60, 84][u.rarity])}<span style="color:${RARITY_COLOR[u.rarity]}">${stars(u.rarity)}</span><b>${esc(u.name)}</b><small>${KIND_LABEL[u.kind]}</small></div>`;
  $('gacha-pickup').innerHTML = '<div class="gp-label">PICK UP</div>' + [4, 3, 2, 1].map((r) => lim.filter((u) => u.rarity === r)).filter((g) => g.length)
    .map((g) => `<div class="gp-units">${g.map(card).join('')}</div>`).join('');
  $('gacha-rates').innerHTML = `★4 ${pct(b.rate4)}(うち限定キャラ ${pct(b.pickup4)}) ・ ★3 ${pct(b.rate3)}(限定 ${pct(b.pickup3)}) ・ ★2 ${pct(b.rate2)}(限定 ${pct(b.pickup2)}) ・ ★1 ${pct(1 - b.rate4 - b.rate3 - b.rate2)}<br>10連ごとに★2以上1体確定(20連なら2体) ・ ${b.pity}回で限定★4確定(通常ガチャとは別カウント)`;
  $('gacha-pity').textContent = `限定★4確定まであと ${b.pity - (s.pities?.[b.id] || 0)} 回`;
  $('gacha-lineup').innerHTML = row(0, lim, '期間限定') + [4, 3, 2, 1].map((r) => row(r, cat.filter((u) => u.rarity === r && !u.banner))).join('');
}

let pulling = false;
let gachaTrigger = null;
let gachaRevealTimers = [];
let gachaRevealQueue = [];
let gachaRevealResults = [];
let gachaFx = null; // 背景の演出(gacha-fx.js)
let gachaSfx = null, gachaSfxRevealed = false; // 効果音(gacha-sfx.js)。割れる音を1回だけ鳴らす

function clearGachaRevealTimers() {
  gachaRevealTimers.forEach((timer) => clearTimeout(timer));
  gachaRevealTimers = [];
}
function scheduleGachaReveal(callback, delay) {
  const timer = setTimeout(() => {
    gachaRevealTimers = gachaRevealTimers.filter((id) => id !== timer);
    callback();
  }, delay);
  gachaRevealTimers.push(timer);
}

async function pull(n) {
  if (pulling) return;
  pulling = true;
  const active = document.activeElement;
  gachaTrigger = active && typeof active.focus === 'function' ? active : null;
  try {
    const res = gachaSel === 'normal' ? await acc.gacha(n) : await acc.gachaEvent(gachaSel, n);
    showGachaResult(res);
  } catch (e) {
    ui.toast(acc.errText(e));
  } finally {
    pulling = false;
  }
}

function showGachaResult(res) {
  const box = $('gacha-result');
  clearGachaRevealTimers();
  const results = Array.isArray(res) ? res.filter((r) => r && typeof r === 'object').map((r) => {
    const rarity = Number(r.rarity);
    return { ...r, rarity: Number.isInteger(rarity) && rarity >= 1 && rarity <= 4 ? rarity : 1 };
  }) : [];
  if (!results.length) {
    gachaTrigger = null;
    ui.toast('抽選結果を表示できませんでした');
    return;
  }
  gachaRevealResults = results;
  gachaRevealQueue = results.map((_, i) => i).sort((a, b) =>
    results[a].rarity - results[b].rarity || Number(!!results[a].new) - Number(!!results[b].new) || a - b);
  const best = Math.max(...results.map((r) => r.rarity));
  box.className = 'gacha-result on scanning best' + best + (results.length > 20 ? ' many' : '');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'ガチャ結果');
  box.innerHTML = `<div class="gr-scan">
    <div class="gr-scan-visual" aria-hidden="true"><div class="gr-ring"></div><div class="gr-ring r2"></div><div class="gr-ring r3"></div><div class="gr-core"><span>✦</span></div></div>
    <div class="gr-scantext">SIGNAL LOCK<span>新しい信号を検出</span></div>
    <button type="button" class="btn-line btn-gacha-skip gr-scan-skip">タップでスキップ</button>
  </div>
  <div class="gr-inner">
    <div class="gr-result-head"><span class="gr-count">0 / ${results.length}</span><p class="gr-status" role="status" aria-live="polite">信号を解析中…</p></div>
    <div class="gr-cards">${results.map((r, i) => {
    const u = acc.unitById(r.id) || { id: r.id || 'unknown', name: r.id || 'UNKNOWN', rarity: r.rarity, kind: 'score' };
    return `<article class="gr-card r${r.rarity}" data-reveal-index="${i}" data-rarity="${r.rarity}" data-name="${esc(u.name)}" hidden>
      ${r.new ? '<span class="gr-new">NEW</span>' : ''}${u.banner ? '<span class="gr-lim">限定</span>' : ''}
      ${unitIcon(u, results.length > 20 ? 52 : 72)}
      <div class="gr-stars" style="color:${RARITY_COLOR[r.rarity]}">${stars(r.rarity)}</div>
      <div class="gr-name">${esc(u.name)}</div>
      <div class="gr-sub">${r.coinBack ? `Lv MAX → ◎${r.coinBack}` : r.new ? KIND_LABEL[u.kind] : `Lv ${r.lv}`}</div>
    </article>`;
  }).join('')}</div>
    <div class="gr-actions"><button type="button" class="btn-line btn-gacha-skip">演出をスキップ</button><button type="button" class="btn-glow btn-gacha-close" hidden>結果を見る</button></div>
  </div>`;
  box.querySelector('.gr-scan-skip')?.focus({ preventScroll: true });
  gachaFx?.destroy(); gachaFx = null;
  gachaSfx?.destroy(); gachaSfx = createGachaSfx(); gachaSfxRevealed = false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    completeGachaReveal(box);
    return;
  }
  // 立体のクリスタルが落ちてくる → 色が昇格(★3以上) → 割れて破片と星が飛び散る(gacha-fx.js)
  // 輪の色と文字は、はじめは低いレアの見た目にしておき、昇格のたびに変える(最初から★4と分からないように)
  // 逆転昇格(★4の3回に1回くらい): ★3とまったく同じ長さ・色の変わり方で進み、最後にピタッと止まってから金に昇格する
  const surprise = best >= 4 && Math.random() < 0.35;
  const scanDur = best >= 4 && !surprise ? 3600 : best >= 3 ? 2800 : 1900;
  let twisting = false;
  const setLook = (r) => {
    box.classList.remove('best1', 'best2', 'best3', 'best4');
    box.classList.add('best' + r);
    const t = box.querySelector('.gr-scantext span');
    if (t) t.textContent = r >= 4 ? (twisting ? '最高レアに昇格！ ★★★★' : '最高レアを検出 ★★★★') : r >= 3 ? '強い反応を検出 ★★★' : '新しい信号を検出';
  };
  setLook(best >= 2 ? 2 : 1);
  gachaFx = createGachaFx(box, best, {
    dur: scanDur,
    surprise,
    onColor: (r) => { setLook(r); if (twisting) gachaSfx?.bigUpgrade(); else gachaSfx?.upgrade(r); },
    onLand: () => gachaSfx?.land(),
    onShake: (n) => { box.classList.remove('gr-shake1', 'gr-shake2', 'gr-shake3'); void box.offsetWidth; box.classList.add('gr-shake' + Math.min(3, n)); },
  });
  box.classList.add('fx3d');
  gachaSfx?.start(scanDur);
  if (surprise) {
    // ★3のふりをして割れる…と見せかけて止まる → ひびから金の光 → 金に昇格 → はじける
    scheduleGachaReveal(() => {
      twisting = true;
      gachaFx?.twist(); gachaSfx?.twist();
      const t = box.querySelector('.gr-scantext span');
      if (t) t.textContent = '……!?';
      scheduleGachaReveal(() => gachaFx?.upgrade(4), 1050);
      scheduleGachaReveal(() => startGachaReveal(box), 1750);
    }, scanDur);
    return;
  }
  scheduleGachaReveal(() => startGachaReveal(box), gachaFx ? scanDur : best >= 4 ? 2200 : best >= 3 ? 1700 : 1250);
}

function startGachaReveal(box) {
  if (!box.classList.contains('on')) return;
  box.classList.remove('scanning');
  box.classList.remove('best1', 'best2', 'best3'); box.classList.add('best' + Math.max(...gachaRevealResults.map((r) => r.rarity)));
  gachaFx?.reveal();
  if (!gachaSfxRevealed) { gachaSfxRevealed = true; gachaSfx?.reveal(Math.max(...gachaRevealResults.map((r) => r.rarity))); }
  box.querySelector('.gr-inner .btn-gacha-skip')?.focus({ preventScroll: true });
  revealNextGachaCard(box);
}
function revealNextGachaCard(box) {
  if (!box.classList.contains('on')) return;
  if (!gachaRevealQueue.length) { completeGachaReveal(box); return; }
  const index = gachaRevealQueue.shift();
  const card = box.querySelector(`.gr-card[data-reveal-index="${index}"]`);
  if (!card) { scheduleGachaReveal(() => revealNextGachaCard(box), 0); return; }
  card.hidden = false;
  card.classList.add('revealed');
  const shown = box.querySelectorAll('.gr-card.revealed').length;
  box.querySelector('.gr-count').textContent = `${shown} / ${gachaRevealResults.length}`;
  box.querySelector('.gr-status').textContent = `発見 ${shown} / ${gachaRevealResults.length}：${card.dataset.name}、★${card.dataset.rarity}`;
  const rarity = Number(card.dataset.rarity) || 1;
  gachaSfx?.card(rarity);
  if (gachaFx) { const rc = card.getBoundingClientRect(); gachaFx.burst(rc.left + rc.width / 2, rc.top + rc.height / 2, rarity); }
  // たくさん引いたときは、低いレアをどんどん速く出す(100連でも長くなりすぎないように)。出たカードが見えるように画面を送る
  const n = gachaRevealResults.length, quick = n > 10 ? Math.max(0.12, 10 / n) : 1;
  if (n > 10) card.scrollIntoView({ block: 'nearest', behavior: rarity >= 3 ? 'smooth' : 'auto' });
  const delay = rarity >= 4 ? 520 : rarity >= 3 ? 300 : Math.round(145 * quick);
  scheduleGachaReveal(() => revealNextGachaCard(box), gachaRevealQueue.length ? delay : 420);
}
function completeGachaReveal(box) {
  clearGachaRevealTimers();
  box.classList.remove('scanning');
  box.classList.remove('best1', 'best2', 'best3', 'best4'); box.classList.add('best' + Math.max(...gachaRevealResults.map((r) => r.rarity)));
  gachaFx?.reveal();
  if (!gachaSfxRevealed) { gachaSfxRevealed = true; gachaSfx?.reveal(Math.max(...gachaRevealResults.map((r) => r.rarity))); } else gachaSfx?.done();
  box.classList.add('complete');
  box.querySelectorAll('.gr-card').forEach((card) => { card.hidden = false; card.classList.add('revealed'); });
  box.querySelectorAll('.btn-gacha-skip').forEach((button) => { button.hidden = true; });
  const newCount = gachaRevealResults.filter((r) => r.new).length;
  box.querySelector('.gr-count').textContent = `${gachaRevealResults.length} / ${gachaRevealResults.length}`;
  box.querySelector('.gr-status').textContent = newCount ? `スキャン完了！新しいユニット ${newCount}体を発見！` : 'スキャン完了！ユニットを確認しよう';
  const close = box.querySelector('.btn-gacha-close');
  close.hidden = false;
  close.focus({ preventScroll: true });
}
function skipGachaReveal() {
  const box = $('gacha-result');
  if (!box.classList.contains('on') || box.classList.contains('complete')) return;
  completeGachaReveal(box);
}
function closeGachaResult() {
  clearGachaRevealTimers();
  gachaFx?.destroy(); gachaFx = null;
  gachaSfx?.destroy(); gachaSfx = null;
  const box = $('gacha-result');
  box.className = 'gacha-result';
  box.removeAttribute('role');
  box.removeAttribute('aria-modal');
  box.removeAttribute('aria-label');
  box.replaceChildren();
  gachaRevealQueue = [];
  gachaRevealResults = [];
  renderGachaInfo();
  const trigger = gachaTrigger;
  gachaTrigger = null;
  if (trigger?.isConnected && !trigger.disabled) trigger.focus({ preventScroll: true });
}
// 周年記念のプレゼントなど、ほかの所で引いたガチャの結果を同じ画面で見せる
export const showGiftGacha = (results) => showGachaResult(results);
export function gachaResultOpen() { return $('gacha-result').classList.contains('on'); }
export function closeGacha() { closeGachaResult(); }

// ---------------------------------------------------------------------------
// 編成 (ドラッグ&ドロップ / タップ)
// ---------------------------------------------------------------------------
let teamSlot = null; // タップ操作で選択中の枠(0〜4)
let kindFilter = 'all';
let rarityFilter = 0; // 0 = すべて
let hideInTeam = false;
let localTeam = null; // 通信待ちの間に表示する編成

const curTeam = () => (localTeam || acc.getState()?.team || []).slice(0, 5);

// サーバー(mlidar_team_fx)と同じ計算。通信を待たずに表示するため
function calcFx(team, units) {
  const fx = { score: 0, judge: 0, guard: 0, coin: 0 };
  team.forEach((id, i) => {
    const u = acc.unitById(id);
    if (u) fx[u.kind] += skillValue(u, units[id]?.lv || 1, i === 0);
  });
  return { score: Math.round(fx.score * 10) / 10, judge: Math.min(20, Math.round(fx.judge * 10) / 10), guard: Math.floor(fx.guard), coin: Math.round(fx.coin * 10) / 10 };
}

function renderTeam() {
  const s = acc.getState();
  if (!s) return;
  const team = curTeam();
  $('team-slots').innerHTML = [0, 1, 2, 3, 4].map((i) => {
    const id = team[i];
    const u = id && acc.unitById(id);
    const lv = id ? s.units[id]?.lv || 1 : 0;
    const label = (i === 0 ? 'リーダー枠' : 'メンバー枠' + i) + (u ? ': ' + u.name : ' (空き)');
    return `<div class="slot ${i === 0 ? 'leader' : ''} ${teamSlot === i ? 'sel' : ''} ${u ? 'filled' : ''}" data-i="${i}" ${u ? `data-drag="slot" data-id="${u.id}"` : ''} role="button" tabindex="0" aria-label="${esc(label)}">
      <span class="slot-tag">${i === 0 ? '★ LEADER ×1.5' : 'MEMBER ' + i}</span>
      ${u ? `<button class="slot-x" data-x="${i}" aria-label="外す">×</button>
        ${unitIcon(u, i === 0 ? 76 : 60)}<span class="slot-name">${esc(u.name)}</span>
        <span class="kind-chip" style="--k:${KIND_COLOR[u.kind]}">${KIND_LABEL[u.kind]}</span>
        <span class="slot-skill">${skillText(u, lv, i === 0)}</span>`
      : '<span class="slot-empty">＋<small>ここへドラッグ</small></span>'}
    </div>`;
  }).join('');

  // 効果のまとめ
  const fx = calcFx(team, s.units);
  const tiles = [
    ['score', 'スコア', fx.score ? `+${fx.score}%` : '-'],
    ['judge', '判定の幅', fx.judge ? `+${fx.judge}ms` : '-'],
    ['guard', 'コンボガード', fx.guard ? `${fx.guard}回` : '-'],
    ['coin', 'コイン', fx.coin ? `+${fx.coin}%` : '-'],
  ];
  $('team-fx-grid').innerHTML = tiles.map(([k, label, v]) => `<div class="fx-tile ${v === '-' ? 'off' : ''}" style="--k:${KIND_COLOR[k]}">
    <div class="fx-label">${label}</div><div class="fx-val">${v}</div><div class="fx-desc">${KIND_DESC[k]}</div></div>`).join('');

  // 所持キャラ
  const owned = acc.getCatalog().filter((u) => s.units[u.id]);
  const counts = { all: owned.length };
  for (const u of owned) counts[u.kind] = (counts[u.kind] || 0) + 1;
  $('kind-tabs').innerHTML = ['all', 'score', 'judge', 'guard', 'coin'].map((k) =>
    `<button class="kind-tab ${kindFilter === k ? 'sel' : ''}" data-k="${k}" style="--k:${k === 'all' ? 'var(--accent)' : KIND_COLOR[k]}">${k === 'all' ? 'すべて' : KIND_LABEL[k]} <small>${counts[k] || 0}</small></button>`).join('');
  $('team-count').textContent = `${owned.length} / ${acc.getCatalog().length}`;
  $('team-filters').innerHTML = [0, 4, 3, 2, 1].map((r) => `<button class="f-chip ${rarityFilter === r ? 'sel' : ''}" data-r="${r}">${r ? stars(r) : 'レア度すべて'}</button>`).join('') +
    `<span class="f-sep"></span><button class="f-chip ${hideInTeam ? 'sel' : ''}" data-hide="1">編成中を隠す</button>`;
  const sort = $('team-sort').value;
  const q = $('team-search').value.trim().toLowerCase();
  const norm = { score: 7, judge: 12, guard: 5, coin: 20 };
  const power = (u) => skillValue(u, s.units[u.id].lv) / norm[u.kind];
  const list = owned.filter((u) => (kindFilter === 'all' || u.kind === kindFilter) && (!rarityFilter || u.rarity === rarityFilter)
    && (!hideInTeam || !team.includes(u.id)) && (!q || `${u.name} ${KIND_LABEL[u.kind]} ${u.flavor || ''}`.toLowerCase().includes(q)));
  const cmp = {
    rarity: (a, b) => b.rarity - a.rarity || s.units[b.id].lv - s.units[a.id].lv || a.sort - b.sort,
    power: (a, b) => power(b) - power(a) || b.rarity - a.rarity,
    lv: (a, b) => s.units[b.id].lv - s.units[a.id].lv || b.rarity - a.rarity,
    name: (a, b) => a.name.localeCompare(b.name),
    new: (a, b) => a.sort - b.sort,
  }[sort] || (() => 0);
  list.sort(cmp);
  $('team-units').innerHTML = list.map((u) => {
    const lv = s.units[u.id].lv;
    const pos = team.indexOf(u.id);
    return `<div class="unit-card ${pos >= 0 ? 'in-team' : ''}" data-drag="unit" data-id="${u.id}" role="button" tabindex="0" aria-label="${esc(u.name)}">
      ${pos >= 0 ? `<span class="in-tag">${pos === 0 ? 'L' : pos}</span>` : ''}
      ${unitIcon(u, 56)}
      <div class="uc-name">${u.banner ? '<span class="uc-lim">限定</span>' : ''}${esc(u.name)}</div>
      <div class="uc-meta"><span style="color:${RARITY_COLOR[u.rarity]}">${stars(u.rarity)}</span> Lv${lv}</div>
      <span class="kind-chip" style="--k:${KIND_COLOR[u.kind]}">${KIND_LABEL[u.kind]}</span>
      <div class="uc-skill">${skillText(u, lv)}</div>
    </div>`;
  }).join('') || `<p class="muted">${q || rarityFilter || hideInTeam ? '条件に合うキャラがいません' : 'このスキルのキャラはまだいません。ガチャで集めよう'}</p>`;

  const hint = $('team-hint');
  hint.hidden = teamSlot == null;
  hint.textContent = teamSlot == null ? '' : `${teamSlot === 0 ? 'リーダー枠' : 'メンバー枠' + teamSlot}を選択中 → 入れたいキャラをタップ`;
}

// 編成を変えて保存(表示は先に更新)
async function commitTeam(team) {
  localTeam = team.filter(Boolean).slice(0, 5);
  renderTeam();
  try { await acc.setTeam(localTeam); } catch (e) { ui.toast(acc.errText(e)); }
  localTeam = null;
  renderTeam();
}

function placeUnit(id, slot) {
  const team = curTeam();
  const pos = team.indexOf(id);
  if (pos === slot) return;
  if (pos >= 0) {
    // 編成内での移動 = 入れ替え
    if (slot < team.length) [team[pos], team[slot]] = [team[slot], team[pos]];
    else { team.splice(pos, 1); team.push(id); }
  } else if (slot < team.length) team[slot] = id;
  else team.push(id);
  commitTeam(team);
}

function removeAt(i) {
  const team = curTeam();
  team.splice(i, 1);
  commitTeam(team);
}

// タップ操作
function onTap(el) {
  if (el.classList.contains('slot')) {
    const i = +el.dataset.i;
    teamSlot = teamSlot === i ? null : i;
    renderTeam();
  } else if (el.classList.contains('unit-card')) {
    const id = el.dataset.id;
    const team = curTeam();
    if (teamSlot != null) { const sl = teamSlot; teamSlot = null; placeUnit(id, sl); }
    else if (team.includes(id)) removeAt(team.indexOf(id));
    else if (team.length < 5) placeUnit(id, team.length);
    else ui.toast('枠がいっぱいです。枠を選ぶか、ドラッグで入れ替えてください');
  }
}

// --- ドラッグ&ドロップ (Pointer Events: マウスもタッチも) ---
let drag = null;
const LONG_PRESS = 220;

function initTeamDnd() {
  const root = $('team');
  root.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('.slot-x')) return;
    const el = ev.target.closest('[data-drag]') || ev.target.closest('.slot');
    if (!el) return;
    drag = { el, x: ev.clientX, y: ev.clientY, id: ev.pointerId, touch: ev.pointerType !== 'mouse', started: false, ready: ev.pointerType === 'mouse' };
    if (drag.touch) {
      drag.timer = setTimeout(() => {
        if (drag && !drag.started && drag.el.dataset.drag) { drag.ready = true; el.classList.add('lift'); navigator.vibrate?.(15); }
      }, LONG_PRESS);
    }
  });
  window.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dist = Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y);
    if (!drag.started) {
      if (!drag.ready) { if (dist > 8) cancelDrag(); return; } // 長押し前に動いた = スクロール
      if (dist < 6 || !drag.el.dataset.drag) return;
      startDrag(ev);
    }
    moveGhost(ev.clientX, ev.clientY);
  });
  window.addEventListener('pointerup', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    if (d.started) finishDrag(ev.clientX, ev.clientY);
    else { cancelDrag(); onTap(d.el); }
  });
  window.addEventListener('pointercancel', () => cancelDrag());
  // ドラッグ中はスクロールさせない
  root.addEventListener('touchmove', (ev) => { if (drag && (drag.started || drag.ready)) ev.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', (ev) => { if (ev.target.closest('[data-drag]')) ev.preventDefault(); });
  root.addEventListener('click', (ev) => {
    const x = ev.target.closest('.slot-x');
    if (x) { ev.stopPropagation(); removeAt(+x.dataset.x); }
  });
  root.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.slot, .unit-card')) { ev.preventDefault(); onTap(ev.target); }
  });
  $('kind-tabs').addEventListener('click', (ev) => { const b = ev.target.closest('.kind-tab'); if (b) { kindFilter = b.dataset.k; renderTeam(); } });
  $('team-filters').addEventListener('click', (ev) => {
    const b = ev.target.closest('.f-chip');
    if (!b) return;
    if (b.dataset.hide) hideInTeam = !hideInTeam; else rarityFilter = +b.dataset.r;
    renderTeam();
  });
  $('team-search').addEventListener('input', renderTeam);
  $('btn-team-auto').addEventListener('click', autoTeam);
  $('btn-team-clear').addEventListener('click', () => commitTeam([]));
}

function startDrag(ev) {
  drag.started = true;
  const src = drag.el;
  const icon = src.querySelector('.unit-icon');
  const g = document.createElement('div');
  g.className = 'drag-ghost';
  g.innerHTML = icon ? icon.outerHTML : '';
  document.body.appendChild(g);
  drag.ghost = g;
  src.classList.add('dragging-src');
  document.body.classList.add('team-dragging');
  moveGhost(ev.clientX, ev.clientY);
}

function moveGhost(x, y) {
  if (!drag?.ghost) return;
  drag.ghost.style.transform = `translate(${x - 36}px, ${y - 36}px)`;
  const over = document.elementFromPoint(x, y)?.closest('.slot');
  for (const s of document.querySelectorAll('.slot.over')) if (s !== over) s.classList.remove('over');
  over?.classList.add('over');
  document.body.classList.toggle('drop-remove', drag.el.dataset.drag === 'slot' && !over);
}

function finishDrag(x, y) {
  const d = drag;
  const target = document.elementFromPoint(x, y)?.closest('.slot');
  cancelDrag();
  if (target) placeUnit(d.el.dataset.id, +target.dataset.i);
  else if (d.el.dataset.drag === 'slot') removeAt(+d.el.dataset.i);
}

function cancelDrag() {
  if (!drag) return;
  clearTimeout(drag.timer);
  drag.ghost?.remove();
  drag.el.classList.remove('dragging-src', 'lift');
  document.body.classList.remove('team-dragging', 'drop-remove');
  for (const s of document.querySelectorAll('.slot.over')) s.classList.remove('over');
  drag = null;
}

// 強さの目安でざっくり上位5体。いちばん強いキャラをリーダーに
function autoTeam() {
  const s = acc.getState();
  const norm = { score: 7, judge: 12, guard: 5, coin: 20 };
  const owned = acc.getCatalog().filter((u) => s.units[u.id]);
  owned.sort((a, b) => skillValue(b, s.units[b.id].lv) / norm[b.kind] - skillValue(a, s.units[a.id].lv) / norm[a.kind]);
  commitTeam(owned.slice(0, 5).map((u) => u.id));
  ui.toast('おまかせで編成しました');
}
