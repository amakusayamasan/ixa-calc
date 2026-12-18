// スクショ読み込み:IXAの部隊画面(カード裏面)のスクショから、武将・追加スキル・極限スキル・TRを読んで部隊に入れる。
// 使うファイル:core.js、skills.js、cards.js、calc-view.js、master.js(調べ方:node tests/deps.js)
// 文字認識は Tesseract.js(日本語)。ボタンを押して初めて読み込む。兵種は裏面に出ないので変えない。
/* ---------- 画像の下ごしらえ ---------- */
const OCR_LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
/* OpenCV と同じ HSV(H 0〜180、S・V 0〜255) */
function ocrHsv(r, g, b) {
  const v = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = v - mn;
  const s = v ? (d * 255) / v : 0;
  let h = 0;
  if (d) {
    if (v === r) h = (60 * (g - b)) / d;
    else if (v === g) h = 120 + (60 * (b - r)) / d;
    else h = 240 + (60 * (r - g)) / d;
    if (h < 0) h += 360;
  }
  return [h / 2, s, v];
}
/* スキル名の帯(ベージュと薄紫)の画素 */
function ocrBandMask(img) {
  const { width: W, height: H, data } = img,
    m = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const [h, s, v] = ocrHsv(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
    const beige = h >= 15 && h <= 32 && s >= 40 && s <= 140 && v >= 170;
    const lav = h >= 115 && h <= 160 && s >= 15 && s <= 120 && v >= 150;
    m[p] = beige || lav ? 1 : 0;
  }
  return m;
}
/* 1行の中で帯の色が長く続く区間(文字で途切れても gap までならつなぐ) */
function ocrRuns(m, W, y, gap = 16, minLen = 110) {
  const out = [];
  let s = -1,
    p = -1;
  for (let x = 0; x < W; x++) {
    if (!m[y * W + x]) continue;
    if (s < 0) s = p = x;
    else if (x - p > gap) {
      if (p - s >= minLen) out.push([s, p]);
      s = p = x;
    } else p = x;
  }
  if (s >= 0 && p - s >= minLen) out.push([s, p]);
  return out;
}
/* 帯の四角 [x, y, w, h] の一覧 */
function ocrBanners(img) {
  const W = img.width,
    H = img.height,
    m = ocrBandMask(img);
  let open = [];
  const done = [];
  for (let y = 0; y < H; y++) {
    const next = [];
    for (const [a, b] of ocrRuns(m, W, y)) {
      const k = open.findIndex(o => Math.min(b, o[2]) - Math.max(a, o[0]) > 50);
      if (k >= 0) {
        const o = open.splice(k, 1)[0];
        next.push([Math.min(a, o[0]), o[1], Math.max(b, o[2]), y]);
      } else next.push([a, y, b, y]);
    }
    /* 文字で途切れた行は6行まで待つ(大きく写った帯では、文字の行で色が途切れる) */
    for (const o of open) (y - o[3] <= 6 ? next : done).push(o);
    open = next;
  }
  done.push(...open);
  return done
    .map(([x0, y0, x1, y1]) => [x0, y0, x1 - x0, y1 - y0 + 1])
    .filter(([, , w, h]) => h >= 9 && h <= Math.max(40, w / 6));
}
/* カードごとに 初期スキル・追加1・追加2・極限 の4本の帯をまとめる。
   初期スキルの下は説明が長いので間が広く、残りの3本は詰まって並ぶ。いちばん上のカードが部隊長、残りは左から */
