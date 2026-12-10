// MONTAGEM / 150 BPM: 速くて激しいモンタージェン。
// 声のチョップを細かく連打し、音程を急に落とす。歪んで音程がすべる 808(b808)と倍のタンボルゾン。後半だけフォンクのカウベルを重ねる
import { build } from './kit.js';

// 声のチョップ(1小節16ステップ × 4小節)
const STUT =
  'D6/a D6/a . D6/a . . F6/o . D6/a . . C6/e . A5>D5/a - . | D6/a D6/a . D6/a . . F6/o . G6/a . F6/o . E6>A5/a - - . |' +
  'A#5/a A#5/a . A#5/a . . D6/o . A#5/a . . A5/e . F5>A#4/a - . | C6/a C6/a . C6/a . . E6/o . G6/a G6/a G6/a G6/a A6>D6/o - - - |';
// 16分の連打(最後の盛り上がり)
const RUSH =
  'D6/a D6/o D6/a D6/o F6/a F6/o D6/a D6/o A5/a A5/o D6/a D6/o F6/a E6/o D6/a C6/o | D6/a D6/o D6/a D6/o F6/a F6/o G6/a G6/o A6>D6/a - - - . . . . |' +
  'A#5/a A#5/o A#5/a A#5/o D6/a D6/o A#5/a A#5/o F5/a F5/o A#5/a A#5/o D6/a C6/o A#5/a A5/o | C6/a C6/o C6/a C6/o E6/a E6/o G6/a G6/o A6>D5/a - - - . . . . |';
const B808 =
  'D1 - - D1 - - D1 - - - D1 - - D1>F1 - - | D1 - - D1 - - D1 - - - D1 - - D1>A1 - - |' +
  'A#0 - - A#0 - - A#0 - - - A#0 - - A#0>D1 - - | C1 - - C1 - - C1 - - - C1 - - C1>E1 - - |';
const B808X =
  'D1 - - D1 - - D1 - D1 - D1 - - D1 - D1>A1 | D1 - - D1 - - D1 - D1 - D1 - - D1 - D1>F1 |' +
  'A#0 - - A#0 - - A#0 - A#0 - A#0 - - A#0 - A#0>D1 | C1 - - C1 - - C1 - C1 - C1 - - C1 - C1>G1 |';
const CHOIR = 'D4+F4+A4 - D4+F4+A4 - | A#3+D4+F4 - C4+E4+G4 - |';
const COW =
  'D7 . A6 D7 . A6 F6 . D7 . A6 . F6 . A6 . | D7 . A6 D7 . A6 F6 . E7 . D7 . A6 . F6 . |' +
  'A#6 . F6 A#6 . F6 D6 . A#6 . F6 . D6 . F6 . | C7 . G6 C7 . G6 E6 . C7 . D7 . E7 . G7 . |';

export default {
  id: 'montagem-turbo',
  urlId: 'w7mfedsxc', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Montagem Turbo',
  artist: 'MUSIC LiDAR',
  genre: 'MONTAGEM',
  bpm: 150,
  color: '#ff5a1f',
  levels: { easy: 3, normal: 6, hard: 12 },
  preview: 32,
  chart: { normal: { minGap: 0.14 }, hard: { minGap: 0.085, maxNps: 11, chordP: 0.45 } },
  compose(s) {
    const tamb = { hardkick: 'X..x..X...x..X..', clap: '....X..x...X..x.', hat: 'x.x.x.x.x.x.x.x.' };
    const turbo = { hardkick: 'X..x..X.X.x..X.x', clap: '....X..x.x.X..xx', hat: 'xxxxxxxxxxxxxxxx' };
    s.seq('vox', 0, 0.25, STUT, 0.8);
    s.drums(4, 2, { hardkick: 'X.......X.......', clap: '....X.......X...' }); s.seq('vox', 16, 0.25, STUT.split('|').slice(0, 2).join('|'), 0.85); build(s, 6, 2);
    s.crash(32);
    s.drums(8, 16, tamb); s.seq('b808', 32, 0.25, B808.repeat(4), 1); s.seq('vox', 32, 0.25, STUT.repeat(4), 1);
    // 落ち: 半分のテンポに感じるリズムと合唱
    s.drums(24, 6, { hardkick: 'X...............', clap: '........X.......' });
    s.setVowel('o'); s.seq('vox', 96, 2, CHOIR.repeat(3), 0.4); s.setVowel('a');
    s.seq('vox', 112, 0.25, STUT.split('|').slice(2, 4).join('|'), 0.8);
    s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8); s.crash(176, 0.8);
    // 最後: 声の連打と倍のリズム、フォンクのカウベル
    s.drums(32, 16, turbo); s.seq('b808', 128, 0.25, B808X.repeat(4), 1);
    s.seq('vox', 128, 0.25, STUT + RUSH + STUT + RUSH, 1);
    s.ghost(() => s.seq('bell', 128, 0.25, COW.repeat(4), 0.5));
    s.crash(192); s.hardkick(192); s.vox(192, 'D6>D5/a', 1.5, 1); s.b808(192, 'D1', 3);
  },
};
