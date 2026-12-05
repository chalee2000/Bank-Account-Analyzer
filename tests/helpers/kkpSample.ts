// PDF "รายละเอียดการทำธุรกรรมทางบัญชี" ของเกียรตินาคินภัทร (KKP) แบบสังเคราะห์ — ชื่อ เลขบัญชี และยอดเงินสมมติทั้งหมด
// จำลองเฉพาะ "ผังหน้า" ของรูปแบบจริง: หน้าแนวนอน หัวตาราง 3 บรรทัด ชื่อยาวที่ขึ้นบรรทัดใหม่เหนือ/ใต้แถว หัวเอกสารพิมพ์ซ้ำทุกหน้า
// และเลขหน้าท้ายหน้า — ใช้ทั้งเป็น TextItem (unit test) และเป็น HTML ที่พิมพ์เป็น PDF (fixture สำหรับ e2e)
import type { TextItem } from '../../src/ingest/tableFromItems';

export const KKP_OWNER_NO = '2000111222';
export const KKP_OWNER_NAME = 'นางสาว ทดสอบ เกียรตินาคินสมมติ';
const OWNER_NAME_ROW = 'นางสาว ทดสอบ เกียรติสมมติ';

type Party = { bank: string; account: string; name?: string; wrap?: [string, string] };
export interface KkpOp {
  date: string;
  time: string;
  type: 'Credit' | 'Debit';
  from?: Party;
  to?: Party;
  amount: number;
  balance: number;
  channel: 'ONLINE' | 'ATM';
  location?: string;
  /** ชนิดรายการที่ควรได้ */
  kind: string;
}

const owner: Party = { bank: 'KKP', account: KKP_OWNER_NO, name: OWNER_NAME_ROW };

export function kkpOps(): KkpOp[] {
  return [
    { date: '05/01/2024', time: '09:15:20', type: 'Credit', from: { bank: 'KBAN', account: '1110000001', name: 'นาย หนึ่ง ทดสอบ' }, to: owner, amount: 5000, balance: 5000, channel: 'ONLINE', kind: 'transfer' },
    { date: '05/01/2024', time: '09:20:05', type: 'Debit', from: owner, to: { bank: 'KTB', account: '2220000002', name: 'นาง สอง สมมติ' }, amount: 1200, balance: 3800, channel: 'ONLINE', kind: 'transfer' },
    // ผ่อนสินเชื่อ: เลขบัญชี 19 หลัก ชื่อบัญชียาวแบ่งเป็นบรรทัดเหนือ/ใต้แถว
    { date: '10/01/2024', time: '18:00:00', type: 'Debit', from: owner, to: { bank: 'KKP', account: '0000009999000111222', wrap: ['KKP BANK HIRE', 'PURCHASE/PLOAN/HOUSING/SME/POLICY'] }, amount: 2000, balance: 1800, channel: 'ONLINE', kind: 'payment' },
    { date: '12/01/2024', time: '12:30:45', type: 'Debit', from: owner, amount: 1000, balance: 800, channel: 'ATM', location: 'SCBA-T001', kind: 'cash_withdrawal' },
    { date: '15/01/2024', time: '20:10:10', type: 'Debit', from: owner, to: { bank: 'KBAN', account: '3330000003', wrap: ['KASIKORNBANK PUBLIC COMPANY', 'LIMITED'] }, amount: 300, balance: 500, channel: 'ONLINE', kind: 'transfer' },
    { date: '20/01/2024', time: '08:00:00', type: 'Debit', from: owner, amount: 100, balance: 400, channel: 'ONLINE', kind: 'payment' },
    // ดอกเบี้ย: ขาเข้าไม่มีฝั่งต้นทาง ลงวันที่ 30 มิ.ย.
    { date: '30/06/2024', time: '00:24:13', type: 'Credit', to: owner, amount: 1.25, balance: 401.25, channel: 'ONLINE', kind: 'interest' },
    { date: '01/07/2024', time: '10:00:00', type: 'Credit', from: { bank: 'AYUD', account: '4440000004', name: 'MR. TEST SAMPLE' }, to: owner, amount: 10000, balance: 10401.25, channel: 'ONLINE', kind: 'transfer' },
    { date: '02/07/2024', time: '11:11:11', type: 'Debit', from: owner, to: { bank: 'AGRI', account: '555000000005', name: 'นาย สาม ตัวอย่าง' }, amount: 401.25, balance: 10000, channel: 'ONLINE', kind: 'transfer' },
  ];
}

