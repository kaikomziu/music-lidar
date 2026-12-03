// MATH CORE / 180 BPM(変拍子・ソフラン・演出てんこ盛り): 7/8・9/8・5/4・6/8・15/16・13/16 を行き来する。
// テンポが 180 → 90(半分)→ だんだん 180 へ戻る → 135 → 180 と変わり、ノーツの流れる速さもぴったり合わせる(ソフラン)。
// 流れる速さは 1 倍より速くしない(半分・3/4・止まる・加速して戻るだけ)。
// 曲の中は「曲の拍 M」で書き、W(M) で実際の拍(180BPM の拍)に直す。ギミックも同じ W で置くので、音とずれない。
// カメラ(左右・上下・ズーム)・回転・揺れ・フラッシュ・図形の演出があるので photosensitive: true。
// フラッシュは 1 秒に 3 回未満(いちばん詰まっても 2 拍おき)

// ---- テンポの地図: 曲の拍 M → 実際の拍 ----
// M 0〜58: 180 / M 58〜78: 90(半分) / M 78〜96: 90 から 180 へ加速 / M 96〜154: 180(152〜154 は譜面が止まる)
// M 154〜178: 135 / M 178〜: 180
const SEG = [[0, 0, 1], [58, 58, 2], [96, 122, 1], [154, 180, 4 / 3], [178, 212, 1]];
export function W(M) {
  // 加速(実拍 98〜122 の 24 拍で、速さが 0.5 → 1 にまっすぐ上がる。曲の拍はその積分)
  if (M >= 78 && M < 96) return 98 + 48 * (-0.5 + Math.sqrt(0.25 + (M - 78) / 24));
  let g = SEG[0];
  for (const sg of SEG) if (M >= sg[0]) g = sg;
  return g[1] + (M - g[0]) * g[2];
}
const L = (M, d) => W(M + d) - W(M); // 曲の拍 M から d 拍ぶんの、実際の拍の長さ

// ---- 和音・フレーズ ----
const CH = { Dm: 'D3+F3+A3', Bb: 'Bb2+D3+F3', Gm: 'G2+Bb2+D3', A: 'A2+C#3+E3', C: 'C3+E3+G3', F: 'F2+A2+C3', Eb: 'Eb3+G3+Bb3' };
const RT = { Dm: 'D2', Bb: 'Bb1', Gm: 'G1', A: 'A1', C: 'C2', F: 'F1', Eb: 'Eb2' };
// 7/8 のアルペジオ(8分 7つ)
const ARP7 = { Dm: 'D5 A5 F5 A5 D6 A5 F5', Bb: 'D5 F5 Bb5 F5 D6 F5 Bb5', Gm: 'D5 G5 Bb5 G5 D6 Bb5 G5', A: 'C#5 E5 A5 E5 C#6 A5 E5' };
// A メロのリフ(16分)。7/8 = 14、9/8 = 18
const RIFF = [
  'D5 . F5 D5 A5 . G5 F5 . E5 F5 . A4 .',
  'D5 . F5 D5 Bb5 . A5 G5 . F5 G5 . D5 .',
  'G5 . Bb5 G5 D6 . C6 Bb5 . A5 Bb5 . G5 .',
  'A5 . G5 A5 C#6 . E6 . C#6 A5 . G5 F5 E5 . C#5 E5 .',
];
// サビのフック(7/8 × 4小節)
const HOOK = [
  'D5 - F5 - A5 . G5 F5 - E5 D5 - C5 .',
  'D5 - F5 - A5 . C6 Bb5 - A5 G5 - A5 .',
  'Bb5 - A5 - G5 . F5 E5 - F5 G5 - A5 .',
  'D6 - . C6 - . A5 - . G5 - F5 E5 .',
];
// 2回目のサビ: 7/8・7/8・13/16・15/16(フリジアンの Eb で暗く)
const HOOK2 = [
  'D5 - F5 - A5 . G5 F5 - Eb5 D5 - C5 .',
  'D5 - F5 - A5 . C6 Bb5 - A5 G5 - Eb5 .',
  'Bb5 - A5 - G5 . F5 Eb5 - F5 G5 - A5',
  'D6 - . C6 - . Bb5 - . A5 - G5 F5 Eb5 D5',
];
// 6/8 の落ち(8分 6つ)
const KEYS6 = ['D5 - F5 - Bb5 -', 'C5 - F5 A5 - -', 'Bb4 - D5 - G5 F5', 'F5 - - E5 D5 -', 'D5 - F5 - Bb5 D6', 'C6 - Bb5 - G5 E5', 'E5 - - C#5 - -', 'A4 - - - - -'];

