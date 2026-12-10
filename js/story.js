// ストーリーモード(1.107.0〜)
// 音が消えた世界を、スキャナー(プレイヤー)とナビが曲を取り戻しながら進む。5章 × 6ステージ = 30ステージ
//  - ステージは順番に開く(前のステージをクリアすると次が開く)。6つ目は章のボス
//  - 条件はスコア(min)か FC。ふつうのプレイと同じ記録・ランキング・コインに入る(playing.extra.story)
//  - ログイン中: 条件を満たしたら mlidar_story_clear。サーバーが自分の自己ベスト(best)で確かめ、はじめてならコイン。進み具合は meta.story
//  - ゲスト: 端末だけ(localStorage の mlidar:story)。コインなし。ログインしたら、端末の進み具合はサーバーには移さない(遊び直して確かめる)
//  - **ステージの曲・難易度・条件・コインはサーバーの mlidar_story_stages と同じにする**(条件を確かめるのはサーバー)
import * as acc from './account.js';
import { rpc } from './ranking.js';
import { load, save } from './storage.js';

const $ = (id) => document.getElementById(id);

export const CHAPTERS = [
  { n: 1, title: 'はじまりの信号', en: 'FIRST SIGNAL', color: '#7ff9ff', intro: '音が消えて、世界は真っ暗になった。でも、どこかでかすかな信号が鳴っている。スキャナーを起動して、最初の曲を取り戻そう。' },
  { n: 2, title: '街の灯り', en: 'CITY LIGHTS', color: '#ff7ad9', intro: '取り戻した音で、眠っていた街に灯りがともりはじめた。ネオンの奥に、もっと強い信号がある。' },
  { n: 3, title: '嵐の海', en: 'STORM SEA', color: '#5aa8ff', intro: '街を抜けると、荒れた海。波の音にまぎれて、信号が何度も途切れる。ノーツを1つも落とさずに渡りきれ。' },
  { n: 4, title: '星の城塞', en: 'STAR FORTRESS', color: '#b48cff', intro: '空に浮かぶ城塞。ここを守るスキャナーたちが、信号の源への道をふさいでいる。' },
  { n: 5, title: '信号の源へ', en: 'THE SOURCE', color: '#ffd25e', intro: 'すべての音が生まれた場所。最後の信号を取り戻せば、世界に音楽が戻ってくる。' },
];

