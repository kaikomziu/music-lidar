// 譜面メーカー(エディタ)と「みんなの譜面」
import { getCtx, bgmOut, bgmOutFor, nowAudio, playTap, stopPreview } from './audio.js';
import { buildScroll } from './gimmick.js';
import { SHAPES, SHAPE_NAMES, EASES, buildStoryboard, drawStoryboard } from './storyboard.js';
import { load, save } from './storage.js';
import * as acc from './account.js';
import { LANE_COLORS, laneOf, keyNames } from './game.js';
import * as api from './maker-api.js';
import { openAccount } from './meta.js';
import { jacketImg } from './jacket.js';
import * as ca from './custom-audio.js';
import { lyricsFor, saveLyrics, fillEnds } from './lyrics.js';

const $ = (id) => document.getElementById(id);
let ui = null;

const ed = {
  entry: null, notes: [], gimmicks: [], title: '', level: 5, chartId: null,
  bpm: 120, offset: 0, snap: 2, zoom: 240, cur: 0, tool: 'note',
  playing: false, rec: false, undo: [], redo: [],
  src: null, playStartCur: 0, playStartCtx: 0, lastGuide: 0,
  placing: null, scrub: null, held: [null, null, null, null], raf: 0, gEdit: null,
  recFix: 'music', recBias: 0,
  sel: null, selDrag: null, clip: null,
};

const spb = () => 60 / ed.bpm;
const beatOf = (t) => (t - ed.offset) / spb();
const timeOfBeat = (b) => ed.offset + b * spb();
const snapT = (t) => Math.max(0, timeOfBeat(Math.round(beatOf(t) * ed.snap) / ed.snap));
const stepT = () => spb() / ed.snap;

// --- 録音のズレ補正 ---
// 曲の音(onsets)の中で raw にいちばん近い時刻
function nearestOnset(raw) {
  const o = ed.entry?.onsets;
  if (!o?.length) return null;
  let lo = 0, hi = o.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (o[m] < raw) lo = m + 1; else hi = m; }
  let best = o[lo];
  if (lo > 0 && Math.abs(o[lo - 1] - raw) < Math.abs(best - raw)) best = o[lo - 1];
  return best;
}
const MUSIC_WIN = 0.075; // これより近い曲の音には吸着する
// 押した時刻(クセを差し引いた後)→ 置く時刻
function fixTime(t, mode = ed.recFix) {
  if (mode === 'off') return Math.max(0, t);
  if (mode === 'music') {
    const o = nearestOnset(t);
    if (o != null && Math.abs(o - t) <= MUSIC_WIN) return o;
  }
  return snapT(t);
}
// 押すタイミングのクセを学習(曲の音か拍との差の移動平均)
function learnBias(raw) {
  const o = nearestOnset(raw);
  let target = o != null && Math.abs(o - raw) < 0.12 ? o : null;
  if (target == null) { const g = snapT(raw); if (Math.abs(g - raw) < stepT() / 3) target = g; }
  if (target == null) return;
  const d = raw - target;
  ed.recBias = Math.max(-0.15, Math.min(0.15, ed.recBias * 0.8 + d * 0.2));
  save('edRecBias', ed.recBias);
  showBias();
}
function showBias() {
  const ms = Math.round(ed.recBias * 1000);
  $('ed-bias').textContent = `クセ ${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${Math.abs(ms)}ms${ms > 8 ? '(遅め)' : ms < -8 ? '(早め)' : ''}`;
}
const duration = () => ed.entry?.buffer?.duration || ed.entry?.duration || 120;

// --- 範囲選択・コピー・貼り付け ---
// 選択は {t0, t1, l0, l1}(時間とレーンの範囲)。中のノーツは毎回この範囲から求める
const inSel = (n, s = ed.sel) => !!s && n.lane >= s.l0 && n.lane <= s.l1 && n.t >= s.t0 - 0.001 && n.t <= s.t1 + 0.001;
const selNotes = () => ed.notes.filter((n) => inSel(n));

function syncSel() {
  const has = !!ed.sel && ed.notes.some((n) => inSel(n));
  $('ed-copy').disabled = !has; $('ed-cut').disabled = !has; $('ed-seldel').disabled = !has;
  $('ed-paste').disabled = !ed.clip?.notes.length;
}
function selectAll() {
  if (!ed.notes.length) return;
  ed.sel = { t0: ed.notes[0].t, t1: Math.max(...ed.notes.map((n) => n.end || n.t)), l0: 0, l1: 3 };
  syncSel();
  ui.toast(`${ed.notes.length}個のノーツを選びました`);
}
// コピーは拍の単位で覚える(BPMの違う曲にも同じリズムで貼れる)
function copySel(quiet) {
  const ns = selNotes();
  if (!ns.length) { ui.toast('先に「範囲選択」でノーツを選んでください'); return false; }
  const s = ed.sel;
  ed.clip = {
    len: (s.t1 - s.t0) / spb(), l0: s.l0, l1: s.l1,
    notes: ns.map((n) => ({ b: (n.t - s.t0) / spb(), lane: n.lane, ...(n.end ? { e: (n.end - s.t0) / spb() } : {}) })),
  };
  save('edClip', ed.clip);
  syncSel();
  if (!quiet) ui.toast(`${ns.length}個のノーツをコピーしました。貼りたい位置で Ctrl+V`);
  return true;
}
function deleteSel(quiet) {
  const n = selNotes().length;
  if (!n) return;
  pushUndo();
  ed.notes = ed.notes.filter((x) => !inSel(x));
  changed();
  if (!quiet) ui.toast(`${n}個のノーツを消しました`);
}
function cutSel() {
  if (!copySel(true)) return;
  const n = selNotes().length;
  deleteSel(true);
  ui.toast(`${n}個のノーツを切り取りました。貼りたい位置で Ctrl+V`);
}
// 判定ラインの位置(スナップ)を先頭にして貼る。同じ場所にあるノーツは上書き
function paste() {
  const c = ed.clip;
  if (!c?.notes.length) { ui.toast('先にコピーしてください'); return; }
  if (ed.playing) stopPlay();
  const base = snapT(ed.cur), end = duration();
  const add = [];
  for (const p of c.notes) {
    const t = base + p.b * spb();
    if (t > end) continue;
    const n = { t, lane: p.lane };
    if (p.e != null) { const e = Math.min(end, base + p.e * spb()); if (e > t) n.end = e; }
    add.push(n);
  }
  if (!add.length) { ui.toast('曲の終わりより後には貼れません'); return; }
  pushUndo();
  ed.notes = ed.notes.filter((n) => !add.some((a) => a.lane === n.lane && Math.abs(a.t - n.t) < 0.001)).concat(add);
  ed.sel = { t0: base, t1: base + c.len * spb(), l0: c.l0, l1: c.l1 };
  changed();
  ui.toast(`${add.length}個のノーツを貼り付けました${add.length < c.notes.length ? '(曲の終わりからはみ出た分は省きました)' : ''}`);
}

