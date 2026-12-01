// スキルの値のルール(係数の掛け方、攻撃or防御、初期スキルの特殊効果のチェック、模倣、無尽の倍率、重複上限、保存するときの形)
// 使うファイル:core.js、fields.js、cards.js、unit.js(調べ方:node tests/deps.js)
/* スキル上昇率 = 素スキル上昇率 + 係数 × n
   n はスキルごとの「係数の掛け方」で決まる:人数 / 部隊内の同じスキルの数 / 部隊内のXスキルの数 */
const COEF_BY = {
  people: '人数',
  same: '部隊内の同じスキルの数',
  x: '部隊内のXスキルの数',
  hisho: '部隊内の飛翔の数',
  speed: '部隊移動速度/係数',
  cost: '敵武将の総コスト',
  branch: '部隊内の兵科・兵種の数',
};
const COEF_SHORT = {
  people: '人数',
  same: '同スキル数',
  x: 'Xスキル数',
  hisho: '飛翔数',
  speed: '移動速度',
  cost: '総コスト',
  branch: '兵科兵種数',
};
/* 初期スキルの総攻・防バフの掛け方:固定、または 総攻・防バフ + 無尽を持つ武将数 × 総攻・防バフ係数 ÷ 100 × 無尽2倍 */
const TB_BY = {
  fixed: '固定',
  muzin: '無尽を持つ武将数',
  hime: '部隊内の姫の数',
  kengou: '部隊内の剣豪の数',
  branch: '部隊内の兵科・兵種の数',
};
const tbByOf = d => (TB_BY[d?.tbBy] ? d.tbBy : 'fixed');
/* 総攻・総防バフに「係数 × 数」を足す掛け方か(無尽を持つ武将数・部隊内の姫の数) */
const tbCoefOn = d => tbByOf(d) !== 'fixed';
/* 部隊内の姫の数・対象兵科の数に、自分も数えるか(初期値は数える。himeSelf は前の名前) */
const tbCounts = d => ['hime', 'kengou', 'branch'].includes(tbByOf(d));
const tbSelfOf = d => toFlag(d?.tbSelf ?? d?.himeSelf ?? 1) === 1;
/* 部隊内の兵科・兵種の数で数える兵科(兵種マスタの兵科名)と兵種(兵種名) */
const tbBranchesOf = d => (Array.isArray(d?.tbBranches) ? d.tbBranches : []);
const tbSoldiersOf = d => (Array.isArray(d?.tbSoldiers) ? d.tbSoldiers : []);
/* 係数の掛け方「部隊内の兵科・兵種の数」の数え方(総バフ・倍枠とは別に持つ。スキルを持つ武将が「自身」) */
const coefSelfOf = d => toFlag(d?.coefSelf ?? 1) === 1;
const coefBranchesOf = d => (Array.isArray(d?.coefBranches) ? d.coefBranches : []);
const coefSoldiersOf = d => (Array.isArray(d?.coefSoldiers) ? d.coefSoldiers : []);
const coefOwnOf = d => toFlag(d?.coefOwn) === 1;
/* 初期スキルの倍枠の掛け方:固定、または 倍枠 + 倍枠係数(通常・極限) × 部隊内の姫・剣豪・対象兵科・兵種の数。
   数える設定(自分を数えるか・対象兵科・兵種・自身のもつ兵種)は総バフとは別に持つ */
