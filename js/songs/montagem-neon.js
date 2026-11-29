// BRAZILIAN PHONK / 130 BPM: ブラジリアン・フォンク(モンタージェン風)。カウベルの16分リフ、歪んだ 808、タンボルゾンのリズム
import { pattern, sustain, bassLine, build } from './kit.js';

const PROG = ['F#4+A4+C#5', 'F#4+A4+C#5', 'D4+F#4+A4', 'E4+G#4+B4'];
const ROOT = ['F#1', 'F#1', 'D1', 'E1'];
// カウベル: 1小節16ステップ × 4小節
const COW =
  'F#6 . F#6 . A6 . F#6 . C#6 . . F#6 . E6 . C#6 | F#6 . F#6 . A6 . B6 . A6 . F#6 . E6 . C#6 . |' +
  'D6 . D6 . F#6 . D6 . A5 . . D6 . F#6 . A6 | E6 . E6 . G#6 . B6 . G#6 . E6 . B5 . E6 . |';
const COW2 =
  'C#7 . A6 . F#6 . A6 . C#7 . A6 . F#6 . E6 . | F#6 . A6 . C#7 . E7 . C#7 . A6 . F#6 . A6 . |' +
  'D7 . A6 . F#6 . A6 . D7 . A6 . F#6 . D6 . | E7 . B6 . G#6 . B6 . E7 . D7 . C#7 . B6 . |';
const SLOW = 'C#6 - - - A5 - F#5 - | A5 - - - . . . . | F#5 - - - A5 - D6 - | B5 - - - G#5 - - - |';

export default {
  id: 'montagem-neon',
  urlId: 'edhaosmg5', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Montagem Neon',
  artist: 'MUSIC LiDAR',
  genre: 'BRAZILIAN PHONK',
  bpm: 130,
  color: '#ff3df0',
  levels: { easy: 3, normal: 6, hard: 10 },
  preview: 40,
  chart: { normal: { minGap: 0.15 }, hard: { minGap: 0.1, maxNps: 8.5, chordP: 0.35 } },
  compose(s) {
    // タンボルゾン(ブラジルのファンクのリズム)
    const tamb = { kick: 'X..x..X...x..X..', clap: '....X..x...X..x.', hat: 'x.x.x.x.x.x.x.x.' };
    const tamb2 = { ...tamb, kick: 'X..x..X.X.x..X.x', hat: 'x.xxx.x.x.xxx.xx' };
    const b808 = (from, bars, pat = 'X..x..X...x..X..') => bassLine(s, from, bars, ROOT, pat, { type: 'reese', vel: 1 });
    // イントロ: カウベルだけ → 手拍子 → 盛り上げ
    s.seq('bell', 0, 0.25, COW, 0.75);
    s.drums(4, 2, { clap: '....X.......X...' }); s.seq('bell', 16, 0.25, COW.split('|').slice(0, 2).join('|'), 0.8); build(s, 6, 2);
    s.crash(32);
    // 1回目のドロップ
    s.drums(8, 16, tamb); b808(8, 16); s.seq('bell', 32, 0.25, COW.repeat(4), 0.95);
    pattern(s, 'stab', 16, 8, 'X.......x.......', (b) => PROG[b % 4], { vel: 0.45, len: 0.4 });
    // 落ち: パッドとゆっくりしたメロディ
    sustain(s, 'pad', 24, 8, PROG, 0.6); s.seq('lead', 96, 0.5, SLOW + SLOW, 0.85);
    s.drums(28, 2, { kick: 'X.......X.......', clap: '....X.......X...' }); s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8);
    // 2回目のドロップ(細かいカウベルと速いハット)
    s.drums(32, 16, tamb2); b808(32, 16, 'X..x..X.X.x..X.o');
    s.seq('bell', 128, 0.25, COW2.repeat(2) + COW.repeat(2), 1);
    s.ghost(() => s.seq('supersaw', 128, 0.5, SLOW.repeat(4), 0.35));
    pattern(s, 'stab', 32, 16, 'X.......x...x...', (b) => PROG[b % 4], { vel: 0.5, len: 0.4 });
    s.crash(192); s.kick(192); s.bell(192, 'F#6', 2); s.reese(192, 'F#1', 3);
  },
};
