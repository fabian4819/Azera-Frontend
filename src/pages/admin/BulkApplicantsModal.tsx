import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import api from '../../lib/api';

const f = 'var(--font-display)';
type Field = 'name' | 'phone' | 'email' | 'instagram' | 'tiktok' | 'threads' | 'x' | 'handleBy' | '';
const FIELDS: { key: Field; label: string }[] = [
  { key: 'name', label: 'Nama' }, { key: 'phone', label: 'WhatsApp' }, { key: 'email', label: 'Email' },
  { key: 'instagram', label: 'Instagram' }, { key: 'tiktok', label: 'TikTok' }, { key: 'threads', label: 'Threads' },
  { key: 'x', label: 'X' }, { key: 'handleBy', label: 'Handle by' }, { key: '', label: 'Abaikan' },
];
// Tebak kolom dari judul (kalau baris pertama header) atau dari isinya
const HEADER_GUESS: [RegExp, Field][] = [
  [/whats ?app|^wa\b|no\.? ?(hp|wa|telp)|phone|nomor/i, 'phone'], [/e-?mail/i, 'email'], [/insta|^ig\b/i, 'instagram'],
  [/tik ?tok|^tt\b/i, 'tiktok'], [/threads/i, 'threads'], [/^x$|twitter/i, 'x'], [/handle/i, 'handleBy'], [/nama|name|creator|talent/i, 'name'],
];
const guessByHeader = (h: string): Field => HEADER_GUESS.find(([re]) => re.test(h.trim()))?.[1] ?? '';
const guessByValue = (v: string): Field => (/^\+?\d[\d\s-]{7,}$/.test(v.trim()) ? 'phone' : /@.+\./.test(v) ? 'email' : /tiktok\.com/i.test(v) ? 'tiktok' : /instagram\.com/i.test(v) ? 'instagram' : '');

