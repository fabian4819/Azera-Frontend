import { Fragment, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import api from '../lib/api';
import { NICHES } from '../lib/niches';
import PageHero from '../components/sections/PageHero';
import { ApplyIllustration } from '../components/illustrations';
import { WILAYAH_API, type WilayahOption } from '../lib/wilayah';
import { PLATFORM_LABELS, applyOrder, defaultApplyKeys, talentConfirmLast } from '../lib/applyForm';
import ApplySocialField from '../components/ApplySocialField';
import BuzzerSocialField, { type SocialDraft } from '../components/BuzzerSocialField';

type CustomFieldType = 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'file';
interface CustomField { id: string; label: string; description?: string; type: CustomFieldType; required: boolean; options?: string[]; imageUrl?: string }
interface PicOption { _id: string; name: string }
interface ApplyFields { pic: boolean; handleBy: boolean; handleByRequired: boolean; niches?: boolean; nichesRequired?: boolean; threadsRecentViewsRequired?: boolean; age?: boolean; gender?: boolean; order?: string[]; descriptions?: Record<string, string> }

interface CampaignInfo {
  name: string;
  brand: { namaBrand: string };
  briefContent?: string;
  customFields?: CustomField[];
  applyFields?: ApplyFields;
  picOptions?: PicOption[];
  criteria?: { niches?: string[]; platforms?: string[]; provinces?: string[]; cities?: string[]; minFollowersByPlatform?: Record<string, number | undefined>; buzzerMax?: Record<string, number | undefined>; threadsRecentViews?: boolean; askAge?: boolean; ages?: string[]; genders?: string[] };
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: '12px', border: '1.5px solid #c7c8cf',
  fontSize: '0.875rem', color: '#191c20', background: 'white', outline: 'none',
  fontFamily: "var(--font-display)",
};

const labelStyle: React.CSSProperties = {
  display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#191c20',
  marginBottom: '5px', fontFamily: "var(--font-display)",
};

const Pill = ({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} style={{
    padding: '8px 16px', borderRadius: '999px', border: 'none',
    background: selected ? 'linear-gradient(135deg, #6728e4, #814bfe)' : '#e1e0ff',
    color: selected ? 'white' : '#6728e4', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
    fontFamily: "var(--font-display)",
  }}>
    {label}
  </button>
);

/** Ilustrasi "pendaftaran ditutup": papan TUTUP tergantung di pintu (inline SVG, warna brand). */
/** Keterangan field: URL jadi link yang bisa diklik (buka tab baru) */
const Linkified = ({ text }: { text: string }) => (
  <>{text.split(/(https?:\/\/[^\s]+)/g).map((part, i) => i % 2
    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: '#6728e4', textDecoration: 'underline', wordBreak: 'break-all' }}>{part}</a>
    : part)}</>
);

const ClosedIllustration = () => (
  <svg viewBox="0 0 240 200" width="220" height="183" role="img" aria-label="Ilustrasi papan tutup" style={{ display: 'block', margin: '0 auto 20px' }}>
    <ellipse cx="120" cy="186" rx="88" ry="8" fill="#e1e0ff" />
    <rect x="58" y="22" width="124" height="164" rx="10" fill="#f0eeff" stroke="#c9b6f7" strokeWidth="3" />
    <rect x="72" y="38" width="96" height="60" rx="6" fill="white" stroke="#e1e0ff" strokeWidth="2" />
    <circle cx="160" cy="118" r="5" fill="#c9b6f7" />
    <circle cx="120" cy="54" r="4" fill="#6728e4" />
    <path d="M120 54 L88 92 M120 54 L152 92" stroke="#6728e4" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    <g transform="rotate(-6 120 112)">
      <rect x="70" y="88" width="100" height="48" rx="10" fill="url(#closedGrad)" />
      <text x="120" y="119" textAnchor="middle" fontFamily="var(--font-display), sans-serif" fontWeight="800" fontSize="20" fill="white" letterSpacing="3">TUTUP</text>
    </g>
    <path d="M190 40 l6 -6 M198 52 h9 M186 30 l-2 -8" stroke="#ffb1c8" strokeWidth="3" strokeLinecap="round" />
    <defs>
      <linearGradient id="closedGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6728e4" />
        <stop offset="1" stopColor="#814bfe" />
      </linearGradient>
    </defs>
  </svg>
);