// [id, 曲id, 難易度, 最低スコア, FCが要るか, コイン, ナビのひとこと]
const S = [
  ['1-1', 'first-light', 'easy', 600000, false, 100, '聞こえる? まずはこの曲から。落ち着いて、流れてくる光に合わせて叩いて。'],
  ['1-2', 'hello-lane', 'easy', 700000, false, 100, 'いい感じ! レーンが少しずつ明るくなってきた。もう少し正確に。'],
  ['1-3', 'lemon-soda', 'normal', 600000, false, 100, 'ここから NORMAL。ノーツが増えるけど、リズムは体が覚えてるはず。'],
  ['1-4', 'morning-coffee', 'normal', 750000, false, 100, '朝の信号をキャッチ。テンポに乗って、ゆったりと。'],
  ['1-5', 'sunny-parade', 'normal', 800000, false, 100, 'パレードの音が戻ってきた! にぎやかだけど、あわてないで。'],
  ['1-6', 'island-signal', 'normal', 850000, false, 400, '【BOSS】強い信号を発見。この島の音を取り戻せば、次の場所へ行ける。ランク A を目指して!'],
  ['2-1', 'neon-highway', 'normal', 800000, false, 100, '夜の高速道路。ネオンの光がノーツに混ざってる。見失わないで。'],
  ['2-2', 'jazz-cafe', 'normal', 850000, false, 100, '路地裏のジャズカフェ。スウィングするリズムに気をつけて。'],
  ['2-3', 'retro-arcade', 'normal', 850000, false, 100, '古いゲームセンターから電子音。ここは得意なんじゃない?'],
  ['2-4', 'disco-mirrorball', 'hard', 700000, false, 100, 'ここから HARD。ミラーボールの光が速い。スコア 70万で通れる。'],
  ['2-5', 'ocean-drive', 'hard', 750000, false, 100, '海沿いの道へ。風が強くなってきた…。'],
  ['2-6', 'neon-boulevard', 'hard', 800000, false, 400, '【BOSS】街でいちばん明るい大通り。ここの信号は手ごわいよ。'],
  ['3-1', 'deep-blue-current', 'hard', 800000, false, 120, '海の底から信号。深い流れにのまれないで。'],
  ['3-2', 'celtic-run', 'hard', 850000, false, 120, '嵐の中の船の歌。速いけど、楽しんで。'],
  ['3-3', 'dragon-gate', 'hard', 800000, false, 120, '波の向こうに竜の門。くぐれば、嵐の中心まであと少し。'],
  ['3-4', 'koi-pond', 'hard', 0, true, 120, '静かな池。ここは条件が違う: 1つもミスせずに(フルコンボで)渡りきって。'],
  ['3-5', 'liquid-sky', 'hard', 850000, false, 120, '空と海がまざって、どっちが上かわからない…。リズムだけを信じて。'],
  ['3-6', 'brave-horizon', 'hard', 850000, false, 500, '【BOSS】嵐の中心。水平線の向こうへ、勇気を出して。'],
  ['4-1', 'stellar-gate', 'hard', 850000, false, 150, '星の門をくぐると、空に城塞が浮かんでいた。'],
  ['4-2', 'crystal-fortress', 'hard', 800000, false, 150, '水晶の壁。光が反射して、ノーツがいくつにも見える。'],
  ['4-3', 'lidar-rush', 'hard', 850000, false, 150, '城塞のスキャナーたちが走ってくる。こっちも全力でスキャン!'],
  ['4-4', 'sky-prism', 'hard', 900000, false, 150, '七色のプリズム。ここはランク AA が必要。'],
  ['4-5', 'neon-samurai', 'hard', 0, true, 150, '門番のサムライ。一太刀も受けずに(フルコンボで)通り抜けて。'],
  ['4-6', 'final-protocol', 'hard', 850000, false, 600, '【BOSS】城塞の主。最後の手順を止めれば、信号の源への道が開く。'],
  ['5-1', 'time-twister', 'hard', 850000, false, 200, '時間がねじれてる。速くなったり遅くなったり…でも拍はうそをつかない。'],
  ['5-2', 'polygon-fracture', 'hard', 800000, false, 200, '世界が多面体に割れていく。拍子が変わっても、数えつづけて。'],
  ['5-3', 'abyss-gate', 'hard', 900000, false, 200, '深淵の門。ここもランク AA。'],
  ['5-4', 'event-horizon', 'hard', 850000, false, 200, '光さえ戻れない境界線。ここを越えたら、もう少し。'],
  ['5-5', 'overclock-omega', 'hard', 900000, false, 200, 'スキャナーが熱い…! 限界まで回して、AA で突破!'],
  ['5-6', 'infinity-breaker', 'hard', 900000, false, 1000, '【FINAL】信号の源。すべての音がここから生まれた。最後の1曲、世界に音楽を返そう。'],
];
export const STAGES = S.map(([id, song, diff, min, fc, coins, text], i) => ({ id, ord: i + 1, ch: +id[0], song, diff, min, fc, coins, text, boss: id.endsWith('-6') }));

let ui = null; // { entries, esc, toast, jacketURL, play(entry, d, custom, live, extra), overlay(id, on) }
let curCh = 1;

