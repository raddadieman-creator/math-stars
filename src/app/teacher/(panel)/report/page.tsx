import Link from 'next/link';
import { requireStaff, getSettings } from '@/lib/data';
import { aggregate, loadMeasure, studentResult, type MeasureData, type MeasureKind } from '@/lib/measure-report';
import { bandOf, standardLevel } from '@/lib/measure-stats';
import { DocActions } from '@/components/teacher/DocActions';
import { HBars, KpiTiles, PALETTE } from '@/components/teacher/ReportVisuals';

export const dynamic = 'force-dynamic';

type Level = 'grade' | 'teacher' | 'class' | 'student';
const LEVELS: [Level, string][] = [['grade', 'المرحلة كاملة'], ['teacher', 'المعلمة'], ['class', 'الفصل'], ['student', 'الطالبة']];
const KINDS: [MeasureKind, string][] = [['pre', 'القياس القبلي'], ['post', 'القياس البعدي']];

const th = 'border border-ink/10 px-2 py-2';
const td = 'border border-ink/10 px-2 py-1.5';
const f = (x: number | null | undefined, unit = '') => (x === null || x === undefined ? '—' : `${x}${unit}`);

/** مركز التقارير: تقرير القياس على مستوى المرحلة أو المعلمة أو الفصل أو الطالبة، قابل للطباعة والتحميل */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { sb, staff } = await requireStaff();
  const sp = await searchParams;
  const level: Level = (LEVELS.find(([l]) => l === sp.level)?.[0]) ?? 'grade';
  const kind: MeasureKind = sp.kind === 'post' ? 'post' : 'pre';
  const kindLabel = KINDS.find(([k]) => k === kind)![1];

  const [{ data: classes }, { data: teachers }, { data: links }, s] = await Promise.all([
    sb.from('classes').select('id, name').eq('is_demo', false).order('name'),
    sb.from('staff').select('id, full_name').eq('role', 'teacher').order('full_name'),
    sb.from('class_teachers').select('class_id, teacher_id'),
    getSettings(),
  ]);
  const cls = classes ?? [];
  if (!cls.length) return <p className="panel">لا توجد فصول مرتبطة بالحساب.</p>;
  const visible = new Set(cls.map((c) => c.id));
  const className = new Map(cls.map((c) => [c.id, c.name as string]));

  const teacherId = (teachers ?? []).some((t) => t.id === sp.teacher) ? sp.teacher! : ((teachers ?? []).find((t) => t.id === staff.id)?.id ?? teachers?.[0]?.id);
  const teacherName = (teachers ?? []).find((t) => t.id === teacherId)?.full_name ?? '';
  const classId = visible.has(sp.class ?? '') ? sp.class! : cls[0].id;

  // الفصول التي يشملها التقرير
  const scope = level === 'grade' ? cls.map((c) => c.id)
    : level === 'teacher' ? (links ?? []).filter((l) => l.teacher_id === teacherId && visible.has(l.class_id)).map((l) => l.class_id)
    : [classId];
  const [data, other] = await Promise.all([loadMeasure(sb, kind, scope), loadMeasure(sb, kind === 'pre' ? 'post' : 'pre', scope)]);
  const pre = kind === 'pre' ? data : other;
  const post = kind === 'post' ? data : other;

  const studentsOfClass = (data?.students ?? []).filter((x) => x.classId === classId);
  const studentId = studentsOfClass.some((x) => x.id === sp.student) ? sp.student! : studentsOfClass[0]?.id;
  const student = studentsOfClass.find((x) => x.id === studentId);

  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ level, kind, class: sp.class, teacher: sp.teacher, student: sp.student, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/teacher/report?${q.toString()}`;
  };

  const scopeLabel = level === 'grade' ? 'المرحلة كاملة (الصف الثاني المتوسط)' : level === 'teacher' ? `فصول المعلمة: ${teacherName}` : level === 'class' ? `الفصل: ${className.get(classId)}` : `الطالبة: ${student?.name ?? '—'} · ${className.get(classId)}`;
  const title = `تقرير ${kindLabel} — ${scopeLabel}`;
  const today = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

  return (
    <div className="space-y-4">
      <div className="no-print panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold muted">مستوى التقرير:</span>
          {LEVELS.map(([l, label]) => <Link key={l} href={href({ level: l })} className={`chip px-4 py-2 ${l === level ? 'bg-star-400' : ''}`}>{label}</Link>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold muted">الاختبار:</span>
          {KINDS.map(([k, label]) => <Link key={k} href={href({ kind: k })} className={`chip px-4 py-2 ${k === kind ? 'bg-star-400' : ''}`}>{label}</Link>)}
        </div>
        {level === 'teacher' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold muted">المعلمة:</span>
            {(teachers ?? []).map((t) => <Link key={t.id} href={href({ teacher: t.id })} className={`chip px-4 py-2 ${t.id === teacherId ? 'bg-star-400' : ''}`}>{t.full_name}</Link>)}
          </div>
        )}
        {(level === 'class' || level === 'student') && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold muted">الفصل:</span>
            {cls.map((c) => <Link key={c.id} href={href({ class: c.id, student: undefined })} className={`chip px-4 py-2 ${c.id === classId ? 'bg-star-400' : ''}`}>{c.name}</Link>)}
          </div>
        )}
        {level === 'student' && studentsOfClass.length > 0 && (
          <form action="/teacher/report" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="level" value="student" /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="class" value={classId} />
            <label htmlFor="student" className="text-sm font-bold muted">الطالبة:</label>
            <select id="student" name="student" defaultValue={studentId} className="field max-w-sm">
              {studentsOfClass.map((x) => <option key={x.id} value={x.id}>{x.name}{data?.attempts.has(x.id) ? '' : ' (لم تؤدِّ الاختبار)'}</option>)}
            </select>
            <button className="btn-star">عرض التقرير</button>
          </form>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-3">
          <Link href={`/teacher/report/progress?class=${classId}`} className="text-sm font-bold text-sky-700 underline">تقرير متابعة التدريب للفصل</Link>
          <DocActions targetId="report" filename={title} title={title} />
        </div>
      </div>

      <article id="report" className="doc-sheet panel space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b-4 border-sky-500 pb-4">
          <div>
            <h1 className="text-2xl font-black text-sky-700">{title}</h1>
            <p className="font-bold">{s.platform_name}</p>
            <p className="text-sm muted">{s.school_name ?? ''}</p>
          </div>
          <div className="text-sm">
            <p>تاريخ التقرير: {today}</p>
            <p>أعدّه: {staff.full_name}</p>
          </div>
        </header>

        {!data ? <p className="muted">لا يوجد {kindLabel} في المنصة.</p>
          : level === 'student'
            ? (student ? <StudentView d={data} pre={pre} post={post} studentId={student.id} kindLabel={kindLabel} /> : <p className="muted">لا توجد طالبات في هذا الفصل.</p>)
            : <GroupView d={data} pre={pre} post={post} kindLabel={kindLabel} classIds={scope} className={className} showClasses={level !== 'class'} showStudents={level === 'class'} />}

        <footer className="grid grid-cols-2 gap-6 border-t border-ink/10 pt-6 text-sm">
          <p>المعلمة: ........................................</p>
          <p>مديرة المدرسة: {s.principal_name ?? '........................................'}</p>
          <p className="col-span-2 text-xs muted">التقرير مبني على المحاولات المكتملة المحفوظة في المنصة حتى تاريخه، ولا تدخل فيه حسابات الطالبات التجريبية.</p>
        </footer>
      </article>
    </div>
  );
}

function GroupView({ d, pre, post, kindLabel, classIds, className, showClasses, showStudents }: {
  d: MeasureData; pre: MeasureData | null; post: MeasureData | null; kindLabel: string; classIds: string[]; className: Map<string, string>; showClasses: boolean; showStudents: boolean;
}) {
  const ids = new Set(d.students.filter((x) => classIds.includes(x.classId)).map((x) => x.id));
  const g = aggregate(d, ids);
  const perClass = classIds.map((cid) => ({ cid, a: aggregate(d, new Set(d.students.filter((x) => x.classId === cid).map((x) => x.id))) }));
  const hasBoth = !!pre && !!post && [...ids].some((id) => post.attempts.has(id)) && [...ids].some((id) => pre.attempts.has(id));
  if (!g.takers) return <p className="muted">لم تؤدِّ أي طالبة {kindLabel} في هذا النطاق حتى الآن ({g.enrolled} طالبة مسجّلة).</p>;
  const lead = `أدّت ${kindLabel} ${g.takers} طالبة من ${g.enrolled} (${f(g.rate, '%')})، وبلغ المتوسط ${f(g.summary.mean)} من ${g.k} (${f(g.summary.pct, '%')}).`;

  return (
    <>
      <p className="text-lg font-bold">{lead}</p>
      <KpiTiles items={[
        { label: 'المشاركة', value: `${g.takers} من ${g.enrolled}`, hint: f(g.rate, '%'), color: '#0284c7' },
        { label: 'متوسط الدرجة', value: `${f(g.summary.mean)} / ${g.k}`, hint: f(g.summary.pct, '%'), color: '#14b8a6' },
        { label: 'الانحراف المعياري', value: f(g.summary.sd), hint: `الوسيط ${f(g.summary.median)} · المدى ${f(g.summary.min)}–${f(g.summary.max)}`, color: '#8b5cf6' },
        { label: 'ثبات الاختبار (KR-20)', value: f(g.kr20), hint: g.kr20 === null ? 'يُحسب عند 10 طالبات فأكثر' : 'معامل الاتساق الداخلي', color: '#f59e0b' },
      ]} />

      {showClasses && (
        <section className="doc-break">
          <h2 className="mb-2 text-lg font-extrabold">النتائج حسب الفصل</h2>
          <div className="overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-sm">
            <thead><tr className="bg-sky-50 text-sky-900">{['الفصل', 'المسجّلات', 'أدّين', 'المشاركة', 'المتوسط', 'النسبة', 'الانحراف المعياري', 'الوسيط', 'أدنى', 'أعلى'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {perClass.map(({ cid, a }) => (
                <tr key={cid} className="text-center even:bg-ink/[.03]">
                  <td className={`${td} text-start font-bold`}>{className.get(cid)}</td><td className={td}>{a.enrolled}</td><td className={td}>{a.takers}</td><td className={td}>{f(a.rate, '%')}</td>
                  <td className={td}>{f(a.summary.mean)}</td><td className={td}>{f(a.summary.pct, '%')}</td><td className={td}>{f(a.summary.sd)}</td><td className={td}>{f(a.summary.median)}</td><td className={td}>{f(a.summary.min)}</td><td className={td}>{f(a.summary.max)}</td>
                </tr>
              ))}
              <tr className="bg-sky-50 text-center font-black">
                <td className={`${td} text-start`}>المجموع</td><td className={td}>{g.enrolled}</td><td className={td}>{g.takers}</td><td className={td}>{f(g.rate, '%')}</td>
                <td className={td}>{f(g.summary.mean)}</td><td className={td}>{f(g.summary.pct, '%')}</td><td className={td}>{f(g.summary.sd)}</td><td className={td}>{f(g.summary.median)}</td><td className={td}>{f(g.summary.min)}</td><td className={td}>{f(g.summary.max)}</td>
              </tr>
            </tbody>
          </table></div>
          <p className="mt-1 text-xs muted">متوسط الفصل الذي أدّت فيه أقل من 10 طالبات لا يمثّل الفصل، ويُقرأ بحذر.</p>
        </section>
      )}

      <section className="grid gap-6 md:grid-cols-2">
        <div className="doc-break">
          <h2 className="mb-2 text-lg font-extrabold">توزيع الطالبات على فئات الدرجة</h2>
          <HBars data={g.bands.map((b) => ({ name: b.label, value: b.count, color: b.color }))} unit=" طالبة" max={Math.max(1, g.takers)} />
        </div>
        <div className="doc-break">
          <h2 className="mb-2 text-lg font-extrabold">الأداء حسب البعد المعرفي</h2>
          <HBars unit="%" max={100} data={g.cognitive.map((c, i) => ({ name: `${c.name} (${c.k} سؤال)`, value: c.pct, color: PALETTE[i + 4] }))} />
        </div>
      </section>

      <section className="doc-break">
        <h2 className="mb-2 text-lg font-extrabold">الأداء حسب مجال المحتوى</h2>
        <HBars unit="%" max={100} data={g.domains.map((x, i) => ({ name: `${x.name} (${x.k} سؤال)`, value: x.pct, color: PALETTE[i] }))} />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-extrabold">الأداء حسب المعيار (من الأضعف إلى الأقوى)</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-sm">
          <thead><tr className="bg-sky-50 text-sky-900">{['المعيار', 'المجال', 'البعد المعرفي', 'نسبة الإجابة الصحيحة', 'المستوى'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{g.standards.map((x) => { const lv = standardLevel(x.pct ?? 0); return (
            <tr key={x.qid} className="text-center even:bg-ink/[.03]">
              <td className={`${td} text-start font-bold`}>{x.skill}</td><td className={td}>{x.domain}</td><td className={td}>{COG(x.cog)}</td><td className={td}>{f(x.pct, '%')}</td>
              <td className={td} style={{ color: lv.color, fontWeight: 800 }}>{lv.label}</td>
            </tr>); })}</tbody>
        </table></div>
        <p className="mt-1 text-xs muted">المستوى: «متمكّن» 85% فأكثر، و«متوسط» من 60% إلى أقل من 85%، و«يحتاج تعزيزًا» أقل من 60%.</p>
      </section>

      {hasBoth && pre && post && <PrePost pre={pre} post={post} ids={ids} rows={showClasses ? perClass.map((x) => ({ label: className.get(x.cid)!, cid: x.cid })) : []} />}

      {showStudents && <StudentsTable d={d} ids={ids} />}
    </>
  );
}

const COG = (c: string) => ({ knowing: 'المعرفة', applying: 'التطبيق', reasoning: 'الاستدلال' } as Record<string, string>)[c] ?? c;

function StudentsTable({ d, ids }: { d: MeasureData; ids: Set<string> }) {
  const rows = d.students.filter((x) => ids.has(x.id)).map((x) => {
    const t = d.attempts.get(x.id);
    return { ...x, score: t?.score ?? null, pct: t ? Math.round((t.score / Math.max(1, t.max)) * 1000) / 10 : null };
  }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return (
    <section>
      <h2 className="mb-2 text-lg font-extrabold">نتائج الطالبات</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-sm">
        <thead><tr className="bg-sky-50 text-sky-900">{['#', 'الطالبة', 'الدرجة', 'النسبة', 'الفئة'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.id} className="text-center even:bg-ink/[.03]">
            <td className={td}>{i + 1}</td><td className={`${td} text-start font-bold`}>{r.name}</td>
            <td className={td}>{r.score === null ? 'لم تؤدِّ' : `${r.score} / ${d.items.length}`}</td><td className={td}>{f(r.pct, '%')}</td>
            <td className={td} style={{ color: r.pct === null ? undefined : bandOf(r.pct).color, fontWeight: 700 }}>{r.pct === null ? '—' : bandOf(r.pct).label}</td>
          </tr>))}</tbody>
      </table></div>
    </section>
  );
}

function PrePost({ pre, post, ids, rows }: { pre: MeasureData; post: MeasureData; ids: Set<string>; rows: { label: string; cid: string }[] }) {
  const calc = (set: Set<string>) => {
    const p = (d: MeasureData, id: string) => { const t = d.attempts.get(id); return t ? (t.score / Math.max(1, t.max)) * 100 : null; };
    const paired = [...set].filter((id) => pre.attempts.has(id) && post.attempts.has(id));
    const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
    const a = mean(paired.map((id) => p(pre, id)!)); const b = mean(paired.map((id) => p(post, id)!));
    return { n: paired.length, pre: a, post: b, diff: a !== null && b !== null ? Math.round((b - a) * 10) / 10 : null };
  };
  const lines = [...rows.map((r) => ({ label: r.label, ...calc(new Set(pre.students.filter((x) => x.classId === r.cid && ids.has(x.id)).map((x) => x.id))) })), { label: 'المجموع', ...calc(ids) }];
  return (
    <section className="doc-break">
      <h2 className="mb-2 text-lg font-extrabold">المقارنة بين القياسين القبلي والبعدي</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[520px] border-collapse text-sm">
        <thead><tr className="bg-sky-50 text-sky-900">{['النطاق', 'أدّين القياسين', 'متوسط القبلي', 'متوسط البعدي', 'الفرق'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{lines.map((l) => (
          <tr key={l.label} className={`text-center ${l.label === 'المجموع' ? 'bg-sky-50 font-black' : ''}`}>
            <td className={`${td} text-start font-bold`}>{l.label}</td><td className={td}>{l.n}</td><td className={td}>{f(l.pre, '%')}</td><td className={td}>{f(l.post, '%')}</td>
            <td className={td} style={{ color: (l.diff ?? 0) > 0 ? '#16a34a' : (l.diff ?? 0) < 0 ? '#e8466c' : undefined }}>{l.diff === null ? '—' : `${l.diff > 0 ? '+' : ''}${l.diff} نقطة`}</td>
          </tr>))}</tbody>
      </table></div>
      <p className="mt-1 text-xs muted">تشمل المقارنة الطالبات اللاتي أدّين القياسين معًا فقط. والفرق وصفي، ولا يدل وحده على أن البرنامج سبب التغير.</p>
    </section>
  );
}

function StudentView({ d, pre, post, studentId, kindLabel }: { d: MeasureData; pre: MeasureData | null; post: MeasureData | null; studentId: string; kindLabel: string }) {
  const r = studentResult(d, studentId);
  const rp = studentResult(pre, studentId); const rq = studentResult(post, studentId);
  if (!r) return <p className="muted">لم تؤدِّ الطالبة {kindLabel} حتى الآن.</p>;
  const band = bandOf(r.pct);
  return (
    <>
      <KpiTiles items={[
        { label: 'الدرجة', value: `${r.score} / ${r.max}`, hint: `${r.pct}%`, color: '#0284c7' },
        { label: 'الفئة', value: band.label, color: band.color },
        { label: 'القياس القبلي', value: rp ? `${rp.pct}%` : null, hint: rp ? `${rp.score} من ${rp.max}` : 'لم يُنجز', color: '#94a3b8' },
        { label: 'القياس البعدي', value: rq ? `${rq.pct}%` : null, hint: rq ? `${rq.score} من ${rq.max}` : 'لم يُنجز', color: '#22c55e' },
      ]} />
      <section className="doc-break">
        <h2 className="mb-2 text-lg font-extrabold">الأداء حسب مجال المحتوى</h2>
        <HBars unit="%" max={100} data={r.domains.map((x, i) => ({ name: x.name, value: x.pct, color: PALETTE[i] }))} />
      </section>
      <section>
        <h2 className="mb-2 text-lg font-extrabold">الإجابة في كل معيار</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-sm">
          <thead><tr className="bg-sky-50 text-sky-900">{['المعيار', 'المجال', 'القبلي', 'البعدي'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{d.items.map((it) => {
            const mark = (x: ReturnType<typeof studentResult>, data: MeasureData | null) => {
              if (!x || !data) return <span className="muted">—</span>;
              const same = data.items.find((j) => j.skill === it.skill);
              const ok = same ? x.byItem.get(same.qid) : undefined;
              return ok === undefined ? <span className="muted">—</span> : <span style={{ color: ok ? '#16a34a' : '#e8466c', fontWeight: 800 }}>{ok ? 'صحيحة' : 'خاطئة'}</span>;
            };
            return (
              <tr key={it.qid} className="text-center even:bg-ink/[.03]">
                <td className={`${td} text-start font-bold`}>{it.skill}</td><td className={td}>{it.domain}</td>
                <td className={td}>{mark(rp, pre)}</td><td className={td}>{mark(rq, post)}</td>
              </tr>);
          })}</tbody>
        </table></div>
        <p className="mt-1 text-xs muted">يقيس النموذجان القبلي والبعدي المعايير نفسها بسؤالين متكافئين، سؤال لكل معيار.</p>
      </section>
      <Link href={`/teacher/students/${studentId}`} className="no-print inline-block text-sm font-bold text-sky-700 underline">تقرير التدريب الكامل للطالبة</Link>
    </>
  );
}
