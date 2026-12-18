import { useEffect, useRef, useState } from 'react';
import BuzzerSocialField from '../../components/BuzzerSocialField';
import { Plus, Trash2, Copy, ArrowUp, ArrowDown, X, Circle, Square, GripHorizontal, Lock, Undo2, Pencil, ImagePlus } from 'lucide-react';
import api from '../../lib/api';
import { NICHES } from '../../lib/niches';
import { AGE_FIELD_ID, GENDER_FIELD_ID, PLATFORM_LABELS, applyOrder, defaultApplyKeys, talentConfirmLast } from '../../lib/applyForm';
import ApplySocialField from '../../components/ApplySocialField';
import CopyFormPicker from './CopyFormPicker';

export type CustomFieldType = 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'file';
/** description = keterangan opsional dari admin, tampil di bawah judul pertanyaan di form apply */
export interface CustomField { id: string; label: string; description?: string; type: CustomFieldType; required: boolean; options?: string[]; imageUrl?: string }
/** Field default form Apply: Nama/WA/Email selalu ada; PIC & Handle by bisa dihapus admin.
 * order = urutan semua field (default + custom id) hasil drag, lihat lib/applyForm.ts */
export interface ApplyFields { pic: boolean; handleBy: boolean; handleByRequired: boolean; niches?: boolean; nichesRequired?: boolean; threadsRecentViewsRequired?: boolean; age?: boolean; gender?: boolean; order?: string[]; descriptions?: Record<string, string> }
const DEFAULT_APPLY_FIELDS: ApplyFields = { pic: true, handleBy: true, handleByRequired: false };

const TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Jawaban Singkat', textarea: 'Paragraf', number: 'Angka',
  select: 'Pilihan Ganda', checkbox: 'Kotak Centang', file: 'Upload File/Gambar',
};
const ANSWER_PLACEHOLDER: Partial<Record<CustomFieldType, string>> = {
  text: 'Teks jawaban singkat', textarea: 'Teks jawaban panjang', number: 'Jawaban angka', file: '⤒ Upload file / gambar',
};
const isChoice = (t: CustomFieldType) => t === 'select' || t === 'checkbox';
const font = "var(--font-display)";
const iconBtn: React.CSSProperties = {
  padding: '8px', background: 'none', border: 'none', borderRadius: '50%', color: '#5f6368', cursor: 'pointer', display: 'flex',
};

/** Gambar contoh di pertanyaan (mis. contoh screenshot yang benar), tampil di form Apply di bawah keterangan */
function ExampleImage({ url, onChange }: { url?: string; onChange: (url: string | undefined) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/admin/campaigns/form-image', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      onChange(res.data.url);
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal upload gambar.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ flex: '1 1 100%' }}>
      {url ? (
        <div style={{ position: 'relative', display: 'inline-block' }}>
          <img src={url} alt="Contoh" style={{ display: 'block', maxWidth: '260px', maxHeight: '200px', borderRadius: '8px', border: '1px solid #e1e0ff' }} />
          <button type="button" onClick={() => onChange(undefined)} title="Hapus gambar contoh" aria-label="Hapus gambar contoh"
            style={{ position: 'absolute', top: '6px', right: '6px', width: '26px', height: '26px', borderRadius: '50%', border: 'none', background: 'rgba(25,28,32,0.7)', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '999px', border: '1px dashed #c9b6f7', color: '#6728e4', fontSize: '0.78rem', fontWeight: 700, fontFamily: "var(--font-display)", cursor: busy ? 'wait' : 'pointer' }}>
          <ImagePlus size={14} /> {busy ? 'Mengupload...' : 'Tambah gambar contoh'}
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} style={{ display: 'none' }} />
        </label>
      )}
      {error && <p role="alert" style={{ color: '#ba1a1a', fontSize: '0.75rem', marginTop: '4px' }}>{error}</p>}
    </div>
  );
}

/** Buang pertanyaan tanpa judul & opsi kosong sebelum disimpan */
// eslint-disable-next-line react-refresh/only-export-components
export const cleanFields = (fields: CustomField[]): CustomField[] =>
  fields
    .filter((f) => f.label.trim())
    .map((f) => ({
      ...f,
      label: f.label.trim(),
      description: f.description?.trim() || undefined,
      options: isChoice(f.type) ? (f.options || []).map((o) => o.trim()).filter(Boolean) : [],
    }));

