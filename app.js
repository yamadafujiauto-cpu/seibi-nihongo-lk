/* せいび にほんご — 整備士向け 日本語自習PWA（AIなし・無料・スマホ完結）
   - 今日の30分メニュー（朝の自習を誘導）
   - 単語帳: 漢字 + ふりがな + ローマ字 + 英語の意味 + 音声(TTS)
   - フレーズ/会話: 聞いて、まねして言う（シャドーイング）/ ロールプレイ(音声認識で判定)
   - 聞き取りクイズ: 音声を聞いて意味を当てる
*/

const view = document.getElementById('view');
const titleEl = document.getElementById('appTitle');
const backBtn = document.getElementById('backBtn');
const romajiBtn = document.getElementById('romajiBtn');
const toastEl = document.getElementById('toast');

let DATA = null;
let showRomaji = localStorage.getItem('romaji') !== 'off';

// 表示言語（各公開URLで window.SEIBI_LANG = 'si' | 'ne' | 'my' を設定。未設定なら英語）
const LANG = (window.SEIBI_LANG || 'en');
// その項目の「意味」（母国語優先・なければ英語）
function meaning(it) { return (it && (it[LANG] || it.en)) || ''; }
// 母国語表示のとき、補助として英語も出す
function engHint(it) { return (LANG !== 'en' && it && it.en) ? it.en : ''; }

