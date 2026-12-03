/** Fungsi rumus untuk saran saat mengetik di sel. Harus sama dengan FUNCTIONS di server (lib/formula.ts). */
export interface FormulaFn { name: string; args: string[]; desc: string }

export const FORMULA_FUNCTIONS: FormulaFn[] = [
  { name: 'SUM', args: ['nilai1', '[nilai2, …]'], desc: 'Jumlah angka / rentang' },
  { name: 'AVERAGE', args: ['nilai1', '[nilai2, …]'], desc: 'Rata-rata angka' },
  { name: 'MIN', args: ['nilai1', '[nilai2, …]'], desc: 'Angka terkecil' },
  { name: 'MAX', args: ['nilai1', '[nilai2, …]'], desc: 'Angka terbesar' },
  { name: 'COUNT', args: ['nilai1', '[nilai2, …]'], desc: 'Banyaknya sel berisi angka' },
  { name: 'COUNTA', args: ['nilai1', '[nilai2, …]'], desc: 'Banyaknya sel tidak kosong' },
  { name: 'COUNTBLANK', args: ['rentang'], desc: 'Banyaknya sel kosong' },
  { name: 'COUNTIF', args: ['rentang', 'kriteria'], desc: 'Hitung sel yang memenuhi kriteria, mis. ">10000" atau "done"' },
  { name: 'SUMIF', args: ['rentang', 'kriteria', '[rentang_jumlah]'], desc: 'Jumlahkan yang memenuhi kriteria' },
  { name: 'AVERAGEIF', args: ['rentang', 'kriteria', '[rentang_rata]'], desc: 'Rata-rata yang memenuhi kriteria' },
  { name: 'IF', args: ['kondisi', 'jika_benar', '[jika_salah]'], desc: 'Pilih nilai berdasarkan kondisi' },
  { name: 'IFERROR', args: ['nilai', '[jika_error]'], desc: 'Ganti hasil error dengan nilai lain' },
  { name: 'AND', args: ['kondisi1', '[kondisi2, …]'], desc: 'TRUE kalau semua kondisi benar' },
  { name: 'OR', args: ['kondisi1', '[kondisi2, …]'], desc: 'TRUE kalau salah satu kondisi benar' },
  { name: 'NOT', args: ['kondisi'], desc: 'Kebalikan TRUE/FALSE' },
  { name: 'ROUND', args: ['angka', '[digit]'], desc: 'Bulatkan' },
  { name: 'ROUNDUP', args: ['angka', '[digit]'], desc: 'Bulatkan ke atas' },
  { name: 'ROUNDDOWN', args: ['angka', '[digit]'], desc: 'Bulatkan ke bawah' },
  { name: 'ABS', args: ['angka'], desc: 'Nilai mutlak' },
  { name: 'CONCAT', args: ['teks1', '[teks2, …]'], desc: 'Gabung teks' },
  { name: 'CONCATENATE', args: ['teks1', '[teks2, …]'], desc: 'Gabung teks' },
  { name: 'LEN', args: ['teks'], desc: 'Panjang teks' },
  { name: 'UPPER', args: ['teks'], desc: 'Huruf besar semua' },
  { name: 'LOWER', args: ['teks'], desc: 'Huruf kecil semua' },
  { name: 'TRIM', args: ['teks'], desc: 'Hapus spasi berlebih' },
];

export const FORMULA_ERRORS: Record<string, string> = {
  '#DIV/0!': 'Dibagi nol (atau sel pembagi kosong)',
  '#NAME?': 'Nama fungsi tidak dikenal',
  '#VALUE!': 'Ada teks yang dipakai sebagai angka',
  '#REF!': 'Referensi sel tidak valid / rumus melingkar',
  '#ERROR!': 'Penulisan rumus salah',
  '#NUM!': 'Hasil angka tidak valid',
};

/** Fungsi yang sedang diketik di posisi kursor (mis. "=SU|" → "SU"), untuk daftar saran */
export function typingFunction(text: string, caret: number): string | null {
  const m = text.slice(0, caret).match(/(^=|[=(,;+\-*/^&<>\s])([A-Za-z]+)$/);
  return m ? m[2] : null;
}

/** Fungsi & argumen yang sedang diisi di posisi kursor (mis. "=SUM(B2, |" → SUM, argumen ke-2) */
export function activeCall(text: string, caret: number): { fn: FormulaFn; arg: number } | null {
  const stack: { name: string; arg: number }[] = [];
  let inStr = false;
  const src = text.slice(0, caret);
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') inStr = !inStr;
    if (inStr) continue;
    if (ch === '(') stack.push({ name: (src.slice(0, i).match(/([A-Za-z]+)$/)?.[1] ?? '').toUpperCase(), arg: 0 });
    else if (ch === ')') stack.pop();
    else if ((ch === ',' || ch === ';') && stack.length) stack[stack.length - 1].arg++;
  }
  const top = stack[stack.length - 1];
  const fn = top && FORMULA_FUNCTIONS.find((f) => f.name === top.name);
  return fn ? { fn, arg: top.arg } : null;
}

/** Sel yang dirujuk rumus, sebagai "kolomIndex:nomorBaris" (A2 → "0:2"), untuk highlight */
export function referencedCells(formula: string, maxRow: number): Set<string> {
  const out = new Set<string>();
  const idx = (l: string) => [...l.toUpperCase()].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
  // Teks dalam tanda kutip bukan referensi
  const src = formula.replace(/"[^"]*"/g, '""');
  for (const m of src.matchAll(/(?<![A-Za-z0-9_])\$?([A-Z]{1,3})\$?(\d{1,6})?(?::\$?([A-Z]{1,3})\$?(\d{1,6})?)?(?![A-Za-z0-9_(])/gi)) {
    const [, c1, r1, c2, r2] = m;
    if (!r1 && !c2) continue; // kata biasa, bukan referensi
    const ca = idx(c1), cb = idx(c2 ?? c1);
    const ra = r1 ? Number(r1) : 2, rb = c2 ? (r2 ? Number(r2) : maxRow) : ra;
    if ((Math.abs(rb - ra) + 1) * (Math.abs(cb - ca) + 1) > 5000) continue;
    for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r++) for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c++) out.add(`${c}:${r}`);
  }
  return out;
}
