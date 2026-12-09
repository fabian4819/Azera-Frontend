import { useState } from 'react';
import { Columns3, Plus, Trash2 } from 'lucide-react';
import api from '../../lib/api';

export interface ClientColumn { id?: string; label: string; tab: 'listing' | 'tracker' }

const font = 'var(--font-display)';
const input: React.CSSProperties = {
  height: '36px', padding: '0 10px', borderRadius: '8px', border: '1.5px solid #e1e0ff', background: '#fff',
  color: '#191c20', fontSize: '0.82rem', fontFamily: font, boxSizing: 'border-box', minWidth: 0,
};
const btn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', height: '36px', padding: '0 14px',
  borderRadius: '8px', border: '1.5px solid #e1e0ff', background: '#fff', color: '#464652', fontFamily: font,
  fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0,
};

/**
 * Kolom bebas yang DIISI CLIENT (teks), per creator. Muncul di ujung kanan tab Listing / Campaign Tracker,
 * di Google Sheet client maupun dashboard client, dan tersimpan di platform (tidak hilang saat sheet sync).
 * Menghapus kolom cuma menyembunyikannya; isi lama tetap tersimpan di data creator.
 */
export default function ClientColumnsCard({ campaignId, initial, onSaved }: {
  campaignId: string;
  initial: ClientColumn[];
  onSaved: (campaign: { clientColumns?: ClientColumn[] }) => void;
}) {
  const [cols, setCols] = useState<ClientColumn[]>(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const dirty = JSON.stringify(cols) !== JSON.stringify(initial);

  const update = (i: number, patch: Partial<ClientColumn>) => setCols((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await api.patch(`/admin/campaigns/${campaignId}`, { clientColumns: cols.filter((c) => c.label.trim()) });
      setCols(res.data.clientColumns ?? []);
      onSaved(res.data);
      setMessage('Tersimpan. Sheet client ikut ter-update dalam beberapa detik.');
    } catch (err: unknown) {
      setMessage((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan kolom.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ background: '#fff', borderRadius: '16px', border: '1.5px solid #f0effa', padding: '18px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
        <Columns3 size={18} color="#6728e4" />
        <p style={{ fontFamily: font, fontWeight: 700, fontSize: '0.95rem', color: '#191c20', margin: 0 }}>Kolom Isian Client</p>
      </div>
      <p style={{ fontSize: '0.78rem', color: '#777683', lineHeight: 1.5, margin: '0 0 12px' }}>
        Kolom bebas yang diisi client sendiri per creator, di Google Sheet client maupun dashboard client. Isinya tersimpan di platform, jadi tidak hilang waktu sheet sync.
      </p>

      {cols.map((c, i) => (
        <div key={c.id ?? `new-${i}`} style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
          <input value={c.label} maxLength={60} placeholder="Nama kolom, mis. Prioritas" aria-label="Nama kolom"
            onChange={(e) => update(i, { label: e.target.value })} style={{ ...input, flex: '1 1 180px' }} />
          <select value={c.tab} aria-label="Tab" onChange={(e) => update(i, { tab: e.target.value as ClientColumn['tab'] })} style={{ ...input, flex: '0 0 170px' }}>
            <option value="listing">Tab Listing</option>
            <option value="tracker">Tab Campaign Tracker</option>
          </select>
          <button type="button" aria-label={`Hapus kolom ${c.label}`} onClick={() => setCols((cs) => cs.filter((_, k) => k !== i))} style={{ ...btn, color: '#ba1a1a', padding: '0 10px' }}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" onClick={() => setCols((cs) => [...cs, { label: '', tab: 'listing' }])} disabled={cols.length >= 20} style={btn}>
          <Plus size={15} /> Tambah kolom
        </button>
        <button type="button" onClick={() => void save()} disabled={!dirty || saving}
          style={{ ...btn, background: '#6728e4', color: 'white', border: 'none', opacity: !dirty || saving ? 0.5 : 1 }}>
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
        {message && <span style={{ fontSize: '0.76rem', color: '#777683' }}>{message}</span>}
      </div>
    </div>
  );
}