// ---------------------------------------------------------------------------
export function initMaker(api_) {
  ui = api_;
  const lv = $('ed-level');
  for (let i = 1; i <= 15; i++) lv.insertAdjacentHTML('beforeend', `<option value="${i}">${i}</option>`);

  $('ed-back').addEventListener('click', closeEditor);
  $('ed-song').addEventListener('change', () => onSongPick($('ed-song').value));
  // 管理者: 自分で選んだ音声で作る(投稿するときに暗号化して置く)
  const fi = document.createElement('input');
  fi.type = 'file'; fi.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.opus'; fi.hidden = true; fi.id = 'ed-audio-file';
  document.body.appendChild(fi);
  fi.addEventListener('change', () => { const f = fi.files[0]; fi.value = ''; if (f) pickAudioFile(f); });
  // 歌詞(管理者)
  $('ed-lyr-btn').addEventListener('click', () => setLyrMode(!lyr.on));
  acc.onChange?.(() => { if (ed.entry) loadLyr(ed.entry); }); // ログインの状態が後から決まっても、管理者なら歌詞のボタンを出す
  $('ed-lyr-apply').addEventListener('click', applyLyrText);
  $('ed-lyr-save').addEventListener('click', saveLyr);
  $('ed-lyr-test').addEventListener('click', () => testPlay(true));
  $('ed-lyr-list').addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-i]');
    if (!li) return;
    const i = +li.dataset.i;
    if (ev.target.closest('[data-go]')) { ed.cur = Math.max(0, lyr.lines[i][0] - 1); if (!ed.playing) startPlay(); return; }
    if (ev.target.tagName === 'INPUT') return;
    lyr.next = i; renderLyr();
  });
  $('ed-lyr-list').addEventListener('change', (ev) => {
    const inp = ev.target.closest('input[data-t]');
    if (!inp) return;
    const i = +inp.closest('li').dataset.i, v = +inp.value;
    if (!(v >= 0)) return;
    const lo = (lyr.lines[i - 1]?.[0] ?? -1) + 0.05, hi = (lyr.lines[i + 1]?.[0] ?? 1e9) - 0.05; // 前後の行を追い越さない
    lyr.lines[i][0] = Math.round(Math.max(0, lo, Math.min(hi, v)) * 100) / 100; lyrChanged();
  });
  $('ed-audio-del').addEventListener('click', async (ev) => {
    ev.preventDefault();
    const e = ed.entry;
    if (!e?.uploaded) return;
    if (!confirm(`音声「${e.title}」を削除します。この音声を使う譜面(記録・いいねも)も消え、元に戻せません。よろしいですか?`)) return;
    try {
      const r = await ca.deleteAudio(e.audioId);
      save('draft:' + e.id, null);
      myAudio = null;
      ui.toast(`音声を削除しました(譜面 ${r.charts} 個も削除)`);
      openEditor(ui.selectedEntry());
    } catch (err) { console.error(err); ui.toast(ca.AUDIO_ERR[err.message] || '削除できませんでした'); }
  });
  $('ed-songname').addEventListener('input', () => { if (ed.entry?.genre === 'UPLOAD') { ed.entry.title = $('ed-songname').value.trim() || ed.entry.title; ed.metaDirty = true; } });
  $('ed-title').addEventListener('input', () => { ed.title = $('ed-title').value; changed(false); });
  lv.addEventListener('change', () => { ed.level = +lv.value; changed(false); });
  $('ed-snap').addEventListener('change', () => { ed.snap = +$('ed-snap').value; save('edSnap', ed.snap); });
  $('ed-zoom').addEventListener('input', () => { ed.zoom = +$('ed-zoom').value; save('edZoom', ed.zoom); });
  $('ed-play').addEventListener('click', () => togglePlay());
  $('ed-rec').addEventListener('click', () => toggleRec());
  $('ed-test').addEventListener('click', () => testPlay());
  $('ed-undo').addEventListener('click', undo);
  $('ed-redo').addEventListener('click', redo);
  $('ed-clear').addEventListener('click', () => {
    if (!ed.notes.length && !ed.gimmicks.length) return;
    if (!confirm('ノーツとギミックをすべて消しますか?(元に戻すで復元できます)')) return;
    pushUndo(); ed.notes = []; ed.gimmicks = []; changed();
  });
  $('ed-auto').addEventListener('change', () => {
    const d = $('ed-auto').value;
    $('ed-auto').value = '';
    if (!d || !ed.entry) return;
    if (ed.notes.length && !confirm(`今のノーツを ${d.toUpperCase()} の自動譜面で置き換えますか?(元に戻すで復元できます)`)) return;
    pushUndo();
    ed.notes = ed.entry.charts[d].map((n) => ({ ...n }));
    if (!ed.gimmicks.length && ed.entry.gimmicks?.length) {
      ed.gimmicks = ed.entry.gimmicks.map((g) => beatsToSec(g, 60 / ed.entry.bpm));
    }
    changed();
    ui.toast(`${d.toUpperCase()} の譜面を読み込みました。自由に手直ししてください`);
  });
  for (const b of $('ed-tools').querySelectorAll('button')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('ed-bpm').addEventListener('change', () => { const v = +$('ed-bpm').value; if (v >= 40 && v <= 300) { ed.bpm = v; syncAudioMeta(); changed(false); } });
  $('ed-offset').addEventListener('change', () => { ed.offset = +$('ed-offset').value || 0; syncAudioMeta(); changed(false); });
  $('ed-pos').addEventListener('input', () => { if (ed.playing) stopPlay(); ed.cur = (+$('ed-pos').value / 1000) * duration(); });
  $('ed-post').addEventListener('click', post);
  ed.recFix = load('edRecFix', 'music');
  ed.recBias = load('edRecBias', 0);
  $('ed-recfix').value = ed.recFix;
  showBias();
  $('ed-recfix').addEventListener('change', () => { ed.recFix = $('ed-recfix').value; save('edRecFix', ed.recFix); });
  $('ed-bias-reset').addEventListener('click', () => { ed.recBias = 0; save('edRecBias', 0); showBias(); ui.toast('押すクセの学習をリセットしました'); });
  $('ed-fixall').addEventListener('click', fixAll);
  ed.clip = load('edClip', null);
  $('ed-copy').addEventListener('click', () => copySel());
  $('ed-cut').addEventListener('click', cutSel);
  $('ed-paste').addEventListener('click', paste);
  $('ed-seldel').addEventListener('click', () => deleteSel());
  syncSel();

  // ギミック編集パネル
  $('gp-type').addEventListener('change', syncGimmickForm);
  $('gp-ok').addEventListener('click', applyGimmick);
  $('gp-del').addEventListener('click', () => { if (ed.gEdit?.index != null) { pushUndo(); ed.gimmicks.splice(ed.gEdit.index, 1); changed(); } closeGimmick(); });
  $('gp-cancel').addEventListener('click', closeGimmick);
  initObjForm();

  const cv = $('ed-canvas');
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', () => { ed.placing = null; ed.scrub = null; ed.selDrag = null; });
  cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
  cv.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    if (ev.ctrlKey) { ed.zoom = Math.max(80, Math.min(700, ed.zoom * (ev.deltaY < 0 ? 1.12 : 0.89))); $('ed-zoom').value = ed.zoom; return; }
    if (ed.playing) stopPlay();
    ed.cur = clampT(ed.cur - (ev.deltaY / ed.zoom) * 0.9);
  }, { passive: false });
  window.addEventListener('keyup', (ev) => { if (ui.current() === 'editor') recRelease(ev); });

  // みんなの譜面
  $('charts-new').addEventListener('click', () => openEditor(ui.selectedEntry()));
  $('charts-q').addEventListener('input', () => { clearTimeout(chartsQ.t); chartsQ.t = setTimeout(loadCharts, 300); });
  $('charts-song').addEventListener('change', loadCharts);
  $('charts-sort').addEventListener('change', loadCharts);
  $('chart-list').addEventListener('click', onChartAction);
  $('chart-featured-list').addEventListener('click', onChartAction);
}
const chartsQ = {};

// --- 歌詞の時刻(管理者だけ)。サーバーの mlidar_lyrics に保存し、遊ぶ人みんなに出る ---
const lyr = { on: false, song: null, lines: [], next: 0, drag: null, dirty: false };
const lyrSong = (e) => (e && !e.local && /^[a-z0-9_-]{1,40}$/.test(e.id) ? e.id : null); // 内蔵曲と音源曲だけ
async function loadLyr(entry) {
  const song = lyrSong(entry);
  $('ed-lyr-btn').hidden = !acc.isAdmin() || !song;
  if (!song || !acc.isAdmin()) { setLyrMode(false); lyr.song = null; return; }
  if (lyr.song === song) { renderLyr(); return; }
  lyr.song = song; lyr.lines = []; lyr.next = 0; lyr.dirty = false;
  const draft = load('lyrDraft:' + song, null); // 保存していない作業
  if (draft?.length) { lyr.lines = draft; lyr.dirty = true; }
  else { const r = await lyricsFor(song); if (lyr.song === song) lyr.lines = (r || []).map((x) => x.slice()); }
  $('ed-lyr-text').value = lyr.lines.map((x) => x[2]).join('\n');
  renderLyr();
}
function setLyrMode(on) {
  lyr.on = !!on && !!lyr.song;
  $('ed-lyr').hidden = !lyr.on;
  $('ed-lyr-btn').classList.toggle('on', lyr.on);
  if (lyr.on) renderLyr();
}
function lyrChanged() {
  lyr.lines.sort((a, b) => a[0] - b[0]);
  lyr.dirty = true;
  save('lyrDraft:' + lyr.song, lyr.lines);
  renderLyr();
}
function renderLyr() {
  if (!lyr.on) return;
  $('ed-lyr-status').textContent = `${lyr.lines.length}行・次に Enter で入れる行: ${lyr.next < lyr.lines.length ? lyr.next + 1 : '(最後まで入れました)'}${lyr.dirty ? ' ・ 保存していない変更があります' : ''}`;
  $('ed-lyr-list').innerHTML = lyr.lines.map(([a, , s], i) => `<li data-i="${i}" class="${i === lyr.next ? 'next' : ''}"><input type="number" data-t step="0.01" min="0" value="${a.toFixed(2)}"><span>${ui.esc(s)}</span><button class="chip" data-go title="この行の1秒前から再生">▶</button></li>`).join('');
  $('ed-lyr-list').querySelector('li.next')?.scrollIntoView({ block: 'nearest' });
}
// 文字を反映: 同じ順番の行は時刻をそのまま使い、増えた行は前の行の3秒後に置く
function applyLyrText() {
  const texts = $('ed-lyr-text').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const old = lyr.lines;
  lyr.lines = texts.map((s, i) => [old[i]?.[0] ?? (i ? 0 : 0), 0, s]);
  for (let i = 0; i < lyr.lines.length; i++) if (!old[i]) lyr.lines[i][0] = Math.round(((lyr.lines[i - 1]?.[0] ?? Math.max(0, ed.cur - 3)) + 3) * 100) / 100;
  lyr.next = Math.min(lyr.next, lyr.lines.length);
  lyrChanged();
  ui.toast(`${lyr.lines.length}行にしました`);
}
// Enter: 今の位置を次の行の歌い始めにする
function stampLyr() {
  if (!lyr.lines.length) { ui.toast('先に歌詞を貼って「文字を反映」を押してください'); return; }
  if (lyr.next >= lyr.lines.length) { ui.toast('最後の行まで入れました。直したい行をクリックすると、そこから入れ直せます'); return; }
  const t = ed.playing ? playTime() : ed.cur;
  const i = lyr.next;
  lyr.lines[i][0] = Math.round(Math.max(0, t, (lyr.lines[i - 1]?.[0] ?? -1) + 0.05) * 100) / 100; // 前の行より前にはしない
  // 後ろの行が前に来てしまったら、少しずつ後ろへ押し出す
  for (let k = i + 1; k < lyr.lines.length && lyr.lines[k][0] <= lyr.lines[k - 1][0]; k++) lyr.lines[k][0] = Math.round((lyr.lines[k - 1][0] + 0.5) * 100) / 100;
  lyr.next = i + 1;
  lyrChanged();
}
async function saveLyr() {
  if (!acc.isAdmin()) { ui.toast('歌詞を保存できるのは管理者だけです'); return; }
  const lines = fillEnds(lyr.lines);
  $('ed-lyr-save').disabled = true;
  try {
    await saveLyrics(lyr.song, lines);
    lyr.lines = lines.map((x) => x.slice()); lyr.dirty = false;
    save('lyrDraft:' + lyr.song, null);
    renderLyr();
    ui.toast(lines.length ? `歌詞を保存しました(${lines.length}行)。遊ぶ人みんなに出ます` : '歌詞を消しました');
  } catch (e) { console.error(e); ui.toast(e.message === 'NOT_ADMIN' ? '歌詞を保存できるのは管理者だけです' : '保存できませんでした'); }
  finally { $('ed-lyr-save').disabled = false; }
}

