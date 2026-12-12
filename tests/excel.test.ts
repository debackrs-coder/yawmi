import { describe, expect, it } from 'vitest';
import { buildXlsx, readXlsx } from '../lib/xlsx';
import { EXCEL_HEADERS, excelFileName, monthRows, parseScheduleRows, weekRows } from '../lib/excel';
import type { Task } from '../lib/types';

const TASK: Task = {
  id: 't1',
  title: 'مذاكرة برمجة',
  type: 'study',
  days: [0, 1, 2, 3, 4, 5, 6],
  start: '09:00',
  end: '10:30',
  color: '#22d3ee',
  icon: 'book',
  notify: true,
  notifyBefore: 10,
  createdAt: 0,
  updatedAt: 0,
};

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** يبني zip بسيطًا للاختبار (method 8 مع ضغط، أو 0 بدون). */
async function zip(entries: { name: string; text: string }[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const raw = encoder.encode(entry.text);
    const data = await deflate(raw);
    const crc = crc32(raw);

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    parts.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const all = [...parts, ...centrals, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of all) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

describe('xlsx', () => {
  it('يكتب ملفًا ثم يقرأه بنفس الصفوف', async () => {
    const rows = [EXCEL_HEADERS, weekRows([TASK], [], new Date('2026-12-12'))[1]];
    const blob = buildXlsx('الأسبوع', rows);
    const result = await readXlsx(blob);
    expect(result).toEqual(rows);
  });

  it('يقرأ ملف Excel يستخدم نصوصًا مشتركة وضغطًا', async () => {
    const shared = ['اليوم', 'المهمة', 'الأحد', 'مذاكرة'];
    const sheet = `<?xml version="1.0"?><worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
    </sheetData></worksheet>`;
    const sharedXml = `<sst>${shared.map((item) => `<si><t>${item}</t></si>`).join('')}</sst>`;
    const bytes = await zip([
      { name: 'xl/worksheets/sheet1.xml', text: sheet },
      { name: 'xl/sharedStrings.xml', text: sharedXml },
    ]);
    const rows = await readXlsx(new Blob([bytes as unknown as BlobPart]));
    expect(rows).toEqual([
      ['اليوم', 'المهمة'],
      ['الأحد', 'مذاكرة'],
    ]);
  });

  it('يرفض ملفًا ليس Excel', async () => {
    await expect(readXlsx(new Blob(['not a zip']))).rejects.toThrow();
  });
});

describe('جدول Excel', () => {
  it('يصدر أسبوعًا كاملًا وشهرًا كاملًا', () => {
    const week = weekRows([TASK], [], new Date('2026-12-12'));
    expect(week).toHaveLength(8);
    expect(week[0]).toEqual(EXCEL_HEADERS);
    expect(week[1]).toEqual(['الأحد', '2026-12-06', '09:00', '10:30', 'مذاكرة برمجة', 'مذاكرة', 'مجدولة']);

    const month = monthRows([TASK], [], 2026, 11);
    expect(month).toHaveLength(32);
    expect(month[1]).toEqual(['الثلاثاء', '2026-12-01', '09:00', '10:30', 'مذاكرة برمجة', 'مذاكرة', 'مجدولة']);
  });

  it('يجمع الصفوف المتشابهة في مهمة واحدة بأيام متعددة', () => {
    const rows = [
      EXCEL_HEADERS,
      ['الأحد', '2026-12-06', '09:00', '10:00', 'قرآن', 'قرآن', 'مجدولة'],
      ['الاثنين', '', '9:00', '10:00', 'قرآن', 'قرآن', ''],
      ['', '2026-12-08', '11:00', '12:00', 'برمجة', 'مذاكرة', 'منجزة'],
      ['الأحد', '', 'بدون وقت', '12:00', 'خطأ', '', ''],
    ];
    const result = parseScheduleRows(rows);
    expect(result.error).toBeUndefined();
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0]).toEqual({
      title: 'قرآن',
      type: 'quran',
      start: '09:00',
      end: '10:00',
      days: [0, 1],
    });
    expect(result.tasks[1].days).toEqual([2]);
    expect(result.tasks[1].type).toBe('study');
  });

  it('يعيد رسالة عند غياب عمود المهمة', () => {
    const result = parseScheduleRows([['اليوم', 'البداية'], ['الأحد', '09:00']]);
    expect(result.tasks).toHaveLength(0);
    expect(result.error).toBeTruthy();
  });

  it('يسمي الملف بالأسبوع أو الشهر', () => {
    expect(excelFileName('week', new Date('2026-12-12'))).toBe('yawmi-week-2026-12-12.xlsx');
    expect(excelFileName('month', new Date('2026-12-12'))).toBe('yawmi-month-2026-12.xlsx');
  });
});
