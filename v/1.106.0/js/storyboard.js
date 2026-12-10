// 譜面中の演出(図形・文字・画像が出てきて動く)。ギミックの1つとして type: 'obj' で書く
// 曲ファイル(拍で書く):
//   { beat: 32, type: 'obj', beats: 8, shape: 'star', layer: 'back', color: '#ff3df0',
//     from: { x: 0.2, y: 0.3, s: 0.15, r: 0, a: 1 },   // 出たときの状態
//     to:   { x: 0.8, y: 0.3, s: 0.3, r: 360, a: 0 },  // 消えるときの状態(省略で from のまま)
//     keys: [{ beat: 36, x: 0.5, y: 0.7, ease: 'out' }], // 途中の形(任意。拍は曲の頭からの拍)
//     ease: 'inout', pulse: 0.2, spin: 90 }
// 譜面メーカー(秒で保存): beat → t、beats → dur、keys の beat → t
// 値:
//   x, y  画面の横・縦の割合(0〜1。0.5 が真ん中)
//   s     大きさ(画面の短い辺の割合)
//   r     回転(度)
//   a     不透明度(0〜1)
// shape: circle 丸 / ring 輪 / rect 四角 / tri 三角 / diamond ひし形 / star 星 / cross バツ / line 線 / text 文字(text) / image 画像(src)
// layer: back(レーンの後ろ) / front(ノーツの前。邪魔をするギミックにもなるので、不透明度は 0.9 まで)
// ease: linear / in / out / inout / back / bounce
// pulse: 拍ごとにふくらむ量(0〜1)、spin: 回り続ける速さ(度/秒)、fill: false で線だけ、add: true で光を足す(重なると明るく)
// fadeIn / fadeOut: 出る・消えるときにふわっとさせる秒(省略で 0.12)
// 画像は data:image/... か、サイトの中の img/ から始まる場所だけ(外のサイトの画像は読まない)

export const SHAPES = ['circle', 'ring', 'rect', 'tri', 'diamond', 'star', 'cross', 'line', 'text', 'image'];
export const SHAPE_NAMES = { circle: '丸', ring: '輪', rect: '四角', tri: '三角', diamond: 'ひし形', star: '星', cross: 'バツ', line: '線', text: '文字', image: '画像' };
export const EASES = { linear: 'まっすぐ', in: 'だんだん速く', out: 'すっと止まる', inout: 'なめらか', back: '少し行き過ぎて戻る', bounce: '弾む' };
const PROPS = ['x', 'y', 's', 'r', 'a'];
const DEF = { x: 0.5, y: 0.5, s: 0.2, r: 0, a: 1 };

const EASE = {
  linear: (k) => k,
  in: (k) => k * k * k,
  out: (k) => 1 - Math.pow(1 - k, 3),
  inout: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  back: (k) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
  bounce: (k) => {
    const n = 7.5625, d = 2.75;
    if (k < 1 / d) return n * k * k;
    if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
    if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
    return n * (k -= 2.625 / d) * k + 0.984375;
  },
};

// 読んでよい画像の場所か(外のサイトは読まない)
export const safeSrc = (src) => typeof src === 'string' && (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src) || /^img\/[\w\-./]+\.(png|jpe?g|webp|gif)$/.test(src) && !src.includes('..'));
const IMGS = new Map();
function imgOf(src) {
  if (!safeSrc(src)) return null;
  let im = IMGS.get(src);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = src; IMGS.set(src, im); }
  return im;
}
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const clampP = (p, base) => ({
  x: num(p?.x, base.x, -1, 2), y: num(p?.y, base.y, -1, 2), s: num(p?.s, base.s, 0, 3), r: num(p?.r, base.r, -7200, 7200), a: num(p?.a, base.a, 0, 1),
});
const color = (c, d) => (typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : d);