// ---- ギミック(実際の拍で置く) ----
const at = (M, type, o = {}, dM = 0) => ({ beat: W(M), type, beats: dM ? L(M, dM) : 0, ...o });
const obj = (M, dM, o) => ({ beat: W(M), type: 'obj', beats: L(M, dM), ...o });
function gimmicks() {
  const g = [];
  const P = '#ff2f6d', C = '#3df2ff', Y = '#ffe14d', V = '#b46bff';
  // --- イントロ(7/8): 遠くから寄っていく。タイトルの文字と、両脇で回る三角 ---
  g.push(at(0, 'zoom', { to: 0.8 }), at(0, 'pitch', { to: -20 }));
  g.push(at(0, 'zoom', { to: 1 }, 28), at(0, 'pitch', { to: 0 }, 28));
  g.push(obj(0, 28, { shape: 'text', text: 'POLYGON FRACTURE', layer: 'back', color: P, add: true, pulse: 0.06, fadeIn: 1.5,
    from: { x: 0.5, y: 0.3, s: 0.07, a: 0.3 }, to: { x: 0.5, y: 0.26, s: 0.09, a: 0.55 }, ease: 'linear' }));
  g.push(obj(7, 21, { shape: 'tri', layer: 'back', color: C, add: true, fill: false, spin: 60, pulse: 0.15, from: { x: 0.12, y: 0.5, s: 0.18, a: 0.5 }, fadeIn: 1 }));
  g.push(obj(7, 21, { shape: 'tri', layer: 'back', color: P, add: true, fill: false, spin: -60, pulse: 0.15, from: { x: 0.88, y: 0.5, s: 0.18, a: 0.5 }, fadeIn: 1 }));
  // --- A メロ(7/8・9/8): 小節ごとに輪、カメラを左右へ少し ---
  g.push(at(28, 'flash', { to: 0.7 }));
  const barsA = [3.5, 3.5, 3.5, 4.5, 3.5, 3.5, 3.5, 4.5];
  let m = 28;
  barsA.forEach((d, i) => {
    g.push(obj(m, 2, { shape: 'ring', layer: 'back', color: i % 2 ? C : P, add: true, from: { s: 0.08, a: 0.9 }, to: { s: 1.3, a: 0 }, ease: 'out' }));
    m += d;
  });
  g.push(at(28, 'yaw', { to: 12 }, 2), at(43, 'yaw', { to: -12 }, 2));
  // --- 半分のテンポ(5/4・90): 速さ 0.5。レーンが起き上がり、拍で画面が揺れ、輪がこちらへ飛んでくる ---
  g.push(at(58, 'speed', { to: 0.5 }), at(58, 'flash', { to: 1 }));
  g.push(at(58, 'pitch', { to: 35 }, 1.5), at(58, 'zoom', { to: 1.12 }, 1.5), at(58, 'yaw', { to: 0 }, 1));
  for (let b = 0; b < 4; b++) {
    const M0 = 58 + b * 5;
    g.push(at(M0, 'shake', { to: 0.6 }, 0.1), at(M0 + 0.25, 'shake', { to: 0 }, 0.75));
    g.push(at(M0 + 2, 'shake', { to: 0.45 }, 0.1), at(M0 + 2.25, 'shake', { to: 0 }, 0.6));
    g.push(obj(M0, 2.5, { shape: 'ring', layer: 'front', color: b % 2 ? C : P, add: true, from: { s: 0.06, a: 0.85 }, to: { s: 2.2, a: 0 }, ease: 'in' }));
    g.push(obj(M0, 5, { shape: 'tri', layer: 'back', color: b % 2 ? V : P, add: true, pulse: 0.2, from: { x: 0.5, y: 0.42, s: 0.75, r: b * 30, a: 0.18 }, to: { x: 0.5, y: 0.42, s: 0.9, r: b * 30 + 40, a: 0.05 } }));
    if (b) g.push(at(M0, 'flash', { to: 0.4 }));
  }
  // --- 加速(9/8): 90 から 180 へ。レーンが寝ていき、星がだんだん速く横切る。最後はフラッシュを詰める ---
  g.push(at(78, 'speed', { to: 1 }, 18), at(78, 'pitch', { to: -8 }, 18), at(78, 'zoom', { to: 0.9 }, 18));
  [78, 82.5, 87, 91.5].forEach((M0, i) => {
    g.push(obj(M0, 4.5, { shape: 'star', layer: 'back', color: [Y, C, P, V][i], add: true, spin: i % 2 ? -240 : 240,
      from: { x: i % 2 ? 1.15 : -0.15, y: 0.2 + i * 0.06, s: 0.12, a: 0.9 }, to: { x: i % 2 ? -0.15 : 1.15, y: 0.3, s: 0.08, a: 0.9 }, ease: 'in' }));
  });
  for (let k = 0; k < 4; k++) g.push(at(91.5 + k * (4.5 / 4) * (k < 2 ? 1 : 1), 'flash', { to: 0.2 + k * 0.1 }));
  // --- サビ1(7/8 × 16): ドンと寄って戻る。2小節ごとにカメラが左右へ振れる。ひし形が手前へ飛んでくる ---
  g.push(at(96, 'flash', { to: 1 }), at(96, 'zoom', { to: 1.35 }), at(96, 'zoom', { to: 1 }, 1.5), at(96, 'pitch', { to: 0 }, 1));
  for (let k = 0; k < 8; k++) {
    const M0 = 96 + k * 7;
    g.push(at(M0, 'yaw', { to: k % 2 ? -20 : 20 }, 1.5));
    if (k) g.push(at(M0, 'flash', { to: 0.45 }));
    g.push(obj(M0, 2, { shape: 'ring', layer: 'back', color: k % 2 ? C : P, add: true, from: { s: 0.1, a: 1 }, to: { s: 1.6, a: 0 }, ease: 'out' }));
    if (k % 2 === 1) g.push(obj(M0 + 3.5, 3, { shape: 'diamond', layer: 'front', color: k % 4 === 1 ? Y : C, add: true, spin: 200,
      from: { x: 0.5, y: 0.38, s: 0.04, a: 0.85 }, to: { x: k % 4 === 1 ? 0.2 : 0.8, y: 0.6, s: 1.1, a: 0 }, ease: 'in' }));
  }
  g.push(obj(117, 10, { shape: 'text', text: 'FRACTURE', layer: 'front', color: P, fill: false,
    from: { x: 1.4, y: 0.14, s: 0.1, a: 0.6 }, to: { x: -0.4, y: 0.14, s: 0.1, a: 0.6 }, ease: 'linear' }));
  g.push(obj(124, 28, { shape: 'star', layer: 'back', color: V, add: true, spin: 45, pulse: 0.25, from: { x: 0.5, y: 0.3, s: 0.35, a: 0.22 }, fadeIn: 1, fadeOut: 1 }));
  g.push(at(138, 'spin', { to: 360 }, 7)); // 2小節かけて1回転(元の向きに戻る)
  g.push(at(150, 'yaw', { to: 0 }, 2));
  // --- 止まる(2拍)→ 135 の 6/8: レーンを寝かせて遠くから眺める。大きな月が上がる ---
  g.push(at(152, 'stop', {}, 2), at(152, 'flash', { to: 0.8 }));
  g.push(at(154, 'speed', { to: 0.75 }), at(154, 'pitch', { to: -25 }, 3), at(154, 'zoom', { to: 0.88 }, 3));
  g.push(obj(154, 24, { shape: 'circle', layer: 'back', color: '#ff86b0', from: { x: 0.5, y: 0.6, s: 0.45, a: 0 }, to: { x: 0.5, y: 0.25, s: 0.55, a: 0.3 }, ease: 'out', fadeOut: 1 }));
  g.push(obj(154, 24, { shape: 'ring', layer: 'back', color: '#ffffff', add: true, pulse: 0.12, from: { x: 0.5, y: 0.6, s: 0.52, a: 0 }, to: { x: 0.5, y: 0.25, s: 0.62, a: 0.35 }, ease: 'out', fadeOut: 1 }));
  for (let k = 0; k < 6; k++) g.push(obj(155 + k * 3.5, 6, { shape: 'tri', layer: 'back', color: k % 2 ? C : V, add: true, fill: false, spin: k % 2 ? 30 : -30,
    from: { x: 0.1 + ((k * 0.37) % 0.8), y: 0.75, s: 0.06, a: 0 }, to: { x: 0.1 + ((k * 0.37) % 0.8), y: 0.1, s: 0.1, a: 0.5 }, ease: 'linear' }));
  g.push(at(172, 'pitch', { to: 0 }, 6), at(172, 'zoom', { to: 0.85 }, 6));
  // --- 盛り上げ(15/16 × 4): 寄りながらレーンが起き上がる。小節ごとにフラッシュが強くなる ---
  g.push(at(178, 'speed', { to: 1 }), at(178, 'zoom', { to: 1.25 }, 15), at(178, 'pitch', { to: 20 }, 15));
  for (let k = 0; k < 4; k++) {
    g.push(at(178 + k * 3.75, 'flash', { to: 0.2 + k * 0.15 }));
    g.push(obj(178 + k * 3.75, 2, { shape: 'ring', layer: 'front', color: [C, P, Y, '#ffffff'][k], add: true, from: { s: 0.05, a: 0.8 }, to: { s: 2, a: 0 }, ease: 'in' }));
  }
  // --- サビ2(7/8・7/8・13/16・15/16 × 4): 全部入り。小節ごとにカメラが振れ、回転して、レーンが横へ逃げる ---
  g.push(at(193, 'flash', { to: 1 }), at(193, 'zoom', { to: 1 }, 0.75), at(193, 'pitch', { to: 0 }, 1));
  const cyc = [3.5, 3.5, 3.25, 3.75];
  m = 193;
  for (let c = 0; c < 4; c++) {
    cyc.forEach((d, i) => {
      const k = c * 4 + i;
      g.push(at(m, 'yaw', { to: k % 2 ? -25 : 25 }, 1));
      if (i === 0) {
        if (c) g.push(at(m, 'flash', { to: 0.6 }));
        g.push(at(m, 'shake', { to: 0.5 }, 0.1), at(m + 0.25, 'shake', { to: 0 }, 0.75));
        g.push(obj(m, 3, { shape: 'diamond', layer: 'front', color: c % 2 ? Y : P, add: true, spin: -220,
          from: { x: 0.5, y: 0.38, s: 0.04, a: 0.85 }, to: { x: c % 2 ? 0.85 : 0.15, y: 0.55, s: 1.2, a: 0 }, ease: 'in' }));
      } else if (i === 2) g.push(at(m, 'flash', { to: 0.35 }));
      g.push(obj(m, 2, { shape: 'ring', layer: 'back', color: [P, C, Y, V][i], add: true, from: { s: 0.1, a: 1 }, to: { s: 1.5, a: 0 }, ease: 'out' }));
      m += d;
    });
  }
  g.push(obj(193, 56, { shape: 'star', layer: 'back', color: P, add: true, spin: -60, pulse: 0.3, from: { x: 0.5, y: 0.3, s: 0.42, a: 0.2 }, fadeIn: 0.5, fadeOut: 1 }));
  g.push(obj(214, 12, { shape: 'text', text: 'POLYGON FRACTURE', layer: 'front', color: C, fill: false,
    from: { x: 1.6, y: 0.13, s: 0.08, a: 0.6 }, to: { x: -0.6, y: 0.13, s: 0.08, a: 0.6 }, ease: 'linear' }));
  g.push(at(207, 'spin', { to: 720 }, 14)); // 1周期かけてもう1回転
  g.push(at(235, 'shift', { to: -0.8 }, 1), at(238.5, 'shift', { to: 0.8 }, 1.5), at(242, 'shift', { to: 0 }, 1));
  g.push(at(242, 'spin', { to: 360 }, 3.5)); // 逆に1回転して元の向き
  // --- アウトロ(5/8): 正面に戻って少し寄る。最後の一発で光って引く ---
  g.push(at(249, 'yaw', { to: 0 }, 2), at(249, 'pitch', { to: 0 }, 2), at(249, 'zoom', { to: 1.15 }, 10));
  g.push(at(259, 'flash', { to: 1 }), at(259, 'zoom', { to: 0.7 }, 2));
  g.push(obj(259, 2, { shape: 'ring', layer: 'front', color: '#ffffff', add: true, from: { s: 0.05, a: 0.9 }, to: { s: 2.4, a: 0 }, ease: 'out' }));
  g.push(obj(259, 2, { shape: 'star', layer: 'back', color: Y, add: true, spin: 180, from: { s: 0.1, a: 1 }, to: { s: 1.4, a: 0 }, ease: 'out' }));
  return g;
}