/** Form pendaftaran campaign: field default (nama/WA/email + PIC/Handle by kalau aktif) + pertanyaan
 * custom dari admin. Creator tidak perlu isi Form Creator (/kol/register) dulu. */
export default function CampaignApply() {
  const { slug } = useParams();
  // Isian talent disimpan di browser per link: kerefresh / tutup tab tidak perlu isi ulang. Dihapus setelah terkirim.
  const draftKey = `apply-draft:${slug}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [draft] = useState<Record<string, any>>(() => { try { return JSON.parse(localStorage.getItem(draftKey) || '{}'); } catch { return {}; } });
  const [campaign, setCampaign] = useState<CampaignInfo | null>(null);
  const [notFound, setNotFound] = useState(false);
  // Pendaftaran ditutup admin (server 410), tampilkan halaman "sudah ditutup", bukan form
  const [closed, setClosed] = useState<{ name?: string; brand?: { namaBrand?: string } } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState(draft.name ?? '');
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [email, setEmail] = useState(draft.email ?? '');
  const [picUserId, setPicUserId] = useState(draft.picUserId ?? '');
  const [handleBy, setHandleBy] = useState(draft.handleBy ?? '');
  const [handleByWa, setHandleByWa] = useState(draft.handleByWa ?? '');
  const [customValues, setCustomValues] = useState<Record<string, string | string[]>>(draft.customValues ?? {});
  const [niches, setNiches] = useState<string[]>(draft.niches ?? []);
  // Isian bebas saat pilih "Lainnya": yang tersimpan teks ini (kosong = tetap "Lainnya")
  const [otherNiche, setOtherNiche] = useState(draft.otherNiche ?? '');
  // id wilayah (dropdown); nama dikirim ke server saat submit, sama seperti KOLRegister
  const [province, setProvince] = useState(draft.province ?? '');
  const [city, setCity] = useState(draft.city ?? '');
  const [provinces, setProvinces] = useState<WilayahOption[]>([]);
  const [cities, setCities] = useState<WilayahOption[]>([]);
  // Cek WA/email sudah terdaftar (lihat GET /creators/lookup) + pilihan nama kalau beda dengan yang tersimpan
  const [found, setFound] = useState<{ phoneExists: boolean; emailExists: boolean; sameCreator: boolean; name?: string } | null>(null);
  const [nameChoice, setNameChoice] = useState<{ saved: string; typed: string } | null>(null);
  const [updateName, setUpdateName] = useState(false);
  // Pertanyaan tipe file: id field yang sedang di-upload + error upload per field
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<Record<string, string>>({});
  const [socials, setSocials] = useState<Record<string, { username: string; followers: string }>>(draft.socials ?? {});
  const [buzzerAccounts, setBuzzerAccounts] = useState<Record<string, SocialDraft[]>>(draft.buzzerAccounts ?? {});
  const [recentViews, setRecentViews] = useState<string>(draft.recentViews ?? '');
  const [age, setAge] = useState<string>(draft.age ?? '');
  const [gender, setGender] = useState<string>(draft.gender ?? '');
  const draftJson = JSON.stringify({ name, phone, email, picUserId, handleBy, handleByWa, customValues, niches, otherNiche, province, city, socials, buzzerAccounts, recentViews, age, gender });
  useEffect(() => {
    if (submitted) return;
    try { localStorage.setItem(draftKey, draftJson); } catch { /* storage penuh/diblokir: draft dilewati */ }
  }, [draftKey, draftJson, submitted]);

  useEffect(() => {
    // `_` = cache-buster: browser sempat menyimpan jawaban 410 (boleh di-cache default) sebelum server kirim no-store
    api.get(`/campaigns/${slug}`, { params: { _: Date.now() } })
      .then((res) => setCampaign(res.data))
      .catch((err: { response?: { status?: number; data?: { name?: string; brand?: { namaBrand?: string } } } }) => {
        if (err.response?.status === 410) setClosed(err.response.data ?? {});
        else setNotFound(true);
      });
    fetch(`${WILAYAH_API}/provinces.json`)
      .then((r) => r.json())
      .then((data: WilayahOption[]) => setProvinces(data))
      .catch(() => setProvinces([]));
  }, [slug]);

  const lookup = async () => {
    if (!phone.trim() && !email.trim()) { setFound(null); return; }
    try {
      const res = await api.get('/creators/lookup', { params: { phone: phone.trim(), email: email.trim() } });
      setFound(res.data);
      const saved: string | undefined = res.data.name;
      if (res.data.sameCreator && saved && saved !== name.trim()) {
        if (name.trim()) setNameChoice({ saved, typed: name.trim() });
        setName(saved);
        setUpdateName(false);
      }
    } catch {
      setFound(null);
    }
  };

  const pickName = (useTyped: boolean) => {
    if (!nameChoice) return;
    setName(useTyped ? nameChoice.typed : nameChoice.saved);
    setUpdateName(useTyped);
    setNameChoice(null);
  };

  const foundNote = !found ? null
    : found.emailExists && !found.phoneExists
      ? { warn: false, text: 'Email ini sudah pernah dipakai daftar dengan nomor WhatsApp lain. Pendaftaran ini akan disambungkan ke data kamu yang lama, dan nomor WhatsApp kamu diperbarui ke nomor ini.' }
      : found.sameCreator
        ? { warn: false, text: 'Kamu sudah pernah daftar sebelumnya pakai nomor WhatsApp dan email ini. Pendaftaran ini akan disambungkan ke data kamu yang lama, jadi tidak perlu bikin akun baru.' }
        : found.phoneExists
          ? { warn: false, text: 'Nomor WhatsApp ini sudah pernah dipakai daftar. Pendaftaran ini akan masuk ke data milik nomor tersebut.' }
          : null;

  const onProvinceChange = (provinceId: string) => {
    setProvince(provinceId);
    setCity('');
    setCities([]);
    if (!provinceId) return;
    fetch(`${WILAYAH_API}/regencies/${provinceId}.json`)
      .then((r) => r.json())
      .then((data: WilayahOption[]) => setCities(data))
      .catch(() => setCities([]));
  };
  useEffect(() => { if (notFound) document.title = '404 Not Found'; }, [notFound]);
  // Provinsi dari draft: daftar kotanya dimuat ulang supaya kota yang sudah dipilih tetap tampil
  useEffect(() => {
    if (!draft.province) return;
    fetch(`${WILAYAH_API}/regencies/${draft.province}.json`).then((r) => r.json()).then((data: WilayahOption[]) => setCities(data)).catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Campaign buzzer: cuma platform yang diberi maks akun oleh admin, tiap platform boleh beberapa akun
  const buzzerMax = Object.fromEntries((campaign?.criteria?.platforms ?? []).map((p) => [p, Math.min(20, Number(campaign?.criteria?.buzzerMax?.[p]) || 0)]).filter(([, n]) => Number(n) > 0)) as Record<string, number>;
  const isBuzzer = Object.keys(buzzerMax).length > 0;
  const platforms = isBuzzer ? Object.keys(buzzerMax) : campaign?.criteria?.platforms ?? [];
  // Pilihan niche ikut yang dipilih admin pas bikin campaign; fallback ke daftar umum kalau campaign-nya belum punya niche (lama).
  const nicheOptions = campaign?.criteria?.niches?.length ? campaign.criteria.niches : NICHES;
  // Provinsi & kota cuma ditanya kalau campaign punya kriteria provinsi/kota
  const askDomicile = (campaign?.criteria?.provinces?.length ?? 0) + (campaign?.criteria?.cities?.length ?? 0) > 0;
  const askRecentViews = Boolean(campaign?.criteria?.threadsRecentViews) && platforms.includes('threads');
  const minFollowers = (p: string) => campaign?.criteria?.minFollowersByPlatform?.[p];
  const setSocial = (platform: string, patch: Partial<{ username: string; followers: string }>) =>
    setSocials((prev) => ({ ...prev, [platform]: { ...{ username: '', followers: '' }, ...prev[platform], ...patch } }));

  const fields: ApplyFields = campaign?.applyFields ?? { pic: true, handleBy: true, handleByRequired: false };
  const recentViewsRequired = fields.threadsRecentViewsRequired !== false;
  const showPic = fields.pic && (campaign?.picOptions?.length ?? 0) > 0;

  // Urutan field dari builder admin (drag), field default + custom dalam satu daftar
  const customById = new Map((campaign?.customFields || []).map((f) => [f.id, f]));
  // Usia (isian angka) & gender (pilihan) dari kriteria campaign, atau toggle builder lama
  const genderOptions = campaign?.criteria?.genders?.length ? campaign.criteria.genders : fields.gender ? ['male', 'female'] : [];
  const askAge = campaign?.criteria?.askAge === true || Boolean(campaign?.criteria?.ages?.length) || fields.age === true;
  const orderedKeys = talentConfirmLast(
    applyOrder(fields.order, defaultApplyKeys({ askDomicile, platforms, customIds: [...customById.keys()], age: askAge, gender: genderOptions.length > 0 })).filter((k) => k !== 'niches' || fields.niches !== false),
    campaign?.customFields || [],
  );
  const nichesRequired = fields.niches !== false && fields.nichesRequired !== false;
  const descStyle: React.CSSProperties = { fontSize: '0.78rem', color: '#777683', margin: '-2px 0 8px', lineHeight: 1.5, whiteSpace: 'pre-wrap', fontFamily: "var(--font-display)" };
  const fieldDesc = (key: string) => fields.descriptions?.[key] ? <p style={descStyle}><Linkified text={fields.descriptions[key]} /></p> : null;
  // Info "nomor/email sudah terdaftar" tampil di bawah field kontak yang posisinya paling bawah
  const lastContactKey = orderedKeys.indexOf('phone') > orderedKeys.indexOf('email') ? 'phone' : 'email';

  const setCustomValue = (fieldId: string, value: string | string[]) => {
    setCustomValues((prev) => ({ ...prev, [fieldId]: value }));
  };

  const uploadCustomFile = async (fieldId: string, file?: File) => {
    if (!file) return;
    setUploading(fieldId);
    setUploadError((e) => ({ ...e, [fieldId]: '' }));
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post(`/campaigns/${slug}/upload`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setCustomValue(fieldId, res.data.url);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setUploadError((e) => ({ ...e, [fieldId]: message || 'Gagal upload, coba lagi.' }));
    } finally {
      setUploading(null);
    }
  };

  const toggleCustomCheckbox = (fieldId: string, option: string) => {
    const current = (customValues[fieldId] as string[] | undefined) || [];
    setCustomValue(fieldId, current.includes(option) ? current.filter((v) => v !== option) : [...current, option]);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!name.trim() || !phone.trim() || !email.trim()) {
      setSubmitError('Nama, nomor WA, dan email wajib diisi.');
      return;
    }
    if (niches.includes('Lainnya') && !nicheOptions.includes('Lainnya') && !otherNiche.trim()) {
      setSubmitError('Tulis niche kamu di kolom Lainnya.');
      return;
    }
    if (nichesRequired && !niches.length) {
      setSubmitError('Niche wajib diisi.');
      return;
    }
    if (askDomicile && (!province || !city)) {
      setSubmitError('Provinsi dan kota wajib diisi.');
      return;
    }
    if (askAge && !(Number.isInteger(Number(age)) && Number(age) >= 10 && Number(age) <= 100)) {
      setSubmitError('Usia wajib diisi (angka 10-100).');
      return;
    }
    if (genderOptions.length && !gender) {
      setSubmitError('Gender wajib dipilih.');
      return;
    }
    const accountsOf = (p: string) => (buzzerAccounts[p]?.length ? buzzerAccounts[p] : [{ username: '', followers: '' }]);
    const missingSocial = isBuzzer
      ? platforms.find((p) => accountsOf(p).some((a) => !a.username.trim() || a.followers === ''))
      : platforms.find((p) => !socials[p]?.username.trim() || socials[p]?.followers === '');
    if (missingSocial) {
      setSubmitError(`Username & jumlah followers ${PLATFORM_LABELS[missingSocial] ?? missingSocial} wajib diisi.`);
      return;
    }
    if (askRecentViews && recentViewsRequired && (isBuzzer ? accountsOf('threads').some((a) => !a.recentViews) : recentViews === '')) {
      setSubmitError('Recent views Threads wajib diisi.');
      return;
    }
    if (showPic && !picUserId) {
      setSubmitError('PIC wajib dipilih.');
      return;
    }
    if (fields.handleBy && fields.handleByRequired && (!handleBy.trim() || !handleByWa.trim())) {
      setSubmitError('Nama & nomor WA handle by wajib diisi.');
      return;
    }
    const missingCustom = (campaign?.customFields || []).filter((f) => {
      if (!f.required) return false;
      const v = customValues[f.id];
      return v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
    });
    if (missingCustom.length > 0) {
      setSubmitError(`Wajib diisi: ${missingCustom.map((f) => f.label).join(', ')}`);
      return;
    }
    if (uploading) {
      setSubmitError('Tunggu upload file selesai dulu ya.');
      return;
    }
    setLoading(true);
    try {
      await api.post(`/campaigns/${slug}/apply`, {
        name, phone, email, niches: niches.map((n) => (n === 'Lainnya' && otherNiche.trim() ? otherNiche.trim() : n)), updateName,
        province: provinces.find((p) => p.id === province)?.name || '',
        city: cities.find((c) => c.id === city)?.name || '',
        socials: isBuzzer
          ? platforms.flatMap((p) => accountsOf(p).map((a) => ({ platform: p, username: a.username, followers: Number(a.followers), ...(p === 'threads' && askRecentViews ? { recentViews: a.recentViews ?? '' } : {}) })))
          : platforms.map((p) => ({ platform: p, username: socials[p].username, followers: Number(socials[p].followers) })),
        picUserId: showPic ? picUserId : undefined,
        // Format tetap di sheet: NAMA HB (kapital) - WA
        handleBy: fields.handleBy ? [handleBy.trim().toUpperCase(), handleByWa.trim()].filter(Boolean).join(' - ') : undefined,
        customAnswers: customValues,
        ...(askAge ? { age: Number(age) } : {}),
        ...(genderOptions.length ? { gender } : {}),
        ...(askRecentViews && !isBuzzer ? { threadsRecentViews: recentViews } : {}),
      });
      try { localStorage.removeItem(draftKey); } catch { /* abaikan */ }
      setSubmitted(true);
    } catch (err: unknown) {
      const response = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (response?.status === 410) { setClosed({ name: campaign?.name, brand: campaign?.brand }); return; } // ditutup saat sedang mengisi
      const message = response?.data?.message;
      setSubmitError(message || 'Terjadi kesalahan. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  if (closed) {
    return (
      <div className="purple-page" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--form-bg)', padding: '24px', paddingTop: '100px' }}>
        <div style={{ textAlign: 'center', maxWidth: '480px', background: 'white', borderRadius: '24px', padding: 'clamp(28px, 5vw, 40px)', boxShadow: '0 12px 40px rgba(28,10,68,0.25)', fontFamily: "var(--font-display)" }}>
          <ClosedIllustration />
          {closed.name && <span className="section-label" style={{ marginBottom: '10px' }}>{closed.name}</span>}
          <h2 style={{ fontWeight: 800, fontSize: '1.7rem', color: '#191c20', marginBottom: '12px', lineHeight: 1.25 }}>
            Pendaftaran sudah ditutup
          </h2>
          <p style={{ color: '#464652', lineHeight: 1.7 }}>
            Maaf ya, kuota creator untuk campaign ini sudah terpenuhi, jadi pendaftarannya sudah ditutup.
            Pantau terus info campaign berikutnya dari AzeraKOL! 💜
          </p>
        </div>
      </div>
    );
  }

  // Link tidak dikenal (mis. link lama yang sudah di-reset admin): tampil seperti halaman yang memang tidak ada,
  // polos menutupi navbar situs, tanpa info campaign apa pun
  if (notFound) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#fff', color: '#000', fontFamily: 'Times New Roman, serif', padding: '8px 16px' }}>
        <h1 style={{ fontSize: '2em', fontWeight: 700, margin: '0.67em 0' }}>Not Found</h1>
        <p style={{ margin: '1em 0' }}>The requested URL was not found on this server.</p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="purple-page" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--form-bg)', padding: '24px', paddingTop: '100px' }}>
        <div style={{ textAlign: 'center', maxWidth: '480px', background: 'white', borderRadius: '24px', padding: 'clamp(28px, 5vw, 40px)', boxShadow: '0 12px 40px rgba(28,10,68,0.25)' }}>
          <div className="kinetic-glow" style={{ width: '80px', height: '80px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <CheckCircle2 size={40} color="white" />
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: '1.8rem', color: '#191c20', marginBottom: '12px' }}>
            Pendaftaran Terkirim!
          </h2>
          <p style={{ color: '#464652', lineHeight: 1.7, fontFamily: "var(--font-display)" }}>
            Tim AzeraKOL akan review pendaftaranmu. Kalau lolos, link dashboard campaign akan dikirim ke WhatsApp dan email kamu.
          </p>
        </div>
      </div>
    );
  }

  if (!campaign) {
    return <div className="purple-page" style={{ minHeight: '100vh', background: 'var(--form-bg)' }} />;
  }

  return (
    // Tanpa overflow:hidden di wrapper, kalau ada, brief sticky tidak jalan
    <div className="purple-page" style={{ background: 'var(--form-bg)', minHeight: '100vh' }}>
      <div style={{ maxWidth: campaign.briefContent ? '1160px' : '760px', margin: '0 auto', padding: '24px 24px 80px', position: 'relative', zIndex: 1 }}>
        <PageHero
          accent={campaign.name}
          subtitle={`${campaign.brand?.namaBrand ? `Campaign dari ${campaign.brand.namaBrand}. ` : ''}Baca info campaign-nya dulu, lalu isi form pendaftaran. Tim AzeraKOL akan review dan menghubungi kamu.`}
          illustration={<ApplyIllustration />}
        />

        {/* Brief kiri (sticky di bawah navbar), form kanan; < 900px bertumpuk (lihat .apply-grid di index.css) */}
        <div className="apply-grid" style={{ display: 'grid', gridTemplateColumns: campaign.briefContent ? 'minmax(0, 1fr) minmax(0, 1.15fr)' : '1fr', gap: '24px', alignItems: 'start' }}>
        {campaign.briefContent && (
          <div className="apply-brief" style={{ position: 'sticky', top: '110px', background: 'white', borderRadius: '24px', padding: 'clamp(24px, 4vw, 32px)', boxShadow: '0 4px 24px rgba(0,0,0,0.06)', maxHeight: 'calc(100vh - 130px)', overflowY: 'auto' }}>
            <p style={{ fontFamily: "var(--font-display)", color: '#464652', lineHeight: 1.7, whiteSpace: 'pre-wrap', fontSize: '0.9rem', wordBreak: 'break-word' }}>{campaign.briefContent}</p>
          </div>
        )}

        <form onSubmit={onSubmit} style={{ background: 'white', borderRadius: '24px', padding: 'clamp(24px, 5vw, 40px)', boxShadow: '0 4px 24px rgba(0,0,0,0.06)', minWidth: 0 }}>
          {nameChoice && (
            <div role="dialog" aria-modal="true" aria-label="Pilih nama" style={{ position: 'fixed', inset: 0, background: 'rgba(25,28,32,0.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', maxWidth: '420px', width: '100%', fontFamily: "var(--font-display)" }}>
                <p style={{ fontWeight: 800, fontSize: '1.1rem', color: '#191c20', marginBottom: '8px' }}>Kamu sudah pernah daftar 👋</p>
                <p style={{ fontSize: '0.88rem', color: '#464652', lineHeight: 1.6, marginBottom: '18px' }}>
                  Nomor WhatsApp dan email ini sudah tersimpan atas nama <b>{nameChoice.saved}</b>, tapi tadi kamu menulis <b>{nameChoice.typed}</b>. Mau pakai nama yang mana?
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button type="button" onClick={() => pickName(false)} className="btn-primary" style={{ justifyContent: 'center', padding: '12px' }}>
                    Pakai "{nameChoice.saved}" (yang sudah tersimpan)
                  </button>
                  <button type="button" onClick={() => pickName(true)} style={{ padding: '12px', borderRadius: '999px', border: '1.5px solid #6728e4', background: 'white', color: '#6728e4', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', fontFamily: "var(--font-display)" }}>
                    Pakai "{nameChoice.typed}" (yang barusan saya tulis)
                  </button>
                </div>
              </div>
            </div>
          )}

          {orderedKeys.map((key) => {
            const custom = customById.get(key);
            const block = (() => {
              switch (key) {
                case 'name': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Nama Lengkap *</label>
            {fieldDesc('name')}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" autoComplete="name" style={inputStyle} />
          </div>
                );
                case 'phone': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Nomor WhatsApp *</label>
            {fieldDesc('phone')}
            <input value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => void lookup()} placeholder="08xxxxxxxxxx" inputMode="tel" autoComplete="tel" style={inputStyle} />
          </div>
                );
                case 'email': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Email *</label>
            {fieldDesc('email')}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => void lookup()} placeholder="you@email.com" autoComplete="email" style={inputStyle} />
          </div>
                );
                case 'niches': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Niche{nichesRequired && ' *'} <span style={{ fontWeight: 400, color: '#777683' }}>(boleh lebih dari satu)</span></label>
            {fieldDesc('niches')}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {nicheOptions.map((n) => (
                <Pill key={n} label={n} selected={niches.includes(n)} onClick={() => setNiches((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]))} />
              ))}
              {!nicheOptions.includes('Lainnya') && (
                <Pill label="Lainnya" selected={niches.includes('Lainnya')} onClick={() => setNiches((prev) => (prev.includes('Lainnya') ? prev.filter((x) => x !== 'Lainnya') : [...prev, 'Lainnya']))} />
              )}
            </div>
            {niches.includes('Lainnya') && (
              <input value={otherNiche} onChange={(e) => setOtherNiche(e.target.value)} placeholder="Tulis niche kamu (wajib, mis. Otomotif)" maxLength={60} aria-label="Niche lainnya" style={{ ...inputStyle, marginTop: '10px' }} />
            )}
          </div>
                );
                case 'domicile': return askDomicile && (
          <div>
          {fieldDesc('domicile')}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px' }} className="form-2col">
            <div>
              <label style={labelStyle}>Provinsi Domisili *</label>
              <select value={province} onChange={(e) => onProvinceChange(e.target.value)} style={inputStyle}>
                <option value="">Pilih provinsi</option>
                {provinces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Kota / Kabupaten *</label>
              <select value={city} onChange={(e) => setCity(e.target.value)} disabled={!province} style={inputStyle}>
                <option value="">{province ? 'Pilih kota / kabupaten' : 'Pilih provinsi dulu'}</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          </div>
                );
                case 'age': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Usia *</label>
            {fieldDesc('age')}
            <input type="number" inputMode="numeric" min={10} max={100} value={age} onChange={(e) => setAge(e.target.value)} placeholder="Contoh: 24" style={inputStyle} />
          </div>
                );
                case 'gender': return (
          <div style={{ marginBottom: '18px' }}>
            <label style={labelStyle}>Gender *</label>
            {fieldDesc('gender')}
            <div style={{ display: 'flex', gap: '8px' }}>
              {genderOptions.map((g) => <Pill key={g} label={g === 'male' ? 'Male' : 'Female'} selected={gender === g} onClick={() => setGender(g)} />)}
            </div>
          </div>
                );
                case 'pic': return showPic && (
            <div style={{ marginBottom: '18px' }}>
              <label style={labelStyle}>PIC *</label>
            {fieldDesc('pic')}
              <select value={picUserId} onChange={(e) => setPicUserId(e.target.value)} style={inputStyle}>
                <option value="">Pilih PIC kamu</option>
                {campaign.picOptions!.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </div>
                );
                case 'handleBy': return fields.handleBy && (
            <div style={{ marginBottom: '18px' }}>
              <label style={labelStyle}>Handle by{fields.handleByRequired && ' *'}</label>
              {fieldDesc('handleBy')}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <input value={handleBy} onChange={(e) => setHandleBy(e.target.value)} placeholder="Nama handle by" style={inputStyle} />
                <input value={handleByWa} onChange={(e) => setHandleByWa(e.target.value)} type="tel" inputMode="tel" placeholder="No. WA, mis. 0812..." style={inputStyle} />
              </div>
            </div>
                );
              }
              if (key.startsWith('social:')) {
                const p = key.slice(7);
                return (
                  <div style={{ marginBottom: '18px' }}>
                    {fieldDesc(key)}
                    {isBuzzer ? (
                      <BuzzerSocialField platform={p} max={buzzerMax[p]} minFollowers={minFollowers(p)} accounts={buzzerAccounts[p] ?? [{ username: '', followers: '' }]} onChange={(list) => setBuzzerAccounts((prev) => ({ ...prev, [p]: list }))}
                        askRecentViews={p === 'threads' && askRecentViews} recentViewsRequired={recentViewsRequired} />
                    ) : (
                      <ApplySocialField platform={p} minFollowers={minFollowers(p)} username={socials[p]?.username} followers={socials[p]?.followers} onChange={(patch) => setSocial(p, patch)}
                        {...(p === 'threads' && askRecentViews ? { recentViews, onRecentViews: setRecentViews, recentViewsRequired } : {})} />
                    )}
                  </div>
                );
              }
              if (!custom) return null;
              const f = custom;
              return (
            <div key={f.id} style={{ marginBottom: '18px' }}>
              <label style={{ ...labelStyle, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{f.label}{f.required && ' *'}</label>
              {f.description && <p style={{ fontSize: '0.78rem', color: '#777683', margin: '-2px 0 8px', lineHeight: 1.5, whiteSpace: 'pre-wrap', fontFamily: "var(--font-display)" }}><Linkified text={f.description} /></p>}
              {f.imageUrl && (
                <a href={f.imageUrl} target="_blank" rel="noopener noreferrer" title="Lihat gambar contoh">
                  <img src={f.imageUrl} alt={`Contoh ${f.label}`} style={{ display: 'block', maxWidth: '100%', maxHeight: '260px', borderRadius: '10px', border: '1px solid #e1e0ff', margin: '0 0 10px' }} />
                </a>
              )}
              {f.type === 'file' && (
                <div>
                  <input type="file" accept="image/*,video/*,application/pdf,.doc,.docx" disabled={uploading === f.id} onChange={(e) => void uploadCustomFile(f.id, e.target.files?.[0])} style={{ ...inputStyle, padding: '10px 14px' }} />
                  <p style={{ fontSize: '0.75rem', marginTop: '4px', fontFamily: "var(--font-display)", color: uploadError[f.id] ? '#ba1a1a' : '#777683' }}>
                    {uploading === f.id ? 'Mengupload...' : uploadError[f.id] || (customValues[f.id] ? <>File terupload. <a href={customValues[f.id] as string} target="_blank" rel="noreferrer" style={{ color: '#6728e4' }}>Lihat file</a></> : 'Gambar, video, PDF, atau dokumen, maks. 25MB.')}
                  </p>
                </div>
              )}
              {f.type === 'text' && (
                <input value={(customValues[f.id] as string) || ''} onChange={(e) => setCustomValue(f.id, e.target.value)} style={inputStyle} />
              )}
              {f.type === 'number' && (
                <input type="number" value={(customValues[f.id] as string) || ''} onChange={(e) => setCustomValue(f.id, e.target.value)} style={inputStyle} />
              )}
              {f.type === 'textarea' && (
                <textarea value={(customValues[f.id] as string) || ''} onChange={(e) => setCustomValue(f.id, e.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} />
              )}
              {f.type === 'select' && (
                <select value={(customValues[f.id] as string) || ''} onChange={(e) => setCustomValue(f.id, e.target.value)} style={inputStyle}>
                  <option value="">Pilih salah satu</option>
                  {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              )}
              {f.type === 'checkbox' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {(f.options || []).map((o) => (
                    <Pill key={o} label={o} selected={((customValues[f.id] as string[]) || []).includes(o)} onClick={() => toggleCustomCheckbox(f.id, o)} />
                  ))}
                </div>
              )}
            </div>
              );
            })();
            return (
              <Fragment key={key}>
                {block}
                {key === lastContactKey && foundNote && (
                <p role="status" style={{ marginTop: '-8px', marginBottom: '18px', padding: '10px 14px', borderRadius: '10px', fontSize: '0.8rem', lineHeight: 1.5, fontFamily: "var(--font-display)", background: foundNote.warn ? '#ffdad6' : '#f0eeff', color: foundNote.warn ? '#93000a' : '#4a2a9e' }}>
                  {foundNote.text}
                </p>
                )}
              </Fragment>
            );
          })}

          {submitError && <p role="alert" style={{ color: '#ba1a1a', fontSize: '0.85rem', marginBottom: '16px', fontFamily: "var(--font-display)" }}>{submitError}</p>}

          <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', justifyContent: 'center', fontSize: '1rem', padding: '16px', marginTop: '8px', opacity: loading ? 0.7 : 1 }}>
            {loading ? 'Mendaftar...' : 'Daftar Sekarang'}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
}