// ギミックの配列から演出を取り出して、秒にそろえる
export function buildStoryboard(gimmicks, bpm) {
  const spb = 60 / bpm;
  const out = [];
  for (const g of gimmicks || []) {
    if (g?.type !== 'obj' || !SHAPES.includes(g.shape)) continue;
    const t0 = g.t ?? (g.beat || 0) * spb;
    const t1 = t0 + Math.max(0.05, g.dur ?? (g.beats || 1) * spb);
    const from = clampP(g.from, DEF);
    const frames = [{ t: t0, ...from, ease: 'linear' }];
    for (const k of g.keys || []) {
      const t = k.t ?? (k.beat != null ? k.beat * spb : NaN);
      if (!(t > t0 && t < t1)) continue;
      frames.push({ t, ...clampP(k, frames[frames.length - 1]), ease: EASE[k.ease] ? k.ease : g.ease });
    }
    frames.sort((a, b) => a.t - b.t);
    frames.push({ t: t1, ...clampP(g.to, frames[frames.length - 1]), ease: g.ease });
    const front = g.layer === 'front';
    const o = {
      t0, t1, frames, shape: g.shape, front,
      color: color(g.color, '#5ef2ff'), fill: g.fill !== false, add: !!g.add,
      text: String(g.text ?? '').slice(0, 40), img: g.shape === 'image' ? imgOf(g.src) : null,
      pulse: num(g.pulse, 0, 0, 1), spin: num(g.spin, 0, -1440, 1440),
      fadeIn: num(g.fadeIn, 0.12, 0, 4), fadeOut: num(g.fadeOut, 0.12, 0, 4),
      amax: front ? 0.9 : 1,
    };
    if (o.shape === 'image' && !o.img) continue;
    out.push(o);
  }
  out.sort((a, b) => a.t0 - b.t0);
  return out.length ? { list: out, spb, back: out.some((o) => !o.front), front: out.some((o) => o.front) } : null;
}

// t 秒での状態
function stateAt(o, t, spb) {
  const f = o.frames;
  let i = 0;
  while (i < f.length - 2 && f[i + 1].t <= t) i++;
  const a = f[i], b = f[i + 1];
  const k = (EASE[b.ease] || EASE.linear)(Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t))));
  const p = {};
  for (const key of PROPS) p[key] = a[key] + (b[key] - a[key]) * k;
  p.r += o.spin * (t - o.t0);
  if (o.pulse > 0) { const ph = ((t % spb) + spb) % spb; p.s *= 1 + o.pulse * Math.exp(-ph / 0.11); }
  let fade = 1;
  if (o.fadeIn > 0) fade = Math.min(fade, (t - o.t0) / o.fadeIn);
  if (o.fadeOut > 0) fade = Math.min(fade, (o.t1 - t) / o.fadeOut);
  p.a = Math.max(0, Math.min(o.amax, p.a * Math.max(0, Math.min(1, fade))));
  return p;
}

function path(g, shape, R) {
  g.beginPath();
  if (shape === 'circle' || shape === 'ring') g.arc(0, 0, R, 0, Math.PI * 2);
  else if (shape === 'rect') g.rect(-R, -R, R * 2, R * 2);
  else if (shape === 'tri') { for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 3; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } g.closePath(); }
  else if (shape === 'diamond') { g.moveTo(0, -R); g.lineTo(R * 0.7, 0); g.lineTo(0, R); g.lineTo(-R * 0.7, 0); g.closePath(); }
  else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.45 : R; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }
  else if (shape === 'cross') { const w = R * 0.28; for (const s of [1, -1]) { g.moveTo(-R * 0.85, -R * 0.85 * s); g.lineTo(R * 0.85, R * 0.85 * s); } g.lineWidth = w; }
  else if (shape === 'line') { g.moveTo(-R, 0); g.lineTo(R, 0); }
}

function drawOne(g, o, p, W, H) {
  if (p.a <= 0.003 || p.s <= 0) return;
  const m = Math.min(W, H), R = (p.s * m) / 2;
  g.save();
  g.globalAlpha = p.a;
  if (o.add) g.globalCompositeOperation = 'lighter';
  g.translate(p.x * W, p.y * H);
  if (p.r) g.rotate((p.r * Math.PI) / 180);
  g.fillStyle = o.color; g.strokeStyle = o.color;
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (o.shape === 'text') {
    g.font = `900 ${Math.max(6, R * 2)}px "Noto Sans JP", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (o.fill) g.fillText(o.text, 0, 0); else { g.lineWidth = Math.max(1, R * 0.08); g.strokeText(o.text, 0, 0); }
  } else if (o.shape === 'image') {
    const im = o.img;
    if (im.complete && im.naturalWidth) { const h = R * 2, w = (h * im.naturalWidth) / im.naturalHeight; g.drawImage(im, -w / 2, -h / 2, w, h); }
  } else {
    g.lineWidth = Math.max(1.5, R * 0.12);
    path(g, o.shape, R);
    if (o.shape === 'cross' || o.shape === 'line') { if (o.shape === 'cross') g.lineWidth = R * 0.28; g.stroke(); }
    else if (o.shape === 'ring' || !o.fill) g.stroke();
    else g.fill();
  }
  g.restore();
}

// layer: 'back' か 'front'
export function drawStoryboard(g, sb, t, W, H, layer) {
  if (!sb || !sb[layer]) return;
  const front = layer === 'front';
  for (const o of sb.list) {
    if (o.t0 > t) break;
    if (t >= o.t1 || o.front !== front) continue;
    drawOne(g, o, stateAt(o, t, sb.spb), W, H);
  }
}
