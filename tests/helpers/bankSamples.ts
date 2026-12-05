// ไฟล์ตัวอย่างสังเคราะห์ที่จำลอง "โครงสร้างและความแปลก" ของ statement จริงจากธนาคารต่าง ๆ
// (ชื่อ เลขบัญชี และตัวเลขทั้งหมดสมมติขึ้น ไม่ใช่ข้อมูลจริงของใคร)
import ExcelJS from 'exceljs';

export async function toFile(wb: ExcelJS.Workbook, name: string): Promise<File> {
  const buf = await wb.xlsx.writeBuffer();
  return new File([buf as ArrayBuffer], name);
}

/** วันที่แบบ Date ใน UTC (ตามหลัก wall-clock ของแอป) — ปีส่งเป็น พ.ศ. ได้ตามที่ธนาคารบางแห่งเก็บในเซลล์วันที่ */
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
/** เซลล์เวลาของ Excel = Date บนฐาน 1899-12-30 */
const clock = (h: number, mi: number, s = 0) => new Date(Date.UTC(1899, 11, 30, h, mi, s));

/** เติมแถวตามเลขคอลัมน์ (เริ่ม 1) */
function rowAt(ws: ExcelJS.Worksheet, width: number, cells: Record<number, ExcelJS.CellValue>) {
  const arr: ExcelJS.CellValue[] = Array.from({ length: width }, () => null);
  for (const [k, v] of Object.entries(cells)) arr[Number(k) - 1] = v;
  return ws.addRow(arr);
}

// ----------------------------------------------------------------------------------------------
// กสิกรไทย: หัวเอกสาร 3 บรรทัด, วันที่/เวลาเป็นข้อความ (พ.ศ.), คอลัมน์ต้นทาง/ปลายทาง + ถอน/ฝาก แยกกัน

export const KBANK_HEADERS = [
  'วันที่ทำรายการ', 'เวลาที่ทำรายการ', 'ประเภทรายการ', 'ช่องทาง', 'ชื่อธนาคารต้นทาง', 'หมายเลขบัญชีต้นทาง', 'ชื่อบัญชีต้นทาง',
  'ชื่อธนาคารปลายทาง', 'หมายเลขบัญชีปลายทาง', 'ชื่อบัญชีปลายทาง', 'หมายเลขบัตร', 'หมายเลขตู้ ATM/CDM', 'ธนาคารเจ้าของตู้ ATM/CDM',
  'ATM/CDM Location', 'ถอนเงิน', 'ฝากเงิน', 'ยอดเงินคงเหลือ', 'Teller ID (ผู้ทำรายการ)', 'รหัสสาขาที่ทำธุรกรรม', 'เลขที่เช็ค',
  'IP Address', 'Latitude', 'Longitude',
];

export async function kbankLikeFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Statement');
  ws.addRow(['รายการเดินบัญชีเงินฝากออมทรัพย์']);
  ws.addRow(['ของหมายเลขบัญชี 111-2-33333-4 ชื่อบัญชี นาย ทดสอบ ระบบ']);
  ws.addRow(['ตั้งแต่วันที่ 01/01/2568 - 31/12/2568']);
  ws.addRow(KBANK_HEADERS);
  const W = KBANK_HEADERS.length;
  rowAt(ws, W, { 1: '10/02/2568', 2: '09:00:00', 3: 'เปิดบัญชี', 4: 'สาขาตัวอย่าง', 15: 0, 16: 0, 17: 0, 18: 'T0000001', 19: '0001' });
  rowAt(ws, W, { 1: '10/02/2568', 2: '09:05:30', 3: 'ฝากเงินสด', 4: 'สาขาตัวอย่าง', 15: 0, 16: 2000, 17: 2000, 18: 'T0000001', 19: '0001' });
  rowAt(ws, W, { 1: '10/02/2568', 2: '10:20:10', 3: 'รับโอนเงิน', 4: 'Internet/Mobile SCB', 5: 'SCB', 6: '5099988877', 7: 'นางสาว สมหญิง ตัวอย่าง', 12: 'TESTATM000000001', 15: 0, 16: 150, 17: 2150, 18: 'T0000002', 19: '0002' });
  rowAt(ws, W, { 1: '11/02/2568', 2: '12:30:00', 3: 'รับโอนเงินผ่าน QR', 4: 'EDC/K SHOP/MYQR', 15: 0, 16: 60, 17: 2210, 18: 'T0000003', 19: '0003' });
  rowAt(ws, W, { 1: '12/02/2568', 2: '08:15:00', 3: 'โอนเงิน', 4: 'K PLUS', 8: 'BBL', 9: '7011122233', 10: 'น.ส. ผู้รับ ทดสอบ', 15: 700, 16: 0, 17: 1510, 18: 'T0000004', 19: '0004', 21: '203.0.113.17', 22: '13.75000000', 23: '100.50000000' });
  rowAt(ws, W, { 1: '13/02/2568', 2: '09:00:00', 3: 'ถอนเงินสด', 4: 'ATM', 12: 'T0000042', 13: 'KBANK', 15: 300, 16: 0, 17: 1210, 18: 'T0000005', 19: '0004', 22: '0.00000000', 23: '0.00000000' });
  rowAt(ws, W, { 1: '30/06/2568', 2: '23:59:59', 3: 'รับดอกเบี้ยเงินฝาก', 4: 'โอนเข้า/หักบัญชีอัตโนมัติ', 15: 0, 16: 0.75, 17: 1210.75, 18: 'T0000006', 19: '0005' });
  return toFile(wb, 'kbank-like.xlsx');
}

