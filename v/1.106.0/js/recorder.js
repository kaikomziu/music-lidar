// プレイ動画の録画
// - 縦(ショート・TikTok・リール向け 1080×1920): プレイ画面(#stage)の真ん中を切り抜き、上に曲名・下にスコアを足す
// - 横(YouTube 向け 1920×1080): プレイ画面をそのまま入れ、左右の余白が広いとき(スマホを縦に持っているとき)は曲名とスコアを置く
// しくみ: 別の canvas に毎フレーム描き、その canvas と曲の音(audio.js の recordTap)を MediaRecorder で録る。mp4 が録れるブラウザは mp4、ほかは webm
// 使い方は2つ: リザルトの「縦動画で録る」(arm → もう一度遊ぶ) と、「動画で保存」(リプレイから作る)
// 「動画で保存」は、WebCodecs が使えるブラウザなら実時間を待たずに1コマずつ全速力で描いて mp4 にする(exportFast。1.103.0〜)
import { recordTap, mixParts, loudnessGain } from './audio.js';
import { Mp4Mux } from './mp4mux.js';

const SIZE = { v: [1080, 1920], h: [1920, 1080] };
let armed = false;
let rec = null; // { mr, chunks, tap, raf, entry }
let lastVideo = null; // { blob, name }

export const recordSupported = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
export const arm = () => { armed = true; };
export const isArmed = () => armed;
export const lastRecording = () => lastVideo;
// mp4 で録れるか(録れないブラウザは webm になる)
export const mp4Supported = () => recordSupported() && /mp4/.test(pickType());

function pickType() {
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
}

// game: 遊んでいる Game、stage: #stage、info: { entry, label, jacket(URL), diff }
// opt: { force: true なら arm しなくても録る, layout: 'v'(縦・既定)| 'h'(横) }
export function startRecording(game, stage, info, opt = {}) {
  if ((!armed && !opt.force) || !recordSupported()) return false;
  armed = false;
  const layout = opt.layout === 'h' ? 'h' : 'v';
  const { cv, draw: paint } = composer(game, stage, info, layout);
  const draw = () => {
    rec.raf = requestAnimationFrame(draw);
    paint();
  };
  const tap = recordTap();
  const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...tap.stream.getAudioTracks()]);
  const type = pickType();
  const mr = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: layout === 'h' ? 5e6 : 4.5e6 } : undefined);
  const chunks = []; // 止めたあとにも最後のデータが届くので、rec ではなくここにためる
  rec = { mr, chunks, tap, raf: 0, entry: info.entry, type: mr.mimeType || type, layout, name: fileName(info, layout) };
  mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
  mr.start(1000);
  draw();
  return true;
}

const fileName = (info, layout) => `music-lidar-${info.entry.id}${info.diff ? '-' + info.diff : ''}-${layout === 'h' ? 'yoko' : 'tate'}`;

