import { useCallback, useEffect, useState } from 'react';

/** State tampilan tabel (urutan/filter/kolom) + riwayat buat Undo (tombol & Ctrl/⌘+Z), ala Sheets. */
/** `keyboard: false` = pemanggil pasang Ctrl/⌘+Z sendiri (mis. SheetGrid yang juga meng-undo edit sel). */
export function useViewHistory<T>(initial: T, opts?: { keyboard?: boolean }) {
  const keyboard = opts?.keyboard !== false;
  const [h, setH] = useState({ cur: initial, past: [] as T[] });
  const set = useCallback((next: T | ((v: T) => T)) => setH((s) => {
    const cur = typeof next === 'function' ? (next as (v: T) => T)(s.cur) : next;
    return cur === s.cur ? s : { cur, past: [...s.past.slice(-49), s.cur] };
  }), []);
  const undo = useCallback(() => setH((s) => (s.past.length ? { cur: s.past[s.past.length - 1], past: s.past.slice(0, -1) } : s)), []);
  const canUndo = h.past.length > 0;

  useEffect(() => {
    if (!canUndo || !keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      // Ctrl+Z di kotak teks tetap undo ketikan bawaan browser
      if ((e.target as HTMLElement).closest?.('input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUndo, undo, keyboard]);

  return [h.cur, set, undo, canUndo, h.past.length] as const;
}