// ----------------------------------------------------------------------------------------------
// ไฟล์ส่งออกมาตรฐาน (SCB): 32 คอลัมน์ภาษาอังกฤษ, เลขบัญชีเป็นตัวเลข (0 นำหน้าหาย), วันที่เป็น Date จริง,
// จำนวนเงินปัดเป็นบาทเต็มแต่ยอดคงเหลือมีสตางค์, ลำดับแถวไม่ตรงเวลา, มีชีตที่สองเป็นข้อความดิบ

export const STD_HEADERS = [
  'setid', 'letterid', 'letterdate', 'searchtype', 'accountno', 'accountname', 'bankcode', 'searchstatus', 'checkdate', 'txno',
  'txdate', 'txtime', 'txtype', 'fromaccountno', 'fromaccountname', 'frombankcode', 'toaccountno', 'toaccountname', 'tobankcode',
  'txchannel', 'deposit', 'withdrawal', 'balance', 'chequeno', 'branchcode', 'empcode', 'machinecode', 'machineowner', 'ipaddress',
  'telephone', 'email', 'note',
];
const OWNER_NO = 4012345678;
const OWNER_NAME = 'นางสาว ทดสอบ ตัวอย่าง';

interface StdOp {
  day: number; // วันที่ในเดือนพฤษภาคม 2023
  h: number;
  mi: number;
  kind: 'out' | 'in' | 'atm' | 'fee' | 'dep';
  amount: number; // จำนวนเงินที่แสดงในไฟล์ (บาทเต็ม)
  frac: number; // เศษสตางค์จริงที่ถูกปัดทิ้ง
}

export function stdOps(): StdOp[] {
  const ops: StdOp[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const kinds: StdOp['kind'][] = ['out', 'in', 'out', 'atm', 'in', 'out', 'dep', 'fee', 'out', 'in'];
  const used = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const kind = kinds[i % kinds.length]!;
    const d = 1 + Math.floor(i / 3);
    const h = Math.floor(rnd() * 24);
    let mi = Math.floor(rnd() * 60);
    while (used.has(`${d}-${h}-${mi}`)) mi = (mi + 1) % 60; // ไม่ให้เวลาซ้ำ เพื่อให้ลำดับของยอดคงเหลือชัดเจน
    used.add(`${d}-${h}-${mi}`);
    ops.push({
      day: d, h, mi, kind,
      amount: kind === 'fee' ? 10 : 100 + Math.floor(rnd() * 20) * 50,
      frac: kind === 'fee' ? 0 : Math.round((rnd() - 0.5) * 80) / 100, // −0.40 … +0.40
    });
  }
  return ops.sort((a, b) => a.day - b.day || a.h - b.h || a.mi - b.mi);
}

