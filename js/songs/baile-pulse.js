// BAILE FUNK / 135 BPM: ブラジルのファンク(マンデラン風)。強いキックのタンボルゾン、声のような短いシンセ、すべる 808
import { pattern, bassLine, build } from './kit.js';

const ROOT = ['G1', 'G1', 'D#1', 'F1'];
const HIT = ['G4+A#4+D5', 'G4+A#4+D5', 'D#4+G4+A#4', 'F4+A4+C5'];
// 声のようなチョップ(square)。合いの手のつもり
const CHOP =
  'G5 . . G5 . . A#5 . . . G5 . F5 . . . | D5 . . D5 . . F5 . G5 . . . . . . . |' +
  'G5 . . G5 . . A#5 . . . C6 . A#5 . G5 . | F5 . . F5 . . G5 . A5 . . . . . . . |';
const HOOK =
  'D6 . D6 . A#5 . G5 . D6 . . C6 . A#5 . . | A#5 . A#5 . G5 . F5 . G5 . . . . . . . |' +
  'D#6 . D#6 . D6 . A#5 . G5 . . A#5 . C6 . . | C6 . A5 . F5 . A5 . G5 . . . . . . . |';

export default {
  id: 'baile-pulse',
  urlId: '1s1bmbdr9', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Baile Pulse',
  artist: 'MUSIC LiDAR',
  genre: 'BAILE FUNK',
  bpm: 135,
  color: '#3dff8a',
  levels: { easy: 2, normal: 6, hard: 10 },
  preview: 48,
  chart: { normal: { minGap: 0.15 }, hard: { minGap: 0.1, maxNps: 9, chordP: 0.4 } },
  compose(s) {
    const tamb = { hardkick: 'X..X..X...X..X..', clap: '...x..X....x..X.', hat: '..x...x...x...x.' };
    const tamb2 = { hardkick: 'X..X..X.X.X..X.X', clap: '...x..X..x.x..X.', hat: 'x.xxx.x.x.xxx.xx' };
    const b808 = (from, bars, pat = 'X..X..X...X..X..') => bassLine(s, from, bars, ROOT, pat, { type: 'reese' });
    // イントロ: チョップとキックだけ
    s.drums(0, 4, { hardkick: 'X.......X.......' }); s.seq('square', 0, 0.25, CHOP, 0.7);
    s.drums(4, 2, { hardkick: 'X..X..X...X..X..' }); s.seq('square', 16, 0.25, CHOP.split('|').slice(0, 2).join('|'), 0.75); build(s, 6, 2);
    s.crash(32);
    // 1回目: タンボルゾン + チョップ
    s.drums(8, 16, tamb); b808(8, 16); s.seq('square', 32, 0.25, CHOP.repeat(4), 0.9);
    pattern(s, 'stab', 8, 16, 'X.....x.........', (b) => HIT[b % 4], { vel: 0.5, len: 0.25 });
    // ブレイク: キックを抜いて、フックを聞かせる
    s.drums(24, 6, { clap: '...x..X....x..X.', hat: 'x.x.x.x.x.x.x.x.' }); s.seq('bell', 96, 0.25, HOOK, 0.85);
    s.seq('pluck', 112, 0.25, HOOK.split('|').slice(0, 2).join('|'), 0.7);
    s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8);
    // 2回目: 細かいキックとフック
    s.drums(32, 16, tamb2); b808(32, 16, 'X..X..X.X.X..X.o');
    s.seq('bell', 128, 0.25, HOOK.repeat(2), 1); s.seq('square', 160, 0.25, CHOP.repeat(2), 0.95);
    s.ghost(() => pattern(s, 'stab', 32, 16, 'X.....x...x.....', (b) => HIT[b % 4], { vel: 0.4, len: 0.25 }));
    s.crash(192); s.hardkick(192); s.stab(192, ['G4', 'A#4', 'D5'], 2, 1); s.reese(192, 'G1', 3);
  },
};
