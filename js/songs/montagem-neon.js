// BRAZILIAN PHONK / 130 BPM: モンタージェン(ブラジルのファンクの「切り貼り」の曲)。
// 主役は声のチョップ(vox。母音と音程を変えながら同じフレーズをくり返す)、音が割れるほど歪んで音程がすべる 808(b808)、タンボルゾンのリズム。
// メロディは声のチョップだけにして、くり返しで押す。2回目のドロップだけフォンクのカウベルを重ねる
import { build } from './kit.js';

// 声のチョップ(1小節16ステップ × 2小節)。'/o' は母音、'>' は後半で音程がすべる
const CHOP =
  'F#5/a . F#5/a . A5/o . F#5/a . . . E5/e . C#5/a . . . |' +
  'F#5/a . F#5/a . A5/o . B5/a . A5>F#5/o - - . . . . . |';
const CHOP2 =
  'C#6/a . C#6/a . B5/o . A5/a . F#5/e . . E5>C#5/o - - . . |' +
  'C#6/a . C#6/a . E6/o . C#6/a . B5/a . A5/o . F#5>C#5/a - - - |';
// 歪んだ 808(タンボルゾンのキックに合わせる。小節の終わりで上へすべる)
const B808 =
  'F#1 - - F#1 - - F#1 - - - F#1 - - F#1>A1 - - | F#1 - - F#1 - - F#1 - - - F#1 - - F#1>C#2 - - |' +
  'D1 - - D1 - - D1 - - - D1 - - D1>F#1 - - | E1 - - E1 - - E1 - - - E1 - - E1>G#1 - - |';
// 落ちの合唱(「オー」)
const CHOIR = 'F#4+A4+C#5 - F#4+A4+C#5 - | D4+F#4+A4 - E4+G#4+B4 - |';
const COW = 'F#6 . F#6 . A6 . F#6 . C#6 . . F#6 . E6 . C#6 | F#6 . F#6 . A6 . B6 . A6 . F#6 . E6 . C#6 . |';

export default {
  id: 'montagem-neon',
  urlId: 'edhaosmg5', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Montagem Neon',
  artist: 'MUSIC LiDAR',
  genre: 'BRAZILIAN PHONK',
  bpm: 130,
  color: '#ff3df0',
  levels: { easy: 3, normal: 6, hard: 10 },
  preview: 32,
  chart: { normal: { minGap: 0.15 }, hard: { minGap: 0.1, maxNps: 8.5, chordP: 0.35 } },
  compose(s) {
    // タンボルゾン(ブラジルのファンクのリズム)
    const tamb = { kick: 'X..x..X...x..X..', clap: '....X..x...X..x.', hat: 'x.x.x.x.x.x.x.x.' };
    const tamb2 = { ...tamb, kick: 'X..x..X.X.x..X.x', hat: 'x.xxx.x.x.xxx.xx' };
    // イントロ: 声のチョップだけ → 手拍子 → 盛り上げ
    s.seq('vox', 0, 0.25, CHOP.repeat(2), 0.75);
    s.drums(4, 2, { clap: '....X.......X...' }); s.seq('vox', 16, 0.25, CHOP, 0.85); build(s, 6, 2);
    s.crash(32);
    // 1回目のドロップ: チョップ + 808 + リズムだけ
    s.drums(8, 16, tamb); s.seq('b808', 32, 0.25, B808.repeat(4), 1);
    s.seq('vox', 32, 0.25, CHOP.repeat(6) + CHOP2.repeat(2), 1);
    // 落ち: 合唱と、まばらなチョップ
    s.setVowel('o'); s.seq('vox', 96, 2, CHOIR.repeat(4), 0.4); s.setVowel('a');
    s.seq('vox', 104, 0.25, CHOP2, 0.7); s.seq('vox', 120, 0.25, CHOP2, 0.8);
    s.drums(28, 2, { kick: 'X.......X.......', clap: '....X.......X...' }); s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8);
    // 2回目のドロップ: 細かいリズム、チョップの高い版、フォンクのカウベル
    s.drums(32, 16, tamb2); s.seq('b808', 128, 0.25, B808.repeat(4), 1);
    s.seq('vox', 128, 0.25, (CHOP + CHOP2).repeat(4), 1);
    s.ghost(() => s.seq('bell', 160, 0.25, COW.repeat(4), 0.55));
    s.crash(192); s.kick(192); s.vox(192, 'F#5>C#5/o', 1.5, 1); s.b808(192, 'F#1', 3);
  },
};
