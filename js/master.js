// マスタ管理画面の編集パネル(開く・入力欄・保存・入力チェック)
// 使うファイル:core.js、fields.js、skills.js、cards.js、master-skill.js、admin.js(調べ方:node tests/deps.js)
/* ---------- 編集パネル ---------- */
function openEditor(coll, id, kind) {
  const d = id ? structuredClone(M[coll].get(id)) : null;
  if (coll === 'cards')
    draft = {
      coll,
      id,
      data: d || {
        no: '',
        rarity: '天',
        cost: '',
        side: '攻撃',
        name: '',
        initName: '',
        troops: '',
        baseStat: '',
        baseDef: '',
        growth: '',
        growthDef: '',
        hime: 0,
        kengou: 0,
      },
    };
  else if (coll === 'skills')
    draft = {
      coll,
      id,
      data: d
        ? {
            /* 総バフは%で開く(前の倍率の形なら%に直す) */
            ...skillToPct(d),
            side: skillSide(d),
            init: isInitSkill(d) ? 1 : 0,
            muzin: N(d.muzin),
            /* 重複上限はスキル全体で1つ */
            ...(dupOn(d) ? { dupMax: skillDupMax(d) || 2 } : {}),
            /* TRごとの無尽がない古いスキルは、スキル全体の無尽をTR表に入れて開く */
            trs: (skillToPct(d).trs || []).map(t =>
              effsOf(d).muzin && !hasV(t.muzin) ? { ...t, muzin: skillMuzin(d, t.tr) } : t,
            ),
            xskill: toFlag(d.xskill),
            noAdd: toFlag(d.noAdd),
            coefBy: coefByOf(d),
          }
        : kind === 'init'
          ? {
              init: 1,
              tbUnit: 'pct',
              side: '攻撃',
              name: '',
              muzin: 0,
              xskill: 0,
              noAdd: 1,
              noMimic: 1,
              tbSelf: 1, // 総バフの「自身をカウントする」は最初からチェックあり
              coefBy: 'people',
              effs: { stat: false, mul: false, total: false, troop: false },
              trs: [{ tr: 0, base: 0, coef: 0 }],
            }
          : {
              init: 0,
              tbUnit: 'pct',
              side: '攻撃',
              name: '',
              muzin: 0,
              xskill: 0,
              noAdd: 0,
              coefBy: 'people',
              trs: [{ tr: 0, base: 0, coef: 0 }],
            },
    };
  else if (coll === 'jbuffs') {
    if (d) {
      for (const f of JBUFF_VALS) d[f] = jv(d, f);
      d.targets = d.targets || [];
    }
    draft = {
      coll,
      id,
      data: d || { no: '', name: '', targets: [], atkIn: '', defIn: '', atkOut: '', defOut: '' },
    };
  } else draft = { coll, id, data: d || { name: '', branch: '', atk: '', def: '', destroy: '', speed: '' } };
  draft.data.trs && (draft.data.trs = trsOf(draft.data));
  renderEditor();
  $('editor').scrollIntoView({ block: 'nearest' });
}
function syncDraft() {
  if (!draft) return;
  const d = draft.data;
  for (const el of $('editor').querySelectorAll('[data-f]')) {
    const f = el.dataset.f;
    d[f] =
      el.type === 'checkbox'
        ? el.dataset.inv
          ? el.checked
            ? 0
            : 1
          : el.checked
            ? 1
            : 0
        : el.dataset.flag
          ? Number(el.value)
          : el.type === 'number'
            ? el.value === ''
              ? ''
              : Number(el.value)
            : el.value;
  }
  /* 兵数加算の対象(すべて・姫・剣豪) */
  if (draft.coll === 'skills' && $('editor').querySelector('[name=troopto]'))
    d.troopTo = [...$('editor').querySelectorAll('[name=troopto]')].filter(k => k.checked).map(k => k.value);
  /* 対象兵科・対象兵種のチェック(兵種マスタにない値はそのまま残す) */
  for (const [nm, f, of] of [
    ['tbbranch', 'tbBranches', tbBranchesOf],
    ['tbsoldier', 'tbSoldiers', tbSoldiersOf],
    ['mulbranch', 'mulBranches', mulBranchesOf],
    ['coefbranch', 'coefBranches', coefBranchesOf],
    ['coefsoldier', 'coefSoldiers', coefSoldiersOf],
    ['mulsoldier', 'mulSoldiers', mulSoldiersOf],
    ['saddbranch', 'saddBranches', saddBranchesOf],
    ['saddsoldier', 'saddSoldiers', saddSoldiersOf],
  ])
    if (draft.coll === 'skills' && $('editor').querySelector(`[name=${nm}]`)) {
      const known = [...$('editor').querySelectorAll(`[name=${nm}]`)];
      const unknown = of(d).filter(t => !known.some(k => k.value === t));
      d[f] = [...known.filter(k => k.checked).map(k => k.value), ...unknown];
    }
  if (draft.coll === 'jbuffs' && $('editor').querySelector('[name=jtarget]')) {
    const known = [...$('editor').querySelectorAll('[name=jtarget]')];
    const unknown = (d.targets || []).filter(t => !known.some(k => k.value === t));
    d.targets = [...known.filter(k => k.checked).map(k => k.value), ...unknown];
  }
  for (const el of $('editor').querySelectorAll('[data-t]')) {
    const [r, f] = el.dataset.t.split(':');
    d.trs[+r][f] = el.value === '' ? '' : Number(el.value);
  }
}
/* ---------- 編集パネルの部品 ---------- */
/* 入力欄1つ分。type でプルダウン・チェックボックス・数値などを切り替える */
const SELECTS = {
  mimic: d => Object.entries(MIMIC).map(([v, l]) => [v, l, mimicOf(d) === v]),
  tbby: d => Object.entries(TB_BY).map(([v, l]) => [v, l, tbByOf(d) === v]),
  mulby: d => Object.entries(MUL_BY).map(([v, l]) => [v, l, mulByOf(d) === v]),
  onlyto: d => Object.entries(ONLY_TO).map(([v, l]) => [v, l, onlyToOf(d) === v]),
  cutby: d => Object.entries(CUT_BY).map(([v, l]) => [v, l, cutByOf(d) === v]),
  coef: d => Object.entries(COEF_BY).map(([v, l]) => [v, l, coefByOf(d) === v]),
  side: (d, f) => SIDES.map(v => [null, v, d[f] === v]),
  rarity: (d, f) =>
    (RARITIES.includes(d[f]) || !d[f] ? RARITIES : [...RARITIES, d[f]]).map(v => [null, esc(v), d[f] === v]),
  flag: (d, f) => (FLAG_LABELS[f] || ['0', '1']).map((l, v) => [v, l, toFlag(d[f]) === v]),
};
function fieldHtml(d, f, label, type) {
  const lab = `<label class="label" for="f-${f}">${label}</label>`;
  if (f === 'initName')
    return `<div class="field">${lab}<input id="f-${f}" data-f="${f}" type="text" list="skillNames" autocomplete="off" placeholder="スキルマスタから選択" value="${esc(d[f] ?? '')}"></div>`;
  if (type === 'check')
    return `<div class="field"><span class="label">${label}</span><label class="checkline"><input type="checkbox" id="f-${f}" data-f="${f}"${toFlag(d[f]) ? ' checked' : ''}>${label}</label></div>`;
  if (SELECTS[type]) {
    const opts = SELECTS[type](d, f)
      .map(
        ([v, l, sel]) => `<option${v == null ? '' : ` value="${v}"`}${sel ? ' selected' : ''}>${l}</option>`,
      )
      .join('');
    return `<div class="field">${lab}<select id="f-${f}" data-f="${f}"${type === 'flag' ? ' data-flag="1"' : ''}>${opts}</select></div>`;
  }
  /* 重複の警告を出す欄(カードNo、スキル・兵種の名前) */
  const warn =
    f === 'no' || (f === 'name' && NAME_UNIQUE.includes(draft?.coll))
      ? `<span class="msg err" id="f-${f}-warn" aria-live="polite"></span>`
      : '';
  return `<div class="field">${lab}<input id="f-${f}" data-f="${f}" type="${type}" ${type === 'number' ? 'step="any"' : ''} value="${esc(d[f] ?? '')}">${warn}</div>`;
}
const checkbox = (attrs, checked, label) =>
  `<label><input type="checkbox" ${attrs}${checked ? ' checked' : ''}>${label}</label>`;
