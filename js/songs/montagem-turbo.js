// MONTAGEM / 150 BPM: 速くて激しいモンタージェン。カウベルの連打、歪んだ 808、倍のタンボルゾン
import { pattern, bassLine, build } from './kit.js';

const PROG = ['D4+F4+A4', 'D4+F4+A4', 'A#3+D4+F4', 'C4+E4+G4'];
const ROOT = ['D1', 'D1', 'A#0', 'C1'];
const COW =
  'D7 . A6 D7 . A6 F6 . D7 . A6 . F6 . A6 . | D7 . A6 D7 . A6 F6 . E7 . D7 . A6 . F6 . |' +
  'A#6 . F6 A#6 . F6 D6 . A#6 . F6 . D6 . F6 . | C7 . G6 C7 . G6 E6 . C7 . D7 . E7 . G7 . |';
const RUSH =
  'D7 D7 A6 D7 F7 D7 A6 F6 D7 D7 A6 D7 F7 E7 D7 A6 | D7 D7 A6 D7 F7 D7 A6 F6 E7 . D7 . C7 . A6 . |' +
  'A#6 A#6 F6 A#6 D7 A#6 F6 D6 A#6 A#6 F6 A#6 D7 C7 A#6 F6 | C7 C7 G6 C7 E7 C7 G6 E6 G7 . F7 . E7 . D7 . |';
const SLOW = 'A5 - - - F5 - D5 - | F5 - - - E5 - D5 - | D5 - - - F5 - A#5 - | G5 - - - E5 - - - |';

export default {
  id: 'montagem-turbo',
  urlId: 'w7mfedsxc', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Montagem Turbo',
  artist: 'MUSIC LiDAR',
  genre: 'MONTAGEM',
  bpm: 150,
  color: '#ff5a1f',
  levels: { easy: 4, normal: 7, hard: 12 },
  preview: 32,
  chart: { normal: { minGap: 0.14 }, hard: { minGap: 0.085, maxNps: 11, chordP: 0.45 } },
  compose(s) {
    const tamb = { hardkick: 'X..x..X...x..X..', clap: '....X..x...X..x.', hat: 'x.x.x.x.x.x.x.x.' };
    const turbo = { hardkick: 'X..x..X.X.x..X.x', clap: '....X..x.x.X..xx', hat: 'xxxxxxxxxxxxxxxx' };
    const b808 = (from, bars, pat) => bassLine(s, from, bars, ROOT, pat, { type: 'reese' });
    s.seq('bell', 0, 0.25, COW, 0.8);
    s.drums(4, 2, { hardkick: 'X.......X.......', clap: '....X.......X...' }); s.seq('bell', 16, 0.25, COW.split('|').slice(0, 2).join('|'), 0.85); build(s, 6, 2);
    s.crash(32);
    s.drums(8, 16, tamb); b808(8, 16, 'X..x..X...x..X..'); s.seq('bell', 32, 0.25, COW.repeat(4), 1);
    pattern(s, 'stab', 8, 16, 'X.......x.......', (b) => PROG[b % 4], { vel: 0.45, len: 0.35 });
    // 落ち: 半分のテンポに感じるリズム
    s.drums(24, 6, { hardkick: 'X...............', clap: '........X.......' });
    s.seq('lead', 96, 0.5, SLOW + SLOW.split('|').slice(0, 2).join('|'), 0.85);
    s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8); s.crash(176, 0.8);
    // 最後: カウベルの連打と倍のリズム
    s.drums(32, 16, turbo); b808(32, 16, 'X..x..X.X.x..X.o');
    s.seq('bell', 128, 0.25, RUSH.repeat(2) + COW + RUSH, 1);
    s.ghost(() => s.seq('supersaw', 128, 0.5, SLOW.repeat(4), 0.35));
    pattern(s, 'stab', 32, 16, 'X.......x...x...', (b) => PROG[b % 4], { vel: 0.5, len: 0.3 });
    s.crash(192); s.hardkick(192); s.bell(192, 'D7', 2); s.reese(192, 'D1', 3);
  },
};
