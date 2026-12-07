// マスタ管理画面:スキルの編集画面(上の段・特殊効果のチェックと設定の枠・TR表の列・説明文)
// 使うファイル:core.js、fields.js、skills.js、master.js、main.js(調べ方:node tests/deps.js)
/* 兵士攻撃力加算(防御スキルなら兵士防御力加算) */
const saddStat = d => ({ 攻撃: '攻撃', 防御: '防御', '攻撃・防御': '攻撃・防御' })[skillSide(d)];
const saddLabel = d => `兵士${saddStat(d)}力加算`;
const EFFECT_PROMPT = '特殊効果にチェックを入れてください(チェックした効果の値をTR表で入力)';

/* 総バフの設定の「自身をカウントする」の上に出す、数え方の説明 */
function tbCountNote(d) {
  const b = sw(d),
    what =
      {
        hime: '部隊内の姫の数(武将マスタで姫の武将)',
        kengou: '部隊内の剣豪の数(武将マスタで剣豪の武将)',
      }[tbByOf(d)] || '部隊内の兵科・兵種の数(上で選んだ兵科・兵種の武将)';
  return `総${b}バフ = 総${b}バフ + 総${b}バフ係数(%) × ${what} ÷ 100。例:係数4、3人なら +0.12。チェックを入れると、このスキルを持つ武将自身も人数に数えます。`;
}
const coefCountNote = () =>
  'スキル上昇率 = 素スキル上昇率 + 係数 × 部隊内の兵科・兵種の数(上で選んだ兵科・兵種の武将)。チェックを入れると、このスキルを持つ武将自身も人数に数えます。';
function mulCountNote(d) {
  if (mulHime4(d))
    return '部隊内の姫(武将マスタで姫の武将)が4人のときだけ、この武将の極限スキルに倍枠極限を掛けます。通常枠は倍枠通常のまま。';
  if (mulInitLv(d))
    return '倍枠極限 = 部隊内の武将の初期スキルLV(TR0ならLV10、TR1ならLV11…)の合計 ÷ 10(傑は入れない)。通常枠は1倍。この初期スキルの攻撃or防御の部隊(防御なら防御部隊)でだけ効きます。TR表の倍枠の値は入力しません。';
  const what =
    { hime: '部隊内の姫の数', kengou: '部隊内の剣豪の数' }[mulByOf(d)] ||
    '部隊内の兵科・兵種の数(上で選んだ兵科・兵種の武将)';
  return `倍枠通常 = 倍枠通常 + 倍枠係数(通常) × ${what}(倍枠極限も同じく倍枠係数(極限)で計算)。例:係数0.2、3人なら +0.6。チェックを入れると、このスキルを持つ武将自身も人数に数えます。`;
}
/* 「部隊内の◯◯の数」で掛ける設定の部品(p='tb' 総バフ、p='mul' 倍枠)。
   掛け方のプルダウン、対象兵科・兵種(自身のもつ兵種)、自身をカウントする */