export async function stdExportLikeFile(opts: { shuffle?: boolean } = {}): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('4012345678 (2)');
  ws.addRow(STD_HEADERS);
  const C = (name: string) => STD_HEADERS.indexOf(name) + 1;
  const ops = stdOps();
  let bal = 10000.42;
  const rows: ExcelJS.CellValue[][] = [];
  ops.forEach((op, i) => {
    const trueAmt = op.amount + op.frac;
    const isIn = op.kind === 'in' || op.kind === 'dep';
    bal = Math.round((bal + (isIn ? trueAmt : -trueAmt)) * 100) / 100;
    const cells: Record<number, ExcelJS.CellValue> = {
      [C('setid')]: 10001, [C('letterid')]: 10001, [C('letterdate')]: day(2024, 2, 5), [C('searchtype')]: 'A',
      [C('accountno')]: OWNER_NO, [C('accountname')]: OWNER_NAME, [C('bankcode')]: 14, [C('searchstatus')]: 'F', [C('checkdate')]: day(2024, 2, 19),
      [C('txno')]: `${OWNER_NO}_2023-05-${String(op.day).padStart(2, '0')}_${String(op.h).padStart(2, '0')}:${String(op.mi).padStart(2, '0')}:00_${i + 1}`,
      [C('txdate')]: day(2023, 5, op.day), [C('txtime')]: clock(op.h, op.mi), [C('balance')]: bal,
      [C('chequeno')]: '                     ', [C('telephone')]: ' ', [C('note')]: '',
    };
    if (op.kind === 'out') {
      Object.assign(cells, {
        [C('txtype')]: 'โอน', [C('fromaccountno')]: OWNER_NO, [C('fromaccountname')]: OWNER_NAME, [C('frombankcode')]: 14,
        [C('toaccountno')]: 5111222333, [C('toaccountname')]: 'นาย ปลายทาง ตัวอย่าง', [C('tobankcode')]: 14, [C('txchannel')]: 'EBANK',
        [C('withdrawal')]: op.amount, [C('ipaddress')]: '203.0.113.45',
      });
    } else if (op.kind === 'in') {
      Object.assign(cells, {
        [C('txtype')]: 'โอน', [C('fromaccountno')]: 20123456789, [C('fromaccountname')]: '', [C('frombankcode')]: 30,
        [C('toaccountno')]: OWNER_NO, [C('toaccountname')]: OWNER_NAME, [C('tobankcode')]: 14, [C('txchannel')]: 'EBANK', [C('deposit')]: op.amount,
      });
    } else if (op.kind === 'atm') {
      Object.assign(cells, { [C('txtype')]: 'ถอน', [C('txchannel')]: 'ATM', [C('withdrawal')]: op.amount, [C('machinecode')]: 'M0001', [C('machineowner')]: 'KBNK' });
    } else if (op.kind === 'fee') {
      Object.assign(cells, { [C('txtype')]: 'อื่นๆ', [C('txchannel')]: 'ATM', [C('withdrawal')]: op.amount, [C('machineowner')]: 'KTBA' });
    } else {
      Object.assign(cells, { [C('txtype')]: 'ฝาก', [C('txchannel')]: 'BRANCH', [C('deposit')]: op.amount, [C('branchcode')]: '0007' });
    }
    const arr: ExcelJS.CellValue[] = Array.from({ length: STD_HEADERS.length }, () => null);
    for (const [k, v] of Object.entries(cells)) arr[Number(k) - 1] = v;
    rows.push(arr);
  });
  if (opts.shuffle) {
    // สลับลำดับแถวแบบกำหนดแน่นอน เพื่อจำลองไฟล์ที่เรียงไม่ตรงเวลา
    for (let i = rows.length - 1; i > 0; i--) {
      const j = (i * 7 + 3) % (i + 1);
      [rows[i], rows[j]] = [rows[j]!, rows[i]!];
    }
  }
  rows.forEach((r) => ws.addRow(r));
  const raw = wb.addWorksheet('4012345678');
  raw.addRow([STD_HEADERS.slice(0, 8).join('|')]);
  for (let i = 0; i < ops.length; i++) raw.addRow(['demo|10001|10001|05/02/2567|A|4012345678|¹Ò§ÊÒÇ ·´Êͺ|']);
  return toFile(wb, 'std-export-like.xlsx');
}

// ----------------------------------------------------------------------------------------------
// ออมสิน: ไฟล์ส่งออกมาตรฐาน 29 คอลัมน์ (ไม่มี setid/letterid) · txtype มีแค่ ฝาก/ถอน · ชนิดรายการอยู่ในรหัสช่อง note
// · เลขบัญชีเก็บเป็นตัวเลข (Excel ตัด 0 นำหน้า) ปนกับข้อความ · วันที่/เวลาเป็นข้อความ พ.ศ. และหลักวินาทีซ้ำหลักนาทีทุกแถว
// · รหัสเครื่องของรายการระบบเป็น "BATCH"/"tomcat JDBC driver" · ดอกเบี้ยลงเวลาตีสองแต่อยู่หลังรายการกลางวันของวันเดียวกัน