interface Props {
  /** Tanpa campaignId = mode lokal (wizard buat campaign): tidak ada tombol simpan, state dilapor lewat onChange */
  campaignId?: string;
  onChange?: (fields: CustomField[], applyFields: ApplyFields) => void;
  initial: CustomField[];
  initialApplyFields?: ApplyFields;
  /** Platform di kriteria campaign, tiap platform jadi field wajib username + followers di form apply */
  platforms?: string[];
  /** Campaign buzzer: maks akun per platform (platform 0/kosong tidak ditanya) */
  buzzerMax?: Record<string, number | undefined>;
  /** Min. followers per platform dari kriteria, ditampilkan sebagai keterangan di label */
  minFollowers?: Record<string, number | string | undefined>;
  /** Kriteria provinsi/kota terisi → field Provinsi & Kota muncul (wajib) di form apply */
  askDomicile?: boolean;
  /** Pilihan usia / gender dari kriteria campaign (tahap 1); ada isi = field ditanya sebagai pilihan */
  askAge?: boolean;
  genders?: string[];
  /** Niche yang dipilih di kriteria campaign, jadi opsi Niche di form apply */
  niches?: string[];
  /** Semua akun PIC terdaftar + yang dicentang untuk campaign ini (jadi opsi dropdown PIC di form) */
  pics: { _id: string; name: string; email: string }[];
  assignedPicIds: string[];
  onTogglePic: (pic: { _id: string; name: string; email: string; phone: string }, on: boolean) => Promise<void>;
  onSaved?: (fields: CustomField[], applyFields: ApplyFields) => void;
  /** Usia/gender dari kriteria campaign diubah jadi pertanyaan biasa: kriteria lama dimatikan */
  onConvertCriteria?: (key: 'age' | 'gender') => void;
  /** Kriteria campaign: field Recent Views Threads aktif */
  threadsRecentViews?: boolean;
}

const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', color: '#191c20', fontFamily: font, cursor: 'pointer' }}>
    {label}
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ position: 'absolute', opacity: 0, width: 0, height: 0 }} />
    <span style={{ width: '36px', height: '20px', borderRadius: '10px', background: checked ? '#c9b6f7' : '#c7c8cf', position: 'relative', transition: 'background .15s' }}>
      <span style={{ position: 'absolute', top: '2px', left: checked ? '18px' : '2px', width: '16px', height: '16px', borderRadius: '50%', background: checked ? '#6728e4' : 'white', boxShadow: '0 1px 3px rgba(0,0,0,.3)', transition: 'left .15s' }} />
    </span>
  </label>
);

const defaultCard: React.CSSProperties = { background: 'white', borderRadius: '12px', border: '1px solid #e1e0ff', marginBottom: '12px', padding: '16px 24px' };
const autoGrow = (el: HTMLTextAreaElement | null) => {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};
const answerLine = (w: string, text: string) => (
  <p style={{ fontSize: '0.85rem', color: '#9a99a6', borderBottom: '1px dotted #c7c8cf', paddingBottom: '6px', width: w, marginTop: '10px', fontFamily: font }}>{text}</p>
);