const MUL_BY = {
  fixed: '固定',
  hime: '部隊内の姫の数',
  kengou: '部隊内の剣豪の数',
  branch: '部隊内の兵科・兵種の数',
  initlv: '部隊内武将の初期スキルLVの合計÷10(極限)',
  hime4: '部隊内の姫が4人のとき(極限)',
};
const mulByOf = d => (MUL_BY[d?.mulBy] ? d.mulBy : 'fixed');
/* 部隊内の数(姫・剣豪・兵科兵種)で倍枠を増やすか。初期スキルLVの合計で決めるもの(initlv)は別 */
const mulCounts = d => !['fixed', 'initlv', 'hime4'].includes(mulByOf(d));
/* 部隊内の姫が4人のときだけ倍枠極限が効く(通常は倍枠通常のまま) */
const mulHime4 = d => mulByOf(d) === 'hime4';
/* スキル上昇率を姫の武将の素攻にだけ掛ける */
/* 効果の対象:スキル上昇率を掛ける武将(姫・剣豪・覇だけにもできる)。前の形の himeOnly: 1 は姫 */
const ONLY_TO = { all: '部隊全員', hime: '姫の武将だけ', kengou: '剣豪の武将だけ', ha: '覇の武将だけ' };
const ONLY_SHORT = { hime: '姫', kengou: '剣豪', ha: '覇' };
const onlyToOf = d =>
  d?.onlyTo && ONLY_TO[d.onlyTo] ? d.onlyTo : toFlag(d?.himeOnly) === 1 ? 'hime' : 'all';
/* 武将がその対象に当てはまるか(姫・剣豪は武将マスタのチェック、覇はレアリティ「覇・天」) */
const cardIsOnly = (c, to) =>
  to === 'hime'
    ? !!toFlag(c?.hime)
    : to === 'kengou'
      ? !!toFlag(c?.kengou)
      : to === 'ha'
        ? c?.rarity === '覇・天'
        : true;
/* 倍枠極限 = 部隊内武将の初期スキルLV(10 + TR)の合計 ÷ 10。通常枠は1倍 */
const mulInitLv = d => mulByOf(d) === 'initlv';
const INIT_LV_BASE = 10;
const mulSelfOf = d => toFlag(d?.mulSelf ?? 1) === 1;
const mulBranchesOf = d => (Array.isArray(d?.mulBranches) ? d.mulBranches : []);
const mulSoldiersOf = d => (Array.isArray(d?.mulSoldiers) ? d.mulSoldiers : []);
const mulOwnOf = d => toFlag(d?.mulOwn) === 1;
/* 兵数加算の対象(ほかの武将のうちどれに足すか):'all' すべて / 'hime' 姫 / 'kengou' 剣豪。未設定ならすべて */
const TROOP_TO = [
  ['all', 'すべて'],
  ['hime', '姫'],
  ['kengou', '剣豪'],
];
const troopToOf = d => {
  const v = Array.isArray(d?.troopTo) ? d.troopTo.filter(x => TROOP_TO.some(([k]) => k === x)) : [];
  return v.length ? v : ['all'];
};
/* 「自身のもつ兵種」:このスキルを持つ武将が選んでいる兵種と同じ兵種の武将も数える */
const tbOwnOf = d => toFlag(d?.tbOwn) === 1;
/* コスト減(自合流使用コストを減らす):①スキルを付けた武将のコスト分 ②決めた数値(TR表) */
const CUT_BY = { self: 'スキルを付けた武将のコスト分', value: '決めた数値(TR表で入力)' };
const cutByOf = d => (CUT_BY[d?.cutBy] ? d.cutBy : 'self');
/* 兵士攻撃力(防御力)加算:コスト減の合計1につき、対象兵科・兵種の武将の兵士攻撃力に足す(初期スキル) */
const saddBranchesOf = d => (Array.isArray(d?.saddBranches) ? d.saddBranches : []);
const saddSoldiersOf = d => (Array.isArray(d?.saddSoldiers) ? d.saddSoldiers : []);
const saddOwnOf = d => toFlag(d?.saddOwn) === 1;
const coefByOf = d => (COEF_BY[d?.coefBy] ? d.coefBy : 'people');
const isX = d => toFlag(d?.xskill) === 1;
/* スキルの攻防:攻撃 / 防御 / 攻撃・防御。値は1組だけ持ち、攻撃部隊では「防御」スキルの値を使わない(未設定は攻撃) */
const SIDES = ['攻撃', '防御', '攻撃・防御'];
const skillSide = d => (SIDES.includes(d?.side) ? d.side : '攻撃');
/* この部隊(攻撃部隊・防御部隊)で使うスキルか。「攻撃・防御」はどちらでも使う */
const forMode = d => skillSide(d) !== MD().opp;
/* 攻撃と防御で値を分けたスキル(初期スキル・追加スキル):防御部隊では「(防)」の値を使う(空欄なら攻撃と同じ値)。
   追加スキルで分けるのは素スキル上昇率と係数だけ */