// 動画の1コマを描く canvas と描く関数(録画・高速書き出しで共通)
function composer(game, stage, info, layout) {
  const [W, H] = SIZE[layout];
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const jacket = new Image();
  jacket.src = info.jacket;
  const color = info.entry.color || '#5ef2ff';
  const drawV = () => {
    // 背景
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#05071a'); bg.addColorStop(0.5, '#0a0f2c'); bg.addColorStop(1, '#05071a');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // プレイ画面の真ん中を切り抜く
    const sw = stage.width, sh = stage.height;
    if (sw && sh) {
      const cw = Math.min(sw, sh * 0.82);
      const dh = Math.min(1250, W * sh / cw); // 下のスコア(1630〜)に重ならない高さまで
      g.drawImage(stage, (sw - cw) / 2, Math.max(0, sh - cw * dh / W), cw, Math.min(sh, cw * dh / W), 0, 330, W, dh);
      g.fillStyle = color; g.fillRect(0, 326, W, 4); g.fillRect(0, 330 + dh, W, 4);
    }
    // 上: 曲名
    if (jacket.complete && jacket.naturalWidth) g.drawImage(jacket, 60, 70, 200, 200);
    g.strokeStyle = color; g.lineWidth = 4; g.strokeRect(60, 70, 200, 200);
    g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(200,215,255,0.85)'; g.font = '700 34px "Orbitron", "Noto Sans JP", sans-serif';
    g.fillText('MUSIC LiDAR', 300, 110);
    g.fillStyle = '#fff'; g.font = '800 62px "Noto Sans JP", "Orbitron", sans-serif';
    let title = info.entry.title;
    while (g.measureText(title).width > W - 340 && title.length > 3) title = title.slice(0, -2) + '…';
    g.fillText(title, 300, 192);
    g.fillStyle = color; g.font = '700 34px "Orbitron", "Noto Sans JP", sans-serif';
    g.fillText(info.label, 300, 250);
    // 下: スコアとコンボ
    const y0 = 1700;
    g.fillStyle = 'rgba(200,215,255,0.7)'; g.font = '700 30px "Orbitron", sans-serif';
    g.fillText('SCORE', 60, y0 - 70); g.fillText('COMBO', 700, y0 - 70);
    g.fillStyle = '#fff'; g.font = '800 92px "Orbitron", sans-serif';
    g.save(); g.shadowColor = color; g.shadowBlur = 24;
    g.fillText(String(game.score || 0).padStart(7, '0'), 60, y0 + 20);
    g.fillText(String(game.combo || 0), 700, y0 + 20);
    g.restore();
    g.fillStyle = 'rgba(200,215,255,0.8)'; g.font = '600 34px "Noto Sans JP", sans-serif';
    g.fillText('music-lidar.com ・ 無料・インストール不要', 60, H - 70);
  };
  const drawH = () => {
    const bg = g.createLinearGradient(0, 0, W, 0);
    bg.addColorStop(0, '#05071a'); bg.addColorStop(0.5, '#0a0f2c'); bg.addColorStop(1, '#05071a');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // プレイ画面を縦横比そのままで、はみ出さない最大の大きさに
    const sw = stage.width, sh = stage.height;
    let dx = 0, dw = W;
    if (sw && sh) {
      const k = Math.min(W / sw, H / sh);
      dw = sw * k; const dh = sh * k; dx = (W - dw) / 2;
      g.drawImage(stage, dx, (H - dh) / 2, dw, dh);
      if (dx > 4) { g.fillStyle = color; g.fillRect(dx - 3, 0, 3, H); g.fillRect(dx + dw, 0, 3, H); }
    }
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    if (dx >= 320) {
      // 左の余白: ジャケットと曲名
      const lw = dx - 80, x = 40;
      const js = Math.min(lw, 360);
      if (jacket.complete && jacket.naturalWidth) g.drawImage(jacket, x, 160, js, js);
      g.strokeStyle = color; g.lineWidth = 4; g.strokeRect(x, 160, js, js);
      g.fillStyle = 'rgba(200,215,255,0.85)'; g.font = '700 30px "Orbitron", "Noto Sans JP", sans-serif';
      g.fillText('MUSIC LiDAR', x, 120);
      g.fillStyle = '#fff'; g.font = '800 48px "Noto Sans JP", "Orbitron", sans-serif';
      let title = info.entry.title;
      while (g.measureText(title).width > lw && title.length > 3) title = title.slice(0, -2) + '…';
      g.fillText(title, x, 160 + js + 70);
      g.fillStyle = color; g.font = '700 30px "Orbitron", "Noto Sans JP", sans-serif';
      g.fillText(info.label, x, 160 + js + 120);
      // 右の余白: スコアとコンボ
      const rx = dx + dw + 40;
      g.fillStyle = 'rgba(200,215,255,0.7)'; g.font = '700 28px "Orbitron", sans-serif';
      g.fillText('SCORE', rx, 300); g.fillText('COMBO', rx, 520);
      // 余白の幅に収まる大きさにする(7桁のスコアが右にはみ出さないように)
      const room = W - rx - 30;
      g.font = '800 76px "Orbitron", sans-serif';
      const fs = Math.max(30, Math.min(76, Math.floor(76 * room / g.measureText('0000000').width)));
      g.fillStyle = '#fff'; g.font = `800 ${fs}px "Orbitron", sans-serif`;
      g.save(); g.shadowColor = color; g.shadowBlur = 22;
      g.fillText(String(game.score || 0).padStart(7, '0'), rx, 310 + fs);
      g.fillText(String(game.combo || 0), rx, 530 + fs);
      g.restore();
    }
    // 透かし: プレイ画面の右下の内側(余白との境目の線をまたがないように)
    const wx = dx + dw - 24;
    g.textAlign = 'right'; g.font = '700 26px "Orbitron", "Noto Sans JP", sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText('MUSIC LiDAR ・ music-lidar.com', wx + 2, H - 32);
    g.fillStyle = 'rgba(230,240,255,0.85)'; g.fillText('MUSIC LiDAR ・ music-lidar.com', wx, H - 34);
    g.textAlign = 'left';
  };
  const ready = jacket.complete ? Promise.resolve() : new Promise((res) => { jacket.onload = jacket.onerror = res; setTimeout(res, 3000); });
  return { cv, ready, draw: layout === 'h' ? drawH : drawV };
}

