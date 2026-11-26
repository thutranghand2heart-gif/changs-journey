import type { Journey, SeasonalEffect, ThemeId } from '../db/schema';
import { t } from './i18n';

export interface ThemeColors { bg: string; accent: string; accent2: string; text: string; card: string }
export interface ThemeTokens extends ThemeColors {
  name: string; bg2: string; bgDeep: string; glass: string; cardBorder: string; muted: string; deco: string;
  button: string; buttonInk: string; nav: string; active: string; modal: string; input: string; shadow: string; glow: string;
  paper: string; paperInk: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
function channels(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}
function mix(a: string, b: string, amount: number) {
  const base = channels(a);
  return '#' + channels(b).map((channel, i) => Math.round(base[i] + (channel - base[i]) * amount).toString(16).padStart(2, '0')).join('');
}
function inkFor(background: string) {
  const [r, g, b] = channels(background).map(channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#000000' : '#ffffff';
}
function palette(name: string, deco: string, bg: string, accent2: string, accent: string, text: string, card?: string): ThemeTokens {
  const deep = mix(bg, '#000000', .55);
  return {
    name, deco, bg: deep, bg2: bg, bgDeep: mix(deep, '#000000', .48),
    card: card ?? mix(bg, '#000000', .21), glass: card ?? bg + 'd9',
    cardBorder: accent + '70', text, muted: text + 'cf', accent, accent2,
    button: accent, buttonInk: inkFor(accent), nav: mix(bg, '#000000', .28) + 'f2',
    active: accent + '34', modal: mix(bg, '#000000', .14), input: mix(bg, '#000000', .37),
    shadow: '0 10px 26px ' + deep + 'aa', glow: '0 0 16px ' + accent + '42',
    paper: mix('#fffaf0', accent, .16), paperInk: mix(bg, '#000000', .42),
  };
}

export const THEMES: Record<Exclude<ThemeId, 'custom'>, ThemeTokens> = {
  'christmas-emerald': palette('Christmas Emerald', '🎄', '#103B31', '#8B1E2D', '#D5B477', '#FFF8EE'),
  'sakura-dreams': palette('Sakura Dreams', '🌸', '#513044', '#C98DA6', '#F4C9D8', '#FFF2F5'),
  'summer-blossom': palette('Summer Blossom', '🌺', '#174C39', '#BD4039', '#F08B61', '#FFF2D8'),
  'autumn-letters': palette('Autumn Letters', '🍁', '#493021', '#A76539', '#D9A65A', '#F7E6C9'),
  'celestial-night': palette('Celestial Night', '🌙', '#141932', '#45416F', '#B1A4DC', '#F2E5BC'),
};

export function tokensFor(j: Pick<Journey, 'settings'> | undefined): ThemeTokens {
  const s = j?.settings;
  if (!s) return THEMES['christmas-emerald'];
  const defaults = THEMES[s.theme === 'custom' ? 'christmas-emerald' : s.theme] ?? THEMES['christmas-emerald'];
  const colors = s.theme === 'custom' ? s.customColors : s.themeColors?.[s.theme];
  if (!colors) return defaults;
  const hex = (value: string | undefined, fallback: string) => value && HEX.test(value) ? value : fallback;
  const bg = hex(colors.bg, defaults.bg2);
  const accent = hex(colors.accent, defaults.accent);
  const text = hex(colors.text, defaults.text);
  const accent2 = hex('accent2' in colors ? (colors.accent2 as string | undefined) : undefined, defaults.accent2);
  const custom = palette(s.theme === 'custom' ? t('Tùy chỉnh') : defaults.name, defaults.deco, bg, accent2, accent, text, colors.card);
  // Keep the exact background saved by the original custom editor.
  return s.theme === 'custom' ? { ...custom, bg } : custom;
}

export function themeStyle(t: ThemeTokens, font: string): Record<string, string> {
  const fonts: Record<string, string> = {
    storybook: '"Cormorant Garamond", "Iowan Old Style", Georgia, "Times New Roman", "PingFang SC", "Hiragino Sans GB", "Apple SD Gothic Neo", "Noto Sans CJK SC", serif',
    modern: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "PingFang SC", "Apple SD Gothic Neo", sans-serif',
    handwritten: '"Bradley Hand", "Segoe Print", "Snell Roundhand", Georgia, "PingFang SC", "Apple SD Gothic Neo", serif',
  };
  return {
    '--bg': t.bg, '--bg2': t.bg2, '--card': t.card, '--card-border': t.cardBorder, '--text': t.text, '--muted': t.muted, '--accent': t.accent, '--accent2': t.accent2,
    '--bg-deep': t.bgDeep, '--glass': t.glass, '--button-fill': t.button, '--button-ink': t.buttonInk,
    '--nav-surface': t.nav, '--nav-active': t.active, '--modal-surface': t.modal, '--input-surface': t.input,
    '--shadow': t.shadow, '--glow': t.glow, '--paper-surface': t.paper, '--paper-ink': t.paperInk,
    '--display': fonts[font] ?? fonts.storybook,
  };
}

const SEASONS = ['sakura-dreams', 'summer-blossom', 'autumn-letters', 'christmas-emerald'] as const;

export function seasonalTheme(month: number, hemisphere: 'north' | 'south'): ThemeId {
  const shifted = (month + (hemisphere === 'south' ? 6 : 0)) % 12;
  return SEASONS[Math.floor(((shifted + 10) % 12) / 3)];
}

export function activeEffects(theme: ThemeId, layers: Partial<Record<SeasonalEffect, boolean>> = {}) {
  const defaults: Partial<Record<ThemeId, SeasonalEffect[]>> = {
    'sakura-dreams': ['sakura'], 'summer-blossom': ['flamboyant'], 'autumn-letters': ['leaves'],
    'christmas-emerald': ['snow', 'stars', 'dust'], 'celestial-night': ['stars', 'dust'],
  };
  const initial = defaults[theme] ?? [];
  return Object.fromEntries((['snow', 'stars', 'dust', 'sakura', 'flamboyant', 'leaves'] as const).map(effect => [effect, layers[effect] ?? initial.includes(effect)])) as Record<SeasonalEffect, boolean>;
}