/** ข้อความหนึ่งชิ้นบนหน้า: x = ขอบซ้าย (align left) / กึ่งกลาง (center) / ขอบขวา (right), y = กึ่งกลางแนวตั้ง */
export interface Glyph {
  str: string;
  x: number;
  y: number;
  page: number;
  size: number;
  align: 'left' | 'center' | 'right';
}

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ROWS_PER_PAGE = 6;
const PITCH = 10.2;
const DATA = 5.4;
const HEAD = 6;

/** ผังหน้าทั้งเอกสาร — ตำแหน่งคอลัมน์ตามรูปแบบจริง (หน่วย pt บนหน้า A4 แนวนอน) */
export function kkpLayout(opts: { skipNo?: number } = {}): Glyph[] {
  const ops = kkpOps();
  const pages = Math.ceil(ops.length / ROWS_PER_PAGE);
  const g: Glyph[] = [];
  const put = (page: number, str: string, x: number, y: number, align: Glyph['align'] = 'left', size = DATA) => g.push({ str, x, y, page, size, align });
  for (let p = 1; p <= pages; p++) {
    // หัวเอกสาร (พิมพ์ซ้ำทุกหน้า)
    put(p, '[Confidential]', 431, 62.7, 'left', HEAD);
    put(p, 'รายละเอียดการทำธุรกรรมทางบัญชี', 402.5, 81.9, 'left', 8);
    put(p, 'ตั้งแต่วันที่', 399.2, 95.7, 'left', HEAD);
    put(p, '01/01/2024', 426.9, 95.7, 'left', HEAD);
    put(p, 'ถึง', 458.5, 95.7, 'left', HEAD);
    put(p, '31/12/2024', 466.7, 95.7, 'left', HEAD);
    put(p, 'ตช', 741.4, 95.7, 'left', HEAD);
    put(p, '0027.6/9999', 749.4, 95.7, 'left', HEAD);
    put(p, 'เลขที่บัญชี', 300, 112.5, 'left', HEAD);
    put(p, KKP_OWNER_NO, 337.3, 112.5, 'left', HEAD);
    put(p, 'ชื่อบัญชี', 372.2, 112.5, 'left', HEAD);
    put(p, KKP_OWNER_NAME, 398, 112.5, 'left', HEAD);
    put(p, 'ประเภทบัญชี', 520, 112.5, 'left', HEAD);
    put(p, 'Savings Account', 560, 112.5, 'left', HEAD);
    put(p, 'สาขา', 615, 112.5, 'left', HEAD);
    put(p, '9 : Testbranch', 632, 112.5, 'left', HEAD);
    // หัวตาราง 3 บรรทัด
    for (const [s, x] of [['TRAN', 149.8], ['TRAN', 173.2], ['FROM (', 250.3], ['ต้นทาง', 273.3], [')', 293.2], ['TO (', 428.6], ['ปลายทาง', 442.3], [')', 468.5], ['TRANSACTION', 560.4], ['TRANS CHANNEL', 708.4]] as const) put(p, s, x, 122.5, 'left', HEAD);
    for (const [s, x] of [['No.', 71.4], ['TRAN DATE', 102.9], ['BALANCE', 636.1]] as const) put(p, s, x, 126.9, 'left', HEAD);
    for (const [s, x] of [['TIME', 151.9], ['TYPE', 174.7], ['BANK', 198.4], ['ACCOUNT NO', 228.1], ['ACCOUNT NAME', 289.3], ['BANK', 355.7], ['ACCOUNT NO', 386.3], ['ACCOUNT NAME', 467.4], ['AMOUNT', 569.1], ['CHANNEL', 686.5], ['BRANCH', 720.7], ['LOCATION', 751.0]] as const) put(p, s, x, 131.4, 'left', HEAD);
    put(p, `Page ${p} of ${pages}`, 743, 471.9, 'left', HEAD);
  }
  ops.forEach((op, i) => {
    const no = i + 1;
    if (no === opts.skipNo) return;
    const p = Math.floor(i / ROWS_PER_PAGE) + 1;
    // แถวที่มีชื่อขึ้นบรรทัดใหม่: บรรทัดย่อยบนอยู่ห่างแถวก่อนหน้าเท่าระยะแถวปกติ (แถวจึงเลื่อนลง 3.0) และบรรทัดย่อยล่างดันแถวถัดไปลง 3.6
    const wrapped = (o: KkpOp) => !!(o.from?.wrap || o.to?.wrap);
    const before = ops.slice((p - 1) * ROWS_PER_PAGE, i).filter(wrapped).length;
    const y = 143.4 + (i % ROWS_PER_PAGE) * PITCH + before * 6.6 + (wrapped(op) ? 3 : 0);
    put(p, String(no), 76.2, y, 'center');
    put(p, op.date, 106.8, y);
    put(p, op.time, 148.6, y);
    put(p, op.type, 182.5, y, 'center');
    const party = (pt: Party | undefined, bankX: number, acctX: number, acctAlign: Glyph['align'], nameX: number) => {
      if (!pt) return;
      put(p, pt.bank, bankX, y, 'center');
      put(p, pt.account, acctX, y, acctAlign);
      if (pt.name) put(p, pt.name, nameX, y);
      if (pt.wrap) {
        put(p, pt.wrap[0], nameX, y - 3);
        put(p, pt.wrap[1], nameX, y + 3.6);
      }
    };
    party(op.from, 207.2, 233.5, 'left', 277.3);
    party(op.to, 364.5, 406.7, 'center', 436.4);
    put(p, money(op.amount), 615.9, y, 'right');
    put(p, money(op.balance), 684.4, y, 'right');
    put(p, op.channel, 701.4, y, 'center');
    if (op.location) put(p, op.location, 752, y);
  });
  return g;
}