// クリア済みのステージ(ログイン中はサーバー、ゲストは端末)
export function cleared() {
  const s = acc.getState();
  return new Set(s ? s.meta?.story || [] : load('story', []));
}
const isOpen = (st, done) => st.ord === 1 || done.has(STAGES[st.ord - 2].id);
const condText = (st) => (st.fc ? 'フルコンボ' : st.min >= 900000 ? `ランク AA(${(st.min / 10000).toFixed(0)}万点)以上` : st.min >= 850000 ? `ランク A(${(st.min / 10000).toFixed(0)}万点)以上` : `${(st.min / 10000).toFixed(0)}万点以上`);
export const meets = (st, r) => (st.fc ? !!r.fc : r.score >= st.min);

export function initStory(api) {
  ui = api;
  $('story')?.addEventListener('click', onClick);
}

export function openStory() {
  const done = cleared();
  // 次に遊ぶステージの章を開く
  const next = STAGES.find((st) => !done.has(st.id));
  curCh = next ? next.ch : 5;
  render();
  ui.overlay('story', true);
}

function render() {
  const box = $('story-box');
  if (!box) return;
  const done = cleared();
  const ch = CHAPTERS[curCh - 1];
  const list = STAGES.filter((st) => st.ch === curCh);
  const chOpen = (n) => n === 1 || done.has(`${n - 1}-6`);
  const total = done.size;
  box.style.setProperty('--sc', ch.color);
  box.innerHTML = `<div class="st-head">
      <div><small>STORY MODE ・ ${total} / ${STAGES.length}</small><h2>CHAPTER ${ch.n}<b>${ch.title}</b></h2></div>
      <button class="chip" data-close>閉じる</button>
    </div>
    <nav class="st-chapters">${CHAPTERS.map((c) => `<button type="button" class="st-ch${c.n === curCh ? ' sel' : ''}${chOpen(c.n) ? '' : ' lock'}" data-ch="${c.n}" style="--cc:${c.color}" ${chOpen(c.n) ? '' : 'disabled'}><small>${c.n}</small>${chOpen(c.n) ? c.en : '🔒'}${STAGES.filter((s) => s.ch === c.n).every((s) => done.has(s.id)) ? ' ✓' : ''}</button>`).join('')}</nav>
    <p class="st-intro">${ch.intro}</p>
    <ol class="st-map">${list.map((st) => {
      const e = ui.entries.find((x) => x.id === st.song);
      const ok = done.has(st.id), open = isOpen(st, done);
      return `<li class="st-node${ok ? ' done' : open ? ' open' : ' lock'}${st.boss ? ' boss' : ''}">
        <button type="button" data-stage="${st.id}" ${open ? '' : 'disabled'}>
          <span class="st-num">${st.id}</span>
          ${open && e ? `<img src="${ui.jacketURL(e, 96)}" alt="" loading="lazy">` : '<span class="st-q">?</span>'}
          <span class="st-info"><b>${open && e ? ui.esc(e.title) : '???'}</b><small>${st.diff.toUpperCase()}${open && e ? ` Lv${e.levels?.[st.diff] ?? '?'}` : ''} ・ ${condText(st)}</small><em>${ok ? 'CLEAR ✓' : `◎${st.coins}`}</em></span>
        </button></li>`;
    }).join('')}</ol>
    <div class="st-talk" id="st-talk" hidden></div>
    ${acc.isLoggedIn() ? '' : '<p class="muted small">ゲストの進み具合はこの端末だけに残ります。ログインすると、クリアのたびにコインがもらえます</p>'}`;
}

function showStage(st) {
  const e = ui.entries.find((x) => x.id === st.song);
  const talk = $('st-talk');
  if (!e || !talk) return;
  const done = cleared().has(st.id);
  talk.hidden = false;
  talk.innerHTML = `<div class="st-navi"><span class="st-navi-ico" aria-hidden="true"></span><p><small>NAVI</small>${ui.esc(st.text)}</p></div>
    <div class="st-go"><span>${ui.esc(e.title)} ・ ${st.diff.toUpperCase()} ・ クリア条件: <b>${condText(st)}</b>${done ? ' ・ クリア済み' : ''}</span>
    <button class="btn-glow" data-play="${st.id}">${done ? 'もう一度遊ぶ' : 'スタート'}</button></div>`;
  talk.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  talk.querySelector('[data-play]').focus({ preventScroll: true });
}

