// スキル一括追加・兵種一括選択(部隊計算画面):スキルを3つまで選んで、1人か全員の 追加スキル・追加スキル2・極限スキル にまとめて入れる
// 使うファイル:core.js、skills.js、calc-view.js、master-list.js、master.js(調べ方:node tests/deps.js)
/* 選んだ順に 通常1 → 通常2 → 極限。選んだスキルをもう一度タップすると外れる(ほかの枠はそのまま、空いた枠に次のタップが入る)。
   反映するときは、選んでいない枠は今のスキルのまま。TRは選択画面で選んだTR(そのTRがないスキルはいちばん大きいTR) */
const BULK_SLOTS = [
  ['s1', '通常1'],
  ['s2', '通常2'],
  ['lim', '極限'],
];
const BULK_MARK = ['①', '②', '極'];
/* TRだけはこの端末に覚えておく(開き直しても同じTRから) */
const BULK_TR_KEY = 'ixa-bulk-tr-v1';
const bulk = {
  open: false,
  people: '',
  tr: N(store.get(BULK_TR_KEY)),
  q: '',
  pick: [null, null, null],
  /* 選んだスキルは部隊タイプ(攻撃・防御)ごとに覚える。切り替えたら、その部隊タイプで選んでいたものに戻す */
  picks: {},
  target: 'all',
  msg: '',
};
function bulkSwitchMode(from, to) {
  bulk.picks[from] = bulk.pick;
  bulk.pick = bulk.picks[to] || [null, null, null];
  bulk.msg = '';
}
/* 並べ替え・表示の値:今の部隊タイプ(攻撃・防御)の値で、人数・総コストの掛け方だけ数字で比べる */
function bulkValue(d, tr) {
  const t0 = trEntry(d, tr);
  if (!t0 || isMimic(d)) return null;
  const t = modeTr(d, t0),
    by = coefByOf(d);
  if (by === 'people') return skillValue(t);
  if (by === 'cost') return skillValue(t, enemyCost());
  return null;
}
function bulkItems() {
  const words = kana(bulk.q).split(/\s+/).filter(Boolean);
  const list = [...M.skills]
    /* 候補は各武将のスキル欄と同じ:付与できるスキル(付与できる初期スキルも)で、今の部隊タイプで使えるもの */
    .filter(([, d]) => toFlag(d.noAdd) !== 1 && forMode(d))
    /* 絞り込み:人数系 / 人数系以外 / 自真似(自模倣) / 他真似(部隊長を真似る) / Xスキル */
    .filter(([, d]) =>
      !bulk.people
        ? true
        : bulk.people === 'x'
          ? isX(d)
          : bulk.people === 'self' || bulk.people === 'leader'
            ? mimicOf(d) === bulk.people
            : (peopleSkill(d) ? 'yes' : 'no') === bulk.people,
    )
    .filter(([, d]) => words.every(w => kana(d.name).includes(w)))
    .sort(byName)
    .map(([id, d]) => ({ id, d, v: bulkValue(d, bulk.tr) }));
  /* 自真似・他真似・Xスキルで絞ったときは、係数(模倣は模倣倍率、Xスキルは係数)の大きい順。そのTRがなければ下 */
  if (['self', 'leader', 'x'].includes(bulk.people)) {
    const coef = d => {
      const t = trEntry(d, bulk.tr);
      return t ? N(isMimic(d) ? modeTr(d, t).mimicRate : modeTr(d, t).coef) : null;
    };
    for (const x of list) x.c = coef(x.d);
    return list.sort((a, b) => (a.c == null || b.c == null ? (a.c == null) - (b.c == null) : b.c - a.c));
  }
  /* スキル上昇率の高い順。数字で比べられないものは一番下(名前順) */
  return list.sort((a, b) => (a.v == null || b.v == null ? (a.v == null) - (b.v == null) : b.v - a.v));
}
function renderBulk() {
  const p = $('bulkpanel');
  $('bulkBtn').setAttribute('aria-expanded', bulk.open);
  p.hidden = !bulk.open;
  if (!bulk.open) return;
  const maxTr = Math.max(5, ...[...M.skills.values()].flatMap(d => trsOf(d).map(t => N(t.tr))));
  const seg = (items, cur, attr) =>
    items
      .map(([v, l]) => `<button type="button" ${attr}="${v}" aria-pressed="${cur === v}">${l}</button>`)
      .join('');
  /* 次に入るのが極限のときは、Xスキルを選べない見た目にする */
  const nextLim = bulk.pick.indexOf(null) === 2;
  const rows = bulkItems()
    .map(({ id, d, v }) => {
      const k = bulk.pick.indexOf(id),
        t = trEntry(d, bulk.tr),
        xoff = k < 0 && nextLim && isX(d);
      const val =
        v != null ? fmt(v, 1) : t ? skillLabel(t, d) : `TR${bulk.tr}なし(TR${fitTr(d, bulk.tr)}で反映)`;
      return `<button type="button" class="bulkrow${k >= 0 ? ' on' : ''}${xoff ? ' off' : ''}" data-bulk-pick="${esc(id)}" aria-pressed="${k >= 0}"${xoff ? ' title="Xスキルは極限に選べません"' : ''}>
        <span class="bmark">${k >= 0 ? BULK_MARK[k] : ''}</span><span class="bname">${esc(d.name)}${isX(d) ? `<span class="note">Xスキル${xoff ? '(極限には選べません)' : ''}</span>` : ''}</span><span class="num bval">${val}</span></button>`;
    })
    .join('');
  const chosen = BULK_SLOTS.map(
    ([, l], i) =>
      `<span class="bchosen${bulk.pick[i] ? ' on' : ''}">${l}:${esc(M.skills.get(bulk.pick[i])?.name || '(そのまま)')}</span>`,
  ).join('');
  /* 反映先:枠の名前と、いまその枠にいる武将の名前 */
  const targets = [
    ...SLOT_NAMES.map((n, i) => {
      const c = M.cards.get(form?.slots[i]?.card);
      return [String(i), c ? `${n}(${esc(c.name)})` : n];
    }),
    ['all', '全武将'],
  ];
  p.innerHTML = `<div class="jbhead"><strong>スキル一括追加</strong></div>
    <p class="note">タップした順に 通常1 → 通常2 → 極限 に入ります。もう一度タップすると外れます。並びは選んだTRでのスキル上昇率の高い順です(数字で比べられないスキルは下。自真似・他真似・Xスキルで絞ったときは係数の大きい順)。</p>
    <div class="bulkopts">
      <div class="field"><span class="label">絞り込み</span><div class="seg">${seg(
        [
          ['', 'すべて'],
          ['yes', '人数系'],
          ['no', '人数系以外'],
          ['self', '自真似'],
          ['leader', '他真似'],
          ['x', 'Xスキル'],
        ],
        bulk.people,
        'data-bulk-people',
      )}</div></div>
      <div class="field"><label class="label" for="bulkTr">TR</label><select id="bulkTr">${[
        ...Array(maxTr + 1).keys(),
      ]
        .map(t => `<option value="${t}"${t === bulk.tr ? ' selected' : ''}>TR${t}</option>`)
        .join('')}</select></div>
      <div class="field"><label class="label" for="bulkQ">名前</label><input id="bulkQ" type="text" autocomplete="off" placeholder="スキル名で絞り込み" value="${esc(bulk.q)}"></div>
    </div>
    <div class="jblist bulklist">${rows || '<p class="note">該当するスキルがありません。</p>'}</div>
    <div class="bulkchosen">${chosen}</div>
    <div class="field"><span class="label">反映先</span><div class="seg">${seg(targets, bulk.target, 'data-bulk-target')}</div></div>
    <div class="bulkfoot">${button('反映する', `id="bulkApply"${bulk.pick.some(Boolean) ? '' : ' disabled'}`)}${button('閉じる', 'id="bulkClose"', 'btn ghost')}<span class="note" id="bulkMsg" aria-live="polite">${esc(bulk.msg)}</span></div>`;
}
/* 反映:対象の武将の 通常1・通常2・極限 に選んだスキルを入れる。入れられないとき(傑、初期スキルと同じ、
   Xスキルを極限に、同じ武将のほかの枠で使用中)はその枠を飛ばして知らせる */