export default {
  id: 'polygon-fracture',
  urlId: 'pwkkrtwjv', // 曲ページのURL (music/pwkkrtwjv/)。公開後は変えない
  title: 'Polygon Fracture',
  artist: 'MUSIC LiDAR',
  genre: 'MATH CORE',
  bpm: 180,
  color: '#ff2f6d',
  levels: { easy: 5, normal: 10, hard: 14 },
  preview: 122,
  photosensitive: true,
  chart: {
    easy: { minGap: 0.3, maxNps: 3.2 },
    normal: { minGap: 0.16, maxNps: 6.2, chordP: 0.3 },
    hard: { minGap: 0.083, maxNps: 11, minScore: 0.7, chordP: 0.42, chordMax: 3, sameGap: 0.083 },
  },
  gimmicks: gimmicks(),
  compose(s) {
    // 曲の拍 M で鳴らす小道具(中で W に直す)
    const hit = (type, M, vel = 1) => s[type](W(M), vel);
    const nt = (type, M, n, d, vel = 1) => {
      if (type === 'pad' || type === 'stab') s[type](W(M), n.split('+'), L(M, d), vel);
      else for (const x of n.split('+')) s[type](W(M), x, L(M, d), vel);
    };
    // 16分の文字列のドラム(長さは小節の長さ。X 強 / x 普通 / g ゴースト)
    const drum = (M0, map) => {
      for (const [type, p0] of Object.entries(map)) {
        const p = p0.replace(/[\s|]/g, '');
        for (let i = 0; i < p.length; i++) {
          const c = p[i];
          if (c === '.') continue;
          hit(type, M0 + i / 4, c === 'X' ? 1 : c === 'g' ? 0.4 : 0.8);
        }
      }
    };
    // メロディ(seq と同じ書き方: 音名 / - で伸ばす / . で休み)。step は曲の拍
    const mel = (type, M0, step, str, vel = 1) => {
      const t = str.split(/[\s|]+/).filter(Boolean);
      for (let i = 0; i < t.length; i++) {
        if (t[i] === '-' || t[i] === '.') continue;
        let n = 1;
        while (t[i + n] === '-') n++;
        nt(type, M0 + i * step, t[i], n * step * 0.95, vel);
      }
      return M0 + t.length * step;
    };
    // ベース(16分の文字列。X/x = ルート、o = 1オクターブ上)
    const up = (r) => r.replace(/\d/, (d) => +d + 1);
    const bass = (type, M0, root, pat, vel = 1) => {
      const p = pat.replace(/[\s|]/g, '');
      for (let i = 0; i < p.length; i++) {
        const c = p[i];
        if (c === '.') continue;
        let j = i + 1;
        while (j < p.length && p[j] === '.') j++;
        nt(type, M0 + i / 4, c === 'o' ? up(root) : root, ((j - i) / 4) * 0.85, vel * (c === 'X' ? 1 : 0.85));
      }
    };

    // ===== イントロ: 7/8 × 8(M 0〜28) =====
    const introCh = ['Dm', 'Bb', 'Gm', 'A'];
    for (let b = 0; b < 8; b++) {
      const M0 = b * 3.5, c = introCh[b % 4];
      mel('bell', M0, 0.5, ARP7[c], b < 2 ? 0.45 : 0.55);
      nt('pad', M0, CH[c], 3.5, 0.32);
      if (b >= 2) { drum(M0, { kick: 'X...x...x.....' }); bass('bass', M0, RT[c], 'X.......x.....', 0.8); }
      if (b >= 4) drum(M0, { hat: 'x.x.x.x.x.x.x.' });
      if (b === 6) drum(M0, { snare: '....x.......x.' });
      if (b === 7) drum(M0, { snare: 'x.x.x.x.xxxxXX' });
    }
    s.riser(W(21), L(21, 7), 0.8);

    // ===== A メロ: 7/8・7/8・7/8・9/8 × 2(M 28〜58) =====
    const K7 = 'X.x.....X.x...', S7 = '....X.......X.', H7 = 'x.x.x.x.x.x.x.';
    const K9 = 'X...x...X...X.x...', S9 = '....X.......X...X.', H9 = 'x.x.x.x.x.x.x.x.x.';
    const chA = ['Dm', 'Bb', 'Gm', 'A'];
    let M = 28;
    hit('crash', 28);
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) {
        const nine = i === 3, c = chA[i];
        drum(M, nine ? { kick: K9, snare: S9, hat: H9 } : { kick: K7, snare: S7, hat: r ? H7.replace(/x/g, 'x').replace(/\./g, 'g') : H7 });
        bass('reese', M, RT[c], nine ? 'X.x.o.x.X.x.o.x.X.' : 'X.x.o.x.X.x.o.', 0.9);
        mel('square', M, 0.25, RIFF[i], 0.62);
        if (r) mel('pluck', M, 0.25, RIFF[i].replace(/(\D+)(\d)/g, (_, a, d) => a + (d - 1)), 0.4);
        nt('pad', M, CH[c], nine ? 4.5 : 3.5, 0.25);
        M += nine ? 4.5 : 3.5;
      }
    }
    // M = 58

    // ===== 半分のテンポ: 5/4 × 4(M 58〜78。テンポ 90) =====
    const chH = ['Dm', 'Bb', 'Gm', 'Eb'];
    const HM = ['A5 - - - - F5 - - - -', 'F5 - - - - D5 - - - -', 'D6 - - - - Bb5 - - - -', 'G5 - - Bb5 - Eb6 - - - -'];
    hit('crash', 58);
    for (let b = 0; b < 4; b++) {
      const M0 = 58 + b * 5, c = chH[b];
      drum(M0, { hardkick: 'X.....x.......X..x..', snare: '........X.......X...', hat: 'x...x...x...x...x.x.' });
      // うねるベース(前半はゆっくり、後半は速く)
      s.wobble(W(M0), RT[c], L(M0, 2.4), 0.5, 0.9);
      s.wobble(W(M0 + 2.5), RT[c], L(M0 + 2.5, 2.4), 1, 0.9);
      mel('supersaw', M0, 0.5, HM[b], 0.55);
      nt('pad', M0, CH[c], 5, 0.3);
      nt('stab', M0, CH[c].replace(/\d/g, (d) => +d + 1), 0.5, 0.7);
      nt('stab', M0 + 3.5, CH[c].replace(/\d/g, (d) => +d + 1), 0.5, 0.6);
    }

    // ===== 加速: 9/8 × 4(M 78〜96。テンポ 90 → 180) =====
    const chB = ['Bb', 'C', 'Dm', 'A'];
    const tones = (c) => CH[c].split('+').map((n) => n.replace(/\d/, (d) => +d + 2));
    s.riser(W(78), L(78, 18), 0.9);
    for (let b = 0; b < 4; b++) {
      const M0 = 78 + b * 4.5, c = chB[b], tn = tones(c);
      drum(M0, { kick: 'X.....X.....X.....', hat: 'x.x.x.x.x.x.x.x.x.' });
      if (b < 2) drum(M0, { snare: '......x.....x.....' });
      else for (let i = 0; i < 18; i += b === 2 ? 2 : 1) hit('snare', M0 + i / 4, 0.4 + 0.6 * (i / 18));
      // 16分のアルペジオ(上へ上へ)
      const ord = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 5, 4, 3];
      ord.forEach((o, i) => nt('supersaw', M0 + i / 4, tn[o % 3].replace(/\d/, (d) => +d + Math.floor(o / 3)), 0.22, 0.42 + b * 0.05));
      bass('reese', M0, RT[c], 'X.....x.....x.....', 0.9);
      nt('pad', M0, CH[c], 4.5, 0.3);
    }

    // ===== サビ1: 7/8 × 16(M 96〜152) =====
    const chD = ['Dm', 'Dm', 'Bb', 'A'];
    for (let b = 0; b < 16; b++) {
      const M0 = 96 + b * 3.5, c = chD[b % 4];
      if (b % 4 === 0) hit('crash', M0);
      drum(M0, { hardkick: 'X.x.X...X.x.x.', clap: '....X.......X.', hat: b < 8 ? '.x.x.x.x.x.x.x' : 'xgxgxgxgxgxgxg' });
      bass('reese', M0, RT[c], 'X.o.X.o.X.oXo.', 0.95);
      mel('supersaw', M0, 0.25, HOOK[b % 4], 0.72);
      nt('pad', M0, CH[c], 3.5, 0.28);
      if (b >= 8) mel('bell', M0, 0.5, ARP7[c === 'Dm' ? 'Dm' : c], 0.32);
      if (b === 15) drum(M0 + 2, { snare: 'xxxxxxXX' });
    }

    // ===== 止まる(M 152〜154)=====
    hit('crash', 152); hit('hardkick', 152);
    nt('pad', 152, 'D3+F3+A3+D4', 2, 0.5);
    s.downer(W(152), L(152, 2), 0.7);

    // ===== 落ち: 6/8 × 8(M 154〜178。テンポ 135) =====
    const chE = ['Bb', 'F', 'Gm', 'Dm', 'Bb', 'C', 'A', 'A'];
    for (let b = 0; b < 8; b++) {
      const M0 = 154 + b * 3, c = chE[b];
      mel('keys', M0, 0.5, KEYS6[b], 0.6);
      nt('pad', M0, CH[c], 3, 0.35);
      nt('bass', M0, RT[c], 2.8, 0.6);
      if (b >= 2) drum(M0, { kick: 'X.....x.....', hat: '..x..x..x..x' });
      if (b >= 4) nt('bell', M0, KEYS6[b].split(' ')[0].replace(/\d/, (d) => +d + 1), 1, 0.3);
    }
    s.riser(W(172), L(172, 6), 0.8);

    // ===== 盛り上げ: 15/16 × 4(M 178〜193) =====
    const chF = ['Dm', 'Bb', 'C', 'A'];
    const SN = ['....x.......x..', 'x.x.x.x.x.x.x.x', 'xxxxxxxxxxxxxxx', 'xxxxxxxxxxxxXXX'];
    s.riser(W(178), L(178, 15), 1);
    for (let b = 0; b < 4; b++) {
      const M0 = 178 + b * 3.75, c = chF[b];
      drum(M0, { kick: 'X...X...X...X..', snare: SN[b] });
      [0, 1, 2, 3].forEach((q) => nt('stab', M0 + q, CH[c].replace(/\d/g, (d) => +d + 1), 0.4, 0.55 + b * 0.08));
      bass('reese', M0, RT[c], 'X...X...X...X..', 0.85);
      nt('pad', M0, CH[c], 3.75, 0.3);
    }

    // ===== サビ2: 7/8・7/8・13/16・15/16 × 4(M 193〜249) =====
    const chG = ['Dm', 'Dm', 'Bb', 'Eb'];
    const KP = ['X.x.X...X.x.x.', 'X.x.X...X.x.x.', 'X..x..X..x.X.', 'X..x..X..x..X..'];
    const SP = ['....X.......X.', '....X.......X.', '......X.....X', '......X.......X'];
    const BP = ['X.o.X.o.X.oXo.', 'X.o.X.o.X.oXo.', 'X.oX.oX.oX.o.', 'X.oX.oX.oX.oX.o'];
    const len = [3.5, 3.5, 3.25, 3.75];
    M = 193;
    for (let cy = 0; cy < 4; cy++) {
      for (let i = 0; i < 4; i++) {
        const c = chG[i], n16 = len[i] * 4;
        if (i === 0) hit('crash', M);
        drum(M, { hardkick: KP[i], clap: SP[i], hat: 'x'.repeat(n16) });
        if (cy === 3 && i === 3) drum(M, { snare: 'xxxxxxxxXXXXXXX' });
        bass('reese', M, RT[c], BP[i], 1);
        mel('supersaw', M, 0.25, HOOK2[i], 0.72);
        nt('pad', M, CH[c], len[i], 0.28);
        if (cy >= 2) {
          // 16分のアルペジオを重ねる(後半はさらに細かく)
          const tn = CH[c].split('+').map((x) => x.replace(/\d/, (d) => +d + 2));
          for (let k = 0; k < n16; k++) nt('pluck', M + k / 4, tn[[0, 1, 2, 1][k % 4]], 0.2, 0.42);
        }
        M += len[i];
      }
    }
    // M = 249

    // ===== アウトロ: 5/8 × 4 → 最後の一発(M 249〜261) =====
    const chO = ['Dm', 'Bb', 'C', 'A'];
    for (let b = 0; b < 4; b++) {
      const M0 = 249 + b * 2.5, c = chO[b];
      drum(M0, { hardkick: 'X.....X...', clap: '......X...', hat: 'x.x.x.x.x.' });
      nt('stab', M0, CH[c].replace(/\d/g, (d) => +d + 1), 0.6, 0.7);
      nt('stab', M0 + 1.5, CH[c].replace(/\d/g, (d) => +d + 1), 0.6, 0.6);
      bass('reese', M0, RT[c], 'X.....X...', 0.9);
    }
    hit('crash', 259); hit('hardkick', 259);
    nt('stab', 259, 'D4+F4+A4+D5', 2, 0.9);
    nt('pad', 259, 'D3+A3+D4+F4', 2, 0.5);
    nt('reese', 259, 'D2', 2, 1);
    nt('supersaw', 259, 'D6', 2, 0.6);
  },
};
