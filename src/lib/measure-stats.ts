// إحصاءات وصفية للقياس القبلي والبعدي (دوال خالصة قابلة للاختبار).

export interface Summary { n: number; mean: number | null; pct: number | null; sd: number | null; median: number | null; min: number | null; max: number | null }

const r1 = (x: number) => Math.round(x * 10) / 10;

export function summarize(scores: number[], k: number): Summary {
  const n = scores.length;
  if (!n) return { n, mean: null, pct: null, sd: null, median: null, min: null, max: null };
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  const s = [...scores].sort((a, b) => a - b);
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  return { n, mean: r1(mean), pct: k ? r1((mean / k) * 100) : null, sd: sd === null ? null : r1(sd), median, min: s[0], max: s[n - 1] };
}

/** معامل كودر-ريتشاردسون 20 لمصفوفة إجابات ثنائية (صف لكل طالبة). يُعاد null إذا قلّ العدد عن 10 أو انعدم التباين. */
export function kr20(matrix: number[][]): number | null {
  const n = matrix.length; const k = matrix[0]?.length ?? 0;
  if (n < 10 || k < 2) return null;
  const totals = matrix.map((r) => r.reduce((a, b) => a + b, 0));
  const m = totals.reduce((a, b) => a + b, 0) / n;
  const v = totals.reduce((a, b) => a + (b - m) ** 2, 0) / n;
  if (v === 0) return null;
  let pq = 0;
  for (let j = 0; j < k; j++) { const p = matrix.reduce((a, r) => a + r[j], 0) / n; pq += p * (1 - p); }
  return Math.round((k / (k - 1)) * (1 - pq / v) * 100) / 100;
}

export const BANDS = [
  { label: '80% فأكثر', min: 80, color: '#22c55e' },
  { label: '60% – أقل من 80%', min: 60, color: '#0284c7' },
  { label: '40% – أقل من 60%', min: 40, color: '#f59e0b' },
  { label: 'أقل من 40%', min: -1, color: '#e8466c' },
] as const;

export function bandOf(pct: number) { return BANDS.find((b) => pct >= b.min) ?? BANDS[BANDS.length - 1]; }

export function bandCounts(pcts: number[]) {
  return BANDS.map((b) => ({ ...b, count: pcts.filter((p) => bandOf(p).label === b.label).length }));
}

/** مستوى المعيار أو المجال حسب نسبة الإجابة الصحيحة */
export function standardLevel(pct: number) {
  return pct >= 85 ? { label: 'متمكّن', color: '#16a34a' } : pct >= 60 ? { label: 'متوسط', color: '#0284c7' } : { label: 'يحتاج تعزيزًا', color: '#e8466c' };
}
