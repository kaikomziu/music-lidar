// ゲーム本体: 判定・スコア・3D風レーン描画・LiDAR演出
import { getCtx, bgmOut, bgmOutFor, nowAudio, playTap } from './audio.js';
import { NO_SCROLL } from './gimmick.js';
import { drawStoryboard } from './storyboard.js';
import { createGachaSfx } from './gacha-sfx.js';
import { noteColors, lineColors, hitKind, drawPart, partColor } from './skins.js';

export const LANE_COLORS = ['#5ef2ff', '#ff4fd8', '#ff4fd8', '#5ef2ff'];
// 色覚に配慮した配色: 外側は青、内側はオレンジ(赤と緑の見分けに頼らない。明るさにも差をつける)
const CVD_COLORS = ['#3d9dff', '#ffb000', '#ffb000', '#3d9dff'];
// ノーツの大きさ(奥行きの厚み・横の余白)
const NOTE_SIZE = { small: [0.4, 0.09], normal: [0.55, 0.05], large: [0.8, 0.02] };
// 初期のキー配置 [メイン, 連打用の2つ目]。2つ目は2本の指で交互に押して速い連打をするためのキー
// 設定の「キー配置」で変えられる(keyconfig.js が setKeymap で差し替える)
export const DEFAULT_KEYS = [['KeyD', 'KeyS'], ['KeyF', 'KeyG'], ['KeyJ', 'KeyH'], ['KeyK', 'KeyL']];
let KEYMAP = DEFAULT_KEYS;
export function setKeymap(km) { KEYMAP = km; }
export const laneOf = (code) => (code ? KEYMAP.findIndex((k) => k[0] === code || k[1] === code) : -1);
// KeyboardEvent.code を画面に出す短い名前にする
const KEY_NAME = {
  Space: 'SPC', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Backquote: '`', IntlRo: '\\', IntlYen: '¥', Enter: 'ENTER', Backspace: 'BS', CapsLock: 'CAPS',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'LSHIFT', ShiftRight: 'RSHIFT',
  ControlLeft: 'LCTRL', ControlRight: 'RCTRL', AltLeft: 'LALT', AltRight: 'RALT',
  Convert: '変換', NonConvert: '無変換', KanaMode: 'かな', Lang1: 'かな', Lang2: '英数',
};
export function keyLabel(code) {
  if (!code) return '';
  if (KEY_NAME[code]) return KEY_NAME[code];
  let m = code.match(/^(?:Key|Digit)(.)$/);
  if (m) return m[1];
  m = code.match(/^Numpad(.+)$/);
  if (m) return 'N' + ({ Decimal: '.', Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Enter: '⏎' }[m[1]] || m[1]);
  return code.slice(0, 6).toUpperCase();
}
// いまのメインキーの名前(説明文用)。例: 'D・F・J・K'
export const keyNames = (sep = '・') => KEYMAP.map((k) => keyLabel(k[0])).join(sep);
export const altKeyNames = (sep = '・') => KEYMAP.map((k) => keyLabel(k[1])).filter(Boolean).join(sep);

const W_PERFECT = 0.045, W_GREAT = 0.09, W_GOOD = 0.135;
const SCORE_W = { PERFECT: 1, GREAT: 0.75, GOOD: 0.4, MISS: 0 };
const ACC_W = { PERFECT: 1, GREAT: 0.7, GOOD: 0.3, MISS: 0 };
const JUDGE_COLOR = { PERFECT: '#7ff9ff', GREAT: '#ff7ce6', GOOD: '#b6ff7a', MISS: '#ff5a6e' };

const Z_J = 10, Z_FAR = 34;

export const IS_TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

// 演出の強さ (settings.fx): 0=オフ 1=控えめ 2=派手
export const FX_LEVELS = ['オフ', '控えめ', '派手'];
const FX = [
  { cloud: 0.18, pulse: 0, laser: 0, scan: 0, parts: 0, glow: 0, judgeGlow: 0 },
  { cloud: 0.4, pulse: 0.25, laser: 0.3, scan: 0.35, parts: 4, glow: 4, judgeGlow: 6 },
  { cloud: 1, pulse: 1, laser: 1, scan: 1, parts: 14, glow: 14, judgeGlow: 18 },
];

export function rankOf(score) {
  if (score >= 1000000) return 'MAX';
  if (score >= 975000) return 'S+';
  if (score >= 950000) return 'S';
  if (score >= 900000) return 'AA';
  if (score >= 850000) return 'A';
  if (score >= 750000) return 'B';
  if (score >= 600000) return 'C';
  return 'D';
}

export function visibleTime(hs) { return (Z_FAR - Z_J) / (hs * 4.4); }

// ---------------------------------------------------------------------------
// 背景の点群 (選曲画面とゲーム中で共通)
// ---------------------------------------------------------------------------
const CLOUD_L = 140;
export class PointCloud {
  constructor() {
    const pts = [];
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // 地形
    for (let i = 0; i < 1500; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const x = side * (3.5 + Math.pow(r(), 1.4) * 34);
      const z = r() * CLOUD_L;
      const y = Math.max(0, (Math.abs(x) - 4) * 0.18) * (0.6 + 0.6 * Math.sin(z * 0.11 + x * 0.21)) + r() * 0.2;
      pts.push({ x, y, z, h: 0 });
    }
    // 床のグリッド
    for (let i = 0; i < 260; i++) pts.push({ x: (r() - 0.5) * 7, y: 0, z: r() * CLOUD_L, h: 0 });
    // ビル(箱の輪郭)
    for (let b = 0; b < 46; b++) {
      const side = r() < 0.5 ? -1 : 1;
      const bx = side * (7 + r() * 26), bz = r() * CLOUD_L, w = 1 + r() * 2.5, d = 1 + r() * 3, hh = 3 + r() * 16;
      const n = Math.floor(18 + hh * 4);
      for (let i = 0; i < n; i++) {
        const e = Math.floor(r() * 4);
        const px = bx + (e & 1 ? w : 0) * (r() < 0.7 ? 1 : r());
        const pz = bz + (e & 2 ? d : 0) * (r() < 0.7 ? 1 : r());
        pts.push({ x: px, y: r() * hh, z: pz, h: 1 });
      }
      for (let i = 0; i < 10; i++) pts.push({ x: bx + r() * w, y: hh, z: bz + r() * d, h: 1 });
    }
    this.pts = pts;
  }

  // t: 秒, bpm, energy: 0..1(拍の脈動), amount: 0..1(全体の明るさ。演出設定)
  draw(g, W, H, t, bpm, energy = 0.5, color = '#5ef2ff', amount = 1) {
    if (amount <= 0) return;
    const step = IS_TOUCH || W < 700 ? 2 : 1;
    const spb = 60 / bpm;
    const beatPh = ((t / spb) % 1 + 1) % 1;
    const pulse = Math.exp(-beatPh * 5) * energy;
    const travel = t * (bpm / 60) * 2.2;
    const horizon = H * 0.4, F = H * 0.95, camH = 2.6, cx = W / 2;
    const barPh = ((t / (spb * 4)) % 1 + 1) % 1;
    const scanZ = 2 + barPh * 70;
    const sway = Math.sin(t * 0.13) * 0.8;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.pts.length; i += step) {
      const p = this.pts[i];
      let z = (p.z - travel) % CLOUD_L;
      if (z < 0) z += CLOUD_L;
      z += 1.5;
      const sx = cx + (F * (p.x + sway)) / z;
      const sy = horizon + (F * (camH - p.y)) / z;
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
      const fade = Math.min(1, (CLOUD_L - z) / 40) * Math.min(1, z / 4);
      const scan = Math.max(0, 1 - Math.abs(z - scanZ) / 2.6);
      const a = (0.28 + pulse * 0.45 + scan * 0.9) * fade * amount;
      if (a < 0.02) continue;
      const sz = Math.max(1, Math.min(3.4, 30 / z)) * (1 + scan * 0.6);
      g.globalAlpha = Math.min(1, a);
      g.fillStyle = scan > 0.2 ? '#e8ffff' : p.h ? color : '#5f7cff';
      g.fillRect(sx - sz / 2, sy - sz / 2, sz, sz);
    }
    g.restore();
  }
}

// ---------------------------------------------------------------------------
// 原稿用紙の字幕・名札の手書き風フォント(Zen Kurenaido。Google Fonts)。使う曲を遊ぶときだけ読み込む。
// 読み込みが終わるまではふつうのフォントで描く(キャンバスは自分ではフォントを読み込まないので、使う字を指定して先に読む)
const isBgLine = (s) => /^背景[:：]/.test(String(s));
export const HAND_FONT = '"Zen Kurenaido", "Noto Sans JP", sans-serif';
function loadHandFont(text) {
  try {
    if (!document.getElementById('hand-font')) {
      const l = document.createElement('link');
      l.id = 'hand-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Zen+Kurenaido&display=swap';
      l.onload = () => document.fonts.load('400 40px "Zen Kurenaido"', text || 'あ').catch(() => {});
      document.head.appendChild(l);
    } else document.fonts.load('400 40px "Zen Kurenaido"', text || 'あ').catch(() => {});
  } catch { /* フォントが読めなくても、ふつうのフォントで出す */ }
}

