// BAILE FUNK / 135 BPM: ブラジルのファンク(マンデラン風)。
// 低い声の掛け声(vox)のくり返しと、それに答える高い声のチョップ、強いキックのタンボルゾン、歪んで音程がすべる 808(b808)。メロディ楽器は入れない
import { build } from './kit.js';

// 低い声の掛け声(1小節16ステップ × 4小節)。'/e' は母音、'>' は後半で音程がすべる
const CHANT =
  'G4/e . . G4/e . . A#4/o . . . G4/e . F4>D4/o - . . | D5/a . . D5/a . . C5/o . A#4/a . G4/e . . . . . |' +
  'G4/e . . G4/e . . A#4/o . . . G4/e . F4>D4/o - . . | D5/a . . D5/a . . F5/o . D5>A#4/a - - . . . . . |';
// 高い声のチョップ(2小節)
const HOOK =
  'G5/a G5/a . G5/a . . A#5/o . G5/a . F5/e . D5>G4/o - - - |' +
  'D#5/o D#5/o . D#5/o . . F5/a . G5/a . . . F5>C5/u - - - |';
const B808 =
  'G1 - - G1 - - G1 - - - G1 - - G1>A#1 - - | G1 - - G1 - - G1 - - - G1 - - G1>D2 - - |' +
  'D#1 - - D#1 - - D#1 - - - D#1 - - D#1>G1 - - | F1 - - F1 - - F1 - - - F1 - - F1>A1 - - |';
const CHOIR = 'G4+A#4+D5 - G4+A#4+D5 - | D#4+G4+A#4 - F4+A4+C5 - |';

export default {
  id: 'baile-pulse',
  urlId: '1s1bmbdr9', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: 'Baile Pulse',
  artist: 'MUSIC LiDAR',
  genre: 'BAILE FUNK',
  bpm: 135,
  color: '#3dff8a',
  levels: { easy: 2, normal: 6, hard: 10 },
  preview: 32,
  chart: { normal: { minGap: 0.15 }, hard: { minGap: 0.1, maxNps: 9, chordP: 0.4 } },
  compose(s) {
    const tamb = { hardkick: 'X..X..X...X..X..', clap: '...x..X....x..X.', hat: '..x...x...x...x.' };
    const tamb2 = { hardkick: 'X..X..X.X.X..X.X', clap: '...x..X..x.x..X.', hat: 'x.xxx.x.x.xxx.xx' };
    // イントロ: 掛け声とキックだけ
    s.drums(0, 4, { hardkick: 'X.......X.......' }); s.seq('vox', 0, 0.25, CHANT, 0.8);
    s.drums(4, 2, { hardkick: 'X..X..X...X..X..' }); s.seq('vox', 16, 0.25, CHANT.split('|').slice(0, 2).join('|'), 0.85); build(s, 6, 2);
    s.crash(32);
    // 1回目: タンボルゾン + 808 + 掛け声
    s.drums(8, 16, tamb); s.seq('b808', 32, 0.25, B808.repeat(4), 1);
    s.seq('vox', 32, 0.25, CHANT.repeat(3) + HOOK.repeat(2), 1);
    // ブレイク: キックを抜いて合唱と高いチョップ
    s.drums(24, 6, { clap: '...x..X....x..X.', hat: 'x.x.x.x.x.x.x.x.' });
    s.seq('vox', 96, 2, CHOIR.repeat(4), 0.4); s.seq('vox', 104, 0.25, HOOK, 0.8); s.seq('vox', 120, 0.25, HOOK.split('|')[0], 0.85);
    s.downer(96, 4); build(s, 30);
    s.crash(128); s.crash(160, 0.8);
    // 2回目: 細かいキック、掛け声と高いチョップの掛け合い
    s.drums(32, 16, tamb2); s.seq('b808', 128, 0.25, B808.repeat(4), 1);
    s.seq('vox', 128, 0.25, (CHANT + HOOK.repeat(2)).repeat(2), 1);
    s.crash(192); s.hardkick(192); s.vox(192, 'G4>D4/o', 1.5, 1); s.b808(192, 'G1', 3);
  },
};
