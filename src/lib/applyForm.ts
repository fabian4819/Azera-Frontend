/** Dipakai bareng builder form (admin) & form Apply publik supaya urutan + tampilan field sama persis. */

export const PLATFORM_LABELS: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', threads: 'Threads', x: 'X' };
// TikTok & Threads wajib "@" di URL profil, sama seperti KOLRegister
export const PLATFORM_PREFIX: Record<string, string> = { instagram: 'instagram.com/', tiktok: 'tiktok.com/@', threads: 'threads.com/@', x: 'x.com/' };

/** Key tiap field di form Apply, urutan default. Custom field pakai id-nya sendiri. */
export const defaultApplyKeys = (o: { askDomicile: boolean; platforms: string[]; customIds: string[]; age?: boolean; gender?: boolean }) => [
  'name', 'phone', 'email', 'niches',
  ...(o.askDomicile ? ['domicile'] : []),
  ...(o.age ? ['age'] : []),
  ...(o.gender ? ['gender'] : []),
  ...o.platforms.map((p) => `social:${p}`),
  'pic', 'handleBy',
  ...o.customIds,
];

/** Urutan tersimpan diterapkan ke key yang ada sekarang; key baru (belum ada di urutan) disisipkan
 * setelah tetangganya di urutan default, key yang sudah tidak ada dibuang. */
export function applyOrder(order: string[] | undefined, keys: string[]): string[] {
  if (!order?.length) return keys;
  const out = order.filter((k, i) => keys.includes(k) && order.indexOf(k) === i);
  keys.forEach((k, i) => {
    if (out.includes(k)) return;
    const prev = keys.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
  });
  return out;
}

/** Pertanyaan "Konfirmasi talent" selalu paling bawah (tepat di atas tombol Daftar), apa pun urutan drag admin */
export const isTalentConfirm = (f: { id: string; label?: string }) => f.id === 'talent-confirm' || /konfirmasi talent/i.test(f.label || '');
export const talentConfirmLast = (keys: string[], fields: { id: string; label?: string }[]) => {
  const last = new Set(fields.filter(isTalentConfirm).map((f) => f.id));
  return [...keys.filter((k) => !last.has(k)), ...keys.filter((k) => last.has(k))];
};

/** Link apply pendek /apply/<kode>, kode = 6 hex terakhir applySlug (server terima slug lengkap maupun kode). */
export const shortApplyCode = (applySlug: string) => applySlug.split('-').pop() || applySlug;

/** Id tetap pertanyaan Usia / Gender (tombol cepat di builder); jawaban lama Application.age/gender ikut tampil di kolomnya */
export const AGE_FIELD_ID = 'age_q';
export const GENDER_FIELD_ID = 'gender_q';
