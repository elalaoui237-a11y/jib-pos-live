/* Jib — barcode reading that does not depend on the phone.
   Chrome's BarcodeDetector is missing on plenty of Android phones and on every
   iPhone, so the till falls back to this: a small EAN-13 / EAN-8 / UPC-A reader
   that works on raw camera frames. */

const L = { '0001101': 0, '0011001': 1, '0010011': 2, '0111101': 3, '0100011': 4, '0110001': 5, '0101111': 6, '0111011': 7, '0110111': 8, '0001011': 9 };
const G = { '0100111': 0, '0110011': 1, '0011011': 2, '0100001': 3, '0011101': 4, '0111001': 5, '0000101': 6, '0010001': 7, '0001001': 8, '0010111': 9 };
const R = { '1110010': 0, '1100110': 1, '1101100': 2, '1000010': 3, '1011100': 4, '1001110': 5, '1010000': 6, '1000100': 7, '1001000': 8, '1110100': 9 };
const PARITY = { LLLLLL: 0, LLGLGG: 1, LLGGLG: 2, LLGGGL: 3, LGLLGG: 4, LGGLLG: 5, LGGGLL: 6, LGLGLG: 7, LGLGGL: 8, LGGLGL: 9 };

const L8 = { '0001101': 0, '0011001': 1, '0010011': 2, '0111101': 3, '0100011': 4, '0110001': 5, '0101111': 6, '0111011': 7, '0110111': 8, '0001011': 9 };
const R8 = { '1110010': 0, '1100110': 1, '1101100': 2, '1000010': 3, '1011100': 4, '1001110': 5, '1010000': 6, '1000100': 7, '1001000': 8, '1110100': 9 };

function checksumOk(code) {
  const digits = code.split('').map(Number);
  if (digits.some((d) => Number.isNaN(d))) return false;
  const body = digits.slice(0, -1);
  const check = digits[digits.length - 1];
  let sum = 0;
  for (let i = body.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += body[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

function rowToBits(gray, width, y) {
  const row = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const i = y * width + x;
    row[x] = (gray[i] + (x > 0 ? gray[i - 1] : gray[i]) + (x < width - 1 ? gray[i + 1] : gray[i])) / 3;
  }
  let min = 255;
  let max = 0;
  for (let x = 0; x < width; x++) {
    if (row[x] < min) min = row[x];
    if (row[x] > max) max = row[x];
  }
  if (max - min < 40) return null; // flat row, nothing to read
  const t = (min + max) / 2;
  const bits = new Uint8Array(width);
  for (let x = 0; x < width; x++) bits[x] = row[x] < t ? 1 : 0;
  return bits;
}

function extent(bits) {
  let first = -1;
  let last = -1;
  for (let x = 0; x < bits.length; x++) {
    if (bits[x]) { if (first < 0) first = x; last = x; }
  }
  if (first < 0) return null;
  return [first, last];
}

function sampleModules(bits, first, last, modules) {
  const total = last - first + 1;
  const module = total / modules;
  if (module < 0.7) return null;
  let out = '';
  for (let i = 0; i < modules; i++) {
    const start = Math.round(first + i * module);
    const end = Math.round(first + (i + 1) * module);
    let dark = 0;
    let n = 0;
    for (let x = start; x < end && x < bits.length; x++) { dark += bits[x]; n++; }
    if (!n) return null;
    out += dark * 2 > n ? '1' : '0';
  }
  return out;
}

function decodeEan13(bits) {
  const ex = extent(bits);
  if (!ex) return null;
  const [first, last] = ex;
  const mods = sampleModules(bits, first, last, 95);
  if (!mods) return null;
  if (mods.slice(0, 3) !== '101' || mods.slice(45, 50) !== '01010' || mods.slice(92, 95) !== '101') return null;
  let parity = '';
  const digits = [];
  for (let i = 0; i < 6; i++) {
    const chunk = mods.slice(3 + i * 7, 10 + i * 7);
    if (chunk in L) { digits.push(L[chunk]); parity += 'L'; }
    else if (chunk in G) { digits.push(G[chunk]); parity += 'G'; }
    else return null;
  }
  for (let i = 0; i < 6; i++) {
    const chunk = mods.slice(50 + i * 7, 57 + i * 7);
    if (!(chunk in R)) return null;
    digits.push(R[chunk]);
  }
  if (!(parity in PARITY)) return null;
  const code = String(PARITY[parity]) + digits.join('');
  return checksumOk(code) ? code : null;
}

function decodeEan8(bits) {
  const ex = extent(bits);
  if (!ex) return null;
  const [first, last] = ex;
  const mods = sampleModules(bits, first, last, 67);
  if (!mods) return null;
  if (mods.slice(0, 3) !== '101' || mods.slice(31, 36) !== '01010' || mods.slice(64, 67) !== '101') return null;
  const digits = [];
  for (let i = 0; i < 4; i++) {
    const chunk = mods.slice(3 + i * 7, 10 + i * 7);
    if (!(chunk in L8)) return null;
    digits.push(L8[chunk]);
  }
  for (let i = 0; i < 4; i++) {
    const chunk = mods.slice(36 + i * 7, 43 + i * 7);
    if (!(chunk in R8)) return null;
    digits.push(R8[chunk]);
  }
  const code = digits.join('');
  return checksumOk(code) ? code : null;
}

/* Try every few scanlines; return the most frequently read valid code. */
export function decodeGrayFrame(gray, width, height) {
  const votes = new Map();
  const rows = [];
  const step = Math.max(4, Math.floor(height / 24));
  for (let y = Math.floor(height * 0.2); y < height * 0.8; y += step) rows.push(y);
  for (const y of rows) {
    const bits = rowToBits(gray, width, y);
    if (!bits) continue;
    const code = decodeEan13(bits) || decodeEan8(bits);
    if (code) votes.set(code, (votes.get(code) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [code, count] of votes) {
    if (count > bestCount) { best = code; bestCount = count; }
  }
  return bestCount >= 1 ? best : null;
}

/* Read a video frame: whole frame first, then a zoomed centre crop, which is
   what actually works when the phone is held a little too far from the pack. */
export function decodeVideoFrame(video, canvas, ctx) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const passes = [
    { sx: 0, sy: 0, sw: vw, sh: vh, out: Math.min(1100, vw) },
    { sx: Math.round(vw * 0.15), sy: Math.round(vh * 0.28), sw: Math.round(vw * 0.7), sh: Math.round(vh * 0.44), out: 900 },
    { sx: Math.round(vw * 0.3), sy: Math.round(vh * 0.36), sw: Math.round(vw * 0.4), sh: Math.round(vh * 0.28), out: 900 }
  ];

  for (const pass of passes) {
    const w = pass.out;
    const h = Math.max(24, Math.round(pass.sh * (w / pass.sw)));
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(video, pass.sx, pass.sy, pass.sw, pass.sh, 0, 0, w, h);
    let data;
    try { data = ctx.getImageData(0, 0, w, h).data; } catch (e) { continue; }
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = (data[i] * 77 + data[i + 1] * 151 + data[i + 2] * 28) >> 8;
    }
    const code = decodeGrayFrame(gray, w, h);
    if (code) return code;
  }
  return null;
}