function ocrCards(img) {
  const cols = [];
  for (const b of ocrBanners(img)) {
    const c = cols.find(c => Math.abs(c.x - b[0]) < 15);
    c ? c.list.push(b) : cols.push({ x: b[0], list: [b] });
  }
  const out = [];
  for (const { list } of cols) {
    list.sort((a, b) => a[1] - b[1]);
    for (let i = 1; i + 2 < list.length; i++) {
      const h = list[i][3],
        g0 = list[i][1] - list[i - 1][1],
        g1 = list[i + 1][1] - list[i][1],
        g2 = list[i + 2][1] - list[i + 1][1];
      if (g0 >= 3.5 * h && g0 <= 10 * h && g1 >= 1.5 * h && g1 <= 3.4 * h && g2 >= 1.5 * h && g2 <= 3.4 * h)
        out.push([list[i - 1], list[i], list[i + 1], list[i + 2]]);
    }
  }
  if (!out.length) return out;
  /* 傑のカードは追加スキルがなく、帯は初期スキルの1本だけ。ほかのカードの初期スキルと同じ高さにあって、
     まだどのカードにも入っていない列の帯を、傑のカードとして拾う */
  const used = new Set(out.flat());
  /* 比べる相手は、部隊長(いちばん上のカード)以外。部隊長しかいなければ部隊長 */
  const top0 = out.reduce((a, c) => (c[0][1] < a[0][1] ? c : a));
  const rowCards = out.length > 1 ? out.filter(c => c !== top0) : out;
  for (const { list } of cols) {
    const b = list.find(
      b =>
        !used.has(b) &&
        /* 傑は経験値の行がないぶん、少し上にある */
        rowCards.some(
          c =>
            Math.abs(c[0][1] - b[1]) <= c[0][3] * 2.5 &&
            Math.abs(c[0][2] - b[2]) < c[0][2] * 0.2 &&
            Math.abs(c[0][3] - b[3]) <= c[0][3] * 0.3,
        ) &&
        /* 同じ列・同じ段にほかのカードがない */
        !out.some(c => Math.abs(c[0][0] - b[0]) < 15 && Math.abs(c[0][1] - b[1]) < c[0][3] * 5),
    );
    if (b) {
      out.push([b]);
      used.add(b);
    }
  }
  const top = out.reduce((a, c) => (c[0][1] < a[0][1] ? c : a));
  return [top, ...out.filter(c => c !== top).sort((a, b) => a[0][0] - b[0][0])].slice(0, 4);
}
/* 帯の左の印が「X」(赤紫)ならXスキル */
function ocrIsX(img, [x, y, , h]) {
  const W = img.width,
    w = Math.round(h * 1.4);
  let n = 0,
    hit = 0;
  for (let yy = y; yy < y + h && yy < img.height; yy++)
    for (let xx = x; xx < x + w && xx < W; xx++) {
      const p = (yy * W + xx) * 4,
        [hh, s, v] = ocrHsv(img.data[p], img.data[p + 1], img.data[p + 2]);
      n++;
      if (hh >= 140 && hh <= 178 && s >= 90 && v >= 110) hit++;
    }
  return n > 0 && hit / n >= 0.04;
}
/* 切り出して拡大したキャンバス */
function ocrCrop(src, x, y, w, h, scale = 4) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}
/* 白黒にする:dark(画素)が true なら黒。pad だけ白い余白を付ける */
function ocrBinary(c, dark, pad = 0, smooth = false) {
  const g = c.getContext('2d'),
    img = g.getImageData(0, 0, c.width, c.height),
    { data, width: W, height: H } = img;
  let bit = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) bit[p] = dark(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) ? 1 : 0;
  if (smooth) {
    /* 3×3の多数決で点のノイズを消す */
    const b2 = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += bit[(y + dy) * W + x + dx];
        b2[y * W + x] = n >= 5 ? 1 : 0;
      }
    bit = b2;
  }
  const o = document.createElement('canvas');
  o.width = W + pad * 2;
  o.height = H + pad * 2;
  const og = o.getContext('2d');
  og.fillStyle = '#fff';
  og.fillRect(0, 0, o.width, o.height);
  const out = og.getImageData(pad, pad, W, H);
  for (let p = 0; p < W * H; p++) {
    const v = bit[p] ? 0 : 255;
    out.data[p * 4] = out.data[p * 4 + 1] = out.data[p * 4 + 2] = v;
    out.data[p * 4 + 3] = 255;
  }
  og.putImageData(out, pad, pad);
  return o;
}
const ocrGray = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
/* 大津の方法でしきい値を決める */
function ocrOtsu(c) {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height),
    hist = new Array(256).fill(0);
  for (let p = 0; p < data.length; p += 4) hist[Math.round(ocrGray(data[p], data[p + 1], data[p + 2]))]++;
  const total = data.length / 4;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0,
    wB = 0,
    best = 0,
    thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB,
      mF = (sum - sumB) / wF,
      between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}
/* スキル名の帯から、文字認識に渡す画像を2通り作る(明るさで分ける・文字の赤茶色で分ける) */
function ocrBandImages(src, [x, y, w, h]) {
  const x0 = x + Math.round(h * 1.5),
    c = ocrCrop(src, x0, Math.max(0, y - 2), Math.max(1, x + w - 14 - x0), h + 4);
  const thr = ocrOtsu(c);
  const a = ocrBinary(c, (r, g, b) => ocrGray(r, g, b) <= thr);
  const b = ocrBinary(
    c,
    (r, g, b) => {
      const [hh, s, v] = ocrHsv(r, g, b);
      return (s >= 110 && (hh <= 16 || hh >= 165) && v <= 215) || v < 70;
    },
    20,
    true,
  );
  /* そのままの濃淡(白黒にするのは文字認識に任せる) */
  const g = ocrBinary(c, () => false);
  g.getContext('2d').drawImage(c, 0, 0);
  return [a, b, g];
}

