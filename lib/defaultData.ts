import type { Task, TaskType } from './types';
import { toMinutes, uid } from './time';

interface TaskSeed {
  title: string;
  description?: string;
  type: TaskType;
  days: number[];
  start: string;
  end: string;
  color: string;
  icon: string;
  notify?: boolean;
  notifyBefore?: number;
  fixed?: boolean;
}

const now = () => Date.now();

function makeTask(seed: TaskSeed): Task {
  return {
    id: uid('seed'),
    title: seed.title,
    description: seed.description,
    type: seed.type,
    days: seed.days,
    start: seed.start,
    end: seed.end,
    color: seed.color,
    icon: seed.icon,
    notify: seed.notify ?? true,
    notifyBefore: seed.notifyBefore ?? 10,
    fixed: seed.fixed,
    createdAt: now(),
    updatedAt: now(),
  };
}

const SAT = 6;
const SUN = 0;
const MON = 1;
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;

const WORK_DAYS = [SAT, SUN, MON, TUE, WED, THU];
const EVERY_DAY = [SAT, SUN, MON, TUE, WED, THU, FRI];

const COLORS = {
  programming: '#22d3ee',
  rakwan: '#a78bfa',
  zad: '#fbbf24',
  taleq: '#fb7185',
  quran: '#34d399',
  work: '#38bdf8',
  freelance: '#818cf8',
  rest: '#94a3b8',
  sleep: '#60a5fa',
};

interface StudyBlock {
  title: string;
  type: TaskType;
  color: string;
  icon: string;
}

function block(title: string, type: 'study' | 'review', color: string): StudyBlock {
  return { title, type, color, icon: type === 'study' ? 'book' : 'refresh' };
}

const P = {
  programming: { name: 'برمجة', color: COLORS.programming },
  rakwan: { name: 'راكوان', color: COLORS.rakwan },
  zad: { name: 'زاد', color: COLORS.zad },
  taleq: { name: 'طليق', color: COLORS.taleq },
  quran: { name: 'قرآن', color: COLORS.quran },
};

/** خطة المذاكرة لكل يوم: مذاكرة + مراجعة بالتناوب مع فواصل راحة. */
const STUDY_PLAN: Record<number, StudyBlock[]> = {
  [SAT]: [
    block('مذاكرة برمجة', 'study', P.programming.color),
    block('مراجعة راكوان', 'review', P.rakwan.color),
    block('مذاكرة زاد', 'study', P.zad.color),
    block('مراجعة طليق', 'review', P.taleq.color),
  ],
  [SUN]: [
    block('مذاكرة راكوان', 'study', P.rakwan.color),
    block('مراجعة زاد', 'review', P.zad.color),
    block('مذاكرة طليق', 'study', P.taleq.color),
    block('مراجعة برمجة', 'review', P.programming.color),
  ],
  [MON]: [
    block('مذاكرة زاد', 'study', P.zad.color),
    block('مراجعة طليق', 'review', P.taleq.color),
    block('مذاكرة برمجة', 'study', P.programming.color),
    block('مراجعة راكوان', 'review', P.rakwan.color),
  ],
  [TUE]: [
    block('مذاكرة طليق', 'study', P.taleq.color),
    block('مراجعة برمجة', 'review', P.programming.color),
    block('مذاكرة قرآن', 'study', P.quran.color),
  ],
  [WED]: [
    block('مذاكرة برمجة', 'study', P.programming.color),
    block('مراجعة راكوان', 'review', P.rakwan.color),
    block('مذاكرة طليق', 'study', P.taleq.color),
    block('مراجعة زاد', 'review', P.zad.color),
  ],
  [THU]: [
    block('مذاكرة قرآن', 'study', P.quran.color),
    block('مراجعة برمجة', 'review', P.programming.color),
    block('مذاكرة راكوان', 'study', P.rakwan.color),
    block('مراجعة طليق', 'review', P.taleq.color),
  ],
};

/** يوم الجمعة: صباح هادئ + فترة مسائية، مع تسميع القرآن الثابت 9–10 م. */
const FRIDAY_BLOCKS: TaskSeed[] = [
  {
    title: 'مذاكرة زاد',
    type: 'study',
    days: [FRI],
    start: '08:00',
    end: '09:00',
    color: P.zad.color,
    icon: 'book',
  },
  {
    title: 'راحة',
    type: 'break',
    days: [FRI],
    start: '09:00',
    end: '09:15',
    color: COLORS.rest,
    icon: 'coffee',
    notify: false,
  },
  {
    title: 'مراجعة طليق',
    type: 'review',
    days: [FRI],
    start: '09:15',
    end: '10:15',
    color: P.taleq.color,
    icon: 'refresh',
  },
  {
    title: 'مذاكرة برمجة',
    type: 'study',
    days: [FRI],
    start: '18:30',
    end: '19:20',
    color: P.programming.color,
    icon: 'book',
  },
  {
    title: 'راحة',
    type: 'break',
    days: [FRI],
    start: '19:20',
    end: '19:30',
    color: COLORS.rest,
    icon: 'coffee',
    notify: false,
  },
  {
    title: 'مراجعة قرآن',
    type: 'review',
    days: [FRI],
    start: '19:30',
    end: '20:20',
    color: P.quran.color,
    icon: 'refresh',
  },
  {
    title: 'راحة',
    type: 'break',
    days: [FRI],
    start: '20:20',
    end: '20:30',
    color: COLORS.rest,
    icon: 'coffee',
    notify: false,
  },
];