const SPLIT_FIELDS = [
  'base',
  'coef',
  'statBuff',
  'mulNormal',
  'mulLimit',
  'totalBuff',
  'tbCoef',
  'troopAdd',
  'mulNormalCoef',
  'mulLimitCoef',
];
/* ---------- 総バフの単位 ----------
   総バフはゲームの表記どおり%で入れる(55%上昇なら55)。素バフは倍率(3倍なら3)のまま。
   前は総バフも倍率(1.55)で入れていたので、tbUnit が 'pct' でないスキルは倍率として読み、%に直して扱う */
const TB_FIELDS = ['totalBuff', 'totalBuffD'];
const tbPct = d => d?.tbUnit === 'pct';
const multToPct = v => Math.round((N(v) - 1) * 100 * 10000) / 10000;
/* スキルを総バフ%の形にしたコピー(すでに%ならそのまま) */
function skillToPct(d) {
  if (!d || tbPct(d)) return d;
  return {
    ...d,
    tbUnit: 'pct',
    trs: (d.trs || []).map(t => {
      const o = { ...t };
      for (const f of TB_FIELDS) if (hasV(o[f])) o[f] = multToPct(o[f]);
      return o;
    }),
  };
}
/* 計算に使う総バフの倍率(%なら 1 + %/100) */
const tbMult = (d, v) => (!hasV(v) ? 1 : tbPct(d) ? 1 + N(v) / 100 : N(v));
function modeTr(d, t) {
  if (!t || mode !== 'def' || !splitOn(d)) return t;
  const o = { ...t };
  for (const f of SPLIT_FIELDS) if (hasV(t[f + 'D'])) o[f] = t[f + 'D'];
  return o;
}
const sw = d => ({ 攻撃: '攻', 防御: '防', '攻撃・防御': '攻・防' })[skillSide(d)];
/* 攻防に合わせた初期スキル列の名前(素攻バフ/素防バフ/素攻・防バフ など) */
/* 初期スキルの効果のチェック:素攻バフ・倍枠(通常・極限)・総攻バフ・兵数加算。チェックした効果の列だけTR表に出す。
   未保存の古いデータは、値が入っているか(1以外か)で判定する */
const EFFS = [
  ['stat', '素攻バフ', ['statBuff']],
  ['mul', '倍枠', ['mulNormal', 'mulLimit']],
  ['total', '総攻バフ', ['totalBuff']],
  ['troop', '兵数加算', ['troopAdd']],
];
/* スキル・初期スキル共通の特殊効果:チェックするとTR表に数値の列が出る(無尽は計算に使う。飛翔・不屈・速度スキルは記録のみ) */
const EXTRA_EFFS = [
  ['muzin', '無尽'],
  ['hisho', '飛翔'],
  ['fukutsu', '不屈'],
  ['speed', '速度スキル'],
];
/* 特殊効果のチェック。保存したチェックを優先し、保存していない項目は値の入り方から決める */
const effsOf = d => ({ ...derivedEffs(d), ...(d?.effs || {}) });
const derivedEffs = d => {
  const tr = d?.trs || [],
    ne1 = f => tr.some(t => hasV(t[f]) && N(t[f]) !== 1),
    has = f => tr.some(t => hasV(t[f]));
  return {
    muzin: N(d?.muzin) > 0 || has('muzin'),
    hisho: has('hisho'),
    fukutsu: has('fukutsu'),
    speed: has('speed'),
    stat: ne1('statBuff'),
    mul: ne1('mulNormal') || ne1('mulLimit') || mulCounts(d) || mulInitLv(d),
    total: (tbPct(d) ? tr.some(t => N(t.totalBuff) !== 0) : ne1('totalBuff')) || tbCoefOn(d),
    troop: tr.some(t => N(t.troopAdd) !== 0),
    cut: has('costCut'),
    tmax: false,
    sadd: has('soldierAdd'),
    self: false,
    leader: false,
    enemy: false,
    split: false,
  };
};
/* スキルの無尽(TRごと)。tr を省くと、いちばん大きい値。TRごとの値がない古いスキルは、スキル全体の無尽を使う */
function skillMuzin(d, tr) {
  if (!d || !effsOf(d).muzin) return 0;
  const trs = d.trs || [];
  if (!trs.some(t => hasV(t.muzin))) return N(d.muzin);
  if (tr == null) return Math.max(0, ...trs.map(t => N(t.muzin)));
  return N(trEntry(d, tr)?.muzin);
}
/* 攻撃と防御で値を分けるのは、攻撃or防御が「攻撃・防御」の初期スキルだけ */
/* 攻撃と防御で値を分けるのは、攻撃or防御が「攻撃・防御」のスキル(模倣スキルは模倣元の初期スキルに従うので分けない) */
const splitOn = d =>
  skillSide(d) === '攻撃・防御' && !!effsOf(d).split && (toFlag(d?.init) === 1 || !isMimic(d));
