import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import picApi from '../lib/picApi';

const f = 'var(--font-display)';
const input: React.CSSProperties = { width: '100%', padding: '12px 14px', borderRadius: '12px', border: '1.5px solid #c7c8cf', fontSize: '0.95rem', fontFamily: f, marginBottom: '12px' };

/** Lupa password PIC / management: tanpa token = minta link (WA + email), dengan token = buat password baru */
export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = token
        ? await picApi.post('/pic/reset-password', { token, password })
        : await picApi.post('/pic/forgot-password', { email: email.trim() });
      setMsg({ ok: true, text: res.data.message });
    } catch (err) {
      setMsg({ ok: false, text: (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal. Coba lagi.' });
    } finally {
      setLoading(false);
    }
  };

  const done = msg?.ok;
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', background: '#f6f5ff' }}>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: '400px', background: 'white', borderRadius: '20px', padding: '32px', boxShadow: '0 10px 30px rgba(103,40,228,0.1)' }}>
        <h1 style={{ fontFamily: f, fontWeight: 800, fontSize: '1.4rem', color: '#191c20', marginBottom: '6px' }}>{token ? 'Buat password baru' : 'Lupa password'}</h1>
        <p style={{ fontFamily: f, fontSize: '0.85rem', color: '#777683', marginBottom: '20px' }}>
          {token ? 'Minimal 6 karakter.' : 'Untuk akun PIC & Management. Link reset dikirim ke WhatsApp & email yang terdaftar.'}
        </p>
        {!done && (token
          ? <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password baru" required minLength={6} style={input} />
          : <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email akun" required style={input} />)}
        {msg && <p style={{ fontFamily: f, fontSize: '0.85rem', color: msg.ok ? '#2c4d00' : '#ba1a1a', marginBottom: '12px' }}>{msg.text}</p>}
        {!done && (
          <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '13px', opacity: loading ? 0.7 : 1 }}>
            {loading ? 'Tunggu...' : token ? 'Simpan password' : 'Kirim link reset'}
          </button>
        )}
        <Link to="/login" style={{ display: 'block', textAlign: 'center', marginTop: '16px', fontSize: '0.85rem', color: 'var(--secondary)', fontWeight: 600, fontFamily: f }}>Kembali ke login</Link>
      </form>
    </div>
  );
}
