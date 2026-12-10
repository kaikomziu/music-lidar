// ガチャ演出の背景(canvas)。meta.js の showGachaResult が作る
// - 解析中(scan): 立体のクリスタルが上から落ちてきて弾み、まわりの光を吸い込みながら回る。奥から3Dの六角形のトンネルと星空が流れてくる。
//   ★3以上は途中でクリスタルの色が 青 → ピンク → 金 と「昇格」し、そのたびに衝撃波と画面の揺れ(onShake)
// - 結果(result): クリスタルが割れて3Dの破片が手前に飛び散り、光の輪・(★3以上は)光の柱が立つ。そのあと上から星が降り続ける
// - burst(x, y, レア): カードが出た所で星を飛ばす(★4は光の柱と揺れも)
// 白い全画面の点滅は使わない(色つきの光が1回ふわっと広がるだけ。光に敏感な人への配慮)。prefers-reduced-motion のときは作らない(meta.js 側)

const TAU = Math.PI * 2;
const COLORS = { 1: '#8fa3c8', 2: '#5ef2ff', 3: '#ff4fd8', 4: '#ffd25e' };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// 3Dクリスタル(上下に伸びた形)。頂点・辺・面
const CR = (() => {
  const v = [[0, -1.55, 0], [0, 1.45, 0]];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; v.push([Math.cos(a), -0.25, Math.sin(a)]); }
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU; v.push([Math.cos(a) * 0.82, 0.38, Math.sin(a) * 0.82]); }
  const e = [], f = [];
  for (let i = 0; i < 6; i++) {
    const a = 2 + i, b = 2 + ((i + 1) % 6), c = 8 + i, d = 8 + ((i + 1) % 6);
    e.push([0, a], [a, b], [a, c], [c, b], [c, d], [c, 1]);
    f.push([0, b, a], [a, b, c], [b, d, c], [c, d, 1]);
  }
  return { v, e, f };
})();

function starPath(g, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
}
const rot3 = ([x, y, z], ax, ay, az = 0) => {
  let x1 = x * Math.cos(ay) - z * Math.sin(ay), z1 = x * Math.sin(ay) + z * Math.cos(ay);
  const y1 = y * Math.cos(ax) - z1 * Math.sin(ax); z1 = y * Math.sin(ax) + z1 * Math.cos(ax);
  const x2 = x1 * Math.cos(az) - y1 * Math.sin(az), y2 = x1 * Math.sin(az) + y1 * Math.cos(az);
  return [x2, y2, z1];
};

