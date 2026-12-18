/** Opsi fee tambahan (mis. tier No-minimum vs Micro); fee teks bebas, fee PIC/MG cuma di grup PIC */
export interface FeeOption { label?: string; fee?: string; picFee?: number; mgFee?: number }

/** Data campaign yang dipakai menyusun Broadcast Campaign (format WA listing Azera). */
export interface BroadcastInput {
  name: string;
  type?: 'online' | 'offline';
  eventDetails?: { location?: string; date?: string; timeWindow?: string };
  fee?: { creatorFee?: number; picFee?: number; mgFee?: number };
  feeNote?: string;
  feeOptions?: FeeOption[];
  benefits?: string[];
  requirements?: string[];
  deliverables?: string[];
  infoLink?: string;
}

const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
/** 7500 → "7,5k" (gaya penulisan fee pic/mg di broadcast klien) */
const k = (n: number) => `${(n / 1000).toLocaleString('id-ID')}k`;
/** Baris yang diawali huruf/angka diberi "- ", baris yang sudah diawali emoji/simbol dibiarkan */
const list = (xs: string[] = []) =>
  xs.map((x) => x.trim()).filter(Boolean).map((x) => (/^[\p{L}\p{N}]/u.test(x) ? `- ${x}` : x)).join('\n');

/** Tanggal visit: teks bebas, atau tanggal ISO dari campaign lama (dulu date picker) */
export function visitDateText(d?: string): string {
  if (!d) return '';
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return d;
  return new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

export function buildBroadcast(c: BroadcastInput, applyUrl: string): string {
  const sections: string[] = [`*${c.name} | AZERA* ✨`];

  const ev = c.eventDetails;
  const when = visitDateText(ev?.date);
  const info = [ev?.location && `📍 ${ev.location}`, when && `📅 ${when}`, ev?.timeWindow && `🕓 ${ev.timeWindow}`].filter(Boolean);
  if (info.length) sections.push(info.join('\n'));

  const opts = (c.feeOptions || []).filter((o) => o.label?.trim() || o.fee?.trim());
  const fee = c.fee?.creatorFee ? `💰 Fee ${rp(c.fee.creatorFee)}${c.feeNote ? ` (${c.feeNote})` : ''}` : '';
  const optLines = opts.map((o) => `💰 ${[o.label?.trim(), o.fee?.trim()].filter(Boolean).join(': ')}`);
  const benefit = [fee, ...optLines, list(c.benefits)].filter(Boolean).join('\n');
  if (benefit) sections.push(`*Benefit:*\n${benefit}`);

  // Fee PIC/MG per opsi, tiap baris diawali "fee pic"/"mg" supaya dibuang otomatis di grup creator & halaman apply
  const picMg = (pic?: number, mg?: number, of?: string) => {
    const xs = [pic && `fee pic ${k(pic)}`, mg && `mg ${k(mg)}`].filter(Boolean);
    return xs.length ? `_${xs.join(', ')}${opts.length && of ? ` (${of})` : ''}_` : '';
  };
  const picMgLines = [picMg(c.fee?.picFee, c.fee?.mgFee, c.feeNote || (c.fee?.creatorFee ? rp(c.fee.creatorFee) : '')),
    ...opts.map((o) => picMg(o.picFee, o.mgFee, o.label?.trim() || o.fee?.trim()))].filter(Boolean);
  if (picMgLines.length) sections.push(picMgLines.join('\n'));

  if (list(c.requirements)) sections.push(`*Syarat:*\n${list(c.requirements)}`);
  if (list(c.deliverables)) sections.push(`*SOW:*\n${list(c.deliverables)}`);
  if (c.infoLink?.trim()) sections.push(`*Info:*\n${c.infoLink.trim()}`);
  sections.push(`*Daftar:*\n${applyUrl}`);
  sections.push('PIC: AZERA\nHandle by+WA:');

  return sections.join('\n\n');
}
