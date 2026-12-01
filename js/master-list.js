// マスタ管理画面の一覧(絞り込み・並べ替え・列・前の形のスキルの保存し直し)
// 使うファイル:core.js、fields.js、skills.js、cards.js、admin.js(調べ方:node tests/deps.js)
/* ---------- マスタ一覧の絞り込みと並べ替え ----------
   絞り込みは1段ずつボタンの行で出す。tabs はその段を出すタブ。'' はすべて。
   件数は、その段以外の絞り込み(と名前の絞り込み)をかけた中での数 */
const SIDE_FILTERS = [
  ['', 'すべて'],
  ['攻撃', '攻撃'],
  ['防御', '防御'],
  ['攻撃・防御', '攻・防'],
];
/* スキルの種類:初期スキル / 模倣スキル / 追加スキル(模倣でないもの) */
const skillKind = d => (isInitSkill(d) ? 'init' : isMimic(d) ? 'mimic' : 'add');
/* 人数系:人数で値が変わるスキル(係数の掛け方が「人数」か「敵武将の総コスト」で、係数が0でないTRがあるもの) */
const peopleSkill = d =>
  !isMimic(d) &&
  ['people', 'cost'].includes(coefByOf(d)) &&
  trsOf(d).some(t => N(t.coef) !== 0 || (splitOn(d) && N(t.coefD) !== 0));
const MFILTERS = [
  {
    key: 'side',
    label: '攻撃or防御',
    tabs: ['cards', 'skills'],
    items: SIDE_FILTERS,
    test: (d, v) => skillSide(d) === v,
  },
  {
    key: 'kind',
    label: '種類',
    tabs: ['skills'],
    items: [
      ['', 'すべて'],
      ['add', '追加スキル'],
      ['init', '初期スキル'],
      ['mimic', '模倣スキル'],
    ],
    test: (d, v) => skillKind(d) === v,
  },
  {
    key: 'people',
    label: '人数',
    tabs: ['skills'],
    items: [
      ['', 'すべて'],
      ['yes', '人数系'],
      ['no', '人数系以外'],
    ],
    test: (d, v) => (peopleSkill(d) ? 'yes' : 'no') === v,
  },
  {
    key: 'rar',
    label: 'レアリティ',
    tabs: ['cards'],
    items: () => [['', 'すべて'], ...RARITIES.map(r => [r, r])],
    test: (d, v) => d.rarity === v,
  },
];
const mfilter = { side: '', kind: '', people: '', rar: '' };
const fOn = f => f.tabs.includes(mtab) && !!mfilter[f.key];
const anyFilter = () => MFILTERS.some(fOn);
const filterOk = (d, skip) => MFILTERS.every(f => f === skip || !fOn(f) || f.test(d, mfilter[f.key]));
function renderFilters(named) {
  const fs = MFILTERS.filter(f => f.tabs.includes(mtab)),
    box = $('mfilters');
  box.hidden = !fs.length;
  box.innerHTML =
    '<legend>絞り込み条件</legend>' +
    fs
      .map(f => {
        const pool = named.filter(([, d]) => filterOk(d, f)),
          items = typeof f.items === 'function' ? f.items() : f.items;
        const btns = items
          .map(([v, l]) => {
            const n = v ? pool.filter(([, d]) => f.test(d, v)).length : pool.length;
            return `<button type="button" data-fk="${f.key}" data-fv="${esc(v)}" aria-pressed="${mfilter[f.key] === v}">${esc(l)}<span class="cnt">${n}</span></button>`;
          })
          .join('');
        return `<div class="mfrow"><span class="label">${f.label}</span><div class="seg sidefilter" role="group" aria-label="${f.label}で絞り込み">${btns}</div></div>`;
      })
      .join('');
}
$('mfilters').addEventListener('click', e => {
  const b = e.target.closest('[data-fk]');
  if (!b) return;
  mfilter[b.dataset.fk] = b.dataset.fv;
  renderMaster();
});
/* 一覧の並べ替え(武将・スキル・兵種・バフのすべての列):見出しをクリックするたびに
   数字の列は 大きい順 ▼ → 小さい順 ▲ → 元の並び、文字の列は 昇順 ▲ → 降順 ▼ → 元の並び。
   比べられない値(「—」、模倣スキル、部隊で値が変わる掛け方のTR列など)は、いつも一番下 */