const effLabel = (d, k) =>
  k === 'stat' ? `素${sw(d)}バフ` : k === 'total' ? `総${sw(d)}バフ` : EFFS.find(x => x[0] === k)[1];
const skillValue = (t, n) => N(t.base) + N(t.coef) * (n == null ? N(config.people) : n);
/* 敵武将の総コスト = 平均コスト × 人数(どちらも全員共通の設定) */
const enemyCost = () => N(config.avgCost) * N(config.people);
/* 係数を部隊内のTRの最大値から取るか(係数の掛け方が「同じスキルの数」のとき) */
const coefMax = d => coefByOf(d) === 'same' && toFlag(d?.coefMaxTr) === 1;
/* 部隊の中でのスキル上昇率(n の数え方は unit.js の coefN):素スキル上昇率(自分のTR) + 係数(最大TRを参照するなら部隊内の最大TRの係数) × 数 */
function skillValueIn(t, d, id, i) {
  t = modeTr(d, t);
  const n = coefN(d, id, i);
  if (coefByOf(d) === 'speed') return speedValue(t, n);
  if (!coefMax(d) || n == null) return skillValue(t, n);
  const mt = maxTrOf(id),
    e = mt != null && modeTr(d, trEntry(d, mt));
  return N(t.base) + N(e ? e.coef : t.coef) * n;
}
/* 係数の掛け方が「部隊移動速度/係数」のスキル:素スキル上昇率 + 部隊移動速度 ÷ 係数 × 100 */
const speedValue = (t, n) => N(t.base) + (N(t.coef) ? ((n ?? 0) / N(t.coef)) * 100 : 0);
/* 模倣スキル:自模倣=自分の初期スキル、他真似=部隊長の初期スキル。部隊の中で計算した初期スキルの値(無尽×2後)× 模倣倍率。
   部隊長に付けた他真似は0。特殊効果は模倣しない。極限枠でも ×1.2 はかけない */
const MIMIC = { none: 'なし', self: '自模倣', leader: '他真似(部隊長)' };
const mimicOf = d => (MIMIC[d?.mimic] ? d.mimic : 'none');
const isMimic = d => mimicOf(d) !== 'none';
/* 模倣元の初期スキルの値。初期スキルが「模倣できない」なら0 */
const mimicBlocked = i => {
  const c = M.cards.get(form?.slots[i]?.card);
  return toFlag(skillByName(c?.initName)?.d.noMimic) === 1;
};
function slotInit(i) {
  const s = form?.slots[i];
  if (!s || mimicBlocked(i)) return 0;
  const { c, t } = slotEff(i);
  return c && t ? initEff(c, t, i) : 0;
}
const mimicSrc = (d, i) => (mimicOf(d) === 'self' ? i : i === 0 ? null : 0);
function skillLabel(t, d) {
  if (isMimic(d)) return `${N(t.base) ? fmt(N(t.base), 1) + '+' : ''}模倣×${fmt(N(t.mimicRate), 2)}`;
  return skillLabelBase(t, d);
}
function skillLabelBase(t, d) {
  const by = coefByOf(d);
  if (by === 'speed') return `${N(t.base) ? fmt(N(t.base), 1) + '+' : ''}移動速度÷${fmt(N(t.coef), 2)}×100`;
  if (by === 'cost') return fmt(skillValue(t, enemyCost()), 1);
  return by === 'people'
    ? fmt(skillValue(t), 1)
    : `${fmt(N(t.base), 1)}+${fmt(N(t.coef), 2)}×${COEF_SHORT[by]}`;
}