// --- 自分で選んだ音声(管理者) ---
let myAudio = null; // 置いた音声の一覧(管理者のときだけ読む)
const pendings = []; // 選んだけれどまだ置いていない音声
async function loadMyAudio() {
  if (!acc.isAdmin()) return [];
  if (!myAudio) { try { myAudio = await ca.listMyAudio(); } catch (e) { console.error(e); myAudio = []; } }
  return myAudio;
}
async function renderSongOptions(entry) {
  const sel = $('ed-song');
  const opt = (id, label) => `<option value="${ui.esc(id)}">${ui.esc(label)}</option>`;
  let html = ui.entries.map((e) => opt(e.id, e.title + (e.local ? '(読込曲・投稿不可)' : ''))).join('');
  if (acc.isAdmin()) {
    const mine = await loadMyAudio();
    const up = [...pendings.map((e) => opt(e.id, e.title + '(未アップロード)')), ...mine.map((a) => opt('a:' + a.id, a.title))];
    html += `<optgroup label="自分で選んだ音声">${up.join('')}${opt('__upload', '＋ 音声ファイルを選ぶ…')}</optgroup>`;
  }
  sel.innerHTML = html;
  if (entry.genre === 'UPLOAD' && ![...sel.options].some((o) => o.value === entry.id)) sel.insertAdjacentHTML('beforeend', opt(entry.id, entry.title));
  sel.value = entry.id;
}
async function onSongPick(v) {
  if (v === '__upload') { $('ed-song').value = ed.entry?.id || ''; $('ed-audio-file').click(); return; }
  const p = pendings.find((e) => e.id === v);
  if (p) { openEditor(p); return; }
  if (v.startsWith('a:')) {
    const info = (myAudio || []).find((a) => 'a:' + a.id === v);
    try {
      $('ed-saved').textContent = '音声を復号しています…';
      const e = info ? ca.entryFromInfo(info) : await ca.audioEntry(v.slice(2));
      await ca.prepareForEditor(e);
      openEditor(e);
    } catch (err) { console.error(err); ui.toast('音声を読み込めませんでした'); $('ed-saved').textContent = ''; }
    return;
  }
  const e = ui.entries.find((x) => x.id === v);
  if (e) openEditor(e);
}
async function pickAudioFile(f) {
  if (!acc.isAdmin()) { ui.toast(ca.AUDIO_ERR.NOT_ADMIN); return; }
  $('ed-saved').textContent = '音声を解析しています…';
  try {
    const e = await ca.pendingEntry(f);
    const old = pendings.findIndex((x) => x.id === e.id);
    if (old >= 0) pendings.splice(old, 1);
    pendings.unshift(e);
    await openEditor(e);
    ui.toast(`「${e.title}」を読み込みました(推定 BPM ${Math.round(e.bpm)})。BPM と1拍目の位置を合わせてから作ってください。投稿するときに音声を暗号化してアップロードします`, 6000);
  } catch (err) {
    console.error(err);
    ui.toast(ca.AUDIO_ERR[err.message] || 'この音声ファイルは読み込めませんでした');
    $('ed-saved').textContent = '';
  }
}
// 音声の BPM などを、エディタの値に合わせる(置いた音声は投稿のときにサーバーへも送る)
function syncAudioMeta() {
  if (ed.entry?.genre !== 'UPLOAD') return;
  ed.entry.bpm = ed.bpm; ed.entry.offset = ed.offset;
  ed.metaDirty = true;
}

const clampT = (t) => Math.max(0, Math.min(duration(), t));

// ---------------------------------------------------------------------------
// 開く・保存
// ---------------------------------------------------------------------------
export async function openEditor(entry, opts = {}) {
  if (!entry) return;
  if (ed.entry && ed.entry !== entry) saveDraft();
  stopPlay();
  stopPreview();
  ed.entry = entry;
  ed.undo = []; ed.redo = [];
  ed.sel = null; ed.selDrag = null;
  ed.snap = load('edSnap', 2); ed.zoom = load('edZoom', 240);
  $('ed-snap').value = ed.snap; $('ed-zoom').value = ed.zoom;
  const d = opts.chart ? null : load('draft:' + entry.id, null);
  if (opts.chart) {
    const c = opts.chart;
    Object.assign(ed, { notes: c.notes, gimmicks: c.gimmicks || [], title: c.title, level: c.level, chartId: c.id, bpm: entry.bpm, offset: entry.offset || 0 });
  } else if (d) {
    Object.assign(ed, { notes: api.unpackNotes(d.notes || []), gimmicks: d.gimmicks || [], title: d.title || '', level: d.level || 5, chartId: d.chartId || null, bpm: d.bpm || entry.bpm, offset: d.offset || 0 });
  } else {
    Object.assign(ed, { notes: [], gimmicks: [], title: '', level: Math.min(15, entry.levels?.normal || 5), chartId: null, bpm: entry.bpm, offset: 0 });
  }
  if (!entry.local) { ed.bpm = entry.bpm; ed.offset = entry.offset || 0; }
  ed.cur = 0;
  const isAudio = entry.genre === 'UPLOAD';
  if (isAudio && !d && !opts.chart) { ed.bpm = entry.bpm; ed.offset = entry.offset || 0; }
  if (isAudio) { entry.bpm = ed.bpm; entry.offset = ed.offset; }
  ed.metaDirty = false;
  renderSongOptions(entry);
  $('ed-songname-wrap').hidden = !isAudio;
  $('ed-songname').value = isAudio ? entry.title : '';
  $('ed-audio-del').hidden = !entry.uploaded;
  loadLyr(entry);
  $('ed-title').value = ed.title;
  $('ed-level').value = ed.level;
  $('ed-bpm-wrap').hidden = !entry.local;
  $('ed-bpm').value = ed.bpm.toFixed(2); $('ed-offset').value = ed.offset.toFixed(3);
  $('ed-post').textContent = ed.chartId ? '更新して投稿' : '投稿';
  $('ed-post').disabled = !!entry.local && !isAudio;
  ui.show('editor');
  if (opts.chart) saveDraft();
  updateInfo();
  cancelAnimationFrame(ed.raf);
  ed.raf = requestAnimationFrame(frame);
  if (!entry.buffer) {
    $('ed-saved').textContent = '音源を準備中…';
    try { await entry.load(); } catch { ui.toast('音源を準備できませんでした'); }
    $('ed-saved').textContent = '';
  }
}

function closeEditor() {
  stopPlay();
  saveDraft();
  closeGimmick();
  cancelAnimationFrame(ed.raf);
  ui.back();
}

function saveDraft() {
  if (!ed.entry) return;
  save('draft:' + ed.entry.id, { notes: api.packNotes(ed.notes), gimmicks: ed.gimmicks, title: ed.title, level: ed.level, chartId: ed.chartId, bpm: ed.bpm, offset: ed.offset });
  $('ed-saved').textContent = '下書き保存済み';
}

function changed(sort = true) {
  if (sort) ed.notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
  updateInfo();
  syncSel();
  clearTimeout(changed.t);
  $('ed-saved').textContent = '…';
  changed.t = setTimeout(saveDraft, 400);
}

function pushUndo() {
  ed.undo.push(JSON.stringify({ n: ed.notes, g: ed.gimmicks }));
  if (ed.undo.length > 200) ed.undo.shift();
  ed.redo = [];
}
function undo() {
  if (!ed.undo.length) return;
  ed.redo.push(JSON.stringify({ n: ed.notes, g: ed.gimmicks }));
  const s = JSON.parse(ed.undo.pop());
  ed.notes = s.n; ed.gimmicks = s.g; changed();
}
function redo() {
  if (!ed.redo.length) return;
  ed.undo.push(JSON.stringify({ n: ed.notes, g: ed.gimmicks }));
  const s = JSON.parse(ed.redo.pop());
  ed.notes = s.n; ed.gimmicks = s.g; changed();
}

function estLevel() {
  const n = ed.notes;
  if (n.length < 5) return null;
  const dur = Math.max(20, n[n.length - 1].t - n[0].t);
  let peak = 0;
  for (let i = 0, j = 0; i < n.length; i++) { while (j < n.length && n[j].t < n[i].t + 2) j++; peak = Math.max(peak, (j - i) / 2); }
  return Math.max(1, Math.min(15, Math.round((n.length / dur) * 1.6 + peak * 0.35)));
}

