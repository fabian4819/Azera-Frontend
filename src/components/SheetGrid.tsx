import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownAZ, ArrowDownZA, BarChart3, Bookmark, Lock, MessageSquare, Copy, Download, EyeOff, ListFilter, Paintbrush, Pencil, Plus, Search, Snowflake, Upload, WrapText, X, ZoomIn, ZoomOut } from 'lucide-react';
import api from '../lib/api';
import FreezeControl from './FreezeControl';
import { useFreeze } from '../hooks/useFreeze';
import WaLink from './WaLink';
import ViewToolbar from './ViewToolbar';
import { useViewHistory } from '../hooks/useViewHistory';
import { profileUrlFor, toUrl } from '../lib/links';
import { FORMULA_ERRORS, FORMULA_FUNCTIONS, activeCall, referencedCells, typingFunction } from '../lib/formulaFunctions';

export type Cell = string | number;
/** 'file' = upload gambar (screenshot), 'media' = upload foto/video (draft) */
export type CellKind = 'text' | 'number' | 'date' | 'link' | 'file' | 'media';

// Warna grid sama dengan Google Sheets supaya terasa familiar
const GRID = '#e2e3e3';
const HEAD_BG = '#f8f9fa';
const ROW_NO_W = 46;

/** A, B, …, Z, AA, AB …, label kolom ala spreadsheet */
const colLetter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : colLetter(Math.floor(i / 26) - 1) + colLetter(i % 26));

// Kolom nomor WhatsApp (bukan "Balasan WA"): sel jadi link chat wa.me
const isWaHeader = (h?: string) => !!h && /^(no\.? ?)?(whatsapp|wa)\b|wa back ?up/i.test(h.trim()) && !/balasan/i.test(h);

const isImageUrl = (u: string) => /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u) || /res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(u);
/** Thumbnail kecil dari Cloudinary (hemat kuota & cepat), URL lain apa adanya */
const thumbUrl = (u: string) => u.replace(/(res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, '$1c_fill,w_64,h_64,q_auto/');
const popupBox = (r: DOMRect): React.CSSProperties => ({ position: 'fixed', zIndex: 310, top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 340)), width: 330, background: 'white', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.2)', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '0.78rem', overflow: 'hidden' });
const panelBox: React.CSSProperties = { marginBottom: '10px', padding: '12px 14px', borderRadius: '10px', border: '1px solid #e1e0ff', background: '#fbfaff', fontFamily: 'var(--font-display)', fontSize: '0.8rem', color: '#191c20' };
const panelInput: React.CSSProperties = { height: '32px', border: `1px solid ${GRID}`, borderRadius: '8px', padding: '0 8px', fontSize: '0.78rem', background: 'white' };
const panelBtn: React.CSSProperties = { height: '32px', padding: '0 12px', borderRadius: '8px', border: 'none', background: '#6728e4', color: 'white', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' };
const toolBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '5px', height: '36px', padding: '0 10px', border: '1.5px solid #e1e0ff', borderRadius: '10px', background: 'white', color: '#464652', cursor: 'pointer', fontFamily: 'var(--font-display)', fontSize: '0.78rem', fontWeight: 600 };
const zoomBtn: React.CSSProperties = { height: '100%', width: '32px', border: 'none', background: 'none', cursor: 'pointer', color: '#464652', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)' };
const extLink = (href: string, text: string, key?: number) => (
  <a key={key} href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="sheet-link">{text}</a>
);

function renderCell(v: Cell, header?: string) {
  if (typeof v === 'number') return v.toLocaleString('id-ID');
  if (isWaHeader(header)) return <WaLink phone={v} />;
  // Kolom platform (Instagram/TikTok/...): "@username" → profil medsos
  const profile = profileUrlFor(header, v);
  if (profile) return extLink(profile, v);
  // Link di mana pun dalam sel (termasuk beberapa link dipisah spasi, mis. screenshot insight) bisa diklik
  if (!/[./]/.test(v)) return v;
  const parts = v.split(/(\s+)/);
  return parts.some((p) => toUrl(p)) ? <>{parts.map((p, i) => { const u = toUrl(p); return u ? extLink(u, p, i) : p; })}</> : v;
}

const isEmpty = (v?: Cell) => v === undefined || v === '';
/** Angka dibanding numerik, teks natural (A2 < A10); sel kosong selalu di bawah seperti Sheets. */
function compareCells(x: Cell | undefined, y: Cell | undefined, dir: 1 | -1): number {
  if (isEmpty(x) || isEmpty(y)) return Number(isEmpty(x)) - Number(isEmpty(y));
  if (typeof x === 'number' && typeof y === 'number') return dir * (x - y);
  return dir * String(x).localeCompare(String(y), 'id', { numeric: true, sensitivity: 'base' });
}

/** Filter menurut kondisi (ala Google Sheets) */
export type CondOp = 'empty' | 'notEmpty' | 'contains' | 'notContains' | 'startsWith' | 'endsWith' | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'notBetween';
export interface Cond { op: CondOp; a: string; b?: string }
const COND_OPS: { op: CondOp; label: string; args: 0 | 1 | 2 }[] = [
  { op: 'empty', label: 'Sel kosong', args: 0 }, { op: 'notEmpty', label: 'Sel tidak kosong', args: 0 },
  { op: 'contains', label: 'Teks berisi', args: 1 }, { op: 'notContains', label: 'Teks tidak berisi', args: 1 },
  { op: 'startsWith', label: 'Teks diawali', args: 1 }, { op: 'endsWith', label: 'Teks diakhiri', args: 1 },
  { op: 'eq', label: 'Sama dengan', args: 1 }, { op: 'neq', label: 'Tidak sama dengan', args: 1 },
  { op: 'gt', label: 'Lebih dari', args: 1 }, { op: 'gte', label: 'Lebih dari atau sama dengan', args: 1 },
  { op: 'lt', label: 'Kurang dari', args: 1 }, { op: 'lte', label: 'Kurang dari atau sama dengan', args: 1 },
  { op: 'between', label: 'Di antara', args: 2 }, { op: 'notBetween', label: 'Tidak di antara', args: 2 },
];
/** Angka dari sel: number apa adanya; teks "Rp 1.250.000" / "12,5" / "10K" → angka (format Indonesia) */
function toNumber(v: Cell | undefined): number | null {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').trim().toLowerCase();
  const m = t.match(/-?[\d.,]+/);
  if (!m) return null;
  let n = Number(m[0].replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (Number.isNaN(n)) return null;
  if (/\d\s*(k|rb|ribu)\b/.test(t)) n *= 1e3; else if (/\d\s*(m|jt|juta)\b/.test(t)) n *= 1e6;
  return n;
}
function matchCond(v: Cell | undefined, c: Cond): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  const a = c.a.trim().toLowerCase();
  const num = toNumber(v), na = toNumber(c.a), nb = toNumber(c.b ?? '');
  switch (c.op) {
    case 'empty': return s === '';
    case 'notEmpty': return s !== '';
    case 'contains': return s.includes(a);
    case 'notContains': return !s.includes(a);
    case 'startsWith': return s.startsWith(a);
    case 'endsWith': return s.endsWith(a);
    case 'eq': return num !== null && na !== null ? num === na : s === a;
    case 'neq': return num !== null && na !== null ? num !== na : s !== a;
    case 'gt': return num !== null && na !== null && num > na;
    case 'gte': return num !== null && na !== null && num >= na;
    case 'lt': return num !== null && na !== null && num < na;
    case 'lte': return num !== null && na !== null && num <= na;
    case 'between': case 'notBetween': {
      if (num === null || na === null || nb === null) return false;
      const inside = num >= Math.min(na, nb) && num <= Math.max(na, nb);
      return c.op === 'between' ? inside : !inside;
    }
  }
}

interface FilterMenuProps {
  header: string;
  rect: DOMRect;
  values: { key: string; count: number }[];
  hidden: Set<string>;
  sortDir: 1 | -1 | null;
  onSort: (dir: 1 | -1) => void;
  cond?: Cond;
  onApply: (hidden: Set<string>, cond: Cond | undefined) => void;
  onHideColumn: () => void;
  dupOn?: boolean;
  onToggleDup?: () => void;
  /** Bekukan kolom: sampai kolom ini / lepas (undefined = tidak tersedia, mis. layar sempit) */
  onFreezeHere?: () => void;
  onUnfreeze?: () => void;
  onClose: () => void;
  /** Pengaturan kolom (admin), tampil di atas opsi urut/filter */
  extra?: ReactNode;
  /** Pilihan dropdown kolom (data validation), diatur bersama tim */
  validation?: { options: string[]; onSave: (options: string[]) => void };
  /** Owner: kunci kolom supaya hanya owner yang bisa edit */
  lock?: { locked: boolean; onToggle: () => void };
}