/* ---------- 計算 ---------- */
function skillVal(sel, i) {
  const s = M.skills.get(sel.id);
  if (!s || !forMode(s)) return 0;
  const t = trEntry(s, sel.tr);
  if (!t) return 0;
  if (!isMimic(s)) return skillValueIn(t, s, sel.id, i);
  const v = N(t.base);
  /* 模倣スキル = 素スキル上昇率 + 模倣倍率 × 模倣元の初期スキル。部隊長に付けた他真似は0 */
  const src = mimicSrc(s, i);
  return src == null ? 0 : v + N(t.mimicRate) * slotInit(src);
}
const limX = sel => (isMimic(M.skills.get(sel.id)) ? 1 : 1.2);
/* 無尽でスキル効果が何倍になるか(k: s1 / s2 / lim) */
function muzinMul(sel, k) {
  if (!muzinOn()) return 1;
  if (k === 'lim') return muzinX();
  const s = M.skills.get(sel.id);
  return skillMuzin(s, sel.tr) > 0 ? muzinX() : 1;
}
/* 重複上限(スキルの特殊効果のチェック「重複上限」)の設定。部隊内でどれを外すかは unit.js */
const dupOn = d => (d?.effs?.dup != null ? !!d.effs.dup : hasV(d?.dupMax));
/* 重複上限はスキル全体で1つ(TRに左右されない) */
const skillDupMax = d => N(d?.dupMax);
function dupLimit(d) {
  return dupOn(d) && skillDupMax(d) > 0 ? skillDupMax(d) : null;
}

/* ---------- 保存するときの形(画面から保存するとき) ---------- */
/* スキル:種類(スキル/初期スキル)・模倣・特殊効果のチェックに合わせて、使う項目だけを残す */
/* 前の形のまま保存されているスキル(総バフが倍率、姫のみが himeOnly、無尽がスキル全体で1つ)。
   マスタ管理の「全スキルを新しい形で保存し直す」で揃える */
const needsMigrate = d =>
  !tbPct(d) || d?.himeOnly != null || (effsOf(d).muzin && !(d?.trs || []).some(t => hasV(t.muzin)));