function updateInfo() {
  const n = ed.notes;
  const ln = n.filter((x) => x.end).length;
  const est = estLevel();
  $('ed-estlv').textContent = est ? `(目安 ${est})` : '';
  const cnt = { stop: 0, speed: 0, cover: 0, hidden: 0, sway: 0 };
  for (const g of ed.gimmicks) cnt[g.type] = (cnt[g.type] || 0) + 1;
  const moving = ed.gimmicks.filter((g) => ['shift', 'judge', 'flip', 'spin', 'yaw', 'pitch', 'zoom', 'shake', 'flash', 'strobe'].includes(g.type)).length;
  const objs = cnt.obj || 0;
  $('ed-info').innerHTML = `<div><b>${n.length}</b> ノーツ(ロング ${ln})</div>
    <div>ギミック: 停止 ${cnt.stop} / 変速 ${cnt.speed} / 隠し ${cnt.cover} / 消える ${cnt.hidden} / 揺れる ${cnt.sway} / 画面が動く ${moving} / 演出 ${objs}</div>
    <div>BPM ${ed.bpm.toFixed(ed.entry?.local ? 2 : 0)} ・ ${fmt(duration())}</div>`;
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function setTool(t) {
  ed.tool = t;
  for (const b of $('ed-tools').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.tool === t);
  if (t === 'select') ui.toast('レーンをドラッグして範囲を選べます');
}

// ---------------------------------------------------------------------------
// 再生・録音
// ---------------------------------------------------------------------------
function togglePlay() { if (ed.playing) stopPlay(); else startPlay(); }
function startPlay() {
  const buf = ed.entry?.buffer;
  if (!buf) { ed.entry?.load().catch(() => {}); ui.toast('音源を準備中です'); return; }
  const ctx = getCtx();
  if (ed.cur >= buf.duration - 0.1) ed.cur = 0;
  ed.src = ctx.createBufferSource();
  ed.src.buffer = buf;
  ed.src.connect(bgmOutFor(ed.src.buffer));
  ed.playStartCtx = ctx.currentTime + 0.05;
  ed.playStartCur = ed.cur;
  ed.lastGuide = ed.cur;
  ed.src.start(ed.playStartCtx, ed.cur);
  ed.src.onended = () => { if (ed.playing && ed.src?.buffer === buf) stopPlay(); };
  ed.playing = true;
  $('ed-play').innerHTML = '■ 停止 <kbd>Space</kbd>';
}
function stopPlay() {
  if (!ed.playing) return;
  ed.playing = false;
  try { ed.src.onended = null; ed.src.stop(); } catch { /* already stopped */ }
  ed.src = null;
  if (ed.rec) toggleRec(false);
  $('ed-play').innerHTML = '▶ 再生 <kbd>Space</kbd>';
}
function toggleRec(on = !ed.rec) {
  ed.rec = on;
  $('ed-rec').classList.toggle('on', on);
  $('ed-rec').innerHTML = on ? '● 録音中 <kbd>R</kbd>' : '● 録音 <kbd>R</kbd>';
  if (on) {
    if (!ed.playing) { ed.cur = Math.max(0, ed.cur - 2 * spb()); startPlay(); }
    pushUndo();
    ui.toast(`録音中: 曲に合わせて ${keyNames(' ')} を叩くとノーツが入ります(長く押すとロング)`);
  }
}
const playTime = (perf = performance.now()) => ed.playStartCur + Math.max(0, nowAudio(perf) - ed.playStartCtx);

function recPress(lane, ev) {
  const raw = playTime(ev.timeStamp);
  const t = fixTime(raw - ed.recBias);
  learnBias(raw);
  ed.held[lane] = { t, raw };
  ed.notes = ed.notes.filter((n) => !(n.lane === lane && Math.abs(n.t - t) < 0.001));
  ed.notes.push({ t, lane });
  playTap();
  changed();
}
function recRelease(ev) {
  const lane = laneOf(ev.code);
  if (lane < 0 || !ed.held[lane]) return;
  const h = ed.held[lane];
  ed.held[lane] = null;
  if (!ed.playing) return;
  const rawEnd = playTime(ev.timeStamp);
  const end = ed.recFix === 'off' ? rawEnd - ed.recBias : snapT(rawEnd - ed.recBias);
  if (rawEnd - h.raw > 0.25 && end > h.t) {
    const n = ed.notes.find((x) => x.lane === lane && Math.abs(x.t - h.t) < 0.001);
    if (n) { n.end = end; changed(); }
  }
}

// 置いてあるノーツ全部をまとめて補正
function fixAll() {
  if (!ed.notes.length) { ui.toast('補正するノーツがありません'); return; }
  const mode = ed.recFix === 'off' ? 'music' : ed.recFix;
  pushUndo();
  let moved = 0;
  const seen = new Set(), out = [];
  for (const n of ed.notes) {
    const t = fixTime(n.t, mode);
    if (Math.abs(t - n.t) > 0.0005) moved++;
    const key = n.lane + ':' + Math.round(t * 1000);
    if (seen.has(key)) continue; // 補正で重なったものは1つに
    seen.add(key);
    const m = { t, lane: n.lane };
    if (n.end) { const e = snapT(n.end); if (e > t) m.end = e; }
    out.push(m);
  }
  const merged = ed.notes.length - out.length;
  ed.notes = out;
  changed();
  ui.toast(`${moved}個のノーツを${mode === 'music' ? '曲の音' : '拍'}に合わせました${merged ? `(重なった${merged}個はまとめました)` : ''}。元に戻すで戻せます`, 4000);
}

// ---------------------------------------------------------------------------
// テストプレイ・投稿
// ---------------------------------------------------------------------------
function engineGimmicks() { return ed.gimmicks.map((g) => (g.type === 'obj' ? JSON.parse(JSON.stringify(g)) : { t: g.t, type: g.type, dur: g.dur || 0, to: g.to ?? 0 })); }
// 曲ファイルのギミック(拍)を譜面メーカーの形(秒)にする
function beatsToSec(g, sp) {
  if (g.type !== 'obj') return { t: g.beat * sp, type: g.type, dur: (g.beats || 0) * sp, to: g.to ?? 0 };
  const { beat, beats, keys, ...rest } = g;
  const o = { ...rest, t: g.t ?? beat * sp, dur: g.dur ?? (beats || 1) * sp };
  if (keys?.length) o.keys = keys.map(({ beat: kb, ...k }) => ({ ...k, t: k.t ?? kb * sp }));
  return o;
}

function testPlay(withLyrics = lyr.on) {
  if (!ed.notes.length) { ui.toast('ノーツを置いてからテストできます'); return; }
  stopPlay();
  saveDraft();
  const from = ed.cur < 1 ? 0 : Math.max(0, ed.cur - 1);
  const notes = ed.notes.filter((n) => n.t >= from).map((n) => ({ ...n }));
  if (!notes.length) { ui.toast('この位置より後にノーツがありません'); return; }
  const back = ed.cur;
  ui.play(ed.entry, {
    kind: 'test', notes, scroll: buildScroll(engineGimmicks(), ed.bpm), title: ed.title || 'テストプレイ', level: ed.level, startFrom: from,
    lyrics: withLyrics && lyr.lines.length ? fillEnds(lyr.lines) : null,
    onExit: (r) => {
      // 下書きと元に戻す履歴はそのままエディタへ戻る
      ui.show('editor');
      ed.cur = back;
      cancelAnimationFrame(ed.raf);
      ed.raf = requestAnimationFrame(frame);
      if (r) ui.toast(`テスト結果: ${r.rank} ・ ${r.score.toLocaleString()} ・ MISS ${r.counts.MISS}`, 4000);
    },
  });
}

async function post() {
  const isAudio = ed.entry.genre === 'UPLOAD';
  if (ed.entry.local && !isAudio) { ui.toast('読み込んだ曲の譜面は投稿できません(内蔵曲のみ)'); return; }
  if (isAudio && !acc.isAdmin()) { ui.toast(ca.AUDIO_ERR.NOT_ADMIN); return; }
  if (!acc.isLoggedIn()) { ui.toast('投稿するにはログインしてください'); openAccount(); return; }
  if (!ed.title.trim()) { ui.toast('譜面のタイトルを入れてください'); $('ed-title').focus(); return; }
  if (ed.notes.length < 10) { ui.toast('ノーツを10個以上置いてください'); return; }
  if (ed.chartId && !confirm('投稿済みの譜面を更新します。この譜面のランキング記録はリセットされます。よろしいですか?')) return;
  if (isAudio && ed.entry.pending && !confirm(`音声「${ed.entry.title}」(${(ed.entry.fileBytes.byteLength / 1048576).toFixed(1)}MB)を暗号化してアップロードし、譜面を投稿します。投稿した譜面はみんなが遊べます。よろしいですか?`)) return;
  $('ed-post').disabled = true;
  try {
    if (isAudio && ed.entry.pending) {
      // 音声を暗号化して置き、置いたあとのエントリーに切り替える(下書きも移す)
      const pend = ed.entry;
      const aid = await ca.uploadAudio(pend.fileBytes, { title: pend.title, artist: pend.artist, bpm: ed.bpm, offset: ed.offset, duration: pend.duration }, (t) => { $('ed-saved').textContent = t; });
      const e = ca.promote(pend, aid);
      pendings.splice(pendings.indexOf(pend), 1);
      myAudio = null;
      ed.entry = e;
      save('draft:' + pend.id, null);
      renderSongOptions(e);
      ed.metaDirty = false;
    } else if (isAudio && ed.metaDirty) {
      await ca.saveAudioMeta(ed.entry.audioId, { title: ed.entry.title, artist: ed.entry.artist, bpm: ed.bpm, offset: ed.offset });
      ed.metaDirty = false; myAudio = null;
    }
    const id = await api.saveChart({ id: ed.chartId, song: ed.entry.id, title: ed.title.trim(), level: ed.level, notes: ed.notes, gimmicks: engineGimmicks() });
    const wasNew = !ed.chartId;
    ed.chartId = id;
    saveDraft();
    $('ed-post').textContent = '更新して投稿';
    ui.toast(wasNew ? '投稿しました!「みんなの譜面」から遊べます' : '譜面を更新しました');
  } catch (e) {
    if (e.message === 'NOT_OWNER') { ed.chartId = null; saveDraft(); }
    ui.toast(api.CHART_ERR[e.message] || ca.AUDIO_ERR[e.message] || acc.errText(e));
    $('ed-saved').textContent = '';
  } finally {
    $('ed-post').disabled = false;
  }
}

// ---------------------------------------------------------------------------
// キャンバス
// ---------------------------------------------------------------------------
function layout() {
  const cv = $('ed-canvas');
  const W = cv.clientWidth, H = cv.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const ruler = 46, gW = W < 520 ? 74 : 104;
  const laneW = Math.max(36, Math.min(92, (W - ruler - gW - 24) / 4));
  const x0 = ruler + Math.max(8, (W - ruler - gW - 16 - laneW * 4) / 2);
  return { W, H, dpr, ruler, laneW, x0, gx: x0 + laneW * 4 + 10, gW, playY: H * 0.8 };
}
const yOf = (L, t) => L.playY - (t - ed.cur) * ed.zoom;
const tOf = (L, y) => ed.cur + (L.playY - y) / ed.zoom;

function frame() {
  ed.raf = requestAnimationFrame(frame);
  if (ui.current() !== 'editor') return;
  if (ed.playing) {
    const now = playTime();
    if ($('ed-guide').checked) {
      if (ed.notes.some((n) => n.t > ed.lastGuide && n.t <= now)) playTap();
    }
    ed.lastGuide = now;
    ed.cur = now;
  }
  $('ed-pos').value = Math.round((ed.cur / duration()) * 1000);
  draw();
}

export function draw() {
  const L = layout();
  const g = $('ed-canvas').getContext('2d');
  g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  g.fillStyle = '#060918';
  g.fillRect(0, 0, L.W, L.H);
  // レーン
  for (let l = 0; l < 4; l++) {
    g.fillStyle = l % 2 ? 'rgba(20,28,60,0.55)' : 'rgba(14,20,46,0.55)';
    g.fillRect(L.x0 + l * L.laneW, 0, L.laneW, L.H);
  }
  g.fillStyle = 'rgba(196,155,255,0.06)';
  g.fillRect(L.gx, 0, L.gW, L.H);
  // 停止区間はレーンにも薄く色を付ける
  for (const gm of ed.gimmicks) {
    if (gm.type !== 'stop') continue;
    const y1 = yOf(L, gm.t), y2 = yOf(L, gm.t + gm.dur);
    g.fillStyle = 'rgba(196,155,255,0.10)';
    g.fillRect(L.x0, y2, L.laneW * 4, y1 - y2);
  }
  // グリッド
  const tTop = tOf(L, 0), tBot = tOf(L, L.H);
  const b0 = Math.floor(beatOf(Math.max(0, tBot)) * ed.snap), b1 = Math.ceil(beatOf(tTop) * ed.snap);
  g.font = '600 11px "Orbitron", sans-serif';
  g.textAlign = 'right';
  for (let k = b0; k <= b1 && k - b0 < 2000; k++) {
    const t = timeOfBeat(k / ed.snap);
    if (t < 0 || t > duration()) continue;
    const y = yOf(L, t);
    const measure = k % (ed.snap * 4) === 0, beat = k % ed.snap === 0;
    g.strokeStyle = measure ? 'rgba(160,180,255,0.55)' : beat ? 'rgba(130,150,230,0.28)' : 'rgba(110,130,210,0.10)';
    g.lineWidth = measure ? 1.5 : 1;
    g.beginPath(); g.moveTo(L.x0, y); g.lineTo(L.gx + L.gW, y); g.stroke();
    if (measure) { g.fillStyle = 'rgba(170,190,255,0.75)'; g.fillText(String(k / (ed.snap * 4) + 1), L.ruler - 6, y + 4); }
  }
  // 曲の終わり
  const yEnd = yOf(L, duration());
  if (yEnd > 0) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, L.W, yEnd); }
  // ギミック
  g.textAlign = 'left';
  ed.gimmicks.forEach((gm) => {
    const y = yOf(L, gm.t);
    if (y < -40 || (y > L.H + 40 && yOf(L, gm.t + (gm.dur || 0)) > L.H)) return;
    const col = { obj: '#5effb0', stop: '#c49bff', speed: '#ffd25e', hidden: '#ff7ce6', sway: '#9dff4f', shift: '#7dc4ff', judge: '#7dc4ff', flip: '#ff9d5e', spin: '#ff9d5e', yaw: '#ffb45e', pitch: '#ffb45e', zoom: '#ffb45e', shake: '#ff5e7d', flash: '#ffffff', strobe: '#ffffff' }[gm.type] || '#5ef2ff';
    if (gm.dur > 0) {
      const y2 = yOf(L, gm.t + gm.dur);
      g.fillStyle = col + '33';
      g.fillRect(L.gx + 2, y2, L.gW - 4, y - y2);
    }
    g.strokeStyle = col; g.lineWidth = 2;
    g.beginPath(); g.moveTo(L.gx, y); g.lineTo(L.gx + L.gW, y); g.stroke();
    g.fillStyle = col;
    g.font = '700 11px "Noto Sans JP", sans-serif';
    g.fillText(gimmickText(gm), L.gx + 4, y - 4);
  });
  // 歌詞の行の歌い始め(右の列に黄色い線)
  if (lyr.on) {
    g.textAlign = 'left';
    g.font = '700 11px "Noto Sans JP", sans-serif';
    lyr.lines.forEach(([a, , s], i) => {
      const y = yOf(L, a);
      if (y < -20 || y > L.H + 20) return;
      const col = i === lyr.next ? '#ffffff' : '#ffd25e';
      g.strokeStyle = col; g.lineWidth = i === lyr.drag?.i ? 3 : 2;
      g.beginPath(); g.moveTo(L.x0, y); g.lineTo(L.gx + L.gW, y); g.stroke();
      g.fillStyle = col;
      g.save(); g.beginPath(); g.rect(L.gx, y - 16, L.gW, 16); g.clip();
      g.fillText(`${i + 1} ${s}`, L.gx + 3, y - 4);
      g.restore();
    });
  }
  // ノーツ
  // 選択範囲
  const sel = ed.selDrag?.rect || ed.sel;
  if (sel) {
    const ya = yOf(L, sel.t0) + 9, yb = yOf(L, sel.t1) - 9;
    const xa = L.x0 + sel.l0 * L.laneW + 1, xb = L.x0 + (sel.l1 + 1) * L.laneW - 1;
    g.fillStyle = 'rgba(127,249,255,0.08)';
    g.fillRect(xa, yb, xb - xa, ya - yb);
    g.strokeStyle = 'rgba(127,249,255,0.8)'; g.lineWidth = 1.5;
    g.setLineDash([6, 4]); g.strokeRect(xa, yb, xb - xa, ya - yb); g.setLineDash([]);
  }
  const drawNote = (n, ghost, picked) => {
    const x = L.x0 + n.lane * L.laneW + 4, w = L.laneW - 8, y = yOf(L, n.t);
    const c = LANE_COLORS[n.lane];
    if (n.end) {
      const ye = yOf(L, n.end);
      g.fillStyle = c + (ghost ? '44' : '66');
      g.fillRect(x + w * 0.2, ye, w * 0.6, y - ye);
      g.fillStyle = c; g.fillRect(x, ye - 3, w, 6);
    }
    g.globalAlpha = ghost ? 0.6 : 1;
    g.fillStyle = c;
    g.fillRect(x, y - 6, w, 12);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(x + 6, y - 2, w - 12, 4);
    g.globalAlpha = 1;
    if (picked) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x - 2, y - 8, w + 4, 16); }
  };
  for (const n of ed.notes) {
    const y = yOf(L, n.t);
    if (y < -20 && (!n.end || yOf(L, n.end) < -20)) continue;
    if (yOf(L, n.end || n.t) > L.H + 20) continue;
    drawNote(n, false, inSel(n, sel));
  }
  if (ed.placing) drawNote(ed.placing, true);
  // 判定位置(現在位置)
  g.strokeStyle = ed.rec ? '#ff4f6e' : '#7ff9ff';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, L.playY); g.lineTo(L.W, L.playY); g.stroke();
  const b = beatOf(ed.cur);
  g.fillStyle = ed.rec ? '#ff4f6e' : '#7ff9ff';
  g.font = '700 11px "Orbitron", sans-serif';
  g.textAlign = 'left';
  g.fillText(`${fmtMs(ed.cur)}  小節${Math.floor(b / 4) + 1}.${(Math.floor(((b % 4) + 4) % 4) + 1)}`, 6, L.playY + 16);
  if (ed.rec) { g.fillStyle = '#ff4f6e'; g.fillText('● REC', 6, 18); }
  // 下のレーン名
  g.textAlign = 'center';
  g.font = '700 12px "Orbitron", sans-serif';
  ['D', 'F', 'J', 'K'].forEach((k, l) => { g.fillStyle = 'rgba(200,215,255,0.5)'; g.fillText(k, L.x0 + l * L.laneW + L.laneW / 2, L.H - 8); });
  g.fillStyle = lyr.on ? 'rgba(255,210,94,0.8)' : 'rgba(196,155,255,0.6)';
  g.fillText(lyr.on ? '歌詞' : 'ギミック', L.gx + L.gW / 2, L.H - 8);
}
const fmtMs = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

