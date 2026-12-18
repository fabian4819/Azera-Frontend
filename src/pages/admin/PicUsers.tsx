import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import api from '../../lib/api';
import SheetGrid from '../../components/SheetGrid';

interface PicCampaignRef { _id: string; name: string }
interface PicUserItem {
  _id: string; kind?: 'pic' | 'management'; name: string; email: string; phone: string;
  city?: string; ownerName?: string; position?: string; backupPhone?: string; socialMedia?: string; portfolio?: string; ktpUrl?: string;
  campaignIds: PicCampaignRef[]; createdAt: string;
}

// Tabel ala Sheets (cari, filter & urut per kolom, bekukan, sembunyikan kolom). WhatsApp & link jadi klik-able otomatis.
const HEADERS = ['Management/Agency', 'Kota', 'PIC', 'Jabatan', 'WhatsApp', 'WA Back Up', 'Email', 'Sosial Media', 'Portfolio', 'KTP', 'Campaign', 'Tanggal Daftar'];
const KTP_COL = HEADERS.indexOf('KTP');

/** Menu PIC & menu Management under Azera: data akun sama (PicUser), dipisah per kind. Akun lama tanpa kind = PIC. */
export default function PicUsers({ kind = 'pic' }: { kind?: 'pic' | 'management' }) {
  const [picUsers, setPicUsers] = useState<PicUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [resetInfo, setResetInfo] = useState('');
  // Lupa password: password sementara tampil sekali di sini, admin kirim sendiri ke PIC
  const resetPassword = async (p: PicUserItem) => {
    try {
      const res = await api.post(`/admin/pic/${p._id}/reset-password`);
      setResetInfo(`Password baru ${p.ownerName || p.name} (${p.email}): ${res.data.password}`);
    } catch {
      setResetInfo('Gagal reset password. Coba lagi.');
    }
  };

  const fetchPicUsers = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/pic');
      setPicUsers(res.data);
    } catch {
      setPicUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => { void fetchPicUsers(); }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const list = picUsers.filter((p) => (p.kind ?? 'pic') === kind);
  const rows = list.map((p) => [
    p.name, p.city || '', p.ownerName || '', p.position || '', p.phone, p.backupPhone || '', p.email,
    p.socialMedia || '', p.portfolio || '', p.ktpUrl || '',
    p.campaignIds.map((c) => c.name).join(', '),
    p.createdAt.slice(0, 10), // YYYY-MM-DD supaya urut tanggal benar
  ]);

  return (
    <div>
      {kind === 'pic' && <PicGroupLinkSetting />}
      <SignupLinks />
      {resetInfo && (
        <div style={{ margin: '0 0 12px', padding: '10px 14px', borderRadius: '10px', background: '#f0eeff', color: '#4a2a9e', fontSize: '0.85rem', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ userSelect: 'all' }}>{resetInfo}</span>
          <span style={{ color: '#777683' }}>Kirim ke PIC lewat WA, password lama sudah tidak berlaku.</span>
          <button type="button" onClick={() => setResetInfo('')} style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: '#777683' }}>Tutup</button>
        </div>
      )}
      <SheetGrid
        storageKey={`admin:${kind}-users`}
        headers={HEADERS}
        rows={rows}
        emptyText={loading ? 'Memuat...' : `Belum ada akun ${kind === 'pic' ? 'PIC' : 'management'} yang sign up.`}
        hint={(
          <button onClick={() => void fetchPicUsers()} aria-label="Muat ulang" title="Muat ulang"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '10px', border: '1.5px solid #c7c8cf', background: 'white', cursor: 'pointer', color: '#777683' }}>
            <RefreshCw size={16} />
          </button>
        )}
        customCell={(_r, c, v) => (c === KTP_COL && v
          ? <a href={String(v)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: '#6728e4', fontWeight: 600 }}>Lihat KTP</a>
          : undefined)}
        actionHeader="Akun"
        rowAction={(row) => (
          <button type="button" onClick={() => void resetPassword(list[row])}
            style={{ padding: '4px 10px', borderRadius: '6px', border: '1.5px solid #6728e4', background: 'white', color: '#6728e4', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Reset password
          </button>
        )}
        footer={` · ${list.length} akun ${kind === 'pic' ? 'PIC' : 'Management'}`}
      />
    </div>
  );
}

