import { getLang } from './i18n';

/** Trip date range in the reader's language: 20/12 – 25/12/2026 · Dec 20 – 25, 2026 · 2026年12月20日–25日 · 2026년 12월 20일–25일. */
export function fmtRange(start: string, end: string, lang = getLang()): string {
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  if (!ys || !ye) return '';
  const sameYear = ys === ye, sameMonth = sameYear && ms === me;
  if (lang === 'zh') return `${ys}年${ms}月${ds}日–${sameYear ? '' : ye + '年'}${sameMonth ? '' : me + '月'}${de}日`;
  if (lang === 'ko') return `${ys}년 ${ms}월 ${ds}일–${sameYear ? '' : ye + '년 '}${sameMonth ? '' : me + '월 '}${de}일`;
  if (lang === 'en') {
    const mon = (m: number) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
    return sameMonth ? `${mon(ms)} ${ds} – ${de}, ${ye}` : `${mon(ms)} ${ds}${sameYear ? '' : ', ' + ys} – ${mon(me)} ${de}, ${ye}`;
  }
  return `${ds}/${ms}${sameYear ? '' : '/' + ys} – ${de}/${me}/${ye}`;
}
