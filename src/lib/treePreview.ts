import { useEffect, useState } from 'react';
import type { TreeDesign } from '../db/schema';

/**
 * V1.4.7 — "Xem thử trên Trang chủ": the tree being edited is shown on the real Trip Home (same components, same CSS,
 * same scroll behaviour) before it is saved, so what the user approves is exactly what will be displayed. Nothing is
 * written to the database until "Lưu"; "Hủy" restores the saved design.
 */
type Preview = { journeyId: string; design: TreeDesign } | null;
let current: Preview = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());

export const startTreePreview = (journeyId: string, design: TreeDesign) => { current = { journeyId, design }; emit(); };
export const endTreePreview = () => { current = null; emit(); };
export const peekTreePreview = (journeyId: string) => (current?.journeyId === journeyId ? current.design : undefined);
export function useTreePreview(journeyId: string): TreeDesign | undefined {
  const [value, setValue] = useState(() => peekTreePreview(journeyId));
  useEffect(() => {
    const fn = () => setValue(peekTreePreview(journeyId));
    listeners.add(fn); fn();
    return () => { listeners.delete(fn); };
  }, [journeyId]);
  return value;
}
