// ตรวจรูปแบบ statement ที่ระบบรู้จักจากลายเซ็นของหัวตาราง — ไม่เดาจากชื่อไฟล์
// รูปแบบที่ไม่รู้จักจะได้ null แล้ว detectColumns เดาแบบทั่วไปแทน (ผู้ใช้แก้การจับคู่คอลัมน์ได้เสมอ)
//
// รูปแบบที่รองรับ (ตรวจกับไฟล์ตัวอย่างจริงที่ผู้ใช้ให้มา):
//  - std-export        ไฟล์ส่งออกมาตรฐานที่ธนาคารส่งให้เจ้าหน้าที่ (หัวตาราง setid, letterid, txdate, fromaccountno …) เช่น SCB, ทีทีบี
//                      (ทีทีบี: หัวตารางตัวพิมพ์ใหญ่ ช่อง txno เป็นรหัสประเภทรายการ 4 หลัก ไม่ใช่เลขอ้างอิง เบอร์โทร/อีเมลซ้ำทุกแถว)
//  - gsb-export        ไฟล์ส่งออกมาตรฐานของออมสิน (รหัสธนาคาร 030): ช่อง txtype มีแค่ ฝาก/ถอน ส่วนชนิดรายการอยู่ในรหัสช่อง note
//  - from-to-statement รายการเดินบัญชีที่มีคอลัมน์ต้นทาง/ปลายทาง + ถอน/ฝาก แยกกัน เช่น กสิกรไทย
//  - baac-detail       รายการเคลื่อนไหวธุรกรรมของ ธ.ก.ส. (จำนวนเงินคอลัมน์เดียว ทิศทางดูจากยอดคงเหลือ)
//  - ktb-statement     รายการของกรุงไทย (จำนวนเงินคอลัมน์เดียว ทิศทางดูจากฝั่งผู้โอน/ผู้รับโอน)
//  - kkp-statement     PDF "รายละเอียดการทำธุรกรรมทางบัญชี" ของเกียรตินาคินภัทร (TRAN TYPE Credit/Debit + FROM/TO) — อ่านตารางด้วย pdfLayouts.ts

import type { EvidenceKey, TxnExtra, TxnKind } from '../core/types';
import { bankDisplay, bankFromBotCode, bankFromCell, normalizeAccountForBank, normalizeBank } from '../core/normalize';
import { normalizeHeader } from './text';
import type { ColumnMapping, FormatId, OwnerSuggestion, PartyCols, RawTable } from './types';

export interface FormatMatch {
  id: FormatId;
  label: string;
  mapping: ColumnMapping;
  /** ข้อมูลเจ้าของที่รูปแบบนี้บอกได้ (ธนาคาร/หมายเหตุ/meta; std-export บอกเลขบัญชีและชื่อด้วย) */
  owner: OwnerSuggestion;
  score: number;
}

const SCAN_ROWS = 40;

const baseMapping = (headerRow: number, format: FormatId): ColumnMapping => ({
  headerRow,
  amountMode: 'two-columns',
  yearMode: 'auto',
  dayFirst: true,
  cpFromDescription: false,
  format,
});

const nonEmpty = (v: number | undefined): v is number => v !== undefined;
/** ตัดคีย์ที่หาคอลัมน์ไม่เจอ (undefined) ออก */
const compactCols = (o: Partial<Record<EvidenceKey, number | undefined>>): Partial<Record<EvidenceKey, number>> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<Record<EvidenceKey, number>>;
const cellAt = (row: string[], i: number | undefined): string => (i === undefined ? '' : (row[i] ?? '').trim());

