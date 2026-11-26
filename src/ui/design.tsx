import type { ReactNode } from 'react';
import type { ComponentDesign } from '../db/schema';
import { componentDesign } from '../lib/design';
import { useJourney } from '../features/journey/JourneyShell';
import { useApp } from './app-context';
import { useBlobUrl } from './core';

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
  const { url } = useBlobUrl(design.blobId);
  if (!url && !design.width && !design.height && !design.rotation && !design.x && !design.y && design.opacity === undefined) return <>{fallback}</>;
  return <span className="design-visual" style={{
    width: design.width, height: design.height, opacity: design.opacity,
    transform: `translate(${design.x ?? 0}px, ${design.y ?? 0}px) rotate(${design.rotation ?? 0}deg)`,
  }}>{url ? <img src={url} alt="" draggable={false} /> : fallback}</span>;
}

export function DesignButton({ design, className, fallback, label, onClick, essential = false, active, children }: {
  design: ComponentDesign; className: string; fallback: ReactNode; label: string; onClick: () => void;
  essential?: boolean; active?: boolean; children?: ReactNode;
}) {
  if (design.hidden && !essential) return null;
  return <button className={className} style={designStyle(design)} aria-current={active ? 'page' : undefined} onClick={onClick}>
    <DesignVisual design={design} fallback={fallback} />
    <span className={className === "feat" ? "feat-l" : undefined}>{design.label || label}</span>
    {children}
  </button>;
}