const COUNT_CFG = {
  sadd: {
    by: null,
    byOf: () => 'branch',
    counts: () => false,
    verb: '足す',
    br: saddBranchesOf,
    so: saddSoldiersOf,
    own: saddOwnOf,
    self: () => false,
  },
  coef: {
    by: null,
    byOf: () => 'branch',
    counts: () => true,
    br: coefBranchesOf,
    so: coefSoldiersOf,
    own: coefOwnOf,
    self: coefSelfOf,
  },
  tb: {
    by: 'tbBy',
    sel: 'tbby',
    byOf: tbByOf,
    counts: tbCounts,
    br: tbBranchesOf,
    so: tbSoldiersOf,
    own: tbOwnOf,
    self: tbSelfOf,
  },
  mul: {
    by: 'mulBy',
    sel: 'mulby',
    byOf: mulByOf,
    counts: mulCounts,
    br: mulBranchesOf,
    so: mulSoldiersOf,
    own: mulOwnOf,
    self: mulSelfOf,
  },
};
function countBox(d, p, byLabel, note) {
  const c = COUNT_CFG[p];
  const sold = [...M.soldiers.values()].sort((a, b) => bySoldierOrder(['', a], ['', b])),
    branches = [...new Set(sold.map(x => x.branch).filter(Boolean))],
    soldNames = sold.map(x => x.name),
    tbr = c.br(d),
    tbs = c.so(d),
    unknown = [...tbr.filter(b => !branches.includes(b)), ...tbs.filter(n => !soldNames.includes(n))];
  return (
    (c.by ? `<div class="grid">${fieldHtml(d, c.by, byLabel, c.sel)}</div>` : '') +
    (c.byOf(d) === 'branch'
      ? checksField(
          `対象兵科(部隊の武将の兵種がこの兵科なら${c.verb || '数える'})`,
          branches
            .map(b => checkbox(`name="${p}branch" value="${esc(b)}"`, tbr.includes(b), esc(b)))
            .join('') || '<span class="note">兵種マスタに兵科がありません</span>',
        ) +
        checksField(
          `対象兵種(部隊の武将の兵種がこの兵種なら${c.verb || '数える'})`,
          checkbox(`id="f-${p}Own" data-f="${p}Own"`, c.own(d), '自身のもつ兵種') +
            (soldNames
              .map(n => checkbox(`name="${p}soldier" value="${esc(n)}"`, tbs.includes(n), esc(n)))
              .join('') || '<span class="note">兵種マスタが空です</span>'),
        ) +
        (unknown.length
          ? `<p class="msg err">兵種マスタにない兵科・兵種が指定されています:${unknown.map(esc).join('、')}(このまま残ります)</p>`
          : '')
      : '') +
    (p === 'mul' && (mulInitLv(d) || mulHime4(d)) ? `<p class="note">${note}</p>` : '') +
    (c.counts(d)
      ? `<p class="note">${note}</p><div class="field"><div class="checks">${checkbox(`id="f-${p}Self" data-f="${p}Self"`, c.self(d), '自身をカウントする')}</div></div>`
      : '')
  );
}
/* スキル・初期スキルの編集画面 */
function skillEditorBody(d) {
  const ini = toFlag(d.init) === 1,
    mm = !ini && isMimic(d),
    ef = effsOf(d);
  const fields = [
    ['name', 'スキル名', 'text'],
    ['side', '攻撃or防御', 'side'],
    ['noAdd', 'スキル付与', 'flag'],
    !mm && ['coefBy', '係数の掛け方', 'coef'],
    !ini && ['xskill', 'Xスキル', 'flag'],
    ini ? ['noMimic', '模倣', 'flag'] : ['mimic', '模倣', 'mimic'],
    !mm && ['onlyTo', '効果の対象', 'onlyto'],
  ].filter(Boolean);
  const coefCountBox =
    coefByOf(d) === 'branch' && !mm
      ? `<fieldset class="subbox"><legend>係数の設定(部隊内の兵科・兵種の数)</legend>${countBox(d, 'coef', '', coefCountNote())}</fieldset>`
      : '';
  const coefMaxBox =
    coefByOf(d) === 'same' && !mm
      ? `<div class="field"><div class="checks">${checkbox('id="f-coefMaxTr"', toFlag(d.coefMaxTr), '係数は部隊内武将のTRの最大値を参照')}</div></div>`
      : '';
  /* 特殊効果のチェックと、チェックで出てくる設定の枠(どちらも EFFECTS の並び順) */
  const effs = effectsOf(d),
    effects = effs.map(e => checkbox(`data-${e.input}="${e.k}"`, effOn(d, e.k), e.label(d))).join(''),
    subs = effs
      .filter(e => e.box && effOn(d, e.k))
      .map(e => `<fieldset class="subbox"><legend>${e.box[0](d)}</legend>${e.box[1](d)}</fieldset>`)
      .join('');
  return (
    `<div class="grid">${fields.map(([f, l, t]) => fieldHtml(d, f, l, t)).join('')}</div>
    ${coefMaxBox}${coefCountBox}
    ${checksField(EFFECT_PROMPT, effects)}
    ${subs}
    <p class="note">${skillNotes(d).join('')}</p>` +
    trTable(skillTrCols(d), d.trs, t => skillLabel(t, d), 'スキル上昇率')
  );
}
/* スキル編集画面の説明文(選んだ項目に合わせて出す) */
function skillNotes(d) {
  const ini = toFlag(d.init) === 1,
    ef = effsOf(d),
    b = sw(d);
  const notes = [
    'スキル上昇率 = 素スキル上昇率 + 係数 × (人数 / 部隊内の同じスキルの数 / 部隊内のXスキルの数 / 部隊内の飛翔の数 / 敵武将の総コスト / 部隊内の兵科・兵種の数)。敵武将の総コスト = 平均コスト × 人数。「部隊移動速度/係数」は計算のしかたが違います(下の説明)。',
    ef.takuetsu && '卓越追加確率は%で入れます(70%なら70)。登録しておくだけで、火力の計算にはまだ使いません。',
    onlyToOf(d) !== 'all' &&
      `効果の対象が「${ONLY_TO[onlyToOf(d)]}」:このスキルのスキル上昇率は、${{ hime: '姫(武将マスタで姫)', kengou: '剣豪(武将マスタで剣豪)', ha: '覇(レアリティが覇・天)' }[onlyToOf(d)]}の武将の素攻にだけ掛かります(倍枠・無尽はふつうどおり)。`,
    coefByOf(d) === 'speed' &&
      'スキル上昇率 = 素スキル上昇率 + 部隊移動速度 ÷ 係数 × 100。部隊移動速度 = 部隊の兵種の速度のいちばん遅い値 × (100 + 部隊全員のスキルの速度スキルの合計) ÷ 100。無尽のとき、速度スキルの値は2倍になりませんが、このスキルの効果はほかのスキルと同じく2倍になります。',
    coefByOf(d) === 'hisho' &&
      '部隊内の飛翔の数 = 4人それぞれが持つスキル(初期・追加・極限)の飛翔のいちばん大きい値を、4人分足したもの。',
    dupOn(d) &&
      '重複上限:部隊内でこのスキルが上限より多いときは、値の大きいものから上限の数だけ効果が出ます(TRに関係なく1つの値)。初期スキルが外れたときは特殊効果も出ません。',
    coefMax(d) && '係数は、部隊内でこのスキルを持つ武将のうち、いちばん高いTRの係数を使います。',
    'Xスキルは通常枠にしか付けられません。',
    splitOn(d) && '攻撃と防御で値を分ける:防御部隊では(防)の列の値を使います(空欄なら攻撃と同じ値)。',
  ];
  if (ini)
    notes.push(
      `素${b}バフ〜総${b}バフは、このスキルを初期スキルに持つ武将に効く値です。素${b}バフはゲームの表記どおり倍率(3倍なら3)、総${b}バフと総${b}バフ係数は%(55%上昇なら55)で入れます。兵数加算は、同じ部隊の他の武将(対象を姫・剣豪にしたときはその武将だけ)の兵数に足します(空欄なら0。「自身の兵数も増やす」なら本人にも足す)。`,
      ef.stat &&
        (ef.self
          ? `素${b}バフは本人だけにかかります。`
          : `素${b}バフは、部隊のどこにいても部隊全員にかかります。`),
      ef.leader && '部隊長限定:部隊長の枠にいるときだけ、この初期スキルの効果が出ます。',
      ef.enemy &&
        '敵火力加算:防御部隊で、この初期スキルを持つ武将1人につき「敵の推定火力 ÷ 敵の武将数」を合計に足します。',
      ef.total &&
        tbByOf(d) === 'branch' &&
        `総${b}バフ = 総${b}バフ + 部隊内の兵科・兵種の数(部隊の武将のうち、選んだ兵種が対象兵種か、その兵科が対象兵科の武将。「自身のもつ兵種」なら、この武将と同じ兵種の武将も数える。「自身をカウントする」ならこの武将も含む) × 総${b}バフ係数 ÷ 100。係数は %で、4%なら 4 と入力します。`,
      ef.mul &&
        mulCounts(d) &&
        '倍枠 = 倍枠通常・倍枠極限 + 倍枠係数(通常・極限) × 部隊内の数(倍枠の設定で選んだもの。「自身をカウントする」ならこの武将も含む)。係数はそのままの数で、1人あたり +0.2倍なら 0.2 と入力します。',
      ef.total &&
        tbByOf(d) === 'kengou' &&
        `総${b}バフ = 総${b}バフ + 部隊内の剣豪の数(武将マスタで剣豪の武将。「自身をカウントする」ならこの武将も含む) × 総${b}バフ係数 ÷ 100。係数は %で、4%なら 4 と入力します。`,
      ef.total &&
        tbByOf(d) === 'hime' &&
        `総${b}バフ = 総${b}バフ + 部隊内の姫の数(武将マスタで姫の武将。「自身をカウントする」ならこの武将も含む) × 総${b}バフ係数 ÷ 100。係数は %で、4%なら 4 と入力します。`,
      ef.total &&
        tbByOf(d) === 'muzin' &&
        `総${b}バフ = 総${b}バフ + 無尽を持つ武将数(本人を含む、最大4) × 総${b}バフ係数 ÷ 100 × 無尽2倍(無尽部隊で本人が無尽を持つとき)。係数は %で、4%なら 4 と入力します。`,
    );
  if (!ini && isMimic(d))
    notes.push(
      `模倣スキルの値 = 素スキル上昇率 + 模倣倍率 × ${mimicOf(d) === 'self' ? '自分' : '部隊長'}の初期スキルのスキル上昇率(部隊の中で計算した値)。特殊効果は模倣しません。極限枠でも ×1.2 はかけません。${mimicOf(d) === 'leader' ? '部隊長に付けたときは効果なし。' : ''}`,
    );
  if (skillSide(d) === '防御')
    notes.push('防御スキルの値は、攻撃部隊の計算では使いません(倍枠通常・倍枠極限は使います)。');
  return notes.filter(Boolean);
}
/* ---------- 特殊効果の一覧(ここ1か所で定義) ----------
   k:キー、kind:'init'(初期スキルだけ)/'both'、input:チェックの属性(data-eff / data-eff2 / data-effx)、
   label:チェックの文言、cols:チェックしたときにTR表に増える列、box:チェックのすぐ下に出す設定の枠 [見出し, 中身]。
   並び順がそのまま、チェックの並び・設定の枠の並び・TR表の列の並びになる。
   新しい特殊効果を足すときは、ここに1行足し、計算(cards.js / unit.js / calc.js)と Excel(excel.js)を対応させる */