/** Link grup WA PIC & management: tampil di portal setelah daftar (minta gabung, admin approve di WhatsApp) */
function PicGroupLinkSetting() {
  const [links, setLinks] = useState({ picGroupLink: '', managementGroupLink: '' });
  const [saved, setSaved] = useState({ picGroupLink: '', managementGroupLink: '' });
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    api.get('/admin/pic/settings').then((r) => { setLinks(r.data); setSaved(r.data); }).catch(() => undefined);
  }, []);
  const same = links.picGroupLink === saved.picGroupLink && links.managementGroupLink === saved.managementGroupLink;
  const save = async () => {
    setStatus(null);
    try {
      const r = await api.put('/admin/pic/settings', links);
      setLinks(r.data);
      setSaved(r.data);
      setStatus({ ok: true, text: 'Tersimpan.' });
    } catch (err) {
      setStatus({ ok: false, text: (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan.' });
    }
  };
  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px', padding: '12px 14px', borderRadius: '12px', border: '1px solid #e1e0ff', background: 'white' }}>
      {([['picGroupLink', 'Link grup WA PIC'], ['managementGroupLink', 'Link grup WA Management under Azera']] as const).map(([key, label]) => (
        <label key={key} style={{ flexBasis: '100%', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.82rem', fontWeight: 700, color: '#191c20', minWidth: '230px' }}>{label}</span>
          <input value={links[key]} onChange={(e) => setLinks((l) => ({ ...l, [key]: e.target.value }))} placeholder="https://chat.whatsapp.com/..."
            style={{ flex: '1 1 260px', padding: '8px 12px', borderRadius: '10px', border: '1.5px solid #e1e0ff', fontSize: '0.84rem', fontFamily: 'var(--font-display)' }} />
        </label>
      ))}
      <button type="button" onClick={() => void save()} disabled={same} className="btn-primary" style={{ padding: '8px 16px', fontSize: '0.8rem', opacity: same ? 0.5 : 1 }}>Simpan</button>
      <span style={{ flexBasis: '100%', fontSize: '0.72rem', color: status ? (status.ok ? '#065F46' : '#ba1a1a') : '#777683', fontFamily: 'var(--font-display)' }}>
        {status?.text ?? 'Tampil di portal setelah daftar: akun PIC dapat grup PIC, akun management dapat grup management. Atur grupnya "Setujui anggota baru" di WhatsApp supaya tiap permintaan gabung di-review admin.'}
      </span>
    </div>
  );
}

/** Link daftar per role untuk disebar: halaman yang dibuka langsung terkunci ke role itu */
function SignupLinks() {
  const [copied, setCopied] = useState('');
  const links = [
    { label: 'Daftar Creator', path: '/daftar/creator' },
    { label: 'Daftar PIC', path: '/daftar/pic' },
    { label: 'Daftar Management (Handle by)', path: '/daftar/management' },
  ];
  const copy = (url: string) => {
    void navigator.clipboard.writeText(url).then(() => { setCopied(url); window.setTimeout(() => setCopied(''), 1500); });
  };
  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px', padding: '12px 14px', borderRadius: '12px', border: '1px solid #e1e0ff', background: 'white' }}>
      <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.82rem', fontWeight: 700, color: '#191c20' }}>Link daftar</span>
      {links.map((l) => {
        const url = `${window.location.origin}${l.path}`;
        return (
          <button key={l.path} type="button" onClick={() => copy(url)} title={url}
            style={{ padding: '7px 12px', borderRadius: '10px', border: '1.5px solid #e1e0ff', background: copied === url ? '#ecfdf5' : 'white', color: copied === url ? '#065F46' : '#464652', fontFamily: 'var(--font-display)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
            {copied === url ? 'Tersalin' : `Salin ${l.label}`}
          </button>
        );
      })}
      <span style={{ flexBasis: '100%', fontSize: '0.72rem', color: '#777683', fontFamily: 'var(--font-display)' }}>
        Tiap link langsung ke form daftar role itu saja. Login: ganti /daftar/ jadi /login/ (mis. /login/management).
      </span>
    </div>
  );
}