function bulkApply() {
  if (!form) return;
  const idx = bulk.target === 'all' ? [0, 1, 2, 3] : [N(bulk.target)];
  const skipped = [];
  let n = 0;
  for (const i of idx) {
    const s = form.slots[i],
      who = SLOT_NAMES[i];
    if (!s.card) continue;
    if (isJCard(s.card)) {
      skipped.push(`${who}(傑は付与不可)`);
      continue;
    }
    const init = initNameOf(s.card);
    BULK_SLOTS.forEach(([k, l], j) => {
      const id = bulk.pick[j];
      if (!id) return;
      const d = M.skills.get(id);
      const other = BULK_SLOTS.filter(([x], m) => x !== k && !bulk.pick[m]).map(([x]) => s[x].id);
      const why =
        init && String(d.name).trim() === init
          ? '初期スキルと同じ'
          : k === 'lim' && isX(d)
            ? 'Xスキルは極限に付けられない'
            : other.includes(id)
              ? 'ほかの枠で使用中'
              : '';
      if (why) return skipped.push(`${who}の${l}(${why})`);
      s[k] = { id, tr: fitTr(d, bulk.tr) };
      n++;
    });
  }
  renderCalc();
  bulk.msg = `${n}か所に反映しました${skipped.length ? '。入れられなかった枠:' + skipped.join('、') : ''}`;
  renderBulk();
}
$('bulkBtn').addEventListener('click', () => {
  bulk.open = !bulk.open;
  bulk.msg = '';
  renderBulk();
});
$('bulkpanel').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.bulkPick != null) {
    const id = b.dataset.bulkPick,
      k = bulk.pick.indexOf(id);
    if (k >= 0) bulk.pick[k] = null;
    else {
      const free = bulk.pick.indexOf(null);
      if (free < 0) {
        bulk.msg = '3つまで選べます。外したいスキルをもう一度タップしてください';
        return renderBulk();
      }
      /* Xスキルは極限枠に付けられないので、次に入るのが極限ならXスキルは選べない */
      if (free === 2 && isX(M.skills.get(id))) {
        bulk.msg = 'Xスキルは極限に選べません。通常1・通常2が空いているときに選んでください';
        return renderBulk();
      }
      bulk.pick[free] = id;
    }
    bulk.msg = '';
  } else if (b.dataset.bulkPeople != null) bulk.people = b.dataset.bulkPeople;
  else if (b.dataset.bulkTarget != null) bulk.target = b.dataset.bulkTarget;
  else if (b.id === 'bulkApply') return bulkApply();
  else if (b.id === 'bulkClose') bulk.open = false;
  else return;
  renderBulk();
});
$('bulkpanel').addEventListener('change', e => {
  if (e.target.id === 'bulkTr') {
    bulk.tr = N(e.target.value);
    store.set(BULK_TR_KEY, bulk.tr);
    renderBulk();
  }
});
$('bulkpanel').addEventListener('input', e => {
  if (e.target.id !== 'bulkQ') return;
  bulk.q = e.target.value;
  const pos = e.target.selectionStart;
  renderBulk();
  const q = $('bulkQ');
  q.focus();
  q.setSelectionRange(pos, pos);
});