/* ---------- 文字の照らし合わせ ---------- */
/* difflib の SequenceMatcher と同じ考え方(共通部分の長さ × 2 ÷ 長さの合計) */
/* 形が似ていて読み間違えやすい字(左がスキル名の字、右が読み間違えた字)。同じ字として数える */
const OCR_LOOK = {
  闘: '関閔闊閲聞闇鬪',
  覇: '難霸羈覊',
  統: '続純',
  帥: '師帰',
  賁: '貢責費',
  焔: '烙陥',
  煌: '惶',
  侵: '浸',
  蝕: '触飾',
  穿: '窄',
  奏: '秦泰',
  烈: '列',
  慈: '茲',
  雨: '両',
  軍: '車',
  威: '成咸',
  弦: '絃',
  勇: '男',
  轟: '轄',
  閃: '関閔',
  衝: '衡',
  歸: '帰',
};
const ocrEq = (a, b) => a === b || !!OCR_LOOK[a]?.includes(b) || !!OCR_LOOK[b]?.includes(a);
function ocrRatio(a, b) {
  const A = [...a],
    B = [...b];
  if (!A.length && !B.length) return 1;
  const match = (a0, a1, b0, b1) => {
    let best = 0,
      bi = 0,
      bj = 0;
    for (let i = a0; i < a1; i++)
      for (let j = b0; j < b1; j++) {
        let k = 0;
        while (i + k < a1 && j + k < b1 && ocrEq(A[i + k], B[j + k])) k++;
        if (k > best) [best, bi, bj] = [k, i, j];
      }
    return best ? best + match(a0, bi, b0, bj) + match(bi + best, a1, bj + best, b1) : 0;
  };
  return (2 * match(0, A.length, 0, B.length)) / (A.length + B.length);
}
/* 名前 n と読み取った文字 t の近さ(並びの近さ と 使っている文字の重なり の大きいほう) */
function ocrScore(n, t) {
  if (!t || !n) return 0;
  const sn = new Set(n),
    st = [...new Set(t)];
  const over = [...sn].filter(c => st.some(x => ocrEq(c, x))).length / sn.size;
  return Math.max(ocrRatio(n, t), over * 0.9);
}
/* 読み取った文字から、スキル名の部分と TR を分ける。「LV10 鍛錬可能」のような鍛錬前はTR0 */
const OCR_TR_CHAR = { S: 5, s: 5, O: 0, o: 0, D: 0, I: 1, l: 1, Z: 2, G: 6, b: 6 };
function ocrSplit(t) {
  t = String(t || '').replace(/\s/g, '');
  const m = t.match(/T[RK]([0-9SsOoIlDZGb])/);
  let name = m ? t.slice(0, m.index) : t;
  name = name.split(/[LＬ][VＶYyK]/)[0].replace(/^[|｜\]】\[「『(（:;'"`]+/, '');
  const c = m?.[1];
  const tr = c == null ? null : /\d/.test(c) ? Number(c) : OCR_TR_CHAR[c];
  return { name, tr: tr ?? null };
}
/* カタカナをひらがなにして、かな以外を落とす */
const ocrKana = s =>
  [...String(s || '')]
    .map(c => (c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c))
    .filter(c => (c >= 'ぁ' && c <= 'ゖ') || c === 'ー')
    .join('');

/* ---------- 文字認識 ---------- */
let ocrWorkerP = null;
function ocrLoadLib() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, ng) => {
    const s = document.createElement('script');
    s.src = OCR_LIB;
    s.onload = ok;
    s.onerror = () => ng(new Error('文字認識の読み込みに失敗しました。通信を確認してください'));
    document.head.appendChild(s);
  });
}
function ocrWorker() {
  if (!ocrWorkerP)
    ocrWorkerP = (async () => {
      await ocrLoadLib();
      const w = await Tesseract.createWorker('jpn', 1);
      await w.setParameters({ tessedit_pageseg_mode: '7' });
      return w;
    })().catch(e => {
      ocrWorkerP = null;
      throw e;
    });
  return ocrWorkerP;
}
async function ocrText(c) {
  const w = await ocrWorker();
  const r = await w.recognize(c);
  return String(r?.data?.text || '').replace(/\s/g, '');
}