/** ค่าที่พบบ่อยที่สุดของคอลัมน์ (ไม่นับค่าว่าง) */
function modeOf(rows: string[][], start: number, col: number | undefined, limit = 3000): string | undefined {
  if (col === undefined) return undefined;
  const counts = new Map<string, number>();
  for (let r = start; r < Math.min(rows.length, start + limit); r++) {
    const v = cellAt(rows[r]!, col);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best: [string, number] | undefined;
  for (const e of counts) if (!best || e[1] > best[1]) best = e;
  return best?.[0];
}

/** แถวหัวเอกสารก่อนหัวตาราง → คู่ "ป้าย : ค่า" (แต่ละเซลล์แยกกัน) สำหรับเก็บเป็นข้อมูลประกอบบัญชี */
const META_LABEL: Record<string, string> = {
  'สาขาเจ้าของบัญชี': 'สาขา',
  'สถานะ': 'สถานะบัญชี',
  'วันที่เปิด': 'วันที่เปิดบัญชี',
  'วันที่ปิด': 'วันที่ปิดบัญชี',
  'ID': 'เลขประจำตัว (ID)',
};
const META_SKIP = /เลขที่บัญชี|หมายเลขบัญชี|เลขบัญชี|ชื่อบัญชี|ระหว่างวันที่|ตั้งแต่วันที่/;

function preambleMeta(rows: string[][], headerRow: number): Record<string, string> {
  const meta: Record<string, string> = {};
  for (let r = 0; r < Math.min(headerRow, 15); r++) {
    for (const cell of rows[r] ?? []) {
      const m = cell.match(/^\s*([^:：]{1,40}?)\s*[:：]\s*(.+?)\s*$/);
      if (!m) continue;
      const label = m[1]!.trim();
      const value = m[2]!.trim();
      if (!value || /^[-–—\s]+$/.test(value) || META_SKIP.test(label)) continue;
      meta[META_LABEL[label] ?? label] = value.slice(0, 160);
    }
  }
  return meta;
}

// ---------------------------------------------------------------------------------------------
// std-export

const STD_REQUIRED = ['txdate', 'txtime', 'txtype', 'fromaccountno', 'toaccountno', 'deposit', 'withdrawal', 'balance'];
const EMPTY_RE = /^[-–—\s]*$/;

/** ค่าในคอลัมน์ซ้ำกันเกือบทั้งไฟล์ (เช่น เบอร์โทร/อีเมลที่ผูกกับบัญชี) → คืนค่านั้น; ไม่เช่นนั้น undefined */
function constantValue(rows: string[][], start: number, col: number | undefined): string | undefined {
  if (col === undefined) return undefined;
  const vals = new Set<string>();
  let n = 0;
  let total = 0;
  for (let i = start; i < rows.length; i++) {
    if (!rows[i]!.some(Boolean)) continue;
    total++;
    const v = cellAt(rows[i]!, col);
    if (EMPTY_RE.test(v)) continue;
    n++;
    vals.add(v);
    if (vals.size > 1) return undefined;
  }
  return n >= 20 && n >= total * 0.9 ? [...vals][0] : undefined;
}

/** ช่อง txno เป็น "รหัสประเภทรายการ" (ค่าสั้น ซ้ำไม่กี่แบบทั้งไฟล์) ไม่ใช่เลขอ้างอิงรายรายการ */
function isTypeCode(rows: string[][], start: number, col: number | undefined): boolean {
  if (col === undefined) return false;
  const vals = new Set<string>();
  let n = 0;
  for (let i = start; i < rows.length; i++) {
    const v = cellAt(rows[i]!, col);
    if (!v) continue;
    if (v.length > 8) return false;
    n++;
    vals.add(v);
  }
  return n >= 30 && vals.size <= Math.max(12, n * 0.02);
}

function matchStdExport(rows: string[][], r: number, h: string[]): FormatMatch | null {
  if (!STD_REQUIRED.every((k) => h.includes(k))) return null;
  const at = (k: string) => {
    const i = h.indexOf(k);
    return i < 0 ? undefined : i;
  };
  const mapping: ColumnMapping = {
    ...baseMapping(r, 'std-export'),
    date: at('txdate'),
    time: at('txtime'),
    description: at('txtype'),
    channel: at('txchannel'),
    deposit: at('deposit'),
    withdrawal: at('withdrawal'),
    balance: at('balance'),
    reference: at('txno'),
    cpFrom: { account: at('fromaccountno'), name: at('fromaccountname'), bank: at('frombankcode') },
    cpTo: { account: at('toaccountno'), name: at('toaccountname'), bank: at('tobankcode') },
    evidence: compactCols({
      ip: at('ipaddress'), phone: at('telephone'), email: at('email'), atmId: at('machinecode'),
      atmBank: at('machineowner'), branch: at('branchcode'), teller: at('empcode'), cheque: at('chequeno'),
    }),
  };

  const first = rows.slice(r + 1).find((row) => row.some(Boolean));
  const bank = bankFromBotCode(cellAt(first ?? [], at('bankcode')));
  const acct = normalizeAccountForBank(cellAt(first ?? [], at('accountno')), bank);
  const owners = new Set<string>();
  const acctCol = at('accountno');
  for (let i = r + 1; i < rows.length; i++) {
    const v = cellAt(rows[i]!, acctCol);
    if (v) owners.add(v);
  }
  const meta: Record<string, string> = {};
  const metaCell = (col: string, label: string) => {
    const v = cellAt(first ?? [], at(col));
    if (!EMPTY_RE.test(v)) meta[label] = v; // "-" = ไม่มีค่า
  };
  metaCell('letterid', 'เลขที่หนังสือขอข้อมูล');
  metaCell('letterdate', 'วันที่หนังสือขอข้อมูล');
  metaCell('checkdate', 'วันที่ธนาคารตรวจค้นข้อมูล (checkdate)');
  // ทีทีบี: txno คือรหัสประเภทรายการ (เช่น 2602 ถอนที่ตู้, 2711 รับโอน) → ต่อท้ายคำอธิบายแทนการเป็นเลขอ้างอิง
  if (isTypeCode(rows, r + 1, at('txno'))) {
    mapping.reference = undefined;
    mapping.extra = [at('txno')!];
  }
  // เบอร์โทร/อีเมลที่เหมือนกันทุกรายการ = ข้อมูลติดต่อที่ผูกกับบัญชี ไม่ใช่หลักฐานรายธุรกรรม → เก็บเป็นข้อมูลบัญชี
  const contacts: [EvidenceKey, string, string][] = [
    ['phone', 'telephone', 'เบอร์โทรศัพท์ (ช่อง telephone — ค่าเดียวกันทุกรายการ)'],
    ['email', 'email', 'อีเมล (ช่อง email — ค่าเดียวกันทุกรายการ)'],
  ];
  for (const [key, col, label] of contacts) {
    const v = constantValue(rows, r + 1, at(col));
    if (v === undefined) continue;
    meta[label] = v.split(/\s*;\s*/).filter(Boolean).join(', ');
    delete mapping.evidence?.[key];
  }
  const notes: string[] = [];
  if (owners.size > 1) {
    notes.push(`ไฟล์นี้มีรายการของ ${owners.size} บัญชี (คอลัมน์ accountno) — นำเข้าเป็นบัญชีเดียวจะปะปนกัน แนะนำแยกไฟล์ต่อบัญชีก่อนนำเข้า`);
  }

  // ออมสิน: txtype มีแค่ "ฝาก"/"ถอน" (ไม่บอกว่าเป็นเงินสดหรือโอน) — ต่อรหัสรายการจากช่อง note ไว้ท้ายคำอธิบาย
  // แล้วจัดประเภทจากโครงสร้างของแถว (มีบัญชีคู่โอนหรือไม่ ตู้ของธนาคารใด) ใน formatKind
  if (bank === 'GSB') {
    const note = at('note');
    if (note !== undefined) mapping.extra = [...(mapping.extra ?? []), note];
    mapping.format = 'gsb-export';
    return {
      id: 'gsb-export',
      label: 'ออมสิน — ไฟล์ส่งออกมาตรฐาน (accountno / txdate / fromaccountno … + รหัสรายการ)',
      mapping,
      owner: {
        bank,
        number: acct?.number,
        name: cellAt(first ?? [], at('accountname')) || undefined,
        meta: Object.keys(meta).length ? meta : undefined,
        notes: notes.length ? notes : undefined,
      },
      score: 100 + h.filter(Boolean).length,
    };
  }
  return {
    id: 'std-export',
    label: `ไฟล์ส่งออกมาตรฐานจากธนาคาร${bank ? ` — ${bankDisplay(bank)}` : ''} (setid / letterid / fromaccountno …)`,
    mapping,
    owner: {
      bank,
      number: acct?.number,
      name: cellAt(first ?? [], at('accountname')) || undefined,
      meta: Object.keys(meta).length ? meta : undefined,
      notes: notes.length ? notes : undefined,
    },
    score: 100 + h.filter(Boolean).length,
  };
}

// ---------------------------------------------------------------------------------------------
// ธ.ก.ส.

const BAAC_REQUIRED = ['วันที่มีผล', 'คำอธิบายรายการ', 'รายละเอียดธุรกรรม', 'คงเหลือ', 'จำนวนเงิน'].map(normalizeHeader);

function matchBaac(rows: string[][], r: number, h: string[]): FormatMatch | null {
  if (!BAAC_REQUIRED.every((k) => h.includes(k))) return null;
  const at = (k: string) => {
    const i = h.indexOf(normalizeHeader(k));
    return i < 0 ? undefined : i;
  };
  const mapping: ColumnMapping = {
    ...baseMapping(r, 'baac-detail'),
    amountMode: 'infer-balance',
    date: at('วันที่มีผล'),
    time: at('เวลา'),
    description: at('คำอธิบายรายการ'),
    extra: [at('รายละเอียดธุรกรรม')].filter(nonEmpty),
    channel: at('ช่องทาง'),
    amount: at('จำนวนเงิน'),
    balance: at('คงเหลือ'),
  };
  const meta = preambleMeta(rows, r);
  return {
    id: 'baac-detail',
    label: 'ธ.ก.ส. — รายการเคลื่อนไหวธุรกรรม (แบบมีรายละเอียด)',
    mapping,
    owner: { bank: 'BAAC', meta: Object.keys(meta).length ? meta : undefined },
    score: 100 + h.filter(Boolean).length,
  };
}

// ---------------------------------------------------------------------------------------------
// กรุงไทย

/** คอลัมน์คู่ "ธนาคาร | เลขบัญชี" ใต้หัวที่ merge — ดูจากเนื้อหาว่าคอลัมน์ไหนเป็นเลขบัญชี */
function bankAccountPair(rows: string[][], start: number, c: number): PartyCols {
  const digitsRatio = (col: number) => {
    let n = 0;
    let d = 0;
    for (let i = start; i < Math.min(rows.length, start + 400); i++) {
      const v = cellAt(rows[i]!, col);
      if (!v) continue;
      n++;
      if (/^[0-9Xx*\-]{6,}$/.test(v)) d++;
    }
    return n ? d / n : 0;
  };
  return digitsRatio(c) > 0.5 && digitsRatio(c + 1) <= 0.5 ? { account: c, bank: c + 1 } : { bank: c, account: c + 1 };
}

function matchKtb(rows: string[][], r: number, h: string[]): FormatMatch | null {
  const has = (needle: string) => h.findIndex((x) => x.includes(normalizeHeader(needle)));
  const exact = (needle: string) => {
    const i = h.indexOf(normalizeHeader(needle));
    return i < 0 ? undefined : i;
  };
  const from = has('บัญชีผู้โอน');
  const to = has('บัญชีผู้รับโอน');
  const machine = has('หมายเลขเครื่อง');
  if (from < 0 || to < 0 || machine < 0) return null;
  const note = has('หมายเหตุ');
  const bankCol = exact('ธนาคาร');
  const loc = has('สถานที่');
  const mapping: ColumnMapping = {
    ...baseMapping(r, 'ktb-statement'),
    amountMode: 'signed',
    directionFromParties: true,
    date: exact('วันที่'),
    time: exact('เวลา'),
    description: exact('รายการ'),
    extra: note >= 0 ? [note] : undefined,
    location: loc >= 0 ? loc : undefined,
    amount: has('จำนวนเงิน') >= 0 ? has('จำนวนเงิน') : undefined,
    cpFrom: bankAccountPair(rows, r + 1, from),
    cpTo: bankAccountPair(rows, r + 1, to),
    evidence: compactCols({ atmId: machine, atmBank: bankCol }),
  };
  // ธนาคารเจ้าของ = ธนาคารที่ปรากฏบ่อยสุดในคอลัมน์ "ธนาคาร" (ช่องทางของเจ้าของบัญชีเองคือส่วนใหญ่)
  const bank = normalizeBank(modeOf(rows, r + 1, bankCol));
  const meta: Record<string, string> = {};
  for (let i = 0; i < r; i++) {
    const line = (rows[i] ?? []).join(' ');
    const branch = line.match(/สาขา\s*(\S+(?:\s\S+)?)\s+ชื่อบัญชี/);
    if (branch) meta['สาขา'] = branch[1]!.trim();
    const pid = line.match(/เลขประจำตัวประชาชน\s*(\d{13})/);
    if (pid) meta['เลขประจำตัวประชาชน'] = pid[1]!;
  }
  return {
    id: 'ktb-statement',
    label: 'กรุงไทย — รายการ (ผู้โอน / ผู้รับโอน)',
    mapping,
    owner: { bank: bank ?? 'KTB', meta: Object.keys(meta).length ? meta : undefined },
    score: 100 + h.filter(Boolean).length,
  };
}

// ---------------------------------------------------------------------------------------------
// เกียรตินาคินภัทร (ตารางจาก PDF ที่ pdfLayouts.ts สร้าง: หัวคอลัมน์ภาษาอังกฤษตามต้นฉบับ)

const KKP_REQUIRED = ['trandate', 'trantype', 'frombank', 'fromaccountno', 'tobank', 'toaccountno', 'transactionamount', 'balance'];

function matchKkp(rows: string[][], r: number, h: string[]): FormatMatch | null {
  if (!KKP_REQUIRED.every((k) => h.includes(k))) return null;
  const at = (k: string) => {
    const i = h.indexOf(k);
    return i < 0 ? undefined : i;
  };
  const mapping: ColumnMapping = {
    ...baseMapping(r, 'kkp-statement'),
    amountMode: 'drcr-column',
    date: at('trandate'),
    time: at('trantime'),
    drcr: at('trantype'),
    amount: at('transactionamount'),
    balance: at('balance'),
    // ไม่มีช่องคำอธิบายรายการ — ใช้ช่องทาง (ONLINE/ATM) เป็นคำอธิบาย และสาขาต่อท้าย
    description: at('channel'),
    channel: at('channel'),
    extra: [at('branch')].filter(nonEmpty),
    location: at('location'),
    cpFrom: { bank: at('frombank'), account: at('fromaccountno'), name: at('fromaccountname') },
    cpTo: { bank: at('tobank'), account: at('toaccountno'), name: at('toaccountname') },
    evidence: compactCols({ branch: at('branch') }),
  };
  // บัญชีเจ้าของ = ฝั่งต้นทางของรายการ Debit และฝั่งปลายทางของรายการ Credit (ที่พบบ่อยที่สุด)
  const counts = new Map<string, { n: number; bank?: string; account: string }>();
  const nos: number[] = [];
  for (let i = r + 1; i < rows.length; i++) {
    const row = rows[i]!;
    const no = cellAt(row, at('no'));
    if (/^\d+$/.test(no)) nos.push(Number(no));
    const type = cellAt(row, mapping.drcr).toLowerCase();
    const side = type.startsWith('debit') ? mapping.cpFrom! : type.startsWith('credit') ? mapping.cpTo! : null;
    const account = side ? cellAt(row, side.account).replace(/\D/g, '') : '';
    if (!account) continue;
    const bank = bankFromCell(cellAt(row, side!.bank));
    const key = `${bank ?? ''}|${account}`;
    const cur = counts.get(key) ?? { n: 0, bank, account };
    cur.n++;
    counts.set(key, cur);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  const meta: Record<string, string> = {};
  let period: string | undefined;
  for (let i = 0; i < r; i++) {
    const line = (rows[i] ?? []).join(' ').replace(/\s+/g, ' ');
    const per = line.match(/(ตั้งแต่วันที่|ระหว่างวันที่)\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*(ถึง|-)\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (per) period = `${per[1]} ${per[2]} ถึง ${per[4]}`;
    const letter = line.match(/\d{1,2}\/\d{1,2}\/\d{4}\s+([ก-๙.]{1,6}\s*\d[\d.]*\/\d+)\s*$/);
    if (letter) meta['เลขที่หนังสือขอข้อมูล'] = letter[1]!.replace(/^([ก-๙.]+)\s*/, '$1 ');
    const type = line.match(/ประเภทบัญชี\s*(.+?)\s*(?:สาขา|$)/);
    if (type?.[1]) meta['ประเภทบัญชี'] = type[1];
    const branch = line.match(/สาขา\s*(.+)$/);
    if (branch?.[1]) meta['สาขา'] = branch[1].trim();
  }
  const notes: string[] = [];
  // ช่อง No. เป็นลำดับรายการของธนาคาร — เลขขาดช่วง = หน้า/แถวที่อ่านไม่ได้หรือไฟล์ไม่ครบ
  const missing: number[] = [];
  for (let k = 1; k < nos.length; k++) for (let n = nos[k - 1]! + 1; n < nos[k]! && missing.length < 50; n++) missing.push(n);
  if (missing.length) {
    notes.push(`ลำดับรายการ (No.) ขาดช่วง ${missing.length}${missing.length >= 50 ? '+' : ''} เลข เช่น ${missing.slice(0, 8).join(', ')} — ตรวจว่าไฟล์ครบทุกหน้า`);
  }
  const ownerBank = top?.bank ?? 'KKP';
  return {
    id: 'kkp-statement',
    label: 'เกียรตินาคินภัทร — รายละเอียดการทำธุรกรรมทางบัญชี (TRAN TYPE / FROM / TO)',
    mapping,
    owner: {
      bank: ownerBank,
      number: top ? normalizeAccountForBank(top.account, ownerBank)?.number : undefined,
      period,
      meta: Object.keys(meta).length ? meta : undefined,
      notes: notes.length ? notes : undefined,
    },
    score: 100 + h.filter(Boolean).length,
  };
}

// ---------------------------------------------------------------------------------------------
// รายการเดินบัญชีแบบต้นทาง/ปลายทาง (กสิกรไทย)

const KBANK_CHANNEL_RE = /k\s*plus|k\s*shop|make\s*by\s*kbank|kbank/i;

function matchFromTo(rows: string[][], r: number, h: string[]): FormatMatch | null {
  // ลองคำค้นตามลำดับความสำคัญ (คำแรกที่เจอในคอลัมน์ใดก็ได้ชนะ) — "รายการ" เป็นส่วนหนึ่งของ "วันที่ทำรายการ" จึงต้องไม่เรียงตามคอลัมน์
  const has = (...needles: string[]) => {
    for (const n of needles.map(normalizeHeader)) {
      const i = h.findIndex((x) => x && x.includes(n));
      if (i >= 0) return i;
    }
    return undefined;
  };
  const fromAcc = has('หมายเลขบัญชีต้นทาง', 'เลขที่บัญชีต้นทาง', 'เลขบัญชีต้นทาง');
  const toAcc = has('หมายเลขบัญชีปลายทาง', 'เลขที่บัญชีปลายทาง', 'เลขบัญชีปลายทาง');
  const withdrawal = has('ถอนเงิน', 'ถอน');
  const deposit = has('ฝากเงิน', 'ฝาก');
  const date = has('วันที่ทำรายการ', 'วันที่');
  if ([fromAcc, toAcc, withdrawal, deposit, date].some((v) => v === undefined)) return null;
  const channel = has('ช่องทาง');
  const mapping: ColumnMapping = {
    ...baseMapping(r, 'from-to-statement'),
    date,
    time: has('เวลาที่ทำรายการ', 'เวลา'),
    description: has('ประเภทรายการ', 'รายการ'),
    channel,
    withdrawal,
    deposit,
    balance: has('ยอดเงินคงเหลือ', 'คงเหลือ'),
    location: has('atm/cdm location', 'location'),
    cpFrom: { bank: has('ชื่อธนาคารต้นทาง', 'ธนาคารต้นทาง'), account: fromAcc, name: has('ชื่อบัญชีต้นทาง') },
    cpTo: { bank: has('ชื่อธนาคารปลายทาง', 'ธนาคารปลายทาง'), account: toAcc, name: has('ชื่อบัญชีปลายทาง') },
    evidence: compactCols({
      card: has('หมายเลขบัตร'), atmId: has('หมายเลขตู้'), atmBank: has('ธนาคารเจ้าของตู้'), teller: has('tellerid'),
      branch: has('รหัสสาขา'), cheque: has('เลขที่เช็ค'), ip: has('ipaddress'), lat: has('latitude'), lng: has('longitude'),
    }),
  };
  // ธนาคารเจ้าของ: บอกได้เฉพาะเมื่อช่องทางเป็นของธนาคารนั้นชัดเจน (เช่น K PLUS) — ไม่เช่นนั้นให้ผู้ใช้เลือกเอง
  let kbankHits = 0;
  for (let i = r + 1; i < Math.min(rows.length, r + 400); i++) if (KBANK_CHANNEL_RE.test(cellAt(rows[i]!, channel))) kbankHits++;
  const bank = kbankHits >= 3 || h.some((x) => x.startsWith('tellerid')) ? 'KBANK' : undefined;
  const meta: Record<string, string> = {};
  for (let i = 0; i < r; i++) {
    const m = (rows[i] ?? []).join(' ').match(/รายการเดินบัญชี\s*(.+)$/);
    if (m && !/ของหมายเลข/.test(m[1]!)) meta['ประเภทบัญชี'] = m[1]!.trim();
  }
  return {
    id: 'from-to-statement',
    label: `${bank ? 'กสิกรไทย' : 'รายการเดินบัญชี'} — แยกต้นทาง/ปลายทาง + ถอน/ฝาก`,
    mapping,
    owner: { bank, meta: Object.keys(meta).length ? meta : undefined },
    score: 100 + h.filter(Boolean).length,
  };
}

// ---------------------------------------------------------------------------------------------

export function detectFormat(table: RawTable): FormatMatch | null {
  const rows = table.rows;
  for (let r = 0; r < Math.min(rows.length, SCAN_ROWS); r++) {
    const h = rows[r]!.map(normalizeHeader);
    if (h.filter(Boolean).length < 4) continue;
    const m = matchStdExport(rows, r, h) ?? matchBaac(rows, r, h) ?? matchKtb(rows, r, h) ?? matchKkp(rows, r, h) ?? matchFromTo(rows, r, h);
    if (m) return m;
  }
  return null;
}

/** ข้อมูลของแถวที่ใช้จัดประเภทตามรูปแบบไฟล์ */
export interface KindInput {
  description: string;
  direction: 'in' | 'out';
  /** มีเลขบัญชีคู่โอนฝั่งตรงข้ามเจ้าของ (ขาเข้า = ต้นทาง, ขาออก = ปลายทาง) */
  hasCpAccount: boolean;
  extra?: TxnExtra;
  /** ชื่อคู่โอน (ถ้ามี) */
  cpName?: string;
  channel?: string;
  /** เวลารายการ (ms) */
  ts?: number;
}

/** ประเภทรายการที่ธนาคารระบุเป็นรหัสตายตัว ซึ่ง regex ทั่วไปจัดผิด */
export function formatKind(format: FormatId | undefined, k: KindInput): TxnKind | undefined {
  // ไฟล์ส่งออกมาตรฐาน: "อื่นๆ" = ค่าธรรมเนียม/รายการระบบ ไม่ใช่การถอนเงินสด แม้ผ่านช่องทาง ATM
  if (format === 'std-export' && /^อื่น/.test(k.description.trim())) return 'other';
  if (format === 'gsb-export') return gsbKind(k);
  if (format === 'kkp-statement') return kkpKind(k);
  return undefined;
}

/**
 * ออมสิน: จัดประเภทจากโครงสร้างของแถวเป็นหลัก ใช้รหัสรายการเฉพาะที่ความหมายชัดจากข้อมูล
 *  - IIPS ขาเข้า (ในไฟล์ตัวอย่างเป็นยอดหลักสิบบาท ลงวันที่ 30 มิ.ย./31 ธ.ค.) = ดอกเบี้ย · รหัสลงท้าย FE ขาออก (เช่น MASFE 10 บาท คู่กับการกดเงินตู้ต่างธนาคาร) = ค่าธรรมเนียม
 *  - มีเลขบัญชีคู่โอน = โอนเงิน
 *  - ไม่มีคู่โอนแต่มีธนาคารเจ้าของตู้ (เช่น MASWC กดเงิน, ATSDC ฝากเงินที่ตู้) = เงินสด
 *  - ไม่มีคู่โอนและไม่มีรหัสเครื่อง (ระบบ BATCH เช่น CBOFFSW) = ขาออกเป็นการชำระเงินที่ไม่ระบุบัญชีปลายทาง, ขาเข้าเป็นรายการอื่น
 *  - ที่เหลือ (เช่น ฝากที่เคาน์เตอร์สาขา) ใช้การจัดประเภททั่วไป
 */
function gsbKind(k: KindInput): TxnKind | undefined {
  const code = k.description.match(/\b([A-Z]{3,10})\s*$/)?.[1] ?? '';
  if (/FE$/.test(code) && k.direction === 'out') return 'fee';
  if (code === 'IIPS' && k.direction === 'in') return 'interest';
  if (k.hasCpAccount) return 'transfer';
  if (k.extra?.atmBank) return k.direction === 'out' ? 'cash_withdrawal' : 'cash_deposit';
  if (!k.extra?.atmId) return k.direction === 'out' ? 'payment' : 'other';
  return undefined;
}

/** ชื่อบัญชีปลายทางที่เป็นบัญชีสินเชื่อของธนาคาร (เช่น "KKP BANK HIRE PURCHASE/PLOAN/HOUSING/SME/POLICY") */
const LOAN_NAME_RE = /hire\s*purchase|\bploan\b|\bloan\b|housing|สินเชื่อ|เช่าซื้อ/i;

/**
 * เกียรตินาคินภัทร: ไม่มีช่องคำอธิบายรายการ จึงจัดประเภทจากช่องทางและฝั่งคู่โอน
 *  - ช่องทาง ATM/CDM = เงินสด
 *  - มีคู่โอน = โอนเงิน ยกเว้นขาออกไปบัญชีสินเชื่อของธนาคาร = ชำระเงิน (ผ่อนสินเชื่อ)
 *  - ขาเข้าไม่มีคู่โอน ลงวันที่ 30 มิ.ย. หรือ 31 ธ.ค. = ดอกเบี้ยเงินฝาก (ธนาคารจ่ายปีละสองครั้ง) ที่เหลือเป็นรายการอื่น
 *  - ขาออกไม่มีคู่โอน = ชำระเงินที่ไม่ระบุบัญชีปลายทาง
 */
function kkpKind(k: KindInput): TxnKind {
  if (/\b(atm|cdm|adm)\b/i.test(k.channel ?? '')) return k.direction === 'out' ? 'cash_withdrawal' : 'cash_deposit';
  if (k.hasCpAccount || k.cpName) {
    return k.direction === 'out' && LOAN_NAME_RE.test(k.cpName ?? '') ? 'payment' : 'transfer';
  }
  if (k.direction === 'out') return 'payment';
  if (k.ts !== undefined) {
    const d = new Date(k.ts); // เวลาในแอปเก็บแบบ wall-clock ใน UTC
    const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    if (md === 630 || md === 1231) return 'interest';
  }
  return 'other';
}

/** ค่าในช่องรหัสเครื่องที่เป็นชื่อระบบ ไม่ใช่รหัสตู้/เครื่องจริง (เช่น ออมสินใส่ "BATCH" หรือ "tomcat JDBC driver") */
export const MACHINE_PLACEHOLDER_RE = /^(batch|tomcat jdbc driver|jdbc|system|null|n\/a|none|-+)$/i;

/**
 * ไฟล์ส่งออกบางไฟล์ (พบในออมสิน) มีหลักวินาทีซ้ำกับหลักนาทีทุกแถว เช่น 10:57:57, 13:50:50 — วินาทีจึงใช้ไม่ได้
 * ตรวจจากช่องเวลาที่มีวินาที ≥ 20 แถว และซ้ำ ≥ 95% (ข้อมูลจริงจะซ้ำโดยบังเอิญราว 1 ใน 60)
 */
export function secondsEchoMinutes(rows: string[][], start: number, timeCol: number | undefined): boolean {
  if (timeCol === undefined) return false;
  let n = 0;
  let echo = 0;
  for (let r = start; r < rows.length; r++) {
    const m = cellAt(rows[r]!, timeCol).match(/^\d{1,2}[:.](\d{2})[:.](\d{2})$/);
    if (!m) continue;
    n++;
    if (m[1] === m[2]) echo++;
  }
  return n >= 20 && echo / n >= 0.95;
}

/** กรุงไทย: ช่อง "รายการ" ระบุทิศทางของฝาก/ถอน/ชำระ ตรง ๆ (ไม่ใช่การเดาจากข้อความอิสระ) */
export function formatDirection(format: FormatId | undefined, description: string): 'in' | 'out' | null {
  if (format !== 'ktb-statement') return null;
  const d = description.trim();
  if (/^ฝาก/.test(d)) return 'in';
  if (/^(ถอน|ชำระ)/.test(d)) return 'out';
  return null;
}