export const recording = () => !!rec;

// 録画を終えて { blob, name } を返す(録っていなければ null)
// 高速書き出しのときは、書き出しが終わるのを待って返す(途中でやめたら null)
export function stopRecording() {
  if (!rec) return Promise.resolve(null);
  const r = rec;
  rec = null;
  if (r.fast) { if (!r.finished && !r.game.ended) r.cancelled = true; return r.done; } // 曲が終わって呼ばれたときは、書き出しの続き(音・まとめ)を待つ
  cancelAnimationFrame(r.raf);
  return new Promise((res) => {
    r.mr.onstop = () => {
      r.tap.stop();
      const ext = /mp4/.test(r.type) ? 'mp4' : 'webm';
      const blob = new Blob(r.chunks, { type: r.type.split(';')[0] || 'video/webm' });
      lastVideo = { blob, name: `${r.name}.${ext}`, layout: r.layout };
      res(lastVideo);
    };
    try { r.mr.stop(); } catch { r.tap.stop(); res(null); }
  });
}

// 録った動画を共有(スマホ)か保存
export async function saveVideo(v, toast) {
  const file = new File([v.blob], v.name, { type: v.blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: 'MUSIC LiDAR #MUSICLiDAR https://music-lidar.com/' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(v.blob); a.download = v.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast?.(`動画を保存しました(${v.name})`);
}

// ---------------------------------------------------------------------------
// 高速書き出し(リプレイから「動画で保存」)
// ゲームを rAF で回さず、曲の時刻を 1/30 秒ずつ進めて game.step で描き、VideoEncoder(H.264)に渡す。
// 音は OfflineAudioContext で曲とタップ音(game.tapLog の時刻)を混ぜ、AudioEncoder(AAC)に渡す。最後に mp4mux.js でまとめる。
// 実時間を待たないので、端末の速さしだいで曲の長さよりずっと早く終わる。タブが裏に回っても止まらない(rAF・setTimeout を使わない)
// ---------------------------------------------------------------------------
const FPS = 30, RATE = 48000;
let fastCfg; // 使える設定(調べた結果をおぼえる)。null = 使えない
export async function fastSupported(layout = 'h') {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined' || typeof VideoFrame === 'undefined' || typeof OfflineAudioContext === 'undefined') return null;
  fastCfg ??= {};
  if (layout in fastCfg) return fastCfg[layout];
  const [width, height] = SIZE[layout];
  let video = null, audio = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const c = { codec, width, height, bitrate: layout === 'h' ? 5e6 : 4.5e6, framerate: FPS, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { video = c; break; } } catch { /* 次を試す */ }
  }
  for (const channels of [2, 1]) {
    const c = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: channels, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(c)).supported) { audio = c; break; } } catch { /* 次を試す */ }
  }
  return (fastCfg[layout] = video && audio ? { video, audio } : null);
}

// 細かく処理を返して、画面の更新・エンコーダーの出力を進める(setTimeout は裏のタブで遅くなるので MessageChannel)
const yieldNow = (() => {
  const ch = new MessageChannel(); const q = [];
  ch.port1.onmessage = () => q.shift()?.();
  return () => new Promise((res) => { q.push(res); ch.port2.postMessage(0); });
})();