const subNote = t => `<p class="note">${t}</p>`;
const checksRow = inner => `<div class="field"><div class="checks">${inner}</div></div>`;
const EFFECTS = [
  {
    k: 'split',
    kind: 'both',
    input: 'eff2',
    label: () => '攻撃と防御で値を分ける',
    /* 攻撃or防御が「攻撃・防御」のときだけ(模倣スキルは出さない) */
    show: d => skillSide(d) === '攻撃・防御' && (toFlag(d.init) === 1 || !isMimic(d)),
  },
  /* TRごとに値を持つ効果(速度スキル・飛翔・不屈・無尽・卓越追加確率。卓越追加確率は登録だけで計算には使わない) */
  ...['speed', 'hisho', 'fukutsu', 'muzin', 'takuetsu'].map(k => {
    const l = EXTRA_EFFS.find(([x]) => x === k)[1];
    return { k, kind: 'both', input: 'effx', label: () => l, cols: () => [[k, l]] };
  }),
  {
    k: 'mul',
    kind: 'init',
    input: 'eff',
    label: d => effLabel(d, 'mul'),
    cols: d =>
      mulInitLv(d)
        ? []
        : [
            ['mulNormal', '倍枠通常'],
            ['mulLimit', '倍枠極限'],
            ...(mulCounts(d)
              ? [
                  ['mulNormalCoef', '倍枠係数(通常)'],
                  ['mulLimitCoef', '倍枠係数(極限)'],
                ]
              : []),
          ],
    box: [() => '倍枠の設定', d => countBox(d, 'mul', '倍枠の掛け方', mulCountNote(d))],
  },
  { k: 'leader', kind: 'init', input: 'eff2', label: () => '部隊長限定' },
  {
    k: 'stat',
    kind: 'init',
    input: 'eff',
    label: d => effLabel(d, 'stat'),
    cols: d => [['statBuff', `素${sw(d)}バフ(倍率)`]],
    box: [
      d => `${effLabel(d, 'stat')}の設定`,
      d =>
        subNote(
          'チェックを入れると、この武将本人だけにかかります。チェックなしなら、部隊のどこにいても部隊全員にかかります。',
        ) + checksRow(checkbox('data-eff2="self"', effsOf(d).self, `${effLabel(d, 'stat')}は本人のみ`)),
    ],
  },
  {
    k: 'total',
    kind: 'init',
    input: 'eff',
    label: d => effLabel(d, 'total'),
    cols: d => [
      ['totalBuff', `総${sw(d)}バフ(%)`],
      ...(tbCoefOn(d) ? [['tbCoef', `総${sw(d)}バフ係数(%)`]] : []),
    ],
    box: [d => `総${sw(d)}バフの設定`, d => countBox(d, 'tb', `総${sw(d)}バフの掛け方`, tbCountNote(d))],
  },
  {
    k: 'troop',
    kind: 'init',
    input: 'eff',
    label: d => effLabel(d, 'troop'),
    cols: () => [['troopAdd', '兵数加算']],
    box: [
      () => '兵数加算の設定',
      d =>
        subNote(
          '兵数加算を足す相手(ほかの武将)を選びます。「すべて」ならほかの武将全員、「姫」「剣豪」なら武将マスタで姫・剣豪の武将だけに足します。',
        ) +
        checksRow(
          TROOP_TO.map(([v, l]) => checkbox(`name="troopto" value="${v}"`, troopToOf(d).includes(v), l)).join(
            '',
          ),
        ) +
        subNote('チェックを入れると、この武将本人の兵数にも足します。') +
        checksRow(checkbox('data-eff2="troopSelf"', effsOf(d).troopSelf, '自身の兵数も増やす')),
    ],
  },
  {
    k: 'sadd',
    kind: 'init',
    input: 'eff2',
    label: saddLabel,
    cols: d => [['soldierAdd', `${saddLabel(d)}(コスト減1につき)`]],
    box: [
      d => `${saddLabel(d)}の設定`,
      d =>
        countBox(d, 'sadd', '', '') +
        subNote(
          `${saddLabel(d)} = TR表の値 × 部隊内のコスト減の合計(部隊のコスト合計 − 自合流使用コスト)。上で選んだ兵科・兵種の武将の兵士${saddStat(d)}力に足します。部隊長だけで効くスキルは「部隊長限定」にもチェックします。`,
        ),
    ],
  },
  { k: 'enemy', kind: 'init', input: 'eff2', label: () => '敵火力加算' },
  {
    k: 'cut',
    kind: 'both',
    input: 'eff2',
    label: () => 'コスト減',
    cols: d => (cutHasV(d) ? [['costCut', cutByOf(d) === 'cap' ? 'コスト減の上限' : 'コスト減']] : []),
    box: [
      () => 'コスト減の設定',
      d =>
        `<div class="grid">${fieldHtml(d, 'cutBy', 'コストの減らし方', 'cutby')}</div>` +
        subNote(
          '自合流使用コストを減らします。「スキルを付けた武将のコスト分」は、このスキルを付けた武将の武将コストだけ減らします。「上限あり」は、付けた武将のコスト分をTR表の「コスト減の上限」まで減らします。「決めた数値」は、TR表の「コスト減」の値だけ減らします。「スキルを付けた武将のコスト分」は同じ名前のスキルなら部隊で1人分だけ(いちばん大きく減る分)で、1人の武将に名前の違うものを2つ付けてもその武将のコストは1回だけ外れます。「上限あり」「決めた数値」は同じ名前でも付けた武将ごとに合計します。名前が違うスキルのコスト減は全部合計し、自合流使用コストは0より下がりません。',
        ),
    ],
  },
  {
    k: 'tmax',
    kind: 'both',
    input: 'eff2',
    label: () => '兵数を最大に揃える',
    box: [
      () => '兵数を最大に揃えるの設定',
      () =>
        subNote(
          '本丸防御陣形に配置したときだけ、この武将の兵数を陣形内でいちばん多い兵数と同じにします。防御部隊の計算だけで効きます。揃える兵数は、部隊計算(防御部隊)の「兵数バフ」の「陣形内の最大兵数」で決めます。',
        ),
    ],
  },
  {
    k: 'dup',
    kind: 'both',
    input: 'eff',
    label: () => '重複上限',
    box: [
      () => '重複上限の設定',
      d => `<div class="grid">${fieldHtml(d, 'dupMax', '重複上限(部隊内で効果が出る数)', 'number')}</div>`,
    ],
  },
];
/* このスキルに出す特殊効果(初期スキルなら全部、スキルなら kind が both のもの) */
const effectsOf = d =>
  EFFECTS.filter(e => (toFlag(d.init) === 1 || e.kind === 'both') && (!e.show || e.show(d)));
