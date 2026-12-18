import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import talentApi from '../lib/talentApi';
import picApi from '../lib/picApi';
import { useTalentAuth } from '../hooks/useTalentAuth';
import { usePicAuth } from '../hooks/usePicAuth';

const f = "var(--font-display)";
const PIC_POSITIONS = ['Owner/Pemilik', 'Founder', 'Direktur', 'KOL Specialist', 'Admin', 'Lainnya'];
const heroGradient =
  'radial-gradient(85% 65% at 50% -8%, #5a3a94, rgba(90,58,148,0) 58%),' +
  'linear-gradient(180deg, #452a80 0%, #3f2378 52%, #331d64 100%)';

type Role = 'creator' | 'pic' | 'management';
const ROLE_LABEL: Record<Role, string> = { creator: 'Creator / Talent', pic: 'PIC Campaign', management: 'Management (Handle by)' };
type Mode = 'signin' | 'signup';

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '13px 16px', borderRadius: '12px',
  border: '1.5px solid #e1e0ff', fontSize: '0.9rem', outline: 'none',
  fontFamily: f, color: '#191c20',
  background: '#f8f9ff', transition: 'border-color 0.2s',
};

const labelStyle: React.CSSProperties = {
  display: 'block', fontWeight: 600, fontSize: '0.875rem', color: '#191c20', marginBottom: '6px', fontFamily: f,
};

/**
 * Login/daftar creator, PIC, dan management di bawah Azera (Handle by).
 * /login/:role & /daftar/:role mengunci ke satu role (tab pilihan disembunyikan) supaya link yang disebar spesifik;
 * /login polos tetap menampilkan ketiganya. Management memakai akun & portal yang sama dengan PIC (kind: 'management').
 */
