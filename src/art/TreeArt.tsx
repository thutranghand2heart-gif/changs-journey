import type { Journey, TreeDesign } from '../db/schema';
import { OFFICIAL_ART, isOfficialArt, officialUrl, type OfficialArtId } from '../lib/officialArt';
import { useApp } from '../ui/app-context';
import { useBlobUrl } from '../ui/core';
import { useArtUrl } from '../ui/art';
import { ChristmasTree } from './Tree';

// Warm light points over the official tree artwork (relative x, y, size) — an independent animated layer;
// the image file itself is never altered.
const LIGHTS: [number, number, number][] = [
  [0.485, 0.055, 0.16], [0.535, 0.24, 0.07], [0.245, 0.425, 0.07], [0.785, 0.655, 0.08], [0.815, 0.815, 0.08],
  [0.405, 0.69, 0.09], [0.58, 0.745, 0.06], [0.33, 0.6, 0.04], [0.66, 0.5, 0.04], [0.45, 0.35, 0.035], [0.7, 0.3, 0.035],
];

/** Official "Chang's Tree of Wanderlust" when imported; otherwise the built-in SVG tree. */
/**
 * Which tree to draw (V1.4.2), most specific first:
 * trip choice of an official tree → trip's own image → trip choice "collection" → the owner's default Christmas tree
 * → the imported collection tree → the vector tree. Choosing an official tree keeps the trip's own image (blobId).
 */
export function resolveTree(ta: TreeDesign, theme: string, globalDefault?: string): { official?: OfficialArtId; own: boolean } {
  if (isOfficialArt(ta.official)) return { official: ta.official, own: false };
  if (ta.official !== 'pack' && ta.blobId) return { own: true };
  if (ta.official !== 'pack' && theme === 'christmas-emerald' && isOfficialArt(globalDefault)) return { official: globalDefault, own: false };
  return { own: false };
}

export function JourneyTree({ journey: j, animate, lights }: { journey: Journey; animate: boolean; lights: boolean }) {
  const pack = useArtUrl('tree', 'disp');
  const ta = j.settings.treeArt ?? {};
  const { settings: global } = useApp();
  const choice = resolveTree(ta, j.settings.theme, global?.christmasTree);
  const { url: custom } = useBlobUrl(choice.own ? ta.blobId : undefined);
  const officialSrc = choice.official ? officialUrl(choice.official) : null;
  const url = officialSrc ?? custom ?? pack;
  const official = !officialSrc && !custom ? pack : null;
  if (choice.official) {
    const art = OFFICIAL_ART[choice.official];
    const transform = `translate(${ta.dx ?? 0}%, ${ta.dy ?? 0}%) scaleY(${ta.heightScale ?? 1})`;
    return <div className={`tree-art tree-official ${animate ? 'animated' : ''}`} style={{ transform, opacity: ta.opacity, aspectRatio: String(art.aspect) }} data-testid="tree-art" data-official={art.id}>
      <img src={officialSrc!} alt="" draggable={false} decoding="async" width={art.width} height={art.height} />
    </div>;
  }
  if (!url && Object.keys(ta).length === 0) return <ChristmasTree animate={animate} lights={lights} />;
  const transform = `translate(${ta.dx ?? 0}%, ${ta.dy ?? 0}%) scaleY(${ta.heightScale ?? 1})`;
  return (
    <div className={`tree-art ${animate ? 'animated' : ''}`} style={{ transform, opacity: ta.opacity }} data-testid="tree-art">
      {url ? <img src={url} alt="" draggable={false} decoding="async" /> : <ChristmasTree animate={animate} lights={lights} />}
      {lights && official && !custom && (
        <div className="tree-lights" aria-hidden="true">
          {LIGHTS.map(([x, y, s], i) => (
            <span key={i} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${s * 100}%`, animationDelay: `${(i * 0.37) % 2.6}s` }} />
          ))}
        </div>
      )}
    </div>
  );
}
