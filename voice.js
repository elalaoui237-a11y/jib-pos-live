/* Jib — voice ticket. Turns a spoken Darija sale into cart lines.

   The recognition itself is done by the browser (Web Speech). Everything this
   file does is the part that matters in a shop: it reads the quantities the way
   Moroccans say them (جوج، تلاتة، نص، ربع، كيلو، غرام) and it looks the words up
   in the shop's own catalogue, so a misheard word can never silently become a
   sale: the shopkeeper always sees what was understood before it is added. */

/* ---------- normalisation ---------- */
const AR_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(AR_DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s.,]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function latinNorm(s) {
  return norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/* ---------- numbers, units, filler ---------- */
const NUMBERS = {
  'واحد': 1, 'واحده': 1, 'وحده': 1, 'وحدة': 1,
  'جوج': 2, 'زوج': 2, 'جوز': 2, 'تنين': 2, 'ثنين': 2, 'اثنين': 2,
  'تلاته': 3, 'ثلاثه': 3, 'تلاتة': 3, 'ثلاثة': 3, 'تلتة': 3,
  'ربعه': 4, 'اربعه': 4, 'ربعة': 4, 'أربعة': 4,
  'خمسه': 5, 'خمسة': 5,
  'سته': 6, 'ستة': 6,
  'سبعه': 7, 'سبعة': 7,
  'تمنيه': 8, 'ثمانيه': 8, 'تمنية': 8, 'ثمانية': 8,
  'تسعه': 9, 'تسعة': 9,
  'عشره': 10, 'عشرة': 10,
  'حداش': 11, 'احدا عشر': 11,
  'دزينه': 12, 'دزينة': 12, 'طزينة': 12, 'طزينه': 12,
  'عشرين': 20, 'خمسين': 50, 'ميه': 100, 'مائة': 100
};

/* fractional words: stand alone or in front of a unit */
const FRACTIONS = { 'نص': 0.5, 'نصف': 0.5, 'ربع': 0.25 };

/* unit words: they describe how much, not what */
const UNITS = {
  'كيلو': 'kg', 'كيلوغرام': 'kg', 'كيلوغرام': 'kg', 'كغ': 'kg', 'كلغ': 'kg',
  'غرام': 'g', 'غرامات': 'g', 'جرام': 'g', 'غ': 'g',
  'ليتر': 'l', 'لتر': 'l', 'ل': 'l',
  'علبه': 'pc', 'علبة': 'pc', 'قنينه': 'pc', 'قنينة': 'pc', 'سلعه': 'pc', 'سلعة': 'pc',
  'باكي': 'pc', 'باكية': 'pc', 'كيس': 'pc', 'كيسان': 'pc'
};


/* Darija shop words -> the words the catalogue actually uses (French/Latin),
   because the same product is filed under "Beurre" and not "زبدة". */
const SYNONYMS = {
  'زيت': ['huile', 'oil'], 'زبده': ['beurre', 'butter'], 'زبدة': ['beurre', 'butter'],
  'خبز': ['pain', 'bread'], 'بيض': ['oeuf', 'egg'], 'حليب': ['lait', 'milk'],
  'سكر': ['sucre', 'sugar'], 'ماء': ['eau', 'water'], 'دقيق': ['farine', 'flour'],
  'طحين': ['farine', 'flour'], 'شاي': ['the', 'tea'], 'قهوه': ['cafe', 'coffee'],
  'قهوة': ['cafe', 'coffee'], 'ارز': ['riz', 'rice'], 'ملح': ['sel', 'salt'],
  'ياغورت': ['yaourt', 'yogurt', 'yoghurt'], 'جبن': ['fromage', 'cheese'],
  'بسكويت': ['biscuit'], 'شوكولا': ['chocolat', 'chocolate'], 'شكلاط': ['chocolat', 'chocolate'],
  'عصير': ['jus', 'juice'], 'كوكا': ['coca'], 'كولا': ['cola'], 'مكرونه': ['pate', 'pasta'],
  'تون': ['thon', 'tuna'], 'زيتون': ['olive'], 'عسل': ['miel', 'honey'],
  'سردين': ['sardine'], 'عدس': ['lentille'], 'حمص': ['pois chiche'],
  'شامبو': ['shampooing', 'shampoo'], 'صابون': ['savon', 'soap'],
  'حفاضات': ['couche'], 'كاسكروت': ['kaskrot', 'pain de mie', 'toast'],
  'قنينه': ['bouteille'], 'قنينة': ['bouteille'], 'علبه': ['boite'], 'علبة': ['boite'],
  'معجون': ['concentre', 'puree'], 'طماطم': ['tomate'], 'مطيشه': ['tomate'],
  'فواكه': ['fruit'], 'خضر': ['legume'], 'لحم': ['viande'], 'دجاج': ['poulet'],
  'سمك': ['poisson'], 'حلوه': ['bonbon', 'confiserie'], 'علكه': ['chewing'],
  'ماء معدني': ['eau minerale'], 'مشروب': ['boisson']
};

const FILLER = new Set([
  'جيب', 'جيبلي', 'جيبي', 'ليا', 'لي', 'بغيت', 'بغيتي', 'عطيني', 'عطيني',
  'زيد', 'زيدي', 'دابا', 'من', 'فضلك', 'الله', 'يخليك', 'شحال', 'هذا', 'هاد',
  'واحد', 'شي', 'في', 'على', 'مع', 'و', 'او', 'ولا', 'بلا', 'حتى', 'غير',
  'بيع', 'بيعلي', 'حسب', 'سجل', 'دير', 'ديري', 'خدمه', 'خدمة', 'sale', 'sell',
  'add', 'give', 'me', 'please', 'et', 'avec', 'de', 'du', 'la', 'le', 'les', 'un', 'une'
]);

function wordNumber(w) {
  if (/^\d+(?:[.,]\d+)?$/.test(w)) return parseFloat(w.replace(',', '.'));
  const n = NUMBERS[w];
  return n === undefined ? null : n;
}


function hasWord(haystack, needle) {
  if (!needle || needle.length < 3) return false;
  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}])${esc}([^\\p{L}]|$)`, 'u').test(haystack);
}

/* ---------- fuzzy product matching ---------- */
function productWords(p) {
  const out = new Set();
  for (const f of [p.name, p.nameFr, p.brand]) {
    const v = latinNorm(f);
    if (v) out.add(v);
  }
  return [...out];
}

export function matchProduct(query, products) {
  const q = latinNorm(query);
  if (!q) return null;
  const qTokens = q.split(' ').filter((w) => w && !FILLER.has(w));
  if (!qTokens.length) return null;
  /* every spoken word, plus the words the catalogue is likely to file it under */
  const alts = qTokens.map((w) => [w, ...(SYNONYMS[w] || [])].filter((x) => x.length > 1));
  const flatAlts = alts.flat();
  let best = null;
  for (const p of products) {
    if (p.active === false) continue;
    const nameText = latinNorm([p.name, p.nameFr].filter(Boolean).join(' '));
    const brandText = latinNorm(p.brand || '');
    const catText = latinNorm(p.cat || '');
    let hitName = 0;
    let hitBrand = 0;
    for (const group of alts) {
      if (group.some((t) => hasWord(nameText, t))) hitName++;
      else if (group.some((t) => hasWord(brandText, t))) hitBrand++;
    }
    let score = 0;
    if (nameText === q) score = 1.5;
    else if (hitName) {
      score = 0.6 + 0.4 * (hitName / alts.length);
      if (flatAlts.some((t) => nameText.startsWith(t))) score += 0.05;
    } else if (hitBrand) score = 0.45 + 0.15 * (hitBrand / alts.length);
    else if (catText && flatAlts.some((t) => hasWord(catText, t))) score = 0.4;
    if (score <= 0) continue;
    if (!best || score > best.score + 1e-9) best = { product: p, score, words: nameText };
  }
  return best && best.score >= 0.55 ? best : null;
}

/* ---------- the sale utterance ---------- */
/* Splits on the ways people join items in speech, then reads the quantity and
   the product out of each piece. */
export function parseSale(text, products) {
  const raw = norm(text);
  /* "وحليب" -> "و حليب" so joined items still separate */
  const spaced = raw.split(' ').map((w) => {
    if (w.length < 3 || w[0] !== 'و') return w;
    const rest = w.slice(1);
    const restKnown = NUMBERS[rest] !== undefined || FRACTIONS[rest] !== undefined || UNITS[rest] !== undefined;
    if (restKnown) return 'و ' + rest;
    if (w.length > 3 && !NUMBERS[w] && !FRACTIONS[w] && !UNITS[w]) return 'و ' + rest;
    return w;
  }).join(' ');

  const chunks = spaced.split(/(?:\s+و\s+|\s+مع\s+|\s+زيد\s+|\s+بعد\s+)/).map((s) => s.trim()).filter(Boolean);
  const items = [];
  const unknown = [];

  for (const chunk of chunks) {
    const tokens = chunk.split(' ').filter(Boolean);
    let qty = null;
    let unit = null;
    const rest = [];
    for (let i = 0; i < tokens.length; i++) {
      const w = tokens[i];
      if (FILLER.has(w)) continue;
      const n = wordNumber(w);
      if (n !== null && qty === null) { qty = n; continue; }
      if (FRACTIONS[w] !== undefined && qty === null) {
        const frac = FRACTIONS[w];
        /* "نص كيلو" -> half a kilo; "ربع" alone -> a quarter */
        const nextUnit = UNITS[tokens[i + 1]];
        qty = nextUnit ? frac : frac;
        if (nextUnit) { unit = nextUnit; i++; }
        continue;
      }
      if (UNITS[w]) { unit = UNITS[w]; continue; }
      rest.push(w);
    }
    const query = rest.join(' ').trim();
    if (!query) {
      if (qty !== null) unknown.push(chunk);
      continue;
    }
    const hit = matchProduct(query, products);
    if (!hit) { unknown.push(chunk); continue; }
    /* a kilo/gram quantity on a product sold by the piece is still a quantity
       the shopkeeper can correct in the sheet; keep the number he said */
    items.push({
      productId: hit.product.id,
      product: hit.product,
      name: hit.product.nameFr && /[a-z]/i.test(hit.product.nameFr) ? hit.product.nameFr : hit.product.name,
      price: hit.product.price,
      cost: hit.product.cost || 0,
      qty: qty === null ? 1 : qty,
      unit,
      said: chunk,
      confidence: hit.score >= 0.9 ? 'high' : 'low'
    });
  }
  return { items, unknown, text: raw };
}

/* ---------- speech recognition ---------- */
export function recognitionAvailable() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createRecognizer({ lang = 'ar-MA', onPartial, onFinal, onError, onEnd } = {}) {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.onresult = (e) => {
    let interim = '';
    let finalText = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      const alt = res[0] ? res[0].transcript : '';
      if (res.isFinal) finalText += alt; else interim += alt;
    }
    if (interim && onPartial) onPartial(interim);
    if (finalText && onFinal) onFinal(finalText.trim());
  };
  rec.onerror = (e) => { if (onError) onError(e.error || 'error'); };
  rec.onend = () => { if (onEnd) onEnd(); };
  return rec;
}