/* ---------- 読み取り ---------- */
/* 武将の候補:ひらがなの名前(読み)と、初期スキル名の近さを足して選ぶ */
function ocrCardRank(kanas, initTexts) {
  const out = [];
  for (const [id, c] of M.cards) {
    const nk = ocrKana(c.kana);
    /* 名前の欄は上下にずらして何度か読んだので、いちばん近い読みを使う */
    const ns = nk ? Math.max(0, ...kanas.filter(Boolean).map(k => ocrRatio(nk, k))) : 0;
    const is = Math.max(0, ...initTexts.map(t => ocrScore(String(c.initName || ''), t)));
    out.push({ id, score: ns + is, ns, is });
  }
  return out.sort((a, b) => b.score - a.score);
}
/* 部隊タイプ m で使えるか(反対側だけのスキルは使えない) */
const ocrForMode = (d, m) => !!d && skillSide(d) !== MODES[m].opp;
/* 付与できて、部隊タイプ m で使えるスキル */
const ocrSkillPool = m =>
  [...M.skills].filter(([, d]) => toFlag(d.noAdd) !== 1 && ocrForMode(d, m)).map(([id]) => id);
/* スキルの候補(付与できるスキル。攻撃・防御はあとで絞る)。x:帯の印がXなら Xスキルだけ、そうでなければXスキル以外 */
function ocrSkillRank(texts, x) {
  const out = [];
  for (const [id, d] of M.skills) {
    if (toFlag(d.noAdd) === 1 || isX(d) !== x) continue;
    out.push({ id, score: Math.max(0, ...texts.map(t => ocrScore(String(d.name), t))) });
  }
  return out.sort((a, b) => b.score - a.score);
}
/* 画像(ImageBitmap か img)を読む。onStep(済み, 全体) で進み具合を知らせる */
async function ocrRead(src, onStep = () => {}) {
  const c0 = document.createElement('canvas');
  c0.width = src.width;
  c0.height = src.height;
  c0.getContext('2d').drawImage(src, 0, 0);
  const img = c0.getContext('2d').getImageData(0, 0, c0.width, c0.height);
  const cards = ocrCards(img);
  if (!cards.length)
    throw new Error('カードのスキル欄が見つかりませんでした。「カード裏面」の画面か確認してください');
  /* 名前の欄の位置(初期スキルの帯の高さの何倍上か)。傑は経験値の行がないので近い */
  /* [何倍上か, 切り出す高さ]。高さ1.05は名前の行だけ(上の小さな「名前」の字を入れない)、1.5は欄全体 */
  const HEAD_K = [
      [2.3, 1.05],
      [2.6, 1.05],
      [2.9, 1.05],
      [3.2, 1.05],
      [2.8, 1.5],
      [3.6, 1.5],
    ],
    HEAD_K_J = [
      [0.9, 1.05],
      [1.2, 1.05],
      [1.5, 1.05],
      [1.3, 1.5],
      [1.9, 1.5],
    ];
  const total = cards.reduce((a, c) => a + c.length * 3 + (c.length === 1 ? HEAD_K_J : HEAD_K).length, 0);
  let done = 0;
  const step = () => onStep(++done, total);
  await ocrWorker();
  const slots = [];
  for (const card of cards) {
    /* 帯ごとに2通り読む */
    const reads = [];
    for (const b of card) {
      const ts = [];
      for (const v of ocrBandImages(c0, b)) {
        ts.push(ocrSplit(await ocrText(v)));
        step();
      }
      reads.push(ts);
    }
    /* 名前の欄(初期スキルの帯の上)。上下にずらして読み、かなのいちばん多い結果を使う */
    const [x, y, w, h] = card[0];
    const kanas = [];
    for (const [k, hk] of card.length === 1 ? HEAD_K_J : HEAD_K) {
      const top = Math.round(y - h * k);
      if (top >= 0) {
        const t = ocrKana(
          await ocrText(
            ocrCrop(c0, x + Math.round(h * 1.8), top, w - Math.round(h * 1.8), Math.round(h * hk)),
          ),
        );
        if (t) kanas.push(t);
      }
      step();
    }
    const trOf = ts => ts.map(t => t.tr).find(v => v != null) ?? 0;
    const cardList = ocrCardRank(
      kanas,
      reads[0].map(t => t.name),
    );
    /* 傑(帯が初期スキルだけ)は追加・極限スキルなし */
    const none = { list: [], tr: 0 };
    /* Xスキルは3種類しかなく、読めなくても1番目の候補がほぼ当たるので、自信がなくても入れる(色は付ける) */
    const sk = reads.slice(1).map((ts, j) => ({
      x: ocrIsX(img, card[j + 1]),
      list: ocrSkillRank(
        ts.map(t => t.name),
        ocrIsX(img, card[j + 1]),
      ),
      tr: trOf(ts),
      band: card[j + 1],
      /* 読み取った文字(表に小さく出す) */
      read: ts.map(t => t.name).filter(Boolean),
    }));
    slots.push({
      /* 表示用の名前:どれかの武将の読みにいちばん近い読み取り */
      kana: kanas
        .map(t => [
          t,
          Math.max(0, ...[...M.cards.values()].map(c => (c.kana ? ocrRatio(ocrKana(c.kana), t) : 0))),
        ])
        .reduce((a, b) => (b[1] > a[1] ? b : a), ['', -1])[0],
      /* 読み取った固有スキル名(漢字のいちばん多いもの。登録されていない武将の案内に使う) */
      initText: reads[0]
        .map(t => t.name)
        .reduce(
          (a, t) => ((t.match(/[一-龠ノ]/g) || []).length > (a.match(/[一-龠ノ]/g) || []).length ? t : a),
          '',
        )
        .replace(/[A-Za-z0-9]+$/, ''),
      card: { list: cardList, tr: trOf(reads[0]) },
      s1: sk[0] || none,
      s2: sk[1] || none,
      lim: sk[2] || none,
    });
  }
  ocrShareSame(img, slots);
  return slots;
}
/* 帯の濃淡(文字の部分) */
function ocrBandGray(img, [x, y, w, h]) {
  const W = img.width,
    g = new Float32Array(w * h);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const p = ((y + yy) * W + x + xx) * 4;
      g[yy * w + xx] = ocrGray(img.data[p], img.data[p + 1], img.data[p + 2]);
    }
  return { g, w, h };
}
/* 2本の帯の、スキル名の部分の似ている度合い(正規化相互相関。左右・上下に少しずらして一番合うところ) */
function ocrBandSim(A, B) {
  const h = Math.min(A.h, B.h) - 2,
    x0 = Math.round(1.5 * A.h),
    W = Math.round(4 * A.h),
    sh = Math.round(0.8 * A.h);
  if (h < 6 || x0 + W > A.w) return 0;
  let best = -1;
  for (let s = -sh; s <= sh; s++) {
    if (x0 + s < 0 || x0 + s + W > B.w) continue;
    for (let dy = -1; dy <= 1; dy++) {
      let sa = 0,
        sb = 0,
        n = 0;
      for (let yy = 0; yy < h; yy++)
        for (let xx = 0; xx < W; xx++) {
          sa += A.g[(yy + 1) * A.w + x0 + xx];
          sb += B.g[Math.min(B.h - 1, Math.max(0, yy + 1 + dy)) * B.w + x0 + s + xx];
          n++;
        }
      const ma = sa / n,
        mb = sb / n;
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let yy = 0; yy < h; yy++)
        for (let xx = 0; xx < W; xx++) {
          const a = A.g[(yy + 1) * A.w + x0 + xx] - ma,
            b = B.g[Math.min(B.h - 1, Math.max(0, yy + 1 + dy)) * B.w + x0 + s + xx] - mb;
          ab += a * b;
          aa += a * a;
          bb += b * b;
        }
      if (aa && bb) best = Math.max(best, ab / Math.sqrt(aa * bb));
    }
  }
  return best;
}
/* 同じスキルの帯は絵がほぼ同じ。0.85以上似ている帯どうしを同じスキルのグループにまとめ、
   グループの中にはっきり読めた帯があればそのスキル、なければ全員の読み取りを足し合わせて一番合うスキルを入れる。
   (もらったスクショでは、別のスキル同士はいちばん似ていても0.77) */