function gimmickText(gm) {
  const beats = (gm.dur || 0) / spb();
  const bs = Math.round(beats * 100) / 100;
  if (gm.type === 'stop') return `停止 ${bs}拍`;
  if (gm.type === 'obj') return `演出 ${SHAPE_NAMES[gm.shape] || ''}${gm.shape === 'text' && gm.text ? `「${gm.text}」` : ''} ${bs}拍${gm.layer === 'front' ? '(前)' : ''}`;
  if (gm.type === 'speed') return `速さ ×${gm.to}${bs ? ` (${bs}拍で)` : ''}`;
  if (gm.type === 'sway') return gm.to > 0 ? `揺れる ×${gm.to}` : '揺れ 止める';
  if (gm.type === 'hidden') return gm.to > 0 ? `消える ${Math.round(gm.to * 100)}%` : '消える 解除';
  if (gm.type === 'shift') return gm.to ? `移動 ${gm.to > 0 ? '右' : '左'} ×${Math.abs(gm.to)}` : '移動 真ん中へ';
  if (gm.type === 'judge') return gm.to ? `判定ライン ${Math.round(gm.to * 100)}%` : '判定ライン 戻す';
  if (gm.type === 'flip') return gm.to ? '上下反転' : '上下反転 戻す';
  if (gm.type === 'spin') return `回転 ${gm.to}°${bs ? ` (${bs}拍で)` : ''}`;
  if (gm.type === 'yaw') return gm.to ? `カメラ ${gm.to > 0 ? '右' : '左'} ${Math.abs(gm.to)}°${bs ? ` (${bs}拍で)` : ''}` : 'カメラ 左右 戻す';
  if (gm.type === 'pitch') return gm.to ? `カメラ ${gm.to > 0 ? '起こす' : '寝かす'} ${Math.abs(gm.to)}°${bs ? ` (${bs}拍で)` : ''}` : 'カメラ 上下 戻す';
  if (gm.type === 'zoom') return gm.to !== 1 ? `ズーム ×${gm.to}${bs ? ` (${bs}拍で)` : ''}` : 'ズーム 戻す';
  if (gm.type === 'shake') return gm.to > 0 ? `画面揺れ ${gm.to}` : '画面揺れ 止める';
  if (gm.type === 'flash') return `フラッシュ ${gm.to}`;
  if (gm.type === 'strobe') return gm.to > 0 ? `点滅 ${gm.to}` : '点滅 止める';
  return gm.to > 0 ? `隠し ${Math.round(gm.to * 100)}%` : '隠し 解除';
}