function onClick(ev) {
  if (ev.target.closest('[data-close]') || ev.target.id === 'story') { ui.overlay('story', false); return; }
  const ch = ev.target.closest('[data-ch]');
  if (ch && !ch.disabled) { curCh = +ch.dataset.ch; render(); return; }
  const sb = ev.target.closest('[data-stage]');
  if (sb && !sb.disabled) { showStage(STAGES.find((s) => s.id === sb.dataset.stage)); return; }
  const pb = ev.target.closest('[data-play]');
  if (pb) {
    const st = STAGES.find((s) => s.id === pb.dataset.play);
    const e = ui.entries.find((x) => x.id === st.song);
    ui.overlay('story', false);
    ui.play(e, st.diff, null, null, { story: st });
  }
}

// リザルト: 条件を満たしたかを出し、満たしていればクリアにする
// afterSave: ログイン中は playResult(サーバーの自己ベストの更新)が終わってから呼ぶ
export async function storyResult(st, r, isCurrent) {
  const box = $('r-story');
  if (!box) return;
  box.hidden = false;
  const ok = meets(st, r);
  const nextSt = STAGES[st.ord];
  const head = `<p class="st-r-head">STORY ${st.id} ・ クリア条件: ${condText(st)}</p>`;
  if (!ok) {
    box.innerHTML = head + `<p class="st-r-ng">あと少し! ${st.fc ? 'ミスをなくしてもう一度' : `あと ${(st.min - r.score).toLocaleString()} 点`}</p><button class="btn-line small" data-story-retry>ストーリーに戻る</button>`;
    box.querySelector('[data-story-retry]').addEventListener('click', () => openStory());
    return;
  }
  const already = cleared().has(st.id);
  let coins = 0;
  if (acc.isLoggedIn()) {
    box.innerHTML = head + '<p class="r-msg">クリアを記録中…</p>';
    try {
      const res = await rpc('mlidar_story_clear', { p_token: acc.getToken(), p_stage: st.id });
      if (res?.state) acc.applyState(res.state);
      coins = res?.coins || 0;
    } catch (e) {
      console.warn(e);
      if (!isCurrent()) return;
      box.innerHTML = head + `<p class="r-msg">クリアを記録できませんでした(${ui.esc(acc.errText(e))})</p>`;
      return;
    }
  } else {
    const d = load('story', []);
    if (!d.includes(st.id)) { d.push(st.id); save('story', d); }
  }
  if (!isCurrent()) return;
  const end = !nextSt;
  box.innerHTML = head + `<p class="st-r-ok">STAGE CLEAR!${coins ? ` <span class="coin-ico">◎</span> +${coins}` : ''}</p>
    ${!already && st.boss ? `<p class="st-r-boss">${end ? '🎉 世界に音楽が戻った! ストーリーをすべてクリアしました' : `CHAPTER ${st.ch} クリア! 第${st.ch + 1}章「${CHAPTERS[st.ch].title}」が開いた`}</p>` : ''}
    ${end ? '' : '<button class="btn-glow small" data-story-next>次のステージへ</button> '}<button class="btn-line small" data-story-map>マップ</button>`;
  box.querySelector('[data-story-next]')?.addEventListener('click', () => { openStory(); const t = STAGES[st.ord]; if (t) setTimeout(() => showStage(t), 50); });
  box.querySelector('[data-story-map]').addEventListener('click', () => openStory());
  if (!already) ui.toast(st.boss ? `CHAPTER ${st.ch} クリア!` : `STORY ${st.id} クリア!`, 3000);
}