export const GSB_HEADERS = [
  'searchtype', 'accountno', 'accountname', 'bankcode', 'searchstatus', 'checkdate', 'txno', 'txdate', 'txtime', 'txtype',
  'fromaccountno', 'fromaccountname', 'frombankcode', 'toaccountno', 'toaccountname', 'tobankcode', 'txchannel', 'deposit',
  'withdrawal', 'balance', 'chequeno', 'branchcode', 'empcode', 'machinecode', 'machineowner', 'ipaddress', 'telephone', 'email', 'note',
];
export const GSB_OWNER_NO = 20111222333; // ตัวเลข 11 หลัก — เลขบัญชีออมสินจริงมี 12 หลัก (0 นำหน้าถูกตัด)
export const GSB_OWNER_NAME = 'นาย ทดสอบ ออมสินสมมติ';

interface GsbOp {
  date: string; // dd/mm/พ.ศ.
  hm: string; // HH:MM — ไฟล์จริงเขียนเป็น HH:MM:MM
  code: string;
  amount: number;
  /** ทิศทางในมุมเจ้าของบัญชี */
  dir: 'in' | 'out';
  cp?: { account: ExcelJS.CellValue; bank?: string; name?: string };
  machine?: string;
  owner?: string;
  branch?: string;
}

/** รายการตามลำดับในไฟล์ (ลำดับที่ธนาคารผ่านรายการ) พร้อมชนิดที่ควรได้ */
export function gsbOps(): (GsbOp & { kind: string })[] {
  const ops: (GsbOp & { kind: string })[] = [
    { date: '29/06/2569', hm: '09:05', code: 'PPSDTR', amount: 5000, dir: 'in', cp: { account: 921000111, bank: '004' }, machine: 'I100001B004B1262', owner: 'KBNK', branch: '000592', kind: 'transfer' },
    { date: '29/06/2569', hm: '09:30', code: 'MPPOFFSW', amount: 1200, dir: 'out', cp: { account: '0811111111', bank: '004' }, machine: 'BATCH', branch: '009790', kind: 'transfer' },
    { date: '29/06/2569', hm: '10:15', code: 'MPPONSW', amount: 300, dir: 'out', cp: { account: 20999888777, bank: '030', name: 'นางสาว ปลายทาง ออมสิน' }, machine: 'tomcat JDBC driver', branch: '009790', kind: 'transfer' },
    { date: '29/06/2569', hm: '12:40', code: 'MASWC', amount: 2000, dir: 'out', machine: 'T091B030B326G262', owner: 'GSB', branch: '000326', kind: 'cash_withdrawal' },
    { date: '29/06/2569', hm: '18:20', code: 'MASWC', amount: 1000, dir: 'out', machine: 'S0001B004', owner: 'KBNK', branch: '000592', kind: 'cash_withdrawal' },
    { date: '29/06/2569', hm: '18:20', code: 'MASFE', amount: 10, dir: 'out', machine: 'S0001B004', owner: 'KBNK', branch: '000592', kind: 'fee' },
    { date: '30/06/2569', hm: '08:10', code: 'ATSDC', amount: 3000, dir: 'in', machine: 'T091B030B326G262', owner: 'GSB', branch: '000326', kind: 'cash_deposit' },
    { date: '30/06/2569', hm: '11:45', code: 'CBOFFSW', amount: 359, dir: 'out', machine: 'BATCH', branch: '009790', kind: 'payment' },
    { date: '30/06/2569', hm: '14:05', code: 'ORSDC', amount: 19940, dir: 'in', cp: { account: 0 }, machine: 'K305501', owner: 'KTBA', branch: '000592', kind: 'cash_deposit' },
    { date: '30/06/2569', hm: '02:55', code: 'IIPS', amount: 11.82, dir: 'in', machine: 'BATCH', branch: '009122', kind: 'interest' },
    { date: '01/07/2569', hm: '10:00', code: 'SDCA', amount: 50000, dir: 'in', machine: '640B4807_36', branch: '000331', kind: 'cash_deposit' },
    { date: '01/07/2569', hm: '10:30', code: 'MPPOFFSW', amount: 40000, dir: 'out', cp: { account: 7012345678, bank: '014' }, machine: 'Batch', branch: '009790', kind: 'transfer' },
  ];
  // รายการโอนเข้า-ออกเพิ่มให้มีแถวพอสำหรับตรวจรูปแบบเวลา
  for (let i = 0; i < 10; i++) {
    const inbound = i % 2 === 0;
    ops.push({
      date: '02/07/2569', hm: `${String(9 + i).padStart(2, '0')}:${String(7 + i * 3).padStart(2, '0')}`, code: inbound ? 'PPSDTR' : 'MPPOFFSW',
      amount: 500 + i * 100, dir: inbound ? 'in' : 'out', cp: { account: 6022233344, bank: '006' },
      machine: inbound ? `I2000${i}0B006B1118` : 'BATCH', owner: inbound ? 'KTBA' : undefined, branch: inbound ? '000592' : '009790', kind: 'transfer',
    });
  }
  return ops;
}