// --- 操作 ---
const laneAt = (L, x) => Math.max(0, Math.min(3, Math.floor((x - L.x0) / L.laneW)));
function hitNote(L, x, y) {
  const lane = Math.floor((x - L.x0) / L.laneW);
  if (lane < 0 || lane > 3) return -1;
  return ed.notes.findIndex((n) => {
    if (n.lane !== lane) return false;
    const yh = yOf(L, n.t);
    if (Math.abs(y - yh) <= 9) return true;
    return n.end && y < yh && y > yOf(L, n.end) - 4;
  });
}

function onDown(ev) {
  const L = layout();
  const r = ev.currentTarget.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  ev.currentTarget.setPointerCapture(ev.pointerId);
  if (x < L.ruler || (ev.pointerType !== 'mouse' && ev.button === 0 && x < L.x0)) {
    if (ed.playing) stopPlay();
    ed.scrub = { y, cur: ed.cur };
    return;
  }
  if ((ed.tool === 'select' || ev.shiftKey) && x < L.gx - 4) {
    const lane = laneAt(L, x), t = snapT(tOf(L, y));
    ed.selDrag = { x, y, lane, t, id: ev.pointerId, rect: { t0: t, t1: t, l0: lane, l1: lane } };
    return;
  }
  if (lyr.on && x >= L.gx - 4) {
    const i = lyr.lines.findIndex(([a]) => Math.abs(yOf(L, a) - y) < 10);
    if (i >= 0) { if (ed.playing) stopPlay(); lyr.drag = { i, id: ev.pointerId }; lyr.next = i; renderLyr(); }
    return;
  }
  if (x >= L.gx - 4 || ed.tool === 'gimmick') {
    const t = tOf(L, y);
    const idx = ed.gimmicks.findIndex((gm) => Math.abs(yOf(L, gm.t) - y) < 10);
    openGimmick(idx >= 0 ? idx : null, snapT(t), ev.clientX, ev.clientY);
    return;
  }
  const lane = Math.floor((x - L.x0) / L.laneW);
  const t = snapT(tOf(L, y));
  // クリック位置に描かれているノーツ、またはスナップ先に既にあるノーツは消す
  let hit = hitNote(L, x, y);
  if (hit < 0) hit = ed.notes.findIndex((n) => n.lane === lane && Math.abs(n.t - t) < 0.001);
  if (hit >= 0) { pushUndo(); ed.notes.splice(hit, 1); changed(); return; }
  if (ev.button === 2) return;
  if (lane < 0 || lane > 3) return;
  if (t > duration()) return;
  ed.placing = { t, lane, id: ev.pointerId };
}
function onMove(ev) {
  const L = layout();
  const r = ev.currentTarget.getBoundingClientRect();
  const y = ev.clientY - r.top;
  if (ed.scrub) { ed.cur = clampT(ed.scrub.cur + (y - ed.scrub.y) / ed.zoom); return; }
  if (lyr.drag && ev.pointerId === lyr.drag.id) {
    // 前後の行を追い越さない範囲で動かす
    const i = lyr.drag.i, lo = (lyr.lines[i - 1]?.[0] ?? -1) + 0.05, hi = (lyr.lines[i + 1]?.[0] ?? duration() + 1) - 0.05;
    lyr.lines[i][0] = Math.round(Math.max(0, lo, Math.min(hi, tOf(L, y))) * 100) / 100;
    return;
  }
  const sd = ed.selDrag;
  if (sd && ev.pointerId === sd.id) {
    const lane = laneAt(L, ev.clientX - r.left), t = snapT(tOf(L, y));
    sd.moved = sd.moved || Math.hypot(ev.clientX - r.left - sd.x, y - sd.y) > 5;
    sd.rect = { t0: Math.min(sd.t, t), t1: Math.max(sd.t, t), l0: Math.min(sd.lane, lane), l1: Math.max(sd.lane, lane) };
    return;
  }
  if (!ed.placing || ev.pointerId !== ed.placing.id) return;
  const e = snapT(tOf(L, y));
  if (e >= ed.placing.t + stepT() * 0.99) ed.placing.end = Math.min(e, duration()); else delete ed.placing.end;
}
function onUp(ev) {
  if (ed.scrub) { ed.scrub = null; return; }
  if (lyr.drag && ev.pointerId === lyr.drag.id) { lyr.drag = null; lyrChanged(); return; }
  const sd = ed.selDrag;
  if (sd && ev.pointerId === sd.id) {
    ed.selDrag = null;
    if (sd.moved) {
      ed.sel = sd.rect;
    } else {
      // ドラッグせずにクリック: そこのノーツ1つを選ぶ。何もなければ選択を外す
      const L = layout(), i = hitNote(L, sd.x, sd.y);
      ed.sel = i >= 0 ? { t0: ed.notes[i].t, t1: ed.notes[i].t, l0: ed.notes[i].lane, l1: ed.notes[i].lane } : null;
    }
    if (ed.sel && !selNotes().length) ed.sel = null;
    syncSel();
    return;
  }
  const p = ed.placing;
  if (!p || ev.pointerId !== p.id) return;
  ed.placing = null;
  pushUndo();
  ed.notes = ed.notes.filter((n) => !(n.lane === p.lane && Math.abs(n.t - p.t) < 0.001));
  const n = { t: p.t, lane: p.lane };
  if (p.end) n.end = p.end;
  ed.notes.push(n);
  changed();
}

// --- ギミック編集パネル ---
function openGimmick(index, t, cx, cy) {
  const gm = index != null ? ed.gimmicks[index] : { t, type: 'stop', dur: spb(), to: 0.5 };
  ed.gEdit = { index, t: gm.t };
  $('gp-type').value = gm.type;
  $('gp-dur').value = Math.round(((gm.dur || 0) / spb()) * 100) / 100;
  $('gp-to').value = gm.type === 'cover' || gm.type === 'hidden' || gm.type === 'judge' ? Math.round((gm.to ?? 0.4) * 100) : gm.to ?? 1; // 割合の種類は%で見せる
  $('gp-title').textContent = `${fmtMs(gm.t)} のギミック`;
  $('gp-del').hidden = index == null;
  if (gm.type === 'obj') fillObjForm(gm);
  syncGimmickForm(true);
  const pop = $('ed-gpop');
  pop.hidden = false;
  const r = pop.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, cx - r.width / 2)) + 'px';
  pop.style.top = Math.max(8, Math.min(window.innerHeight - r.height - 8, cy - r.height - 12)) + 'px';
}
function syncGimmickForm(keep) {
  const type = $('gp-type').value;
  const isObj = type === 'obj';
  $('gp-obj').hidden = !isObj;
  $('ed-gpop').classList.toggle('obj', isObj);
  if (isObj && keep !== true) { fillObjForm(null); $('gp-dur').value = 4; }
  if (isObj) startObjPreview(); else stopObjPreview();
  $('gp-to-row').hidden = type === 'stop' || isObj;
  $('gp-dur-row').hidden = type === 'flash'; // フラッシュは一瞬なので長さはない
  $('gp-dur-label').textContent = type === 'stop' ? '止まる長さ(拍)' : isObj ? '出ている長さ(拍)' : '変化にかける拍(0で一瞬)';
  $('gp-to-label').textContent = {
    speed: '速さの倍率(0.1〜4)', sway: '揺れ幅(レーン幅の倍率・0〜1.5。0で止まる)', hidden: '消える範囲(%・0で解除)',
    shift: 'ずらす量(レーン幅の倍率・-2〜2。0で真ん中)', judge: '判定ラインの高さ(画面の%・-40〜10。マイナスで上へ。0で元の位置)',
    flip: '1 で逆さま、0 で元に戻る', spin: '角度(-1440〜1440。360 で1回転して元どおり)',
    yaw: '角度(-60〜60。プラスで右、マイナスで左。0で戻る)', pitch: '角度(-45〜80。プラスで起き上がる、マイナスで寝る。0で戻る)', zoom: '倍率(0.5〜2。1で元どおり)', shake: '揺れの強さ(0〜1。0で止まる)',
    flash: '光る強さ(0〜1)', strobe: '点滅の強さ(0〜1。0で止まる)',
  }[type] || '隠す割合(%・0で解除)';
  if (keep !== true) {
    if (type === 'speed') { $('gp-to').value = 0.5; $('gp-dur').value = 0; }
    if (type === 'cover') { $('gp-to').value = 40; $('gp-dur').value = 1; }
    if (type === 'stop') $('gp-dur').value = 1;
    if (type === 'hidden') { $('gp-to').value = 35; $('gp-dur').value = 1; }
    if (type === 'sway') { $('gp-to').value = 0.6; $('gp-dur').value = 2; }
    if (type === 'shift') { $('gp-to').value = -1.2; $('gp-dur').value = 4; }
    if (type === 'judge') { $('gp-to').value = -20; $('gp-dur').value = 4; }
    if (type === 'flip') { $('gp-to').value = 1; $('gp-dur').value = 2; }
    if (type === 'spin') { $('gp-to').value = 360; $('gp-dur').value = 8; }
    if (type === 'yaw') { $('gp-to').value = 25; $('gp-dur').value = 4; }
    if (type === 'pitch') { $('gp-to').value = 35; $('gp-dur').value = 4; }
    if (type === 'zoom') { $('gp-to').value = 1.3; $('gp-dur').value = 2; }
    if (type === 'shake') { $('gp-to').value = 0.5; $('gp-dur').value = 1; }
    if (type === 'flash') { $('gp-to').value = 0.8; $('gp-dur').value = 0; }
    if (type === 'strobe') { $('gp-to').value = 0.6; $('gp-dur').value = 0; }
  }
  $('gp-help').textContent = {
    stop: '音楽は進んだまま、ノーツの流れだけが止まります。',
    speed: 'ここから流れる速さが変わります(1が普通)。',
    cover: 'レーンの奥側を隠して、ノーツが手前で現れるようにします。',
    hidden: '判定ラインの手前でノーツが消えるようにします。タイミングは覚えて叩きます。',
    sway: 'レーン全体が左右にゆらゆら揺れます(4拍で1往復)。',
    shift: 'レーン全体が横へ動きます。0 に戻すギミックも置いてください。',
    judge: '判定ラインの高さが変わります。0 に戻すギミックも置いてください。',
    flip: '画面が上下にひっくり返ります(ノーツが下から上へ流れます)。',
    spin: '画面が回ります。値は次のギミックまで残るので、元に戻すときは 360 の倍数にします。',
    yaw: 'カメラが左右を向き、レーンの奥が横へ曲がって見えます。0 に戻すギミックも置いてください。',
    pitch: 'カメラが上下に傾き、レーンが起き上がったり寝たりします。0 に戻すギミックも置いてください。',
    zoom: '判定ラインの真ん中を中心に、寄ったり引いたりします。1 に戻すギミックも置いてください。',
    shake: '画面がガタガタ揺れます。0 で止めます。設定で「揺れを減らす」にしている人には出ません。',
    flash: 'その瞬間、画面が白く光ります。設定で「点滅を減らす」にしている人には出ません。',
    strobe: '拍ごとに画面が光ります(1秒に3回まで)。0 で止めます。設定で「点滅を減らす」にしている人には出ません。',
    obj: '図形・文字・画像を出して動かします。「出たとき」から「消えるとき」へ動きます。横・縦は画面の%(50 が真ん中)、大きさは画面の短い辺の%。「ノーツの前」は少し透けます。',
  }[type];
}
function applyGimmick() {
  const type = $('gp-type').value;
  const dur = Math.max(0, +$('gp-dur').value || 0) * spb();
  let to = +$('gp-to').value;
  if (type === 'speed') to = Math.max(0.1, Math.min(4, to || 1));
  if (type === 'cover') to = Math.max(0, Math.min(0.8, (to || 0) / 100));
  if (type === 'hidden') to = Math.max(0, Math.min(0.6, (to || 0) / 100));
  if (type === 'sway') to = Math.max(0, Math.min(1.5, to || 0));
  if (type === 'shift') to = Math.max(-2, Math.min(2, to || 0));
  if (type === 'judge') to = Math.max(-0.4, Math.min(0.1, (to || 0) / 100));
  if (type === 'flip') to = to >= 0.5 ? 1 : 0;
  if (type === 'spin') to = Math.max(-1440, Math.min(1440, to || 0));
  if (type === 'yaw') to = Math.max(-60, Math.min(60, to || 0));
  if (type === 'pitch') to = Math.max(-45, Math.min(80, to || 0));
  if (type === 'zoom') to = Math.max(0.5, Math.min(2, to || 1));
  if (type === 'shake' || type === 'flash' || type === 'strobe') to = Math.max(0, Math.min(1, to || 0));
  if (type === 'stop' && dur <= 0) { ui.toast('止まる長さを入れてください'); return; }
  let gm;
  if (type === 'obj') {
    gm = readObjForm(ed.gEdit.t, Math.max(spb() / 4, dur));
    if (gm.shape === 'image' && !gm.src) { ui.toast('画像を選んでください'); return; }
  } else gm = { t: ed.gEdit.t, type, dur: type === 'flash' ? 0 : dur, to: type === 'stop' ? 0 : to };
  pushUndo();
  if (ed.gEdit.index != null) ed.gimmicks[ed.gEdit.index] = gm; else ed.gimmicks.push(gm);
  ed.gimmicks.sort((a, b) => a.t - b.t);
  changed(false);
  closeGimmick();
}
function closeGimmick() { $('ed-gpop').hidden = true; ed.gEdit = null; stopObjPreview(); }

