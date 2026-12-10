// ガチャの効果音。素材ファイルは使わず Web Audio でその場で合成する(audio.js の効果音の出口 seOut を通すので、設定の効果音の音量がかかる)
// gacha-fx.js の演出の瞬間に合わせて meta.js が呼ぶ:
//   start(dur): 解析の始まり(落ちてくる音 + だんだん上がるうなり)  land(): 着地  upgrade(レア): 色の昇格
//   reveal(最高レア): 割れる瞬間  card(レア): カードが出た  done(): 全部出た  stop(): 閉じた・スキップ(うなりを止める)
import { getCtx, seOut } from './audio.js';

let noiseBuf = null;
const noise = (c) => {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
};
// 1つの音: 波形・周波数(変化つき)・音量の形
function tone(c, out, { type = 'sine', f0, f1 = f0, t = 0, a = 0.005, d = 0.3, v = 0.3, curve = 'exp' }) {
  const at = c.currentTime + t;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) curve === 'exp' ? o.frequency.exponentialRampToValueAtTime(f1, at + d) : o.frequency.linearRampToValueAtTime(f1, at + d);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  o.connect(g); g.connect(out);
  o.start(at); o.stop(at + a + d + 0.05);
  return o;
}
// ノイズ(フィルターつき): シュッ・ドン・キラキラの土台
function hiss(c, out, { t = 0, d = 0.4, v = 0.3, type = 'bandpass', f0 = 2000, f1 = f0, q = 1, a = 0.005 }) {
  const at = c.currentTime + t;
  const s = c.createBufferSource(); s.buffer = noise(c); s.loop = true;
  const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f0, at); if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(f1, at + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  s.connect(fl); fl.connect(g); g.connect(out);
  s.start(at, Math.random()); s.stop(at + a + d + 0.05);
}
// キラキラ(高い鈴の音をばらばらに)
function sparkle(c, out, { t = 0, n = 8, span = 0.6, base = 1800, v = 0.08 }) {
  for (let i = 0; i < n; i++) {
    const f = base * Math.pow(2, Math.floor(Math.random() * 12) / 12 + Math.floor(Math.random() * 2));
    tone(c, out, { type: 'sine', f0: f, t: t + Math.random() * span, a: 0.002, d: 0.25 + Math.random() * 0.3, v: v * (0.5 + Math.random() * 0.5) });
  }
}
// 和音(ペンタトニックの上り)
const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createGachaSfx() {
  let c, out;
  try { c = getCtx(); out = c.createGain(); out.gain.value = 0.9; out.connect(seOut()); } catch { return null; }
  let riser = null;
  const stopRiser = (fade = 0.15) => {
    if (!riser) return;
    const r = riser; riser = null;
    const at = c.currentTime;
    r.g.gain.cancelScheduledValues(at); r.g.gain.setValueAtTime(r.g.gain.value, at); r.g.gain.exponentialRampToValueAtTime(0.0001, at + fade);
    for (const n of r.nodes) try { n.stop(at + fade + 0.05); } catch { /* noop */ }
  };
  return {
    start(dur) {
      const T = dur / 1000;
      // 落ちてくる: 上から下へ降りる音
      tone(c, out, { type: 'triangle', f0: 1600, f1: 220, d: 0.7, v: 0.12 });
      hiss(c, out, { d: 0.7, v: 0.08, f0: 6000, f1: 800, q: 2 });
      // うなり: 低い音2つ(少しずらして揺らぐ) + ノイズ。曲の終わりに向けて高く・大きく
      const at = c.currentTime + 0.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.06, at + 0.5); g.gain.exponentialRampToValueAtTime(0.16, at + Math.max(0.6, T - 0.6));
      g.connect(out);
      const nodes = [];
      for (const [type, det] of [['sawtooth', 0], ['sawtooth', 7], ['sine', -1200]]) {
        const o = c.createOscillator(); o.type = type; o.detune.value = det;
        o.frequency.setValueAtTime(70, at); o.frequency.exponentialRampToValueAtTime(type === 'sine' ? 300 : 420, at + Math.max(0.6, T - 0.6));
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, at); lp.frequency.exponentialRampToValueAtTime(3200, at + Math.max(0.6, T - 0.6));
        o.connect(lp); lp.connect(g); o.start(at); nodes.push(o);
      }
      const s = c.createBufferSource(); s.buffer = noise(c); s.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3; bp.frequency.setValueAtTime(400, at); bp.frequency.exponentialRampToValueAtTime(5000, at + Math.max(0.6, T - 0.6));
      const ng = c.createGain(); ng.gain.value = 0.35;
      s.connect(bp); bp.connect(ng); ng.connect(g); s.start(at); nodes.push(s);
      riser = { g, nodes };
    },
    land() {
      tone(c, out, { type: 'sine', f0: 140, f1: 45, d: 0.35, v: 0.5 });
      hiss(c, out, { d: 0.18, v: 0.15, type: 'lowpass', f0: 900, f1: 200 });
      tone(c, out, { type: 'triangle', f0: NOTE(84), t: 0.02, d: 0.4, v: 0.06 });
    },
    upgrade(r) {
      // 昇格: 「シャキーン」(上る和音 + キラキラ + 低いドン)
      const root = r >= 4 ? 72 : 67;
      [0, 4, 7, 12, 16].forEach((m, i) => tone(c, out, { type: 'triangle', f0: NOTE(root + m), t: i * 0.045, d: 0.5, v: 0.09 }));
      tone(c, out, { type: 'sine', f0: 110, f1: 55, d: 0.4, v: 0.35 });
      hiss(c, out, { d: 0.5, v: 0.1, f0: 3000, f1: 9000, q: 1.5 });
      sparkle(c, out, { t: 0.1, n: r >= 4 ? 14 : 9, span: 0.5, base: r >= 4 ? 2200 : 1800 });
    },
    reveal(best) {
      stopRiser(0.05);
      // 割れる: 大きなドン + ガラスが割れる音(高いノイズの粒) + 広がる和音
      tone(c, out, { type: 'sine', f0: 180, f1: 38, d: 0.7, v: 0.6 });
      hiss(c, out, { d: 0.9, v: 0.25, type: 'highpass', f0: 2500, f1: 6000, a: 0.002 });
      for (let i = 0; i < 10; i++) hiss(c, out, { t: Math.random() * 0.35, d: 0.05 + Math.random() * 0.08, v: 0.12, f0: 3000 + Math.random() * 6000, q: 8, a: 0.001 });
      const chord = best >= 4 ? [60, 64, 67, 72, 76, 79, 84] : best >= 3 ? [62, 66, 69, 74, 78] : [60, 67, 72, 76];
      chord.forEach((m, i) => { tone(c, out, { type: 'triangle', f0: NOTE(m), t: 0.05 + i * 0.03, a: 0.01, d: best >= 4 ? 2.2 : 1.4, v: 0.07 }); tone(c, out, { type: 'sine', f0: NOTE(m + 12), t: 0.08 + i * 0.03, a: 0.01, d: 1.2, v: 0.03 }); });
      sparkle(c, out, { t: 0.15, n: best >= 4 ? 30 : best >= 3 ? 18 : 10, span: best >= 4 ? 1.6 : 1, base: 1600 });
    },
    card(r) {
      // カード: レアが高いほど高く・豊かに
      if (r <= 1) tone(c, out, { type: 'triangle', f0: NOTE(76), d: 0.12, v: 0.05 });
      else if (r === 2) { tone(c, out, { type: 'triangle', f0: NOTE(79), d: 0.18, v: 0.07 }); tone(c, out, { type: 'sine', f0: NOTE(91), t: 0.03, d: 0.2, v: 0.03 }); }
      else if (r === 3) { [79, 83, 86].forEach((m, i) => tone(c, out, { type: 'triangle', f0: NOTE(m), t: i * 0.05, d: 0.4, v: 0.08 })); sparkle(c, out, { n: 6, span: 0.3, base: 2000 }); }
      else {
        // ★4: ファンファーレ
        [[72, 0], [76, 0.09], [79, 0.18], [84, 0.3]].forEach(([m, t]) => { tone(c, out, { type: 'sawtooth', f0: NOTE(m), t, a: 0.01, d: t === 0.3 ? 1.1 : 0.16, v: 0.05 }); tone(c, out, { type: 'triangle', f0: NOTE(m), t, a: 0.01, d: t === 0.3 ? 1.2 : 0.2, v: 0.08 }); });
        tone(c, out, { type: 'sine', f0: 160, f1: 50, d: 0.5, v: 0.45 });
        sparkle(c, out, { t: 0.3, n: 16, span: 0.9, base: 2200 });
      }
    },
    // 逆転昇格: うなりが急に消えて、心臓の音2回・ひびの入る音・金の光がたまっていく音
    twist() {
      stopRiser(0.04);
      tone(c, out, { type: 'sine', f0: 70, f1: 40, t: 0.05, d: 0.22, v: 0.55 });
      tone(c, out, { type: 'sine', f0: 65, f1: 38, t: 0.33, d: 0.28, v: 0.6 });
      for (let i = 0; i < 9; i++) hiss(c, out, { t: 0.35 + i * 0.07 + Math.random() * 0.04, d: 0.03, v: 0.05 + i * 0.012, f0: 4000 + Math.random() * 5000, q: 10, a: 0.001 });
      tone(c, out, { type: 'sine', f0: NOTE(72), f1: NOTE(96), t: 0.3, a: 0.6, d: 0.35, v: 0.06, curve: 'lin' });
      hiss(c, out, { t: 0.3, a: 0.65, d: 0.3, v: 0.12, f0: 800, f1: 8000, q: 2 });
    },
    // 逆転で金になった瞬間: ふつうの昇格より大きく
    bigUpgrade() {
      this.upgrade(4);
      tone(c, out, { type: 'sine', f0: 200, f1: 40, d: 0.8, v: 0.55 });
      [72, 79, 84, 88, 91].forEach((m, i) => tone(c, out, { type: 'sawtooth', f0: NOTE(m), t: 0.02 + i * 0.03, a: 0.01, d: 0.6, v: 0.035 }));
    },
    // FULL COMBO / ALL PERFECT(game.js から。1.107.0〜): ドン + 上がっていくファンファーレ + きらきら。AP はもう1段高く
    finish(ap) {
      tone(c, out, { type: 'sine', f0: 170, f1: 45, d: 0.6, v: 0.5 });
      hiss(c, out, { d: 0.6, v: 0.1, f0: 2500, f1: 9000, q: 1.2 });
      const seq = ap ? [[72, 0], [76, 0.08], [79, 0.16], [84, 0.24], [88, 0.36], [91, 0.48]] : [[67, 0], [72, 0.09], [76, 0.18], [79, 0.3]];
      const last = seq[seq.length - 1][1];
      seq.forEach(([m, t]) => {
        const long = t === last;
        tone(c, out, { type: 'sawtooth', f0: NOTE(m), t, a: 0.01, d: long ? 1.3 : 0.16, v: 0.045 });
        tone(c, out, { type: 'triangle', f0: NOTE(m), t, a: 0.01, d: long ? 1.5 : 0.2, v: 0.08 });
        if (long) tone(c, out, { type: 'triangle', f0: NOTE(m - 12), t, a: 0.02, d: 1.5, v: 0.06 });
      });
      sparkle(c, out, { t: last, n: ap ? 26 : 14, span: ap ? 1.4 : 0.9, base: 2000 });
    },
    done() { [84, 88, 91, 96].forEach((m, i) => tone(c, out, { type: 'sine', f0: NOTE(m), t: i * 0.06, d: 0.5, v: 0.05 })); },
    stop() { stopRiser(); },
    destroy() { stopRiser(0.1); setTimeout(() => { try { out.disconnect(); } catch { /* noop */ } }, 3000); },
  };
}