// game: 作っただけ(start していない)Game。onProgress(0〜1)
// 戻り値なし。結果は stopRecording() が返す(Game の終わり → onExit → stopRecording の流れはふつうの録画と同じ)
export async function exportFast(game, stage, info, opt = {}) {
  const layout = opt.layout === 'h' ? 'h' : 'v';
  const cfg = await fastSupported(layout);
  if (!cfg) return false;
  const [W, H] = SIZE[layout];
  let resolveDone;
  const r = rec = { fast: true, game, finished: false, cancelled: false, done: new Promise((res) => { resolveDone = res; }), layout };
  const fail = (err) => { console.error(err); r.error = err; };
  const { cv, ready, draw } = composer(game, stage, info, layout);
  await ready;
  const base = performance.now();
  let vperf = base;
  const { leadIn, endAt } = game.startOffline(() => vperf);
  const total = Math.ceil((leadIn + endAt + 1) * FPS); // 終わりの判定(endAt + 0.8)より少し長め
  const mux = new Mp4Mux({ video: { width: W, height: H, fps: FPS }, audio: { rate: RATE, channels: cfg.audio.numberOfChannels, bitrate: cfg.audio.bitrate } });
  const venc = new VideoEncoder({ output: (c, m) => mux.addVideo(c, m?.decoderConfig?.description), error: fail });
  venc.configure(cfg.video);
  let frames = 0;
  try {
    for (let i = 0; i < total; i++) {
      if (r.cancelled || r.error) break;
      while (game.paused && !r.cancelled) await new Promise((res) => setTimeout(res, 100));
      const t = -leadIn + i / FPS;
      vperf = base + (i * 1000) / FPS;
      if (game.mv?.prepareFrame && game.settings.mv !== false) await game.mv.prepareFrame(Math.max(0, t));
      game.step(t, vperf);
      draw();
      const f = new VideoFrame(cv, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      venc.encode(f, { keyFrame: i % (FPS * 2) === 0 });
      f.close();
      frames = i + 1;
      opt.onProgress?.(Math.min(0.97, (i + 1) / total * 0.9));
      while (venc.encodeQueueSize > 6) await yieldNow();
      if (i % 2 === 0) await yieldNow();
      if (game.ended) break; // 曲が終わった(onEnd → onExit → stopRecording がもう呼ばれている)
    }
    await venc.flush();
  } catch (err) { fail(err); }
  try { venc.close(); } catch { /* noop */ }
  if (r.cancelled || r.error || !frames) { r.finished = true; resolveDone(null); return true; }
  // 音: 曲(頭は leadIn 秒あとから)とタップ音を混ぜる。音量はいまの設定と同じ
  try {
    opt.onProgress?.(0.92);
    const dur = frames / FPS;
    const { tap, bgm, se } = mixParts();
    const ch = cfg.audio.numberOfChannels;
    const oc = new OfflineAudioContext(ch, Math.ceil(dur * RATE), RATE);
    const bg = oc.createBufferSource(); bg.buffer = game.buffer;
    const bgG = oc.createGain(); bgG.gain.value = bgm * loudnessGain(game.buffer);
    bg.connect(bgG); bgG.connect(oc.destination); bg.start(leadIn);
    const seG = oc.createGain(); seG.gain.value = se; seG.connect(oc.destination);
    for (const tt of game.tapLog) { if (leadIn + tt < 0 || leadIn + tt > dur) continue; const s = oc.createBufferSource(); s.buffer = tap; s.connect(seG); s.start(leadIn + tt); }
    const mixed = await oc.startRendering();
    const aenc = new AudioEncoder({ output: (c, m) => mux.addAudio(c, m?.decoderConfig?.description), error: fail });
    aenc.configure(cfg.audio);
    const N = 4800;
    const chans = Array.from({ length: ch }, (_, k) => mixed.getChannelData(k));
    for (let o = 0; o < mixed.length && !r.cancelled; o += N) {
      const n = Math.min(N, mixed.length - o);
      const buf = new Float32Array(n * ch);
      for (let k = 0; k < ch; k++) buf.set(chans[k].subarray(o, o + n), k * n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round((o * 1e6) / RATE), data: buf });
      aenc.encode(ad); ad.close();
      if (aenc.encodeQueueSize > 20) await yieldNow();
    }
    await aenc.flush(); aenc.close();
    opt.onProgress?.(1);
  } catch (err) { fail(err); }
  if (r.cancelled || r.error) { r.finished = true; resolveDone(null); return true; }
  const blob = mux.finish();
  lastVideo = { blob, name: `${fileName(info, layout)}.mp4`, layout };
  r.finished = true;
  resolveDone(lastVideo);
  return true;
}