// --- 演出(図形・文字・画像)の入力欄 ---
const OBJ_KEYS = ['x', 'y', 's', 'r', 'a'];
const OBJ_SCALE = { x: 100, y: 100, s: 100, r: 1, a: 100 }; // 入力欄は%(回転は度)
let objSrc = null, objPrevRaf = 0;
function initObjForm() {
  if (!$('gp-o-shape')) return; // 古いページ(作り直す前の HTML)では演出の欄がない
  $('gp-o-shape').innerHTML = SHAPES.map((k) => `<option value="${k}">${SHAPE_NAMES[k]}${k === 'image' ? '(管理者)' : ''}</option>`).join('');
  $('gp-o-ease').innerHTML = Object.entries(EASES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('gp-o-shape').addEventListener('change', syncObjRows);
  $('gp-o-img').addEventListener('click', pickObjImage);
}
function syncObjRows() {
  const sh = $('gp-o-shape').value;
  $('gp-o-text-row').hidden = sh !== 'text';
  $('gp-o-img-row').hidden = sh !== 'image';
  $('gp-o-img').textContent = objSrc ? '選び直す…' : '選ぶ…';
}
function fillObjForm(gm) {
  const g = gm || { shape: 'circle', layer: 'back', color: '#5ef2ff', ease: 'inout', from: { x: 0.3, y: 0.4, s: 0.2, r: 0, a: 1 }, to: { x: 0.7, y: 0.4, s: 0.3, r: 0, a: 0 } };
  $('gp-o-shape').value = g.shape;
  $('gp-o-layer').value = g.layer === 'front' ? 'front' : 'back';
  $('gp-o-color').value = /^#[0-9a-fA-F]{6}$/.test(g.color || '') ? g.color : '#5ef2ff';
  $('gp-o-ease').value = EASES[g.ease] ? g.ease : 'linear';
  $('gp-o-text').value = g.text ?? 'LiDAR';
  const from = { x: 0.5, y: 0.5, s: 0.2, r: 0, a: 1, ...g.from }, to = { ...from, ...g.to };
  for (const k of OBJ_KEYS) {
    $(`gp-o-${k}0`).value = Math.round(from[k] * OBJ_SCALE[k]);
    $(`gp-o-${k}1`).value = Math.round(to[k] * OBJ_SCALE[k]);
  }
  $('gp-o-pulse').value = Math.round((g.pulse || 0) * 100);
  $('gp-o-spin').value = g.spin || 0;
  $('gp-o-line').checked = g.fill === false;
  $('gp-o-add').checked = !!g.add;
  objSrc = g.src || null;
  if (ed.gEdit) ed.gEdit.keys = g.keys || null; // 曲ファイルから来た途中の形はそのまま残す
  syncObjRows();
}
function readObjForm(t, dur) {
  const shape = $('gp-o-shape').value;
  const p = (i) => Object.fromEntries(OBJ_KEYS.map((k) => [k, (+$(`gp-o-${k}${i}`).value || 0) / OBJ_SCALE[k]]));
  const gm = { t, type: 'obj', dur, shape, layer: $('gp-o-layer').value, color: $('gp-o-color').value, ease: $('gp-o-ease').value, from: p(0), to: p(1) };
  const pulse = Math.max(0, Math.min(100, +$('gp-o-pulse').value || 0)) / 100;
  const spin = Math.max(-1440, Math.min(1440, +$('gp-o-spin').value || 0));
  if (pulse) gm.pulse = pulse;
  if (spin) gm.spin = spin;
  if ($('gp-o-line').checked) gm.fill = false;
  if ($('gp-o-add').checked) gm.add = true;
  if (shape === 'text') gm.text = $('gp-o-text').value.slice(0, 40);
  if (shape === 'image' && objSrc) gm.src = objSrc;
  if (ed.gEdit?.keys?.length) {
    const ks = ed.gEdit.keys.filter((k) => k.t > t && k.t < t + dur);
    if (ks.length) gm.keys = ks;
  }
  return gm;
}
// 画像は管理者だけ。512px までに縮めて WebP の data URL にする(譜面と一緒に保存する)
function pickObjImage() {
  if (!acc.isAdmin()) { ui.toast('画像を使えるのは管理者だけです'); return; }
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
  inp.onchange = async () => {
    const f = inp.files?.[0];
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      let url = c.toDataURL('image/webp', 0.85);
      if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
      if (url.length > 400000) { ui.toast('画像が大きすぎます(縮めても 300KB をこえました)'); return; }
      objSrc = url;
      syncObjRows();
    } catch { ui.toast('画像を読み込めませんでした'); }
  };
  inp.click();
}
// 入力中の演出を小さな画面でくり返し見せる
function startObjPreview() {
  if (objPrevRaf) return;
  const t0 = performance.now();
  const loop = () => {
    objPrevRaf = requestAnimationFrame(loop);
    if ($('ed-gpop').hidden || $('gp-type').value !== 'obj') return;
    const cv = $('gp-o-prev'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const dur = Math.max(spb() / 4, (+$('gp-dur').value || 1) * spb());
    const gm = readObjForm(0, dur);
    if (gm.shape === 'image' && !gm.src) gm.shape = 'rect';
    delete gm.keys;
    const sb = buildStoryboard([gm], ed.bpm);
    const t = ((performance.now() - t0) / 1000) % (dur + 0.6);
    g.fillStyle = '#060918';
    g.fillRect(0, 0, W, H);
    if (sb) drawStoryboard(g, sb, t, W, H, 'back');
    // レーンの目安
    const lw = W * 0.09, x0 = W / 2 - lw * 2;
    for (let l = 0; l < 4; l++) { g.fillStyle = l % 2 ? 'rgba(20,28,60,0.7)' : 'rgba(14,20,46,0.7)'; g.fillRect(x0 + l * lw, 0, lw, H); }
    g.fillStyle = 'rgba(94,242,255,0.8)';
    g.fillRect(x0, H * 0.82, lw * 4, 2);
    if (sb) drawStoryboard(g, sb, t, W, H, 'front');
  };
  loop();
}
function stopObjPreview() { cancelAnimationFrame(objPrevRaf); objPrevRaf = 0; }

// --- キーボード(main.js から呼ばれる) ---
export function makerKeydown(ev) {
  const st = ui.current();
  if (st === 'charts') { if (ev.key === 'Escape') ui.back(); return; }
  const tag = ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (ev.key === 'Escape') ev.target.blur(); return; }
  if (!$('ed-gpop').hidden) { if (ev.key === 'Escape') closeGimmick(); if (ev.key === 'Enter') applyGimmick(); return; }
  const mod = ev.ctrlKey || ev.metaKey, kc = ev.key.toLowerCase();
  if (mod && !ev.shiftKey && 'acxv'.includes(kc) && kc.length === 1) {
    ev.preventDefault();
    if (kc === 'a') selectAll(); else if (kc === 'c') copySel(); else if (kc === 'x') cutSel(); else paste();
    return;
  }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && ed.sel) { ev.preventDefault(); deleteSel(); return; }
  if (ev.key === 'Escape' && ed.sel && !ed.playing) { ed.sel = null; syncSel(); return; }
  const lane = mod ? -1 : laneOf(ev.code);
  if (lane >= 0) {
    ev.preventDefault();
    if (ev.repeat) return;
    if (ed.rec && ed.playing) { recPress(lane, ev); return; }
    // 停止中: 今の位置にノーツを置く/消す
    const t = snapT(ed.cur);
    const i = ed.notes.findIndex((n) => n.lane === lane && Math.abs(n.t - t) < 0.001);
    pushUndo();
    if (i >= 0) ed.notes.splice(i, 1); else ed.notes.push({ t, lane });
    changed();
    return;
  }
  const k = ev.key;
  if (lyr.on && k === 'Enter') { ev.preventDefault(); stampLyr(); return; }
  if (k === ' ') { ev.preventDefault(); togglePlay(); }
  else if (k === 'r' || k === 'R') toggleRec();
  else if (k === 't' || k === 'T') testPlay();
  else if ((ev.ctrlKey || ev.metaKey) && (k === 'z' || k === 'Z')) { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); }
  else if ((ev.ctrlKey || ev.metaKey) && (k === 'y' || k === 'Y')) { ev.preventDefault(); redo(); }
  else if (k === 'ArrowUp' || k === 'ArrowDown') { ev.preventDefault(); if (ed.playing) stopPlay(); ed.cur = clampT(snapT(ed.cur) + (k === 'ArrowUp' ? 1 : -1) * stepT()); }
  else if (k === 'PageUp' || k === 'PageDown') { ev.preventDefault(); if (ed.playing) stopPlay(); ed.cur = clampT(ed.cur + (k === 'PageUp' ? 4 : -4) * spb()); }
  else if (k === 'Home') { if (ed.playing) stopPlay(); ed.cur = 0; }
  else if (k === 'Escape') { if (ed.playing) stopPlay(); else closeEditor(); }
}