/* ---------- 兵種一括選択:選んだ兵種を、武将のいる枠すべてに入れる ---------- */
const bulkSoldier = { open: false, id: '', msg: '' };
function renderSoldierBulk() {
  const p = $('soldierpanel');
  $('soldierBtn').setAttribute('aria-expanded', bulkSoldier.open);
  p.hidden = !bulkSoldier.open;
  if (!bulkSoldier.open) return;
  p.innerHTML = `<div class="jbhead"><strong>兵種一括選択</strong></div>
    <p class="note">選んだ兵種を、武将のいる枠すべて(部隊長・小隊長1〜3)に入れます。</p>
    <div class="bulkfoot"><div class="field"><label class="label" for="bulkSoldierSel">兵種</label><select id="bulkSoldierSel">${soldierOpts(bulkSoldier.id)}</select></div>
    ${button('全武将に反映', `id="soldierApply"${bulkSoldier.id ? '' : ' disabled'}`)}${button('閉じる', 'id="soldierClose"', 'btn ghost')}<span class="note" aria-live="polite">${esc(bulkSoldier.msg)}</span></div>`;
}
$('soldierBtn').addEventListener('click', () => {
  bulkSoldier.open = !bulkSoldier.open;
  bulkSoldier.msg = '';
  renderSoldierBulk();
});
$('soldierpanel').addEventListener('change', e => {
  if (e.target.id !== 'bulkSoldierSel') return;
  bulkSoldier.id = e.target.value;
  bulkSoldier.msg = '';
  renderSoldierBulk();
});
$('soldierpanel').addEventListener('click', e => {
  if (e.target.id === 'soldierClose') {
    bulkSoldier.open = false;
    return renderSoldierBulk();
  }
  if (e.target.id !== 'soldierApply' || !form || !bulkSoldier.id) return;
  let n = 0;
  for (const s of form.slots)
    if (s.card) {
      s.soldier = bulkSoldier.id;
      n++;
    }
  renderCalc();
  bulkSoldier.msg = n
    ? `${n}人の兵種を「${M.soldiers.get(bulkSoldier.id)?.name}」にしました`
    : '武将が選ばれていません';
  renderSoldierBulk();
});