export async function gsbLikeFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Worksheet');
  ws.addRow(GSB_HEADERS);
  const C = (name: string) => GSB_HEADERS.indexOf(name) + 1;
  let bal = 10000;
  gsbOps().forEach((op, i) => {
    bal = Math.round((bal + (op.dir === 'in' ? op.amount : -op.amount)) * 100) / 100;
    const [hh, mm] = op.hm.split(':');
    const own = { account: i % 3 === 2 ? '0' + GSB_OWNER_NO : GSB_OWNER_NO, bank: '030', name: GSB_OWNER_NAME };
    const from = op.dir === 'in' ? op.cp : own;
    const to = op.dir === 'in' ? own : op.cp;
    const cells: Record<number, ExcelJS.CellValue> = {
      [C('searchtype')]: 'A', [C('accountno')]: GSB_OWNER_NO, [C('accountname')]: GSB_OWNER_NAME, [C('bankcode')]: '030',
      [C('searchstatus')]: 'F', [C('checkdate')]: '15/09/2569', [C('txno')]: 3600 + i, [C('txdate')]: op.date,
      [C('txtime')]: `${hh}:${mm}:${mm}`, [C('txtype')]: op.dir === 'in' ? 'ฝาก' : 'ถอน',
      [C('fromaccountno')]: from?.account ?? null, [C('fromaccountname')]: from?.name ?? null, [C('frombankcode')]: from?.bank ?? null,
      [C('toaccountno')]: to?.account ?? null, [C('toaccountname')]: to?.name ?? null, [C('tobankcode')]: to?.bank ?? null,
      [C(op.dir === 'in' ? 'deposit' : 'withdrawal')]: op.amount, [C('balance')]: bal,
      [C('branchcode')]: op.branch ?? null, [C('empcode')]: 919038, [C('machinecode')]: op.machine ?? null,
      [C('machineowner')]: op.owner ?? null, [C('note')]: op.code,
    };
    const row = rowAt(ws, GSB_HEADERS.length, cells);
    // ไฟล์จริงตั้งรูปแบบเซลล์เป็นข้อความ (@) แต่ค่าที่เก็บเป็นตัวเลข
    for (const k of ['accountno', 'fromaccountno', 'toaccountno', 'deposit', 'withdrawal', 'balance', 'txno', 'empcode']) row.getCell(C(k)).numFmt = '@';
  });
  return toFile(wb, 'gsb-like.xlsx');
}

// ----------------------------------------------------------------------------------------------
// ทีทีบี: ไฟล์ส่งออกมาตรฐาน 33 คอลัมน์ หัวตารางตัวพิมพ์ใหญ่ (มี AUTHORITYID) · AUTHORITYID/SETID/LETTERID เป็น "-"
// · TXNO เป็นรหัสประเภทรายการ 4 หลัก (ไม่ใช่เลขอ้างอิง) · TELEPHONE/EMAIL เป็นค่าเดียวกันทุกแถว
// · กดเงินตู้ต่างธนาคารตามด้วยรายการ "อื่นๆ" 10 บาทภายในนาทีเดียวกัน · รับโอนต่างธนาคารมีรหัสเครื่อง/ธนาคารต้นทางในช่อง MACHINE*
// · ธนาคารเจ้าของเครื่องแบบ KKBA (เกียรตินาคินภัทร) · เลขบัญชีต้นทางที่ปิดบังเหลือ 4 หลัก (X1234)

export const TTB_HEADERS = [
  'AUTHORITYID', 'SETID', 'LETTERID', 'LETTERDATE', 'SEARCHTYPE', 'ACCOUNTNO', 'ACCOUNTNAME', 'BANKCODE', 'SEARCHSTATUS', 'CHECKDATE',
  'TXNO', 'TXDATE', 'TXTIME', 'TXTYPE', 'FROMACCOUNTNO', 'FROMACCOUNTNAME', 'FROMBANKCODE', 'TOACCOUNTNO', 'TOACCOUNTNAME',
  'TOBANKCODE', 'TXCHANNEL', 'DEPOSIT', 'WITHDRAWAL', 'BALANCE', 'CHEQUENO', 'BRANCHCODE', 'EMPCODE', 'MACHINECODE',
  'MACHINEOWNER', 'IPADDRESS', 'TELEPHONE', 'EMAIL', 'NOTE',
];
export const TTB_OWNER_NO = '9001112223';
export const TTB_OWNER_NAME = 'นาย ทดสอบ ทีทีบีสมมติ';

