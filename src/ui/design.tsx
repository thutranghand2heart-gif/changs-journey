import { isOfficialArt, officialUrl } from '../lib/officialArt';
import { createContext, useContext, type ReactNode } from 'react';
import { LuPenLine } from 'react-icons/lu';
import { t } from '../lib/i18n';
import type { ComponentDesign } from '../db/schema';
import { componentDesign } from '../lib/design';
import { useJourney } from '../features/journey/JourneyShell';
import { useApp } from './app-context';
import { go, useBlobUrl } from './core';

export function useComponentDesign(key: string) {
  const { journey } = useJourney();
  const { settings } = useApp();
  return componentDesign(key, journey.settings, settings);
}

export function designStyle(design: ComponentDesign) {
  return {
    gap: design.gap,
    borderColor: design.border,
    borderRadius: design.radius,
    backgroundColor: design.background,
    boxShadow: design.glow ? '0 0 18px #d5b47780' : undefined,
    order: design.order,
  };
}

export function DesignVisual({ design, fallback }: { design: ComponentDesign; fallback: ReactNode }) {
  const { url: own } = useBlobUrl(isOfficialArt(design.official) ? undefined : design.blobId);
  const url = isOfficialArt(design.official) ? officialUrl(design.official) : own;
  if (!url && !design.width && !design.height && !design.rotation && !design.x && !design.y && design.opacity === undefined) return <>{fallback}</>;
  return <span className="design-visual" style={{
    width: design.width, height: design.height, opacity: design.opacity,
    transform: `translate(${design.x ?? 0}px, ${design.y ?? 0}px) rotate(${design.rotation ?? 0}deg)`,
  }}>{url ? <img src={url} alt="" draggable={false} /> : fallback}</span>;
}

export const DesignEditMode = createContext(false);
/** Edit Mode switch shared by the journey header and the edit toolbar (V1.4.1). */
export const DesignEditControl = createContext<{ editing: boolean; setEditing: (on: boolean) => void; clean: boolean; setClean: (on: boolean) => void }>({ editing: false, setEditing: () => undefined, clean: false, setClean: () => undefined });

export function DesignPencil({ target, label }: { target: string; label: string }) {
  const editing = useContext(DesignEditMode);
  const { journey } = useJourney();
  if (!editing || journey.shareMode === 'view') return null;
  return <button type="button" className="design-pencil" data-target={target} data-label={label} aria-label={t('Chỉnh thiết kế: {0}', label)}
    onClick={() => go(`/j/${journey.id}/appearance?component=${encodeURIComponent(target)}`)}><LuPenLine size={14} /></button>;
}

export function DesignButton({ design, className, fallback, label, onClick, essential = false, active, children, target, sub }: {
  design: ComponentDesign; className: string; fallback: ReactNode; label: string; onClick: () => void;
  target?: string; essential?: boolean; active?: boolean; children?: ReactNode; sub?: string;
}) {
  const editing = useContext(DesignEditMode);
  if (design.hidden && !essential && !editing) return null;
  const content = <button className={className} style={designStyle(design)} aria-current={active ? 'page' : undefined} onClick={onClick}>
    <DesignVisual design={design} fallback={fallback} />
    <span className={className === "feat" ? "feat-l" : sub ? 'tile-text' : undefined}>{design.label || label}{sub && <small className="tile-sub">{sub}</small>}</span>
    {children}
  </button>;
  return editing && target ? <div className="design-edit-target" style={{ order: design.order }}>
    {content}<DesignPencil target={target} label={label} />
  </div> : content;
}

/** Shared by normal and read-only feature pages so a component preset travels with its title. */
export function FeatureDesignTitle({ target, label }: { target: string; label: string }) {
  const design = useComponentDesign(target);
  return <span className="feature-design-title design-anchor" data-design-target={target} style={designStyle(design)}>
    {design.blobId && <DesignVisual design={design} fallback={null} />}
    <span>{design.label || label}</span>
    <DesignPencil target={target} label={label} />
  </span>;
}

/**
 * A list of content cards that share one design target (e.g. every pose card).
 * One pencil per list in Edit Mode; the design re-tints the cards through the
 * theme's own --card / --card-border tokens, so unset fields keep the theme look.
 */
export function DesignCards({ target, label, className = '', as = 'div', testId, children }: {
  target: string; label: string; className?: string; as?: 'div' | 'section'; testId?: string; children: ReactNode;
}) {
  const d = useComponentDesign(target);
  const style: Record<string, string | number | undefined> = { gap: d.gap };
  if (d.background) style['--card'] = d.background;
  const alpha = d.opacity !== undefined ? Math.max(0, Math.min(1, d.opacity)) : d.background ? 0.62 : undefined;
  if (alpha !== undefined) style['--dc-alpha'] = Math.round(alpha * 100) + '%';
  if (d.border) style['--card-border'] = d.border;
  if (d.radius !== undefined) style['--dc-radius'] = d.radius + 'px';
  const Tag = as;
  return <Tag className={`design-cards design-anchor ${className}`} style={style as any} data-design-target={target} data-testid={testId}
    data-dc-radius={d.radius !== undefined ? '' : undefined} data-dc-alpha={alpha !== undefined ? '' : undefined} data-dc-glow={d.glow ? '' : undefined}>
    <DesignPencil target={target} label={label} />
    {children}
  </Tag>;
}
