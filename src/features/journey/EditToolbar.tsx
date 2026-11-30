import { useContext, useState } from 'react';
import { LuEye, LuEyeOff, LuLayers, LuX } from 'react-icons/lu';
import { t } from '../../lib/i18n';
import { go, Sheet } from '../../ui/core';
import { DesignEditControl } from '../../ui/design';

const TAB_TARGETS = [
  ['tab-home', 'home'], ['tab-journey', 'journey'], ['tab-map', 'map'], ['tab-pose', 'pose'], ['tab-wallet', 'wallet'],
] as const;

/**
 * Edit Mode toolbar (V1.4.1). Replaces the tab bar while editing so no pencil sits on the navigation, offers one list of
 * every editable part on the current screen (plus the five tabs), a clean preview and a clear exit.
 */
export function EditToolbar({ journeyId }: { journeyId: string }) {
  const { setEditing, clean, setClean } = useContext(DesignEditControl);
  const [picking, setPicking] = useState<{ target: string; label: string }[] | null>(null);
  const open = () => {
    const seen = new Set<string>();
    const found = [...document.querySelectorAll<HTMLElement>('.design-pencil[data-target]')]
      .map(el => ({ target: el.dataset.target!, label: el.dataset.label || el.dataset.target! }))
      .filter(item => !seen.has(item.target) && seen.add(item.target));
    for (const [target, key] of TAB_TARGETS) if (!seen.has(target)) found.push({ target, label: `${t('Thanh điều hướng')} · ${t(key)}` });
    setPicking(found);
  };
  return <>
    <nav className="edit-toolbar" aria-label={t('Công cụ chỉnh thiết kế')} data-testid="edit-toolbar">
      <button type="button" className="edit-tool" onClick={open} disabled={clean}><LuLayers size={19} /><span>{t('Chọn thành phần')}</span></button>
      <button type="button" className="edit-tool" aria-pressed={clean} onClick={() => setClean(!clean)}>{clean ? <LuEye size={19} /> : <LuEyeOff size={19} />}<span>{clean ? t('Hiện công cụ') : t('Xem trước sạch')}</span></button>
      <button type="button" className="edit-tool edit-exit" onClick={() => setEditing(false)}><LuX size={19} /><span>{t('Thoát chỉnh thiết kế')}</span></button>
    </nav>
    {picking && <Sheet open onClose={() => setPicking(null)} title={t('Chọn thành phần')}>
      <div className="stack-s edit-picker">
        {picking.map(item => <button key={item.target} className="btn edit-pick" onClick={() => { setPicking(null); go(`/j/${journeyId}/appearance?component=${encodeURIComponent(item.target)}`); }}>{item.label}</button>)}
      </div>
    </Sheet>}
  </>;
}