interface TtbOp {
  date: string;
  time: string;
  code: number;
  type: 'โอน' | 'ถอน' | 'ฝาก' | 'อื่นๆ';
  channel: 'EBANK' | 'ATM_EBANK_OTHER' | 'OTHER';
  dir: 'in' | 'out';
  amount: number;
  cp?: { account: string; name: string; bank: string };
  machine?: string;
  owner?: string;
  ip?: string;
  /** ชนิดรายการที่ควรได้ */
  kind: string;
}

export function ttbOps(): TtbOp[] {
  const ops: TtbOp[] = [];
  const kb = { account: '1230000001', name: 'นาย ต้นทาง กสิกรสมมติ', bank: '004' };
  for (let d = 1; d <= 9; d++) {
    const date = `${String(d).padStart(2, '0')}/03/2568`;
    ops.push({ date, time: '09:10:05', code: 2711, type: 'โอน', channel: 'ATM_EBANK_OTHER', dir: 'in', amount: 3000, cp: kb, machine: `I00000${d}B004B0001`, owner: 'KBNK', kind: 'transfer' });
    ops.push({ date, time: '12:00:30', code: 2602, type: 'ถอน', channel: 'ATM_EBANK_OTHER', dir: 'out', amount: 1000, machine: 'C101', owner: 'SCBA', kind: 'cash_withdrawal' });
    // ค่ากดเงินตู้ต่างธนาคาร: ไม่มีคู่บัญชี ไม่มีรหัสเครื่อง ภายในนาทีเดียวกับการถอน
    ops.push({ date, time: '12:00:58', code: 2682, type: 'อื่นๆ', channel: 'ATM_EBANK_OTHER', dir: 'out', amount: 10, kind: 'fee' });
    ops.push({ date, time: '18:45:12', code: 2611, type: 'โอน', channel: 'EBANK', dir: 'out', amount: 1500, cp: { account: '4560000004', name: 'นาง ปลายทาง กรุงไทยสมมติ', bank: '006' }, ip: '198.51.100.7', kind: 'transfer' });
  }
  ops.push(
    { date: '10/03/2568', time: '08:30:00', code: 2602, type: 'ถอน', channel: 'ATM_EBANK_OTHER', dir: 'out', amount: 500, machine: 'K10203', owner: 'KTBA', kind: 'cash_withdrawal' },
    // ยอดกลม ๆ ผ่านช่องทาง OTHER ไม่มีคู่บัญชีและไม่อยู่ใกล้การถอน → ไม่รู้ว่าเป็นอะไร คงเป็น "อื่น ๆ"
    { date: '10/03/2568', time: '15:00:00', code: 2821, type: 'อื่นๆ', channel: 'OTHER', dir: 'out', amount: 300, kind: 'other' },
    { date: '11/03/2568', time: '10:20:00', code: 2701, type: 'ฝาก', channel: 'OTHER', dir: 'in', amount: 8000, kind: 'cash_deposit' },
    { date: '11/03/2568', time: '19:05:44', code: 2711, type: 'โอน', channel: 'ATM_EBANK_OTHER', dir: 'in', amount: 2500, cp: { account: '2010000002', name: 'นางสาว ต้นทาง เกียรติสมมติ', bank: '069' }, machine: 'I000000B069B0009', owner: 'KKBA', kind: 'transfer' },
    { date: '12/03/2568', time: '07:15:09', code: 2711, type: 'โอน', channel: 'ATM_EBANK_OTHER', dir: 'in', amount: 700, cp: { account: 'X4321', name: 'นาย ปิดบัง เลขบัญชี', bank: '002' }, kind: 'transfer' },
  );
  return ops;
}