function normalizeSkill(d) {
  d = skillToPct(d);
  /* 前の形:無尽をスキル全体で1つだけ持つスキルは、TRごとの無尽に入れて保存する */
  if (effsOf(d).muzin && !(d.trs || []).some(t => hasV(t.muzin)))
    d = { ...d, trs: (d.trs || []).map(t => ({ ...t, muzin: N(d.muzin) })) };
  return {
    init: toFlag(d.init),
    side: skillSide(d),
    ...(coefByOf(d) === 'same' && toFlag(d.coefMaxTr) ? { coefMaxTr: 1 } : {}),
    ...(!toFlag(d.init) && isMimic(d) ? { mimic: mimicOf(d) } : {}),
    ...(toFlag(d.init) ? { noMimic: toFlag(d.noMimic) } : {}),
    name: String(d.name).trim(),
    tbUnit: 'pct',
    muzin: effsOf(d).muzin ? Math.max(0, ...d.trs.map(t => N(t.muzin))) : 0,
    xskill: toFlag(d.init) ? 0 : toFlag(d.xskill),
    noAdd: toFlag(d.noAdd),
    ...(onlyToOf(d) !== 'all' ? { onlyTo: onlyToOf(d) } : {}),
    coefBy: coefByOf(d),
    ...(coefByOf(d) === 'branch'
      ? {
          coefSelf: coefSelfOf(d) ? 1 : 0,
          coefBranches: coefBranchesOf(d),
          coefSoldiers: coefSoldiersOf(d),
          coefOwn: coefOwnOf(d) ? 1 : 0,
        }
      : {}),
    ...(dupOn(d) ? { dupMax: skillDupMax(d) || 2 } : {}),
    ...(effsOf(d).cut ? { cutBy: cutByOf(d) } : {}),
    ...(toFlag(d.init) && effsOf(d).sadd
      ? { saddBranches: saddBranchesOf(d), saddSoldiers: saddSoldiersOf(d), saddOwn: saddOwnOf(d) ? 1 : 0 }
      : {}),
    trs: trsOf({
      trs: d.trs.map(t => {
        const o = Object.fromEntries(SKILL_TR.map(([f]) => [f, N(t[f])]));
        if (!toFlag(d.init) && isMimic(d)) {
          o.mimicRate = N(t.mimicRate);
          o.coef = 0;
        }
        for (const [k] of EXTRA_EFFS) if (effsOf(d)[k] && hasV(t[k])) o[k] = N(t[k]);
        if (effsOf(d).cut && cutByOf(d) === 'value') o.costCut = N(t.costCut);
        if (toFlag(d.init) && effsOf(d).sadd) o.soldierAdd = N(t.soldierAdd);
        /* 追加スキルを攻撃と防御で分けるときは、素スキル上昇率・係数の(防)の値も保存する */
        if (!toFlag(d.init) && splitOn(d))
          for (const f of ['base', 'coef']) if (hasV(t[f + 'D'])) o[f + 'D'] = N(t[f + 'D']);
        if (toFlag(d.init)) {
          const ef = effsOf(d);
          for (const [k, , fs] of EFFS) if (ef[k]) for (const f of fs) if (hasV(t[f])) o[f] = N(t[f]);
          if (ef.total && tbCoefOn(d)) o.tbCoef = N(t.tbCoef);
          if (ef.mul && mulCounts(d)) {
            o.mulNormalCoef = N(t.mulNormalCoef);
            o.mulLimitCoef = N(t.mulLimitCoef);
          }
          /* 攻撃と防御で値を分けるときは、使っている項目の(防)の値も保存する */
          if (splitOn(d))
            for (const f of SPLIT_FIELDS)
              if (o[f] !== undefined && hasV(t[f + 'D'])) o[f + 'D'] = N(t[f + 'D']);
        }
        return o;
      }),
    }),
    ...(toFlag(d.init)
      ? {
          tbBy: effsOf(d).total ? tbByOf(d) : 'fixed',
          ...(effsOf(d).total && tbCounts(d) ? { tbSelf: tbSelfOf(d) ? 1 : 0 } : {}),
          ...(effsOf(d).troop ? { troopTo: troopToOf(d) } : {}),
          mulBy: effsOf(d).mul ? mulByOf(d) : 'fixed',
          ...(effsOf(d).mul && mulCounts(d) ? { mulSelf: mulSelfOf(d) ? 1 : 0 } : {}),
          ...(effsOf(d).mul && mulByOf(d) === 'branch'
            ? { mulBranches: mulBranchesOf(d), mulSoldiers: mulSoldiersOf(d), mulOwn: mulOwnOf(d) ? 1 : 0 }
            : {}),
          ...(effsOf(d).total && tbByOf(d) === 'branch'
            ? { tbBranches: tbBranchesOf(d), tbSoldiers: tbSoldiersOf(d), tbOwn: tbOwnOf(d) ? 1 : 0 }
            : {}),
          effs: { ...effsOf(d), split: splitOn(d), dup: dupOn(d) },
        }
      : {
          effs: {
            dup: dupOn(d),
            split: splitOn(d),
            cut: !!effsOf(d).cut,
            tmax: !!effsOf(d).tmax,
            ...extraEffs(d),
          },
        }),
  };
}
const extraEffs = d => Object.fromEntries(EXTRA_EFFS.map(([k]) => [k, !!effsOf(d)[k]]));
