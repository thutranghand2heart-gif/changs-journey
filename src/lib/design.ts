import type { ComponentDesign, GlobalSettings, JourneySettings } from '../db/schema';

export function componentDesign(key: string, settings: JourneySettings, global: GlobalSettings): ComponentDesign {
  return {
    ...global.design?.[key],
    ...global.themeDesign?.[settings.theme]?.[key],
    ...settings.components?.[key],
    ...settings.componentOverrides?.[key],
  };
}