/** Builder pertanyaan tambahan form Apply, pengalaman ala Google Forms (AD-47). */
export default function CustomFormBuilder({ campaignId, onChange, initial, initialApplyFields, platforms: allPlatforms = [], buzzerMax, minFollowers = {}, askDomicile = false, askAge = false, genders = [], niches = [], pics, assignedPicIds, onTogglePic, onSaved, onConvertCriteria, threadsRecentViews = false }: Props) {
  const [fields, setFields] = useState<CustomField[]>(initial);
  const [applyFields, setApplyFields] = useState<ApplyFields>(initialApplyFields ?? DEFAULT_APPLY_FIELDS);
  const [saved, setSaved] = useState(JSON.stringify([initial, initialApplyFields ?? DEFAULT_APPLY_FIELDS]));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focusOpt, setFocusOpt] = useState<string | null>(null);
  // Drag cuma aktif kalau mulai dari handle, supaya select teks di input tetap normal
  const [handleId, setHandleId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const nicheOptions = niches.length ? niches : NICHES;
  // Buzzer: cuma platform yang diberi maks akun yang ditanya (sama dengan form Apply publik)
  const isBuzzer = allPlatforms.some((p) => Number(buzzerMax?.[p]) > 0);
  const platforms = isBuzzer ? allPlatforms.filter((p) => Number(buzzerMax?.[p]) > 0) : allPlatforms;
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [picBusy, setPicBusy] = useState<string | null>(null);
  const [picError, setPicError] = useState('');

  const togglePic = async (pic: Props['pics'][number], on: boolean) => {
    setPicBusy(pic._id);
    setPicError('');
    try {
      await onTogglePic(pic as Parameters<Props['onTogglePic']>[0], on);
    } catch {
      setPicError(`Gagal ${on ? 'menambahkan' : 'melepas'} ${pic.name}. Coba lagi.`);
    } finally {
      setPicBusy(null);
    }
  };
  // Satu per satu (endpoint assign per PIC), berhenti di PIC pertama yang gagal
  const toggleAllPics = async (on: boolean) => {
    for (const p of pics.filter((x) => assignedPicIds.includes(x._id) !== on)) {
      setPicBusy(p._id);
      setPicError('');
      try {
        await onTogglePic(p as Parameters<Props['onTogglePic']>[0], on);
      } catch {
        setPicError(`Gagal ${on ? 'menambahkan' : 'melepas'} ${p.name}. Coba lagi.`);
        break;
      }
    }
    setPicBusy(null);
  };
  // Lepas mouse di mana pun (bukan cuma di atas grip) mematikan mode drag; kalau tidak, kartu tetap
  // draggable dan input judul/keterangan di dalamnya tidak bisa diklik/diseleksi.
  useEffect(() => {
    const release = () => setHandleId(null);
    window.addEventListener('mouseup', release);
    return () => window.removeEventListener('mouseup', release);
  }, []);
  useEffect(() => { onChange?.(fields, applyFields); }, [fields, applyFields]); // eslint-disable-line react-hooks/exhaustive-deps
  // Undo: snapshot sebelum tiap perubahan (ketikan beruntun digabung per 700ms), maks 50 langkah
  const history = useRef<{ stack: [CustomField[], ApplyFields][]; prev: [CustomField[], ApplyFields]; at: number; undoing: boolean }>({ stack: [], prev: [initial, initialApplyFields ?? DEFAULT_APPLY_FIELDS], at: 0, undoing: false });
  const [canUndo, setCanUndo] = useState(false);
  useEffect(() => {
    const h = history.current;
    if (h.prev[0] === fields && h.prev[1] === applyFields) return;
    if (h.undoing) h.undoing = false;
    else if (Date.now() - h.at > 700) { h.stack = [...h.stack.slice(-49), h.prev]; h.at = Date.now(); }
    else h.at = Date.now();
    h.prev = [fields, applyFields];
    setCanUndo(h.stack.length > 0);
  }, [fields, applyFields]);
  const undo = () => {
    const h = history.current;
    const last = h.stack.pop();
    if (!last) return;
    h.undoing = true;
    h.at = 0;
    setFields(last[0]);
    setApplyFields(last[1]);
    setCanUndo(h.stack.length > 0);
  };
  // Cmd/Ctrl+Z di luar kolom teks (di dalam kolom teks tetap undo ketikan bawaan browser)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const dirty = JSON.stringify([fields, applyFields]) !== saved;
  const setApply = (patch: Partial<ApplyFields>) => setApplyFields((a) => ({ ...a, ...patch }));

  const update = (id: string, patch: Partial<CustomField>) =>
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  // Pertanyaan baru disisipkan di bawah kartu yang sedang aktif, seperti Google Forms
  const insertAfterActive = (field: CustomField) => {
    setFields((prev) => {
      const idx = prev.findIndex((f) => f.id === activeId);
      const at = idx === -1 ? prev.length : idx + 1;
      return [...prev.slice(0, at), field, ...prev.slice(at)];
    });
    setActiveId(field.id);
  };


  const duplicate = (f: CustomField) => insertAfterActive({ ...f, id: crypto.randomUUID(), options: [...(f.options || [])] });

  const remove = (id: string) => {
    setFields((prev) => prev.filter((f) => f.id !== id));
    setActiveId(null);
  };

  // Urutan semua kartu (default + custom); PIC/Handle by yang dihapus tidak ikut, balik ke posisi default kalau dikembalikan
  const keys = talentConfirmLast(applyOrder(applyFields.order, defaultApplyKeys({ askDomicile, platforms, customIds: fields.map((f) => f.id), age: askAge || applyFields.age, gender: genders.length > 0 || applyFields.gender }))
    .filter((k) => (k !== 'pic' || applyFields.pic) && (k !== 'handleBy' || applyFields.handleBy) && (k !== 'niches' || applyFields.niches !== false)), fields);
  // Pertanyaan baru tepat di bawah kartu `after` (field default maupun custom); tanpa `after` = paling bawah
  const addField = (after = activeId ?? keys[keys.length - 1], preset?: CustomField, apply?: Partial<ApplyFields>) => {
    const field = preset ?? { id: crypto.randomUUID(), label: '', type: 'select', required: false, options: ['Opsi 1'] };
    const at = keys.indexOf(after ?? '');
    setFields((prev) => [...prev, field]);
    setApply({ ...apply, order: at === -1 ? [...keys, field.id] : [...keys.slice(0, at + 1), field.id, ...keys.slice(at + 1)] });
    setActiveId(field.id);
  };
  // Usia & gender = pertanyaan biasa (id tetap, jawaban lama Application.age/gender ikut tampil di kolomnya)
  const presetField = (key: 'age' | 'gender'): CustomField => key === 'age'
    ? { id: AGE_FIELD_ID, label: 'Usia', type: 'number', required: true, description: applyFields.descriptions?.age }
    : { id: GENDER_FIELD_ID, label: 'Gender', type: 'select', required: true, options: (genders.length ? genders : ['male', 'female']).map((g) => (g === 'male' ? 'Male' : 'Female')), description: applyFields.descriptions?.gender };
  // Field usia/gender bawaan (kriteria / toggle lama) diganti pertanyaan biasa di posisi yang sama
  const convertFixed = (key: 'age' | 'gender') => {
    addField(key, presetField(key), applyFields[key] ? { [key]: false } : undefined);
    if (!applyFields[key]) onConvertCriteria?.(key);
  };
  const hasField = (id: string) => fields.some((f) => f.id === id);
  const addBtn = (key: string) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); addField(key); }} title="Tambah pertanyaan di bawah ini" aria-label="Tambah pertanyaan di bawah ini" style={iconBtn}><Plus size={18} /></button>
  );
  const reorder = (from: number, to: number) => {
    if (from === -1 || to < 0 || to >= keys.length || from === to) return;
    const next = [...keys];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setApply({ order: next });
  };
  const move = (key: string, dir: -1 | 1) => reorder(keys.indexOf(key), keys.indexOf(key) + dir);
  // Reorder live saat kartu yang di-drag melewati kartu lain
  const dragOver = (overKey: string) => reorder(keys.indexOf(dragId ?? ''), keys.indexOf(overKey));

  // Kartu bisa di-drag, tapi drag cuma mulai dari handle supaya select teks di input tetap normal
  const dragProps = (key: string) => ({
    draggable: handleId === key,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; setDragId(key); },
    onDragOver: (e: React.DragEvent) => { if (!dragId) return; e.preventDefault(); dragOver(key); },
    onDragEnd: () => { setDragId(null); setHandleId(null); },
  });
  const grip = (key: string) => (
    <div
      title="Geser untuk mengubah urutan"
      onMouseDown={() => setHandleId(key)}
      onMouseUp={() => setHandleId(null)}
      style={{ display: 'flex', justifyContent: 'center', color: '#b0afba', cursor: dragId ? 'grabbing' : 'grab', padding: '2px 0 6px', margin: '-12px 0 0' }}
    >
      <GripHorizontal size={18} />
    </div>
  );
  const lockedTag = (
    <span title="Field default, tidak bisa dihapus" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', color: '#777683', fontFamily: font, whiteSpace: 'nowrap' }}>
      <Lock size={13} /> Wajib
    </span>
  );
  // Penanda kartu bisa diedit (klik kartu mana pun juga bisa), tampil saat kartu tidak aktif
  const editBtn = (key: string, what: string) => activeId === key ? null : (
    <button type="button" onClick={(e) => { e.stopPropagation(); setActiveId(key); }} title={`Edit ${what}`}
      style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 10px', borderRadius: '999px', border: '1px solid #e1e0ff', background: 'white', color: '#6728e4', fontSize: '0.74rem', fontWeight: 700, fontFamily: font, cursor: 'pointer', whiteSpace: 'nowrap' }}>
      <Pencil size={13} /> Edit
    </button>
  );
  const fieldTitle = (text: string, required = true) => (
    <p style={{ fontFamily: font, fontSize: '0.95rem', color: '#191c20' }}>{text}{required && <span style={{ color: '#d93025' }}> *</span>}</p>
  );
  // Keterangan opsional field default: klik kartu → muncul kolom isian, kartu tidak aktif cukup tampilkan teksnya
  const setDesc = (key: string, value: string) => setApply({ descriptions: { ...applyFields.descriptions, [key]: value } });
  const descBlock = (key: string) => activeId === key ? (
    <textarea
      autoFocus
      value={applyFields.descriptions?.[key] ?? ''}
      onChange={(e) => setDesc(key, e.target.value)}
      placeholder="Keterangan (opsional), tampil di bawah judul field"
      rows={2}
      style={{ width: '100%', margin: '0 0 10px', padding: '8px 2px', border: 'none', borderBottom: '1px solid #e1e0ff', fontSize: '0.82rem', fontFamily: font, color: '#464652', outline: 'none', resize: 'vertical' }}
    />
  ) : applyFields.descriptions?.[key] ? (
    <p style={{ fontFamily: font, fontSize: '0.8rem', color: '#777683', margin: '-4px 0 10px', whiteSpace: 'pre-wrap' }}>{applyFields.descriptions[key]}</p>
  ) : null;
  const cardProps = (key: string) => ({
    ...dragProps(key),
    onClick: () => setActiveId(key),
    style: {
      ...defaultCard, opacity: dragId === key ? 0.5 : 1, cursor: activeId === key ? 'default' : 'pointer',
      borderLeft: activeId === key ? '6px solid #6728e4' : '1px solid #e1e0ff', boxShadow: activeId === key ? '0 4px 16px rgba(107,46,232,0.12)' : 'none',
    } as React.CSSProperties,
  });

  const fixedCard = (key: string, title: string, body: React.ReactNode, required = true) => (
    <div key={key} {...cardProps(key)}>
      {grip(key)}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '10px' }}>
        {fieldTitle(title, required)}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>{editBtn(key, 'keterangan')}{required && lockedTag}{addBtn(key)}</div>
      </div>
      {descBlock(key)}
      {body}
    </div>
  );

  const changeType = (f: CustomField, type: CustomFieldType) =>
    update(f.id, { type, options: isChoice(type) && !(f.options || []).length ? ['Opsi 1'] : f.options });

  const setOption = (f: CustomField, idx: number, value: string) =>
    update(f.id, { options: (f.options || []).map((o, i) => (i === idx ? value : o)) });

  const addOption = (f: CustomField, after?: number) => {
    const opts = [...(f.options || [])];
    const at = after === undefined ? opts.length : after + 1;
    opts.splice(at, 0, `Opsi ${opts.length + 1}`);
    update(f.id, { options: opts });
    setFocusOpt(`${f.id}:${at}`);
  };

  // Paste daftar banyak baris (mis. dari chat/Google Form) → tiap baris jadi satu opsi; nomor/bullet di depan dibuang
  const pasteOptions = (e: React.ClipboardEvent<HTMLInputElement>, f: CustomField, idx: number) => {
    const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:\d+[.)]|[-•*])\s+/, '').trim()).filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const opts = [...(f.options || [])];
    opts.splice(idx, 1, ...lines);
    update(f.id, { options: opts });
  };

  const removeOption = (f: CustomField, idx: number) =>
    update(f.id, { options: (f.options || []).filter((_, i) => i !== idx) });

  // Autosave (mode campaign): simpan otomatis 800ms setelah berhenti mengedit. State lokal tidak ditimpa
  // hasil server, supaya ketikan yang sedang berjalan & pertanyaan yang belum berjudul tidak hilang.
  // Simpan berantai (satu per satu) lewat saveChain, isi diambil dari latest saat giliran jalan.
  const latest = useRef({ fields, applyFields });
  useEffect(() => { latest.current = { fields, applyFields }; }, [fields, applyFields]);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const save = () => {
    saveChain.current = saveChain.current.then(async () => {
      const { fields: f, applyFields: a } = latest.current;
      const snapshot = JSON.stringify([f, a]);
      setSaving(true);
      try {
        const cleaned = cleanFields(f);
        const res = await api.patch(`/admin/campaigns/${campaignId}`, { customFields: cleaned, applyFields: a });
        setSaved(snapshot);
        setStatus(null);
        onSaved?.(res.data.customFields || cleaned, res.data.applyFields ?? a);
      } catch {
        setStatus({ ok: false, text: 'Gagal menyimpan otomatis.' });
      } finally {
        setSaving(false);
      }
    });
    return saveChain.current;
  };
  const snapshotNow = JSON.stringify([fields, applyFields]);
  useEffect(() => {
    if (!campaignId || snapshotNow === saved) return;
    const t = window.setTimeout(() => void save(), 800);
    return () => window.clearTimeout(t);
  }, [snapshotNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pindah tab/halaman sebelum 800ms lewat: perubahan terakhir tetap dikirim
  const savedRef = useRef(saved);
  useEffect(() => { savedRef.current = saved; }, [saved]);
  useEffect(() => () => {
    if (campaignId && JSON.stringify([latest.current.fields, latest.current.applyFields]) !== savedRef.current) void save();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fb-wrap" style={{ maxWidth: '820px', margin: '0 auto', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #e1e0ff', borderTop: '10px solid #6728e4', padding: '22px 24px', marginBottom: '12px' }}>
        <p style={{ fontFamily: font, fontWeight: 700, fontSize: '1.4rem', color: '#191c20', marginBottom: '6px' }}>Form Kustom Pendaftaran</p>
        <p style={{ fontSize: '0.82rem', color: '#777683' }}>
          Field default di bawah otomatis ada di form Apply. Nama, WhatsApp, dan Email wajib; Niche, PIC, dan Handle by boleh dihapus; Provinsi & Kota
          muncul (wajib) kalau kriteria provinsi/kota diisi di tahap 1; username + followers
          muncul otomatis untuk tiap platform yang dipilih di kriteria campaign (tahap 1).
          Tambahkan pertanyaan lain sesuai kebutuhan campaign.
        </p>
        <CopyFormPicker excludeId={campaignId} onApply={(f, a) => { setFields(f); setApplyFields(a); setActiveId(null); }} />
      </div>

      {keys.map((key, i) => {
        switch (key) {
          case 'name': return fixedCard(key, 'Nama Lengkap', answerLine('50%', 'Teks jawaban singkat'));
          case 'phone': return fixedCard(key, 'Nomor WhatsApp', answerLine('50%', '08xxxxxxxxxx'));
          case 'email': return fixedCard(key, 'Email', answerLine('50%', 'you@email.com'));
          case 'niches': return (
        <div key="niches" {...cardProps('niches')}>
          {grip('niches')}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '10px' }}>
            {fieldTitle('Niche', applyFields.nichesRequired !== false)}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>{editBtn('niches', 'keterangan')}{addBtn('niches')}<button onClick={() => setApply({ niches: false })} title="Hapus field Niche dari form" style={iconBtn}><Trash2 size={18} /></button></div>
          </div>
          {descBlock('niches')}
            <>
              <p style={{ fontSize: '0.76rem', color: '#777683', fontFamily: font, margin: '-4px 0 10px' }}>Opsi dari niche di kriteria campaign (tahap 1) + Lainnya, boleh pilih lebih dari satu.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {nicheOptions.map((n) => (
                  <span key={n} style={{ padding: '7px 14px', borderRadius: '999px', background: '#e1e0ff', color: '#6728e4', fontSize: '0.78rem', fontWeight: 600, fontFamily: font }}>{n}</span>
                ))}
                {!nicheOptions.includes('Lainnya') && <span style={{ padding: '7px 14px', borderRadius: '999px', background: '#e1e0ff', color: '#6728e4', fontSize: '0.78rem', fontWeight: 600, fontFamily: font }}>Lainnya</span>}
              </div>
            </>
          <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #e1e0ff', paddingTop: '8px', marginTop: '12px' }}>
            <Toggle label="Wajib diisi" checked={applyFields.nichesRequired !== false} onChange={(v) => setApply({ nichesRequired: v })} />
          </div>
        </div>
          );
          case 'domicile': return fixedCard(key, 'Provinsi & Kota / Kabupaten Domisili', (
            <div style={{ display: 'flex', gap: '16px' }}>{answerLine('40%', 'Pilih provinsi ▾')}{answerLine('40%', 'Pilih kota / kabupaten ▾')}</div>
          ));
          case 'age': case 'gender': return fixedCard(key, key === 'age' ? 'Usia' : 'Gender', (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {answerLine('40%', key === 'age' ? 'Angka, mis. 24' : (genders.length ? genders : ['male', 'female']).map((g) => (g === 'male' ? 'Male' : 'Female')).join(' / '))}
              <button type="button" onClick={(e) => { e.stopPropagation(); convertFixed(key); }}
                style={{ padding: '6px 12px', borderRadius: '999px', border: '1.5px solid #6728e4', background: 'white', color: '#6728e4', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', fontFamily: font }}>
                Ubah jadi pertanyaan bisa diedit
              </button>
            </div>
          ));
          case 'pic': return (
        <div key="pic" {...cardProps('pic')}>
          {grip('pic')}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <p style={{ fontFamily: font, fontSize: '0.95rem', color: '#191c20' }}>PIC{assignedPicIds.length > 0 && <span style={{ color: '#d93025' }}> *</span>}</p>
            <div style={{ display: 'flex' }}>{addBtn('pic')}<button onClick={() => setApply({ pic: false })} title="Hapus field PIC dari form" style={iconBtn}><Trash2 size={18} /></button></div>
          </div>
          {descBlock('pic')}
          <p style={{ fontSize: '0.78rem', color: '#777683', fontFamily: font, margin: '4px 0 8px' }}>
            Centang PIC yang jadi pilihan di form campaign ini (tersimpan otomatis). Tanpa PIC tercentang, field ini tidak tampil di form.
          </p>
          {pics.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: '#9a99a6', fontFamily: font }}>Belum ada akun PIC terdaftar. PIC daftar sendiri lewat halaman /login, lalu muncul di sini.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '38px', borderBottom: '1px solid #f0eeff', cursor: picBusy ? 'wait' : 'pointer' }}>
                <input type="checkbox" checked={pics.every((p) => assignedPicIds.includes(p._id))} disabled={Boolean(picBusy)} onChange={(e) => void toggleAllPics(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#6728e4' }} />
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#191c20', fontFamily: font }}>Pilih semua PIC</span>
              </label>
              {pics.map((p) => {
                const on = assignedPicIds.includes(p._id);
                return (
                  <label key={p._id} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '38px', cursor: picBusy ? 'wait' : 'pointer', opacity: picBusy === p._id ? 0.5 : 1 }}>
                    <input type="checkbox" checked={on} disabled={Boolean(picBusy)} onChange={(e) => void togglePic(p, e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#6728e4' }} />
                    <span style={{ fontSize: '0.88rem', color: '#191c20', fontFamily: font }}>{p.name}</span>
                    <span style={{ fontSize: '0.76rem', color: '#9a99a6', fontFamily: font, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.email}</span>
                  </label>
                );
              })}
            </div>
          )}
          {picError && <p role="alert" style={{ color: '#ba1a1a', fontSize: '0.78rem', fontFamily: font, marginTop: '6px' }}>{picError}</p>}
        </div>
          );
          case 'handleBy': return (
        <div key="handleBy" {...cardProps('handleBy')}>
          {grip('handleBy')}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <p style={{ fontFamily: font, fontSize: '0.95rem', color: '#191c20' }}>Handle by{applyFields.handleByRequired && <span style={{ color: '#d93025' }}> *</span>}</p>
            <div style={{ display: 'flex' }}>{addBtn('handleBy')}<button onClick={() => setApply({ handleBy: false })} title="Hapus field Handle by dari form" style={iconBtn}><Trash2 size={18} /></button></div>
          </div>
          {descBlock('handleBy')}
          {answerLine('50%', 'Nama HB + nomor WA')}
          <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #e1e0ff', paddingTop: '8px', marginTop: '12px' }}>
            <Toggle label="Wajib diisi" checked={applyFields.handleByRequired} onChange={(v) => setApply({ handleByRequired: v })} />
          </div>
        </div>
          );
        }
        if (key.startsWith('social:')) {
          const p = key.slice(7);
          const rv = p === 'threads' && threadsRecentViews;
          const rvRequired = applyFields.threadsRecentViewsRequired !== false;
          return fixedCard(key, `Username & Followers ${PLATFORM_LABELS[p] ?? p}`, <>
            {isBuzzer
              ? <BuzzerSocialField platform={p} max={Number(buzzerMax?.[p])} minFollowers={minFollowers[p]} accounts={[]} askRecentViews={rv} recentViewsRequired={rvRequired} />
              : <ApplySocialField platform={p} minFollowers={minFollowers[p]} {...(rv ? { recentViews: '', recentViewsRequired: rvRequired } : {})} />}
            {rv && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #e1e0ff', paddingTop: '8px', marginTop: '12px' }}>
                <Toggle label="Recent Views wajib diisi" checked={rvRequired} onChange={(v) => setApply({ threadsRecentViewsRequired: v })} />
              </div>
            )}
          </>);
        }
        const f = fields.find((x) => x.id === key);
        if (!f) return null;
        const active = f.id === activeId;
        return (
          <div
            key={f.id}
            onClick={() => setActiveId(f.id)}
            {...dragProps(f.id)}
            style={{
              opacity: dragId === f.id ? 0.5 : 1,
              background: 'white', borderRadius: '12px', border: '1px solid #e1e0ff', marginBottom: '12px', cursor: active ? 'default' : 'pointer',
              borderLeft: active ? '6px solid #6728e4' : '6px solid transparent', boxShadow: active ? '0 4px 16px rgba(107,46,232,0.12)' : 'none',
              padding: '4px 24px 8px',
            }}
          >
            <div style={{ marginTop: '12px' }}>{grip(f.id)}</div>
            {active ? (
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '16px' }}>
                {/* Textarea yang tinggi-nya ikut isi: judul panjang turun ke baris berikut, Enter = baris baru */}
                <textarea
                  autoFocus={!f.label}
                  rows={1}
                  ref={autoGrow}
                  value={f.label}
                  onChange={(e) => { autoGrow(e.target); update(f.id, { label: e.target.value }); }}
                  placeholder="Pertanyaan"
                  style={{ flex: '1 1 280px', padding: '14px', background: '#f6f5ff', border: 'none', borderBottom: '2px solid #6728e4', borderRadius: '4px 4px 0 0', fontSize: '0.95rem', fontFamily: font, outline: 'none', resize: 'none', overflow: 'hidden', lineHeight: 1.4 }}
                />
                <select
                  value={f.type}
                  onChange={(e) => changeType(f, e.target.value as CustomFieldType)}
                  style={{ flex: '0 0 200px', padding: '13px 12px', borderRadius: '6px', border: '1px solid #c7c8cf', fontSize: '0.85rem', fontFamily: font, color: '#191c20', background: 'white' }}
                >
                  {(Object.keys(TYPE_LABELS) as CustomFieldType[]).map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                </select>
                <textarea
                  ref={autoGrow}
                  value={f.description ?? ''}
                  onChange={(e) => { autoGrow(e.target); update(f.id, { description: e.target.value }); }}
                  placeholder="Keterangan (opsional), tampil di bawah judul pertanyaan"
                  rows={1}
                  style={{ flex: '1 1 100%', padding: '8px 2px', border: 'none', borderBottom: '1px solid #e1e0ff', fontSize: '0.82rem', fontFamily: font, color: '#464652', outline: 'none', resize: 'none', overflow: 'hidden', lineHeight: 1.5 }}
                />
                <ExampleImage url={f.imageUrl} onChange={(imageUrl) => update(f.id, { imageUrl })} />
              </div>
            ) : (
              <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontFamily: font, fontSize: '0.95rem', color: f.label ? '#191c20' : '#9a99a6', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {f.label || 'Pertanyaan tanpa judul'}
                    {f.required && <span style={{ color: '#d93025' }}> *</span>}
                  </p>
                  {f.description && <p style={{ fontFamily: font, fontSize: '0.8rem', color: '#777683', marginTop: '4px', whiteSpace: 'pre-wrap' }}>{f.description}</p>}
                  {f.imageUrl && <img src={f.imageUrl} alt="Contoh" style={{ display: 'block', maxWidth: '220px', maxHeight: '160px', borderRadius: '8px', marginTop: '8px', border: '1px solid #e1e0ff' }} />}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>{editBtn(f.id, 'judul & keterangan')}{addBtn(f.id)}</div>
              </div>
            )}

            {isChoice(f.type) ? (
              <div style={{ marginBottom: '12px' }}>
                {(f.options || []).map((o, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '38px' }}>
                    {f.type === 'select' ? <Circle size={18} color="#b0afba" /> : <Square size={18} color="#b0afba" />}
                    {active ? (
                      <>
                        <input
                          autoFocus={focusOpt === `${f.id}:${idx}`}
                          onFocus={(e) => { e.target.select(); setFocusOpt(null); }}
                          value={o}
                          onChange={(e) => setOption(f, idx, e.target.value)}
                          onPaste={(e) => pasteOptions(e, f, idx)}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(f, idx); } }}
                          style={{ flex: 1, padding: '6px 0', border: 'none', borderBottom: '1px solid transparent', fontSize: '0.88rem', fontFamily: font, outline: 'none' }}
                          onMouseEnter={(e) => (e.currentTarget.style.borderBottomColor = '#e1e0ff')}
                          onMouseLeave={(e) => (e.currentTarget.style.borderBottomColor = 'transparent')}
                        />
                        {(f.options || []).length > 1 && (
                          <button onClick={() => removeOption(f, idx)} title="Hapus opsi" style={iconBtn}><X size={18} /></button>
                        )}
                      </>
                    ) : (
                      <span style={{ fontSize: '0.88rem', color: '#464652', fontFamily: font }}>{o}</span>
                    )}
                  </div>
                ))}
                {active && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '38px' }}>
                    {f.type === 'select' ? <Circle size={18} color="#b0afba" /> : <Square size={18} color="#b0afba" />}
                    <button onClick={() => addOption(f)} style={{ background: 'none', border: 'none', padding: '6px 0', color: '#777683', fontSize: '0.88rem', fontFamily: font, cursor: 'pointer' }}>
                      Tambah opsi
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: '0.85rem', color: '#9a99a6', borderBottom: '1px dotted #c7c8cf', paddingBottom: '6px', width: f.type === 'textarea' ? '80%' : '50%', marginBottom: '20px', fontFamily: font }}>
                {ANSWER_PLACEHOLDER[f.type]}
              </p>
            )}

            {active && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '2px', borderTop: '1px solid #e1e0ff', paddingTop: '6px' }}>
                <button onClick={() => move(f.id, -1)} disabled={i === 0} title="Pindah ke atas" style={{ ...iconBtn, opacity: i === 0 ? 0.3 : 1 }}><ArrowUp size={18} /></button>
                <button onClick={() => move(f.id, 1)} disabled={i === keys.length - 1} title="Pindah ke bawah" style={{ ...iconBtn, opacity: i === keys.length - 1 ? 0.3 : 1 }}><ArrowDown size={18} /></button>
                {addBtn(f.id)}
                <button onClick={(e) => { e.stopPropagation(); duplicate(f); }} title="Duplikat" style={iconBtn}><Copy size={18} /></button>
                <button onClick={(e) => { e.stopPropagation(); remove(f.id); }} title="Hapus" style={iconBtn}><Trash2 size={18} /></button>
                <span style={{ width: '1px', height: '28px', background: '#e1e0ff', margin: '0 10px' }} />
                <Toggle label="Wajib diisi" checked={f.required} onChange={(v) => update(f.id, { required: v })} />
              </div>
            )}
          </div>
        );
      })}

      {(!applyFields.pic || !applyFields.handleBy || applyFields.niches === false) && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {applyFields.niches === false && (
            <button onClick={() => setApply({ niches: true })} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '999px', border: '1px solid #c9b6f7', background: 'white', color: '#6728e4', fontSize: '0.78rem', fontWeight: 700, fontFamily: font, cursor: 'pointer' }}>
              <Undo2 size={14} /> Kembalikan field Niche
            </button>
          )}
          {!applyFields.pic && (
            <button onClick={() => setApply({ pic: true })} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '999px', border: '1px solid #c9b6f7', background: 'white', color: '#6728e4', fontSize: '0.78rem', fontWeight: 700, fontFamily: font, cursor: 'pointer' }}>
              <Undo2 size={14} /> Kembalikan field PIC
            </button>
          )}
          {!applyFields.handleBy && (
            <button onClick={() => setApply({ handleBy: true })} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '999px', border: '1px solid #c9b6f7', background: 'white', color: '#6728e4', fontSize: '0.78rem', fontWeight: 700, fontFamily: font, cursor: 'pointer' }}>
              <Undo2 size={14} /> Kembalikan field Handle by
            </button>
          )}
        </div>
      )}

      <div style={{ position: 'sticky', bottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', background: 'white', border: '1px solid #e1e0ff', borderRadius: '12px', padding: '12px 16px', boxShadow: '0 4px 20px rgba(107,46,232,0.12)' }}>
        <span role="status" style={{ fontSize: '0.8rem', fontFamily: font, color: status ? '#ba1a1a' : '#777683' }}>
          {campaignId ? (status?.text ?? (saving || dirty ? 'Menyimpan...' : 'Semua perubahan tersimpan otomatis')) : 'Form tersimpan sebagai draft sampai campaign disimpan'}
        </span>
        <button type="button" onClick={undo} disabled={!canUndo} title="Batalkan perubahan terakhir (Cmd/Ctrl+Z)"
          style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '999px', border: '1.5px solid #e1e0ff', background: 'white', color: canUndo ? '#6728e4' : '#b0afba', cursor: canUndo ? 'pointer' : 'default', fontFamily: font, fontWeight: 700, fontSize: '0.8rem' }}>
          <Undo2 size={15} /> Undo
        </button>
        {status && (
          <button onClick={() => void save()} disabled={saving} className="btn-primary" style={{ padding: '9px 20px', fontSize: '0.82rem', opacity: saving ? 0.6 : 1 }}>
            Coba lagi
          </button>
        )}
      </div>
      </div>

      {/* Tombol tambah ikut scroll di samping (ala Google Forms), pertanyaan baru masuk di bawah kartu yang aktif */}
      <div className="fb-side" style={{ position: 'sticky', top: '120px', flexShrink: 0 }}>
        <button
          onClick={() => addField()}
          title="Tambah pertanyaan"
          aria-label="Tambah pertanyaan"
          style={{ width: '48px', height: '48px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#6728e4', border: 'none', borderRadius: '50%', color: 'white', cursor: 'pointer', boxShadow: '0 6px 18px rgba(103,40,228,0.35)' }}
        >
          <Plus size={22} />
        </button>
        {(['age', 'gender'] as const).filter((k) => !keys.includes(k) && !hasField(k === 'age' ? AGE_FIELD_ID : GENDER_FIELD_ID)).map((k) => (
          <button key={k} type="button" onClick={() => addField(undefined, presetField(k))} title={`Tambah pertanyaan ${k === 'age' ? 'Usia' : 'Gender'}`}
            style={{ display: 'block', margin: '10px auto 0', padding: '5px 8px', borderRadius: '999px', border: '1.5px solid #6728e4', background: 'white', color: '#6728e4', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', fontFamily: font }}>
            + {k === 'age' ? 'Usia' : 'Gender'}
          </button>
        ))}
      </div>
      <style>{`@media (max-width: 860px) { .fb-side { position: fixed !important; top: auto !important; right: 20px; bottom: 96px; z-index: 30; } }`}</style>
    </div>
  );
}