/** ความกว้างโดยประมาณของข้อความ (ใช้เฉพาะ unit test ที่ไม่ได้ผ่าน pdf.js) */
const widthOf = (s: string, size: number) => s.length * size * (/^[\d,.:/]+$/.test(s) ? 0.55 : 0.6);

/** TextItem แบบเดียวกับที่ pdf.js ให้ (x = ขอบซ้าย, y = กึ่งกลางแนวตั้ง) */
export function kkpItems(opts: { skipNo?: number } = {}): TextItem[] {
  return kkpLayout(opts).map((gl) => {
    const w = widthOf(gl.str, gl.size);
    const x = gl.align === 'left' ? gl.x : gl.align === 'right' ? gl.x - w : gl.x - w / 2;
    return { str: gl.str, x, y: gl.y, w, h: gl.size, page: gl.page };
  });
}

/** HTML ที่วางข้อความตามตำแหน่งเดียวกัน (หน่วย pt) — พิมพ์เป็น PDF ขนาด A4 แนวนอนด้วย Chromium */
export function kkpHtml(fontCss = ''): string {
  const g = kkpLayout();
  const pages = Math.max(...g.map((x) => x.page));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const span = (gl: Glyph) => {
    const top = gl.y - gl.size * 0.55;
    if (gl.align === 'left') return `<span style="left:${gl.x}pt;top:${top}pt;font-size:${gl.size}pt">${esc(gl.str)}</span>`;
    const box = 90;
    const left = gl.align === 'right' ? gl.x - box : gl.x - box / 2;
    return `<span style="left:${left}pt;top:${top}pt;width:${box}pt;text-align:${gl.align};font-size:${gl.size}pt">${esc(gl.str)}</span>`;
  };
  const body = Array.from({ length: pages }, (_, i) => `<section>${g.filter((x) => x.page === i + 1).map(span).join('')}</section>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>${fontCss}
    @page{size:842pt 595pt;margin:0}
    body{margin:0;font-family:'NT',sans-serif;color:#000;background:#fff}
    section{position:relative;width:842pt;height:595pt;overflow:hidden;page-break-after:always}
    section:last-child{page-break-after:auto}
    span{position:absolute;white-space:nowrap;line-height:1}
  </style>${body}`;
}
