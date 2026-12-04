// WebCodecs で作った H.264 の映像と AAC の音を、1つの mp4 にまとめる(動画の高速書き出し用。recorder.js)
// 外部のライブラリは使わず、必要な箱(box)だけを書く。moov を先頭に置く(ネットに上げてもすぐ再生できる形)
// 使い方: const m = new Mp4Mux({ video: { width, height, fps, avcC }, audio: { rate, channels, asc } })
//         m.addVideo(EncodedVideoChunk, avcC?) / m.addAudio(EncodedAudioChunk, asc?) → m.finish() で Blob

const enc = new TextEncoder();
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n) => [(n >>> 8) & 255, n & 255];
const str = (s) => [...enc.encode(s)];
const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(u32);

function box(type, ...parts) {
  const body = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const size = 8 + body.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(size);
  out.set([...u32(size), ...str(type)], 0);
  let o = 8;
  for (const b of body) { out.set(b, o); o += b.length; }
  return out;
}
const full = (type, version, flags, ...parts) => box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts);

// 同じ値が続くところをまとめる([[個数, 値], ...])
function runs(list) {
  const out = [];
  for (const v of list) { const last = out[out.length - 1]; if (last && last[1] === v) last[0]++; else out.push([1, v]); }
  return out;
}

export class Mp4Mux {
  constructor({ video, audio }) {
    this.v = video ? { ...video, samples: [] } : null; // samples: { data, key, dur }
    this.a = audio ? { ...audio, samples: [] } : null;
  }
  addVideo(chunk, avcC) {
    if (avcC) this.v.avcC = new Uint8Array(avcC);
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.v.samples.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
  }
  addAudio(chunk, asc) {
    if (asc) this.a.asc = new Uint8Array(asc);
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.a.samples.push({ data, ts: chunk.timestamp });
  }

  finish() {
    const tracks = [];
    if (this.v?.samples.length) tracks.push({ kind: 'v', id: tracks.length + 1, ...this.v, scale: this.v.fps, durs: this.v.samples.map(() => 1) });
    if (this.a?.samples.length) tracks.push({ kind: 'a', id: tracks.length + 1, ...this.a, scale: this.a.rate, durs: this.a.samples.map(() => 1024) });
    // mdat の中身の順番: 時刻の順に映像と音を交互に並べる
    const order = [];
    for (const tr of tracks) tr.samples.forEach((s, i) => order.push({ tr, s, t: i * tr.durs[0] / tr.scale }));
    order.sort((x, y) => x.t - y.t);
    const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));
    const build = (base) => {
      let off = base;
      for (const o of order) { o.s.off = off; off += o.s.data.length; }
      return this.moov(tracks);
    };
    // moov の大きさはオフセットの値で変わらないので、1回作って大きさを知り、正しいオフセットで作り直す
    const m0 = build(0);
    const mdatStart = ftyp.length + m0.length;
    const moov = build(mdatStart + 8);
    const mdatSize = 8 + order.reduce((a, o) => a + o.s.data.length, 0);
    const parts = [ftyp, moov, Uint8Array.from([...u32(mdatSize), ...str('mdat')]), ...order.map((o) => o.s.data)];
    return new Blob(parts, { type: 'video/mp4' });
  }

  moov(tracks) {
    const durMs = Math.max(...tracks.map((t) => (t.durs.reduce((a, b) => a + b, 0) / t.scale) * 1000));
    const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(Math.round(durMs)), u32(0x00010000), u16(0x0100), new Array(10).fill(0), MATRIX, new Array(24).fill(0), u32(tracks.length + 1));
    return box('moov', mvhd, ...tracks.map((t) => this.trak(t)));
  }

  trak(t) {
    const total = t.durs.reduce((a, b) => a + b, 0);
    const isV = t.kind === 'v';
    const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(t.id), u32(0), u32(Math.round((total / t.scale) * 1000)), new Array(8).fill(0), u16(0), u16(0), u16(isV ? 0 : 0x0100), u16(0), MATRIX, u32(isV ? t.width << 16 : 0), u32(isV ? t.height << 16 : 0));
    const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(t.scale), u32(total), u16(0x55c4), u16(0));
    const hdlr = full('hdlr', 0, 0, u32(0), str(isV ? 'vide' : 'soun'), new Array(12).fill(0), str(isV ? 'VideoHandler' : 'SoundHandler'), [0]);
    const head = isV ? full('vmhd', 0, 1, new Array(8).fill(0)) : full('smhd', 0, 0, u16(0), u16(0));
    const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
    let entry;
    if (isV) {
      entry = box('avc1', new Array(6).fill(0), u16(1), u16(0), u16(0), new Array(12).fill(0), u16(t.width), u16(t.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), new Array(32).fill(0), u16(0x0018), u16(0xffff), box('avcC', t.avcC));
    } else {
      const asc = [...t.asc];
      const dcd = [0x40, 0x15, 0, 0, 0, ...u32(t.bitrate || 192000), ...u32(t.bitrate || 192000), 0x05, asc.length, ...asc];
      const es = [...u16(0), 0, 0x04, dcd.length, ...dcd, 0x06, 1, 0x02];
      entry = box('mp4a', new Array(6).fill(0), u16(1), new Array(8).fill(0), u16(t.channels), u16(16), u16(0), u16(0), u32(t.rate << 16), full('esds', 0, 0, [0x03, es.length, ...es]));
    }
    const stsd = full('stsd', 0, 0, u32(1), entry);
    const r = runs(t.durs);
    const stts = full('stts', 0, 0, u32(r.length), r.flatMap(([n, d]) => [...u32(n), ...u32(d)]));
    const n = t.samples.length;
    const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1)); // 1つのまとまりに1サンプル
    const sizes = new Uint8Array(n * 4); const dv = new DataView(sizes.buffer);
    const offs = new Uint8Array(n * 4); const dv2 = new DataView(offs.buffer);
    t.samples.forEach((s, i) => { dv.setUint32(i * 4, s.data.length); dv2.setUint32(i * 4, s.off || 0); });
    const stsz = full('stsz', 0, 0, u32(0), u32(n), sizes);
    const stco = full('stco', 0, 0, u32(n), offs);
    const extra = [];
    if (isV) {
      const keys = t.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
      extra.push(full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)));
    }
    const stbl = box('stbl', stsd, stts, ...extra, stsc, stsz, stco);
    const edts = !isV && t.skip ? [box('edts', full('elst', 0, 0, u32(1), u32(Math.round((total - t.skip) / t.scale * 1000)), u32(t.skip), u32(0x00010000)))] : [];
    return box('trak', tkhd, ...edts, box('mdia', mdhd, hdlr, box('minf', head, dinf, stbl)));
  }
}
