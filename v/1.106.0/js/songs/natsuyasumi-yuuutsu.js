// 音源ファイルを使う曲。
// 音楽: 前頭葉まだ半分「夏休み。それはとても憂鬱なこと」。https://www.youtube.com/@Zentoyo104hanbun
// 作者さんの許可を得て使用(2026-12-04)。歌ありの音源を鳴らし、INST の音源は譜面の音取りだけに使った(INST はゲームに入れない)。
// 音源は wav を mp3 にしてから tools/encrypt_audio.mjs で AES-GCM 暗号化した .bin で置き、ゲーム内(js/external-audio.js)で復号して鳴らす。平文の音源は置かない。
// 「きくだけ」モードには入れない(player.js はクレジットのある曲を入れない)。ジャケットは作者さんのジャケット画像(img/jackets/natsuyasumi-yuuutsu.jpg)。
// 譜面: chart.py で EASY、varied.py(区切りの表 tools/audiochart/sections/natsuyasumi-yuuutsu.txt)で NORMAL〜INFERNO。BPM 133
import data from './natsuyasumi-yuuutsu.data.js';

export default {
  id: 'natsuyasumi-yuuutsu',
  urlId: 'ruc3a4kow', // 曲ページのURL (music/<urlId>/)。公開後は変えない
  title: '夏休み。それはとても憂鬱なこと',
  artist: '前頭葉まだ半分',
  genre: 'VOCAL POP',
  color: '#7f8cff',
  bpm: data.bpm,
  offset: data.offset, // 1拍目の位置(秒)
  duration: data.duration,
  audio: 'audio/natsuyasumi-yuuutsu.bin',
  audioKey: 'aes:qPt+J/XzPdF0J0s5ro5q5RHy0cG+Oi+LttrtmbJqw2o=',
  fixedCharts: data.charts,
  levels: { easy: 3, normal: 5, hard: 8, extra: 11, inferno: 12 },
  // 字幕はサーバーの歌詞(mlidar_lyrics)。譜面メーカーの「🎤 歌詞」で直す。次の行の秒まで出たまま。書き方(行の頭):
  //   なし=原稿用紙(レーンの左・縦書き。「/」で列、「　」で1マスあける) / 皿:=お皿(上の真ん中・半透明) / 大:=左上に大きな白い字 /
  //   吹:=右下の吹き出し(「～」から後ろは波線) / 中:=真ん中に小さな字 / ぐ:=右上のぐにゃぐにゃの吹き出し / 楕@横,縦,幅,高さ(,白):=楕円の吹き出し(画面の%) / 字@左,縦,字の高さ:=好きな所に大きな字(画面の%) / 背景:#色=背景の色(字幕にはしない。「背景:」で戻す) / いちばん頭に + =前の字幕を消さずに重ねる / 「/」だけ=消す
  lyricStyle: 'genkou', // 歌詞はレーンの左に原稿用紙の吹き出しで縦書き(原曲のMVのモチーフ。行の中を「/」で区切ると列が分かれる)
  nameTag: '5年3組', // レーンの右に名札(クラスと、名前 = プレイヤー名。原曲の MV のモチーフ)
  previewAt: 76.1, // 秒(サビ)
  jacket: 'img/jackets/natsuyasumi-yuuutsu.jpg',
  credit: '音楽:前頭葉まだ半分「夏休み。それはとても憂鬱なこと」',
  creditUrl: 'https://www.youtube.com/@Zentoyo104hanbun',
};
