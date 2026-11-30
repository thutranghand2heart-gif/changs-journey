import { getLang } from './i18n';

/**
 * Official artwork bundled with the app (V1.4.2). Only decorative artwork the owner explicitly approved for the public
 * repository lives here: no faces, personal stickers, documents or journey data. Files are served from ./art/ and the
 * display + thumbnail versions are precached by the service worker for offline use; the untouched originals stay in
 * ./art/original/ and load only on demand.
 */
export type OfficialArtId = 'tree-wanderlust' | 'sticker-immigration' | 'sticker-emergency';
export interface OfficialArt {
  id: OfficialArtId;
  names: Record<'vi' | 'en' | 'zh' | 'ko', string>;
  category: 'tree' | 'sticker';
  collection: 'christmas';
  themes: string[];
  /** design target this sticker belongs to (Trip Home shortcut) */
  component?: 'immigration' | 'emergency';
  files: { orig: string; disp: string; thumb: string };
  width: number;
  height: number;
  aspect: number;
  /** focal anchor in the artwork (0–1): what must stay visible when the frame is smaller than the art */
  anchor: { x: number; y: number };
  /** default display for this artwork */
  display: { fit: 'contain'; position: string; scale: number; feather?: number };
  offline: true;
}

export const OFFICIAL_ART: Record<OfficialArtId, OfficialArt> = {
  'tree-wanderlust': {
    id: 'tree-wanderlust',
    names: { vi: 'Cây thông Lữ hành (Tree of Wanderlust)', en: 'Tree of Wanderlust', zh: '漫游之树', ko: '방랑의 트리' },
    category: 'tree', collection: 'christmas', themes: ['christmas-emerald'],
    files: { orig: 'art/original/tree-wanderlust.png', disp: 'art/tree-wanderlust.webp', thumb: 'art/tree-wanderlust-thumb.webp' },
    width: 1003, height: 1568, aspect: 1003 / 1568,
    anchor: { x: .5, y: .56 },
    display: { fit: 'contain', position: '50% 100%', scale: 1, feather: .07 },
    offline: true,
  },
  'sticker-immigration': {
    id: 'sticker-immigration',
    names: { vi: 'Sticker Thẻ nhập cảnh', en: 'Immigration sticker', zh: '入境卡贴纸', ko: '입국 카드 스티커' },
    category: 'sticker', collection: 'christmas', themes: ['christmas-emerald', '*'], component: 'immigration',
    files: { orig: 'art/original/sticker-immigration.png', disp: 'art/sticker-immigration.webp', thumb: 'art/sticker-immigration-thumb.webp' },
    width: 833, height: 920, aspect: 833 / 920,
    anchor: { x: .5, y: .5 },
    display: { fit: 'contain', position: '50% 50%', scale: 1 },
    offline: true,
  },
  'sticker-emergency': {
    id: 'sticker-emergency',
    names: { vi: 'Sticker Khẩn cấp', en: 'Emergency sticker', zh: '紧急求助贴纸', ko: '긴급 스티커' },
    category: 'sticker', collection: 'christmas', themes: ['christmas-emerald', '*'], component: 'emergency',
    files: { orig: 'art/original/sticker-emergency.png', disp: 'art/sticker-emergency.webp', thumb: 'art/sticker-emergency-thumb.webp' },
    width: 1070, height: 1079, aspect: 1070 / 1079,
    anchor: { x: .5, y: .5 },
    display: { fit: 'contain', position: '50% 50%', scale: 1 },
    offline: true,
  },
};

export const isOfficialArt = (id: unknown): id is OfficialArtId => typeof id === 'string' && id in OFFICIAL_ART;
/** Relative URL (works under the GitHub Pages sub-path and offline through the service worker). */
export const officialUrl = (id: OfficialArtId, variant: 'disp' | 'thumb' | 'orig' = 'disp') => './' + OFFICIAL_ART[id].files[variant];
export const officialName = (id: OfficialArtId, lang = getLang()) => OFFICIAL_ART[id].names[lang] ?? OFFICIAL_ART[id].names.en;
export const officialForComponent = (target: string) => Object.values(OFFICIAL_ART).find(art => art.component === target);
export const officialTrees = () => Object.values(OFFICIAL_ART).filter(art => art.category === 'tree');