const OCR_SAME = 0.85;
function ocrShareSame(img, slots) {
  const items = slots.flatMap(r => ['s1', 's2', 'lim'].map(k => r[k]).filter(x => x.band));
  const grays = items.map(x => ocrBandGray(img, x.band));
  /* つながっている帯をまとめる */
  const root = items.map((_, i) => i);
  const find = i => (root[i] === i ? i : (root[i] = find(root[i])));
  for (let a = 0; a < items.length; a++)
    for (let b = a + 1; b < items.length; b++)
      if (items[a].x === items[b].x && find(a) !== find(b) && ocrBandSim(grays[a], grays[b]) >= OCR_SAME)
        root[find(a)] = find(b);
  const groups = new Map();
  items.forEach((x, i) => groups.set(find(i), [...(groups.get(find(i)) || []), x]));
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sure = g.filter(x => ocrSure(x.list)).sort((a, b) => b.list[0].score - a.list[0].score)[0];
    let id, score;
    if (sure) [id, score] = [sure.list[0].id, Math.max(sure.list[0].score, 0.6)];
    else {
      /* 候補ごとに全員の近さを足す */
      const sum = new Map();
      for (const x of g) for (const c of x.list) sum.set(c.id, (sum.get(c.id) || 0) + c.score);
      [id] = [...sum].sort((a, b) => b[1] - a[1])[0] || [];
      score = Math.max(0, ...g.map(x => x.list.find(c => c.id === id)?.score ?? 0));
    }
    if (!id) continue;
    for (const x of g) {
      x.list = [{ ...(x.list.find(c => c.id === id) || {}), id, score }, ...x.list.filter(c => c.id !== id)];
      x.same = g.length;
    }
  }
}