/**
 * الجدول الأسبوعي الافتراضي المتوازن.
 * - العمل: السبت–الخميس 6:30 ص – 5:30 م.
 * - النوم: 10:30 م – 6:30 ص (8 ساعات).
 * - العمل الحر: ساعة يوميًا 5:30 – 6:30 م.
 * - تسميع القرآن: الثلاثاء والجمعة 9 – 10 م (ثابت).
 */
export function buildDefaultTasks(): Task[] {
  const seeds: TaskSeed[] = [];

  // النوم
  seeds.push({
    title: 'نوم',
    description: 'هدف النوم 8 ساعات يوميًا.',
    type: 'break',
    days: EVERY_DAY,
    start: '22:30',
    end: '06:30',
    color: COLORS.sleep,
    icon: 'moon',
    notify: false,
  });

  // العمل الأساسي
  seeds.push({
    title: 'العمل الأساسي',
    type: 'work',
    days: WORK_DAYS,
    start: '06:30',
    end: '17:30',
    color: COLORS.work,
    icon: 'briefcase',
    notify: true,
    notifyBefore: 15,
  });

  // العمل الحر
  seeds.push({
    title: 'العمل الحر',
    type: 'freelance',
    days: EVERY_DAY,
    start: '17:30',
    end: '18:30',
    color: COLORS.freelance,
    icon: 'laptop',
    notify: true,
    notifyBefore: 5,
  });

  // المواد: فترات مذاكرة ومراجعة مسائية
  const eveningSlots = [
    { start: '18:30', end: '19:20' },
    { start: '19:30', end: '20:20' },
    { start: '20:30', end: '21:00' },
    { start: '21:10', end: '22:00' },
  ];

  for (const day of [SAT, SUN, MON, WED, THU]) {
    const blocks = STUDY_PLAN[day];
    blocks.forEach((b, i) => {
      const slot = eveningSlots[i];
      // يوم الخميس لا تسميع فيه، لذا آخر فترة مراجعة تمتد للساعة 22:00
      seeds.push({
        title: b.title,
        type: b.type,
        days: [day],
        start: slot.start,
        end: slot.end,
        color: b.color,
        icon: b.icon,
        notify: b.type === 'study',
      });
      if (i < blocks.length - 1 && eveningSlots[i + 1].start > slot.end) {
        seeds.push({
          title: 'راحة',
          type: 'break',
          days: [day],
          start: slot.end,
          end: eveningSlots[i + 1].start,
          color: COLORS.rest,
          icon: 'coffee',
          notify: false,
        });
      }
    });
  }

  // الثلاثاء: آخر فترة مذاكرة قرآن تنتهي 9 م، ثم التسميع الثابت
  const tueBlocks = STUDY_PLAN[TUE];
  tueBlocks.forEach((b, i) => {
    const slot = eveningSlots[i];
    seeds.push({
      title: b.title,
      type: b.type,
      days: [TUE],
      start: slot.start,
      end: slot.end,
      color: b.color,
      icon: b.icon,
      notify: b.type === 'study',
    });
    if (i < tueBlocks.length - 1 && eveningSlots[i + 1].start > slot.end) {
      seeds.push({
        title: 'راحة',
        type: 'break',
        days: [TUE],
        start: slot.end,
        end: eveningSlots[i + 1].start,
        color: COLORS.rest,
        icon: 'coffee',
        notify: false,
      });
    }
  });

  // الجمعة
  seeds.push(...FRIDAY_BLOCKS);

  // تسميع القرآن الثابت: الثلاثاء والجمعة 9–10 مساءً
  seeds.push({
    title: 'تسميع القرآن',
    description: 'موعد ثابت: الثلاثاء والجمعة 9–10 مساءً.',
    type: 'quran',
    days: [TUE, FRI],
    start: '21:00',
    end: '22:00',
    color: P.quran.color,
    icon: 'quran',
    notify: true,
    notifyBefore: 15,
    fixed: true,
  });

  return seeds.map(makeTask);
}

/** تحقق سريع من عدم تداخل المهام الافتراضية (يستخدم في الاختبارات). */
export function findOverlaps(tasks: Task[]): string[] {
  const problems: string[] = [];
  for (let day = 0; day < 7; day += 1) {
    const list = tasks
      .filter((t) => t.days.includes(day))
      .map((t) => {
        const s = toMinutes(t.start)!;
        let e = toMinutes(t.end)!;
        if (e <= s) e += 1440;
        return { t, s, e };
      })
      .sort((a, b) => a.s - b.s);
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].s < list[i - 1].e) {
        problems.push(
          `تداخل يوم ${day}: ${list[i - 1].t.title} مع ${list[i].t.title}`,
        );
      }
    }
  }
  return problems;
}
