// ブロックごとの誤り訂正: 16bit の指紋 + 8bit のパリティ = (24,16) Hsiao 符号。
// 1bit 誤りを訂正し、2bit 誤りを検出する。
export const NF = 16; // 指紋ビット数
export const NPAR = 8; // パリティビット数
export const NCODE = NF + NPAR;

// 重み3の8bit値を16個。(奇重みの列なので、2bit誤りがシンドロームで区別できる)
const COLS: number[] = (() => {
  const c: number[] = [];
  for (let v = 0; v < 256 && c.length < NF; v++) {
    let w = 0;
    for (let b = 0; b < 8; b++) w += (v >> b) & 1;
    if (w === 3) c.push(v);
  }
  return c;
})();

export function parityOf(fp: number): number {
  let p = 0;
  for (let i = 0; i < NF; i++) if ((fp >> i) & 1) p ^= COLS[i];
  return p;
}

export type EccStatus = 0 | 1 | 2; // 0=誤りなし 1=1bit訂正 2=訂正不能

/** 受信した 24bit(fp 16 + parity 8)から指紋を復元する。 */
export function decodeBlock(fpBits: number, parBits: number): { fp: number; status: EccStatus } {
  const s = parityOf(fpBits) ^ parBits;
  if (s === 0) return { fp: fpBits, status: 0 };
  let w = 0;
  for (let b = 0; b < 8; b++) w += (s >> b) & 1;
  if (w === 1) return { fp: fpBits, status: 1 }; // パリティ側の1bit誤り
  const i = COLS.indexOf(s);
  if (i >= 0) return { fp: fpBits ^ (1 << i), status: 1 };
  return { fp: fpBits, status: 2 };
}