// ---------- utils ----------
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function esc(s) { return (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function toast(msg, ms = 2200) {
  toastEl.textContent = msg; toastEl.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (toastEl.hidden = true), ms);
}
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- speech (TTS) : 日本語 ----------
let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function pickJaVoice() {
  return voices.find(v => /ja[-_]JP/i.test(v.lang)) || voices.find(v => /^ja/i.test(v.lang)) || null;
}
function speak(text, rate = 0.9) {
  if (!window.speechSynthesis) { toast('この端末は読み上げに対応していません'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP'; u.rate = rate;
  const v = pickJaVoice(); if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ---------- speech recognition : 日本語 ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function recognizeOnce() {
  return new Promise((resolve, reject) => {
    if (!SR) { reject(new Error('no-sr')); return; }
    const r = new SR();
    r.lang = 'ja-JP'; r.interimResults = false; r.maxAlternatives = 1;
    let done = false;
    r.onresult = e => { done = true; resolve(e.results[0][0].transcript); };
    r.onerror = e => { if (!done) reject(new Error(e.error)); };
    r.onend = () => { if (!done) reject(new Error('no-speech')); };
    r.start();
  });
}
// かな/記号を除き、文字の重なりで一致度を出す（日本語向けの簡易判定）
function jaNormalize(s) { return (s || '').replace(/[\s、。．，！？!?・「」（）()0-9０-９a-zA-Z〜~]/g, ''); }
function jaSimilarity(said, target) {
  const a = jaNormalize(said), b = jaNormalize(target);
  if (!a.length) return 0;
  const setB = {}; for (const c of b) setB[c] = (setB[c] || 0) + 1;
  let hit = 0; for (const c of a) { if (setB[c] > 0) { hit++; setB[c]--; } }
  return Math.round((hit / Math.max(a.length, b.length)) * 100);
}

// ---------- romaji toggle ----------
function applyRomaji() {
  view.classList.toggle('romaji-off', !showRomaji);
  romajiBtn.classList.toggle('off', !showRomaji);
}
romajiBtn.onclick = () => {
  showRomaji = !showRomaji;
  localStorage.setItem('romaji', showRomaji ? 'on' : 'off');
  applyRomaji();
  toast(showRomaji ? 'ローマ字: ON' : 'ローマ字: OFF（漢字・かなで練習）');
};

// ---------- router ----------
function go(hash) { location.hash = hash; }
window.addEventListener('hashchange', render);
window.addEventListener('load', boot);

async function boot() {
  try {
    const res = await fetch('data/content.json', { cache: 'no-store' });
    DATA = await res.json();
  } catch (e) {
    view.innerHTML = '<div class="warn-box">データの読み込みに失敗しました（data/content.json）。</div>';
    return;
  }
  render();
}

function render() {
  const hash = location.hash.replace(/^#/, '');
  const parts = hash.split('/').filter(Boolean);
  speechSynthesis && speechSynthesis.cancel();
  if (parts[0] === 'vocab' && parts[1] != null) renderVocabGroup(Number(parts[1]));
  else if (parts[0] === 'vocab') renderVocabList();
  else if (parts[0] === 'phrases' && parts[1] != null) renderPhraseGroup(Number(parts[1]));
  else if (parts[0] === 'phrases') renderPhraseList();
  else if (parts[0] === 'dialogues' && parts[1] != null) renderDialogue(Number(parts[1]));
  else if (parts[0] === 'dialogues') renderDialogueList();
  else if (parts[0] === 'quiz') renderQuiz();
  else renderHome();
  applyRomaji();
  window.scrollTo(0, 0);
}

function setHeader(title, showBack) {
  titleEl.textContent = title;
  backBtn.hidden = !showBack;
  backBtn.onclick = () => history.length > 1 ? history.back() : go('/');
}

// ---------- Home ----------
function renderHome() {
  setHeader('せいび にほんご', false);
  const wrap = h('<div></div>');

  // routine banner
  const r = DATA.routine;
  const banner = h(`<div class="routine"><h2>${esc(r.title)}</h2><div class="sub">毎朝30分。上から順番にやりましょう。</div></div>`);
  r.steps.forEach(s => {
    const step = h(`
      <div class="step">
        <span class="min">${s.min}分</span>
        <span class="ic">${s.icon}</span>
        <span class="tx"><span class="l">${esc(s.label)}</span><span class="d">${esc(s.desc)}</span></span>
        <span class="chev">›</span>
      </div>`);
    step.onclick = () => go(s.go);
    banner.appendChild(step);
  });
  wrap.appendChild(banner);

  // menu
  wrap.appendChild(h('<div class="section-title">メニュー</div>'));
  const menus = [
    { icon: '📒', t: '単語帳', s: `工具・部品・指示など ${DATA.vocab.length} カテゴリ`, go: '#/vocab' },
    { icon: '💬', t: 'フレーズ・指示', s: `現場で使う言い方 ${DATA.phrases.length} グループ`, go: '#/phrases' },
    { icon: '🔧', t: '現場の会話', s: `ロールプレイ ${DATA.dialogues.length} 本`, go: '#/dialogues' },
    { icon: '✅', t: '聞き取りクイズ', s: '音声を聞いて意味を当てる', go: '#/quiz' },
  ];
  menus.forEach(m => {
    const card = h(`
      <div class="menu-card">
        <div class="badge">${m.icon}</div>
        <div class="meta"><div class="t">${esc(m.t)}</div><div class="s">${esc(m.s)}</div></div>
        <div class="chev">›</div>
      </div>`);
    card.onclick = () => go(m.go);
    wrap.appendChild(card);
  });
  wrap.appendChild(h('<div class="hint">🔊 をタップすると日本語の音声が流れます。右上の「A」でローマ字の表示を切り替えられます。</div>'));
  view.replaceChildren(wrap);
}

// ---------- Vocab ----------
function renderVocabList() {
  setHeader('単語帳', true);
  const wrap = h('<div></div>');
  DATA.vocab.forEach((g, i) => {
    const card = h(`
      <div class="menu-card">
        <div class="badge">${g.icon || '📒'}</div>
        <div class="meta"><div class="t">${esc(g.group)}</div><div class="s">${g.items.length} 語</div></div>
        <div class="chev">›</div>
      </div>`);
    card.onclick = () => go(`/vocab/${i}`);
    wrap.appendChild(card);
  });
  view.replaceChildren(wrap);
}

function renderVocabGroup(i) {
  const g = DATA.vocab[i];
  if (!g) { go('/vocab'); return; }
  setHeader(g.group, true);
  const wrap = h('<div></div>');
  if (!window.speechSynthesis) wrap.appendChild(h('<div class="warn-box">この端末は音声読み上げに未対応です。Chrome / Safari を推奨します。</div>'));
  const card = h('<div class="sec-card"></div>');
  g.items.forEach(it => card.appendChild(wordRow(it)));
  wrap.appendChild(card);
  const tb = h('<div class="toolbar"></div>');
  const playAll = h('<button class="btn primary">▶ 全部つづけて聞く</button>');
  playAll.onclick = () => speakSeq(g.items.map(x => x.ja), 0);
  const quizBtn = h('<button class="btn">✅ このカテゴリでクイズ</button>');
  quizBtn.onclick = () => go(`/quiz/${i}`);
  tb.appendChild(playAll); tb.appendChild(quizBtn);
  card.appendChild(tb);
  view.replaceChildren(wrap);
}

function wordRow(it) {
  const el = h(`
    <div class="word">
      <div class="body">
        <div class="kana">${esc(it.kana || '')}</div>
        <div class="ja">${esc(it.ja)}</div>
        <div class="romaji">${esc(it.romaji || '')}</div>
        <div class="en">${esc(meaning(it))}</div>
        ${engHint(it) ? `<div class="enhint">${esc(engHint(it))}</div>` : ''}
      </div>
      <div class="spk">🔊</div>
    </div>`);
  el.onclick = () => speak(it.ja);
  return el;
}

// ---------- Phrases ----------
function renderPhraseList() {
  setHeader('フレーズ・指示', true);
  const wrap = h('<div></div>');
  DATA.phrases.forEach((g, i) => {
    const card = h(`
      <div class="menu-card">
        <div class="badge">${g.icon || '💬'}</div>
        <div class="meta"><div class="t">${esc(g.group)}</div><div class="s">${g.items.length} 文</div></div>
        <div class="chev">›</div>
      </div>`);
    card.onclick = () => go(`/phrases/${i}`);
    wrap.appendChild(card);
  });
  view.replaceChildren(wrap);
}

function renderPhraseGroup(i) {
  const g = DATA.phrases[i];
  if (!g) { go('/phrases'); return; }
  setHeader(g.group, true);
  const wrap = h('<div></div>');
  if (!SR) wrap.appendChild(h('<div class="warn-box">音声認識に未対応の端末では「言ってみる」の自動判定は使えません（読み上げは使えます）。Chrome 推奨。</div>'));
  const card = h('<div class="sec-card"></div>');
  g.items.forEach(it => card.appendChild(phraseRow(it)));
  wrap.appendChild(card);
  view.replaceChildren(wrap);
}

function phraseRow(it) {
  const el = h(`
    <div class="word">
      <div class="body">
        <div class="kana">${esc(it.kana || '')}</div>
        <div class="ja">${esc(it.ja)}</div>
        <div class="romaji">${esc(it.romaji || '')}</div>
        <div class="en">${esc(meaning(it))}</div>
        ${engHint(it) ? `<div class="enhint">${esc(engHint(it))}</div>` : ''}
        <div class="rec-row"></div>
      </div>
      <div class="spk">🔊</div>
    </div>`);
  el.querySelector('.spk').onclick = (e) => { e.stopPropagation(); speak(it.ja); };
  el.onclick = () => speak(it.ja);
  const row = el.querySelector('.rec-row');
  if (SR) {
    const sayBtn = h('<button class="btn" style="margin-top:8px">🎤 言ってみる</button>');
    sayBtn.onclick = async (e) => {
      e.stopPropagation();
      const old = el.querySelector('.heard'); if (old) old.remove();
      const note = h('<span class="heard">🎤 聞いています…</span>');
      row.appendChild(note);
      try {
        const said = await recognizeOnce();
        const score = jaSimilarity(said, it.ja);
        const ok = score >= 55;
        note.className = 'heard ' + (ok ? 'ok' : 'ng');
        note.textContent = `${ok ? '◎ よくできました' : '△ もう一度'}：「${said}」（${score}%）`;
      } catch (err) {
        note.className = 'heard ng';
        note.textContent = '聞き取れませんでした。もう一度どうぞ。';
      }
    };
    row.appendChild(sayBtn);
  }
  return el;
}

// ---------- Dialogues ----------
function renderDialogueList() {
  setHeader('現場の会話', true);
  const wrap = h('<div></div>');
  DATA.dialogues.forEach(d => {
    const card = h(`
      <div class="menu-card">
        <div class="badge">🔧</div>
        <div class="meta"><div class="t">${esc(d.title)}</div><div class="s">${esc(d.context || '')}</div></div>
        <div class="chev">›</div>
      </div>`);
    card.onclick = () => go(`/dialogues/${d.id}`);
    wrap.appendChild(card);
  });
  view.replaceChildren(wrap);
}

function renderDialogue(id) {
  const d = DATA.dialogues.find(x => x.id === id);
  if (!d) { go('/dialogues'); return; }
  setHeader(d.title, true);
  const wrap = h('<div></div>');
  if (d.context) wrap.appendChild(h(`<div class="context-note">${esc(d.context)}</div>`));
  if (!SR) wrap.appendChild(h('<div class="warn-box">音声認識に未対応の端末では、ロールプレイの自動判定は使えません。</div>'));

  const card = h('<div class="sec-card"></div>');
  const you = d.yourRole;
  let roleplay = false;

  d.lines.forEach(line => {
    const isYou = you && line.speaker === you;
    const el = h(`
      <div class="line ${isYou ? 'you' : ''}">
        <span class="who">${esc(line.speaker)}</span>
        <span class="txt">
          <span class="kana">${esc(line.kana || '')}</span>
          <span class="ja">${esc(line.ja)}</span>
          <span class="en">${esc(meaning(line))}</span>
          ${engHint(line) ? `<span class="enhint">${esc(engHint(line))}</span>` : ''}
        </span>
        <span class="spk">🔊</span>
      </div>`);
    el._isYou = isYou;
    el.querySelector('.spk').onclick = (ev) => { ev.stopPropagation(); speak(line.ja); };
    el.onclick = async () => {
      if (roleplay && isYou) await doRolePlay(el, line);
      else speak(line.ja);
    };
    card.appendChild(el);
  });

  const tb = h('<div class="toolbar"></div>');
  const playAll = h('<button class="btn primary">▶ 通し再生</button>');
  playAll.onclick = () => speakSeq(d.lines.map(l => l.ja), 0);
  tb.appendChild(playAll);
  if (you && SR) {
    const rpBtn = h(`<button class="btn">🎤 ロールプレイ（あなた=${esc(you)}）</button>`);
    rpBtn.onclick = () => {
      roleplay = !roleplay;
      rpBtn.classList.toggle('primary', roleplay);
      rpBtn.textContent = roleplay ? `✔ ロールプレイ中：${you}の行をタップ→話す` : `🎤 ロールプレイ（あなた=${you}）`;
      card.querySelectorAll('.line').forEach(el => {
        if (el._isYou) el.classList.toggle('hidden-role', roleplay);
        const hd = el.querySelector('.heard'); if (hd) hd.remove();
      });
      if (roleplay) toast(`${you} の番でタップして話してください`);
    };
    tb.appendChild(rpBtn);
  }
  card.appendChild(tb);
  wrap.appendChild(card);
  view.replaceChildren(wrap);
}

async function doRolePlay(el, line) {
  const old = el.querySelector('.heard'); if (old) old.remove();
  el.classList.remove('hidden-role');
  const note = h('<span class="heard">🎤 聞いています…</span>');
  el.querySelector('.txt').appendChild(note);
  try {
    const said = await recognizeOnce();
    const score = jaSimilarity(said, line.ja);
    const ok = score >= 55;
    note.className = 'heard ' + (ok ? 'ok' : 'ng');
    note.textContent = `${ok ? '◎' : '△'} 「${said}」（${score}%）`;
    if (!ok) el.classList.add('hidden-role');
  } catch (e) {
    note.className = 'heard ng';
    note.textContent = e.message === 'no-sr' ? '音声認識に未対応です' : '聞き取れませんでした。もう一度タップ。';
  }
}

// ---------- play a sequence with TTS ----------
function speakSeq(arr, i) {
  if (i >= arr.length || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(arr[i]);
  u.lang = 'ja-JP'; u.rate = 0.9;
  const v = pickJaVoice(); if (v) u.voice = v;
  u.onend = () => setTimeout(() => speakSeq(arr, i + 1), 400);
  speechSynthesis.speak(u);
}

// ---------- Quiz ----------
function renderQuiz(groupIdx) {
  setHeader('聞き取りクイズ', true);
  // build a pool: from one group if given, else all vocab
  let pool = [];
  const parts = location.hash.replace(/^#/, '').split('/').filter(Boolean);
  const gi = parts[1] != null ? Number(parts[1]) : null;
  if (gi != null && DATA.vocab[gi]) pool = DATA.vocab[gi].items.slice();
  else DATA.vocab.forEach(g => pool.push(...g.items));
  pool = pool.filter(x => meaning(x));

  const allEn = pool.map(x => meaning(x));
  const N = Math.min(10, pool.length);
  const questions = shuffle(pool).slice(0, N);
  let idx = 0, score = 0;

  function show() {
    if (idx >= questions.length) { showResult(); return; }
    const q = questions[idx];
    const qm = meaning(q);
    const wrong = shuffle(allEn.filter(e => e !== qm)).slice(0, 3);
    const opts = shuffle([qm, ...wrong]);
    const wrap = h('<div class="quiz-wrap"></div>');
    wrap.appendChild(h(`<div class="quiz-progress">${idx + 1} / ${questions.length}　得点 ${score}</div>`));
    const card = h(`
      <div class="quiz-card">
        <div class="quiz-q">音声を聞いて、意味を選んでください</div>
        <div class="quiz-play">🔊</div>
        <div class="quiz-ja" hidden>${esc(q.ja)}<div style="font-size:13px;color:#7a8694">${esc(q.kana || '')}</div></div>
      </div>`);
    card.querySelector('.quiz-play').onclick = () => speak(q.ja);
    wrap.appendChild(card);
    const optsWrap = h('<div class="quiz-opts"></div>');
    opts.forEach(o => {
      const b = h(`<button class="quiz-opt">${esc(o)}</button>`);
      b.onclick = () => {
        if (b._done) return;
        optsWrap.querySelectorAll('.quiz-opt').forEach(x => x._done = true);
        const correct = o === qm;
        if (correct) { b.classList.add('ok'); score++; }
        else {
          b.classList.add('ng');
          optsWrap.querySelectorAll('.quiz-opt').forEach(x => { if (x.textContent === qm) x.classList.add('ok'); });
        }
        card.querySelector('.quiz-ja').hidden = false;
        const next = h(`<button class="btn primary" style="width:100%;margin-top:6px">${idx + 1 < questions.length ? '次へ ›' : '結果を見る'}</button>`);
        next.onclick = () => { idx++; show(); };
        wrap.appendChild(next);
      };
      optsWrap.appendChild(b);
    });
    wrap.appendChild(optsWrap);
    view.replaceChildren(wrap);
    applyRomaji();
    speak(q.ja);
  }

  function showResult() {
    const pct = Math.round((score / questions.length) * 100);
    const wrap = h('<div class="quiz-wrap"></div>');
    wrap.appendChild(h(`<div class="quiz-card"><div class="quiz-result">${score} / ${questions.length}（${pct}%）</div><div class="quiz-q">${pct >= 80 ? '🎉 よくできました！' : 'お疲れさまでした。もう一度やってみましょう。'}</div></div>`));
    const again = h('<button class="btn primary" style="width:100%;margin-bottom:8px">もう一度</button>');
    again.onclick = () => renderQuiz();
    const home = h('<button class="btn" style="width:100%">ホームへ</button>');
    home.onclick = () => go('/');
    wrap.appendChild(again); wrap.appendChild(home);
    view.replaceChildren(wrap);
  }

  if (!pool.length) { view.replaceChildren(h('<div class="warn-box">クイズに使える単語がありません。</div>')); return; }
  show();
}

// ---------- service worker ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
