import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import api from '../../lib/api';

const f = "var(--font-display)";
const cardStyle: React.CSSProperties = {
  background: 'white', borderRadius: '16px', padding: '18px 22px', border: '1px solid #e1e0ff',
  boxShadow: '0 2px 12px rgba(107,46,232,0.05)', marginBottom: '12px',
};

interface Member { id: string; label: string; number: string }
interface Group { jid: string; name: string; members: Member[]; tagBot: string | null }
const errorOf = (err: unknown, fallback: string) => (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
const memberText = (m: Member) => `${m.label}${m.number ? ` (+${m.number})` : ''}`;

/** Menu WhatsApp Tagging Bot: grup yang diikuti nomor platform yang tersambung + pilih nomor yang menjalankan !tagall/!tag. */
export default function TagBot() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    api.get('/admin/tag-bot')
      .then((res) => setGroups(res.data))
      .catch((err) => setError(errorOf(err, 'Data gagal dimuat.')));
  }, []);

  const setTagBot = async (jid: string, botId: string) => {
    setError(''); setSaving(jid);
    try {
      const res = await api.put(`/admin/tag-bot/${encodeURIComponent(jid)}`, { botId });
      setGroups((gs) => gs && gs.map((g) => (g.jid === jid ? { ...g, tagBot: res.data.tagBot } : g)));
    } catch (err) {
      setError(errorOf(err, 'Gagal menyimpan.'));
    } finally {
      setSaving('');
    }
  };

  return (
    <div>
      <div style={{ ...cardStyle, background: '#f8f7ff' }}>
        <p style={{ fontFamily: f, fontSize: '0.84rem', color: '#464652', lineHeight: 1.6 }}>
          Semua grup WA yang diikuti nomor platform yang sedang tersambung. Pilih nomor yang menjalankan bot tag
          (<strong>!tagall</strong>, <strong>!tag</strong>, <strong>!info</strong>) di tiap grup. Defaultnya <strong>tidak ada</strong>: bot tag tidak jalan
          sampai nomornya dipilih.
        </p>
      </div>
      <input
        value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama grup…" aria-label="Cari nama grup"
        style={{ width: '100%', maxWidth: '360px', padding: '9px 12px', borderRadius: '10px', border: '1px solid #e1e0ff', fontFamily: f, fontSize: '0.84rem', marginBottom: '12px' }}
      />
      {error && <p style={{ color: '#ba1a1a', fontFamily: f, fontSize: '0.85rem', marginBottom: '10px' }}>{error}</p>}
      {!groups && !error && <p style={{ fontFamily: f, color: '#777683' }}>Memuat…</p>}
      {groups?.length === 0 && <p style={{ fontFamily: f, color: '#777683' }}>Belum ada grup yang diikuti nomor platform yang tersambung.</p>}
      {groups?.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase())).map((g) => {
        const active = g.members.find((m) => m.id === g.tagBot);
        return (
          <div key={g.jid} style={{ ...cardStyle, display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: '2 1 260px', minWidth: 0 }}>
              <p style={{ fontFamily: f, fontWeight: 700, fontSize: '0.98rem' }}>{g.name || 'Grup tanpa nama'}</p>
              <p style={{ fontFamily: f, fontSize: '0.8rem', color: '#464652', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={14} color="#6728e4" /> Nomor platform di grup ini:
              </p>
              <ul style={{ margin: '4px 0 0 20px', fontFamily: f, fontSize: '0.82rem', color: '#1b1b24' }}>
                {g.members.map((m) => <li key={m.id}>{memberText(m)}</li>)}
              </ul>
            </div>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <label style={{ fontFamily: f, fontSize: '0.78rem', fontWeight: 700, color: '#464652', display: 'block', marginBottom: '6px' }} htmlFor={`tag-${g.jid}`}>
                Bot tag pakai nomor
              </label>
              <select
                id={`tag-${g.jid}`}
                value={active ? g.tagBot! : ''}
                disabled={saving === g.jid}
                onChange={(e) => void setTagBot(g.jid, e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid #e1e0ff', fontFamily: f, fontSize: '0.84rem', background: 'white', cursor: 'pointer' }}
              >
                <option value="">Tidak ada (bot tag mati)</option>
                {g.members.map((m) => <option key={m.id} value={m.id}>{memberText(m)}</option>)}
              </select>
              {g.tagBot && !active && (
                <p style={{ fontFamily: f, fontSize: '0.75rem', color: '#ba1a1a', marginTop: '6px' }}>Nomor terpilih sedang tidak tersambung / tidak ada di grup.</p>
              )}
              <p style={{ fontFamily: f, fontSize: '0.75rem', color: active ? '#065F46' : '#8a8a99', marginTop: '6px' }}>
                {active ? `Aktif di ${memberText(active)}` : 'Bot tag tidak aktif di grup ini'}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
