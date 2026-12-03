import { useState } from 'react';
import { Plus, Table2, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import SheetGrid, { type CellKind } from '../../components/SheetGrid';
import type { ColType, FreeTable, TableCol } from '../../hooks/useCampaignTables';

/** Tab tabel bebas per campaign (rundown, budget, shot list, …): kolom & baris bebas, rumus, gambar.
 * Ikut jadi tab di Google Sheet internal campaign (hasilnya, bukan rumusnya). */
const f = 'var(--font-display)';

const TYPE_LABELS: Record<ColType, string> = { text: 'Teks', number: 'Angka', date: 'Tanggal', link: 'Link', image: 'Gambar (upload)' };
const KIND: Record<ColType, CellKind> = { text: 'text', number: 'number', date: 'date', link: 'link', image: 'file' };
const newCol = (n: number, type: ColType = 'text'): TableCol => ({ id: crypto.randomUUID().slice(0, 12), label: `Kolom ${n}`, type });
const errText = (err: unknown, fallback: string) => (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
const menuItem: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.8rem', color: '#202124', textAlign: 'left' };
const smallBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', border: '1.5px solid #c9b6f7', background: '#fff', color: '#6728e4', cursor: 'pointer', fontFamily: f, fontSize: '0.78rem', fontWeight: 700 };

/** Tombol tab tabel bebas + tombol "+ Tab", ditaruh setelah tab bawaan */
export function FreeTableTabs({ campaignId, tables, activeId, onSelect, onCreated }: {
  campaignId: string; tables: FreeTable[]; activeId: string | null; onSelect: (id: string) => void; onCreated: (t: FreeTable) => void;
}) {
  const create = async () => {
    const name = window.prompt('Nama tab baru (mis. Rundown, Budget, Shot List):', `Tab ${tables.length + 1}`);
    if (!name?.trim()) return;
    try {
      const res = await api.post(`/admin/campaigns/${campaignId}/tables`, { name: name.trim() });
      onCreated(res.data);
    } catch (err) {
      window.alert(errText(err, 'Gagal membuat tab.'));
    }
  };
  return (
    <>
      {tables.map((t) => {
        const active = t._id === activeId;
        return (
          <button key={t._id} role="tab" aria-selected={active} onClick={() => onSelect(t._id)}
            style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer', borderBottom: `2.5px solid ${active ? '#6728e4' : 'transparent'}`, marginBottom: '-1px', color: active ? '#6728e4' : '#5f6368', fontFamily: f, fontSize: '0.85rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
            <Table2 size={15} /> {t.name}
          </button>
        );
      })}
      <button type="button" onClick={() => void create()} title="Tambah tab tabel bebas (ikut jadi tab di Google Sheet internal)"
        style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', color: '#6728e4', fontFamily: f, fontSize: '0.8rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
        <Plus size={15} /> Tab
      </button>
    </>
  );
}

/** Isi satu tab tabel bebas */
export function FreeTableView({ campaignId, table, onChange, onDeleted }: {
  campaignId: string; table: FreeTable; onChange: (t: FreeTable) => void; onDeleted: () => void;
}) {
  const [error, setError] = useState('');
  const base = `/admin/campaigns/${campaignId}/tables/${table._id}`;
  const call = async (fn: () => Promise<{ data: FreeTable }>, fallback: string) => {
    setError('');
    try { onChange((await fn()).data); } catch (err) { setError(errText(err, fallback)); throw err; }
  };
  const saveColumns = (columns: TableCol[]) => call(() => api.patch(base, { columns }), 'Gagal menyimpan kolom.').catch(() => undefined);
  const insertCol = (at: number) => { const cols = [...table.columns]; cols.splice(at, 0, newCol(cols.length + 1)); void saveColumns(cols); };

  const rename = async () => {
    const name = window.prompt('Ganti nama tab:', table.name);
    if (name?.trim() && name.trim() !== table.name) await call(() => api.patch(base, { name: name.trim() }), 'Gagal mengganti nama.').catch(() => undefined);
  };
  const remove = async () => {
    if (!window.confirm(`Hapus tab "${table.name}" beserta semua isinya? Tab di Google Sheet ikut dihapus. Tidak bisa dibatalkan.`)) return;
    try { await api.delete(base); onDeleted(); } catch (err) { setError(errText(err, 'Gagal menghapus tab.')); }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <p style={{ flex: '1 1 300px', fontSize: '0.8rem', color: '#777683', fontFamily: f }}>
          Tabel bebas: klik sel untuk isi (boleh rumus, mis. <code>=SUM(B2:B10)</code>), atur kolom lewat ikon di judul kolom. Ikut jadi tab di Google Sheet internal campaign.
        </p>
        <button type="button" onClick={() => void rename()} style={smallBtn}>Ganti nama tab</button>
        <button type="button" onClick={() => void remove()} style={{ ...smallBtn, borderColor: '#f2b8b5', color: '#ba1a1a' }}><Trash2 size={14} /> Hapus tab</button>
      </div>
      {error && <p role="alert" style={{ color: '#ba1a1a', fontSize: '0.8rem', marginBottom: '8px' }}>{error}</p>}
      <SheetGrid
        key={table._id}
        storageKey={`table:${table._id}`}
        configKey={`table:${table._id}`}
        activity={{ key: `table:${table._id}`, rowIdOf: (row) => table.rowIds[row] }}
        headers={table.columns.map((c) => c.label)}
        rows={table.values}
        emptyText="Belum ada baris. Tambah baris lewat tombol di bawah tabel."
        canEdit={() => true}
        kindOf={(col) => KIND[table.columns[col]?.type ?? 'text']}
        formulaAt={(row, col) => table.formulas[`${row}:${col}`]}
        onEdit={(row, col, value) => call(() => api.patch(`${base}/cell`, { rowId: table.rowIds[row], colId: table.columns[col]?.id, value }), 'Gagal menyimpan sel.')}
        onUpload={async (row, col, files) => {
          const fd = new FormData();
          fd.append('rowId', table.rowIds[row] ?? '');
          fd.append('colId', table.columns[col]?.id ?? '');
          files.forEach((file) => fd.append('files', file));
          await call(() => api.post(`${base}/cell/upload`, fd), 'Upload gambar gagal.');
        }}
        columnMenu={(col, close) => {
          const c = table.columns[col];
          if (!c) return null;
          const patchCol = (patch: Partial<TableCol>) => void saveColumns(table.columns.map((x, i) => (i === col ? { ...x, ...patch } : x)));
          return (
            <div style={{ padding: '4px 0' }}>
              <div style={{ padding: '4px 12px 8px', display: 'grid', gap: '6px' }}>
                <input defaultValue={c.label} aria-label="Judul kolom" onKeyDown={(e) => { if (e.key === 'Enter') { patchCol({ label: e.currentTarget.value }); close(); } }}
                  onBlur={(e) => { if (e.currentTarget.value.trim() && e.currentTarget.value !== c.label) patchCol({ label: e.currentTarget.value }); }}
                  style={{ height: '30px', border: '1px solid #e2e3e3', borderRadius: '6px', padding: '0 8px', fontSize: '0.8rem' }} />
                <select value={c.type} onChange={(e) => { patchCol({ type: e.target.value as ColType }); close(); }} aria-label="Tipe kolom"
                  style={{ height: '30px', border: '1px solid #e2e3e3', borderRadius: '6px', fontSize: '0.78rem', background: 'white' }}>
                  {(Object.keys(TYPE_LABELS) as ColType[]).map((t) => <option key={t} value={t}>Tipe: {TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <button type="button" style={menuItem} onClick={() => { close(); insertCol(col); }}><Plus size={14} /> Sisipkan kolom di kiri</button>
              <button type="button" style={menuItem} onClick={() => { close(); insertCol(col + 1); }}><Plus size={14} /> Sisipkan kolom di kanan</button>
              <button type="button" style={{ ...menuItem, color: '#ba1a1a' }} disabled={table.columns.length <= 1}
                onClick={() => { if (window.confirm(`Hapus kolom "${c.label}" beserta isinya?`)) { close(); void saveColumns(table.columns.filter((_, i) => i !== col)); } }}>
                <Trash2 size={14} /> Hapus kolom
              </button>
            </div>
          );
        }}
        addColumnMenu={(close) => (
          <div>
            {(Object.keys(TYPE_LABELS) as ColType[]).map((t) => (
              <button key={t} type="button" style={menuItem} onClick={() => { close(); void saveColumns([...table.columns, newCol(table.columns.length + 1, t)]); }}>
                <Plus size={14} /> Kolom {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        )}
        actionHeader="Baris"
        rowAction={(row) => (
          <span style={{ display: 'flex', gap: '4px' }}>
            <button type="button" title="Sisipkan baris di bawah" aria-label="Sisipkan baris di bawah"
              onClick={() => void call(() => api.post(`${base}/rows`, { after: table.rowIds[row] }), 'Gagal menambah baris.').catch(() => undefined)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6728e4', display: 'flex', padding: '2px' }}><Plus size={14} /></button>
            <button type="button" title="Hapus baris" aria-label="Hapus baris"
              onClick={() => void call(() => api.delete(`${base}/rows/${table.rowIds[row]}`), 'Gagal menghapus baris.').catch(() => undefined)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ba1a1a', display: 'flex', padding: '2px' }}><Trash2 size={14} /></button>
          </span>
        )}
        footer={(
          <span style={{ marginLeft: '10px', display: 'inline-flex', gap: '6px' }}>
            {[1, 10].map((n) => (
              <button key={n} type="button" onClick={() => void call(() => api.post(`${base}/rows`, { count: n }), 'Gagal menambah baris.').catch(() => undefined)}
                style={{ background: 'none', border: 'none', color: '#6728e4', cursor: 'pointer', fontWeight: 700, fontSize: '0.72rem' }}>+ {n} baris</button>
            ))}
          </span>
        )}
      />
    </div>
  );
}