export default function PortalLogin({ initialMode = 'signin' }: { initialMode?: Mode }) {
  const { role: roleParam } = useParams<{ role?: string }>();
  const fixedRole = roleParam && Object.hasOwn(ROLE_LABEL, roleParam) ? (roleParam as Role) : null;
  const [pickedRole, setRole] = useState<Role>('creator');
  const role = fixedRole ?? pickedRole;
  const [mode, setMode] = useState<Mode>(initialMode);

  // Creator fields
  const [phone, setPhone] = useState('');
  const [creatorEmail, setCreatorEmail] = useState('');
  const [creatorPassword, setCreatorPassword] = useState('');
  // null = belum dicek. Cuma tampilkan field Email kalau sudah dicek dan creator itu
  // (creator lama, sebelum form KOL punya field email) memang belum punya email di data.
  const [creatorHasEmail, setCreatorHasEmail] = useState<boolean | null>(null);
  const [checkingPhone, setCheckingPhone] = useState(false);

  // PIC fields
  const [picName, setPicName] = useState('');
  const [picPhone, setPicPhone] = useState('');
  const [picEmail, setPicEmail] = useState('');
  const [picPassword, setPicPassword] = useState('');
  const [picOwnerName, setPicOwnerName] = useState('');
  const [picSocial, setPicSocial] = useState('');
  const [picPortfolio, setPicPortfolio] = useState('');
  const [picKtp, setPicKtp] = useState<File | null>(null);
  const [picCity, setPicCity] = useState('');
  const [picPosition, setPicPosition] = useState('');
  const [picPositionOther, setPicPositionOther] = useState('');
  const [picBackupPhone, setPicBackupPhone] = useState('');
  const [picAuthorized, setPicAuthorized] = useState(false);
  const [picConsent, setPicConsent] = useState(false);

  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login: loginCreator } = useTalentAuth();
  const { login: loginPic } = usePicAuth();
  const navigate = useNavigate();

  const switchRole = (next: Role) => {
    setRole(next);
    setMode('signin');
    setError('');
  };

  // KTP dibaca ke memori saat dipilih: file dari Drive/galeri cloud di Chrome Android dibaca ulang saat submit
  // dan bisa gagal (request batal sebelum terkirim, muncul error generik). Gagal baca = kasih tahu sekarang.
  const pickKtp = async (file: File | undefined) => {
    setPicKtp(null);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('File KTP maksimal 5MB. Pilih foto yang lebih kecil.'); return; }
    try {
      setPicKtp(new File([await file.arrayBuffer()], file.name, { type: file.type }));
      setError('');
    } catch {
      setError('File KTP tidak bisa dibaca. Simpan dulu fotonya ke HP (unduh dari Drive), lalu pilih ulang.');
    }
  };

  const checkPhoneEmail = async (value: string) => {
    if (mode !== 'signup' || !/^08[0-9]{8,11}$/.test(value)) return;
    setCheckingPhone(true);
    try {
      const res = await talentApi.get('/creator/check-phone', { params: { phone: value } });
      setCreatorHasEmail(!!res.data.hasEmail);
    } catch {
      setCreatorHasEmail(null);
    } finally {
      setCheckingPhone(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (role === 'creator' && mode === 'signin') {
        const res = await talentApi.post('/creator/login', { phone, password: creatorPassword });
        loginCreator(res.data.token, res.data.creator);
        navigate('/talent/campaigns');
      } else if (role === 'creator' && mode === 'signup') {
        const res = await talentApi.post('/creator/register-password', { phone, password: creatorPassword, email: creatorEmail });
        loginCreator(res.data.token, res.data.creator);
        navigate('/talent/campaigns');
      } else if (mode === 'signin') {
        const res = await picApi.post('/pic/login', { email: picEmail, password: picPassword });
        loginPic(res.data.token, res.data.pic);
        navigate('/pic/campaigns');
      } else {
        const fd = new FormData();
        Object.entries({
          name: picName, city: picCity, ownerName: picOwnerName, position: picPosition === 'Lainnya' ? picPositionOther : picPosition,
          email: picEmail, phone: picPhone, backupPhone: picBackupPhone, socialMedia: picSocial, portfolio: picPortfolio, password: picPassword,
          authorized: String(picAuthorized), dataConsent: String(picConsent), kind: role,
        })
          .forEach(([k, v]) => fd.append(k, v));
        if (picKtp) fd.append('ktp', picKtp);
        const res = await picApi.post('/pic/register', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        loginPic(res.data.token, res.data.pic);
        // Baru daftar: portal menampilkan syarat PIC + link grup WA (lihat PicCampaigns)
        navigate('/pic/campaigns', { state: { welcome: true } });
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      // Tanpa response = request tidak sampai server (koneksi putus / file upload gagal dibaca browser)
      setError(e?.response?.data?.message || (!e?.response
        ? 'Gagal terkirim: cek koneksi internet. Kalau masih gagal, pilih ulang file KTP dari penyimpanan HP lalu coba lagi.'
        : 'Something went wrong. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const roleLabel = ROLE_LABEL[role];
  // Sign up PIC fieldnya banyak: panel kanan dilebarkan & field dibuat 2 kolom supaya tidak memanjang ke bawah
  const wide = role !== 'creator' && mode === 'signup';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#eef0ff', padding: '24px' }}>
      <div
        className="login-card"
        style={{
          width: wide ? 'min(1240px, 100%)' : 'min(980px, 100%)', minHeight: '660px', borderRadius: '32px', overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(21,21,125,0.18)', display: 'flex', background: 'white', position: 'relative',
        }}
      >
        <div
          className="login-left"
          style={{
            flex: wide ? '0 0 24%' : '0 0 44%', position: 'relative', overflow: 'hidden', background: heroGradient,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            padding: '56px 44px', textAlign: 'center',
            borderTopRightRadius: '64px', borderBottomRightRadius: '64px',
          }}
        >
          <div className="blob-lg" style={{ width: '340px', height: '340px', background: '#814bfe', opacity: 0.25, top: '-120px', left: '-100px' }} />
          <div className="blob-lg" style={{ width: '260px', height: '260px', background: '#c4ee87', opacity: 0.12, bottom: '-100px', right: '-60px' }} />

          <div style={{ position: 'relative', zIndex: 1 }}>
            <p className="login-left-welcome" style={{ color: 'rgba(255,255,255,0.65)', fontFamily: f, fontWeight: 600, fontSize: '0.85rem', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '28px' }}>
              Welcome to
            </p>
            <div
              className="login-left-logo"
              style={{
                width: '96px', height: '96px', borderRadius: '50%', background: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px',
                boxShadow: '0 12px 28px rgba(21,21,125,0.35)',
              }}
            >
              <img src="/logo-transparent.png" alt="AzeraKOL" style={{ width: '56px', height: '56px', objectFit: 'contain' }} />
            </div>
            <p style={{ fontFamily: f, fontWeight: 900, fontSize: '1.4rem', color: '#fff', letterSpacing: '-0.02em', marginBottom: '18px' }}>
              AZERAKOL
            </p>
            <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.9rem', fontFamily: f, lineHeight: 1.7, maxWidth: '280px' }}>
              The campaign portal for creators, PICs, and managements working with AzeraKOL. Track your campaigns and progress in one place.
            </p>
          </div>
        </div>

        <div
          className="login-right"
          style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: wide ? '48px 44px' : '60px 64px', position: 'relative' }}
        >

          <div style={{ width: '100%', maxWidth: wide ? '820px' : '380px' }}>
            {!fixedRole && <div style={{ display: 'flex', background: '#f0eeff', borderRadius: '999px', padding: '4px', marginBottom: '28px' }}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => switchRole(r)}
                  style={{
                    flex: 1, padding: '10px 12px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                    fontFamily: f, fontWeight: 700, fontSize: '0.82rem',
                    background: role === r ? 'white' : 'transparent',
                    color: role === r ? 'var(--secondary)' : '#777683',
                    boxShadow: role === r ? '0 2px 8px rgba(107,46,232,0.15)' : 'none',
                    transition: 'all 0.15s',
                  }}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>}

            <h1 style={{ fontFamily: f, fontWeight: 800, fontSize: '1.6rem', color: '#191c20', marginBottom: '8px' }}>
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </h1>
            <p style={{ color: '#777683', fontSize: '0.875rem', marginBottom: '28px', fontFamily: f }}>
              {mode === 'signin' ? `Sign in as ${roleLabel.toLowerCase()}.` : `Create your ${roleLabel.toLowerCase()} account.`}
            </p>
            {error && (
              <div style={{ background: '#ffdad6', color: '#ba1a1a', borderRadius: '12px', padding: '12px 16px', fontSize: '0.875rem', marginBottom: '20px', fontFamily: f }}>{error}</div>
            )}

            <form onSubmit={handleSubmit}>
              {role === 'creator' ? (
                <>
                  <div style={{ marginBottom: '16px' }}>
                    <label style={labelStyle}>WhatsApp Number *</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => { setPhone(e.target.value.replace(/[^0-9]/g, '')); setCreatorHasEmail(null); }}
                      onBlur={(e) => void checkPhoneEmail(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      required
                      pattern="08[0-9]{8,11}"
                      title="Nomor harus diawali 08, hanya angka, tanpa spasi atau tanda hubung (contoh: 08123456789)"
                      inputMode="numeric"
                      maxLength={13}
                      style={inputStyle}
                    />
                    {mode === 'signup' && checkingPhone && (
                      <p style={{ fontSize: '0.75rem', color: '#8a8a99', fontFamily: f, marginTop: '6px' }}>Mengecek nomor...</p>
                    )}
                  </div>
                  {mode === 'signup' && creatorHasEmail === false && (
                    <div style={{ marginBottom: '16px' }}>
                      <label style={labelStyle}>Email *</label>
                      <input type="email" value={creatorEmail} onChange={(e) => setCreatorEmail(e.target.value)} placeholder="you@email.com" required style={inputStyle} />
                      <p style={{ fontSize: '0.75rem', color: '#8a8a99', fontFamily: f, marginTop: '6px' }}>
                        Belum ada email di data kamu sebelumnya, isi dulu ya.
                      </p>
                    </div>
                  )}
                  <div style={{ marginBottom: mode === 'signin' ? '12px' : '8px' }}>
                    <label style={labelStyle}>Password *</label>
                    <div style={{ position: 'relative' }}>
                      <input type={showPass ? 'text' : 'password'} value={creatorPassword} onChange={(e) => setCreatorPassword(e.target.value)} placeholder="••••••••" required minLength={mode === 'signup' ? 6 : undefined} style={{ ...inputStyle, paddingRight: '44px' }} />
                      <button type="button" onClick={() => setShowPass(!showPass)} style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#777683', padding: 0, display: 'flex' }}>
                        {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {mode === 'signup' && (
                      <p style={{ fontSize: '0.75rem', color: '#8a8a99', fontFamily: f, marginTop: '6px' }}>
                        Your number must already be registered via the KOL form.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className={wide ? 'pic-grid form-2col' : undefined} style={{ display: 'grid', gridTemplateColumns: wide ? undefined : '1fr', columnGap: '14px', alignItems: 'end' }}>
                  {mode === 'signup' && (
                    <>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Nama Management/Agency *</label>
                        <input type="text" value={picName} onChange={(e) => setPicName(e.target.value)} placeholder="Nama management/agency" required style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Kota Domisili Management/Agency *</label>
                        <input type="text" value={picCity} onChange={(e) => setPicCity(e.target.value)} placeholder="mis. Bandung" required style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Nama Lengkap PIC *</label>
                        <input type="text" value={picOwnerName} onChange={(e) => setPicOwnerName(e.target.value)} placeholder="Nama lengkap" autoComplete="name" required style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Jabatan/Posisi PIC di Agency/Management *</label>
                        <select value={picPosition} onChange={(e) => setPicPosition(e.target.value)} required style={inputStyle}>
                          <option value="">Pilih jabatan</option>
                          {PIC_POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                        {picPosition === 'Lainnya' && (
                          <input type="text" value={picPositionOther} onChange={(e) => setPicPositionOther(e.target.value)} placeholder="Tuliskan jabatan" required style={{ ...inputStyle, marginTop: '8px' }} />
                        )}
                      </div>
                    </>
                  )}
                  <div style={{ marginBottom: '16px' }}>
                    <label style={labelStyle}>{mode === 'signup' ? 'Email Aktif PIC *' : 'Email *'}</label>
                    <input type="email" value={picEmail} onChange={(e) => setPicEmail(e.target.value)} placeholder="you@brand.com" required style={inputStyle} />
                  </div>
                  {mode === 'signup' && (
                    <>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Nomor WhatsApp Aktif PIC *</label>
                        <input
                          type="tel"
                          value={picPhone}
                          onChange={(e) => setPicPhone(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="08xxxxxxxxxx"
                          required
                          pattern="08[0-9]{8,11}"
                          title="Nomor harus diawali 08, hanya angka, tanpa spasi atau tanda hubung (contoh: 08123456789)"
                          inputMode="numeric"
                          maxLength={13}
                          style={inputStyle}
                        />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Nomor WhatsApp Back Up</label>
                        <input
                          type="tel"
                          value={picBackupPhone}
                          onChange={(e) => setPicBackupPhone(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="Jika nomor utama tak bisa dihubungi"
                          
                          pattern="08[0-9]{8,11}"
                          title="Nomor harus diawali 08, hanya angka, tanpa spasi atau tanda hubung (contoh: 08123456789)"
                          inputMode="numeric"
                          maxLength={13}
                          style={inputStyle}
                        />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Link Sosial Media Aktif Management/Agency (Jika Ada)</label>
                        <input type="text" value={picSocial} onChange={(e) => setPicSocial(e.target.value)} placeholder="mis. instagram.com/namaagency" style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Link Portofolio Management/Agency (Jika Ada)</label>
                        <input type="text" value={picPortfolio} onChange={(e) => setPicPortfolio(e.target.value)} placeholder="Drive, website, dll." style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={labelStyle}>Upload KTP PIC/Owner * <span style={{ fontWeight: 400, color: '#8a8a99' }}>(foto/PDF, maks. 5MB)</span></label>
                        <input type="file" accept="image/*,application/pdf" onChange={(e) => void pickKtp(e.target.files?.[0])} required style={{ ...inputStyle, padding: '10px 14px' }} />
                      </div>
                    </>
                  )}
                  <div style={{ marginBottom: wide ? '16px' : '12px' }}>
                    <label style={labelStyle}>Password *</label>
                    <div style={{ position: 'relative' }}>
                      <input type={showPass ? 'text' : 'password'} value={picPassword} onChange={(e) => setPicPassword(e.target.value)} placeholder="••••••••" required minLength={mode === 'signup' ? 6 : undefined} style={{ ...inputStyle, paddingRight: '44px' }} />
                      <button type="button" onClick={() => setShowPass(!showPass)} style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#777683', padding: 0, display: 'flex' }}>
                        {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {mode === 'signin' && (
                      <Link to="/reset-password" style={{ display: 'inline-block', marginTop: '8px', fontSize: '0.8rem', color: 'var(--secondary)', fontWeight: 600, fontFamily: f }}>Lupa password?</Link>
                    )}
                  </div>
                  {mode === 'signup' && (
                    <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '10px', margin: '4px 0 14px' }}>
                      {[
                        { checked: picAuthorized, set: setPicAuthorized, title: 'Pernyataan Kewenangan PIC', text: 'Saya menyatakan bahwa saya berwenang mewakili Management/Agency yang didaftarkan dan bertanggung jawab atas kebenaran data yang saya isi.' },
                        { checked: picConsent, set: setPicConsent, title: 'Persetujuan Penggunaan Data', text: 'Saya menyetujui penggunaan data yang saya berikan untuk keperluan pendaftaran dan verifikasi Management/Agency oleh AZERA.' },
                      ].map((c) => (
                        <label key={c.title} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', cursor: 'pointer', fontFamily: f }}>
                          <input type="checkbox" checked={c.checked} onChange={(e) => c.set(e.target.checked)} required style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#6728e4', flexShrink: 0 }} />
                          <span style={{ fontSize: '0.78rem', color: '#464652', lineHeight: 1.5 }}><b style={{ color: '#191c20' }}>{c.title} *</b><br />{c.text}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {mode === 'signup' && (
                    <p style={{ gridColumn: '1 / -1', fontSize: '0.75rem', color: '#8a8a99', fontFamily: f, marginTop: '-4px', marginBottom: '12px' }}>
                      Your dashboard starts empty. Once the admin assigns you to a campaign, it will show up here automatically.
                    </p>
                  )}
                </div>
              )}

              <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', justifyContent: 'center', fontSize: '1rem', padding: '14px', opacity: loading ? 0.7 : 1, marginTop: '8px' }}>
                {loading ? 'Please wait...' : mode === 'signin' ? 'Sign In' : 'Sign Up'}
              </button>
            </form>

            <p style={{ textAlign: 'center', fontSize: '0.82rem', color: '#777683', fontFamily: f, marginTop: '20px' }}>
              {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
              <button
                type="button"
                onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--secondary)', fontWeight: 700, fontFamily: f, fontSize: '0.82rem', padding: 0 }}
              >
                {mode === 'signin' ? 'Sign Up' : 'Sign In'}
              </button>
            </p>
          </div>
        </div>
      </div>

      <style>{`
        .pic-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        @media (max-width: 1100px) { .pic-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 768px) {
          .login-card { min-height: unset !important; flex-direction: column; border-radius: 28px !important; }
          .login-left { flex: none !important; padding: 36px 28px 40px !important; border-radius: 0 0 48px 48px !important; }
          .login-left-logo { width: 72px !important; height: 72px !important; margin-bottom: 14px !important; }
          .login-left-logo img { width: 42px !important; height: 42px !important; }
          .login-left-welcome { margin-bottom: 18px !important; }
          .login-right { padding: 36px 24px !important; }
        }
      `}</style>
    </div>
  );
}