export class Game {
  constructor(canvas, { buffer, notes, settings, bpm, title, diff, color, cloud, onEnd, team, scroll, offset, jacket, label, rivals, captions, life, mv, opts, ghost, lyrics, lyricStyle, nameTag, practice, replay }) {
    // 段位道場の体力 { start, miss, good, great, perfect }(%)
    this.lifeOpt = life || null;
    this.life = life ? life.start : 100;
    this.failed = false;
    this.captions = captions || null; // チュートリアル: [{ t, until, text, sub }]
    this.lyrics = lyrics?.length ? lyrics : null; // 歌詞: [[歌い始めの秒, 歌い終わりの秒, 行], ...]
    this.nameTag = nameTag || null; // { cls: '5年3組', name: プレイヤー名 }: レーンの右に名札(drawNameTag)
    this.lyricStyle = lyricStyle || null;
    if (this.lyricStyle === 'genkou' || this.nameTag) loadHandFont([...(this.lyrics || []).map((x) => x[2]), this.nameTag?.cls, this.nameTag?.name, 'クラス名前'].join('')); // 'genkou': レーンの左に原稿用紙の吹き出しで縦書き(drawGenkou)
    // 練習モード: { from, to, rate, media?(音の高さを保って遅くする <audio>), segStart(media の0秒が曲の何秒か) }
    this.practice = practice || null;
    // リプレイ: [[判定の時刻, レーン, 1押す/0離す], ...] を流し直す(このときはキー入力を受け付けない)。ふつうのプレイは inputs に記録する
    this.replay = replay?.length ? replay : null; this.replayIdx = 0;
    this.inputs = [];
    this.rate = practice?.media ? practice.rate : 1;
    this.rivals = rivals || null; // みんなでライブ: () => [{ name, combo, me, done }]
    this.label = label || String(diff || '').toUpperCase();
    if (jacket) { this.jacketImg = new Image(); this.jacketImg.src = jacket; }
    this.introAt = this.now();
    this.scroll = scroll || NO_SCROLL;
    this.offset = offset || 0; // 1拍目の位置(秒)。拍線をそろえる
    this.nowS = 0;
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.buffer = buffer;
    this.settings = settings;
    this.bpm = bpm;
    this.title = title;
    this.diff = diff;
    this.color = color;
    this.cloud = cloud;
    this.mv = mv || null; // オリジナル曲のMV(mv.js)。設定でOFFなら描かない
    this.onEnd = onEnd;

    // プレイオプション: lane = normal / mirror(左右反転) / random(レーン入れ替え)、vis = none / hidden(手前で消える) / sudden(奥を隠す)
    this.opts = { lane: 'normal', vis: 'none', ...(opts || {}) };
    const map = [0, 1, 2, 3];
    if (this.opts.lane === 'mirror') map.reverse();
    if (this.opts.lane === 'random') for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [map[i], map[j]] = [map[j], map[i]]; }
    this.notes = notes.map((n) => ({ ...n, lane: map[n.lane], done: false, res: null, holding: false, tailDone: !n.end, tailRes: null }));
    // 判定タイミングの調整(ms)。叩くのが遅めの人はプラスにすると、その分を差し引いて判定する
    this.inOffset = (settings.offset || 0) / 1000;
    // 判定の記録 [判定した曲の時刻, 判定, ズレ(秒・MISSは null)]。リザルトのグラフとゴースト用
    this.log = [];
    this.jt = 0;
    this.byLane = [[], [], [], []];
    for (const n of this.notes) this.byLane[n.lane].push(n);
    this.laneIdx = [0, 0, 0, 0];
    this.drawStart = 0;
    this.total = this.notes.length + this.notes.filter((n) => n.end).length;
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.fast = 0; this.slow = 0;
    this.sumScore = 0; this.sumAcc = 0; this.judged = 0;
    this.combo = 0; this.maxCombo = 0;
    // 編成効果あり側の集計(表示・コイン用)。上の counts/sumScore/combo は効果なしの素の値(ランキング用)
    this.team = { score: 0, judge: 0, guard: 0, ...(team || {}) };
    this.guardLeft = this.team.guard;
    this.tCounts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.tSum = 0; this.tCombo = 0; this.tMaxCombo = 0;
    this.pressed = [false, false, false, false];
    this.pressT = [-9, -9, -9, -9];
    this.fx = { lasers: [], scans: [], parts: [], judge: null, comboPop: 0, flash: [-1e9, -1e9, -1e9, -1e9], finishAt: 0 };
    this.paused = false;
    this.ended = false;
    this.v = settings.hs * 4.4;
    this.T = visibleTime(settings.hs);
    this.lastNoteT = this.notes.length ? Math.max(...this.notes.map((n) => n.end ?? n.t)) : 0;
    this.setGhost(ghost);
  }

  // ノーツの色: 設定の「色」で「色覚に配慮」を選んだら、着せ替えより優先して見分けやすい配色にする
  colors() { return this.settings.palette === 'cvd' ? CVD_COLORS : noteColors(); }

  // ゴースト(自己ベストの判定の記録)から、各時刻での自己ベストのスコアを前もって計算しておく
  // ghost は判定の記録の配列か、{ log, name }(オンラインのゴースト)
  setGhost(ghost) {
    this.ghost = null;
    const log = Array.isArray(ghost) ? ghost : ghost?.log;
    const name = Array.isArray(ghost) ? 'BEST' : ghost?.name || 'BEST';
    if (!log?.length) return;
    const total = this.total;
    let sum = 0, combo = 0, max = 0;
    const T = [], S = [];
    for (const [t, res] of log) {
      sum += SCORE_W[res] ?? 0;
      if (res === 'MISS') combo = 0; else { combo++; max = Math.max(max, combo); }
      T.push(t); S.push(Math.round((950000 * sum) / total + (50000 * max) / total));
    }
    if (log.length !== total) return; // 譜面が変わっていたら使わない
    this.ghost = { T, S, i: -1, name };
  }
  ghostScore(t) {
    const g = this.ghost;
    while (g.i + 1 < g.T.length && g.T[g.i + 1] <= t) g.i++;
    return g.i < 0 ? 0 : g.S[g.i];
  }

  // startFrom: 曲の途中から始める(譜面メーカーのテストプレイ用)。ノーツは呼び出し側で絞っておく
  // syncAt: みんなでライブ用。曲の頭(0秒)を鳴らす performance.now() の時刻。過ぎていたらその位置から途中で始める
  start(startFrom = 0, syncAt = null) {
    if (this.practice?.media) return this.startMedia(startFrom);
    const ctx = getCtx();
    this.introAt = performance.now();
    const first = this.notes.length ? this.notes[0].t - startFrom : 2;
    this.leadIn = Math.max(1.6, this.T + 0.6 - first);
    if (syncAt != null) {
      this.live = true;
      const lead = (syncAt - performance.now()) / 1000;
      if (lead >= 0.3) { this.leadIn = lead; startFrom = 0; }
      else { this.leadIn = 0.3; startFrom = 0.3 - lead; }
    }
    this.src = ctx.createBufferSource();
    this.src.buffer = this.buffer;
    this.src.connect(bgmOutFor(this.buffer));
    this.startAt = ctx.currentTime + this.leadIn - startFrom;
    this.src.start(ctx.currentTime + this.leadIn, Math.min(startFrom, Math.max(0, this.buffer.duration - 0.05)));
    // 表示・判定用の時計。performance.now() で滑らかに進め、オーディオ時計に少しずつ合わせる
    const p = performance.now();
    this.anchorPerf = p;
    this.anchorSong = nowAudio(p) - this.startAt;
    this.holdSyncUntil = 0;
    this.endAt = this.practice ? this.practice.to + 0.6 : Math.max(this.buffer.duration, this.lastNoteT + 1.5);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // 練習モード(遅くする): <audio> の preservesPitch で音の高さを保ったまま再生し、その再生位置に時計を合わせる
  startMedia(startFrom) {
    const pr = this.practice, a = pr.media;
    this.introAt = performance.now();
    const first = this.notes.length ? this.notes[0].t - startFrom : 2;
    this.leadIn = Math.max(1.6, (this.T + 0.6 - first) / this.rate);
    a.playbackRate = this.rate;
    a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true;
    a.currentTime = Math.max(0, startFrom - pr.segStart);
    this.mediaFrom = startFrom;
    const p = performance.now();
    this.anchorPerf = p;
    this.anchorSong = startFrom - this.leadIn * this.rate;
    this.holdSyncUntil = p + this.leadIn * 1000 + 300;
    this.mediaTimer = setTimeout(() => { if (!this.paused && !this.ended) a.play().catch(() => {}); }, this.leadIn * 1000);
    this.endAt = pr.to + 0.6;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  songTime(perfNow) { return this.anchorSong + ((perfNow - this.anchorPerf) / 1000) * this.rate; }

  syncClock(perfNow) {
    if (perfNow < this.holdSyncUntil) return;
    const m = this.practice?.media;
    if (m && (m.paused || m.seeking)) return;
    const target = m ? this.practice.segStart + m.currentTime : nowAudio(perfNow) - this.startAt;
    const err = target - this.songTime(perfNow);
    if (!Number.isFinite(err)) return;
    if (Math.abs(err) > 0.06) { this.anchorPerf = perfNow; this.anchorSong = target; }
    else this.anchorSong += err * 0.08;
  }

  pause() {
    if (this.paused || this.ended) return;
    this.paused = true;
    const p = performance.now();
    this.anchorSong = this.songTime(p);
    this.anchorPerf = p;
    if (this.practice?.media) { clearTimeout(this.mediaTimer); this.practice.media.pause(); }
    getCtx().suspend();
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    const p = performance.now();
    this.anchorPerf = p;
    // 再開直後はオーディオ側の時刻情報が古いことがあるので少し待ってから合わせる
    this.holdSyncUntil = p + 400;
    getCtx().resume();
    const m = this.practice?.media;
    if (m) { if (this.anchorSong >= this.mediaFrom) m.play().catch(() => {}); else this.mediaTimer = setTimeout(() => { if (!this.paused && !this.ended) m.play().catch(() => {}); }, (this.mediaFrom - this.anchorSong) / this.rate * 1000); }
    this.pressed = [false, false, false, false];
    // 止めている間に指を離したロングノーツは、再開した時点で離したものとして判定する
    // (押したままでも、再開後は押し直しが必要。止めている間の放しを見逃して成功扱いにしないため)
    const t = this.songTime(p) - this.inOffset;
    for (let l = 0; l < 4; l++) for (const n of this.byLane[l]) {
      if (!n.holding) continue;
      n.holding = false; n.tailDone = true; this.jt = t;
      const d = t - n.end;
      if (d < -W_GOOD) { n.tailRes = 'MISS'; this.applyJudge('MISS', 'MISS', null, l); }
      else { n.tailRes = judgeOf(Math.min(0, d), this.team.judge); this.applyJudge(n.tailRes, judgeOf(Math.min(0, d)), null, l); }
    }
  }
  destroy() {
    this.ended = true;
    cancelAnimationFrame(this.raf);
    try { this.src.stop(); } catch { /* not started */ }
    if (this.practice?.media) { clearTimeout(this.mediaTimer); this.practice.media.pause(); }
    this.mv?.destroy?.(); // 動画MVなら再生を止めて手放す
    getCtx().resume();
  }

  // --- 入力 ---------------------------------------------------------------
  // again: 同じレーンのもう1つのキーがまだ押されたまま、別のキーで押した(連打の交互押し)
  press(lane, perfTime, again = false) {
    if (this.replay) return;
    this.pressAt(lane, this.songTime(perfTime) - this.inOffset, again);
  }
  pressAt(lane, t, again = false) {
    if (this.paused || this.ended) return;
    if (this.pressed[lane] && (!again || this.byLane[lane].some((n) => n.holding))) return;
    this.pressed[lane] = true;
    if (!this.replay) this.inputs.push([t, lane, 1]);
    this.jt = t;
    this.pressT[lane] = t;
    if (this.tapLog) this.tapLog.push(t); else playTap(); // 動画の書き出し中は鳴らさず、時刻だけ覚えて後で音に混ぜる
    const list = this.byLane[lane];
    for (let i = this.laneIdx[lane]; i < list.length; i++) {
      const n = list[i];
      if (n.done) continue;
      const d = t - n.t;
      if (d < -W_GOOD) break;
      if (d > W_GOOD) continue;
      const res = judgeOf(d, this.team.judge);
      n.done = true;
      n.res = res;
      this.applyJudge(res, judgeOf(d), d, lane);
      if (n.end) n.holding = true;
      break;
    }
  }

  release(lane, perfTime) {
    if (this.replay) return;
    this.releaseAt(lane, this.songTime(perfTime) - this.inOffset);
  }
  releaseAt(lane, t) {
    if (!this.pressed[lane]) return;
    this.pressed[lane] = false;
    if (this.paused || this.ended) return;
    if (!this.replay) this.inputs.push([t, lane, 0]);
    this.jt = t;
    for (const n of this.byLane[lane]) {
      if (!n.holding) continue;
      n.holding = false;
      n.tailDone = true;
      const d = t - n.end;
      if (d < -W_GOOD) { n.tailRes = 'MISS'; this.applyJudge('MISS', 'MISS', null, lane); }
      else { n.tailRes = judgeOf(Math.min(0, d), this.team.judge); this.applyJudge(n.tailRes, judgeOf(Math.min(0, d)), null, lane); }
    }
  }

  // res: 編成効果込みの判定 / raw: 効果なしの判定
  applyJudge(res, raw, d, lane) {
    if (this.lifeOpt && !this.failed) {
      const L = this.lifeOpt;
      this.life = Math.min(100, this.life + (raw === 'PERFECT' ? L.perfect : raw === 'GREAT' ? L.great : raw === 'GOOD' ? -L.good : -L.miss));
      if (this.life <= 0) { this.life = 0; this.failed = true; }
    }
    this.counts[raw]++;
    this.judged++;
    this.log.push([+this.jt.toFixed(3), raw, d == null ? null : +d.toFixed(4)]);
    this.sumScore += SCORE_W[raw];
    this.sumAcc += ACC_W[raw];
    if (raw === 'MISS') this.combo = 0;
    else { this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); }

    this.tCounts[res]++;
    this.tSum += SCORE_W[res];
    let tag = '';
    if (res === 'MISS') {
      if (this.guardLeft > 0) { this.guardLeft--; tag = 'GUARD'; } else this.tCombo = 0;
    } else {
      this.tCombo++;
      this.tMaxCombo = Math.max(this.tMaxCombo, this.tCombo);
      this.fx.comboPop = 1;
    }
    if (d != null && res !== 'PERFECT' && res !== 'MISS') {
      if (d < 0) { this.fast++; tag = 'FAST'; } else { this.slow++; tag = 'SLOW'; }
    }
    this.fx.judge = { res, tag, at: this.now() };
    if (this.judged === this.total && this.total > 0 && !this.fx.finishAt) {
      this.fx.finishAt = this.now();
      // FC・AP ならファンファーレ(書き出し中は鳴らさない。練習モードも鳴らさない)
      const tc = this.tCounts;
      if (tc.MISS === 0 && !this.offline && !this.practice) {
        try { const s = createGachaSfx(); s.finish(tc.GREAT === 0 && tc.GOOD === 0); s.destroy(); } catch { /* 音が出せなくても続ける */ }
      }
    }
    if (res !== 'MISS') this.spawnHit(lane, res);
  }

  get score() {
    if (!this.total) return 0;
    return Math.round((950000 * this.sumScore) / this.total + (50000 * this.maxCombo) / this.total);
  }
  // 編成効果込みのスコア(100万点を超えることがある)
  get teamScore() {
    if (!this.total) return 0;
    const base = (950000 * this.tSum) / this.total + (50000 * this.tMaxCombo) / this.total;
    return Math.round(base * (1 + this.team.score / 100));
  }
  get accuracy() { return this.judged ? (this.sumAcc / this.judged) * 100 : 100; }

  // --- 進行 ---------------------------------------------------------------
  update(t) {
    this.jt = t;
    for (let l = 0; l < 4; l++) {
      const list = this.byLane[l];
      for (let i = this.laneIdx[l]; i < list.length; i++) {
        const n = list[i];
        if (!n.done) {
          if (t - n.t > W_GOOD) {
            n.done = true; n.res = 'MISS';
            this.applyJudge('MISS', 'MISS', null, l);
            if (n.end) { n.tailDone = true; n.tailRes = 'MISS'; this.applyJudge('MISS', 'MISS', null, l); }
          } else break;
        }
        if (n.holding && t >= n.end) {
          n.holding = false; n.tailDone = true; n.tailRes = 'PERFECT';
          this.applyJudge('PERFECT', 'PERFECT', null, l);
        }
      }
      while (this.laneIdx[l] < list.length && list[this.laneIdx[l]].done && list[this.laneIdx[l]].tailDone) this.laneIdx[l]++;
    }
    if (this.failed && !this.ended) { this.finish(); return; }
    if (t > this.endAt + 0.8 && !this.ended) this.finish();
  }

  finish() {
    this.ended = true;
    if (this.failed || this.practice) { try { this.src.stop(); } catch { /* noop */ } }
    if (this.practice?.media) { clearTimeout(this.mediaTimer); this.practice.media.pause(); }
    cancelAnimationFrame(this.raf);
    const score = this.score;
    const r = {
      score,
      accuracy: this.total ? (this.sumAcc / this.total) * 100 : 0,
      maxCombo: this.maxCombo,
      counts: { ...this.counts },
      fast: this.fast, slow: this.slow,
      fc: this.counts.MISS === 0 && this.total > 0 && this.judged === this.total,
      ap: this.counts.PERFECT === this.total && this.total > 0,
      total: this.total,
      hits: this.counts.PERFECT + this.counts.GREAT,
      teamScore: this.teamScore,
      tCounts: { ...this.tCounts },
      tMaxCombo: this.tMaxCombo,
      hasTeam: this.team.score > 0 || this.team.judge > 0 || this.team.guard > 0,
      failed: this.failed, life: this.life,
      log: this.log, opts: { ...this.opts }, inputs: this.replay ? null : this.inputs,
    };
    r.rank = rankOf(score);
    this.onEnd?.(r);
  }

  // --- 描画 ---------------------------------------------------------------
  geom() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr)) {
      this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    }
    const J = H * Math.max(0.4, Math.min(0.95, this.settings.judgePos + (this.judgeOff || 0)));
    // 「移動」「揺れる」でレーンが横へずれている間は、4レーンがずれても画面に収まる幅まで細くする
    // (スマホなど画面が狭いと、ずれた端のレーンが画面の外に出てタッチできなくなるため。広い画面では変わらない)
    const sx = this.swayMax || 0;
    // スマホ・タブレットは左右の端を 32px ずつあける(画面の端からのスワイプは「戻る」の操作として OS やブラウザに取られ、
    // 端のレーンが押せない・固まることがあるため。1.88.4〜)。PC は今までどおり 12px ずつ
    const edge = IS_TOUCH ? 64 : 24;
    const laneW = Math.min(this.settings.laneW, (W - edge) / (4 + 2 * sx));
    const topY = H * 0.06;
    const r = Z_J / Z_FAR;
    const hz = (topY - J * r) / (1 - r);
    return { W, H, dpr, J, laneW, hz, cx: W / 2 + (this.swayX || 0) * laneW }; // swayX: 「揺れる」ギミックの横ずれ(render で更新)
  }

  proj(G, u, z) {
    const c = this.cam;
    if (!c) return [G.cx + (u * G.laneW * Z_J) / z, G.hz + ((G.J - G.hz) * Z_J) / z];
    // カメラのギミック(左右・上下・ズーム)。レーンを3Dの床として、判定ラインの真ん中を軸に動かす。
    // 床の奥行き z を画面の縦と同じ単位にする(k = H / Z_J)。何も動かしていなければ上の式と同じ位置になる
    // 左右は「奥へ行くほど横へずれる」形(同じ奥行きの点は同じ高さのまま。ノーツや線の描き方をそのまま使える)
    const k = G.H / Z_J, h = G.J - G.hz;
    const dz = (z - Z_J) * k;
    const X = u * G.laneW + dz * c.ty;
    const zz = Math.max(Z_J * k * 0.15, Z_J * k + dz * c.cp);
    const y = -h + dz * c.sp; // 床の高さ(判定ラインの真ん中が軸)
    const sx = G.cx + (G.H * X) / zz, sy = G.hz - (G.H * y) / zz;
    return [G.cx + (sx - G.cx) * c.zoom, G.J + (sy - G.J) * c.zoom];
  }

  quad(G, u0, u1, z0, z1) {
    const g = this.g;
    const a = this.proj(G, u0, z0), b = this.proj(G, u1, z0), c = this.proj(G, u1, z1), d = this.proj(G, u0, z1);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath();
  }

  // ノーツの奥行き。時刻ではなくスクロール量で決める(停止・変速ギミック用)。render の最初で nowS を更新する
  zOf(t) { return Z_J + (this.scroll.S(t) - this.nowS) * this.v; }

  get F() { return FX[this.settings.fx ?? 1] || FX[1]; }

  spawnHit(lane, res) {
    const now = this.now();
    this.fx.flash[lane] = now;
    const F = this.F;
    const beam = !!this.settings.hitBeam;
    if (beam && F.laser > 0) this.fx.lasers.push({ lane, at: now, res });
    if (beam && F.scan > 0) this.fx.scans.push({ lane, at: now, wide: res === 'PERFECT' && F.scan >= 1 });
    if (res === 'PERFECT') {
      const kind = hitKind(); // 着せ替えの「ヒット演出」
      const n = kind === 'ring' ? Math.max(1, Math.round(F.parts / 3)) : F.parts;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
        const sp = 140 + Math.random() * 360;
        this.fx.parts.push({ lane, ox: (Math.random() - 0.5) * 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, at: now, life: 380 + Math.random() * 300, c: partColor(kind, this.colors()[lane]), kind, i, rot: Math.random() * 6 });
      }
    }
  }

  loop(perfNow) {
    if (this.ended) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.paused) return;
    this.syncClock(perfNow);
    this.step(this.songTime(perfNow), perfNow);
  }
  // 曲の時刻 t まで進めて1コマ描く(ふつうは loop から。動画の書き出しでは recorder.js が1コマずつ呼ぶ)
  step(t, perfNow) {
    if (this.replay) { // 記録した入力を、その時刻が来たら流す
      const R = this.replay;
      while (this.replayIdx < R.length && R[this.replayIdx][0] <= t) {
        const [et, l, d] = R[this.replayIdx++];
        if (d) { this.pressT[l] = et; this.pressAt(l, et); if (this.pressed[l]) this.fx.flash[l] = this.now(); } else this.releaseAt(l, et);
      }
    }
    this.update(t);
    if (!this.ended) this.render(t, perfNow);
  }

  // 演出の時計(ミリ秒)。ふつうは performance.now()。動画の書き出し中は、書いているコマの時刻にする(clock)
  now() { return this.clock ? this.clock() : performance.now(); }

  // 動画の高速書き出し(リプレイだけ): 音を鳴らさず・rAF も回さずに準備する。あとは step(t, 時計) を1コマずつ呼ぶ
  // clock: 演出の時計を返す関数。返り値: { leadIn(曲の頭までの秒), endAt(終わりの曲の時刻) }
  startOffline(clock) {
    this.clock = clock;
    this.offline = true;
    this.tapLog = [];
    this.introAt = this.now();
    const first = this.notes.length ? this.notes[0].t : 2;
    this.leadIn = Math.max(1.6, this.T + 0.6 - first);
    this.endAt = Math.max(this.buffer.duration, this.lastNoteT + 1.5);
    return { leadIn: this.leadIn, endAt: this.endAt };
  }

  render(t, perfNow) {
    this.nowS = this.scroll.S(t);
    this.lastT = t;
    // 「揺れる」ギミック: 4拍で1往復、左右に揺らす(タッチのレーン判定も同じ位置を使う)
    const sway = this.scroll.swayAt(t);
    this.swayX = sway > 0.001 ? sway * Math.sin((t * this.bpm / 60) * Math.PI / 2) : 0;
    const shift = this.scroll.shiftAt(t);
    this.swayX += shift; // 「移動」ギミック: レーン全体を横へずらす(タッチの判定も同じ)
    this.swayMax = Math.max(0, sway) + Math.abs(shift); // いちばん大きくずれる量(geom でレーン幅を決める。揺れのたびに幅が変わらないように)
    this.judgeOff = this.scroll.judgeAt(t); // 「判定ライン移動」ギミック
    const G = this.geom();
    const g = this.g;
    g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    const { W, H } = G;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#02030a'); bg.addColorStop(1, '#070a1c');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // 字幕の「背景:#色」の行で、背景を1色にする(原稿用紙の字幕の曲だけ。次の「背景:」の行まで。色を書かなければ元に戻る)
    const bgc = this.lyricStyle === 'genkou' ? this.lyricBgAt(t) : null;
    if (bgc) { g.fillStyle = bgc; g.fillRect(0, 0, W, H); }
    // 配信者モードのグリーンバック: 背景を緑一色にする(配信ソフトのクロマキーで抜ける)。MVと点群は描かない
    const green = this.settings.stream === 'green';
    if (green) { g.fillStyle = '#00ff00'; g.fillRect(0, 0, W, H); }
    const F = this.F;
    const energy = (0.35 + Math.min(1, this.tCombo / 60) * 0.65) * F.pulse;
    const mvOn = !green && !!this.mv && this.settings.mv !== false;
    if (mvOn) {
      // MVは背景。ノーツが見やすいように少し暗くし、点群の演出は弱める
      this.mv.draw(g, W, H, Math.max(0, t));
      g.fillStyle = 'rgba(2,3,10,0.38)'; g.fillRect(0, 0, W, H);
    }
    if (!green) this.cloud.draw(g, W, H, Math.max(0, t), this.bpm, energy, this.color, F.cloud * (mvOn ? 0.3 : 1));
    if (!green && this.settings.bgDim > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(0.85, this.settings.bgDim / 100)})`; g.fillRect(0, 0, W, H); } // 設定の「背景の暗さ」
    // 譜面の演出(図形・画像)のうち、レーンの後ろに出すもの。画面に固定(回転などのギミックでは動かない)
    const sbd = this.scroll.sb;
    if (sbd) drawStoryboard(g, sbd, t, W, H, 'back');

    // 画面が動くギミック(上下反転・回転・揺れ)。画面の真ん中を軸にする。HUD(スコアなど)は動かさない
    // 設定の「光の点滅・画面の揺れを減らす」(settings.calm)がオンなら、揺れ・フラッシュ・点滅は出さない
    const sc = this.scroll, calm = !!this.settings.calm;
    const flip = sc.flipAt(t), spin = sc.spinAt(t), shake = calm ? 0 : sc.shakeAt(t);
    const moving = sc.moves && (flip > 0.001 || Math.abs(spin) > 0.01 || shake > 0.001);
    // カメラ(左右・上下・ズーム)。proj が this.cam を使う。動いていなければ null(今までどおりの式)
    const yaw = sc.yawAt(t), pitch = sc.pitchAt(t), zoom = sc.zoomAt(t);
    if (Math.abs(yaw) > 0.01 || Math.abs(pitch) > 0.01 || Math.abs(zoom - 1) > 0.001) {
      const pr = (Math.max(-45, Math.min(80, pitch)) * Math.PI) / 180;
      this.cam = { ty: Math.tan((Math.max(-60, Math.min(60, yaw)) * Math.PI) / 180), sp: Math.sin(pr), cp: Math.cos(pr), zoom: Math.max(0.5, Math.min(2, zoom)) };
    } else this.cam = null;
    this.view = { spin, flip, zoom: this.cam?.zoom || 1 };
    if (moving) {
      g.save();
      g.translate(W / 2, H / 2);
      if (shake > 0.001) g.translate(shake * 16 * Math.sin(t * 61) * Math.cos(t * 23), shake * 16 * Math.sin(t * 47 + 1));
      if (Math.abs(spin) > 0.01) g.rotate((spin * Math.PI) / 180);
      if (flip > 0.001) g.scale(1, Math.cos(Math.min(1, flip) * Math.PI)); // 0 → 1 で、潰れてからひっくり返る
      g.translate(-W / 2, -H / 2);
    }

    // レーン床(始まりは奥へ伸びていく)
    const zNear = Z_J * 0.82;
    const intro = Math.min(1, (perfNow - this.introAt) / 750);
    const zLim = zNear + (Z_FAR - zNear) * (1 - Math.pow(1 - intro, 3));
    g.save();
    this.quad(G, -2.06, 2.06, zNear, zLim);
    const [, fy0] = this.proj(G, 0, zNear), [, fy1] = this.proj(G, 0, zLim);
    const floorGr = g.createLinearGradient(0, fy0, 0, fy1);
    floorGr.addColorStop(0, 'rgba(8,12,32,0.95)'); floorGr.addColorStop(1, 'rgba(3,5,16,0.9)');
    g.fillStyle = floorGr;
    g.fill();
    for (let l = 1; l < 4; l += 2) { // 1本おきに少しだけ明るく
      this.quad(G, l - 2, l - 1, zNear, zLim);
      g.fillStyle = 'rgba(120,140,255,0.025)';
      g.fill();
    }
    for (let l = 0; l < 4; l++) {
      const u0 = l - 2, u1 = u0 + 1;
      if (this.pressed[l]) {
        this.quad(G, u0, u1, Z_J, Z_J + 9);
        const [, y0] = this.proj(G, 0, Z_J), [, y1] = this.proj(G, 0, Z_J + 9);
        const gr = g.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, hexA(this.colors()[l], 0.38)); gr.addColorStop(1, hexA(this.colors()[l], 0));
        g.fillStyle = gr; g.fill();
      }
    }
    // 区切り線
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i <= 4; i++) {
      const u = i - 2;
      const [x0, y0] = this.proj(G, u, zNear), [x1, y1] = this.proj(G, u, zLim);
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      const edge = i === 0 || i === 4;
      gr.addColorStop(0, edge ? 'rgba(94,242,255,0.9)' : 'rgba(150,170,255,0.35)');
      gr.addColorStop(1, 'rgba(150,170,255,0)');
      g.strokeStyle = gr; g.lineWidth = edge ? 2.2 : 1;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    // 両脇のレール: 流れる速さに合わせて手前へ流れる目印
    const spb = 60 / this.bpm;
    const railStart = Math.ceil((t - this.offset) / (spb / 2));
    for (let k = railStart; k < railStart + 200; k++) {
      const z = this.zOf(this.offset + k * spb / 2);
      if (z > zLim) break;
      if (z < zNear) continue;
      const a = 0.5 * Math.min(1, (zLim - z) / 6) * (k % 2 ? 0.5 : 1);
      for (const [ua, ub] of [[-2.32, -2.16], [2.16, 2.32]]) {
        this.quad(G, ua, ub, z, z + 0.45);
        g.fillStyle = `rgba(94,242,255,${a})`;
        g.fill();
      }
    }
    // 拍線
    const firstBeat = Math.ceil((t - this.offset) / spb);
    for (let b = firstBeat; b < firstBeat + 400; b++) {
      const z = this.zOf(this.offset + b * spb);
      if (z > zLim) break;
      const [x0, y] = this.proj(G, -2, z), [x1] = this.proj(G, 2, z);
      g.strokeStyle = `rgba(120,140,255,${(b % 4 === 0 ? 0.28 : 0.1) * Math.min(1, (Z_FAR - z) / 6)})`;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    }
    g.restore();

    // スキャン線(ヒット時、判定ラインから奥へ走る)
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.fx.scans = this.fx.scans.filter((s) => perfNow - s.at < 420);
    for (const s of this.fx.scans) {
      const k = (perfNow - s.at) / 420;
      const z = Z_J + k * (Z_FAR - Z_J);
      const u0 = s.wide ? -2 : s.lane - 2, u1 = s.wide ? 2 : s.lane - 1;
      this.quad(G, u0, u1, z, z + 0.35);
      g.fillStyle = hexA(this.colors()[s.lane], (1 - k) * (s.wide ? 0.55 : 0.8) * F.scan);
      g.fill();
    }
    // レーザー
    this.fx.lasers = this.fx.lasers.filter((s) => perfNow - s.at < 260);
    for (const s of this.fx.lasers) {
      const k = (perfNow - s.at) / 260;
      const u = s.lane - 1.5;
      const [x0, y0] = this.proj(G, u, Z_J), [x1, y1] = this.proj(G, u, Z_FAR);
      g.strokeStyle = hexA(this.colors()[s.lane], (1 - k) * F.laser);
      g.lineWidth = (1 - k) * G.laneW * 0.5 * F.laser;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${(1 - k) * F.laser})`;
      g.lineWidth = 2;
      g.stroke();
    }
    g.restore();

    // ノーツ
    while (this.drawStart < this.notes.length) {
      const n = this.notes[this.drawStart];
      if ((n.end ?? n.t) < t - 0.5 && n.done && n.tailDone) this.drawStart++;
      else break;
    }
    const vis = [];
    for (let i = this.drawStart; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (this.scroll.S(n.t) - this.nowS > (Z_FAR - Z_J) / this.v + 0.2) break;
      vis.push(n);
    }
    g.save();
    for (let i = vis.length - 1; i >= 0; i--) this.drawNote(G, vis[i], t);
    g.restore();

    // 隠し(サドゥン)ギミック: レーンの奥を覆う
    const cover = Math.max(this.scroll.coverAt(t), this.opts.vis === 'sudden' ? 0.42 : 0); // SUDDEN: 奥を隠す
    if (cover > 0.01) {
      const zc = Z_FAR - cover * (Z_FAR - Z_J);
      g.save();
      this.quad(G, -2.08, 2.08, zc, Z_FAR + 1);
      g.fillStyle = 'rgba(4,6,16,0.97)';
      g.fill();
      const [x0, y] = this.proj(G, -2.08, zc), [x1] = this.proj(G, 2.08, zc);
      g.strokeStyle = 'rgba(196,155,255,0.8)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.restore();
    }

    // 判定ラインの下のキー(押すと光る)
    g.save();
    for (let l = 0; l < 4; l++) {
      const c = this.colors()[l], on = this.pressed[l];
      const flash = Math.max(0, 1 - (perfNow - this.fx.flash[l]) / 160);
      this.quad(G, l - 2 + 0.06, l - 1 - 0.06, Z_J * 0.915, Z_J * 0.985);
      const [, ky0] = this.proj(G, 0, Z_J * 0.915), [, ky1] = this.proj(G, 0, Z_J * 0.985);
      const kg = g.createLinearGradient(0, ky1, 0, ky0);
      if (on) { kg.addColorStop(0, hexA(c, 0.95)); kg.addColorStop(1, hexA(c, 0.45)); }
      else { kg.addColorStop(0, 'rgba(30,40,80,0.9)'); kg.addColorStop(1, 'rgba(10,14,34,0.9)'); }
      g.fillStyle = kg; g.fill();
      g.strokeStyle = hexA(c, on ? 1 : 0.45); g.lineWidth = 1.2; g.stroke();
      if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash * 0.7})`; g.fill(); }
      if (!IS_TOUCH) {
        const [kx0] = this.proj(G, l - 2, Z_J * 0.95), [kx1] = this.proj(G, l - 1, Z_J * 0.95);
        const main = keyLabel(KEYMAP[l][0]), alt = keyLabel(KEYMAP[l][1]);
        // 「LSHIFT」のような長い名前は小さくする
        g.font = `700 ${Math.round(G.laneW * (main.length > 2 ? 0.09 : 0.15))}px "Orbitron", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = on ? '#fff' : 'rgba(170,190,255,0.5)';
        const cx = (kx0 + kx1) / 2, cy = (ky0 + ky1) / 2;
        g.fillText(main, cx, cy);
        // 連打用の2つ目のキーを小さく出す(左右のレーンは外側、中の2つは内側)
        if (alt) {
          g.font = `700 ${Math.round(G.laneW * (alt.length > 2 ? 0.06 : 0.085))}px "Orbitron", sans-serif`;
          g.fillStyle = on ? 'rgba(255,255,255,0.8)' : 'rgba(170,190,255,0.3)';
          g.fillText(alt, cx + (l % 2 ? 1 : -1) * (kx1 - kx0) * 0.3, cy);
        }
      }
    }
    // 判定ライン(光が左右に走る)
    g.globalCompositeOperation = 'lighter';
    const [jx0, jy] = this.proj(G, -2.06, Z_J), [jx1] = this.proj(G, 2.06, Z_J);
    const [lineCore, lineGlow] = lineColors(); // 着せ替えの「判定ライン」
    g.shadowColor = lineGlow; g.shadowBlur = F.judgeGlow;
    g.strokeStyle = lineCore; g.lineWidth = 3;
    g.beginPath(); g.moveTo(jx0, jy); g.lineTo(jx1, jy); g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = hexA(lineGlow, 0.35); g.lineWidth = 1;
    g.beginPath(); g.moveTo(jx0, jy - 5); g.lineTo(jx1, jy - 5); g.stroke();
    const sx = jx0 + (jx1 - jx0) * ((perfNow / 1700) % 1);
    const sh = g.createLinearGradient(sx - 60, 0, sx + 60, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.9)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = sh; g.lineWidth = 3;
    g.beginPath(); g.moveTo(Math.max(jx0, sx - 60), jy); g.lineTo(Math.min(jx1, sx + 60), jy); g.stroke();
    g.restore();

    // パーティクル
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.fx.parts = this.fx.parts.filter((p) => perfNow - p.at < p.life);
    for (const p of this.fx.parts) {
      const s = (perfNow - p.at) / 1000;
      const [bx, by] = this.proj(G, p.lane - 1.5 + p.ox * 0.5, Z_J);
      const x = bx + p.vx * s, y = by + p.vy * s + 900 * s * s;
      const k = 1 - (perfNow - p.at) / p.life;
      if (p.kind === 'ring') { p.bx = bx; p.by = by; } // 輪はレーンの判定位置を中心に広がる
      drawPart(g, p.kind, x, y, k, p.c, p);
    }
    g.restore();

    if (moving) g.restore();
    if (sbd) drawStoryboard(g, sbd, t, W, H, 'front'); // ノーツの前に出す演出(HUD よりは下)
    this.drawHud(G, t, perfNow);
    // フラッシュ・点滅(画面全体が白く光る)
    if (sc.moves && !calm) {
      const fl = Math.max(sc.flashAt(t), sc.strobeAt(t));
      if (fl > 0.01) { g.fillStyle = `rgba(255,255,255,${Math.min(0.85, fl)})`; g.fillRect(0, 0, W, H); }
    }
  }

  drawNote(G, n, t) {
    const g = this.g;
    const c = this.colors()[n.lane];
    const u0 = n.lane - 2 + 0.05, u1 = n.lane - 1 - 0.05;
    const thick = 0.55;
    const fade = (z) => Math.max(0, Math.min(1, (Z_FAR - z) / 4));
    if (n.end) {
      if (n.tailDone && n.tailRes !== 'MISS' && !n.holding) return;
      const failed = n.res === 'MISS' || n.tailRes === 'MISS';
      let zh = this.zOf(n.t);
      const zt = Math.min(Z_FAR, this.zOf(n.end));
      if (n.holding) zh = Z_J;
      if (zt <= Z_J * 0.82) return;
      const zhc = Math.max(Z_J * 0.82, Math.min(Z_FAR, zh));
      if (zhc < zt) {
        this.quad(G, u0 + 0.08, u1 - 0.08, zhc, zt);
        const [, y0] = this.proj(G, 0, zhc), [, y1] = this.proj(G, 0, zt);
        const gr = g.createLinearGradient(0, y0, 0, y1);
        const base = failed ? 'rgba(110,110,130,' : null;
        gr.addColorStop(0, failed ? base + '0.35)' : hexA(c, n.holding ? 0.75 : 0.45));
        gr.addColorStop(1, failed ? base + '0)' : hexA(c, 0.05));
        g.fillStyle = gr;
        g.fill();
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = failed ? 'rgba(140,140,160,0.4)' : hexA(c, n.holding ? 0.9 : 0.5);
        g.lineWidth = n.holding ? 2 : 1.2;
        g.stroke();
        if (!failed) { // 帯の中を光が流れる
          const step = 1.4, ph = ((this.now() / 1000) * (n.holding ? 9 : 4)) % step;
          for (let z = zhc + step - ph; z < zt; z += step) {
            this.quad(G, u0 + 0.14, u1 - 0.14, z, Math.min(zt, z + 0.18));
            g.fillStyle = `rgba(255,255,255,${(n.holding ? 0.4 : 0.18) * Math.min(1, (Z_FAR - z) / 5)})`;
            g.fill();
          }
        }
        g.restore();
      }
      // 終端
      if (zt < Z_FAR) {
        this.quad(G, u0, u1, zt, zt + 0.3);
        g.fillStyle = failed ? 'rgba(120,120,140,0.6)' : hexA(c, 0.7 * fade(zt));
        g.fill();
      }
      if (!n.done || n.res === 'MISS') this.drawHead(G, n, zh, failed ? '#777a88' : c, fade(zh));
      else if (n.holding) this.drawHead(G, n, Z_J, c, 1);
      return;
    }
    if (n.done) return;
    const z = this.zOf(n.t);
    if (z > Z_FAR + thick || z < Z_J * 0.75) return;
    this.drawHead(G, n, z, c, fade(z));
  }

  drawHead(G, n, z, c, alpha) {
    if (z > Z_FAR || z < Z_J * 0.75) return;
    const g = this.g;
    const [th, mg] = NOTE_SIZE[this.settings.noteSize] || NOTE_SIZE.normal;
    const u0 = n.lane - 2 + mg, u1 = n.lane - 1 - mg;
    const behind = z < Z_J ? Math.max(0, (z - Z_J * 0.75) / (Z_J * 0.25)) : 1;
    let hid = this.opts.vis === 'hidden' ? Math.max(0, Math.min(1, (z - 15) / 5)) : 1; // HIDDEN: 判定ラインの手前で消える
    const hg = this.scroll.hideAt(this.lastT ?? 0); // 「消える」ギミック: 判定ラインから奥へ hg の範囲で消える(手前ほど薄く)
    if (hg > 0.01) { const zh = Z_J + hg * (Z_FAR - Z_J); hid = Math.min(hid, Math.max(0, Math.min(1, (z - zh) / 3))); }
    if (hid <= 0) return;
    g.save();
    g.globalAlpha = alpha * behind * hid;
    this.quad(G, u0, u1, z, z + th);
    const [, yb] = this.proj(G, 0, z), [, yt] = this.proj(G, 0, z + th);
    const ng = g.createLinearGradient(0, yt, 0, yb);
    ng.addColorStop(0, '#ffffff'); ng.addColorStop(0.3, c); ng.addColorStop(1, hexA(c, 0.55));
    g.shadowColor = c; g.shadowBlur = this.F.glow;
    g.fillStyle = ng;
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1;
    g.stroke();
    this.quad(G, u0 + 0.16, u1 - 0.16, z + th * 0.36, z + th * 0.58);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fill();
    g.restore();
  }

  drawHud(G, t, perfNow) {
    const g = this.g;
    const { W, H } = G;
    const small = W < 700;
    const tc = this.tCounts;
    // フルコンボ/オールパーフェクトが続いているか
    const status = tc.MISS === 0 ? (tc.GREAT === 0 && tc.GOOD === 0 ? 'AP' : 'FC') : '';
    const stColor = status === 'AP' ? '#ffd25e' : status === 'FC' ? '#7ff9ff' : this.color;

    // 進行バー
    const p = Math.max(0, Math.min(1, t / this.endAt));
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, W, 3);
    if (this.lifeOpt) { // 段位道場の体力ゲージ
      const bw = Math.min(340, W * 0.42), bx = (W - bw) / 2, by = small ? 52 : 10, lv = this.life / 100;
      const lc = this.life > 50 ? '#6dffb0' : this.life > 25 ? '#ffd25e' : '#ff4f6e';
      g.fillStyle = 'rgba(4,8,22,0.75)'; g.fillRect(bx - 2, by - 2, bw + 4, 14);
      g.fillStyle = hexA(lc, 0.25); g.fillRect(bx, by, bw, 10);
      g.fillStyle = lc; g.fillRect(bx, by, bw * lv, 10);
      g.save(); g.font = '800 10px "Orbitron", sans-serif'; g.textBaseline = 'top'; g.textAlign = 'center';
      g.fillStyle = '#fff'; g.fillText(`LIFE ${this.life.toFixed(1)}%`, W / 2, by + 13); g.restore();
    }
    g.fillStyle = stColor; g.fillRect(0, 0, W * p, 3);
    g.fillStyle = '#fff'; g.fillRect(W * p - 2, 0, 2, 3);

    g.save();
    g.textBaseline = 'top';
    // 左上: ジャケット・曲名・難易度
    let x = 14;
    const js = small ? 36 : 46;
    if (this.jacketImg?.complete && this.jacketImg.naturalWidth) {
      g.drawImage(this.jacketImg, x, 12, js, js);
      g.strokeStyle = hexA(this.color, 0.8); g.lineWidth = 1; g.strokeRect(x + 0.5, 12.5, js - 1, js - 1);
      x += js + 10;
    }
    g.textAlign = 'left';
    g.fillStyle = 'rgba(230,240,255,0.95)';
    g.font = `700 ${small ? 13 : 16}px "Orbitron", "Noto Sans JP", sans-serif`;
    g.fillText(this.title, x, 14);
    g.font = `700 ${small ? 10 : 11}px "Orbitron", sans-serif`;
    const lw = g.measureText(this.label).width + 14;
    const dc = DIFF_COLOR[this.diff] || this.color;
    g.strokeStyle = dc; g.lineWidth = 1;
    g.strokeRect(x + 0.5, (small ? 33 : 38) + 0.5, lw, small ? 15 : 17);
    g.fillStyle = dc;
    g.fillText(this.label, x + 7, (small ? 33 : 38) + (small ? 3 : 4));

    // 右上: スコア・精度・FC/AP
    g.textAlign = 'right';
    g.font = `700 ${small ? 9 : 10}px "Orbitron", sans-serif`;
    g.fillStyle = 'rgba(160,180,230,0.7)';
    g.fillText('S C O R E', W - 16, 10);
    const big = this.settings.stream ? 1.7 : 1; // 配信者モードはスコアを大きく(配信の画面でも読めるように)
    g.font = `800 ${Math.round((small ? 20 : 30) * big)}px "Orbitron", sans-serif`;
    g.fillStyle = '#fff';
    g.shadowColor = this.color; g.shadowBlur = this.F.glow;
    g.fillText(String(this.teamScore).padStart(7, '0'), W - 16, small ? 22 : 24);
    g.shadowBlur = 0;
    g.font = `600 ${small ? 11 : 13}px "Orbitron", sans-serif`;
    g.fillStyle = 'rgba(200,220,255,0.85)';
    const accY = (small ? 46 : 60) + (big > 1 ? (small ? 14 : 22) : 0);
    g.fillText(this.accuracy.toFixed(2) + '%', W - 16, accY);
    if (this.ghost) { // ゴースト: 同じ時点の自己ベストとの差
      const dlt = this.score - this.ghostScore(t);
      g.font = `700 ${small ? 10 : 12}px "Orbitron", sans-serif`;
      g.fillStyle = dlt >= 0 ? '#7dffb0' : '#ff7a8e';
      g.fillText(`${this.ghost.name} ${dlt >= 0 ? '+' : '−'}${Math.abs(dlt).toLocaleString()}`, W - 16, accY + (small ? 15 : 19));
    }
    if (status) {
      const aw = g.measureText(this.accuracy.toFixed(2) + '%').width;
      g.font = `800 ${small ? 10 : 11}px "Orbitron", sans-serif`;
      g.fillStyle = stColor;
      g.fillText(status, W - 26 - aw, accY + 1);
    }
    g.restore();

    if (this.rivals) this.drawRivals(g, W, small, perfNow);
    // コンボ
    const midY = G.J - (G.J - G.H * 0.06) * 0.5;
    if (this.tCombo >= 3) {
      this.fx.comboPop *= 0.85;
      const s = 1 + this.fx.comboPop * 0.18;
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.translate(G.cx, midY);
      g.scale(s, s);
      const fs = Math.round(G.laneW * 0.62);
      g.font = `900 ${fs}px "Orbitron", sans-serif`;
      const cg = g.createLinearGradient(0, -fs / 2, 0, fs / 2);
      const ca = this.settings.stream ? 2.1 : 1; // 配信者モードはコンボをはっきり
      cg.addColorStop(0, `rgba(255,255,255,${0.4 * ca})`); cg.addColorStop(1, hexA(stColor, 0.22 * ca));
      g.fillStyle = cg;
      g.fillText(this.tCombo, 0, 0);
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
      g.strokeText(this.tCombo, 0, 0);
      g.font = `700 ${Math.round(G.laneW * 0.12)}px "Orbitron", sans-serif`;
      g.fillStyle = hexA(stColor, 0.55);
      g.fillText('C O M B O', 0, G.laneW * 0.45);
      g.restore();
    }
    // 判定
    const j = this.fx.judge;
    if (j && perfNow - j.at < 500) {
      const k = (perfNow - j.at) / 500;
      const s = 1 + Math.max(0, 0.25 - k) * 1.2;
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.translate(G.cx, G.J - Math.min(140, (G.J - midY) * 0.55));
      g.scale(s, s);
      g.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
      g.font = `900 ${Math.round(Math.min(34, G.laneW * 0.3))}px "Orbitron", sans-serif`;
      g.lineWidth = 4; g.strokeStyle = 'rgba(2,3,10,0.85)';
      g.strokeText(j.res, 0, 0);
      g.fillStyle = JUDGE_COLOR[j.res];
      g.shadowColor = JUDGE_COLOR[j.res]; g.shadowBlur = this.F.judgeGlow;
      g.fillText(j.res, 0, 0);
      if (j.tag) {
        g.shadowBlur = 0;
        g.font = `800 12px "Orbitron", sans-serif`;
        g.fillStyle = j.tag === 'FAST' ? '#6fb8ff' : j.tag === 'GUARD' ? '#ffd25e' : '#ff9a5c';
        g.fillText(j.tag, 0, 24);
      }
      g.restore();
    }
    // READY → GO
    if (t < 0.25) {
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (t < -0.6) {
        g.font = '800 22px "Orbitron", sans-serif';
        g.fillStyle = `rgba(200,240,255,${0.55 + 0.45 * Math.sin(perfNow / 110)})`;
        g.fillText('R E A D Y', G.cx, H * 0.4);
        if (this.live && t < -1.1) {
          // みんなでライブ: 全員そろって始まるまでのカウントダウン
          const n = Math.ceil(-t - 0.6);
          const k = (-t - 0.6) % 1;
          g.font = `900 ${Math.round(48 + k * 20)}px "Orbitron", sans-serif`;
          g.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * k})`;
          g.shadowColor = this.color; g.shadowBlur = 20;
          g.fillText(String(n), G.cx, H * 0.4 + 56);
          g.shadowBlur = 0;
          g.font = '700 11px "Orbitron", "Noto Sans JP", sans-serif';
          g.fillStyle = 'rgba(255,120,160,0.9)';
          g.fillText('MULTI LIVE ・ 全員同時にスタート', G.cx, H * 0.4 - 34);
        }
      } else {
        const k = Math.min(1, (t + 0.6) / 0.85);
        g.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
        g.translate(G.cx, H * 0.4);
        g.scale(1 + k * 0.6, 1 + k * 0.6);
        g.font = '900 34px "Orbitron", sans-serif';
        g.fillStyle = '#fff'; g.shadowColor = this.color; g.shadowBlur = 24;
        g.fillText('GO!', 0, 0);
      }
      g.restore();
    }
    if (this.nameTag) this.drawNameTag(g, W, H);
    if (this.captions && this.captions.some((x) => t >= x.t && t < x.until)) this.drawCaption(g, W, H, t, small);
    else if (this.lyrics) { if (!(this.lyricStyle === 'genkou' && this.drawGenkou(g, W, H, t))) this.drawLyrics(g, W, H, t, small); }
    // 最後のノーツの後: FULL COMBO / ALL PERFECT(演出がオフでなければ派手な演出。オフは帯と文字だけ)
    if (this.fx.finishAt && status && (this.settings.fx ?? 1) > 0) this.drawFinishFx(g, W, H, G, status, (perfNow - this.fx.finishAt) / 1000, small);
    else if (this.fx.finishAt && status) {
      const k = Math.min(1, (perfNow - this.fx.finishAt) / 450);
      const text = status === 'AP' ? 'ALL PERFECT' : 'FULL COMBO';
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const y = H * 0.42, bw = W * k;
      g.fillStyle = hexA(stColor, 0.14);
      g.fillRect(G.cx - bw / 2, y - 34, bw, 68);
      g.fillStyle = hexA(stColor, 0.8);
      g.fillRect(G.cx - bw / 2, y - 35, bw, 1.5); g.fillRect(G.cx - bw / 2, y + 34, bw, 1.5);
      g.beginPath(); g.rect(G.cx - bw / 2, y - 40, bw, 80); g.clip();
      g.font = `900 ${small ? 28 : 40}px "Orbitron", sans-serif`;
      g.fillStyle = '#fff'; g.shadowColor = stColor; g.shadowBlur = 26;
      g.fillText(text.split('').join(' '), G.cx, y);
      g.restore();
    }
  }

  // FULL COMBO / ALL PERFECT の派手な演出(1.107.0〜)。e = 最後のノーツを判定してからの秒
  // 光の広がり → 衝撃波の輪3つ → 回る光の筋 → 星がはじけて落ちる → 文字が1字ずつ弾んで出て、光が横切る
  // 乱数を使わず e だけから位置を決める(リプレイの書き出しでも毎回同じ絵になるように)
  drawFinishFx(g, W, H, G, status, e, small) {
    const ap = status === 'AP';
    const cx = G.cx, cy = H * 0.42;
    const main = ap ? '#ffd25e' : '#7ff9ff', sub = ap ? '#ff7ad9' : '#b7a2ff';
    const big = (this.settings.fx ?? 1) >= 2;
    const R = Math.hypot(W, H);
    g.save();
    // 1. 光の広がり
    const fl = Math.max(0, 1 - e / 0.7);
    if (fl > 0) {
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.6);
      gr.addColorStop(0, hexA(main, 0.55 * fl)); gr.addColorStop(0.4, hexA(main, 0.18 * fl)); gr.addColorStop(1, hexA(main, 0));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    // 2. 回る光の筋(出てから少しずつ弱く、ずっと残る)
    const rayA = Math.min(1, e / 0.25) * (0.22 + 0.5 * Math.max(0, 1 - e / 1.2));
    if (rayA > 0.01) {
      g.globalCompositeOperation = 'lighter';
      const n = big ? 14 : 10, rot = e * 0.35;
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * Math.PI * 2, w = 0.07 + 0.04 * Math.sin(i * 2.3);
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.7);
        const col = i % 2 ? sub : main;
        gr.addColorStop(0, hexA(col, 0.5 * rayA)); gr.addColorStop(1, hexA(col, 0));
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(cx, cy);
        g.arc(cx, cy, R * 0.7, a - w, a + w); g.closePath(); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }
    // 3. 衝撃波の輪
    [0, 0.12, 0.3].forEach((d, i) => {
      const k = (e - d) / 0.9;
      if (k <= 0 || k >= 1) return;
      const r = R * 0.55 * (1 - Math.pow(1 - k, 3));
      g.strokeStyle = hexA(i === 1 ? sub : main, 0.8 * (1 - k));
      g.lineWidth = (small ? 3 : 5) * (1 - k) + 1;
      g.beginPath(); g.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2); g.stroke();
    });
    // 4. 星がはじけて、ゆっくり落ちる
    const N = big ? 64 : 34;
    for (let i = 0; i < N; i++) {
      const h1 = Math.sin(i * 12.9898) * 43758.5453, h2 = Math.sin(i * 78.233) * 12345.678;
      const a = (h1 - Math.floor(h1)) * Math.PI * 2, sp = 0.3 + 0.7 * (h2 - Math.floor(h2));
      const out = 1 - Math.exp(-3.2 * e);
      const x = cx + Math.cos(a) * sp * W * 0.42 * out;
      const y = cy + Math.sin(a) * sp * H * 0.36 * out + 70 * e * e * (0.5 + sp);
      const al = Math.min(1, e / 0.08) * Math.max(0, 1 - Math.max(0, e - 1.4) / 1.2);
      if (al <= 0 || y > H + 20) continue;
      const s = (small ? 4 : 6) * (0.6 + sp) * (1 + 0.25 * Math.sin(e * 9 + i));
      g.fillStyle = hexA(i % 3 === 0 ? sub : i % 3 === 1 ? main : '#ffffff', al);
      g.save(); g.translate(x, y); g.rotate(e * (1.5 + sp * 2) + i);
      g.beginPath();
      for (let j = 0; j < 10; j++) { const rr = j % 2 ? s * 0.42 : s, aa = (j / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
      g.closePath(); g.fill(); g.restore();
    }
    // 5. 帯と文字
    const bk = Math.min(1, e / 0.35), bh = small ? 74 : 104, bw = W * (1 - Math.pow(1 - bk, 3));
    const bg = g.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0);
    bg.addColorStop(0, hexA(main, 0)); bg.addColorStop(0.2, hexA(main, 0.2)); bg.addColorStop(0.8, hexA(main, 0.2)); bg.addColorStop(1, hexA(main, 0));
    g.fillStyle = bg; g.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
    g.fillStyle = hexA(main, 0.9);
    g.fillRect(cx - bw / 2, cy - bh / 2 - 1, bw, 2); g.fillRect(cx - bw / 2, cy + bh / 2 - 1, bw, 2);
    const text = ap ? 'ALL PERFECT' : 'FULL COMBO';
    const fs = small ? 30 : 48;
    g.font = `900 ${fs}px "Orbitron", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const gap = fs * 0.28;
    const ws = [...text].map((ch) => g.measureText(ch).width);
    const total = ws.reduce((s, w) => s + w, 0) + gap * (ws.length - 1);
    let x = cx - total / 2;
    [...text].forEach((ch, i) => {
      const w = ws[i];
      const k = (e - 0.08 - i * 0.035) / 0.32;
      if (k > 0 && ch !== ' ') {
        const kk = Math.min(1, k);
        // 弾む: 大きく出て、少し縮みすぎてから戻る
        const sc = kk < 1 ? 1 + 1.6 * Math.pow(1 - kk, 2) - 0.12 * Math.sin(kk * Math.PI) : 1;
        const ly = cy - (1 - kk) * 26;
        g.save(); g.translate(x + w / 2, ly); g.scale(sc, sc);
        g.globalAlpha = Math.min(1, kk * 1.8);
        g.shadowColor = main; g.shadowBlur = 28;
        g.fillStyle = '#fff'; g.fillText(ch, 0, 0);
        g.shadowBlur = 0;
        g.lineWidth = 1.5; g.strokeStyle = hexA(main, 0.9); g.strokeText(ch, 0, 0);
        g.restore();
      }
      x += w + gap;
    });
    // 文字の上を光が横切る(AP は虹色)
    const sw = (e - 0.55) / 0.6;
    if (sw > 0 && sw < 1) {
      g.save();
      g.beginPath(); g.rect(cx - total / 2 - 10, cy - bh / 2, total + 20, bh); g.clip();
      g.globalCompositeOperation = 'lighter';
      const sx = cx - total / 2 - 60 + (total + 120) * sw;
      const lg = g.createLinearGradient(sx - 50, 0, sx + 50, 0);
      if (ap) { lg.addColorStop(0, 'rgba(255,90,200,0)'); lg.addColorStop(0.3, 'rgba(255,90,200,0.55)'); lg.addColorStop(0.5, 'rgba(255,255,160,0.8)'); lg.addColorStop(0.7, 'rgba(90,220,255,0.55)'); lg.addColorStop(1, 'rgba(90,220,255,0)'); }
      else { lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.7)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); }
      g.fillStyle = lg;
      g.transform(1, 0, -0.35, 1, cy * 0.35, 0);
      g.fillRect(sx - 50, cy - bh / 2, 100, bh);
      g.restore();
    }
    // 下の小さい字: コンボ数
    const ck = (e - 0.6) / 0.3;
    if (ck > 0) {
      g.globalAlpha = Math.min(1, ck);
      g.font = `700 ${small ? 13 : 17}px "Orbitron", sans-serif`;
      g.fillStyle = hexA(main, 0.95);
      g.fillText(`${this.maxCombo ?? this.combo ?? ''} COMBO${ap ? '  ・  NO GREAT, NO GOOD' : '  ・  NO MISS'}`, cx, cy + bh / 2 + (small ? 18 : 24));
    }
    g.restore();
  }

  // レーンの右に名札(上: クラス、下: 名前。右の細い列に「クラス」「名前」)。曲ファイルの nameTag: '5年3組'(名前はプレイヤー名)。1.102.0〜
  // クラスは数字を大きく、ほかの字(年・組)を小さく縦に並べる。右にすき間がない画面(縦のスマホなど)では出さない
  drawNameTag(g, W, H) {
    const G = this.geom();
    const top = H * 0.17;
    const laneRight = (y) => G.cx + 2 * G.laneW * Math.max(0, (y - G.hz) / (G.J - G.hz));
    let bh = H * 0.5, bw = bh / 3.3;
    const room = W - laneRight(top + bh) - 16 - 12;
    if (bw > room) { bw = room; bh = bw * 3.3; }
    if (bw < 44) return;
    const x0 = laneRight(top + bh) + 16 + Math.min(16, (room - bw) * 0.3), y0 = top;
    const lw = bw * 0.27, mw = bw - lw, h1 = bh * 0.4;
    g.save();
    g.translate(x0, y0);
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 10; g.shadowOffsetX = 3; g.shadowOffsetY = 3;
    g.fillStyle = '#eef8f6'; g.fillRect(0, 0, bw, bh);
    g.shadowColor = 'transparent';
    g.strokeStyle = '#6f93ad'; g.lineWidth = Math.max(1, bw * 0.015);
    g.beginPath(); g.moveTo(mw, 0); g.lineTo(mw, bh); g.moveTo(0, h1); g.lineTo(bw, h1); g.stroke();
    g.strokeStyle = '#4a4a4f'; g.lineWidth = Math.max(2, bw * 0.035); g.strokeRect(0, 0, bw, bh);
    g.fillStyle = '#16161a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const font = (px, hand) => (hand ? `400 ${Math.max(6, px)}px ${HAND_FONT}` : `500 ${Math.max(6, px)}px "Noto Sans JP", sans-serif`);
    // 縦に並べる(大きさは字ごと。全体が高さに入るように縮める。hand: 手書き風のフォント)
    const column = (chars, sizes, cx, y1, y2, hand = false) => {
      const gap = 0.12;
      let total = sizes.reduce((a, s) => a + s * (1 + gap), 0), k = Math.min(1, (y2 - y1) * 0.9 / total);
      let y = (y1 + y2) / 2 - (total * k) / 2;
      chars.forEach((ch, i) => {
        const px = sizes[i] * k;
        g.font = font(px, hand);
        y += (px * (1 + gap)) / 2;
        g.save(); g.translate(cx, y);
        if ('ー―‐-〜～…（）()「」'.includes(ch)) g.rotate(Math.PI / 2);
        g.fillText(ch, 0, 0); g.restore();
        y += (px * (1 + gap)) / 2;
      });
    };
    // 右の列の見出し
    const lab = lw * 0.55;
    column([...'クラス'], [lab, lab, lab], mw + lw / 2, 0, h1);
    column([...'名前'], [lab, lab], mw + lw / 2, h1, bh);
    // クラス(数字は大きく)
    const cls = [...String(this.nameTag.cls || '')];
    column(cls, cls.map((ch) => (/[0-9０-９A-Za-z]/.test(ch) ? mw * 0.62 : mw * 0.24)), mw / 2, 0, h1, true);
    // 名前(プレイヤー名)
    const nm = [...String(this.nameTag.name || '').slice(0, 16)];
    column(nm, nm.map(() => mw * 0.62), mw / 2, h1, bh, true);
    g.restore();
  }

  // 頭に「楕@横,縦,幅,高さ:」と書いた行: 楕円の吹き出し(クリーム色・黒いふち・左下に影)。数字は画面に対する%(横・縦は真ん中の位置)。
  // 縦長なら縦書き(「/」で列。右の列から左へ。「　」で1マスあける)、横長なら横書き(「/」で改行)。「,白」を足すと白地に罫線・黒い影。半透明
  drawOval(g, W, H, xp, yp, wp, hp, white, text) {
    const cx = (W * xp) / 100, cy = (H * yp) / 100, w = Math.max(20, (W * wp) / 100), h = Math.max(20, (H * hp) / 100);
    const rx = w / 2, ry = h / 2;
    const path = () => { // 手描きっぽく少しゆがんだ楕円
      g.beginPath();
      for (let k = 0; k <= 48; k++) {
        const a = (k / 48) * Math.PI * 2, q = 1 + 0.02 * Math.sin(a * 3 + 1) + 0.012 * Math.sin(a * 7 + 2);
        const x = cx + Math.cos(a) * rx * q, y = cy + Math.sin(a) * ry * q;
        if (k) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
    };
    g.save();
    g.globalAlpha = 0.9;
    // 影
    g.save();
    g.translate(white ? -w * 0.16 : -w * 0.025, white ? h * 0.035 : h * 0.045);
    path(); g.fillStyle = white ? '#000' : 'rgba(0,0,0,0.3)'; g.fill();
    g.restore();
    path(); g.fillStyle = white ? '#f7f6f2' : '#efe6cf'; g.fill();
    if (white) { // ノートの罫線
      g.save(); path(); g.clip();
      g.strokeStyle = '#c4b3ad'; g.lineWidth = Math.max(1, h * 0.004);
      const step = Math.max(10, h * 0.12);
      for (let y = cy - ry + step * 0.8; y < cy + ry; y += step) { g.beginPath(); g.moveTo(cx - rx, y); g.lineTo(cx + rx, y); g.stroke(); }
      g.restore();
    }
    path(); g.strokeStyle = '#111'; g.lineWidth = Math.max(3, Math.min(w, h) * 0.035); g.lineJoin = 'round'; g.stroke();
    g.fillStyle = '#16161a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const parts = text.split(/[\/／]/).map((x) => [...x.replace(/ /g, '　')]);
    const n = parts.length, m = Math.max(1, ...parts.map((x) => x.length));
    if (h > w) { // 縦書き
      const cell = Math.min((w * 0.5) / n, (h * 0.74) / m, H * 0.055);
      g.font = `400 ${cell * 0.92}px ${HAND_FONT}`;
      const ROT = 'ー―‐-〜～…（）()「」『』【】＝=→←', SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';
      const top = cy - (m * cell) / 2;
      parts.forEach((col, c) => {
        const x = cx + ((n - 1) / 2 - c) * cell * 1.15;
        col.forEach((ch, k) => {
          if (ch === '　') return;
          g.save(); g.translate(x, top + (k + 0.5) * cell);
          if ('、。，．,.'.includes(ch)) g.translate(cell * 0.3, -cell * 0.3);
          else if (SMALL.includes(ch)) g.translate(cell * 0.1, -cell * 0.1);
          if (ROT.includes(ch)) g.rotate(Math.PI / 2);
          g.fillText(ch, 0, 0); g.restore();
        });
      });
    } else { // 横書き
      const px = Math.min((w * 0.72) / m, (h * 0.6) / n, H * 0.055);
      g.font = `400 ${px}px ${HAND_FONT}`;
      parts.forEach((ln, k) => g.fillText(ln.join(''), cx, cy + (k - (n - 1) / 2) * px * 1.25));
    }
    g.restore();
    return true;
  }

  // 頭に「字@左,縦,字の高さ:」と書いた行: 好きな所に大きな手書きの字(数字は画面に対する%。左 = 字の左の端、縦 = 1行目の真ん中、字の高さ = 画面の高さに対して)。
  // 「/」で改行、行頭の「　」で字下げ。原曲は白い画面に黒い字だが、ゲームの背景は暗いので白い字に暗いふち。1文字ずつ少しゆらす・少し透ける。画面の幅に入らなければ縮める
  // 4つ目の数字(なくてもよい)は行の間(字の高さの何倍か。ふつうは 1.6)
  drawFreeText(g, W, H, xp, yp, sp, text, gap = 1.6) {
    const lines = text.split(/[\/／]/).map((x) => [...x]); // 半角スペースは字の6割、全角スペースは1字分あける
    const maxLen = Math.max(1, ...lines.map((x) => x.length));
    const x0 = (W * xp) / 100;
    const px = Math.max(10, Math.min((H * sp) / 100, (W * 0.97 - x0) / (maxLen * 1.02)));
    g.save();
    g.globalAlpha = 0.88;
    g.font = `400 ${px}px ${HAND_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let n = 0;
    lines.forEach((ln, k) => {
      const y = (H * yp) / 100 + k * px * gap;
      let x = x0;
      for (const ch of ln) {
        const cw = ch === '　' ? px : ch === ' ' ? px * 0.6 : g.measureText(ch).width;
        if (ch !== '　' && ch !== ' ') {
          const j1 = Math.sin(n * 12.9898 + 0.7), j2 = Math.sin(n * 78.233 + 2.2), j3 = Math.sin(n * 39.425 + 5.1);
          g.save();
          g.translate(x + cw / 2, y + j2 * px * 0.07);
          g.rotate(j1 * 0.1);
          g.scale(1 + j3 * 0.06, 1 - j3 * 0.04);
          g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = Math.max(3, px * 0.12); g.strokeText(ch, 0, 0);
          g.fillStyle = '#f5f6f2'; g.fillText(ch, 0, 0);
          g.restore();
          n++;
        }
        x += cw * 1.02;
      }
    });
    g.restore();
    return true;
  }

  // 頭に「ぐ:」と書いた行: ぐにゃぐにゃの横長の吹き出し(左が高く右が低い・下にくねったしっぽ・左下に黒い影)。画面の右上・少し透ける。
  // 字は横書きで、空白(「　」か半角)で区切った言葉ごとに少しずつ右下へ下げる。1文字ずつ傾き・高さ・大きさを少し変えて、手描きのぐにゃぐにゃにする(原曲の MV のとおり)
  drawWobble(g, W, H, text) {
    const w = Math.min(720, W - 16, Math.max(W * 0.62, Math.min(W * 0.95, 360))), h = w * 0.456; // スマホは画面に対して大きめ
    const x0 = W - w - Math.max(8, W * 0.03), y0 = H * 0.07; // 画面の右上
    // 形(原曲の画面をなぞった点。0〜1 の割合)
    const P = [[0.03, 0.24], [0.045, 0.155], [0.11, 0.12], [0.22, 0.075], [0.36, 0.036], [0.46, 0.05], [0.52, 0.13], [0.565, 0.195],
      [0.67, 0.19], [0.82, 0.23], [0.915, 0.295], [0.933, 0.41], [0.915, 0.56], [0.855, 0.595], [0.67, 0.555], [0.52, 0.52], [0.405, 0.53],
      [0.384, 0.575], [0.4, 0.655], [0.435, 0.735], [0.468, 0.795], [0.486, 0.845], [0.466, 0.885], [0.48, 0.93], [0.474, 0.962],
      [0.446, 0.968], [0.45, 0.925], [0.436, 0.885], [0.452, 0.84], [0.414, 0.78], [0.37, 0.69], [0.34, 0.585], [0.328, 0.47],
      [0.223, 0.425], [0.11, 0.448], [0.045, 0.39]];
    const path = (dx = 0, dy = 0) => {
      g.beginPath();
      const pt = (k) => [x0 + dx + P[(k + P.length) % P.length][0] * w, y0 + dy + P[(k + P.length) % P.length][1] * h];
      // 点のあいだを丸くつなぐ(中点を通る2次曲線)
      const m0 = pt(0), m1 = pt(1);
      g.moveTo((m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2);
      for (let k = 1; k <= P.length; k++) { const a = pt(k), b = pt(k + 1); g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      g.closePath();
    };
    g.save();
    g.globalAlpha = 0.94;
    path(-w * 0.014, h * 0.025); g.fillStyle = '#000'; g.fill();
    path(); g.fillStyle = '#fbfbfb'; g.fill();
    g.strokeStyle = '#000'; g.lineWidth = Math.max(2.5, w * 0.007); g.lineJoin = 'round'; g.stroke();
    // 字
    const words = text.split(/[　 ]+/).filter(Boolean);
    const chars = words.reduce((a, x) => a + [...x].length, 0) + (words.length - 1) * 0.6;
    const px = Math.min(h * 0.12, (w * 0.62) / Math.max(1, chars));
    g.font = `400 ${px}px ${HAND_FONT}`;
    g.fillStyle = '#111'; g.textAlign = 'left'; g.textBaseline = 'middle';
    let x = x0 + w * 0.245, y = y0 + h * 0.25;
    let n = 0;
    for (const wd of words) {
      for (const ch of wd) {
        // 字ごとに決まったゆらぎ(毎フレーム変わらないように、何文字目かから決める)
        const j1 = Math.sin(n * 12.9898 + 1.3), j2 = Math.sin(n * 78.233 + 4.1), j3 = Math.sin(n * 39.425 + 2.7);
        const cw = g.measureText(ch).width;
        g.save();
        g.translate(x + cw / 2, y + j2 * px * 0.16 + Math.sin(n * 0.9) * px * 0.08);
        g.rotate(j1 * 0.24);
        g.scale(1 + j3 * 0.16, 1 - j3 * 0.1);
        g.fillText(ch, -cw / 2, 0);
        g.restore();
        x += cw * (0.96 + j2 * 0.06);
        n++;
      }
      x += px * 0.6;
      y += h * 0.055;
    }
    g.restore();
    return true;
  }

  // 頭に「中:」と書いた行: 画面の真ん中に小さな手書きの字(原曲の MV の画面の真ん中の字幕。字の高さは画面の3.6%)。
  // 原曲は白い画面に黒い字だが、ゲームの背景は暗いので白い字に暗いふち。「/」で改行
  drawCenterText(g, W, H, text) {
    const lines = text.split(/[\/／]/).map((x) => x.replace(/ /g, '　'));
    const maxLen = Math.max(1, ...lines.map((x) => [...x].length));
    const px = Math.max(14, Math.min(H * 0.036, (W * 0.9) / maxLen));
    g.save();
    g.font = `400 ${px}px ${HAND_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if ('letterSpacing' in g) g.letterSpacing = `${Math.round(px * 0.15)}px`;
    const y1 = H * 0.56 - ((lines.length - 1) * px * 1.3) / 2;
    lines.forEach((ln, k) => {
      const y = y1 + k * px * 1.3;
      g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = Math.max(3, px * 0.22); g.strokeText(ln, W / 2, y);
      g.fillStyle = '#f4f5f2'; g.fillText(ln, W / 2, y);
    });
    g.restore();
    return true;
  }

  // 頭に「吹:」と書いた行: 画面の右下に丸い吹き出し(黒い太いふち・左下に灰色の影・しっぽは右)で横書き。「/」で改行、左ぞろえ
  // 行の中の「～」(か「〜」)から後ろは、字のかわりに手描きの波線(下にくぼんで、最後にぴょんと上がる)にし、その行の字は大きめ
  drawBubble(g, W, H, text) {
    const lines = text.split(/[\/／]/).map((x) => x.replace(/ /g, '　'));
    const bw = Math.min(W * 0.66, Math.max(H * 0.44, 220), 460), bh = bw * 0.78;
    const x0 = W - bw - Math.max(24, bw * 0.12), y0 = Math.min(H - bh - 16, H * 0.68);
    g.save();
    g.globalAlpha = 0.92;
    g.translate(x0, y0);
    // 形(角の大きい丸い四角 + 右下のしっぽ)
    const rr = bw * 0.2, ty = bh * 0.68;
    const shape = () => {
      g.beginPath();
      g.moveTo(rr, 0); g.lineTo(bw - rr, 0); g.quadraticCurveTo(bw, 0, bw, rr);
      g.lineTo(bw, ty - bh * 0.06); g.lineTo(bw + bw * 0.1, ty + bh * 0.02); g.lineTo(bw * 0.98, ty + bh * 0.1);
      g.quadraticCurveTo(bw, bh, bw - rr, bh); g.lineTo(rr, bh); g.quadraticCurveTo(0, bh, 0, bh - rr);
      g.lineTo(0, rr); g.quadraticCurveTo(0, 0, rr, 0); g.closePath();
    };
    g.save(); g.translate(-bw * 0.04, bh * 0.06); shape(); g.fillStyle = 'rgba(120,120,125,0.85)'; g.fill(); g.restore();
    shape(); g.fillStyle = '#ffffff'; g.fill();
    g.strokeStyle = '#111'; g.lineWidth = Math.max(2.5, bw * 0.014); g.lineJoin = 'round'; g.stroke();
    // 字
    const n = lines.length;
    const big = lines.map((x) => /[～〜]/.test(x));
    const lens = lines.map((x, k) => (big[k] ? [...x.split(/[～〜]/)[0]].length + 2.6 : [...x].length));
    const unit = Math.min((bw * 0.8) / Math.max(...lens.map((l, k) => l * (big[k] ? 1.5 : 1))), (bh * 0.8) / lines.reduce((a, x, k) => a + (big[k] ? 1.8 : 1.2), 0));
    g.fillStyle = '#111'; g.strokeStyle = '#111'; g.textAlign = 'left'; g.textBaseline = 'middle';
    const left = bw * 0.09;
    let y = bh * 0.5 - (lines.reduce((a, x, k) => a + (big[k] ? 1.8 : 1.2), 0) * unit) / 2;
    lines.forEach((ln, k) => {
      const px = unit * (big[k] ? 1.5 : 1), h = unit * (big[k] ? 1.8 : 1.2);
      y += h / 2;
      g.font = `400 ${px}px ${HAND_FONT}`;
      if (big[k]) {
        const head = ln.split(/[～〜]/)[0];
        g.fillText(head, left, y);
        // 波線: くぼみを2つ通って、最後に下へ落ちてから上へぴょんと上がり、横に伸ばす
        const sx = left + g.measureText(head).width + px * 0.05, ex = bw * 0.9, w = ex - sx, a = px * 0.26;
        g.lineWidth = Math.max(1.5, px * 0.07); g.lineCap = 'round';
        g.beginPath();
        g.moveTo(sx, y + a * 0.6);
        g.quadraticCurveTo(sx + w * 0.12, y - a * 1.4, sx + w * 0.25, y + a * 0.3);
        g.quadraticCurveTo(sx + w * 0.38, y - a * 1.0, sx + w * 0.52, y - a * 0.2);
        g.lineTo(sx + w * 0.6, y + a * 1.6);
        g.lineTo(sx + w * 0.7, y - a * 1.6);
        g.quadraticCurveTo(sx + w * 0.78, y - a * 0.4, ex, y - a * 0.5);
        g.stroke();
      } else g.fillText(ln, left, y);
      y += h / 2;
    });
    g.restore();
    return true;
  }

  // 頭に「大:」と書いた行: 画面の左上に大きな白い手書きの字(原曲の MV の画面全体の字幕。字の高さは画面の2割、左の端から)。「/」で改行
  drawBigText(g, W, H, text) {
    const lines = text.split(/[\/／]/).map((x) => x.replace(/ /g, '　'));
    const maxLen = Math.max(1, ...lines.map((x) => [...x].length));
    const px = Math.min(H * 0.2, (W * 0.94) / maxLen, (H * 0.5) / lines.length);
    g.save();
    g.font = `400 ${px}px ${HAND_FONT}`;
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if ('letterSpacing' in g) g.letterSpacing = `${Math.round(px * 0.1)}px`; // 原曲くらい字の間をあける
    const x = W * 0.012, y1 = H * 0.145;
    lines.forEach((ln, k) => {
      const y = y1 + k * px * 1.1;
      // 原曲の太い線に近づけるため、同じ色のふちで太らせる。うしろに少しずらした暗い影
      const d = px * 0.03;
      g.strokeStyle = g.fillStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = px * 0.04;
      g.strokeText(ln, x + d, y + d); g.fillText(ln, x + d, y + d);
      g.strokeStyle = g.fillStyle = '#f2f3f1';
      g.strokeText(ln, x, y); g.fillText(ln, x, y);
    });
    g.restore();
    return true;
  }

  // 頭に「皿:」と書いた行: お皿(白い楕円・黒いふち・内側に光の線・右下にピンクの影)に横書き。「/」で改行、行頭の「　」は字下げ
  // 置き場所はふつうの歌詞と同じ画面の上の真ん中(レーンに重なってよい)。ノーツが見えるように半透明。縦のスマホでも出す
  drawPlate(g, W, H, text) {
    const lines = text.split(/[\/／]/).map((x) => x.replace(/ /g, '　'));
    const pw = Math.min(360, W - 40, Math.max(W * 0.3, Math.min(W * 0.6, 230))), ph = pw * 0.46; // 狭い画面(スマホ)は字が読めるように画面に対して大きめ
    const cx = W / 2, cy = Math.max(H * 0.15, ph / 2 + 64);
    const rx = pw / 2, ry = ph / 2;
    g.save();
    g.globalAlpha = 0.72;
    // 影(右下にずらしたピンク)
    g.fillStyle = '#e3a79d';
    g.beginPath(); g.ellipse(cx + rx * 0.08, cy + ry * 0.16, rx, ry, 0, 0, Math.PI * 2); g.fill();
    // お皿
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = '#f1f7f3'; g.fill();
    g.strokeStyle = '#2c2c30'; g.lineWidth = Math.max(2.5, pw * 0.012); g.stroke();
    // 内側の光の線(左上と右下)
    g.strokeStyle = '#3a3a40'; g.lineWidth = Math.max(1.2, pw * 0.005); g.lineCap = 'round';
    g.beginPath(); g.ellipse(cx, cy, rx * 0.84, ry * 0.72, 0, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    g.beginPath(); g.ellipse(cx, cy, rx * 0.84, ry * 0.72, 0, Math.PI * 0.05, Math.PI * 0.85); g.stroke();
    // 字(手書き風。全体がお皿の内側に入る大きさ)
    const n = lines.length, maxLen = Math.max(...lines.map((x) => [...x].length));
    const px = Math.min(ph * 0.52 / n / 1.05 * (n > 1 ? 1.25 : 1), pw * 0.66 / Math.max(1, maxLen));
    g.font = `400 ${px}px ${HAND_FONT}`;
    g.fillStyle = '#16161a'; g.textBaseline = 'middle'; g.textAlign = 'left';
    // 行の幅は字下げも含めて測り、いちばん長い行を真ん中に置く(ほかの行は同じ左の端から)
    const widths = lines.map((x) => g.measureText(x).width), wmax = Math.max(...widths);
    const lh = px * 1.05, y1 = cy - ((n - 1) * lh) / 2;
    lines.forEach((x, k) => g.fillText(x, cx - wmax / 2, y1 + k * lh));
    g.restore();
    return true;
  }

  // 歌詞を原稿用紙の吹き出しで縦書きにする(曲ファイルの lyricStyle: 'genkou'。1.102.0〜)
  // 行の中を「/」で区切ると列が分かれる(右の列から左へ)。全角スペース「　」は1マスあける。例: 「集団下校/　僕は/　　孤立下校」
  // 吹き出しはレーンの左(しっぽがレーンのほうを向く)。行の時刻でぱっと出て、次の行の時刻まで出たまま(フェードなし)。
  // 「/」だけ(と空白)の行は「消す」の印で、その時刻から何も出さない。左にすき間がない画面(縦のスマホなど)は false を返し、ふつうの歌詞にする
  // 行の頭に「+」を付けると、前の字幕を消さずに重ねて出す(「+」が続けば、さかのぼって全部。古いものから描く)
  drawGenkou(g, W, H, t) {
    const L = this.lyrics;
    let i = -1;
    for (let k = 0; k < L.length; k++) { if (L[k][0] > t) break; if (!isBgLine(L[k][2])) i = k; } // 「背景:」の行は字幕にしない
    if (i < 0) return true;
    let from = i;
    while (from > 0 && /^[+＋]/.test(String(L[from][2]))) { from--; while (from > 0 && isBgLine(L[from][2])) from--; }
    let ok = true;
    for (let k = from; k <= i; k++) if (!isBgLine(L[k][2])) ok = this.drawSubtitle(g, W, H, String(L[k][2]).replace(/^[+＋]/, '')) && ok;
    return ok;
  }

  // 今の背景の色(「背景:#色」の行。なければ null)
  lyricBgAt(t) {
    const L = this.lyrics;
    if (!L) return null;
    let c = null;
    for (const x of L) { if (x[0] > t) break; if (isBgLine(x[2])) c = String(x[2]).replace(/^背景[:：]\s*/, '').trim() || null; }
    return c && /^#[0-9a-fA-F]{3,8}$|^[a-z]+$/.test(c) ? c : null;
  }

  // 字幕1つ(drawGenkou から)。頭の「吹:」「大:」「皿:」で形を選ぶ。何もなければ原稿用紙
  drawSubtitle(g, W, H, text) {
    const cur = [0, 0, text];
    if (!String(cur[2]).replace(/[\/／　\s]/g, '')) return true;
    const ov = /^楕@\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*(白))?\s*[:：]/.exec(cur[2]);
    if (ov) return this.drawOval(g, W, H, +ov[1], +ov[2], +ov[3], +ov[4], !!ov[5], String(cur[2]).slice(ov[0].length));
    const fr = /^字@\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?[:：]/.exec(cur[2]);
    if (fr) return this.drawFreeText(g, W, H, +fr[1], +fr[2], +fr[3], String(cur[2]).slice(fr[0].length), fr[4] ? +fr[4] : 1.6);
    if (/^ぐ[:：]/.test(cur[2])) return this.drawWobble(g, W, H, String(cur[2]).replace(/^ぐ[:：]/, ''));
    if (/^中[:：]/.test(cur[2])) return this.drawCenterText(g, W, H, String(cur[2]).replace(/^中[:：]/, ''));
    if (/^吹[:：]/.test(cur[2])) return this.drawBubble(g, W, H, String(cur[2]).replace(/^吹[:：]/, ''));
    if (/^大[:：]/.test(cur[2])) return this.drawBigText(g, W, H, String(cur[2]).replace(/^大[:：]/, ''));
    if (/^皿[:：]/.test(cur[2])) return this.drawPlate(g, W, H, String(cur[2]).replace(/^皿[:：]/, ''));
    const cols = String(cur[2]).split(/[\/／]/).map((c) => [...c.replace(/ /g, '　')]);
    const rows = Math.max(6, ...cols.map((c) => c.length)), nc = Math.max(3, cols.length);
    // 置ける場所: 画面の左端からレーンの左の端まで(奥ほどレーンが細いので、吹き出しの下の端の高さで測る)
    const G = this.geom();
    const top = H * 0.17, maxH = H * 0.5;
    const laneLeft = (y) => G.cx - 2 * G.laneW * Math.max(0, (y - G.hz) / (G.J - G.hz));
    let cell = Math.min(64, maxH / rows);
    for (let n = 0; n < 4; n++) cell = Math.min(cell, (laneLeft(top + cell * rows) - 16 - 28) / (nc + 0.35));
    if (cell < 15) return false;
    const bw = cell * nc, bh = cell * rows, tail = cell * 0.55;
    const x0 = laneLeft(top + bh) - 16 - tail - bw, y0 = top;
    g.save();
    g.translate(x0, y0);
    // 吹き出し(しっぽは右、上から3マス目のあたり)
    const ty = cell * 2.3;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(bw, 0); g.lineTo(bw, ty);
    g.lineTo(bw + tail, ty - cell * 0.05); g.lineTo(bw, ty + cell * 0.45);
    g.lineTo(bw, bh); g.lineTo(0, bh); g.closePath();
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 10; g.shadowOffsetX = 3; g.shadowOffsetY = 3;
    g.fillStyle = '#eef8f6'; g.fill();
    g.shadowColor = 'transparent';
    // マス目
    g.strokeStyle = '#6f93ad'; g.lineWidth = Math.max(1, cell * 0.03);
    g.beginPath();
    for (let c = 1; c < nc; c++) { g.moveTo(c * cell, 0); g.lineTo(c * cell, bh); }
    for (let r = 1; r < rows; r++) { g.moveTo(0, r * cell); g.lineTo(bw, r * cell); }
    g.stroke();
    g.strokeStyle = '#4a4a4f'; g.lineWidth = Math.max(2, cell * 0.08); g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(bw, 0); g.lineTo(bw, ty);
    g.lineTo(bw + tail, ty - cell * 0.05); g.lineTo(bw, ty + cell * 0.45);
    g.lineTo(bw, bh); g.lineTo(0, bh); g.closePath(); g.stroke();
    // 文字(全部いっぺんに出す)
    const shown = Infinity;
    let n = 0;
    g.fillStyle = '#16161a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `400 ${Math.round(cell * 0.7)}px ${HAND_FONT}`;
    const ROT = 'ー―‐-〜～…‥（）()「」『』【】〈〉《》［］[]＝=→←';
    const SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';
    for (let c = 0; c < cols.length; c++) {
      const cx = bw - (c + 0.5) * cell;
      for (let r = 0; r < cols[c].length; r++) {
        const ch = cols[c][r];
        if (ch === '　') continue;
        if (n++ >= shown) break;
        const cy = (r + 0.5) * cell;
        g.save();
        g.translate(cx, cy);
        if ('、。，．,.'.includes(ch)) g.translate(cell * 0.3, -cell * 0.3);
        else if (SMALL.includes(ch)) g.translate(cell * 0.1, -cell * 0.1);
        if (ROT.includes(ch)) g.rotate(Math.PI / 2);
        g.fillText(ch, 0, 0);
        g.restore();
      }
      if (n >= shown) break;
    }
    g.restore();
    return true;
  }

  // 歌詞(画面の上のほうに今の行、その下に次の行を小さく)。歌っている所までを曲の色でぬる
  drawLyrics(g, W, H, t, small) {
    const L = this.lyrics;
    let i = -1;
    for (let k = 0; k < L.length; k++) { if (L[k][0] - 0.3 <= t) i = k; else break; }
    // 今の行: 歌い終わって 1.2 秒たつか、次の行が出るまで
    // 原稿用紙の書き方(「/」で列を分ける・「　」でマスをあける)の歌詞を横書きで出すときは、区切りを空白にする
    const flat = (x) => {
      if (!x || this.lyricStyle !== 'genkou') return x;
      if (isBgLine(x?.[2])) return null; // 「背景:」の行は字幕にしない
      const s = String(x[2]).replace(/^[+＋]/, '').replace(/^[楕字]@[^:：]*[:：]/, '').replace(/^[皿大吹中ぐ][:：]/, '').split(/[\/／]/).map((c) => c.replace(/^[　 ]+/, '')).join(' ').trim();
      return s ? [x[0], x[1], s] : null; // 「/」だけの行(消す印)は出さない
    };
    const cur = flat(i >= 0 && t < Math.min(L[i][1] + 1.2, (L[i + 1]?.[0] ?? 1e9) - 0.3) ? L[i] : null);
    const nx = flat(L[i + 1]);
    const showNext = nx && nx[0] - t < 4;
    if (!cur && !showNext) return;
    const y = H * (small ? 0.16 : 0.14);
    const big = small ? 18 : 26, sm = small ? 12 : 15;
    const font = (w, px) => `${w} ${px}px "Noto Sans JP", sans-serif`;
    const fit = (text, w, px) => { let p = px; g.font = font(w, p); while (g.measureText(text).width > W - 40 && p > 10) { p -= 1; g.font = font(w, p); } return p; };
    g.save();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    if (cur) {
      const fade = Math.min(1, (t - (cur[0] - 0.3)) / 0.25, ((L[i + 1]?.[0] ?? 1e9) - 0.3 - t) / 0.2, (cur[1] + 1.2 - t) / 0.4);
      g.globalAlpha = Math.max(0, fade);
      const px = fit(cur[2], 800, big);
      const w = g.measureText(cur[2]).width, x = W / 2 - w / 2;
      g.fillStyle = 'rgba(4,8,22,0.55)';
      g.fillRect(x - 14, y - px * 0.85, w + 28, px * 1.7);
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(cur[2], x, y);
      g.fillStyle = 'rgba(235,240,255,0.95)'; g.fillText(cur[2], x, y);
      // 歌っている所までをぬる
      const k = Math.max(0, Math.min(1, (t - cur[0]) / Math.max(0.2, cur[1] - 0.35 - cur[0])));
      if (k > 0) {
        g.save(); g.beginPath(); g.rect(x, y - px, w * k, px * 2); g.clip();
        g.fillStyle = this.color; g.shadowColor = this.color; g.shadowBlur = 10; g.fillText(cur[2], x, y);
        g.restore();
      }
    }
    if (showNext) {
      g.globalAlpha = Math.min(0.75, (4 - (nx[0] - t)) / 1.0 * 0.75);
      const px = fit(nx[2], 600, sm);
      const w = g.measureText(nx[2]).width;
      g.fillStyle = 'rgba(200,215,255,0.9)';
      g.fillText(nx[2], W / 2 - w / 2, y + (small ? 24 : 32));
    }
    g.restore();
  }

  // チュートリアルの説明(画面上のほうに大きく)
  drawCaption(g, W, H, t, small) {
    const c = this.captions.find((x) => t >= x.t && t < x.until);
    if (!c) return;
    const a = Math.min(1, (t - c.t) / 0.35, (c.until - t) / 0.35);
    const y = H * (small ? 0.2 : 0.18);
    g.save();
    g.globalAlpha = Math.max(0, a);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 ${small ? 17 : 24}px "Noto Sans JP", sans-serif`;
    const w1 = g.measureText(c.text).width;
    g.font = `500 ${small ? 11 : 14}px "Noto Sans JP", sans-serif`;
    const w2 = c.sub ? g.measureText(c.sub).width : 0;
    const bw = Math.min(W - 20, Math.max(w1, w2) + 48), bh = c.sub ? (small ? 62 : 78) : (small ? 40 : 52);
    g.fillStyle = 'rgba(4,8,22,0.82)';
    g.fillRect(W / 2 - bw / 2, y - bh / 2, bw, bh);
    g.fillStyle = this.color; g.fillRect(W / 2 - bw / 2, y - bh / 2, bw, 2); g.fillRect(W / 2 - bw / 2, y + bh / 2 - 2, bw, 2);
    g.font = `800 ${small ? 17 : 24}px "Noto Sans JP", sans-serif`;
    g.fillStyle = '#fff'; g.shadowColor = this.color; g.shadowBlur = 12;
    g.fillText(c.text, W / 2, c.sub ? y - (small ? 11 : 14) : y);
    g.shadowBlur = 0;
    if (c.sub) {
      g.font = `500 ${small ? 11 : 14}px "Noto Sans JP", sans-serif`;
      g.fillStyle = 'rgba(210,225,255,0.9)';
      g.fillText(c.sub, W / 2, y + (small ? 14 : 18), W - 30);
    }
    g.restore();
  }

  // みんなでライブ: 左側にみんなのコンボ(数秒おきに更新)
  drawRivals(g, W, small, perfNow) {
    const list = this.rivals();
    if (!list.length) return;
    const rows = list.slice().sort((a, b) => b.combo - a.combo).slice(0, 8);
    const x = 14, y0 = small ? 60 : 72, rh = small ? 15 : 18, w = small ? 120 : 160;
    g.save();
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(4,8,22,0.55)';
    g.fillRect(x, y0, w, 16 + rows.length * rh + 4);
    g.fillStyle = hexA(this.color, 0.8); g.fillRect(x, y0, 2, 16 + rows.length * rh + 4);
    g.font = `700 ${small ? 8 : 9}px "Orbitron", sans-serif`;
    g.fillStyle = `rgba(255,90,140,${0.6 + 0.4 * Math.sin(perfNow / 300)})`;
    g.textAlign = 'left';
    g.beginPath(); g.arc(x + 11, y0 + 9, 2.5, 0, Math.PI * 2); g.fill();
    g.fillText('LIVE', x + 17, y0 + 9);
    g.fillStyle = 'rgba(160,180,230,0.7)';
    g.textAlign = 'right';
    g.fillText('COMBO', x + w - 8, y0 + 9);
    rows.forEach((r, i) => {
      const y = y0 + 16 + i * rh + rh / 2;
      if (r.me) { g.fillStyle = hexA(this.color, 0.16); g.fillRect(x + 2, y - rh / 2, w - 2, rh); }
      g.textAlign = 'left';
      g.font = `${r.me ? 700 : 500} ${small ? 10 : 12}px "Noto Sans JP", sans-serif`;
      g.fillStyle = r.me ? '#fff' : 'rgba(210,225,255,0.85)';
      let name = r.name;
      while (name.length > 1 && g.measureText(name).width > w - 64) name = name.slice(0, -1);
      g.fillText((i + 1) + ' ' + (name !== r.name ? name + '…' : name), x + 8, y);
      g.textAlign = 'right';
      g.font = `800 ${small ? 10 : 12}px "Orbitron", sans-serif`;
      g.fillStyle = r.done ? '#ffd25e' : r.me ? this.color : '#9fe8ff';
      g.fillText(r.done ? 'FIN' : String(r.combo), x + w - 8, y);
    });
    g.restore();
  }

  // 現在の画面座標から、どのレーンか
  // x, y はキャンバス内の座標。「回転」中は、画面の回転を戻した位置で考える(上下反転は横位置に影響しない)
  laneAt(x, y = null) {
    const G = this.geom();
    const a = ((this.view?.spin || 0) * Math.PI) / 180;
    let k = 1; // 遠近の縮み(1 = 判定ラインの幅)
    if (a) {
      const dx = x - G.W / 2, dy = (y ?? G.J) - G.H / 2;
      x = G.W / 2 + dx * Math.cos(a) + dy * Math.sin(a);
      // 回転中は、画面に見えているのがレーンの奥側のことが多い(縦長の画面で90度など)ので、その高さでのレーン幅で考える
      const fc = Math.cos(Math.min(1, this.view.flip || 0) * Math.PI); // 上下反転の縮み(render と同じ)
      const yy = G.H / 2 + (-dx * Math.sin(a) + dy * Math.cos(a)) / (Math.abs(fc) > 0.05 ? fc : 1);
      k = Math.max(Z_J / Z_FAR, Math.min(1, (yy - G.hz) / (G.J - G.hz)));
    }
    const l = Math.floor((x - G.cx) / (G.laneW * k * (this.view?.zoom || 1)) + 2); // ズーム中は判定ラインのレーン幅も変わる
    return Math.max(0, Math.min(3, l));
  }

  // タッチで押したレーンの一覧。edge(0〜0.5)を渡すと、2つのレーンの境目から レーン幅×edge 以内を押したとき、両隣の2レーンを返す(1.87.0〜)
  // キーボードなら2つのキーを同時に押せるので、スマホでも1本の指で同時押しを取れるようにする
  lanesAt(x, y = null, edge = 0) {
    const l = this.laneAt(x, y);
    if (!edge || this.view?.spin) return [l]; // 回転中は位置の計算が複雑なので1レーンだけ
    const G = this.geom(), p = (x - G.cx) / (G.laneW * (this.view?.zoom || 1)) + 2, f = p - Math.floor(p);
    if (p < 0 || p > 4) return [l];
    if (f < edge && l >= 1) return [l - 1, l];
    if (f > 1 - edge && l <= 2) return [l, l + 1];
    return [l];
  }
}

export const DIFF_COLOR = { easy: '#6dffb0', normal: '#ffd25e', hard: '#ff5a8a', extra: '#c06bff', inferno: '#ff7a45', custom: '#c49bff', test: '#9fe8ff' };

// extraMs: 編成の判定サポートで PERFECT/GREAT 幅を広げる量
function judgeOf(d, extraMs = 0) {
  const a = Math.abs(d), x = extraMs / 1000;
  if (a <= W_PERFECT + x) return 'PERFECT';
  if (a <= W_GREAT + x) return 'GREAT';
  if (a <= W_GOOD) return 'GOOD';
  return 'MISS';
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