/** Tambah banyak pendaftar dari paste spreadsheet (tab = kolom). Masuk Pendaftar sebagai pending. */
export default function BulkApplicantsModal({ campaignId, onClose, onDone }: { campaignId: string; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [mapping, setMapping] = useState<Field[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: { row: number; name: string; reason: string }[] } | null>(null);
  const [error, setError] = useState('');

  const parsed = useMemo(() => {
    const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
    const grid = lines.map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s*[,;]\s*/)));
    const width = Math.max(0, ...grid.map((r) => r.length));
    const headerGuess = grid[0]?.map(guessByHeader) ?? [];
    const hasHeader = headerGuess.filter(Boolean).length >= 2;
    const body = hasHeader ? grid.slice(1) : grid;
    const auto: Field[] = Array.from({ length: width }, (_, c) => {
      if (hasHeader) return headerGuess[c] ?? '';
      const byVal = body.map((r) => guessByValue(r[c] ?? '')).find(Boolean);
      return byVal ?? (c === 0 ? 'name' : '');
    });
    return { body, width, auto };
  }, [text]);
  const cols = mapping && mapping.length === parsed.width ? mapping : parsed.auto;
  const rows = parsed.body.map((r) => Object.fromEntries(cols.map((k, c) => [k, (r[c] ?? '').trim()]).filter(([k]) => k)) as Record<string, string>);
  const ready = cols.includes('name') && cols.includes('phone') && rows.length > 0;

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/admin/campaigns/${campaignId}/applicants/bulk`, { rows });
      setResult(res.data);
      onDone();
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menambahkan pendaftar.');
    } finally {
      setBusy(false);
    }
  };

  const cell: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid #eceaf5', fontSize: '0.75rem', whiteSpace: 'nowrap', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis' };
  return (
    <div role="dialog" aria-modal="true" aria-label="Tambah pendaftar dari paste" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(25,28,32,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'white', borderRadius: '16px', width: 'min(860px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: '20px', display: 'grid', gap: '14px', fontFamily: f }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <p style={{ flex: 1, fontWeight: 800, fontSize: '1rem', color: '#191c20' }}>Tambah pendaftar (paste dari Sheet)</p>
          <button type="button" onClick={onClose} aria-label="Tutup" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: '#5f6368' }}><X size={18} /></button>
        </div>
        {result ? (
          <div style={{ display: 'grid', gap: '10px' }}>
            <p style={{ fontSize: '0.9rem', color: '#146c2e', fontWeight: 700 }}>{result.created} pendaftar ditambahkan ke tab Pendaftar.</p>
            {result.skipped.length > 0 && (
              <div style={{ fontSize: '0.8rem', color: '#464652' }}>
                <p style={{ fontWeight: 700, marginBottom: '4px' }}>{result.skipped.length} baris dilewati:</p>
                <ul style={{ paddingLeft: '18px', display: 'grid', gap: '2px' }}>
                  {result.skipped.map((s) => <li key={s.row}>Baris {s.row}{s.name ? ` (${s.name})` : ''}: {s.reason}</li>)}
                </ul>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" onClick={onClose} className="btn-primary" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Selesai</button></div>
          </div>
        ) : (
          <>
            <p style={{ fontSize: '0.8rem', color: '#464652', lineHeight: 1.5 }}>
              Salin baris dari Google Sheet / Excel (boleh sekalian baris judulnya), lalu paste di bawah. Wajib ada kolom <b>Nama</b> dan <b>WhatsApp</b>.
              Pendaftar masuk sebagai <b>pending</b> dan tetap lewat kurasi; nomor WA yang sudah terdaftar di campaign ini dilewati.
            </p>
            <textarea value={text} onChange={(e) => { setText(e.target.value); setMapping(null); }} rows={6} autoFocus
              placeholder={'Nama\tWhatsApp\tEmail\tInstagram\tTikTok\nDiana Putri\t081234567890\tdiana@mail.com\t@diana\t@dianap'}
              style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1.5px solid #c7c8cf', fontSize: '0.8rem', fontFamily: 'ui-monospace, Menlo, monospace', resize: 'vertical' }} />
            {parsed.width > 0 && (
              <div style={{ border: '1px solid #e1e0ff', borderRadius: '10px', overflow: 'auto', maxHeight: '320px' }}>
                <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
                  <thead>
                    <tr>
                      {cols.map((k, c) => (
                        <th key={c} style={{ ...cell, background: '#f3f0ff', position: 'sticky', top: 0 }}>
                          <select value={k} onChange={(e) => { const next = [...cols]; next[c] = e.target.value as Field; setMapping(next); }} aria-label={`Kolom ${c + 1}`}
                            style={{ border: '1px solid #c9b6f7', borderRadius: '6px', fontSize: '0.75rem', padding: '3px 4px', background: 'white', fontWeight: 700 }}>
                            {FIELDS.map((o) => <option key={o.key || 'skip'} value={o.key}>{o.label}</option>)}
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.body.slice(0, 8).map((r, i) => (
                      <tr key={i}>{cols.map((k, c) => <td key={c} style={{ ...cell, color: k ? '#191c20' : '#b0afba' }}>{r[c] ?? ''}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
                {parsed.body.length > 8 && <p style={{ ...cell, color: '#777683' }}>… dan {parsed.body.length - 8} baris lagi</p>}
              </div>
            )}
            {parsed.width > 0 && !ready && <p role="alert" style={{ fontSize: '0.78rem', color: '#ba1a1a' }}>Tentukan kolom mana yang Nama dan mana yang WhatsApp lewat pilihan di judul tabel.</p>}
            {error && <p role="alert" style={{ fontSize: '0.8rem', color: '#ba1a1a' }}>{error}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={onClose} style={{ padding: '9px 18px', borderRadius: '999px', border: '1.5px solid #c7c8cf', background: 'white', cursor: 'pointer', fontFamily: f, fontWeight: 700, fontSize: '0.82rem' }}>Batal</button>
              <button type="button" onClick={() => void submit()} disabled={!ready || busy} className="btn-primary" style={{ padding: '9px 18px', fontSize: '0.82rem', opacity: !ready || busy ? 0.5 : 1 }}>
                {busy ? 'Menambahkan…' : `Tambahkan ${rows.length} pendaftar`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