// ---------------------------------------------------------------------------
// みんなの譜面
// ---------------------------------------------------------------------------
export function openCharts() {
  ui.show('charts');
  const sel = $('charts-song');
  const keep = sel.value;
  sel.innerHTML = '<option value="">すべての曲</option>' + ui.entries.filter((e) => !e.local).map((e) => `<option value="${e.id}">${ui.esc(e.title)}</option>`).join('');
  sel.value = keep || '';
  loadCharts();
}

let chartRows = [];
// 譜面の曲を探す('a:<id>' は自分で選んだ音声)
async function songEntry(song) {
  if (song.startsWith('a:')) return ca.audioEntry(song.slice(2));
  return ui.entries.find((e) => e.id === song && !e.local) || null;
}
async function loadCharts() {
  const list = $('chart-list');
  list.innerHTML = '<li class="list-empty">読み込み中…</li>';
  const sort = $('charts-sort').value;
  if (sort === 'mine' && !acc.isLoggedIn()) { list.innerHTML = '<li class="list-empty">自分の譜面を見るにはログインしてください</li>'; return; }
  try {
    [chartRows] = await Promise.all([api.listCharts({ song: $('charts-song').value, sort, q: $('charts-q').value.trim() }), loadFeatured()]);
    renderCharts();
  } catch (e) {
    console.error(e);
    list.innerHTML = '<li class="list-empty">読み込めませんでした</li>';
  }
}

function renderCharts() {
  renderFeatured();
  const list = $('chart-list');
  if (!chartRows.length) {
    list.innerHTML = '<li class="list-empty">まだ譜面がありません。「＋ 譜面を作る」から最初の1つを作ってみよう</li>';
    return;
  }
  // 自分で選んだ音声の曲は、曲名からジャケットを作る
  const ent = (c) => ui.entries.find((e) => e.id === c.song) || (c.song.startsWith('a:') ? { id: c.song, title: c.song_title || '?', genre: 'UPLOAD', color: '#c58bff', bpm: 120 } : null);
  const songTitle = (c) => ent(c)?.title || c.song;
  const color = (c) => ent(c)?.color || '#5ef2ff';
  list.innerHTML = chartRows.map((c) => chartRowHtml(c)).join('');
}
// 譜面の1行(みんなの譜面の一覧と、今週のおすすめの欄で使う)
function chartRowHtml(c) {
  const ent = (x) => ui.entries.find((e) => e.id === x.song) || (x.song.startsWith('a:') ? { id: x.song, title: x.song_title || '?', genre: 'UPLOAD', color: '#c58bff', bpm: 120 } : null);
  const songTitle = (x) => ent(x)?.title || x.song;
  const color = (x) => ent(x)?.color || '#5ef2ff';
  return `<li class="chart-row" data-id="${c.id}" style="--c:${color(c)}">
    ${(() => { const e = ent(c); return e ? jacketImg(e, 96, 'cr-jacket') : ''; })()}
    <div class="cr-lv"><small>Lv</small>${c.level}</div>
    <div class="cr-main">
      <div class="cr-title">${c.featured ? '<span class="cr-feat">★ おすすめ</span>' : ''}${ui.esc(c.title)}</div>
      <div class="cr-sub">${ui.esc(songTitle(c))} ・ by ${ui.esc(c.author)} ・ ${c.note_count} ノーツ ・ ▶ ${c.plays}</div>
    </div>
    <div class="cr-actions">
      <button class="btn-glow cr-play" data-act="play">▶ プレイ</button>
      <button class="cr-btn ${c.liked ? 'liked' : ''}" data-act="like" aria-label="いいね">♥ ${c.likes}</button>
      <button class="cr-btn" data-act="rank">ランキング</button>
      ${c.mine ? '<button class="cr-btn" data-act="edit">編集</button><button class="cr-btn danger" data-act="del">削除</button>' : ''}
      ${acc.isAdmin() ? `<button class="cr-btn" data-act="feature" title="今週のおすすめ譜面にする/やめる(管理者)">${c.featured ? '★ おすすめをやめる' : '☆ おすすめにする'}</button>` : ''}
    </div>
    <ol class="rank-list cr-rank" hidden></ol>
  </li>`;
}
// 今週のおすすめ譜面(管理者が選んだもの。選んでから14日)
let featuredRows = [];
async function loadFeatured() { featuredRows = await api.featuredCharts(); renderFeatured(); return featuredRows; }
function renderFeatured() {
  const box = $('chart-featured');
  box.hidden = !featuredRows.length;
  $('chart-featured-list').innerHTML = featuredRows.map((c) => chartRowHtml({ ...c, featured: true })).join('');
}
export async function homeFeatured() {
  const rows = await loadFeatured();
  $('home-charts-sub').textContent = rows.length ? `★ 今週のおすすめ: ${rows[0].title}` : '投稿された譜面を遊ぶ';
}

async function onChartAction(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const li = b.closest('.chart-row');
  const id = li.dataset.id;
  const row = chartRows.find((c) => c.id === id) || featuredRows.find((c) => c.id === id);
  const act = b.dataset.act;
  try {
    if (act === 'play') {
      b.disabled = true;
      const c = await api.getChart(id);
      const entry = await songEntry(c.song).catch(() => null);
      if (!entry) { ui.toast('この曲が見つかりません'); return; }
      api.countPlay(id);
      ui.play(entry, {
        kind: 'custom', notes: c.notes, scroll: buildScroll(c.gimmicks, entry.bpm), title: c.title, level: c.level, chartId: id,
        onExit: () => openCharts(),
      });
    } else if (act === 'like') {
      if (!acc.isLoggedIn()) { ui.toast('いいねするにはログインしてください'); openAccount(); return; }
      const r = await api.likeChart(id);
      row.liked = r.liked; row.likes = r.likes;
      b.classList.toggle('liked', r.liked);
      b.textContent = `♥ ${r.likes}`;
    } else if (act === 'rank') {
      const ol = li.querySelector('.cr-rank');
      ol.hidden = !ol.hidden;
      if (!ol.hidden) {
        ol.innerHTML = '<li class="empty">読み込み中…</li>';
        ol.innerHTML = ui.rankRows(await api.fetchChartRanking(id, ui.myRankId(), 10));
      }
    } else if (act === 'edit') {
      const c = await api.getChart(id);
      const entry = await songEntry(c.song).catch(() => null);
      if (entry?.uploaded) { b.textContent = '音声を準備中…'; await ca.prepareForEditor(entry); b.textContent = '編集'; }
      if (entry) openEditor(entry, { chart: c });
    } else if (act === 'feature') {
      const on = !(row?.featured || featuredRows.some((c) => c.id === id));
      await api.featureChart(id, on);
      ui.toast(on ? '今週のおすすめ譜面にしました' : 'おすすめをやめました');
      loadCharts();
    } else if (act === 'del') {
      if (!confirm(`「${row.title}」を削除しますか?(元に戻せません)`)) return;
      await api.deleteChart(id);
      ui.toast('削除しました');
      loadCharts();
    }
  } catch (e) {
    console.error(e);
    ui.toast(api.CHART_ERR[e.message] || acc.errText(e));
  } finally {
    b.disabled = false;
  }
}

// デバッグ・検証用(読み取りのみ)
export const editorDebug = () => ({ notes: ed.notes, sel: ed.sel, clip: ed.clip, cur: ed.cur, recBias: ed.recBias, recFix: ed.recFix, playing: ed.playing, rec: ed.rec, now: ed.playing ? playTime() : ed.cur, onsets: ed.entry?.onsets });