const checksField = (label, inner) =>
  `<div class="field">${label ? `<span class="label">${label}</span>` : ''}<div class="checks">${inner}</div></div>`;
function cardEditorBody(d) {
  return `<div class="grid">${CARD_FIELDS.map(([f, l, t]) => fieldHtml(d, f, l, t)).join('')}</div>
    <datalist id="skillNames">${[...M.skills.values()].map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
    <div id="initArea" data-key="${esc(String(d.initName ?? '').trim())}">${initAreaHtml(d)}</div>`;
}
function jbuffEditorBody(d) {
  const sold = [...M.soldiers].sort(bySoldierOrder),
    tg = d.targets || [],
    unknown = tg.filter(t => !sold.some(([, x]) => x.name === t));
  const boxes =
    sold
      .map(([, x]) => checkbox(`name="jtarget" value="${esc(x.name)}"`, tg.includes(x.name), esc(x.name)))
      .join('') || '<span class="note">兵種マスタが空です</span>';
  return `<div class="grid">${JBUFF_FIELDS.map(([f, l, t]) => fieldHtml(d, f, l, t)).join('')}</div>
    <div class="field"><span class="label">対象兵種(チェックなしなら全兵種)</span><div class="checks">${boxes}</div>
    ${unknown.length ? `<p class="msg err">兵種マスタにない兵種が指定されています:${unknown.map(esc).join('、')}(このまま残ります)</p>` : ''}</div>
    <p class="note">バフがあると、対象兵種の攻撃力・防御力にこの値が足されます。「所属時」はこのカード(カードNoが同じ武将)が部隊に入っているとき、「外部」は部隊の外からかかるときの値です。</p>`;
}
function soldierEditorBody(d) {
  return `<div class="grid">${SOLDIER_FIELDS.map(([f, l, t]) => fieldHtml(d, f, l, t)).join('')}</div><p class="note">攻撃力は攻撃部隊、防御力は防御部隊の計算に使います。</p>`;
}
function editorTitle(coll, id, d) {
  if (coll === 'skills') {
    const kind = toFlag(d.init) ? '初期スキル' : 'スキル';
    return id ? `${esc(d.name)} を編集(${kind})` : kind + 'を追加';
  }
  return id ? esc(d.name) + ' を編集' : LABEL[coll] + 'を追加';
}
function renderEditor() {
  const box = $('editor');
  if (!draft || !isOwner) {
    box.innerHTML = '';
    return;
  }
  const { coll, id, data: d } = draft;
  const body = {
    cards: cardEditorBody,
    skills: skillEditorBody,
    jbuffs: jbuffEditorBody,
    soldiers: soldierEditorBody,
  }[coll](d);
  box.innerHTML = `<form class="editor" id="edform" novalidate><strong>${editorTitle(coll, id, d)}</strong>${body}
    <div class="actions">${buttonRow('<button class="btn" type="submit">保存</button>', button('閉じる', 'data-act="close"', 'btn ghost'))}
    ${id ? '<button class="btn danger" type="button" data-act="delete">削除</button>' : ''}</div><p class="msg" id="edmsg"></p></form>`;
}
/* 武将の編集画面のうち、初期スキル名で変わる部分(案内・登録ボタン・TR表) */
function initAreaHtml(d) {
  const sk = skillByName(d.initName),
    st = sk ? trsOf(sk.d) : [],
    name = String(d.initName ?? '').trim();
  const note = !name
    ? '初期スキル名を入力してください(必須)。TRと初期スキルの値は、スキルマスタの初期スキルから使います。'
    : sk && st.length
      ? `TRと初期スキルの値(初期スキル・素攻・防バフ・倍枠通常・倍枠極限・総攻・防バフ)は、スキルマスタの「${esc(sk.d.name)}」(${trRange(sk.d)})から使います。変えるときはスキルマスタで編集してください。`
      : `「${esc(name)}」はスキルマスタにありません。保存すると、初期スキル追加画面に進みます。`;
  const btn = sk
    ? `<button class="btn small ghost" type="button" data-act="openInit" style="align-self:start">「${esc(sk.d.name)}」をスキルマスタで編集</button>`
    : '';
  return `<div class="field"><p class="note" id="initNote">${note}</p>${btn}</div>`;
}
/* TRごとの値の入力表。cols=[項目, 見出し]の配列、computed=右端に出す計算値(スキル上昇率) */
function trTable(cols, trs, computed, clabel) {
  const head = `${cols.map(c => `<th class="l">${c[1]}</th>`).join('')}${computed ? `<th>${clabel}</th>` : ''}<th></th>`;
  const cell = (t, r, f, l) =>
    `<td class="l"><input class="${f === 'tr' ? 'tr' : ''}" type="number" step="any" data-t="${r}:${f}" aria-label="${l}" value="${esc(t[f] ?? '')}"></td>`;
  const rmBtn = r =>
    button(
      '行を削除',
      `data-act="rmtr" data-r="${r}"${trs.length < 2 ? ' disabled' : ''}`,
      'btn small danger',
    );
  const rows = trs
    .map(
      (t, r) =>
        `<tr>${cols.map(([f, l]) => cell(t, r, f, l)).join('')}${
          computed ? `<td class="num computed" data-c="${r}">${computed(t)}</td>` : ''
        }<td>${rmBtn(r)}</td></tr>`,
    )
    .join('');
  return `<div class="field"><span class="label">TRごとの値</span><div class="trtable"><table><thead><tr>${head}</tr></thead><tbody>
  ${rows}
  </tbody></table></div><button class="btn small ghost" type="button" data-act="addtr" style="align-self:start">TRを追加(前の行をコピー)</button></div>`;
}
$('editor').addEventListener('change', e => {
  if (draft && e.target.id === 'f-coefMaxTr') {
    syncDraft();
    draft.data.coefMaxTr = e.target.checked ? 1 : 0;
    renderEditor();
    return;
  }
  if (draft && draft.coll === 'skills' && e.target.id === 'f-coefBy') {
    syncDraft();
    renderEditor();
    return;
  }
  /* 兵数加算の対象:「すべて」を選んだら姫・剣豪を外し、姫・剣豪を選んだら「すべて」を外す */
  if (draft && e.target.name === 'troopto' && e.target.checked) {
    const all = e.target.value === 'all';
    for (const k of $('editor').querySelectorAll('[name=troopto]'))
      if (k !== e.target && (all || k.value === 'all')) k.checked = false;
  }
  if (draft && e.target.dataset.eff2 === 'split' && e.target.checked) {
    /* 分けたときは、防御の空欄に攻撃の値を入れておく */
    syncDraft();
    for (const t of draft.data.trs)
      for (const f of SPLIT_FIELDS) if (!hasV(t[f + 'D']) && hasV(t[f])) t[f + 'D'] = t[f];
  }
  if (draft && e.target.dataset.eff2) {
    syncDraft();
    const d = draft.data;
    d.effs = { ...effsOf(d), [e.target.dataset.eff2]: e.target.checked };
    renderEditor();
    return;
  }
  if (draft && e.target.dataset.effx) {
    syncDraft();
    const d = draft.data,
      k = e.target.dataset.effx;
    /* 無尽にチェックしたら、空欄に今の無尽(古いスキルはスキル全体の値、なければ1)を入れる */
    /* 古い形式(スキル全体の無尽)を持つスキルは、その値をTR表に入れる */
    if (k === 'muzin' && e.target.checked && N(d.muzin) > 0)
      d.trs.forEach(t => hasV(t.muzin) || (t.muzin = N(d.muzin)));
    d.effs = { ...(d.effs || {}), [k]: e.target.checked };
    renderEditor();
    return;
  }
  if (draft && e.target.dataset.eff === 'dup') {
    syncDraft();
    const d = draft.data;
    d.effs = { ...(d.effs || {}), dup: e.target.checked };
    renderEditor();
    return;
  }
  if (draft && e.target.dataset.eff) {
    syncDraft();
    const d = draft.data,
      k = e.target.dataset.eff;
    /* チェックした項目は空欄のまま出す(値の入れ忘れは保存時に知らせる) */
    d.effs = { ...effsOf(d), [k]: e.target.checked };
    renderEditor();
    return;
  }
  if (draft && e.target.id === 'f-mimic') {
    syncDraft();
    if (isMimic(draft.data)) {
      draft.data.side = '攻撃・防御';
      draft.data.trs.forEach(t => {
        if (!hasV(t.mimicRate)) t.mimicRate = 1;
      });
    }
    renderEditor();
    return;
  }
  if (
    draft &&
    (e.target.id === 'f-tbBy' ||
      e.target.id === 'f-cutBy' ||
      e.target.id === 'f-mulBy' ||
      (draft.coll === 'skills' && e.target.id === 'f-side'))
  ) {
    syncDraft();
    renderEditor();
    return;
  }
  if (draft && e.target.id === 'f-init') {
    syncDraft();
    const d = draft.data;
    /* 初期スキルに切り替えたら、空の素攻・防バフ〜総攻・防バフに1を入れる */
    if (toFlag(d.init))
      d.trs.forEach(t => {
        for (const [f] of SKILL_INIT)
          if (t[f] == null || t[f] === '') t[f] = f === 'totalBuff' && tbPct(d) ? 0 : 1;
      });
    renderEditor();
    return;
  }
});
$('editor').addEventListener('input', () => {
  if (!draft) return;
  syncDraft();
  const d = draft.data;
  /* 初期スキル名の案内は入力中に更新する(保存ボタンを押す瞬間に画面がずれないように) */
  if (draft.coll === 'cards') {
    const a = $('initArea'),
      key = String(d.initName ?? '').trim();
    if (a && a.dataset.key !== key) {
      a.dataset.key = key;
      a.innerHTML = initAreaHtml(d);
    }
  }
  if (draft.coll === 'cards' && $('atkPreview')) $('atkPreview').textContent = fmt(cardAtk(d));
  if (draft.coll === 'skills')
    d.trs.forEach((t, r) => {
      const c = document.querySelector(`[data-c="${r}"]`);
      if (c) c.textContent = skillLabel(t, d);
    });
});
$('editor').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || !draft) return;
  const act = b.dataset.act;
  /* 武将の初期スキルを、スキルマスタの編集画面で開く(武将の未保存の変更は破棄) */
  if (act === 'openInit') {
    syncDraft();
    const sk = skillByName(draft.data.initName);
    if (!sk) return;
    $('mtabs').querySelector('[data-m=skills]').click();
    openEditor('skills', sk.id);
    return;
  }
  if (act === 'close') {
    draft = null;
    renderEditor();
    return;
  }
  if (act === 'addtr') {
    syncDraft();
    const last = draft.data.trs[draft.data.trs.length - 1] || {};
    draft.data.trs.push({ ...last, tr: N(last.tr) + 1 });
    renderEditor();
    return;
  }
  if (act === 'rmtr') {
    syncDraft();
    draft.data.trs.splice(+b.dataset.r, 1);
    renderEditor();
    return;
  }
  if (act === 'delete') {
    if (!b.classList.contains('armed')) {
      b.classList.add('armed');
      b.textContent = '本当に削除する';
      return;
    }
    if (needName()) return;
    try {
      await writeWithLog('削除', draft.coll, draft.id, null);
      draft = null;
      renderEditor();
    } catch (err) {
      msg('削除できませんでした(' + logErr(err) + ')', true);
    }
  }
});
function msg(t, err) {
  const m = $('edmsg');
  if (m) {
    m.textContent = t;
    m.className = 'msg ' + (err ? 'err' : 'ok');
  }
}
/* 同じカードNoがほかに登録されていれば、そのデータを返す(武将・バフ)。M は Firestore と常に同期している */
function dupNo(coll, no, selfId) {
  if (String(no ?? '').trim() === '') return null;
  const id = findId(M[coll], x => String(x.no) === String(no).trim());
  return id && id !== selfId ? M[coll].get(id) : null;
}
/* カードNoの欄から離れたときに、登録済みなら赤字で知らせる */
function checkNo() {
  const w = $('f-no-warn'),
    el = $('f-no');
  if (!w || !el || !draft) return;
  const hit = dupNo(draft.coll, el.value, draft.id);
  w.textContent = hit ? `カードNo ${el.value.trim()} は既に登録済みです(${hit.name})` : '';
}
/* スキル・兵種は名前で重複を確かめる(前後の空白は無視) */
const NAME_UNIQUE = ['skills', 'soldiers'];
function dupName(coll, name, selfId) {
  const n = String(name ?? '').trim();
  if (!n) return null;
  const id = findId(M[coll], x => String(x.name ?? '').trim() === n);
  return id && id !== selfId ? M[coll].get(id) : null;
}
function checkName() {
  const w = $('f-name-warn'),
    el = $('f-name');
  if (!w || !el || !draft) return;
  const hit = dupName(draft.coll, el.value, draft.id);
  w.textContent = hit
    ? `「${el.value.trim()}」は既に登録済みです${draft.coll === 'skills' ? `(${isInitSkill(hit) ? '初期スキル' : 'スキル'})` : ''}`
    : '';
}
$('editor').addEventListener('focusout', e => {
  if (e.target.id === 'f-no') checkNo();
  if (e.target.id === 'f-name') checkName();
});
function validate(coll, d) {
  if (!String(d.name || '').trim()) return '名前を入力してください';
  if (coll === 'cards') {
    if (d.no === '' || !Number.isFinite(Number(d.no))) return 'カードNoを入力してください';
    if (dupNo(coll, d.no, draft.id)) return `カードNo ${d.no} はすでに登録されています`;
    if (!String(d.initName ?? '').trim()) return '初期スキル名を入力してください';
  } else if (coll === 'jbuffs') {
    if (d.no === '' || !Number.isFinite(Number(d.no))) return 'カードNoを入力してください';
    if (dupNo(coll, d.no, draft.id)) return `カードNo ${d.no} はすでに登録されています`;
  } else {
    if (dupName(coll, d.name, draft.id)) return '同じ名前がすでに登録されています';
  }
  if (d.trs) {
    if (!d.trs.length) return 'TRを1行以上入力してください';
    const s = d.trs.map(t => N(t.tr));
    if (new Set(s).size !== s.length) return '同じTRが2行あります';
  }
  if (
    coll === 'skills' &&
    isInitSkill(d) &&
    effsOf(d).total &&
    tbByOf(d) === 'branch' &&
    !tbBranchesOf(d).length &&
    !tbSoldiersOf(d).length &&
    !tbOwnOf(d)
  )
    return '対象兵科か対象兵種を1つ以上選んでください';
  if (
    coll === 'skills' &&
    isInitSkill(d) &&
    effsOf(d).mul &&
    mulByOf(d) === 'branch' &&
    !mulBranchesOf(d).length &&
    !mulSoldiersOf(d).length &&
    !mulOwnOf(d)
  )
    return '倍枠の対象兵科か対象兵種を1つ以上選んでください';
  if (
    coll === 'skills' &&
    coefByOf(d) === 'branch' &&
    !isMimic(d) &&
    !coefBranchesOf(d).length &&
    !coefSoldiersOf(d).length &&
    !coefOwnOf(d)
  )
    return '係数の対象兵科か対象兵種を1つ以上選んでください';
  if (
    coll === 'skills' &&
    isInitSkill(d) &&
    effsOf(d).troop &&
    Array.isArray(d.troopTo) &&
    !d.troopTo.length &&
    !effsOf(d).troopSelf
  )
    return '兵数加算の対象を1つ以上選んでください(または「自身の兵数も増やす」にチェック)';
  if (
    coll === 'skills' &&
    isInitSkill(d) &&
    effsOf(d).sadd &&
    !saddBranchesOf(d).length &&
    !saddSoldiersOf(d).length &&
    !saddOwnOf(d)
  )
    return `${saddLabel(d)}の対象兵科か対象兵種を1つ以上選んでください`;
  if (coll === 'skills') return skillEffectMissing(d);
  return '';
}
/* 特殊効果にチェックを入れた項目は、すべてのTRで値が必須(攻撃と防御で分けるときの(防)の列は空欄なら攻撃と同じ値なので任意) */
function skillEffectMissing(d) {
  if (dupOn(d) && !(N(d.dupMax) > 0)) return '重複上限を入力してください(1以上)';
  const head = ['tr', 'base', 'coef', 'mimicRate'];
  const cols = skillTrCols(d).filter(([f]) => !head.includes(f) && !SPLIT_FIELDS.some(x => f === x + 'D'));
  for (const t of trsOf(d))
    for (const [f, l] of cols)
      if (!hasV(t[f]))
        return `TR${N(t.tr)}の「${l}」を入力してください(特殊効果にチェックを入れた項目は必須です)`;
  /* 素バフ・総バフは倍率(25%上昇なら1.25)。%のまま(10以上)入れると火力が何十倍にもなるので止める */
  for (const t of trsOf(d)) {
    for (const f of ['statBuff', 'statBuffD'])
      if (hasV(t[f]) && N(t[f]) >= 10)
        return `TR${N(t.tr)}の素バフが${N(t[f])}になっています。素バフは倍率で入れてください(例:3倍なら3)`;
    for (const f of ['totalBuff', 'totalBuffD'])
      if (hasV(t[f]) && N(t[f]) > 0 && N(t[f]) < 3)
        return `TR${N(t.tr)}の総バフが${N(t[f])}になっています。総バフは%で入れてください(例:55%上昇なら55)`;
  }
  return '';
}
function clean(coll, d) {
  if (coll === 'cards') return normalizeCard(d);
  if (coll === 'skills') return normalizeSkill(d);
  if (coll === 'jbuffs') {
    const o = {};
    for (const [f, , t] of JBUFF_FIELDS) o[f] = t === 'number' ? N(d[f]) : String(d[f] ?? '').trim();
    o.targets = [...new Set((d.targets || []).map(x => String(x).trim()).filter(Boolean))];
    return o;
  }
  const o = {};
  for (const [f, , t] of SOLDIER_FIELDS) o[f] = t === 'number' ? N(d[f]) : String(d[f] ?? '').trim();
  if (d.order != null) o.order = N(d.order);
  return o;
}
$('editor').addEventListener('submit', async e => {
  e.preventDefault();
  syncDraft();
  const { coll } = draft;
  const err = validate(coll, draft.data);
  if (err) return msg(err, true);
  const data = clean(coll, draft.data);
  const id =
    draft.id ||
    (coll === 'cards'
      ? 'n' + data.no + '_' + Math.random().toString(36).slice(2, 6)
      : coll === 'jbuffs'
        ? 'j' + data.no
        : newId(coll[0]));
  if (needName()) return;
  try {
    await writeWithLog(draft.id ? '更新' : '追加', coll, id, data);
    draft.id = id;
    draft.data = structuredClone(data);
    renderEditor();
    msg('保存しました');
  } catch (er) {
    msg('保存できませんでした(' + logErr(er) + ')', true);
    return;
  }
  /* 武将の初期スキル名がスキルマスタにないときは、その名前で初期スキル追加画面を開く */
  const iname = coll === 'cards' ? String(data.initName ?? '').trim() : '';
  if (iname && !skillByName(iname)) {
    $('mtabs').querySelector('[data-m=skills]').click();
    openEditor('skills', null, 'init');
    draft.data.name = iname;
    /* 攻撃or防御は、いま保存した武将の値を初期値にする */
    if (SIDES.includes(data.side)) draft.data.side = data.side;
    renderEditor();
    msg(
      `初期スキルを追加してください。(武将「${data.name}」は保存しました。初期スキル「${iname}」がスキルマスタにありません)`,
      true,
    );
  }
});
