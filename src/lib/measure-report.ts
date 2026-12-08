import 'server-only';
import { bandCounts, kr20, summarize } from './measure-stats';

type SB = Awaited<ReturnType<typeof import('./supabase/server').supabaseServer>>;
export type MeasureKind = 'pre' | 'post';

export const COG_AR: Record<string, string> = { knowing: 'المعرفة', applying: 'التطبيق', reasoning: 'الاستدلال' };

export interface MItem { qid: string; pos: number; skill: string; domain: string; cog: string }
export interface MStudent { id: string; name: string; classId: string }
export interface MAttempt { score: number; max: number; resp: Map<string, boolean> }

/** يجلب الصفوف كلها متجاوزًا حد الألف صف */
async function all<T>(q: () => any, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await q().range(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return out;
}

const chunk = <T,>(xs: T[], n = 150) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** بيانات القياس (القبلي أو البعدي) لطالبات فصول معينة. الصلاحيات تحددها سياسات RLS للمعلمة. */
export async function loadMeasure(sb: SB, kind: MeasureKind, classIds: string[]) {
  const { data: a } = await sb.from('assessments').select('id, form_label, is_open').eq('kind', kind).order('created_at').limit(1).maybeSingle();
  if (!a) return null;
  const { data: rawItems } = await sb.from('assessment_items')
    .select('position, question_id, questions(cognitive, skills(name_ar, content_domains(name_ar)))')
    .eq('assessment_id', a.id).order('position');
  const items: MItem[] = (rawItems ?? []).map((r) => {
    const q = r.questions as unknown as { cognitive: string; skills: { name_ar: string; content_domains: { name_ar: string } | null } | null } | null;
    return { qid: r.question_id as string, pos: r.position as number, skill: q?.skills?.name_ar ?? '—', domain: q?.skills?.content_domains?.name_ar ?? '—', cog: q?.cognitive ?? '' };
  });
  const students: MStudent[] = [];
  for (const ids of chunk(classIds)) {
    const rows = await all<{ id: string; full_name: string; class_id: string }>(() => sb.from('students').select('id, full_name, class_id')
      .in('class_id', ids).eq('is_active', true).eq('is_demo', false).order('full_name'));
    students.push(...rows.map((s) => ({ id: s.id, name: s.full_name, classId: s.class_id })));
  }
  const attempts = new Map<string, MAttempt>();
  const byAttempt = new Map<string, string>();
  for (const ids of chunk(students.map((s) => s.id))) {
    const rows = await all<{ id: string; student_id: string; score: number; max_score: number }>(() => sb.from('assessment_attempts')
      .select('id, student_id, score, max_score').eq('assessment_id', a.id).not('submitted_at', 'is', null).in('student_id', ids));
    for (const t of rows) { attempts.set(t.student_id, { score: t.score, max: t.max_score, resp: new Map() }); byAttempt.set(t.id, t.student_id); }
  }
  for (const ids of chunk([...byAttempt.keys()])) {
    const rows = await all<{ attempt_id: string; question_id: string; is_correct: boolean }>(() => sb.from('assessment_responses')
      .select('attempt_id, question_id, is_correct').in('attempt_id', ids));
    for (const r of rows) attempts.get(byAttempt.get(r.attempt_id)!)?.resp.set(r.question_id, !!r.is_correct);
  }
  return { assessment: a as { id: string; form_label: string; is_open: boolean }, items, students, attempts };
}
export type MeasureData = NonNullable<Awaited<ReturnType<typeof loadMeasure>>>;

const pctOf = (xs: boolean[]) => (xs.length ? Math.round((xs.filter(Boolean).length / xs.length) * 1000) / 10 : null);

/** مؤشرات مجموعة من الطالبات (فصل، أو فصول معلمة، أو المرحلة كاملة) */
export function aggregate(d: MeasureData, studentIds: Set<string>) {
  const group = d.students.filter((s) => studentIds.has(s.id));
  const takers = group.filter((s) => d.attempts.has(s.id));
  const k = d.items.length;
  const scores = takers.map((s) => d.attempts.get(s.id)!.score);
  const matrix = takers.map((s) => d.items.map((it) => (d.attempts.get(s.id)!.resp.get(it.qid) ? 1 : 0)));
  const pcts = takers.map((s) => { const t = d.attempts.get(s.id)!; return (t.score / Math.max(1, t.max)) * 100; });
  const answers = (filter: (it: MItem) => boolean) => takers.flatMap((s) => d.items.filter(filter).map((it) => !!d.attempts.get(s.id)!.resp.get(it.qid)));
  const domains = [...new Set(d.items.map((i) => i.domain))].map((name) => ({ name, k: d.items.filter((i) => i.domain === name).length, pct: pctOf(answers((i) => i.domain === name)) }))
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const cognitive = [...new Set(d.items.map((i) => i.cog))].map((c) => ({ name: COG_AR[c] ?? c, k: d.items.filter((i) => i.cog === c).length, pct: pctOf(answers((i) => i.cog === c)) }));
  const standards = d.items.map((it) => ({ ...it, pct: pctOf(answers((i) => i.qid === it.qid)) })).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  return {
    enrolled: group.length, takers: takers.length, rate: group.length ? Math.round((takers.length / group.length) * 1000) / 10 : null,
    k, summary: summarize(scores, k), kr20: kr20(matrix), bands: bandCounts(pcts), domains, cognitive, standards,
  };
}
export type Aggregate = ReturnType<typeof aggregate>;

/** درجة طالبة واحدة: نسبتها في كل مجال وصحة إجابتها في كل معيار */
export function studentResult(d: MeasureData | null, studentId: string) {
  const t = d?.attempts.get(studentId);
  if (!d || !t) return null;
  const domains = [...new Set(d.items.map((i) => i.domain))].map((name) => ({ name, pct: pctOf(d.items.filter((i) => i.domain === name).map((i) => !!t.resp.get(i.qid))) }));
  return { score: t.score, max: t.max, pct: Math.round((t.score / Math.max(1, t.max)) * 1000) / 10, domains, byItem: new Map(d.items.map((i) => [i.qid, !!t.resp.get(i.qid)])) };
}