const effectOrder = d => effectsOf(d).map(e => e.k);
/* チェックが入っているか(重複上限だけは dupOn で判定) */
const effOn = (d, k) => (k === 'dup' ? dupOn(d) : !!effsOf(d)[k]);
/* TR表の列:TR・素スキル上昇率・係数(模倣は模倣倍率)のあとに、チェックした特殊効果の列を上の並び順で */
function skillTrCols(d) {
  const ini = toFlag(d.init) === 1;
  const head =
    !ini && isMimic(d)
      ? [
          ['tr', 'TR'],
          ['base', '素スキル上昇率'],
          ['mimicRate', '模倣倍率'],
        ]
      : SKILL_TR;
  const cols = [...head, ...effectsOf(d).flatMap(e => (e.cols && effOn(d, e.k) && e.cols(d)) || [])];
  return splitOn(d) ? splitCols(cols) : cols;
}
/* 攻撃と防御で値を分けるスキルのTR表:攻撃の列のあとに、同じ項目の防御の列(項目名+D)を並べる */
function splitCols(cols) {
  const lab = (f, l, side) =>
    f === 'statBuff'
      ? `素${side}バフ`
      : f === 'totalBuff'
        ? `総${side}バフ(%)`
        : f === 'tbCoef'
          ? `総${side}バフ係数(%)`
          : f === 'mulNormalCoef' || f === 'mulLimitCoef'
            ? l.replace(')', `・${side})`)
            : `${l}(${side})`;
  const sp = cols.filter(([f]) => SPLIT_FIELDS.includes(f));
  return [
    ...cols.map(([f, l]) => (SPLIT_FIELDS.includes(f) ? [f, lab(f, l, '攻')] : [f, l])),
    ...sp.map(([f, l]) => [f + 'D', lab(f, l, '防')]),
  ];
}
