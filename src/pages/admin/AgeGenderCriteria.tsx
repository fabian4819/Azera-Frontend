import { useState } from 'react';

/** Pilihan usia & gender di kriteria campaign: yang dicentang jadi pilihan (radio) di form Apply.
 * Kosong = field tidak ditanya, sama seperti domisili. */
const AGE_PRESETS = ['18-24', '25-34', '35-44', '45+'];
const GENDER_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }];

const pill = (on: boolean): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: '999px', border: 'none', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600,
  fontFamily: 'var(--font-display)', background: on ? '#6728e4' : '#e1e0ff', color: on ? 'white' : '#6728e4',
});
const label: React.CSSProperties = { display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#191c20', marginBottom: '6px', fontFamily: 'var(--font-display)' };

export default function AgeGenderCriteria({ ages, genders, onChange }: {
  ages: string[]; genders: string[]; onChange: (v: { ages: string[]; genders: string[] }) => void;
}) {
  const [custom, setCustom] = useState('');
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const addCustom = () => {
    const v = custom.trim();
    if (v && !ages.includes(v)) onChange({ ages: [...ages, v], genders });
    setCustom('');
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }} className="form-2col">
      <div>
        <span style={label}>Usia <span style={{ fontWeight: 400, color: '#777683' }}>(opsional, jadi pilihan di form)</span></span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {[...AGE_PRESETS, ...ages.filter((a) => !AGE_PRESETS.includes(a))].map((a) => (
            <button key={a} type="button" onClick={() => onChange({ ages: toggle(ages, a), genders })} style={pill(ages.includes(a))}>{a}</button>
          ))}
          <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} onBlur={addCustom}
            placeholder="+ rentang lain, mis. 21-30" maxLength={20}
            style={{ padding: '6px 10px', borderRadius: '999px', border: '1.5px dashed #c7c8cf', fontSize: '0.78rem', width: '170px', fontFamily: 'var(--font-display)' }} />
        </div>
      </div>
      <div>
        <span style={label}>Gender <span style={{ fontWeight: 400, color: '#777683' }}>(opsional, jadi pilihan di form)</span></span>
        <div style={{ display: 'flex', gap: '6px' }}>
          {GENDER_OPTIONS.map((g) => (
            <button key={g.value} type="button" onClick={() => onChange({ ages, genders: toggle(genders, g.value) })} style={pill(genders.includes(g.value))}>{g.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
