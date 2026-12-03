import { useCallback, useEffect, useState } from 'react';
import api from '../lib/api';
import type { Cell } from '../components/SheetGrid';

/** Tab tabel bebas campaign (lihat pages/admin/FreeTables.tsx) */
export type ColType = 'text' | 'number' | 'date' | 'link' | 'image';
export interface TableCol { id: string; label: string; type: ColType }
export interface FreeTable { _id: string; name: string; columns: TableCol[]; rowIds: string[]; values: Cell[][]; formulas: Record<string, string> }

export function useCampaignTables(campaignId?: string) {
  const [tables, setTables] = useState<FreeTable[]>([]);
  const reload = useCallback(async () => {
    if (!campaignId) return;
    try { setTables((await api.get(`/admin/campaigns/${campaignId}/tables`)).data); } catch { /* tab bawaan tetap jalan */ }
  }, [campaignId]);
  useEffect(() => { const t = window.setTimeout(() => { void reload(); }, 0); return () => window.clearTimeout(t); }, [reload]);
  return { tables, setTables, reload };
}