export async function ttbLikeFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(TTB_HEADERS);
  const C = (name: string) => TTB_HEADERS.indexOf(name) + 1;
  const own = { account: TTB_OWNER_NO, name: TTB_OWNER_NAME, bank: '011' };
  let bal = 2000;
  for (const op of ttbOps()) {
    bal = Math.round((bal + (op.dir === 'in' ? op.amount : -op.amount)) * 100) / 100;
    const from = op.dir === 'in' ? op.cp : own;
    const to = op.dir === 'in' ? own : op.cp;
    rowAt(ws, TTB_HEADERS.length, {
      [C('AUTHORITYID')]: '-', [C('SETID')]: '-', [C('LETTERID')]: '-', [C('LETTERDATE')]: '02/04/2568', [C('SEARCHTYPE')]: 'A',
      [C('ACCOUNTNO')]: TTB_OWNER_NO, [C('ACCOUNTNAME')]: TTB_OWNER_NAME, [C('BANKCODE')]: '011', [C('SEARCHSTATUS')]: 'F', [C('CHECKDATE')]: '01/04/2568',
      [C('TXNO')]: String(op.code), [C('TXDATE')]: op.date, [C('TXTIME')]: op.time, [C('TXTYPE')]: op.type,
      [C('FROMACCOUNTNO')]: from?.account ?? '', [C('FROMACCOUNTNAME')]: from?.name ?? '', [C('FROMBANKCODE')]: from?.bank ?? '',
      [C('TOACCOUNTNO')]: to?.account ?? '', [C('TOACCOUNTNAME')]: to?.name ?? '', [C('TOBANKCODE')]: to?.bank ?? '',
      [C('TXCHANNEL')]: op.channel, [C('DEPOSIT')]: op.dir === 'in' ? op.amount : 0, [C('WITHDRAWAL')]: op.dir === 'out' ? op.amount : 0,
      [C('BALANCE')]: bal, [C('CHEQUENO')]: '', [C('BRANCHCODE')]: '', [C('EMPCODE')]: op.channel === 'EBANK' ? '00000001' : '0001CL01',
      [C('MACHINECODE')]: op.machine ?? '', [C('MACHINEOWNER')]: op.owner ?? '', [C('IPADDRESS')]: op.ip ?? '',
      [C('TELEPHONE')]: '0800000001;0800000002', [C('EMAIL')]: 'owner@example.com', [C('NOTE')]: '',
    });
  }
  return toFile(wb, 'ttb-like.xlsx');
}

// ----------------------------------------------------------------------------------------------
// ธ.ก.ส.: หัวเอกสารเป็นเซลล์ที่ merge, วันที่เป็น Date ปี พ.ศ., จำนวนเงินคอลัมน์เดียว (ทิศทางดูจากยอดคงเหลือ),
// มีรายการกลับรายการ (ติดลบ) และท้ายตารางบอกจำนวนรายการ

export async function baacLikeFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  const put = (r: number, c: number, v: string, merge?: string) => {
    ws.getCell(r, c).value = v;
    if (merge) ws.mergeCells(merge);
  };
  put(1, 1, '- ลับ -', 'A1:F1');
  put(2, 1, 'รายการเคลื่อนไหวธุรกรรม (แบบมีรายละเอียดธุรกรรม)', 'A2:F2');
  put(3, 1, 'ระหว่างวันที่ 1 มีนาคม 2567 ถึง 31 มีนาคม 2567', 'A3:F3');
  put(4, 1, 'เลขที่บัญชี : 011122233344', 'A4:C4');
  put(4, 4, 'สาขาเจ้าของบัญชี  : 0000 - สาขาตัวอย่าง', 'D4:G4');
  put(5, 1, 'ชื่อบัญชี  : นายทดสอบ ตัวอย่าง', 'A5:C5');
  put(5, 4, 'ที่อยู่  : 99/9 หมู่ที่ 9 ต. ตัวอย่าง อ. ทดสอบ จ. สมมติ', 'D5:G5');
  put(6, 1, 'สถานะ : A - บัญชีใช้งานปกติ', 'A6:G6');
  put(7, 1, 'วันที่เปิด : 01/01/2550', 'A7:C7');
  put(7, 4, 'วันที่ปิด  : -', 'D7:E7');
  put(7, 6, 'ID : 1234567890123', 'F7:G7');
  ws.addRow([]);
  ws.addRow(['วันที่มีผล', 'เวลา', 'คำอธิบายรายการ', 'ช่องทาง', 'จำนวนเงิน', 'คงเหลือ', 'รายละเอียดธุรกรรม']);
  const add = (y: number, m: number, d: number, t: [number, number, number], desc: string, ch: string | null, amt: number, bal: number, detail: string) =>
    ws.addRow([day(y, m, d), clock(...t), desc, ch, amt, bal, detail]);
  add(2567, 3, 4, [9, 15, 30], 'ถอน-ATSWC ATM CASH WITHDRAWAL S/A ', 'ATM', 600, 9400.25, 'ถอน :  ผ่านตู้ ATM/ADM รหัส T0000043 ของธนาคาร KBNK');
  add(2567, 3, 11, [10, 5, 20], 'โอน-SPSC10 SPIN SAV Deposit', null, 1500, 10900.25, ' รหัสอ้างอิงธุรกรรม  00000000101SPSC10');
  add(2567, 3, 11, [14, 40, 55], 'โอน-SPSD21 SPIN SAV Withdrawal', null, 400, 10500.25, ' รหัสอ้างอิงธุรกรรม  00000000102SPSD21');
  add(2567, 3, 12, [11, 0, 0], 'โอน-PPACSDTR REAL ACCOUNT DEPOSIT S/A', null, 2500, 13000.25, 'รับเงินโอน : รับโอนจากธนาคารรหัส 006 เลขที่บัญชีผู้โอน 4855566677 ชื่อบัญชี TEST PERSON');
  add(2567, 3, 13, [16, 20, 10], 'ถอน-ATSWC ATM CASH WITHDRAWAL S/A ', 'ATM', 1000, 12000.25, 'ถอน :  ผ่านตู้ ATM/ADM รหัส T0000043 ของธนาคาร KBNK');
  add(2567, 3, 13, [16, 20, 10], 'ถอน-ATSWC ATM CASH WITHDRAWAL S/A ', 'ATM', -1000, 13000.25, 'ถอน :  ผ่านตู้ ATM/ADM รหัส T0000043 ของธนาคาร KBNK');
  add(2567, 3, 14, [8, 0, 0], 'โอน-ATSFE PC FEE WITHDRAWAL S/A', 'ATM', 10, 12990.25, 'ถามยอด : ผ่านตู้ ATM/ADM รหัส T0000043 ของธนาคาร KBNK');
  add(2567, 3, 15, [0, 59, 18], 'โอน-IIPS ปรับปรุงเพิ่มดอกเบี้ยจ่าย (ทบต้นแล้ว)', null, 4.25, 12994.5, ' รหัสอ้างอิงธุรกรรม  00000000103IIPS');
  const footer = ws.rowCount + 1;
  ws.getCell(footer, 1).value = ' รวมทั้งสิ้น  8 รายการ';
  ws.mergeCells(footer, 1, footer, 7);
  return toFile(wb, 'baac-like.xlsx');
}

