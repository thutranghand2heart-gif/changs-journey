import { useEffect, useState } from 'react';
import type { JourneySettings } from '../db/schema';
import { activeEffects } from '../lib/themes';
import { Snow } from './Snow';

const PETALS = ['sakura', 'flamboyant', 'leaves'] as const;

export function SeasonalSky({ settings, economy }: { settings: JourneySettings; economy: boolean }) {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const config = settings.seasonal;
  const layers = activeEffects(settings.theme, config?.layers);
  const density = (config?.density ?? 1) * (economy ? 0.35 : 1);
  const size = config?.size ?? 1;
  const speed = config?.speed ?? 1;
  const wind = config?.wind ?? 0;
  if (hidden) return null;
  return <div className="sky-layer seasonal-sky" aria-hidden="true">
    {(layers.snow || layers.stars || layers.dust) && <Snow density={density} controls={{ ...layers, speed, size, wind }} />}
    {PETALS.filter(effect => layers[effect]).map(effect => (
      <div key={effect} className={`seasonal-particles seasonal-${effect}`}>
        {Array.from({ length: Math.ceil(18 * density) }, (_, index) => (
          <span key={index} style={{ left: `${(index * 37) % 100}%`, '--petal-size': `${(8 + index % 10) * size}px`, '--petal-duration': `${(9 + index % 7) / speed}s`, '--petal-delay': `-${index * 1.31}s`, '--petal-wind': `${(wind * 20 + (index % 5 - 2) * 4)}vw` }} />
        ))}
        {effect === 'flamboyant' && <div className="flamboyant-canopy">
          {Array.from({ length: economy ? 6 : 12 }, (_, index) => <i key={index} style={{ top: `${(index * 29) % 63}%`, left: `${(index * 31) % 90}%`, animationDelay: `-${index * 0.51}s` }}><b /><b /><b /><b /><b /></i>)}
        </div>}
      </div>
    ))}
  </div>;
}