const msorts = {}; // タブごと { col: 列の番号, dir: 'desc' | 'asc' }
/* スキルのTR列の並べ替えの値:人数・総コストの掛け方だけ数字で比べる */
const sortValue = (d, tr) => {
  const t = trEntry(d, tr);
  if (!t || isMimic(d)) return null;
  const by = coefByOf(d);
  if (by === 'people') return skillValue(t);
  if (by === 'cost') return skillValue(t, enemyCost());
  return null;
};
/* 列の並べ替えの値:列に5つ目の要素(関数)があればそれ、なければセルの文字から(数字なら数として) */
const cellText = html =>
  String(html)
    .replace(/<[^>]*>/g, '')
    .trim();
function colValue(col, d) {
  if (typeof col[4] === 'function') return col[4](d);
  const t = cellText(col[2](d));
  if (!t || t === '—') return null;
  const n = t.replace(/[,+]/g, '');
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : t;
}
const msortOf = () => msorts[mtab] || null;
function sortRows(rows, cols) {
  const msort = msortOf();
  if (!msort || !cols[msort.col]) return rows;
  const col = cols[msort.col],
    v = new Map(rows.map(([id, d]) => [id, colValue(col, d)])),
    k = msort.dir === 'asc' ? 1 : -1;
  return [...rows].sort(([a], [b]) => {
    const x = v.get(a),
      y = v.get(b);
    if (x == null || y == null) return (x == null) - (y == null);
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * k;
    return String(x).localeCompare(String(y), 'ja') * k;
  });
}
/* 数字の列か(大きい順から始める) */
let mcols = [],
  mrows = [];
const numericCol = c => {
  const vs = mrows.map(([, d]) => colValue(mcols[c], d)).filter(x => x != null);
  return vs.length > 0 && vs.every(x => typeof x === 'number');
};
$('mtable').addEventListener('click', e => {
  const th = e.target.closest('th[data-sort]');
  if (!th) return;
  const col = N(th.dataset.sort),
    first = numericCol(col) ? 'desc' : 'asc',
    second = first === 'desc' ? 'asc' : 'desc';
  const cur = msortOf();
  msorts[mtab] =
    !cur || cur.col !== col ? { col, dir: first } : cur.dir === first ? { col, dir: second } : null;
  renderMaster();
});
/* ---------- マスタ一覧の列 ----------
   各列は [見出し, 左寄せか, セルの中身(d)=>HTML, 追加の属性(d)=>文字列] */
const sideChip = side =>
  `<span class="chip ${side === '攻撃・防御' ? 'side-both' : side === '防御' ? 'side-def' : side === '攻撃' ? 'side-atk' : ''}">${esc(side || '')}</span>`;