// ----------------------------------------------------------------------------------------------
// กรุงไทย: หัวเอกสารบรรทัดเดียว, หัวตารางมี merge (ธนาคาร | เลขบัญชี ใต้หัวเดียว), จำนวนเงินคอลัมน์เดียว ไม่มียอดคงเหลือ,
// ทิศทางดูจากฝั่งผู้โอน/ผู้รับโอน

export async function ktbLikeFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('1234567890');
  ws.addRow(['เลขที่บัญชี 1234567890 สาขาทดสอบ ชื่อบัญชี นางสาว ตัวอย่าง ทดสอบ เลขประจำตัวประชาชน 1234567890123']);
  ws.addRow(['วันที่', 'เวลา', 'ธนาคาร', 'หมายเลขเครื่อง', 'สถานที่', 'รายการ', 'ธนาคาร -บัญชีผู้โอน', '', 'ธนาคาร -  บัญชีผู้รับโอน', '', 'จำนวนเงิน', 'หมายเหตุ']);
  ws.mergeCells('G2:H2');
  ws.mergeCells('I2:J2');
  const add = (d: [number, number, number], t: [number, number, number], bank: string, machine: string | null, place: string, type: string, payer: [string, string] | null, payee: [string, string] | null, amount: number, note: string | null) =>
    ws.addRow([day(...d), clock(...t), bank, machine, place, type, payer?.[0] ?? null, payer?.[1] ?? null, payee?.[0] ?? null, payee?.[1] ?? null, amount, note]);
  add([2566, 8, 1], [10, 0, 0], 'กรุงไทย', null, 'สาขาทดสอบ', 'ฝากเงิน', null, null, 1000, null);
  add([2566, 8, 1], [10, 15, 30], 'กรุงไทย', null, 'M-Banking', 'โอนเงิน', null, ['กรุงไทย', '1234567899'], 400, null);
  add([2566, 8, 1], [11, 5, 45], 'กสิกรไทย', null, 'I-Banking', 'โอนเงิน', ['กสิกรไทย', '0911122233'], null, 600, null);
  add([2566, 8, 1], [11, 40, 20], 'กรุงไทย', 'T00042', 'สาขาห้างตัวอย่าง (ทดสอบ)', 'ถอนเงิน', null, null, 500, null);
  add([2566, 8, 8], [9, 30, 0], 'กรุงไทย', null, 'M-Banking', 'ชำระเงิน', null, null, 35, '12C-0000000001');
  add([2566, 8, 9], [14, 20, 10], 'ทีทีบี', null, 'I-Banking', 'โอนเงิน', ['ทีทีบี', '9222233344'], null, 80, null);
  return toFile(wb, 'ktb-like.xlsx');
}