/** Dropdown filter kolom ala Google Sheets: urutkan A→Z / Z→A + filter berdasarkan nilai. */
function FilterMenu({ header, rect, values, hidden, cond, sortDir, onSort, onApply, onHideColumn, dupOn, onToggleDup, onFreezeHere, onUnfreeze, onClose, extra, validation, lock }: FilterMenuProps) {
  const [optText, setOptText] = useState(() => (validation?.options ?? []).join('\n'));
  const [draft, setDraft] = useState(() => new Set(hidden));
  const [condDraft, setCondDraft] = useState<Cond>(cond ?? { op: 'gt', a: '' });
  const [condOn, setCondOn] = useState(Boolean(cond));
  const condArgs = COND_OPS.find((o) => o.op === condDraft.op)?.args ?? 1;
  const condReady = condOn && (condArgs === 0 || (condDraft.a.trim() !== '' && (condArgs === 1 || (condDraft.b ?? '').trim() !== '')));
  const [search, setSearch] = useState('');
  // Fokus ke kotak cari tanpa menggulung menu ke bawah (autoFocus menggulung ke input kalau menunya panjang)
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { searchRef.current?.focus({ preventScroll: true }); }, []);
  const shown = values.filter((v) => v.key.toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (k: string) => setDraft((d) => { const n = new Set(d); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const setShown = (hide: boolean) => setDraft((d) => { const n = new Set(d); shown.forEach((v) => (hide ? n.add(v.key) : n.delete(v.key))); return n; });

  const W = extra ? 300 : 260;
  const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 420));
  const item: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.8rem', color: '#202124', textAlign: 'left' };
  const link: React.CSSProperties = { background: 'none', border: 'none', color: '#1a73e8', cursor: 'pointer', fontSize: '0.75rem', padding: 0 };
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
      <div role="dialog" aria-label={`Filter kolom ${header}`} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
        style={{ position: 'fixed', top, left: Math.max(8, Math.min(rect.left, window.innerWidth - W - 8)), width: W, maxHeight: `calc(100vh - ${top + 8}px)`, overflowY: 'auto', zIndex: 51, background: 'white', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.18)', fontFamily: 'Arial, Helvetica, sans-serif', padding: '6px 0' }}>
        {extra && <>{extra}<div style={{ borderTop: `1px solid ${GRID}`, margin: '6px 0' }} /></>}
        <button type="button" style={{ ...item, fontWeight: sortDir === 1 ? 700 : 400 }} onClick={() => onSort(1)}><ArrowDownAZ size={15} /> Urutkan A → Z</button>
        <button type="button" style={{ ...item, fontWeight: sortDir === -1 ? 700 : 400 }} onClick={() => onSort(-1)}><ArrowDownZA size={15} /> Urutkan Z → A</button>
        <button type="button" style={item} onClick={onHideColumn}><EyeOff size={15} /> Sembunyikan kolom</button>
        {onToggleDup && <button type="button" style={{ ...item, fontWeight: dupOn ? 700 : 400 }} onClick={onToggleDup}><Copy size={15} /> {dupOn ? 'Berhenti tandai duplikat' : 'Tandai nilai duplikat'}</button>}
        {lock && <button type="button" style={{ ...item, fontWeight: lock.locked ? 700 : 400 }} onClick={lock.onToggle}><Lock size={15} /> {lock.locked ? 'Buka kunci kolom' : 'Kunci kolom (hanya owner yang bisa edit)'}</button>}
        {validation && (
          <div style={{ padding: '6px 12px' }}>
            <p style={{ fontSize: '0.75rem', fontWeight: 700, color: '#5f6368', marginBottom: '4px' }}>Pilihan dropdown (1 baris = 1 pilihan)</p>
            <textarea value={optText} onChange={(e) => setOptText(e.target.value)} rows={3} placeholder={'Belum\nSudah\nRevisi'} aria-label="Pilihan dropdown"
              style={{ width: '100%', border: `1px solid ${GRID}`, borderRadius: '6px', fontSize: '0.78rem', padding: '6px 8px', resize: 'vertical', boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              <button type="button" style={{ ...link, fontWeight: 700 }} onClick={() => validation.onSave(optText.split('\n').map((x) => x.trim()).filter(Boolean))}>Simpan dropdown</button>
              {validation.options.length > 0 && <button type="button" style={{ ...link, color: '#ba1a1a' }} onClick={() => validation.onSave([])}>Hapus dropdown</button>}
            </div>
          </div>
        )}
        {onFreezeHere && <button type="button" style={item} onClick={onFreezeHere}><Snowflake size={15} /> Bekukan sampai kolom ini</button>}
        {onUnfreeze && <button type="button" style={item} onClick={onUnfreeze}><Snowflake size={15} /> Lepas bekuan kolom</button>}
        <div style={{ borderTop: `1px solid ${GRID}`, margin: '6px 0' }} />
        <div style={{ padding: '0 12px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 700, color: '#5f6368', marginBottom: '6px', cursor: 'pointer' }}>
            <input type="checkbox" checked={condOn} onChange={(e) => setCondOn(e.target.checked)} /> Filter menurut kondisi
          </label>
          {condOn && (
            <div style={{ display: 'grid', gap: '6px', marginBottom: '10px' }}>
              <select value={condDraft.op} onChange={(e) => setCondDraft({ ...condDraft, op: e.target.value as CondOp })} aria-label="Kondisi"
                style={{ height: '30px', border: `1px solid ${GRID}`, borderRadius: '6px', fontSize: '0.78rem', padding: '0 6px', background: 'white' }}>
                {COND_OPS.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
              </select>
              {condArgs >= 1 && <input value={condDraft.a} onChange={(e) => setCondDraft({ ...condDraft, a: e.target.value })} placeholder={condArgs === 2 ? 'Dari' : 'Nilai'} aria-label="Nilai kondisi"
                style={{ height: '30px', border: `1px solid ${GRID}`, borderRadius: '6px', fontSize: '0.78rem', padding: '0 8px' }} />}
              {condArgs === 2 && <input value={condDraft.b ?? ''} onChange={(e) => setCondDraft({ ...condDraft, b: e.target.value })} placeholder="Sampai" aria-label="Nilai kondisi kedua"
                style={{ height: '30px', border: `1px solid ${GRID}`, borderRadius: '6px', fontSize: '0.78rem', padding: '0 8px' }} />}
              <p style={{ fontSize: '0.7rem', color: '#9a99a6' }}>Angka boleh ditulis 10000, 10.000, 10rb, atau 1,5jt.</p>
            </div>
          )}
          <p style={{ fontSize: '0.75rem', fontWeight: 700, color: '#5f6368', marginBottom: '6px' }}>Filter menurut nilai</p>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '6px' }}>
            <button type="button" style={link} onClick={() => setShown(false)}>Pilih semua</button>
            <button type="button" style={link} onClick={() => setShown(true)}>Hapus</button>
            <span style={{ marginLeft: 'auto', fontSize: '0.72rem', color: '#9a99a6' }}>{values.length - draft.size}/{values.length}</span>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', border: `1px solid ${GRID}`, borderRadius: '6px', padding: '0 8px', height: '30px' }}>
            <Search size={13} color="#777683" />
            <input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nilai…" aria-label="Cari nilai"
              style={{ border: 'none', outline: 'none', fontSize: '0.78rem', flex: 1, minWidth: 0 }} />
          </label>
          <div style={{ maxHeight: '200px', overflowY: 'auto', margin: '6px 0' }}>
            {shown.length === 0 ? <p style={{ fontSize: '0.75rem', color: '#9a99a6', padding: '8px 0' }}>Tidak ada nilai.</p> : shown.map((v) => (
              <label key={v.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0', fontSize: '0.78rem', color: '#202124', cursor: 'pointer' }}>
                <input type="checkbox" checked={!draft.has(v.key)} onChange={() => toggle(v.key)} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontStyle: v.key ? 'normal' : 'italic' }}>{v.key || '(Kosong)'}</span>
                <span style={{ color: '#9a99a6', fontSize: '0.7rem' }}>{v.count}</span>
              </label>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '8px 12px 4px', borderTop: `1px solid ${GRID}` }}>
          <button type="button" onClick={onClose} style={{ padding: '6px 14px', borderRadius: '6px', border: `1px solid ${GRID}`, background: 'white', cursor: 'pointer', fontSize: '0.78rem' }}>Batal</button>
          <button type="button" onClick={() => onApply(draft, condReady ? condDraft : undefined)} style={{ padding: '6px 14px', borderRadius: '6px', border: 'none', background: '#6728e4', color: 'white', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700 }}>OK</button>
        </div>
      </div>
    </>
  );
}

interface SheetGridProps {
  headers: string[];
  rows: Cell[][];
  totals?: Cell[];
  /** Teks di kiri kotak cari */
  hint?: ReactNode;
  emptyText: string;
  /** Sel progress yang boleh diedit di baris/kolom ini (index asli, bukan index setelah filter) */
  canEdit?: (row: number, col: number) => boolean;
  kindOf?: (col: number) => CellKind | undefined;
  onEdit?: (row: number, col: number, value: string) => Promise<void>;
  /** Rumus asli sel (isi sel yang tampil = hasilnya); dibuka saat sel diedit, seperti Sheets */
  formulaAt?: (row: number, col: number) => string | undefined;
  onUpload?: (row: number, col: number, files: File[]) => Promise<void>;
  /** Baris yang ditandai (mis. baris milik creator sendiri di portal) */
  highlightRow?: (row: number) => boolean;
  /** Kolom tambahan paling kanan, mis. tombol Approve/Reject */
  actionHeader?: string;
  rowAction?: (row: number) => ReactNode;
  /** Filter kolom aksi (mis. status pendaftar): dropdown di judul kolom aksi, nilai per baris (index asli) */
  actionFilter?: { options: { value: string; label: string }[]; values: string[] };
  footer?: ReactNode;
  maxHeight?: string;
  /** Admin: pengaturan kolom di dropdown header (nama, sumber data, akses creator, hapus) */
  columnMenu?: (col: number, close: () => void) => ReactNode;
  /** Ikon kecil di header, mis. penanda akses creator */
  headerIcon?: (col: number) => ReactNode;
  /** Admin: isi popover tombol "+" di ujung kanan header (tambah kolom) */
  addColumnMenu?: (close: () => void) => ReactNode;
  /** Isi sel kustom (mis. badge status + tombol Approve/Revisi); undefined = render biasa */
  customCell?: (row: number, col: number, v: Cell) => ReactNode | undefined;
  /** Kunci simpan pilihan bekukan kolom/baris per tabel (default dari header pertama) */
  storageKey?: string;
  /** Kunci pengaturan bersama tim (dropdown, warna otomatis, tampilan tersimpan), mis. "campaign:<id>:master" */
  configKey?: string;
  /** Komentar & riwayat per sel (key tabel sama dengan configKey di server); id baris & identitas kolom per index asli */
  activity?: { key: string; rowIdOf: (row: number) => string | undefined; columnOf?: (col: number) => string };
  /** Id baris (index asli) untuk Undo edit sel, supaya tetap kena baris yang benar walau urutan berubah setelah reload */
  rowKey?: (row: number) => string | undefined;
  /** Klik baris (index asli), mis. buka halaman detail. Ctrl/⌘ diteruskan supaya bisa buka tab baru. */
  onRowClick?: (row: number, e: React.MouseEvent) => void;
  /** Admin: drag & drop judul kolom; kolom `from` dipindah ke posisi `to` (index asli) */
  onMoveColumn?: (from: number, to: number) => void;
  /** Aksi massal untuk baris yang dicentang (klik nomor baris), mis. Approve / tandai Lunas. Index asli. */
  bulkActions?: (rows: number[], clear: () => void) => ReactNode;
  /** Cari = tandai sel yang cocok (Enter = lompat ke berikutnya) tanpa menyembunyikan baris, seperti Ctrl+F Sheets */
  searchHighlight?: boolean;
}

function errorMessage(err: unknown): string {
  return (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan. Coba lagi.';
}

// `only` = filter "hanya nilai ini" (dipilih kalau yang dicentang lebih sedikit dari yang tidak): baris baru
// dengan nilai lain ikut tersaring, seperti filter di Google Sheets yang tetap jalan saat data baru masuk.
// ponytail: mode dipilih otomatis dari jumlah centang, tambah pilihan eksplisit kalau ada yang bingung.
interface GridView { sort: { col: number; dir: 1 | -1 } | null; hidden: Record<number, Set<string>>; only: Record<number, Set<string>>; cond: Record<number, Cond>; hiddenCols: number[] }
const EMPTY_VIEW: GridView = { sort: null, hidden: {}, only: {}, cond: {}, hiddenCols: [] };
// Baris ringkasan di bawah tabel (ala bar ringkasan Sheets), dihitung dari baris yang sedang tampil
type AggOp = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countNum';
const AGG_LABEL: Record<AggOp, string> = { sum: 'Jumlah', avg: 'Rata-rata', min: 'Min', max: 'Maks', count: 'Terisi', countNum: 'Jumlah angka' };
function aggregate(values: (Cell | undefined)[], op: AggOp): string {
  if (op === 'count') return values.filter((v) => !isEmpty(v)).length.toLocaleString('id-ID');
  const nums = values.map(toNumber).filter((n): n is number => n !== null);
  if (op === 'countNum') return nums.length.toLocaleString('id-ID');
  if (!nums.length) return '-';
  const r = op === 'sum' ? nums.reduce((a, b) => a + b, 0) : op === 'avg' ? nums.reduce((a, b) => a + b, 0) / nums.length : op === 'min' ? Math.min(...nums) : Math.max(...nums);
  return r.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}
/** Geser nomor baris referensi relatif (B2 → B3) saat rumus diisi ke bawah, seperti Sheets; $B$2 tetap */
function shiftFormula(f: string, dRow: number): string {
  if (!dRow) return f;
  return f.split('"').map((part, i) => (i % 2 ? part : part.replace(/(\$?[A-Z]{1,3})(\$?)(\d{1,6})(?![\w(])/gi,
    (m, col: string, abs: string, row: string) => (abs ? m : `${col}${Math.max(1, Number(row) + dRow)}`)))).join('"');
}
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
interface GridPrefs { widths: Record<number, number>; wrap: boolean; dup: number[] }
const RULE_COLORS = ['#fad2cf', '#fde7c9', '#fff3bf', '#d7f5e3', '#dbe8fd', '#eadcf8'];
const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** Tabel ala Google Sheets: cari, filter & urutkan per kolom, plus edit sel progress langsung di tabel. */
export default function SheetGrid({
  headers, rows: allRows, totals, hint, emptyText, canEdit, kindOf, onEdit, formulaAt, onUpload, highlightRow, actionHeader, rowAction, actionFilter, footer, rowKey, maxHeight,
  columnMenu, headerIcon, addColumnMenu, customCell, storageKey, configKey, activity, onRowClick, onMoveColumn, bulkActions, searchHighlight,
}: SheetGridProps) {
  const [addMenu, setAddMenu] = useState<DOMRect | null>(null);
  // Di HP, kolom nama + aksi yang sticky menutup hampir seluruh layar → cuma sticky di layar lebar
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  // Popup isi lengkap sel yang terpotong (ellipsis) saat hover
  const [tip, setTip] = useState<{ text: string; rect: DOMRect } | null>(null);
  const showTip = (e: React.MouseEvent<HTMLTableCellElement>, text: string) => {
    const el = e.currentTarget;
    if (text && el.scrollWidth > el.clientWidth) setTip({ text, rect: el.getBoundingClientRect() });
  };
  // Filter & sort per kolom; `hidden` = nilai yang disembunyikan per index kolom, `hiddenCols` = kolom
  // yang disembunyikan. Semua lewat riwayat supaya salah pencet bisa di-Undo.
  // Kolom tersembunyi disimpan di browser per tabel (pakai judul kolom), jadi tetap tersembunyi saat link dibuka lagi
  const colsKey = `${storageKey ?? `grid:${headers[0] ?? ''}`}:hiddenCols`;
  const [view, setView, undoView, canUndoView, viewDepth] = useViewHistory<GridView>((() => {
    try {
      const saved: string[] = JSON.parse(localStorage.getItem(colsKey) || '[]');
      return { ...EMPTY_VIEW, hiddenCols: saved.map((h) => headers.indexOf(h)).filter((i) => i >= 0) };
    } catch { return EMPTY_VIEW; }
  })(), { keyboard: false });
  const { sort, hidden, only, hiddenCols } = view;
  useEffect(() => {
    try { localStorage.setItem(colsKey, JSON.stringify(hiddenCols.map((ci) => headers[ci]).filter(Boolean))); } catch { /* abaikan */ }
  }, [colsKey, hiddenCols]); // eslint-disable-line react-hooks/exhaustive-deps
  const { cond } = view;
  const isFiltered = (ci: number) => Boolean(hidden[ci]?.size || only[ci] || cond[ci]);
  // Zoom tabel (ala Sheets), disimpan per tabel di browser; Cmd/Ctrl + scroll di atas tabel juga mengubah zoom
  const zoomKey = `${storageKey ?? `grid:${headers[0] ?? ''}`}:zoom`;
  const [zoom, setZoomState] = useState(() => { try { return Number(localStorage.getItem(zoomKey)) || 1; } catch { return 1; } });
  const setZoom = (z: number) => { setZoomState(z); try { localStorage.setItem(zoomKey, String(z)); } catch { /* abaikan */ } };
  const stepZoom = (dir: 1 | -1) => setZoomState((z) => {
    const i = ZOOMS.findIndex((x) => x >= z - 0.001);
    const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i === -1 ? ZOOMS.length - 1 : i) + dir))];
    try { localStorage.setItem(zoomKey, String(next)); } catch { /* abaikan */ }
    return next;
  });
  // Tabel tanpa baris total sendiri (server kadang kirim totals kosong) memakai baris ringkasan pilihan
  const hasTotals = Boolean(totals?.some((v) => v !== '' && v != null));
  const aggKey = `${storageKey ?? `grid:${headers[0] ?? ''}`}:agg`;
  const [agg, setAggState] = useState<Record<number, AggOp>>(() => { try { return JSON.parse(localStorage.getItem(aggKey) || '{}'); } catch { return {}; } });
  const setAgg = (ci: number, op: AggOp | '') => setAggState((a) => {
    const next = { ...a };
    if (op) next[ci] = op; else delete next[ci];
    try { localStorage.setItem(aggKey, JSON.stringify(next)); } catch { /* abaikan */ }
    return next;
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); stepZoom(e.deltaY > 0 ? -1 : 1); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const visCols = headers.map((_, i) => i).filter((i) => !hiddenCols.includes(i));
  const [menu, setMenu] = useState<{ col: number; rect: DOMRect } | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const dropColumn = (to: number) => {
    if (drag && drag.from !== to && onMoveColumn) {
      // Filter/sort disimpan per index kolom; index bergeser setelah dipindah, jadi direset
      setView(EMPTY_VIEW);
      onMoveColumn(drag.from, to);
    }
    setDrag(null);
  };
  const [editing, setEditing] = useState<{ row: number; col: number; value: string } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<{ row: number; col: number } | null>(null);

  const toggleCol = (ci: number) => setView((v) => ({ ...v, hiddenCols: v.hiddenCols.includes(ci) ? v.hiddenCols.filter((c) => c !== ci) : [...v.hiddenCols, ci] }));

  // Nomor baris asli (baris 1 = header, sama dgn sheet) tetap dipakai walau difilter
  const activeFilters = [...Object.entries(hidden).filter(([, s]) => s.size > 0), ...Object.entries(only), ...Object.entries(cond)];
  const [actionPick, setActionPick] = useState('');
  const actionValues = actionFilter?.values;
  const filtered = Boolean(query.trim() && !searchHighlight) || activeFilters.length > 0 || Boolean(actionPick && actionFilter);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    let out = allRows.map((r, i) => ({ r, i, no: i + 2 }));
    if (q && !searchHighlight) out = out.filter(({ r }) => r.some((c) => String(c).toLowerCase().includes(q)));
    const active = Object.entries(hidden).filter(([, s]) => s.size > 0);
    if (active.length) out = out.filter(({ r }) => active.every(([ci, s]) => !s.has(String(r[Number(ci)] ?? ''))));
    const onlyActive = Object.entries(only);
    if (onlyActive.length) out = out.filter(({ r }) => onlyActive.every(([ci, s]) => s.has(String(r[Number(ci)] ?? ''))));
    const condActive = Object.entries(cond);
    if (condActive.length) out = out.filter(({ r }) => condActive.every(([ci, c]) => matchCond(r[Number(ci)], c)));
    if (actionPick && actionValues) out = out.filter(({ i }) => (actionValues[i] ?? '') === actionPick);
    if (sort) out = [...out].sort((a, b) => compareCells(a.r[sort.col], b.r[sort.col], sort.dir));
    return out;
  }, [allRows, q, searchHighlight, hidden, only, cond, sort, actionPick, actionValues]);
  const isHit = (v: Cell | undefined) => Boolean(searchHighlight && q && String(v ?? '').toLowerCase().includes(q));
  // Posisi sel yang cocok [baris tampil, kolom tampil], urut baca kiri→kanan, atas→bawah
  const hits = useMemo(() => {
    if (!searchHighlight || !q) return [];
    const out: [number, number][] = [];
    rows.forEach(({ r }, p) => visCols.forEach((ci, c) => { if (String(r[ci] ?? '').toLowerCase().includes(q)) out.push([p, c]); }));
    return out;
  }, [rows, q, searchHighlight, hiddenCols]); // eslint-disable-line react-hooks/exhaustive-deps
  // Link terakhir yang dibuka (mis. KOL spec cek profil satu-satu): baris-nya ditandai, disimpan di browser
  const lastLinkKey = `${storageKey ?? `grid:${headers[0] ?? ''}`}:lastLink`;
  const [lastLink, setLastLinkState] = useState(() => { try { return localStorage.getItem(lastLinkKey) || ''; } catch { return ''; } });
  const onLinkClick = (e: React.MouseEvent) => {
    const href = (e.target as HTMLElement).closest?.('a.sheet-link')?.getAttribute('href');
    if (!href) return;
    setLastLinkState(href);
    try { localStorage.setItem(lastLinkKey, href); } catch { /* abaikan */ }
  };
  const lastLinkRow = useMemo(() => (!lastLink ? -1 : allRows.findIndex((r) => r.some((c, ci) => typeof c === 'string'
    && (profileUrlFor(headers[ci], c) === lastLink || c.split(/\s+/).some((t) => toUrl(t) === lastLink))))), [lastLink, allRows, headers]);
  const [hitIdx, setHitIdx] = useState(-1);
  const jumpHit = (dir: 1 | -1) => {
    if (!hits.length) return;
    const k = (hitIdx + dir + hits.length) % hits.length;
    setHitIdx(k);
    setSel({ a: hits[k], b: hits[k] });
  };

  // Nilai unik + jumlahnya untuk kolom yang dropdown-nya sedang dibuka
  const menuValues = useMemo(() => {
    if (!menu) return [];
    const counts = new Map<string, { v: Cell; count: number }>();
    allRows.forEach((r) => {
      const v = r[menu.col] ?? '';
      const k = String(v);
      const e = counts.get(k);
      if (e) e.count++; else counts.set(k, { v, count: 1 });
    });
    return [...counts.entries()].sort((a, b) => compareCells(a[1].v, b[1].v, 1)).map(([key, { count }]) => ({ key, count }));
  }, [menu, allRows]);

  const numericCols = useMemo(() => {
    const set = new Set<number>();
    headers.forEach((_, ci) => { if (allRows.some((r) => typeof r[ci] === 'number')) set.add(ci); });
    return set;
  }, [headers, allRows]);

  // Bekukan kolom & baris (ala Sheets). Posisi sticky diukur dari ukuran sel sebenarnya, jadi tetap pas
  // walau lebar kolom beda-beda. Cuma di layar lebar: di HP kolom beku menutupi hampir seluruh tabel.
  const [freeze, setFreeze] = useFreeze(storageKey ?? `grid:${headers[0] ?? ''}`);
  const frozenCols = wide ? visCols.slice(0, freeze.cols) : [];
  const frozenRowCount = wide ? Math.min(freeze.rows, rows.length) : 0;
  const letterRefs = useRef(new Map<number, HTMLTableCellElement>());
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const bodyRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const [offsets, setOffsets] = useState<{ left: Record<number, number>; top: number[] }>({ left: {}, top: [] });
  const frozenKey = frozenCols.join(',');
  useEffect(() => {
    if (!frozenCols.length && !frozenRowCount) return;
    const measure = () => {
      const left: Record<number, number> = {};
      let x = ROW_NO_W;
      for (const ci of frozenCols) { left[ci] = x; x += letterRefs.current.get(ci)?.offsetWidth ?? 0; }
      const top: number[] = [];
      let y = theadRef.current?.offsetHeight ?? 0;
      for (let p = 0; p < frozenRowCount; p++) { top.push(y); y += bodyRowRefs.current[p]?.offsetHeight ?? 0; }
      const next = { left, top };
      setOffsets((o) => (JSON.stringify(o) === JSON.stringify(next) ? o : next));
    };
    // Ukur ulang tiap kali lebar kolom / tinggi baris berubah (isi sel, filter, resize jendela)
    const ro = new ResizeObserver(measure);
    for (const ci of frozenCols) { const el = letterRefs.current.get(ci); if (el) ro.observe(el); }
    if (theadRef.current) ro.observe(theadRef.current);
    for (let p = 0; p < frozenRowCount; p++) { const el = bodyRowRefs.current[p]; if (el) ro.observe(el); }
    return () => ro.disconnect();
  }, [frozenKey, frozenRowCount, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastFrozen = frozenCols[frozenCols.length - 1];
  /** Gaya sticky kiri untuk kolom beku; layer = z-index (header lebih tinggi dari isi) */
  const colStick = (ci: number, layer: number): React.CSSProperties => (frozenCols.includes(ci)
    ? { position: 'sticky', left: offsets.left[ci] ?? ROW_NO_W, zIndex: layer, ...(ci === lastFrozen ? { boxShadow: 'inset -2px 0 0 #c7c8cf' } : {}) }
    : {});
  /** Sel baris beku: sticky atas di bawah header; persilangan dengan kolom beku paling atas */
  const rowStick = (p: number, ci?: number): React.CSSProperties => (p < frozenRowCount
    ? { position: 'sticky', top: offsets.top[p] ?? 0, zIndex: ci !== undefined && frozenCols.includes(ci) ? 4 : 2, ...(p === frozenRowCount - 1 ? { boxShadow: 'inset 0 -2px 0 #c7c8cf' } : {}) }
    : {});

  // ---- Rumus: isi asli sel, saran fungsi, petunjuk argumen, klik sel = sisip referensi (ala Sheets) ----
  const rawOf = (row: number, col: number) => formulaAt?.(row, col) ?? String(allRows[row]?.[col] ?? '');
  const editInput = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [sugIdx, setSugIdx] = useState(0);
  // Posisi kotak edit (untuk popup saran), diambil di event handler, bukan saat render
  const [editRect, setEditRect] = useState<DOMRect | null>(null);
  const isFormulaEdit = Boolean(editing?.value.startsWith('='));
  const typed = isFormulaEdit && editing ? typingFunction(editing.value, caret) : null;
  const suggestions = typed ? FORMULA_FUNCTIONS.filter((fn) => fn.name.startsWith(typed.toUpperCase())).slice(0, 8) : [];
  const callHint = isFormulaEdit && editing && !suggestions.length ? activeCall(editing.value, caret) : null;
  const refCells = useMemo(() => (isFormulaEdit && editing ? referencedCells(editing.value, allRows.length + 1) : new Set<string>()), [isFormulaEdit, editing, allRows.length]);
  const setEditValue = (value: string, nextCaret: number) => {
    setEditing((e) => (e ? { ...e, value } : e));
    setCaret(nextCaret);
    requestAnimationFrame(() => { editInput.current?.focus(); editInput.current?.setSelectionRange(nextCaret, nextCaret); });
  };
  const acceptSuggestion = (name: string) => {
    if (!editing || !typed) return;
    const start = caret - typed.length;
    const value = `${editing.value.slice(0, start)}${name}(${editing.value.slice(caret)}`;
    setEditValue(value, start + name.length + 1);
    setSugIdx(0);
  };
  /** Klik sel lain saat mengetik rumus: sisipkan referensinya; Shift+klik = jadikan rentang dari referensi sebelumnya */
  const insertRef = (ci: number, no: number, extend: boolean) => {
    if (!editing) return;
    const ref = `${colLetter(ci)}${no}`;
    const before = editing.value.slice(0, caret), after = editing.value.slice(caret);
    const prev = before.match(/(\$?[A-Z]{1,3}\$?\d{1,6})(?::\$?[A-Z]{1,3}\$?\d{1,6})?$/i);
    let head: string;
    if (prev && extend) head = `${before.slice(0, before.length - prev[0].length)}${prev[1]}:${ref}`;
    else if (prev) head = `${before.slice(0, before.length - prev[0].length)}${ref}`; // klik lagi = ganti referensi terakhir, seperti Sheets
    else head = `${before}${ref}`;
    setEditValue(head + after, head.length);
  };

  // Riwayat edit sel untuk Undo (lihat undoAll)
  const keyOf = (i: number) => (rowKey ?? activity?.rowIdOf)?.(i);
  const [editLog, setEditLog] = useState<{ cells: { i: number; key?: string; ci: number; before: string }[]; depth: number }[]>([]);
  const recordEdits = (cells: { i: number; ci: number; before: string }[]) => {
    if (cells.length) setEditLog((l) => [...l.slice(-49), { cells: cells.map((c) => ({ ...c, key: keyOf(c.i) })), depth: viewDepth }]);
  };

  const startEdit = (row: number, col: number) => {
    if (!canEdit?.(row, col) || (lockedCol(col) && !isOwner) || saving) return;
    if (kindOf?.(col) === 'file' || kindOf?.(col) === 'media') return;
    setActionError('');
    setEditing({ row, col, value: rawOf(row, col) });
    setCaret(rawOf(row, col).length);
    setSugIdx(0);
  };

  const commit = async () => {
    if (!editing || !onEdit) return;
    const { row, col, value } = editing;
    setEditing(null);
    if (value.trim() === rawOf(row, col)) return;
    setSaving(`${row}:${col}`);
    try {
      const before = rawOf(row, col);
      await onEdit(row, col, value);
      recordEdits([{ i: row, ci: col, before }]);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  // Paste blok dari Google Sheet/Excel (tab = kolom, baris baru = baris) mulai dari sel yang sedang diedit,
  // mengikuti urutan baris & kolom yang tampil; sel yang tidak bisa diedit dilewati
  const [pasteInfo, setPasteInfo] = useState('');
  const pasteBlock = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (!editing || !onEdit) return;
    const grid = clipGrid(e.clipboardData.getData('text'));
    if (grid.length === 1 && grid[0].length === 1) return; // satu nilai: paste biasa ke input
    e.preventDefault();
    const p0 = rows.findIndex((x) => x.i === editing.row);
    const c0 = visCols.indexOf(editing.col);
    setEditing(null);
    await pasteGrid(p0, c0, grid);
  };

  // ---- Rentang sel (ala Sheets): pilih dgn klik / Shift+klik / Shift+panah, lalu copy, paste, hapus,
  // isi ke bawah (Ctrl+D) atau isi semua sekaligus (ketik lalu Ctrl+Enter). Posisi = urutan tampil. ----
  const [sel, setSel] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  const box = sel ? { p0: Math.min(sel.a[0], sel.b[0]), p1: Math.max(sel.a[0], sel.b[0]), c0: Math.min(sel.a[1], sel.b[1]), c1: Math.max(sel.a[1], sel.b[1]) } : null;
  const inBox = (p: number, c: number) => Boolean(box && p >= box.p0 && p <= box.p1 && c >= box.c0 && c <= box.c1);
  const boxCells = () => {
    const out: { p: number; i: number; ci: number }[] = [];
    if (!box) return out;
    for (let p = box.p0; p <= box.p1; p++) for (let c = box.c0; c <= box.c1; c++) { const r = rows[p]; const ci = visCols[c]; if (r && ci !== undefined) out.push({ p, i: r.i, ci }); }
    return out;
  };
  const writable = (i: number, ci: number) => Boolean(onEdit && canEdit?.(i, ci) && !(lockedCol(ci) && !isOwner) && kindOf?.(ci) !== 'file' && kindOf?.(ci) !== 'media');
  /** Simpan banyak sel berurutan; sel yang tidak bisa diedit dilewati, ringkasan tampil di atas tabel */
  const writeCells = async (cells: { i: number; ci: number; value: string }[], skippedBefore = 0, record = true) => {
    let done = 0, skipped = skippedBefore;
    const errors: string[] = [];
    const changed: { i: number; ci: number; before: string }[] = [];
    for (const { i, ci, value } of cells) {
      if (!writable(i, ci)) { skipped++; continue; }
      const before = rawOf(i, ci);
      if (value === before) { done++; continue; }
      setSaving(`${i}:${ci}`);
      try { await onEdit!(i, ci, value); done++; changed.push({ i, ci, before }); } catch (err) { errors.push(errorMessage(err)); }
    }
    setSaving(null);
    if (record) recordEdits(changed);
    setPasteInfo(`${done} sel tersimpan${skipped ? `, ${skipped} dilewati (tidak bisa diedit / di luar tabel)` : ''}.`);
    if (errors.length) setActionError(`${errors.length} sel gagal disimpan: ${errors[0]}`);
  };
  const clipGrid = (text: string) => text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
  const pasteGrid = async (p0: number, c0: number, grid: string[][]) => {
    const cells: { i: number; ci: number; value: string }[] = [];
    let outside = 0;
    grid.forEach((line, dr) => line.forEach((value, dc) => {
      const r = rows[p0 + dr]; const ci = visCols[c0 + dc];
      if (!r || ci === undefined) outside++; else cells.push({ i: r.i, ci, value: value.trim() });
    }));
    await writeCells(cells, outside);
  };
  const fillDown = async () => {
    if (!box || box.p1 === box.p0) return;
    const cells: { i: number; ci: number; value: string }[] = [];
    for (let c = box.c0; c <= box.c1; c++) {
      const ci = visCols[c]; const top = rows[box.p0];
      if (ci === undefined || !top) continue;
      const src = rawOf(top.i, ci);
      for (let p = box.p0 + 1; p <= box.p1; p++) {
        const r = rows[p];
        if (r) cells.push({ i: r.i, ci, value: src.startsWith('=') ? shiftFormula(src, r.no - top.no) : src });
      }
    }
    await writeCells(cells);
  };
  const clearBox = () => writeCells(boxCells().filter((x) => rawOf(x.i, x.ci) !== '').map((x) => ({ ...x, value: '' })));
  const copyBox = () => {
    if (!box) return;
    const text = Array.from({ length: box.p1 - box.p0 + 1 }, (_, dp) => Array.from({ length: box.c1 - box.c0 + 1 }, (_, dc) => String(rows[box.p0 + dp]?.r[visCols[box.c0 + dc]] ?? '')).join('\t')).join('\n');
    void navigator.clipboard?.writeText(text);
    setPasteInfo(`${(box.p1 - box.p0 + 1) * (box.c1 - box.c0 + 1)} sel disalin.`);
  };
  const focusGrid = () => scrollRef.current?.focus({ preventScroll: true });
  // ---- Undo edit sel (paste, hapus, isi ke bawah, edit satu sel) digabung dengan undo tampilan: `depth` = jumlah
  // riwayat tampilan saat edit dicatat, jadi yang dibatalkan selalu aksi terakhir (tampilan atau isi sel). ----
  // Blok sel dengan drag mouse/touchpad (tahan klik lalu geser), seperti Sheets
  const dragging = useRef(false);
  const pickDragging = useRef(false);
  useEffect(() => {
    const up = () => { pickDragging.current = false; if (dragging.current) { dragging.current = false; focusGrid(); } };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);
  const startEditWith = (i: number, ci: number, initial: string) => {
    startEdit(i, ci);
    setEditing((e) => (e ? { ...e, value: initial } : e));
    setCaret(initial.length);
  };
  // Sel aktif selalu kelihatan (geser otomatis saat pindah pakai keyboard)
  useEffect(() => {
    if (!sel) return;
    scrollRef.current?.querySelector(`[data-cell="${sel.b[0]}:${sel.b[1]}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [sel]);
  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== scrollRef.current || !sel || !rows.length) return; // ketikan di kolom edit/tombol bukan urusan grid
    const meta = e.metaKey || e.ctrlKey;
    const [p, c] = sel.b;
    const go = (np: number, nc: number, extend: boolean) => {
      const b: [number, number] = [Math.max(0, Math.min(rows.length - 1, np)), Math.max(0, Math.min(visCols.length - 1, nc))];
      setSel((s) => (extend && s ? { a: s.a, b } : { a: b, b }));
    };
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) { e.preventDefault(); const [dp, dc] = moves[e.key]; go(meta ? (dp ? (dp > 0 ? rows.length - 1 : 0) : p) : p + dp, meta ? (dc ? (dc > 0 ? visCols.length - 1 : 0) : c) : c + dc, e.shiftKey); return; }
    if (e.key === 'Tab') { e.preventDefault(); go(p, c + (e.shiftKey ? -1 : 1), false); return; }
    const r = rows[p]; const ci = visCols[c];
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      if (r && ci !== undefined && canEdit?.(r.i, ci) && kindOf?.(ci) !== 'file' && kindOf?.(ci) !== 'media') startEdit(r.i, ci); else go(p + 1, c, false);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void clearBox(); return; }
    if (meta && e.key.toLowerCase() === 'c') { e.preventDefault(); copyBox(); return; }
    if (meta && e.key.toLowerCase() === 'd') { e.preventDefault(); void fillDown(); return; }
    if (meta && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel({ a: [0, 0], b: [rows.length - 1, visCols.length - 1] }); return; }
    // Mulai mengetik di sel aktif = langsung mengisi (seperti Sheets)
    if (e.key.length === 1 && !meta && !e.altKey && r && ci !== undefined && writable(r.i, ci)) { e.preventDefault(); startEditWith(r.i, ci, e.key); }
  };
  const onGridPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (e.target !== scrollRef.current || !box) return;
    e.preventDefault();
    const grid = clipGrid(e.clipboardData.getData('text'));
    // Satu nilai ke rentang = isi semua sel terpilih
    if (grid.length === 1 && grid[0].length === 1 && (box.p1 > box.p0 || box.c1 > box.c0)) void writeCells(boxCells().map((x) => ({ ...x, value: grid[0][0].trim() })));
    else void pasteGrid(box.p0, box.c0, grid);
  };

  // ---- Preferensi tampilan per tabel (di browser): lebar kolom, wrap teks, kolom yang ditandai duplikat ----
  const prefsKey = `${storageKey ?? `grid:${headers[0] ?? ''}`}:prefs`;
  const [prefs, setPrefsState] = useState<GridPrefs>(() => { try { return { widths: {}, wrap: false, dup: [], ...JSON.parse(localStorage.getItem(prefsKey) || '{}') }; } catch { return { widths: {}, wrap: false, dup: [] }; } });
  const setPrefs = (patch: Partial<GridPrefs>) => setPrefsState((x) => {
    const next = { ...x, ...patch };
    try { localStorage.setItem(prefsKey, JSON.stringify(next)); } catch { /* abaikan */ }
    return next;
  });
  const colW = (ci: number): React.CSSProperties => (prefs.widths[ci] ? { width: prefs.widths[ci], minWidth: prefs.widths[ci], maxWidth: prefs.widths[ci] } : {});
  const startResize = (ci: number, e: React.MouseEvent<HTMLSpanElement>) => {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX;
    const startW = (e.currentTarget.parentElement?.getBoundingClientRect().width ?? 120) / zoom;
    let w = startW;
    const move = (ev: MouseEvent) => { w = Math.max(48, Math.round(startW + (ev.clientX - startX) / zoom)); setPrefsState((x) => ({ ...x, widths: { ...x.widths, [ci]: w } })); };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); setPrefs({ widths: { ...prefs.widths, [ci]: w } }); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const dupCounts = useMemo(() => {
    const out = new Map<number, Map<string, number>>();
    for (const ci of prefs.dup) {
      const m = new Map<string, number>();
      allRows.forEach((r) => { const k = String(r[ci] ?? '').trim().toLowerCase(); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
      out.set(ci, m);
    }
    return out;
  }, [prefs.dup, allRows]);
  const isDup = (ci: number, v: Cell) => (dupCounts.get(ci)?.get(String(v ?? '').trim().toLowerCase()) ?? 0) > 1;
  const exportCsv = () => {
    const lines = [visCols.map((ci) => csvCell(headers[ci])).join(','), ...rows.map(({ r }) => visCols.map((ci) => csvCell(r[ci])).join(','))];
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${(storageKey ?? 'tabel').replace(/[^\w-]+/g, '-')}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ---- Pengaturan bersama tim (server): dropdown per kolom, warna otomatis, tampilan tersimpan ----
  type Rule = { header: string; op: CondOp; a: string; b?: string; color: string; row: boolean };
  type SavedView = { name: string; state: { sort?: { h: string; dir: 1 | -1 } | null; hidden?: Record<string, string[]>; only?: Record<string, string[]>; cond?: Record<string, Cond>; hiddenCols?: string[] } };
  const [config, setConfig] = useState<{ validations: Record<string, string[]>; rules: Rule[]; views: SavedView[]; locks?: string[] }>({ validations: {}, rules: [], views: [], locks: [] });
  const [isOwner] = useState(() => { try { const r = JSON.parse(localStorage.getItem('azera_admin') || '{}').role; return r === 'owner' || r === 'developer'; } catch { return false; } });
  const lockedCol = (ci: number) => Boolean(config.locks?.includes(headers[ci]));
  const canUndo = canUndoView || editLog.length > 0;
  const undoAll = () => {
    const last = editLog[editLog.length - 1];
    if (!last || last.depth < viewDepth) { undoView(); return; }
    setEditLog((l) => l.slice(0, -1));
    // Baris dicari ulang lewat id (urutan bisa berubah setelah data dimuat ulang); tanpa id pakai index asli
    const idx = (c: { i: number; key?: string }) => (c.key ? allRows.findIndex((_, j) => keyOf(j) === c.key) : c.i);
    void writeCells(last.cells.map((c) => ({ i: idx(c), ci: c.ci, value: c.before })).filter((c) => c.i >= 0), 0, false)
      .then(() => setPasteInfo(`Undo: ${last.cells.length} sel dikembalikan.`));
  };
  const undoRef = useRef(undoAll);
  useEffect(() => { undoRef.current = undoAll; });
  useEffect(() => {
    if (!canUndo) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      // Ctrl+Z di kotak teks tetap undo ketikan bawaan browser
      if ((e.target as HTMLElement).closest?.('input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUndo]);
  const cfgUrl = configKey ? `/admin/sheet-config/${encodeURIComponent(configKey)}` : '';
  useEffect(() => {
    if (!cfgUrl) return;
    let alive = true;
    api.get(cfgUrl).then((r) => { if (alive) setConfig(r.data); }).catch(() => undefined);
    return () => { alive = false; };
  }, [cfgUrl]);
  const saveConfig = async (patch: Partial<typeof config>) => {
    if (!cfgUrl) return;
    setConfig((c) => ({ ...c, ...patch }));
    try { setConfig((await api.put(cfgUrl, patch)).data); } catch { setActionError('Gagal menyimpan pengaturan tabel. Coba lagi.'); }
  };
  const optionsOf = (ci: number) => config.validations[headers[ci]] ?? [];
  const rulesByCol = useMemo(() => config.rules.map((r) => ({ ...r, ci: headers.indexOf(r.header) })).filter((r) => r.ci >= 0), [config.rules, headers]);
  const rowColor = (r: Cell[]) => rulesByCol.find((x) => x.row && matchCond(r[x.ci], x))?.color;
  const cellColor = (r: Cell[], ci: number) => rulesByCol.find((x) => !x.row && x.ci === ci && matchCond(r[ci], x))?.color;
  const [panel, setPanel] = useState<null | 'rules' | 'views' | 'pivot' | 'cell'>(null);
  // ---- Ringkasan per grup (pivot) + grafik batang, dari baris yang sedang tampil ----
  const [pivot, setPivot] = useState<{ by: number; val: number; agg: AggOp }>({ by: 0, val: -1, agg: 'sum' });
  const pivotRows = useMemo(() => {
    if (panel !== 'pivot') return [];
    const groups = new Map<string, Cell[]>();
    rows.forEach(({ r }) => { const k = String(r[pivot.by] ?? '').trim() || '(Kosong)'; const list = groups.get(k) ?? []; list.push(pivot.val >= 0 ? r[pivot.val] : 1); groups.set(k, list); });
    return [...groups.entries()].map(([k, vals]) => {
      const nums = vals.map(toNumber).filter((n): n is number => n !== null);
      const value = pivot.val < 0 ? vals.length : pivot.agg === 'count' ? vals.filter((v) => !isEmpty(v)).length
        : !nums.length ? 0 : pivot.agg === 'sum' ? nums.reduce((a, b) => a + b, 0) : pivot.agg === 'avg' ? nums.reduce((a, b) => a + b, 0) / nums.length
          : pivot.agg === 'min' ? Math.min(...nums) : Math.max(...nums);
      return { k, value, n: vals.length };
    }).sort((a, b) => b.value - a.value);
  }, [panel, rows, pivot]);
  const pivotMax = Math.max(1, ...pivotRows.map((x) => Math.abs(x.value)));
  // ---- Komentar & riwayat sel ----
  const colIdOf = (ci: number) => activity?.columnOf?.(ci) ?? headers[ci];
  const actBase = activity ? `/admin/sheet-activity/${encodeURIComponent(activity.key)}` : '';
  const [commented, setCommented] = useState<Map<string, number>>(new Map());
  const loadCommented = useCallback(() => {
    if (!actBase) return;
    api.get(`${actBase}/commented`).then((r) => setCommented(new Map((r.data as { rowId: string; column: string; count: number }[]).map((x) => [`${x.rowId}|${x.column}`, x.count])))).catch(() => undefined);
  }, [actBase]);
  useEffect(() => { loadCommented(); }, [loadCommented]);
  const commentCount = (i: number, ci: number) => (activity ? commented.get(`${activity.rowIdOf(i)}|${colIdOf(ci)}`) ?? 0 : 0);
  type ActItem = { _id: string; kind: 'edit' | 'comment'; text: string; userName: string; resolved: boolean; createdAt: string };
  const [cellAct, setCellAct] = useState<{ i: number; ci: number; items: ActItem[] } | null>(null);
  const [commentText, setCommentText] = useState('');
  const activeCell = sel && rows[sel.b[0]] && visCols[sel.b[1]] !== undefined ? { i: rows[sel.b[0]].i, ci: visCols[sel.b[1]] } : null;
  const openCellAct = async (i: number, ci: number) => {
    const rowId = activity?.rowIdOf(i);
    if (!actBase || !rowId) return;
    setPanel('cell');
    try { setCellAct({ i, ci, items: (await api.get(`${actBase}/cell`, { params: { rowId, column: colIdOf(ci) } })).data }); } catch { setCellAct({ i, ci, items: [] }); }
  };
  const sendComment = async () => {
    if (!cellAct || !commentText.trim()) return;
    try {
      await api.post(`${actBase}/comments`, { rowId: activity!.rowIdOf(cellAct.i), column: colIdOf(cellAct.ci), text: commentText.trim() });
      setCommentText('');
      await openCellAct(cellAct.i, cellAct.ci);
      loadCommented();
    } catch { setActionError('Gagal mengirim komentar.'); }
  };
  const resolveComment = async (id: string, resolved: boolean) => {
    await api.patch(`${actBase}/comments/${id}`, { resolved }).catch(() => undefined);
    if (cellAct) await openCellAct(cellAct.i, cellAct.ci);
    loadCommented();
  };
  const [ruleDraft, setRuleDraft] = useState<Rule>({ header: '', op: 'eq', a: '', color: RULE_COLORS[0], row: true });
  const [viewName, setViewName] = useState('');
  const currentViewState = (): SavedView['state'] => ({
    sort: sort ? { h: headers[sort.col], dir: sort.dir } : null,
    hidden: Object.fromEntries(Object.entries(hidden).filter(([, v]) => v.size).map(([ci, v]) => [headers[Number(ci)], [...v]])),
    only: Object.fromEntries(Object.entries(only).map(([ci, v]) => [headers[Number(ci)], [...v]])),
    cond: Object.fromEntries(Object.entries(cond).map(([ci, v]) => [headers[Number(ci)], v])),
    hiddenCols: hiddenCols.map((ci) => headers[ci]),
  });
  const applyView = (st: SavedView['state']) => {
    const idx = (h: string) => headers.indexOf(h);
    const byIdx = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([h, v]) => [idx(h), v] as const).filter(([i]) => i >= 0)) as Record<number, T>;
    setView({
      sort: st.sort && idx(st.sort.h) >= 0 ? { col: idx(st.sort.h), dir: st.sort.dir } : null,
      hidden: Object.fromEntries(Object.entries(byIdx(st.hidden)).map(([k, v]) => [k, new Set(v)])),
      only: Object.fromEntries(Object.entries(byIdx(st.only)).map(([k, v]) => [k, new Set(v)])),
      cond: byIdx(st.cond),
      hiddenCols: (st.hiddenCols ?? []).map(idx).filter((i) => i >= 0),
    });
    setPanel(null);
  };

  // ---- Centang baris (klik nomor baris) untuk aksi massal ----
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const pickedList = [...picked].filter((i) => i < allRows.length);
  const togglePick = (i: number) => setPicked((x) => { const n = new Set(x); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const allPicked = rows.length > 0 && rows.every(({ i }) => picked.has(i));

  const pickFiles = (row: number, col: number) => {
    uploadTarget.current = { row, col };
    if (fileInput.current) fileInput.current.accept = kindOf?.(col) === 'media' ? 'image/*,video/*' : 'image/*';
    fileInput.current?.click();
  };

  const onFiles = async (files: FileList | null) => {
    const target = uploadTarget.current;
    if (!target || !files?.length || !onUpload) return;
    setSaving(`${target.row}:${target.col}`);
    setActionError('');
    try {
      await onUpload(target.row, target.col, [...files]);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSaving(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const cellBase: React.CSSProperties = {
    borderRight: `1px solid ${GRID}`, borderBottom: `1px solid ${GRID}`, padding: '6px 10px',
    whiteSpace: prefs.wrap ? 'normal' : 'nowrap', wordBreak: prefs.wrap ? 'break-word' : undefined, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '280px', fontSize: '0.8rem', color: '#202124',
  };
  const rowNoStyle: React.CSSProperties = {
    ...cellBase, position: 'sticky', left: 0, zIndex: 1, width: ROW_NO_W, minWidth: ROW_NO_W, textAlign: 'center',
    background: HEAD_BG, color: '#5f6368', fontSize: '0.72rem',
  };
  const stickyRight: React.CSSProperties = wide ? { position: 'sticky', right: 0 } : {};
  const inputType = (k?: CellKind) => (k === 'number' ? 'text' : k === 'date' ? 'date' : k === 'link' ? 'url' : 'text');

  const renderEditableCell = (row: number, col: number, v: Cell) => {
    const kind = kindOf?.(col);
    const editable = canEdit?.(row, col);
    const busy = saving === `${row}:${col}`;
    if (editing && editing.row === row && editing.col === col && optionsOf(col).length && !editing.value.startsWith('=')) {
      const opts = optionsOf(col);
      return (
        <select autoFocus value={opts.includes(editing.value) ? editing.value : ''} aria-label={`Pilih ${headers[col]}`}
          onChange={(e) => { const value = e.target.value; setEditing(null); focusGrid(); if (value !== rawOf(row, col)) void writeCells([{ i: row, ci: col, value }]); }}
          onBlur={() => setEditing(null)} onKeyDown={(e) => { if (e.key === 'Escape') { setEditing(null); focusGrid(); } }} onClick={(e) => e.stopPropagation()}
          style={{ width: '100%', minWidth: '140px', border: '2px solid #1a73e8', borderRadius: '2px', padding: '2px 4px', fontSize: '0.8rem', background: 'white' }}>
          <option value="">(kosong)</option>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          {editing.value && !opts.includes(editing.value) && <option value={editing.value}>{editing.value} (di luar pilihan)</option>}
        </select>
      );
    }
    if (editing && editing.row === row && editing.col === col) {
      return (
        <input
          ref={editInput}
          autoFocus
          type={editing.value.startsWith('=') ? 'text' : inputType(kind)}
          inputMode={kind === 'number' ? 'numeric' : undefined}
          value={editing.value}
          aria-label={`Edit ${headers[col]}`}
          placeholder={kind === 'link' ? 'https://...' : undefined}
          onChange={(e) => { setEditing({ ...editing, value: e.target.value }); setCaret(e.target.selectionStart ?? e.target.value.length); setSugIdx(0); setEditRect(e.target.getBoundingClientRect()); }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
          onFocus={(e) => setEditRect(e.currentTarget.getBoundingClientRect())}
          onPaste={(e) => void pasteBlock(e)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (suggestions.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSugIdx((i) => (i + 1) % suggestions.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSugIdx((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); acceptSuggestion(suggestions[Math.min(sugIdx, suggestions.length - 1)].name); return; }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && box && (box.p1 > box.p0 || box.c1 > box.c0)) {
              e.preventDefault();
              const value = editing.value;
              setEditing(null); focusGrid();
              void writeCells(boxCells().map((x) => ({ ...x, value })));
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              const p = rows.findIndex((x) => x.i === editing.row), c = visCols.indexOf(editing.col);
              void commit();
              if (p >= 0 && c >= 0) { const b: [number, number] = [Math.min(rows.length - 1, p + 1), c]; setSel({ a: b, b }); }
              focusGrid();
            }
            if (e.key === 'Escape') { setEditing(null); focusGrid(); }
          }}
          onClick={(e) => e.stopPropagation()}
          style={{ width: '100%', minWidth: '160px', border: '2px solid #1a73e8', borderRadius: '2px', padding: '3px 6px', fontSize: '0.8rem', outline: 'none', fontFamily: 'inherit' }}
        />
      );
    }
    if (kind === 'file' || kind === 'media') {
      const urls = String(v || '').split(' ').filter(Boolean);
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          {urls.map((u, i) => !/^https?:\/\//.test(u) ? <span key={u}>{u}</span> : isImageUrl(u) ? (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={`Buka gambar ${i + 1}`} style={{ display: 'inline-flex' }}>
              <img src={thumbUrl(u)} alt={`Gambar ${i + 1}`} loading="lazy" style={{ width: 26, height: 26, objectFit: 'cover', borderRadius: 4, border: `1px solid ${GRID}` }} />
            </a>
          ) : (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: '#1a73e8' }}>{kind === 'media' ? 'File' : 'Gambar'} {i + 1}</a>
          ))}
          {editable && (
            <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); pickFiles(row, col); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', border: '1px solid #c9b6f7', background: 'white', color: '#6728e4', borderRadius: '6px', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
              <Upload size={12} /> {busy ? 'Mengunggah…' : kind === 'media' && urls.length ? 'Ganti' : 'Upload'}
            </button>
          )}
        </span>
      );
    }
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', opacity: busy ? 0.5 : 1 }}>
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {busy ? 'Menyimpan…' : v === '' && editable ? <span style={{ color: '#9a99a6' }}>Klik 2x untuk isi</span> : renderCell(v, headers[col])}
        </span>
        {editable && !busy && <Pencil size={11} color="#9a99a6" style={{ flexShrink: 0 }} />}
      </span>
    );
  };

  const colCount = visCols.length +(rowAction ? 1 : 0) + (addColumnMenu ? 1 : 0);

  return (
    <div>
      {tip && (
        <div role="tooltip" style={{
          position: 'fixed', zIndex: 300, pointerEvents: 'none', maxWidth: '380px',
          // di bawah sel; kalau mepet bawah layar, taruh di atasnya
          ...(tip.rect.bottom + 160 > window.innerHeight ? { bottom: window.innerHeight - tip.rect.top + 6 } : { top: tip.rect.bottom + 6 }),
          left: Math.min(tip.rect.left, window.innerWidth - 396),
          background: '#191c20', color: 'white', borderRadius: '10px', padding: '10px 12px',
          fontSize: '0.78rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
        }}>
          {tip.text}
        </div>
      )}
      {editing && editRect && suggestions.length > 0 && (
        <div role="listbox" aria-label="Saran fungsi" style={popupBox(editRect)}>
          {suggestions.map((fn, k) => (
            <div key={fn.name} role="option" aria-selected={k === sugIdx} onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(fn.name); }}
              style={{ padding: '6px 10px', cursor: 'pointer', background: k === sugIdx ? '#e8f0fe' : 'white' }}>
              <b>{fn.name}</b><span style={{ color: '#5f6368' }}>({fn.args.join(', ')})</span>
              {k === sugIdx && <div style={{ color: '#5f6368', marginTop: '2px' }}>{fn.desc}</div>}
            </div>
          ))}
        </div>
      )}
      {editing && editRect && callHint && (
        // Tembus klik (seperti Sheets): sel di bawah petunjuk tetap bisa diklik untuk disisipkan sebagai referensi
        <div role="tooltip" style={{ ...popupBox(editRect), padding: '8px 10px', pointerEvents: 'none', opacity: 0.97 }}>
          <div><b>{callHint.fn.name}</b>(
            {callHint.fn.args.map((arg, k) => {
              const last = k === callHint.fn.args.length - 1;
              const on = k === callHint.arg || (last && callHint.arg > k && arg.includes('…'));
              return <span key={arg}>{k > 0 && ', '}<span style={on ? { fontWeight: 700, color: '#1a73e8', textDecoration: 'underline' } : { color: '#5f6368' }}>{arg}</span></span>;
            })})
          </div>
          <div style={{ color: '#5f6368', marginTop: '3px' }}>{callHint.fn.desc}</div>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <div style={{ color: '#777683', fontSize: '0.8rem', minWidth: 0 }}>{hint}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', flex: '0 1 auto', minWidth: 0 }}>
          <ViewToolbar
            columns={headers.map((h, ci) => ({ id: String(ci), label: `${colLetter(ci)} · ${h}`, visible: !hiddenCols.includes(ci) }))}
            onToggleColumn={(id) => toggleCol(Number(id))}
            onShowAll={() => setView((v) => ({ ...v, hiddenCols: [] }))}
            canUndo={canUndo} onUndo={() => { setMenu(null); undoAll(); }}
            canReset={Boolean(activeFilters.length || sort || hiddenCols.length)}
            onReset={() => { setMenu(null); setView(EMPTY_VIEW); }} />
          {wide && <FreezeControl freeze={freeze} onChange={setFreeze} maxCols={visCols.length} />}
          {activity && (
            <button type="button" disabled={!activeCell} onClick={() => { if (panel === 'cell') setPanel(null); else if (activeCell) void openCellAct(activeCell.i, activeCell.ci); }}
              title="Komentar & riwayat perubahan sel yang dipilih" style={{ ...toolBtn, background: panel === 'cell' ? '#e1e0ff' : 'white', opacity: activeCell ? 1 : 0.5 }}><MessageSquare size={15} /> Komentar</button>
          )}
          <button type="button" onClick={() => setPanel(panel === 'pivot' ? null : 'pivot')} title="Ringkasan per grup + grafik (mis. total views per PIC / platform)" style={{ ...toolBtn, background: panel === 'pivot' ? '#e1e0ff' : 'white' }}><BarChart3 size={15} /> Grafik</button>
          {configKey && (<>
            <button type="button" onClick={() => setPanel(panel === 'views' ? null : 'views')} title="Tampilan tersimpan (filter/urutan/kolom), dipakai bersama tim" style={{ ...toolBtn, background: panel === 'views' ? '#e1e0ff' : 'white' }}><Bookmark size={15} /> Tampilan</button>
            <button type="button" onClick={() => setPanel(panel === 'rules' ? null : 'rules')} title="Warna otomatis sesuai isi sel" style={{ ...toolBtn, background: panel === 'rules' || config.rules.length ? '#e1e0ff' : 'white' }}><Paintbrush size={15} /> Warna{config.rules.length ? ` (${config.rules.length})` : ''}</button>
          </>)}
          <button type="button" onClick={() => setPrefs({ wrap: !prefs.wrap })} aria-pressed={prefs.wrap} title="Teks panjang dibungkus ke baris berikutnya"
            style={{ ...toolBtn, background: prefs.wrap ? '#e1e0ff' : 'white' }}><WrapText size={15} /> Wrap</button>
          <button type="button" onClick={exportCsv} title="Unduh baris & kolom yang sedang tampil (sesuai filter) sebagai CSV" style={toolBtn}><Download size={15} /> CSV</button>
          <div role="group" aria-label="Zoom tabel" style={{ display: 'flex', alignItems: 'center', height: '36px', border: '1.5px solid #e1e0ff', borderRadius: '10px', background: 'white', overflow: 'hidden' }}>
            <button type="button" onClick={() => stepZoom(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Perkecil tabel" title="Perkecil (Cmd/Ctrl + scroll)" style={zoomBtn}><ZoomOut size={15} /></button>
            <button type="button" onClick={() => setZoom(1)} title="Kembali ke 100%" style={{ ...zoomBtn, width: '48px', fontSize: '0.75rem', fontWeight: 700 }}>{Math.round(zoom * 100)}%</button>
            <button type="button" onClick={() => stepZoom(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Perbesar tabel" title="Perbesar (Cmd/Ctrl + scroll)" style={zoomBtn}><ZoomIn size={15} /></button>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '0 12px', height: '36px', border: '1.5px solid #e1e0ff', borderRadius: '10px', background: 'white', flex: '0 1 280px', minWidth: 0 }}>
            <Search size={14} color="#777683" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); setHitIdx(-1); }} placeholder="Cari di tabel ini…" aria-label="Cari di tabel"
              onKeyDown={searchHighlight ? (e) => { if (e.key === 'Enter') { e.preventDefault(); jumpHit(e.shiftKey ? -1 : 1); } } : undefined}
              title={searchHighlight ? 'Sel yang cocok ditandai kuning. Enter = berikutnya, Shift+Enter = sebelumnya' : undefined}
              style={{ border: 'none', outline: 'none', fontSize: '0.8rem', fontFamily: 'var(--font-display)', flex: 1, minWidth: 0, background: 'transparent' }} />
            {searchHighlight && q && <span style={{ fontSize: '0.72rem', color: '#777683', whiteSpace: 'nowrap' }}>{hits.length ? `${hitIdx + 1 || '-'}/${hits.length}` : '0 cocok'}</span>}
          </label>
        </div>
      </div>

      {actionError && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', marginBottom: '10px', borderRadius: '10px', background: '#ffdad6', color: '#93000a', fontSize: '0.8rem' }}>
          {actionError}
          <button type="button" onClick={() => setActionError('')} aria-label="Tutup pesan" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#93000a', display: 'flex' }}><X size={14} /></button>
        </div>
      )}

      {pasteInfo && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', marginBottom: '10px', borderRadius: '10px', background: '#e6f4ea', color: '#146c2e', fontSize: '0.8rem' }}>
          {pasteInfo}
          <button type="button" onClick={() => setPasteInfo('')} aria-label="Tutup pesan" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#146c2e', display: 'flex' }}><X size={14} /></button>
        </div>
      )}

      <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />

      {panel === 'cell' && cellAct && (
        <div style={panelBox}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <b style={{ flex: 1 }}>Sel {colLetter(cellAct.ci)}{(rows.find((x) => x.i === cellAct.i)?.no) ?? ''} · {headers[cellAct.ci]}</b>
            <button type="button" aria-label="Tutup" onClick={() => setPanel(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: '#5f6368' }}><X size={14} /></button>
          </div>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
            <input value={commentText} onChange={(e) => setCommentText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void sendComment(); }}
              placeholder="Tulis komentar, mis. @Desi tolong cek link ini" aria-label="Komentar" style={{ ...panelInput, flex: 1 }} />
            <button type="button" disabled={!commentText.trim()} onClick={() => void sendComment()} style={{ ...panelBtn, opacity: commentText.trim() ? 1 : 0.5 }}>Kirim</button>
          </div>
          <div style={{ display: 'grid', gap: '6px', maxHeight: '260px', overflowY: 'auto' }}>
            {cellAct.items.length === 0 && <span style={{ color: '#9a99a6' }}>Belum ada komentar atau perubahan tercatat di sel ini.</span>}
            {cellAct.items.map((x) => (
              <div key={x._id} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', opacity: x.resolved ? 0.55 : 1 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: x.kind === 'comment' ? '#e1e0ff' : '#eef0f2', color: x.kind === 'comment' ? '#6728e4' : '#5f6368' }}>{x.kind === 'comment' ? 'Komentar' : 'Diubah'}</span>
                <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
                  <b>{x.userName}</b> <span style={{ color: '#9a99a6', fontSize: '0.72rem' }}>{new Date(x.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</span><br />
                  {x.kind === 'edit' ? <>menjadi <code>{x.text || '(kosong)'}</code></> : x.text}
                </span>
                {x.kind === 'comment' && <button type="button" onClick={() => void resolveComment(x._id, !x.resolved)} style={{ background: 'none', border: 'none', color: '#6728e4', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>{x.resolved ? 'Buka lagi' : 'Selesai'}</button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {panel === 'pivot' && (
        <div style={panelBox}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
            <b>Ringkasan per grup</b>
            <span>Kelompokkan</span>
            <select value={pivot.by} onChange={(e) => setPivot({ ...pivot, by: Number(e.target.value) })} aria-label="Kelompokkan berdasarkan" style={panelInput}>
              {visCols.map((ci) => <option key={ci} value={ci}>{headers[ci]}</option>)}
            </select>
            <span>nilai</span>
            <select value={pivot.val} onChange={(e) => setPivot({ ...pivot, val: Number(e.target.value) })} aria-label="Kolom nilai" style={panelInput}>
              <option value={-1}>Jumlah baris</option>
              {visCols.map((ci) => <option key={ci} value={ci}>{headers[ci]}</option>)}
            </select>
            {pivot.val >= 0 && (
              <select value={pivot.agg} onChange={(e) => setPivot({ ...pivot, agg: e.target.value as AggOp })} aria-label="Agregasi" style={panelInput}>
                {(['sum', 'avg', 'min', 'max', 'count'] as AggOp[]).map((o) => <option key={o} value={o}>{AGG_LABEL[o]}</option>)}
              </select>
            )}
            <span style={{ color: '#777683' }}>· dari {rows.length} baris yang tampil (ikut filter)</span>
          </div>
          <div style={{ display: 'grid', gap: '4px', maxHeight: '320px', overflowY: 'auto' }}>
            {pivotRows.length === 0 && <span style={{ color: '#9a99a6' }}>Tidak ada data.</span>}
            {pivotRows.map((g) => (
              <div key={g.k} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 220px) 1fr auto', alignItems: 'center', gap: '10px' }}>
                <span title={g.k} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.k} <span style={{ color: '#9a99a6' }}>({g.n})</span></span>
                <span style={{ height: '16px', borderRadius: '4px', background: '#ece8fd' }}><span style={{ display: 'block', height: '100%', width: `${(Math.abs(g.value) / pivotMax) * 100}%`, borderRadius: '4px', background: '#6728e4' }} /></span>
                <b style={{ minWidth: '70px', textAlign: 'right' }}>{g.value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      {panel === 'views' && (
        <div style={panelBox}>
          <p style={{ fontWeight: 700, marginBottom: '6px' }}>Tampilan tersimpan <span style={{ fontWeight: 400, color: '#777683' }}>· filter, urutan & kolom tersembunyi, dipakai bersama tim</span></p>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
            {config.views.length === 0 && <span style={{ color: '#9a99a6' }}>Belum ada tampilan tersimpan.</span>}
            {config.views.map((v) => (
              <span key={v.name} style={{ display: 'inline-flex', alignItems: 'center', borderRadius: '999px', border: '1px solid #c9b6f7', background: 'white' }}>
                <button type="button" onClick={() => applyView(v.state)} style={{ background: 'none', border: 'none', padding: '4px 4px 4px 10px', cursor: 'pointer', color: '#6728e4', fontWeight: 700, fontSize: '0.78rem' }}>{v.name}</button>
                <button type="button" aria-label={`Hapus tampilan ${v.name}`} onClick={() => void saveConfig({ views: config.views.filter((x) => x.name !== v.name) })} style={{ background: 'none', border: 'none', padding: '4px 8px 4px 2px', cursor: 'pointer', color: '#9a99a6', display: 'flex' }}><X size={12} /></button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="Nama tampilan, mis. Belum posting" aria-label="Nama tampilan" style={{ ...panelInput, flex: 1 }} />
            <button type="button" disabled={!viewName.trim()} onClick={() => { const name = viewName.trim(); void saveConfig({ views: [...config.views.filter((x) => x.name !== name), { name, state: currentViewState() }] }); setViewName(''); }}
              style={{ ...panelBtn, opacity: viewName.trim() ? 1 : 0.5 }}>Simpan tampilan sekarang</button>
          </div>
        </div>
      )}
      {panel === 'rules' && (
        <div style={panelBox}>
          <p style={{ fontWeight: 700, marginBottom: '6px' }}>Warna otomatis <span style={{ fontWeight: 400, color: '#777683' }}>· aturan pertama yang cocok yang dipakai, berlaku untuk seluruh tim</span></p>
          {config.rules.map((r, k) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: r.color, border: `1px solid ${GRID}` }} />
              <span style={{ flex: 1 }}>{r.row ? 'Baris' : 'Sel'} kalau <b>{r.header}</b> {COND_OPS.find((o) => o.op === r.op)?.label.toLowerCase()} {r.a}{r.b ? ` – ${r.b}` : ''}</span>
              <button type="button" aria-label="Hapus aturan" onClick={() => void saveConfig({ rules: config.rules.filter((_, j) => j !== k) })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ba1a1a', display: 'flex' }}><X size={14} /></button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '6px' }}>
            <select value={ruleDraft.header} onChange={(e) => setRuleDraft({ ...ruleDraft, header: e.target.value })} aria-label="Kolom" style={panelInput}>
              <option value="">Pilih kolom…</option>
              {headers.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
            <select value={ruleDraft.op} onChange={(e) => setRuleDraft({ ...ruleDraft, op: e.target.value as CondOp })} aria-label="Kondisi" style={panelInput}>
              {COND_OPS.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
            </select>
            {(COND_OPS.find((o) => o.op === ruleDraft.op)?.args ?? 1) >= 1 && <input value={ruleDraft.a} onChange={(e) => setRuleDraft({ ...ruleDraft, a: e.target.value })} placeholder="Nilai" aria-label="Nilai" style={{ ...panelInput, width: '110px' }} />}
            {COND_OPS.find((o) => o.op === ruleDraft.op)?.args === 2 && <input value={ruleDraft.b ?? ''} onChange={(e) => setRuleDraft({ ...ruleDraft, b: e.target.value })} placeholder="Sampai" aria-label="Nilai kedua" style={{ ...panelInput, width: '90px' }} />}
            {RULE_COLORS.map((c) => <button key={c} type="button" aria-label={`Warna ${c}`} onClick={() => setRuleDraft({ ...ruleDraft, color: c })} style={{ width: 22, height: 22, borderRadius: 6, background: c, border: ruleDraft.color === c ? '2px solid #6728e4' : `1px solid ${GRID}`, cursor: 'pointer' }} />)}
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><input type="checkbox" checked={ruleDraft.row} onChange={(e) => setRuleDraft({ ...ruleDraft, row: e.target.checked })} /> seluruh baris</label>
            <button type="button" disabled={!ruleDraft.header} onClick={() => { void saveConfig({ rules: [...config.rules, ruleDraft] }); setRuleDraft({ ...ruleDraft, a: '', b: undefined }); }} style={{ ...panelBtn, opacity: ruleDraft.header ? 1 : 0.5 }}>Tambah aturan</button>
          </div>
        </div>
      )}
      {bulkActions && pickedList.length > 0 && (
        <div role="region" aria-label="Aksi baris terpilih" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '8px 12px', marginBottom: '8px', borderRadius: '10px', background: '#f0eeff', fontFamily: 'var(--font-display)', fontSize: '0.8rem', color: '#191c20' }}>
          <b>{pickedList.length} baris dipilih</b>
          {bulkActions(pickedList, () => setPicked(new Set()))}
          <button type="button" onClick={() => setPicked(new Set())} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#6728e4', cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem' }}>Batal pilih</button>
        </div>
      )}
      <div ref={scrollRef} tabIndex={0} onKeyDown={onGridKey} onPaste={onGridPaste} onClickCapture={onLinkClick} aria-label="Tabel (panah = pindah sel, Enter = edit, Ctrl+C/V = salin/tempel, Ctrl+D = isi ke bawah)"
        style={{ background: 'white', border: `1px solid ${GRID}`, borderRadius: '10px', overflow: 'auto', maxHeight: maxHeight ?? 'calc(100vh - 300px)', minHeight: '240px', outline: 'none' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, minWidth: `${100 / zoom}%`, fontFamily: 'Arial, Helvetica, sans-serif', zoom }}>
          <thead ref={theadRef} style={{ position: 'sticky', top: 0, zIndex: 6 }}>
            <tr>
              <th style={{ ...rowNoStyle, zIndex: 3 }} />
              {visCols.map((ci) => (
                <th key={ci} ref={(el) => { if (el) letterRefs.current.set(ci, el); else letterRefs.current.delete(ci); }}
                  title="Klik = blok kolom, Shift+klik = blok beberapa kolom (lalu Ctrl+C)"
                  onMouseDown={(e) => {
                    if (!rows.length) return;
                    e.preventDefault();
                    const c = visCols.indexOf(ci), last = rows.length - 1;
                    // b di baris atas supaya tabel tidak ikut gulir ke bawah
                    setSel(e.shiftKey && sel ? { a: [last, sel.a[1]], b: [0, c] } : { a: [last, c], b: [0, c] });
                    focusGrid();
                  }}
                  style={{ ...cellBase, background: box && box.p0 === 0 && box.p1 === rows.length - 1 && visCols.indexOf(ci) >= box.c0 && visCols.indexOf(ci) <= box.c1 ? '#d3e3fd' : HEAD_BG, color: '#5f6368', fontWeight: 400, fontSize: '0.72rem', textAlign: 'center', padding: '3px 10px', cursor: 'pointer', userSelect: 'none', ...colW(ci), ...colStick(ci, 3) }}>
                  {colLetter(ci)}
                </th>
              ))}
              {addColumnMenu && <th style={{ ...cellBase, background: HEAD_BG }} />}
              {rowAction && <th style={{ ...cellBase, background: HEAD_BG }} />}
            </tr>
            <tr>
              <th style={{ ...rowNoStyle, zIndex: 3 }}>
                {bulkActions ? (
                  <input type="checkbox" checked={allPicked} aria-label="Pilih semua baris yang tampil"
                    onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map(({ i }) => i)))} style={{ accentColor: '#6728e4' }} />
                ) : 1}
              </th>
              {visCols.map((ci) => {
                const h = headers[ci];
                const on = isFiltered(ci) || sort?.col === ci;
                const SortIcon = sort?.col === ci ? (sort.dir === 1 ? ArrowDownAZ : ArrowDownZA) : ListFilter;
                return (
                  <th key={ci} title={onMoveColumn ? `${h} (tarik untuk memindah kolom)` : h}
                    draggable={Boolean(onMoveColumn)}
                    onDragStart={onMoveColumn ? (e) => { e.dataTransfer.effectAllowed = 'move'; setDrag({ from: ci, over: null }); } : undefined}
                    onDragOver={drag ? (e) => { e.preventDefault(); if (drag.over !== ci) setDrag({ ...drag, over: ci }); } : undefined}
                    onDrop={drag ? (e) => { e.preventDefault(); dropColumn(ci); } : undefined}
                    onDragEnd={() => setDrag(null)}
                    style={{
                      ...cellBase, position: 'relative', background: drag?.from === ci ? '#e4dbfb' : '#f3f0ff', fontWeight: 700, textAlign: 'left', ...colW(ci), ...colStick(ci, 3),
                      ...(onMoveColumn ? { cursor: 'grab' } : {}),
                      // Garis tujuan: kiri kalau digeser ke kiri, kanan kalau ke kanan
                      ...(drag && drag.over === ci && drag.from !== ci ? { boxShadow: `inset ${drag.from > ci ? 3 : -3}px 0 0 #6728e4` } : {}),
                    }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{h}</span>
                      {lockedCol(ci) && <span title="Dikunci: hanya owner yang bisa edit" style={{ display: 'flex', color: '#b06000' }}><Lock size={12} /></span>}
                      {headerIcon?.(ci)}
                      <button type="button" aria-label={`${columnMenu ? 'Atur, filter & urutkan' : 'Filter & urutkan'} ${h}`} title={columnMenu ? 'Atur kolom, filter & urutkan' : 'Filter & urutkan'}
                        onClick={(e) => { e.stopPropagation(); setMenu({ col: ci, rect: e.currentTarget.getBoundingClientRect() }); }}
                        style={{ flexShrink: 0, width: '22px', height: '22px', borderRadius: '4px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? '#6728e4' : 'transparent', color: on ? 'white' : '#5f6368' }}>
                        {isFiltered(ci) ? <ListFilter size={13} /> : <SortIcon size={13} />}
                      </button>
                    </div>
                    <span role="separator" aria-label={`Ubah lebar kolom ${h}`} title="Tarik untuk ubah lebar, klik 2x untuk kembali otomatis"
                      onMouseDown={(e) => startResize(ci, e)} onDoubleClick={() => { const w = { ...prefs.widths }; delete w[ci]; setPrefs({ widths: w }); }}
                      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: '6px', cursor: 'col-resize' }} />
                  </th>
                );
              })}
              {addColumnMenu && (
                <th style={{ ...cellBase, background: '#f3f0ff', padding: '3px 8px' }}>
                  <button type="button" aria-label="Tambah kolom" title="Tambah kolom"
                    onClick={(e) => setAddMenu(e.currentTarget.getBoundingClientRect())}
                    style={{ width: '24px', height: '24px', borderRadius: '6px', border: '1px dashed #c9b6f7', background: 'white', color: '#6728e4', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Plus size={14} />
                  </button>
                </th>
              )}
              {rowAction && <th style={{ ...cellBase, background: '#f3f0ff', fontWeight: 700, textAlign: 'left', ...stickyRight, zIndex: 3 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  {actionHeader ?? 'Aksi'}
                  {actionFilter && (
                    <select value={actionPick} onChange={(e) => setActionPick(e.target.value)} aria-label={`Filter ${actionHeader ?? 'Aksi'}`}
                      style={{ fontSize: '0.72rem', border: '1px solid #c9b6f7', borderRadius: '6px', padding: '1px 4px', background: actionPick ? '#e1e0ff' : 'white', color: '#1b1b24', cursor: 'pointer' }}>
                      <option value="">Semua ({allRows.length})</option>
                      {actionFilter.options.map((o) => (
                        <option key={o.value} value={o.value}>{o.label} ({allRows.filter((_, i) => actionFilter.values[i] === o.value).length})</option>
                      ))}
                    </select>
                  )}
                </span>
              </th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td style={rowNoStyle}>2</td>
                <td colSpan={colCount} style={{ ...cellBase, maxWidth: 'none', color: '#777683', padding: '28px 16px' }}>
                  {filtered ? 'Tidak ada baris yang cocok dengan pencarian/filter.' : emptyText}
                </td>
              </tr>
            ) : rows.map(({ r, i, no }, p) => {
              const isSel = selected === no;
              const mark = highlightRow?.(i);
              const rowTint = rulesByCol.length ? rowColor(r) : undefined;
              const bg = isSel ? '#e8f0fe' : mark ? '#fbf8ff' : rowTint ?? 'white';
              return (
                <tr key={i} ref={(el) => { bodyRowRefs.current[p] = el; }} onClick={(e) => { if (onRowClick) onRowClick(i, e); else setSelected(isSel ? null : no); }} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                  <td onClick={bulkActions ? (e) => { e.stopPropagation(); togglePick(i); } : undefined} title={i === lastLinkRow ? 'Link terakhir yang dibuka ada di baris ini' : bulkActions ? 'Klik untuk pilih baris (aksi massal)' : undefined}
                    style={{ ...rowNoStyle, cursor: bulkActions ? 'pointer' : undefined, background: picked.has(i) ? '#c9b6f7' : isSel ? '#d3e3fd' : i === lastLinkRow ? '#ffd8a8' : mark ? '#e9e1ff' : HEAD_BG,
                      ...(i === lastLinkRow ? { boxShadow: 'inset 3px 0 0 #f08c00' } : {}), color: isSel ? '#0b57d0' : mark ? '#6728e4' : '#5f6368', fontWeight: mark || picked.has(i) ? 700 : 400, ...(p < frozenRowCount ? { ...rowStick(p), zIndex: 5 } : {}) }}>
                    {bulkActions ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><input type="checkbox" readOnly checked={picked.has(i)} tabIndex={-1} style={{ accentColor: '#6728e4', pointerEvents: 'none' }} />{no}</span> : no}
                  </td>
                  {visCols.map((ci, cpos) => {
                    const v = r[ci] ?? '';
                    const editable = canEdit?.(i, ci) && !(lockedCol(ci) && !isOwner);
                    const selected = inBox(p, cpos);
                    const nComments = commentCount(i, ci);
                    const active = sel?.b[0] === p && sel.b[1] === cpos;
                    const dup = prefs.dup.includes(ci) && isDup(ci, v);
                    const tint = cellColor(r, ci) ?? rowTint;
                    const custom = customCell?.(i, ci, v);
                    const isEditingHere = editing?.row === i && editing.col === ci;
                    const refHit = refCells.has(`${ci}:${no}`) && !isEditingHere;
                    const errMsg = typeof v === 'string' ? FORMULA_ERRORS[v] : undefined;
                    return (
                      <td key={ci}
                        onMouseEnter={(e) => {
                          if (dragging.current) { setSel((s) => (s ? { a: s.a, b: [p, cpos] } : s)); return; }
                          if (!editable && custom === undefined) showTip(e, String(v));
                        }}
                        onMouseLeave={() => setTip(null)}
                        // Saat mengetik rumus, klik sel lain menyisipkan referensinya (tidak menutup editor)
                        data-cell={`${p}:${cpos}`}
                        // Klik pertama = pilih sel (bisa Ctrl+C/V/D ala Sheets), klik lagi di sel aktif / dobel klik / ketik = edit
                        onMouseDown={isFormulaEdit && !isEditingHere ? (e) => { e.preventDefault(); e.stopPropagation(); insertRef(ci, no, e.shiftKey); }
                          : isEditingHere ? undefined : (e) => { e.currentTarget.dataset.wasActive = active && !e.shiftKey ? '1' : ''; if (e.shiftKey && sel) { e.preventDefault(); setSel({ a: sel.a, b: [p, cpos] }); return; }
                            setSel({ a: [p, cpos], b: [p, cpos] });
                            // Tombol/link/input di dalam sel tetap bisa diklik; selain itu mulai blok (tanpa seleksi teks browser)
                            if (e.button === 0 && !(e.target as HTMLElement).closest('a,button,input,select,textarea')) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); dragging.current = true; } }}
                        onClick={isFormulaEdit && !isEditingHere ? (e) => e.stopPropagation() : editable && !isEditingHere ? (e) => { e.stopPropagation(); if (e.currentTarget.dataset.wasActive) startEdit(i, ci); else focusGrid(); } : (e) => { if (!isEditingHere && !(e.target as HTMLElement).closest('a,button,input,select')) focusGrid(); }}
                        title={errMsg ?? (formulaAt?.(i, ci) ? `Rumus: ${formulaAt(i, ci)}` : undefined)}
                        onDoubleClick={activity && !editable ? () => void openCellAct(i, ci) : editable && !isEditingHere ? () => startEdit(i, ci) : undefined}
                        style={{ ...cellBase, position: 'relative', ...colW(ci), background: refHit ? '#dbe8fd' : selected && !active ? '#e8f0fe' : isHit(v) ? '#fff0a8' : dup ? '#fde7c9' : tint ?? (editable && !isSel ? '#fffdf2' : bg), cursor: isFormulaEdit ? 'cell' : editable ? 'text' : 'default', textAlign: numericCols.has(ci) ? 'right' : 'left', ...(errMsg ? { color: '#c5221f', fontWeight: 700 } : {}), ...(refHit || active ? { boxShadow: 'inset 0 0 0 2px #1a73e8' } : {}), ...colStick(ci, 3), ...rowStick(p, ci) }}>
                        {nComments > 0 && <span title={`${nComments} komentar, pilih sel lalu klik Komentar`} style={{ position: 'absolute', top: 0, right: 0, width: 0, height: 0, borderTop: '8px solid #6728e4', borderLeft: '8px solid transparent' }} />}
                        {custom ?? (canEdit ? renderEditableCell(i, ci, v) : renderCell(v, headers[ci]))}
                      </td>
                    );
                  })}
                  {addColumnMenu && <td style={{ ...cellBase, background: bg }} />}
                  {rowAction && (
                    <td onClick={(e) => e.stopPropagation()}
                      // Blok baris di kolom Status/Aksi: tahan klik di sel (bukan di tombol/pilihan) lalu geser = pilih baris untuk aksi massal
                      onMouseDown={bulkActions ? (e) => {
                        if (e.button !== 0 || (e.target as HTMLElement).closest('a,button,input,select,textarea')) return;
                        e.preventDefault(); pickDragging.current = true; setPicked((x) => new Set(x).add(i));
                      } : undefined}
                      onMouseEnter={bulkActions ? () => { if (pickDragging.current) setPicked((x) => new Set(x).add(i)); } : undefined}
                      title={bulkActions ? 'Tahan klik lalu geser untuk blok beberapa baris (Approve/Reject massal)' : undefined}
                      style={{ ...cellBase, background: picked.has(i) ? '#e9e1ff' : bg, ...stickyRight, userSelect: 'none', overflow: 'visible', ...rowStick(p), ...(stickyRight.position ? { zIndex: 4 } : {}) }}>{rowAction(i)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {!hasTotals && rows.length > 0 && (
            <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 6 }}>
              <tr>
                <td title="Ringkasan dari baris yang tampil" style={{ ...rowNoStyle, borderTop: '2px solid #c7c8cf', fontWeight: 700 }}>Σ</td>
                {visCols.map((ci) => {
                  const op = agg[ci];
                  const values = op ? rows.map(({ r }) => r[ci]) : [];
                  return (
                    <td key={ci} style={{ ...cellBase, borderTop: '2px solid #c7c8cf', background: '#f3f0ff', padding: '2px 4px', ...colW(ci), ...colStick(ci, 3) }}>
                      <select value={op ?? ''} onChange={(e) => setAgg(ci, e.target.value as AggOp | '')} aria-label={`Ringkasan kolom ${headers[ci]}`}
                        title="Pilih ringkasan kolom (dihitung dari baris yang tampil)"
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: '0.75rem', fontWeight: op ? 700 : 400, color: op ? '#202124' : '#9a99a6', cursor: 'pointer', textAlign: numericCols.has(ci) ? 'right' : 'left' }}>
                        <option value="">{op ? 'Tanpa ringkasan' : '+ ringkasan'}</option>
                        {(Object.keys(AGG_LABEL) as AggOp[]).map((o) => <option key={o} value={o}>{o === op ? `${AGG_LABEL[o]}: ${aggregate(values, o)}` : AGG_LABEL[o]}</option>)}
                      </select>
                    </td>
                  );
                })}
                {addColumnMenu && <td style={{ ...cellBase, borderTop: '2px solid #c7c8cf', background: '#f3f0ff' }} />}
                {rowAction && <td style={{ ...cellBase, borderTop: '2px solid #c7c8cf', background: '#f3f0ff', ...stickyRight }} />}
              </tr>
            </tfoot>
          )}
          {hasTotals && rows.length > 0 && !filtered && (
            <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 6 }}>
              <tr>
                <td style={{ ...rowNoStyle, borderTop: '2px solid #c7c8cf' }} />
                {visCols.map((ci) => (
                  <td key={ci} style={{ ...cellBase, borderTop: '2px solid #c7c8cf', background: '#f3f0ff', fontWeight: 700, textAlign: numericCols.has(ci) ? 'right' : 'left', ...colStick(ci, 3) }}>
                    {renderCell(totals?.[ci] ?? '')}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <p style={{ marginTop: '8px', color: '#9a99a6', fontSize: '0.72rem' }}>
        {filtered ? `${rows.length} dari ${allRows.length} baris` : `${allRows.length} baris`}
        {footer}
      </p>

      {menu && (
        <FilterMenu key={menu.col} header={headers[menu.col]} rect={menu.rect} values={menuValues}
          hidden={only[menu.col] ? new Set(menuValues.map((v) => v.key).filter((k) => !only[menu.col].has(k))) : hidden[menu.col] ?? new Set()} sortDir={sort?.col === menu.col ? sort.dir : null}
          onSort={(dir) => { setView((v) => ({ ...v, sort: { col: menu.col, dir } })); setMenu(null); }}
          cond={cond[menu.col]}
          onApply={(h, c) => {
            const col = menu.col;
            const checked = menuValues.map((v) => v.key).filter((k) => !h.has(k));
            const asOnly = h.size > 0 && checked.length < h.size;
            setView((v) => {
              const hiddenRest = { ...v.hidden }; delete hiddenRest[col];
              const onlyRest = { ...v.only }; delete onlyRest[col];
              const condRest = { ...v.cond }; delete condRest[col];
              const nextCond = c ? { ...condRest, [col]: c } : condRest;
              return asOnly
                ? { ...v, hidden: hiddenRest, only: { ...onlyRest, [col]: new Set(checked) }, cond: nextCond }
                : { ...v, hidden: { ...hiddenRest, [col]: h }, only: onlyRest, cond: nextCond };
            });
            setSelected(null); setMenu(null);
          }}
          onHideColumn={() => { toggleCol(menu.col); setMenu(null); }}
          validation={configKey && canEdit ? { options: optionsOf(menu.col), onSave: (options) => { const v = { ...config.validations }; if (options.length) v[headers[menu.col]] = options; else delete v[headers[menu.col]]; void saveConfig({ validations: v }); setMenu(null); } } : undefined}
          lock={configKey && canEdit && isOwner ? { locked: lockedCol(menu.col), onToggle: () => { const h = headers[menu.col]; void saveConfig({ locks: lockedCol(menu.col) ? (config.locks ?? []).filter((x) => x !== h) : [...(config.locks ?? []), h] }); setMenu(null); } } : undefined}
          dupOn={prefs.dup.includes(menu.col)}
          onToggleDup={() => { setPrefs({ dup: prefs.dup.includes(menu.col) ? prefs.dup.filter((c) => c !== menu.col) : [...prefs.dup, menu.col] }); setMenu(null); }}
          onFreezeHere={wide ? () => { setFreeze({ ...freeze, cols: visCols.indexOf(menu.col) + 1 }); setMenu(null); } : undefined}
          onUnfreeze={wide && frozenCols.length ? () => { setFreeze({ ...freeze, cols: 0 }); setMenu(null); } : undefined}
          onClose={() => setMenu(null)}
          extra={columnMenu?.(menu.col, () => setMenu(null))} />
      )}

      {addMenu && addColumnMenu && (
        <>
          <div onClick={() => setAddMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
          <div role="dialog" aria-label="Tambah kolom" onKeyDown={(e) => { if (e.key === 'Escape') setAddMenu(null); }}
            style={{ position: 'fixed', top: Math.min(addMenu.bottom + 4, window.innerHeight - 320), left: Math.max(8, Math.min(addMenu.right - 260, window.innerWidth - 268)), width: 260, zIndex: 51, background: 'white', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.18)', padding: '6px 0' }}>
            {addColumnMenu(() => setAddMenu(null))}
          </div>
        </>
      )}
    </div>
  );
}