const orDash = (v, f) => (v == null ? '—' : f(v));
const LIST_COLS = {
  cards: () => [
    ['カード名', 1, d => esc(d.name) + sideChip(d.side), undefined, d => d.name],
    ['初期スキル名', 1, d => esc(d.initName || '—')],
    ['カードNo', 0, d => esc(d.no)],
    ['レアリティ', 1, d => esc(d.rarity)],
    ['コスト', 0, d => fmt(N(d.cost), 1)],
    ['兵数', 0, d => fmt(N(d.troops))],
    ['素攻撃力', 0, d => fmt(N(d.baseStat))],
    ['素防御力', 0, d => orDash(d.baseDef, v => fmt(N(v)))],
    ['攻撃上昇率', 0, d => fmt(N(d.growth), 2)],
    ['防御上昇率', 0, d => orDash(d.growthDef, v => fmt(N(v), 2))],
    ['TR', 1, d => trRange({ trs: cardTrs(d) })],
    ['最大TRの初期スキル', 0, d => fmt(initBase(d, lastTr(d)), 1)],
    ['最大TRの総攻バフ', 0, d => `${fmt((N(cardT(d, lastTr(d).tr)?.totalBuff) - 1) * 100, 2)}%`],
    ['姫', 0, d => (toFlag(d.hime) ? '姫' : '—')],
    ['剣豪', 0, d => (toFlag(d.kengou) ? '剣豪' : '—')],
    ['無尽', 0, d => (cardMuzin(d) > 0 ? fmt(cardMuzin(d), 2) : '—')],
  ],
  skills: list => {
    const maxTr = Math.max(5, ...list.flatMap(([, d]) => trsOf(d).map(t => N(t.tr))));
    return [
      ['スキル名', 1, d => esc(d.name)],
      ['種類', 1, d => ({ init: '初期スキル', mimic: '模倣スキル', add: 'スキル' })[skillKind(d)]],
      ['攻撃or防御', 1, d => sideChip(skillSide(d))],
      ['スキル付与', 0, d => (toFlag(d.noAdd) ? '不可' : '可')],
      ['係数の掛け方', 1, d => (isMimic(d) ? '—' : COEF_SHORT[coefByOf(d)])],
      ['無尽', 0, d => (skillMuzin(d) > 0 ? fmt(skillMuzin(d), 2) : '—')],
      ['Xスキル', 0, d => (isX(d) ? '○' : '—')],
      ['総攻バフの掛け方', 1, d => (isInitSkill(d) ? TB_BY[tbByOf(d)] : '—')],
      ...[...Array(maxTr + 1).keys()].map(t => [
        `TR${t}`,
        0,
        d => (trEntry(d, t) ? skillLabel(trEntry(d, t), d) : '—'),
        d => {
          const e = trEntry(d, t);
          return `title="${e ? (coefByOf(d) === 'speed' ? `素${N(e.base)} + 移動速度÷${N(e.coef)}×100` : `素${N(e.base)} + 係数${N(e.coef)}×${COEF_SHORT[coefByOf(d)]}`) : ''}"`;
        },
        d => sortValue(d, t),
      ]),
    ];
  },
  jbuffs: () => [
    ['カードNo', 0, d => esc(d.no)],
    ['武将名', 1, d => esc(d.name)],
    ['対象兵種', 1, d => esc(targetsLabel(d)), () => 'style="white-space:normal;min-width:140px"'],
    ...JBUFF_VALS.map(f => [JBUFF_FIELDS.find(x => x[0] === f)[1], 0, d => `+${fmt(jv(d, f), 2)}`]),
  ],
  soldiers: () => [
    ['兵種名', 1, d => esc(d.name)],
    ['兵科', 1, d => esc(d.branch || '')],
    ...[
      ['atk', '攻撃力'],
      ['def', '防御力'],
      ['destroy', '破壊'],
      ['speed', '速度'],
    ].map(([f, h]) => [h, 0, d => orDash(d[f], v => fmt(N(v), 2))]),
  ],
};
const lastTr = d => {
  const t = cardTrs(d);
  return t[t.length - 1] || {};
};
const jbuffList = q =>
  [...M.jbuffs]
    .filter(
      ([, d]) =>
        !q ||
        String(d.name).includes(q) ||
        String(d.no).includes(q) ||
        (d.targets || []).some(t => t.includes(q)),
    )
    .sort(byNo);
const soldierList = q =>
  [...M.soldiers]
    .filter(([, d]) => !q || String(d.name).includes(q) || String(d.branch || '').includes(q))
    .sort(bySoldierOrder);