// box: 結果の画面、best: いちばん高いレア、dur: 解析中の長さ(ミリ秒)、onShake(強さ): 画面を揺らす
// onColor(レア): 昇格で色が変わったとき(meta.js が輪の色と文字を変える)
// onLand(): クリスタルが着地した(効果音用)
// surprise: ★4の「逆転昇格」。最後まで★3とまったく同じに進み(色・時刻・速さ)、twist() でピタッと止まってひびから金の光がもれ、upgrade(4) で金になる
export function createGachaFx(box, best, { dur = 2000, onShake = () => {}, onColor = () => {}, onLand = () => {}, surprise = false } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'gr-fx';
  cv.setAttribute('aria-hidden', 'true');
  box.prepend(cv);
  const g = cv.getContext('2d');
  const final = COLORS[best] || COLORS[2];
  // 昇格: はじめは青(★1だけは灰色)。★3以上は途中で色が上がる
  const steps = best >= 4 && !surprise ? [[0, 2], [0.42, 3], [0.74, 4]] : best >= 3 ? [[0, 2], [0.45, 3]] : [[0, best]]; // ★3(と逆転昇格)は早めにピンクにして、★3らしさを長く見せる
  const fast = best >= 4 && !surprise; // 逆転昇格のときは、速さも★3と同じにする(見分けられないように)
  let twistAt = 0, twistT0 = 0, cracks = [];
  let col = COLORS[steps[0][1]], stepIdx = 0, flashC = col;
  let W = 0, H = 0, dpr = 1, raf = 0, last = performance.now(), phase = 'scan', phaseAt = last, gone = false;
  const startAt = last;
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  };
  resize();
  addEventListener('resize', resize);
  const center = () => [W / 2, H * 0.43];

  const field = Array.from({ length: Math.min(320, Math.round((W * H) / 3800)) }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random(), pz: 0 }));
  const tunnel = Array.from({ length: 9 }, (_, i) => ({ z: 0.15 + i * 0.11, rot: i * 0.3 }));
  const meteors = [], parts = [], shards = [], waves = [], pillars = [], suck = [];
  let meteorT = 0, fallT = 0, flash = 0;

  const addMeteor = () => {
    const fromTop = Math.random() < 0.6;
    meteors.push({ x: fromTop ? Math.random() * W * 1.2 : W + 20, y: fromTop ? -20 : Math.random() * H * 0.6, v: 1000 + Math.random() * 900, len: 110 + Math.random() * 220, c: Math.random() < 0.65 ? col : '#ffffff', w: 1.2 + Math.random() * 2.2 });
  };
  const addFall = (c = final) => {
    parts.push({ x: Math.random() * W, y: -20, vx: (Math.random() - 0.5) * 40, vy: 70 + Math.random() * 130, r: 5 + Math.random() * (best >= 4 ? 12 : 8), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 3, flip: Math.random() * TAU, vf: 2 + Math.random() * 4, sway: Math.random() * TAU, c, life: 1e9, at: performance.now(), fall: true });
  };
  const burst = (x, y, rarity, n) => {
    const c = COLORS[rarity] || final;
    for (let i = 0; i < n && parts.length < 700; i++) {
      const a = Math.random() * TAU, sp = (rarity >= 4 ? 320 : 200) * (0.35 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, r: 3 + Math.random() * (rarity >= 3 ? 8 : 4), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8, flip: Math.random() * TAU, vf: 4 + Math.random() * 6, sway: 0, c: Math.random() < 0.25 ? '#ffffff' : c, life: 1000 + Math.random() * 800, at: performance.now(), g: 280 });
    }
  };
  const shock = (x, y, c = col, big = 1) => waves.push({ x, y, c, at: performance.now(), big });
  const pillar = (x, c, w = 1) => pillars.push({ x, c, w, at: performance.now() });
  // クリスタルが割れて、3Dの破片が手前に飛ぶ
  const shatter = (n) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, b = (Math.random() - 0.5) * Math.PI, sp = 1.2 + Math.random() * 2.6;
      shards.push({ p: [0, 0, 0], v: [Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp - 0.4, Math.sin(a) * Math.cos(b) * sp - 1.4], r: [Math.random() * TAU, Math.random() * TAU, 0], vr: [(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 0], s: 0.08 + Math.random() * 0.2, c: Math.random() < 0.3 ? '#ffffff' : final, at: performance.now() });
    }
  };

  function frame() {
    if (gone) return;
    const now = performance.now(); // rAF の時刻は少し前の値なので、shock などで覚えた時刻と比べると負になる。ここで取り直す
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const pt = (now - phaseAt) / 1000, k = Math.min(1, (now - startAt) / dur); // k: 解析中の進み 0〜1
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const [cx, cy] = center(), f = Math.min(W, H) * 0.9, M = Math.min(W, H);

    // 昇格
    if (phase === 'scan' && stepIdx + 1 < steps.length && k >= steps[stepIdx + 1][0]) {
      stepIdx++;
      upgradeTo(steps[stepIdx][1]);
    }
    const tw = phase === 'twist' ? (now - twistAt) / 1000 : 0; // 逆転昇格: 止まってからの秒

    // 色つきの光(ふわっと広がって消える)
    if (flash > 0) {
      const [r, gg, b] = rgb(flashC);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.8);
      gr.addColorStop(0, `rgba(${r},${gg},${b},${flash})`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - dt * 0.9);
    }

    // 3Dの六角形トンネル(解析中は速く、結果ではゆっくり)
    const speed = phase === 'scan' ? 0.15 + k * k * (fast ? 2.2 : 1.6) : phase === 'twist' ? (col === COLORS[4] ? 2.6 : 0.004) : 0.06; // 逆転昇格: ピタッと止まり、金になったら一気に飛ぶ
    g.lineWidth = 2;
    for (const r of tunnel) {
      r.z -= speed * dt * 0.6; r.rot += dt * (phase === 'scan' ? 0.4 + k * 2 : phase === 'twist' ? 0.01 : 0.2);
      if (r.z <= 0.12) { r.z += 0.99; }
      const R = (M * 0.16) / r.z, a = Math.min(1, (1.1 - r.z) * 1.2) * (phase === 'scan' || phase === 'twist' ? 0.55 : 0.18);
      g.globalAlpha = a; g.strokeStyle = col;
      g.beginPath();
      for (let i = 0; i <= 6; i++) { const t = r.rot + (i / 6) * TAU; const x = cx + Math.cos(t) * R, y = cy + Math.sin(t) * R * 0.92; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;

    // 星空ワープ
    g.lineCap = 'round';
    for (const s of field) {
      s.pz = s.z;
      s.z -= speed * dt;
      if (s.z <= 0.02) { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; s.pz = 1; continue; }
      const sx = cx + (s.x / s.z) * f * 0.5, sy = cy + (s.y / s.z) * f * 0.5;
      const px = cx + (s.x / s.pz) * f * 0.5, py = cy + (s.y / s.pz) * f * 0.5;
      if (sx < -50 || sx > W + 50 || sy < -50 || sy > H + 50) { s.z = 0; continue; }
      g.strokeStyle = s.x * s.y > 0.15 ? col : '#ffffff';
      g.globalAlpha = Math.min(1, (1 - s.z) * 1.4) * 0.85;
      g.lineWidth = Math.max(0.6, (1 - s.z) * 3);
      g.beginPath(); g.moveTo(px, py); g.lineTo(sx + 0.01, sy); g.stroke();
    }
    g.globalAlpha = 1;

    // 流れ星
    meteorT -= dt;
    if (meteorT <= 0 && phase !== 'twist') { addMeteor(); meteorT = phase === 'scan' ? 0.06 + Math.random() * 0.16 : 0.4 + Math.random() * 0.8; }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.x -= m.v * 0.6 * dt; m.y += m.v * 0.8 * dt;
      const tx = m.x + m.len * 0.6, ty = m.y - m.len * 0.8;
      const gr = g.createLinearGradient(m.x, m.y, tx, ty);
      gr.addColorStop(0, m.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.strokeStyle = gr; g.lineWidth = m.w;
      g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(tx, ty); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(m.x, m.y, m.w * 1.4, 0, TAU); g.fill();
      if (m.y > H + 300 || m.x < -300) meteors.splice(i, 1);
    }

    // 光の柱
    for (let i = pillars.length - 1; i >= 0; i--) {
      const p = pillars[i], a = Math.max(0, (now - p.at) / 1600);
      if (a >= 1) { pillars.splice(i, 1); continue; }
      const w = M * 0.12 * p.w * (a < 0.15 ? a / 0.15 : 1);
      const [r, gg, b] = rgb(p.c);
      const gr = g.createLinearGradient(p.x - w, 0, p.x + w, 0);
      const al = (1 - a) * 0.75;
      gr.addColorStop(0, `rgba(${r},${gg},${b},0)`); gr.addColorStop(0.5, `rgba(255,255,255,${al})`); gr.addColorStop(0.62, `rgba(${r},${gg},${b},${al * 0.8})`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      g.fillStyle = gr; g.fillRect(p.x - w, 0, w * 2, H);
    }

    // 吸い込まれる光(解析中)
    if (phase === 'scan') {
      for (let i = 0; i < 3 + Math.round(k * 6); i++) { const a = Math.random() * TAU, d = M * (0.35 + Math.random() * 0.4); suck.push({ a, d, v: 0.6 + Math.random() * 0.8 + k, c: Math.random() < 0.3 ? '#fff' : col }); }
    }
    for (let i = suck.length - 1; i >= 0; i--) {
      const s = suck[i];
      const d0 = s.d; s.d -= s.v * M * dt; s.a += dt * 1.5;
      if (s.d <= M * 0.04 || phase !== 'scan') { suck.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, (M * 0.75 - s.d) / (M * 0.3)) * 0.9;
      g.strokeStyle = s.c; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(cx + Math.cos(s.a - 0.06) * d0, cy + Math.sin(s.a - 0.06) * d0); g.lineTo(cx + Math.cos(s.a) * s.d, cy + Math.sin(s.a) * s.d); g.stroke();
    }
    g.globalAlpha = 1;

    // 立体のクリスタル(解析中): 上から落ちてきて弾む → 回りながら震える
    if (phase === 'scan' || phase === 'twist') {
      // 逆転昇格: 回転がすっと止まる
      const t = phase === 'twist' ? twistT0 + 0.35 * (1 - Math.exp(-tw * 3)) : (now - startAt) / 1000;
      const drop = Math.min(1, t / 0.75);
      // 落下と弾み(easeOutBounce)
      const bounce = (x) => { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; };
      const yOff = -(1 - bounce(drop)) * (cy + M * 0.3);
      const R = M * 0.13 * (1 + k * 0.3);
      const shake = phase === 'twist' ? M * 0.004 * (1 + tw * 4) : k > 0.5 ? (k - 0.5) * M * 0.012 : 0;
      const ox = cx + (Math.random() - 0.5) * shake, oy = cy + yOff + (Math.random() - 0.5) * shake;
      const ay = t * (1 + t * 1.4), ax = 0.35 + Math.sin(t * 1.3) * 0.15;
      const P = CR.v.map((p) => { const q = rot3(p, ax, ay); const s = 3.4 / (3.4 + q[2]); return [ox + q[0] * R * s, oy + q[1] * R * s, q[2], q]; });
      // 後ろの光
      const glow = g.createRadialGradient(ox, oy, 0, ox, oy, R * 2.6);
      const [r0, g0, b0] = rgb(col);
      glow.addColorStop(0, `rgba(${r0},${g0},${b0},${0.35 + k * 0.4})`); glow.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
      g.fillStyle = glow; g.fillRect(ox - R * 2.6, oy - R * 2.6, R * 5.2, R * 5.2);
      // 面(奥から順に。光の当たり方で明るさを変える)
      const faces = CR.f.map((fc) => {
        const [a, b, c] = fc.map((i) => P[i][3]);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const nl = Math.hypot(...n) || 1;
        const light = Math.abs((n[0] * -0.4 + n[1] * -0.6 + n[2] * -0.7) / nl); // 面の向きの表裏はそろえていないので絶対値
        return { fc, z: (a[2] + b[2] + c[2]) / 3, light, front: n[2] < 0 };
      }).sort((x, y) => y.z - x.z);
      for (const fa of faces) {
        const [a, b, c] = fa.fc.map((i) => P[i]);
        const L = 0.25 + fa.light * 0.75;
        g.fillStyle = `rgba(${Math.round(r0 * L + 255 * fa.light * 0.35)},${Math.round(g0 * L + 255 * fa.light * 0.35)},${Math.round(b0 * L + 255 * fa.light * 0.35)},0.9)`; // 奥から順に塗るので、手前の面が上に重なって立体に見える
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fill();
      }
      g.save(); g.shadowColor = col; g.shadowBlur = 16; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.3;
      for (const [a, b] of CR.e) { if ((P[a][2] + P[b][2]) / 2 > 0.2) continue; g.beginPath(); g.moveTo(P[a][0], P[a][1]); g.lineTo(P[b][0], P[b][1]); g.stroke(); }
      g.restore();
      // 逆転昇格: ひびが広がり、すき間から金の光がもれる
      if (phase === 'twist' && col !== COLORS[4]) {
        const pr = Math.min(1, tw / 0.9);
        const gl = g.createRadialGradient(ox, oy, 0, ox, oy, R * 3.2);
        gl.addColorStop(0, `rgba(255,210,94,${0.15 + pr * 0.5})`); gl.addColorStop(1, 'rgba(255,210,94,0)');
        g.fillStyle = gl; g.fillRect(ox - R * 3.2, oy - R * 3.2, R * 6.4, R * 6.4);
        g.save(); g.strokeStyle = '#fff6c8'; g.shadowColor = '#ffd25e'; g.shadowBlur = 14; g.lineWidth = 2.2; g.lineJoin = 'round';
        for (const c of cracks) {
          const n = Math.max(1, Math.round(c.length * Math.min(1, pr * 1.4 - c.delay)));
          if (pr * 1.4 - c.delay <= 0) continue;
          g.beginPath();
          for (let j = 0; j < n; j++) { const [x, y] = c[j]; j ? g.lineTo(ox + x * R, oy + y * R) : g.moveTo(ox + x * R, oy + y * R); }
          g.stroke();
        }
        g.restore();
        if (Math.random() < 0.3 + pr * 0.6) burst(ox + (Math.random() - 0.5) * R, oy + (Math.random() - 0.5) * R * 1.6, 4, 1);
      }
      if (drop === 1 && !landed) { landed = true; onLand(); shock(cx, cy, col, 0.6); onShake(1); burst(cx, cy + R, 2, 18); }
    }

    // 3Dの破片
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i], age = (now - s.at) / 1000;
      if (age > 1.8) { shards.splice(i, 1); continue; }
      s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt; s.v[1] += 1.2 * dt;
      s.r[0] += s.vr[0] * dt; s.r[1] += s.vr[1] * dt;
      const zz = 3 + s.p[2];
      if (zz < 0.3) { shards.splice(i, 1); continue; }
      const sc = (M * 0.45) / zz;
      const tri = [[0, -1, 0], [0.9, 0.7, 0], [-0.9, 0.6, 0.2]].map((p) => rot3(p.map((x) => x * s.s), s.r[0], s.r[1]));
      const lit = 0.4 + 0.6 * Math.abs(Math.cos(s.r[0]) * Math.cos(s.r[1]));
      g.globalAlpha = Math.min(1, (1.8 - age) / 0.6);
      g.fillStyle = s.c; g.shadowColor = s.c; g.shadowBlur = 12;
      g.beginPath();
      tri.forEach((q, j) => { const x = cx + (s.p[0] + q[0]) * sc, y = cy + (s.p[1] + q[1]) * sc; j ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.closePath(); g.fill();
      g.fillStyle = `rgba(255,255,255,${(lit - 0.4) * 0.8})`; g.fill();
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;

    // 光の輪
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], a = Math.max(0, (now - w.at) / (900 * w.big + 300));
      if (a >= 1) { waves.splice(i, 1); continue; }
      g.globalAlpha = (1 - a) * 0.85;
      g.strokeStyle = w.c; g.lineWidth = (3 + (1 - a) * 10) * w.big;
      g.beginPath(); g.arc(w.x, w.y, Math.max(W, H) * 0.8 * w.big * (1 - (1 - a) ** 3), 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;

    if (phase === 'result') {
      fallT -= dt;
      const rate = [0, 2, 4, 8, 14][best] || 3;
      if (fallT <= 0 && parts.length < 700) { addFall(best >= 4 && Math.random() < 0.3 ? '#ffffff' : final); fallT = 1 / rate; }
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], age = now - p.at;
      if (age > p.life || p.y > H + 40) { parts.splice(i, 1); continue; }
      if (p.fall) { p.sway += dt * 1.6; p.x += (p.vx + Math.sin(p.sway) * 30) * dt; }
      else { p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g * dt; p.x += p.vx * dt; }
      p.y += p.vy * dt;
      p.rot += p.vr * dt; p.flip += p.vf * dt;
      const fade = p.fall ? 1 : Math.min(1, (p.life - age) / 300);
      g.save();
      g.translate(p.x, p.y); g.rotate(p.rot); g.scale(Math.cos(p.flip), 1);
      g.globalAlpha = fade * (0.55 + 0.45 * Math.abs(Math.cos(p.flip)));
      g.fillStyle = p.c; g.shadowColor = p.c; g.shadowBlur = 10;
      starPath(g, p.r); g.fill();
      g.restore();
    }
  }
  let landed = false;
  // 昇格: 色を変えて、衝撃波・星・揺れ
  function upgradeTo(r) {
    const [cx, cy] = center();
    col = COLORS[r]; flashC = col; flash = r >= 4 && phase === 'twist' ? 0.65 : 0.5;
    shock(cx, cy, col, r >= 4 && phase === 'twist' ? 1.2 : 0.8); burst(cx, cy, r, r >= 4 && phase === 'twist' ? 90 : 40); onShake(r >= 4 ? (phase === 'twist' ? 3 : 2) : 1); onColor(r);
    if (r >= 4 && phase === 'twist') { pillar(cx, COLORS[4], 1.2); setTimeout(() => !gone && shock(cx, cy, '#ffffff', 1), 120); }
  }
  raf = requestAnimationFrame(frame);

  return {
    // 結果に切り替える: クリスタルが割れて破片・星・光の輪・光の柱
    // 逆転昇格: ピタッと止めて、ひびを入れる(このあと upgrade(4) → reveal())
    twist() {
      if (phase !== 'scan') return;
      phase = 'twist'; twistAt = performance.now(); twistT0 = (twistAt - startAt) / 1000;
      meteors.length = 0;
      cracks = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * TAU + Math.random() * 0.6, pts = [[0, 0]];
        let x = (Math.random() - 0.5) * 0.2, y = (Math.random() - 0.5) * 0.3;
        for (let j = 0; j < 6; j++) { x += Math.cos(a) * 0.17 + (Math.random() - 0.5) * 0.12; y += Math.sin(a) * 0.24 + (Math.random() - 0.5) * 0.12; pts.push([x, y]); }
        pts.delay = Math.random() * 0.4;
        return pts;
      });
      onShake(1);
    },
    upgrade(r) { upgradeTo(r); },
    reveal() {
      if (phase === 'result') return;
      phase = 'result'; phaseAt = performance.now();
      col = final; flashC = final; flash = best >= 3 ? 0.6 : 0.4;
      const [cx, cy] = center();
      shock(cx, cy, final, 1.2);
      setTimeout(() => !gone && shock(cx, cy, '#ffffff', 0.9), 140);
      if (best >= 3) setTimeout(() => !gone && shock(cx, cy, final, 1.4), 300);
      shatter([0, 30, 45, 80, 140][best]);
      burst(cx, cy, best, [0, 30, 50, 100, 180][best]);
      if (best >= 3) { pillar(cx, final, best >= 4 ? 1.6 : 1); if (best >= 4) { pillar(cx - W * 0.28, final, 0.7); pillar(cx + W * 0.28, final, 0.7); } }
      onShake(best >= 4 ? 3 : best >= 3 ? 2 : 1);
      for (let i = 0; i < [0, 6, 10, 20, 36][best]; i++) addFall();
    },
    burst(x, y, rarity) {
      burst(x, y, rarity, [0, 8, 16, 34, 70][rarity] ?? 10);
      if (rarity >= 3) shock(x, y, COLORS[rarity], rarity >= 4 ? 0.7 : 0.4);
      if (rarity >= 4) { pillar(x, COLORS[4], 0.8); onShake(2); flashC = COLORS[4]; flash = 0.35; }
    },
    destroy() { gone = true; cancelAnimationFrame(raf); removeEventListener('resize', resize); cv.remove(); },
  };
}
