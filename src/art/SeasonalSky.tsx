import { useEffect, useState } from 'react';
import type { JourneySettings, SeasonalEffect } from '../db/schema';
import { activeEffects } from '../lib/themes';
import { Snow } from './Snow';

const CELESTIAL = ['snow', 'stars', 'dust'] as const;
const PETALS = ['sakura', 'flamboyant', 'leaves'] as const;

export function SeasonalSky({ settings, economy, tab = '', preview = false }: { settings: JourneySettings; economy: boolean; tab?: string; preview?: boolean }) {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const config = settings.seasonal;
  const layers = activeEffects(settings.theme, config?.layers);
  const zoom = (effect: SeasonalEffect) => {
    const layer = config?.effects?.[effect];
    return {
      density: Math.min(2, Math.max(.25, layer?.density ?? config?.density ?? 1)) * (economy ? .35 : 1),
      size: Math.min(2, Math.max(.5, layer?.size ?? config?.size ?? 1)),
      speed: Math.min(2, Math.max(.4, layer?.speed ?? config?.speed ?? 1)),
      wind: Math.min(2, Math.max(-2, layer?.wind ?? config?.wind ?? 0)),
      opacity: Math.min(1, Math.max(.1, layer?.opacity ?? 1)),
    };
  };
  const visible = (effect: SeasonalEffect) => {
    if (!layers[effect]) return false;
    const scope = config?.effects?.[effect]?.scope;
    return preview || !scope || scope === 'journey' || (scope === 'home' ? !tab : ['', 'journey', 'map', 'pose', 'wallet'].includes(tab));
  };
  if (hidden) return null;
  return <div className={`sky-layer seasonal-sky ${preview ? 'seasonal-preview' : ''}`} aria-hidden="true">
    {CELESTIAL.filter(visible).map(effect => {
      const layer = zoom(effect);
      return <div key={effect} className="seasonal-canvas" data-effect={effect} style={{ opacity: layer.opacity }}>
        <Snow density={layer.density} controls={{ ...layer, snow: effect === 'snow', stars: effect === 'stars', dust: effect === 'dust' }} />
      </div>;
    })}
    {PETALS.filter(visible).map(effect => {
      const { size, density, speed, wind, opacity } = zoom(effect);
      return (
      <div key={effect} className={`seasonal-particles seasonal-${effect}`} data-effect={effect} style={{ opacity }}>
        {Array.from({ length: Math.ceil(18 * density) }, (_, index) => (
          <span key={index} style={{
            left: `${(index * 37) % 100}%`,
            '--petal-size': `${(7 + index % 13) * size}px`,
            '--petal-duration': `${(9 + index % 8) / speed}s`,
            '--petal-delay': `-${index * 1.31}s`,
            '--petal-wind': `${wind * 24 + (index % 5 - 2) * 8}vw`,
            '--petal-angle': `${((index * 113) % 360) - 180}deg`,
            '--petal-opacity': .38 + .11 * (index % 5),
          }} />
        ))}
        {effect === 'flamboyant' && <div className="flamboyant-canopy">
          {Array.from({ length: economy ? 6 : 12 }, (_, index) => <i key={index} style={{ top: `${(index * 29) % 63}%`, left: `${(index * 31) % 90}%`, animationDelay: `-${index * 0.51}s` }}><b /><b /><b /><b /><b /></i>)}
        </div>}
      </div>
    ); })}
  </div>;
}