/* 今の部隊タイプ(攻撃部隊・防御部隊のタブ)で使える武将・スキルだけにする */
const ocrList = (x, k, m = mode) =>
  x.list.filter(c => ocrForMode((k === 'card' ? M.cards : M.skills).get(c.id), m));
/* 読み取った文字(違っていたときに原因を調べやすいように)。URLに ?ocrdebug を付けて開いたときだけ出す */
const OCR_DEBUG = /[?&#]ocrdebug\b/.test(location.href);
function ocrReadNote(r, k) {
  if (!OCR_DEBUG) return '';
  const t = k === 'card' ? [r.kana, r.initText].filter(Boolean) : [...new Set(r[k].read || [])];
  return t.length ? `<small class="ocrread">読み取り: ${esc(t.join(' / '))}</small>` : '';
}
/* ---------- 画面 ---------- */
const ocr = { open: false, busy: false, msg: '', res: null, pick: null };
const OCR_KEYS = [
  ['card', '武将'],
  ['s1', '追加1'],
  ['s2', '追加2'],
  ['lim', '極限'],
];
/* 自信が低いとみなす境目(武将は 読み+初期スキル の合計、スキルは近さ) */
const OCR_LOW = { card: 1.0, skill: 0.55 };
const ocrLowOf = (k, x) => !x || x.score < (k === 'card' ? OCR_LOW.card : OCR_LOW.skill);
/* スキルを最初から入れてよいか:近さが0.5以上、または0.3以上で2番目の候補より0.1以上離れている。
   (もらったスクショ7枚で、これより下だと外れが混じる) */
const ocrSure = list => {
  const a = list[0]?.score ?? 0,
    b = list[1]?.score ?? 0;
  return a >= 0.5 || (a >= 0.3 && a - b >= 0.1);
};
function ocrTrOpts(d, tr, card) {
  const t = card ? trsOf(d) : attachTrs(d);
  return t
    .map(e => `<option value="${N(e.tr)}"${N(e.tr) === N(tr) ? ' selected' : ''}>TR${N(e.tr)}</option>`)
    .join('');
}
function renderOcr() {
  const p = $('ocrpanel');
  $('ocrBtn').setAttribute('aria-expanded', ocr.open);
  p.hidden = !ocr.open;
  if (!ocr.open) return;
  let body = '';
  if (ocr.res) {
    /* 読み込んだあとでタブを切り替えたら、その部隊タイプで選び直す */
    if (ocr.pickMode !== mode) ocrMakePick();
    const rows = ocr.res
      .map((r, i) => {
        const cells = OCR_KEYS.map(([k]) => {
          const x = { ...r[k], list: ocrList(r[k], k) },
            sel = ocr.pick[i][k];
          const coll = k === 'card' ? M.cards : M.skills;
          const label = id =>
            esc(coll.get(id)?.name ?? '') +
            (k === 'card' ? ` (${esc(coll.get(id)?.rarity ?? '')} No.${esc(coll.get(id)?.no ?? '')})` : '');
          const opt = id =>
            `<option value="${esc(id)}"${id === sel.id ? ' selected' : ''}>${label(id)}</option>`;
          const top = x.list.slice(0, 6).map(c => c.id);
          /* 候補に正解がないときのため、残りも名前順で選べるようにする */
          const rest = (
            k === 'card'
              ? [...M.cards].filter(([, c]) => ocrForMode(c, mode)).map(([id]) => id)
              : ocrSkillPool(mode)
          )
            .filter(id => !top.includes(id))
            .sort((a, b) => String(coll.get(a)?.name).localeCompare(String(coll.get(b)?.name), 'ja'));
          const opts = `<optgroup label="候補">${top.map(opt).join('')}</optgroup><optgroup label="ほか(名前順)">${rest.map(opt).join('')}</optgroup>`;
          const d = k === 'card' ? cardV(M.cards.get(sel.id)) : M.skills.get(sel.id);
          /* 色を付ける:武将は点数が低いとき、スキルは自動で入れる基準(ocrSure)を満たして1番目の候補が入っていないとき */
          const low =
            x.list.length > 0 &&
            !sel.touched &&
            (k === 'card'
              ? ocrLowOf(
                  k,
                  x.list.find(c => c.id === sel.id),
                )
              : !(sel.id && sel.id === x.list[0]?.id && ocrSure(x.list)));
          return `<td class="${low ? 'ocrlow' : ''}"><select data-ocr-i="${i}" data-ocr-k="${k}" aria-label="${SLOT_NAMES[i]}の${OCR_KEYS.find(([kk]) => kk === k)[1]}"><option value="">(入れない)</option>${opts}</select>
            ${sel.id && d ? `<select data-ocr-i="${i}" data-ocr-k="${k}" data-ocr-tr="1" aria-label="TR">${ocrTrOpts(d, sel.tr, k === 'card')}</select>` : ''}${ocrReadNote(r, k)}</td>`;
        }).join('');
        return `<tr><th>${esc(SLOT_NAMES[i])}</th>${cells}</tr>`;
      })
      .join('');
    body = `<p class="note">${MD().label}で使う武将・スキル(「${MD().side}」「攻撃・防御」)から選んでいます。攻撃・防御はタブを切り替えてから読み込んでください。</p><div class="ocrtable"><table><thead><tr><th></th>${OCR_KEYS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${ocr.notes.some(Boolean) ? `<ul class="ocrnotes">${ocr.notes.map((n, i) => (n ? `<li>${esc(SLOT_NAMES[i])}:${esc(n)}</li>` : '')).join('')}</ul>` : ''}
      <p class="note">色の付いた欄は読み取りに自信がないところです。違っていたら候補から選び直してください。兵種は変わりません。</p>
      <div class="bulkfoot">${button('部隊に反映する', 'id="ocrApply"')}${button('読み直す', 'id="ocrAgain"', 'btn ghost')}${button('閉じる', 'id="ocrClose"', 'btn ghost')}<span class="note" aria-live="polite">${esc(ocr.msg)}</span></div>`;
  } else
    body = `<p class="note">IXAの部隊画面で「カード裏面」を表示してスクショを撮り、ここで選ぶか、Ctrl+V で貼り付けてください。武将・追加スキル・極限スキル・TRを読み取ります(兵種は読み取れません)。<br>カードの文字が大きいほどよく読めます(スマホのスクショか、PCなら画面を拡大して撮るのがおすすめです)。初回は文字認識のデータ(十数MB)を読み込むので、少し時間がかかります。</p>
      <div class="bulkfoot"><label class="btn${ocr.busy ? ' disabled' : ''}">画像を選ぶ<input id="ocrFile" type="file" accept="image/*" hidden${ocr.busy ? ' disabled' : ''}></label>${button('閉じる', 'id="ocrClose"', 'btn ghost')}<span class="note" id="ocrMsg" aria-live="polite">${esc(ocr.msg)}</span></div>`;
  p.innerHTML = `<div class="jbhead"><strong>スクショから読み込み</strong></div>${body}`;
}
async function ocrRun(file) {
  if (ocr.busy || !file) return;
  ocr.busy = true;
  ocr.res = null;
  ocr.msg = '読み込み準備中…';
  renderOcr();
  const say = t => {
    ocr.msg = t;
    const m = $('ocrMsg');
    if (m) m.textContent = t;
  };
  try {
    const bmp = await createImageBitmap(file);
    say('文字認識を準備中…(初回は時間がかかります)');
    const res = await ocrRead(bmp, (n, all) => say(`読み取り中… ${Math.round((n / all) * 100)}%`));
    ocr.res = res;
    ocrMakePick();
    ocr.msg = '';
  } catch (e) {
    ocr.msg = e.message || String(e);
  }
  ocr.busy = false;
  renderOcr();
}
/* 武将として入れてよいか:名前(読み)か固有スキルのどちらかがはっきり近い */
const ocrCardOk = c => !!c && (c.ns >= 0.7 || c.is >= 0.5 || c.score >= 1.0);
/* 見つからなかった武将の案内。反対の部隊タイプの武将なら、タブの切り替えを案内する */
function ocrUnknownNote(r) {
  const what = [r.kana && `名前「${r.kana}」`, r.initText && `固有スキル「${r.initText}」`]
    .filter(Boolean)
    .join('・');
  /* 名前も固有スキルも合う武将が反対の部隊タイプにいれば、タブ違い */
  const other = r.card.list.find(c => c.is >= 0.7 && ocrCardOk(c) && !ocrForMode(M.cards.get(c.id), mode));
  if (other)
    return `${M.cards.get(other.id)?.name}は${MODES[mode].opp}の武将です。タブを切り替えて読み込み直してください`;
  /* 名前だけ合う武将が反対の部隊タイプにいる */
  const near = r.card.list.find(c => c.ns >= 0.85 && !ocrForMode(M.cards.get(c.id), mode));
  if (near)
    return `マスタに登録されていない武将か、${MODES[mode].opp}の武将(${M.cards.get(near.id)?.name})のようです${what ? `(読み取った${what})` : ''}`;
  return `マスタに登録されていない武将のようです${what ? `(読み取った${what})` : ''}`;
}
/* 今の部隊タイプの候補から、最初に入れるものを決める */
function ocrMakePick() {
  ocr.pickMode = mode;
  /* 同じ名前の武将は1部隊に1人だけ。自信の高い枠から順に決め、使った名前の武将は飛ばす。
     名前も固有スキルも近くない武将は、マスタに登録されていないとみなして入れない */
  const cardOf = [],
    usedName = new Set();
  ocr.notes = [];
  ocr.res
    .map((r, i) => ({ i, list: ocrList(r.card, 'card') }))
    .sort((a, b) => (b.list[0]?.score ?? 0) - (a.list[0]?.score ?? 0))
    .forEach(({ i, list }) => {
      const c0 = list.find(c => !usedName.has(M.cards.get(c.id)?.name)) || list[0];
      const c = ocrCardOk(c0) ? c0 : null;
      cardOf[i] = c?.id || '';
      if (c) usedName.add(M.cards.get(c.id)?.name);
      else ocr.notes[i] = ocrUnknownNote(ocr.res[i]);
    });
  ocr.pick = ocr.res.map((r, i) =>
    Object.fromEntries(
      OCR_KEYS.map(([k]) => {
        const x = { ...r[k], list: ocrList(r[k], k) },
          /* いちばん近い候補を入れる(自信がなければ色を付けて知らせる) */
          id = k === 'card' ? cardOf[i] : x.list[0]?.id || '';
        const d = id && (k === 'card' ? cardV(M.cards.get(id)) : M.skills.get(id));
        const tr = !d
          ? 0
          : k === 'card'
            ? trEntry(d, x.tr)
              ? N(x.tr)
              : N(trsOf(d).at(-1)?.tr)
            : fitTr(d, x.tr);
        return [k, { id, tr }];
      }),
    ),
  );
}
function ocrApply() {
  if (!form || !ocr.pick) return;
  ocr.pick.forEach((p, i) => {
    const s = form.slots[i];
    if (!s) return;
    /* 武将が見つからなかった枠は空にする */
    s.card = p.card.id;
    s.tr = p.card.id ? p.card.tr : 0;
    for (const k of ['s1', 's2', 'lim'])
      s[k] = p.card.id && p[k].id ? { id: p[k].id, tr: p[k].tr } : { id: '', tr: 0 };
  });
  renderCalc();
  ocr.msg = '部隊に反映しました。兵種を確認してください';
  renderOcr();
}
$('ocrBtn').addEventListener('click', () => {
  ocr.open = !ocr.open;
  if (!ocr.busy) ocr.msg = '';
  renderOcr();
});
$('ocrpanel').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'ocrFile') return ocrRun(t.files?.[0]);
  const i = t.dataset.ocrI,
    k = t.dataset.ocrK;
  if (i == null || !k) return;
  const p = ocr.pick[N(i)][k];
  if (t.dataset.ocrTr) p.tr = N(t.value);
  else {
    p.id = t.value;
    const d = p.id && (k === 'card' ? cardV(M.cards.get(p.id)) : M.skills.get(p.id));
    p.tr = !d ? 0 : k === 'card' ? (trEntry(d, p.tr) ? p.tr : N(trsOf(d).at(-1)?.tr)) : fitTr(d, p.tr);
  }
  p.touched = true;
  if (k === 'card' && ocr.notes) ocr.notes[N(i)] = '';
  renderOcr();
});
$('ocrpanel').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'ocrApply') return ocrApply();
  if (b.id === 'ocrAgain') {
    ocr.res = ocr.pick = null;
    ocr.msg = '';
  } else if (b.id === 'ocrClose') ocr.open = false;
  renderOcr();
});
/* パネルを開いているときは、貼り付けた画像を読む */
document.addEventListener('paste', e => {
  if (!ocr.open || ocr.busy) return;
  const f = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'))?.getAsFile();
  if (f) {
    e.preventDefault();
    ocrRun(f);
  }
});
/* 攻撃部隊・防御部隊のタブを切り替えたら、読み取り結果をその部隊タイプで出し直す */
document.addEventListener('click', e => {
  if (ocr.open && e.target.closest('[data-mode]')) setTimeout(renderOcr);
});