const PEOPLE_FORMULA = 'スキル上昇率 = 素スキル上昇率 + 係数×人数';
/* 人数・平均コストを保存したときのメッセージ(保存で画面が描き直されても残す) */
let cfgMsg = null;
const COST_FORMULA = '係数の掛け方「敵武将の総コスト」:素スキル上昇率 + 係数×平均コスト×人数';
function renderMaster() {
  $('madd').hidden = !isOwner || mtab === 'skills';
  $('maddSkill').hidden = $('maddInit').hidden = !isOwner || mtab !== 'skills';
  $('mimport').hidden = !isOwner;
  $('mnote').textContent = isOwner
    ? '行をクリックすると編集できます。保存した内容はすぐに全員の画面へ反映されます。'
    : 'マスタの編集は管理者のみです。管理者は右上の「管理者ログイン」からログインしてください。ここでは内容を確認できます。';
  const pp = $('people');
  pp.hidden = mtab !== 'skills';
  if (mtab === 'skills')
    pp.innerHTML = isOwner
      ? `<div class="pgrp"><label class="label" for="peopleIn">人数(${PEOPLE_FORMULA})</label>` +
        `<input id="peopleIn" type="number" value="${esc(config.people)}">` +
        '<button class="btn small ghost" type="button" data-cfg="people">人数を保存</button></div>' +
        `<div class="pgrp"><label class="label" for="avgCostIn">敵武将の平均コスト(${COST_FORMULA})</label>` +
        `<input id="avgCostIn" type="number" step="0.1" value="${esc(config.avgCost)}">` +
        '<button class="btn small ghost" type="button" data-cfg="avgCost">平均コストを保存</button></div>' +
        `<span id="peopleMsg" class="msg${cfgMsg ? ' ' + cfgMsg.cls : ''}">${esc(cfgMsg?.text || '')}</span>`
      : `<div class="pgrp"><span class="label">人数</span><b class="num">${fmt(N(config.people))}</b><span class="note">${PEOPLE_FORMULA}</span></div>` +
        `<div class="pgrp"><span class="label">敵武将の平均コスト</span><b class="num">${fmt(N(config.avgCost), 2)}</b><span class="note">${COST_FORMULA}</span></div>`;
  renderMigrate();
  const q = $('msearch').value.trim();
  const ed = isOwner ? 'editable' : '';
  const named = [...M[mtab]].filter(([, d]) => !q || String(d.name).includes(q));
  const list = named.filter(([, d]) => filterOk(d)).sort(byName);
  renderFilters(named);
  const base = mtab === 'jbuffs' ? jbuffList(q) : mtab === 'soldiers' ? soldierList(q) : list;
  const cols = LIST_COLS[mtab](base),
    rows = sortRows(base, cols);
  mcols = cols;
  mrows = base;
  const emptyRow = `<tr><td class="l" colspan="${cols.length}" style="color:var(--muted)">${
    loaded[mtab]
      ? q || anyFilter()
        ? '該当なし'
        : `${LABEL[mtab]}はまだ登録されていません。`
      : '読み込み中…'
  }</td></tr>`;
  /* 見出しはどの列もクリックで並べ替えられる */
  const head = cols
    .map(([h, l], c) => {
      const msort = msortOf(),
        on = !!msort && msort.col === c;
      return `<th class="sortable${l ? ' l' : ''}${on ? ' sorted' : ''}" data-sort="${c}" title="クリックで並べ替え" aria-sort="${on ? (msort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}">${h}${on ? (msort.dir === 'desc' ? ' ▼' : ' ▲') : ''}</th>`;
    })
    .join('');
  const body = rows.length
    ? rows
        .map(
          ([id, d]) =>
            `<tr data-id="${esc(id)}" class="${ed}">${cols
              .map(
                ([, l, cell, extra]) =>
                  `<td class="${l ? 'l' : 'num'}"${extra ? ' ' + extra(d) : ''}>${cell(d)}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('')
    : emptyRow;
  const html = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  $('mtable').innerHTML = html;
}

/* ---------- 前の形のスキルを新しい形で保存し直す(管理者だけ。1回押せば出なくなる) ---------- */
function renderMigrate() {
  const box = $('mmigrate'),
    old = isOwner && mtab === 'skills' ? [...M.skills].filter(([, d]) => needsMigrate(d)) : [];
  box.hidden = !old.length;
  if (!old.length) return (box.innerHTML = '');
  box.innerHTML = `<p>前の形のまま保存されているスキルが${old.length}件あります(総バフが倍率など)。計算はそのままでも正しいですが、新しい形に揃えると管理しやすくなります。計算結果は変わりません。</p>
    ${button(`全スキルを新しい形で保存し直す(${old.length}件)`, 'id="migrateRun"', 'btn small')}<span id="migrateMsg" class="msg"></span>`;
}
$('mmigrate').addEventListener('click', async e => {
  if (e.target.id !== 'migrateRun' || needName()) return;
  const b = e.target,
    m = $('migrateMsg'),
    old = [...M.skills].filter(([, d]) => needsMigrate(d));
  b.disabled = true;
  m.className = 'msg';
  m.textContent = '保存しています…';
  try {
    /* 1回の書き込みは500件まで(1件につき本体と変更履歴の2つ)なので、200件ずつ */
    for (let k = 0; k < old.length; k += 200) {
      const batch = db.batch();
      for (const [id, d] of old.slice(k, k + 200))
        putWithLog(batch, '形式の更新', 'skills', id, normalizeSkill(d));
      await batch.commit();
    }
    m.textContent = `${old.length}件を新しい形で保存しました`;
  } catch (er) {
    b.disabled = false;
    m.className = 'msg err';
    m.textContent = '保存できませんでした(' + logErr(er) + ')';
  }
});

