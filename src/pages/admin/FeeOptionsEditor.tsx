import { Plus, Trash2 } from 'lucide-react';
import type { FeeOption } from '../../lib/broadcast';

/** Opsi fee tambahan di form campaign (mis. 2 tier fee). Fee utama tetap di field Fee Talent/PIC/MG. */
export default function FeeOptionsEditor({ value, onChange, inputStyle }: { value: FeeOption[]; onChange: (v: FeeOption[]) => void; inputStyle: React.CSSProperties }) {
  const set = (i: number, patch: Partial<FeeOption>) => onChange(value.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const num = (v: string) => (v === '' ? undefined : Number(v));
  return (
    <div style={{ marginBottom: '14px' }}>
      {value.map((o, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.4fr 0.8fr 0.8fr auto', gap: '8px', marginBottom: '8px', alignItems: 'center' }} className="form-2col">
          <input value={o.label ?? ''} onChange={(e) => set(i, { label: e.target.value })} placeholder="Nama opsi, mis. Micro (minfol 10k)" style={inputStyle} />
          <input value={o.fee ?? ''} onChange={(e) => set(i, { fee: e.target.value })} placeholder="Fee talent, mis. 350-700k" style={inputStyle} />
          <input value={o.picFee ?? ''} onChange={(e) => set(i, { picFee: num(e.target.value) })} type="number" placeholder="Fee PIC" style={inputStyle} />
          <input value={o.mgFee ?? ''} onChange={(e) => set(i, { mgFee: num(e.target.value) })} type="number" placeholder="Fee MG" style={inputStyle} />
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} title="Hapus opsi fee" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#777683' }}><Trash2 size={16} /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, {}])}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '999px', border: '1.5px dashed #6728e4', background: 'white', color: '#6728e4', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-display)' }}>
        <Plus size={14} /> Opsi fee lain
      </button>
    </div>
  );
}
