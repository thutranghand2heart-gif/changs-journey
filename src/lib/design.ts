import type { ComponentDesign, GlobalSettings, JourneySettings } from '../db/schema';

export function componentDesign(key: string, settings: JourneySettings, global: GlobalSettings): ComponentDesign {
  return {
    ...(!settings.sharedDesign ? global.design?.[key] : undefined),
    ...(!settings.sharedDesign ? global.themeDesign?.[settings.theme]?.[key] : undefined),
    ...settings.components?.[key],
    ...settings.componentOverrides?.[key],
  };
}
