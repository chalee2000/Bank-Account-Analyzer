// ตารางจาก PDF ที่รู้จัก "ผังหน้า" — วางข้อความลงคอลัมน์ตามตำแหน่งหัวคอลัมน์ แทนการหาช่องว่างแนวตั้งแบบทั่วไปใน tableFromItems
// ใช้กับรูปแบบที่วิธีทั่วไปอ่านไม่ได้: หัวตารางแตกเป็นหลายบรรทัด และชื่อที่ยาวเกินช่องถูกแบ่งไปไว้เหนือ/ใต้แถวของรายการ
//
// เกียรตินาคินภัทร (KKP) "รายละเอียดการทำธุรกรรมทางบัญชี" — หัวตาราง 3 บรรทัด:
//   No. | TRAN DATE | TRAN TIME | TRAN TYPE (Credit/Debit) | FROM (ต้นทาง): BANK · ACCOUNT NO · ACCOUNT NAME |
//   TO (ปลายทาง): BANK · ACCOUNT NO · ACCOUNT NAME | TRANSACTION AMOUNT | BALANCE | TRANS CHANNEL: CHANNEL · BRANCH · LOCATION
// ชื่อยาว (เช่น ชื่อบัญชีสินเชื่อของธนาคาร) อยู่เป็นบรรทัดย่อยห่างจากแถวไม่ถึงครึ่งบรรทัด — ผูกกลับเข้าแถวที่ใกล้ที่สุด
// ฟังก์ชัน pure ทดสอบได้ใน Node

import type { TextItem } from './tableFromItems';
import type { RawTable } from './types';

/** หัวคอลัมน์ของตารางที่สร้างให้ (formats.ts ตรวจรูปแบบจากชื่อเหล่านี้) */
export const KKP_COLUMNS = [
  'No.', 'TRAN DATE', 'TRAN TIME', 'TRAN TYPE',
  'FROM BANK', 'FROM ACCOUNT NO', 'FROM ACCOUNT NAME',
  'TO BANK', 'TO ACCOUNT NO', 'TO ACCOUNT NAME',
  'TRANSACTION AMOUNT', 'BALANCE', 'CHANNEL', 'BRANCH', 'LOCATION',
] as const;
const C = Object.fromEntries(KKP_COLUMNS.map((k, i) => [k, i])) as Record<(typeof KKP_COLUMNS)[number], number>;

export interface KnownLayoutResult {
  table: RawTable;
  /** ชื่อผังที่ใช้อ่าน (แสดงให้ผู้ใช้เห็น) */
  label: string;
}

interface Phrase {
  text: string;
  x0: number;
  x1: number;
  y: number;
  h: number;
}

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

const DATE_RE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
const MONEY_RE = /^-?[\d,]+\.\d{2}-?$/;
const BANK_CODE_RE = /^[A-Z][A-Z0-9]{1,7}$/;
const ACCOUNT_RE = /^[\dXx*][\dXx*\- ]{4,}[\dXx*]$/;
const FOOTER_RE = /^(page|หน้า(ที่)?)\s*\d+\s*(of|\/|จาก)\s*\d+$/i;

/** รวม item ที่อยู่บรรทัดเดียวกันและติดกัน (ห่างไม่ถึงครึ่งความสูงตัวอักษร) เป็นวลี — ใช้หาหัวคอลัมน์ */
function phrasesOf(items: TextItem[]): Phrase[] {
  const its = items.filter((i) => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextItem[][] = [];
  for (const it of its) {
    const cur = lines[lines.length - 1];
    if (cur && Math.abs(cur[0]!.y - it.y) <= Math.max(0.6, it.h * 0.2)) cur.push(it);
    else lines.push([it]);
  }
  const out: Phrase[] = [];
  for (const l of lines) {
    l.sort((a, b) => a.x - b.x);
    let cur: Phrase | null = null;
    for (const it of l) {
      const s = it.str.trim();
      if (cur && it.x - cur.x1 <= Math.max(1, it.h * 0.5)) {
        cur.text += ' ' + s;
        cur.x1 = Math.max(cur.x1, it.x + it.w);
      } else {
        cur = { text: s, x0: it.x, x1: it.x + it.w, y: it.y, h: it.h };
        out.push(cur);
      }
    }
  }
  for (const p of out) p.text = p.text.replace(/\s+/g, ' ').toUpperCase();
  return out;
}

/** ตำแหน่งหัวคอลัมน์ของ KKP ในหน้าหนึ่ง */
interface KkpGeometry {
  /** ขอบล่างของหัวตาราง */
  bottom: number;
  top: number;
  date: Phrase;
  time?: Phrase;
  type: Phrase;
  bank: [Phrase, Phrase];
  acct: [Phrase, Phrase];
  name: [Phrase | undefined, Phrase | undefined];
  amount: Phrase;
  balance: Phrase;
  channel?: Phrase;
  branch?: Phrase;
  location?: Phrase;
}

function findKkpHeader(phrases: Phrase[]): KkpGeometry | null {
  for (const date of phrases.filter((p) => /^TRAN ?DATE$/.test(p.text))) {
    // บรรทัดหัวตาราง = บรรทัดที่ต่อเนื่องกับบรรทัด TRAN DATE (ห่างกันไม่เกิน 1.2 เท่าความสูงตัวอักษร) — ไม่รวมหัวเอกสาร/แถวรายการ
    const lineYs = [...new Set(phrases.map((p) => p.y))].sort((a, b) => a - b);
    let lo = date.y;
    let hi = date.y;
    for (const y of [...lineYs].filter((v) => v < date.y).reverse()) if (lo - y <= date.h * 1.2) lo = y; else break;
    for (const y of lineYs.filter((v) => v > date.y)) if (y - hi <= date.h * 1.2) hi = y; else break;
    const band = phrases.filter((p) => p.y >= lo && p.y <= hi);
    const all = (re: RegExp) => band.filter((p) => re.test(p.text)).sort((a, b) => a.x0 - b.x0);
    const one = (re: RegExp) => all(re)[0];
    const type = one(/^(TRAN )?TYPE$/);
    const banks = all(/^BANK$/);
    const accts = all(/^ACCOUNT (NO\.?|NUMBER)$/);
    const names = all(/^ACCOUNT NAME$/);
    const amount = one(/^(TRANSACTION )?AMOUNT$/);
    const balance = one(/^BALANCE$/);
    if (!type || banks.length !== 2 || accts.length !== 2 || !amount || !balance) continue;
    // ฝั่งต้นทางต้องอยู่ซ้ายของฝั่งปลายทาง และเรียง ธนาคาร → เลขบัญชี ในแต่ละฝั่ง
    if (!(banks[0]!.x0 < accts[0]!.x0 && accts[0]!.x0 < banks[1]!.x0 && banks[1]!.x0 < accts[1]!.x0 && accts[1]!.x0 < amount.x0)) continue;
    const nameFor = (k: 0 | 1) => names.find((n) => n.x0 > accts[k]!.x0 && n.x0 < (k === 0 ? banks[1]!.x0 : amount.x0));
    return {
      top: Math.min(...band.map((p) => p.y - p.h / 2)),
      bottom: Math.max(...band.map((p) => p.y + p.h / 2)),
      date,
      time: one(/^(TRAN )?TIME$/),
      type,
      bank: [banks[0]!, banks[1]!],
      acct: [accts[0]!, accts[1]!],
      name: [nameFor(0), nameFor(1)],
      amount,
      balance,
      channel: one(/^CHANNEL$/),
      branch: one(/^BRANCH$/),
      location: one(/^LOCATION$/),
    };
  }
  return null;
}

/** ขอบเขตคอลัมน์ (แนวนอน) ที่คำนวณจากหัวคอลัมน์ */
function boundsOf(g: KkpGeometry) {
  const mid = (a: number, b: number) => (a + b) / 2;
  const fromStart = mid(g.type.x1, g.bank[0].x0);
  const pad = g.bank[0].x0 - fromStart;
  const chan = g.channel ? g.channel.x0 - 3 : Infinity;
  return {
    date: g.date.x0 - 3,
    time: g.time ? mid(g.date.x1, g.time.x0) : g.date.x1 + 3,
    type: g.time ? mid(g.time.x1, g.type.x0) : g.type.x0 - 3,
    from: fromStart,
    to: g.bank[1].x0 - pad,
    /** เลขบัญชีต้องเริ่มก่อนหัว ACCOUNT NAME ของฝั่งนั้น; ตัวย่อธนาคารต้องเริ่มก่อนหัว ACCOUNT NO */
    acctBefore: [g.name[0]?.x0 ?? g.bank[1].x0, g.name[1]?.x0 ?? g.amount.x0] as const,
    bankBefore: [g.acct[0].x0, g.acct[1].x0] as const,
    /** ตัวเลขเงินชิดขวา จึงเริ่มก่อนหัว AMOUNT ได้ — ใช้กึ่งกลางของตัวเลขเทียบกับระยะสองเท่าของความกว้างหัว */
    money: g.amount.x0 - 2 * (g.amount.x1 - g.amount.x0),
    /** จำนวนเงินชิดขวาใต้หัว AMOUNT, ยอดคงเหลือชิดขวาใต้หัว BALANCE — แบ่งที่กึ่งกลางช่องว่างระหว่างหัวทั้งสอง */
    balance: mid(g.amount.x1, g.balance.x0),
    chan,
    branch: g.branch ? g.branch.x0 - 3 : Infinity,
    location: g.location ? g.location.x0 - 3 : Infinity,
  };
}
type Bounds = ReturnType<typeof boundsOf>;

/** ต่อข้อความในช่องเดียวกัน: ตามบรรทัด (บน → ล่าง) แล้วตามแนวนอน — เว้นวรรคเมื่อห่างเกิน 15% ของความสูงตัวอักษร (ช่องว่างระหว่างคำนำหน้า ชื่อ สกุล) */
function joinCell(items: TextItem[]): string {
  const its = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextItem[][] = [];
  for (const it of its) {
    const cur = lines[lines.length - 1];
    if (cur && Math.abs(cur[0]!.y - it.y) <= Math.max(0.6, it.h * 0.2)) cur.push(it);
    else lines.push([it]);
  }
  return lines
    .map((l) => {
      l.sort((a, b) => a.x - b.x);
      let out = '';
      let prevEnd: number | null = null;
      for (const it of l) {
        if (prevEnd !== null && it.x - prevEnd > it.h * 0.15) out += ' ';
        out += it.str.trim();
        prevEnd = it.x + it.w;
      }
      return out;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** ฝั่งหนึ่งของรายการ: ตัวย่อธนาคาร → เลขบัญชี → ชื่อ (รวมบรรทัดย่อยที่ขึ้นบรรทัดใหม่) */
function splitParty(main: TextItem[], wraps: TextItem[], side: 0 | 1, b: Bounds): [string, string, string] {
  const its = [...main].sort((x, y) => x.x - y.x);
  let bank = '';
  let acct = '';
  const name: TextItem[] = [...wraps];
  for (const it of its) {
    const s = it.str.trim();
    if (!bank && !acct && it.x < b.bankBefore[side] && BANK_CODE_RE.test(s)) bank = s;
    else if (!acct && it.x < b.acctBefore[side] && ACCOUNT_RE.test(s) && (s.match(/\d/g) ?? []).length >= 4) acct = s.replace(/\s+/g, '');
    else name.push(it);
  }
  return [bank, acct, joinCell(name)];
}

/** เกียรตินาคินภัทร — คืน null ถ้าไม่พบหัวตารางของรูปแบบนี้ */
function readKkp(items: TextItem[], fileType: RawTable['fileType']): KnownLayoutResult | null {
  const byPage = new Map<number, TextItem[]>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const a = byPage.get(it.page) ?? [];
    a.push(it);
    byPage.set(it.page, a);
  }
  const pages = [...byPage.keys()].sort((a, b) => a - b);
  let geom: KkpGeometry | null = null;
  let firstHeaderPage = -1;
  const perPage: { page: number; g: KkpGeometry; items: TextItem[]; bottom: number }[] = [];
  const preamble: TextItem[] = [];
  for (const page of pages) {
    const its = byPage.get(page)!;
    const g = findKkpHeader(phrasesOf(its));
    if (g) {
      geom = g;
      if (firstHeaderPage < 0) {
        firstHeaderPage = page;
        preamble.push(...its.filter((i) => i.y < g.top - 0.5));
      }
    }
    // หน้าที่ไม่มีหัวตาราง (ตารางต่อจากหน้าก่อน) ใช้ตำแหน่งคอลัมน์ของหน้าก่อน; หัวเอกสารที่พิมพ์ซ้ำทุกหน้า (เหนือหัวตาราง) ไม่ใช่รายการ
    if (geom) perPage.push({ page, g: geom, items: its, bottom: g ? g.bottom : -Infinity });
  }
  if (!geom || firstHeaderPage < 0) return null;

  const hasConf = items.some((i) => i.conf !== undefined);
  const rows: string[][] = [];
  const conf: number[][] = [];
  const medH = median(items.map((i) => i.h).filter((h) => h > 0)) || 6;

  // หัวเอกสาร (หน้าแรก) → แถวละหนึ่งเซลล์ ให้ตรวจเลขบัญชี/ชื่อ/ช่วงเวลาได้
  const preLines: TextItem[][] = [];
  for (const it of preamble.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const cur = preLines[preLines.length - 1];
    if (cur && Math.abs(cur[0]!.y - it.y) <= Math.max(1, it.h * 0.3)) cur.push(it);
    else preLines.push([it]);
  }
  for (const l of preLines) {
    rows.push([joinCell(l)]);
    conf.push([Math.min(...l.map((i) => i.conf ?? 100))]);
  }
  rows.push([...KKP_COLUMNS]);
  conf.push(KKP_COLUMNS.map(() => 100));

  // ระยะห่างระหว่างแถวรายการ (ใช้ตัดสินว่าข้อความบรรทัดย่อยเป็นของแถวใด)
  const anchorYs: number[] = [];
  const pageAnchors = perPage.map(({ g, items: its, bottom }) => {
    const b = boundsOf(g);
    const anchors = its
      .filter((i) => i.y > bottom && DATE_RE.test(i.str.trim()) && i.x + i.w / 2 >= b.date && i.x + i.w / 2 < b.time)
      .sort((a, c) => a.y - c.y);
    anchors.forEach((a, k) => { if (k) anchorYs.push(a.y - anchors[k - 1]!.y); });
    return anchors;
  });
  const pitch = median(anchorYs) || medH * 2;

  const orphans: string[] = [];
  perPage.forEach(({ g, items: its, bottom }, pi) => {
    const b = boundsOf(g);
    const anchors = pageAnchors[pi]!;
    const main: TextItem[][] = anchors.map(() => []);
    const wrap: TextItem[][] = anchors.map(() => []);
    const loose: TextItem[] = [];
    for (const it of its) {
      if (it.y <= bottom) continue;
      let best = -1;
      let bd = Infinity;
      anchors.forEach((a, k) => {
        const d = Math.abs(a.y - it.y);
        if (d < bd) { bd = d; best = k; }
      });
      if (best >= 0 && bd <= Math.max(0.8, it.h * 0.3)) main[best]!.push(it);
      else if (best >= 0 && bd <= pitch * 0.75) wrap[best]!.push(it);
      else loose.push(it);
    }
    // ข้อความที่ไม่ใช่ของแถวใด: เลขหน้าทิ้งได้ ที่เหลือแจ้งผู้ใช้
    for (const l of phrasesOf(loose)) if (!FOOTER_RE.test(l.text)) orphans.push(l.text);

    anchors.forEach((_, k) => {
      const cells: TextItem[][] = KKP_COLUMNS.map(() => []);
      // ฝั่งต้นทาง/ปลายทาง: ข้อความบนแถว และข้อความบรรทัดย่อย (ชื่อที่ขึ้นบรรทัดใหม่)
      const party = { main: [[], []] as [TextItem[], TextItem[]], wrap: [[], []] as [TextItem[], TextItem[]] };
      const place = (it: TextItem, isWrap: boolean) => {
        const c = it.x + it.w / 2;
        const s = it.str.trim();
        if (c < b.date) cells[C['No.']]!.push(it);
        else if (c < b.time) cells[C['TRAN DATE']]!.push(it);
        else if (c < b.type) cells[C['TRAN TIME']]!.push(it);
        else if (it.x < b.from) cells[C['TRAN TYPE']]!.push(it);
        else if (it.x < b.to) party[isWrap ? 'wrap' : 'main'][0].push(it);
        else if (it.x < b.chan && MONEY_RE.test(s) && c >= b.money) cells[c < b.balance ? C['TRANSACTION AMOUNT'] : C.BALANCE]!.push(it);
        else if (it.x < b.chan) party[isWrap ? 'wrap' : 'main'][1].push(it);
        else if (it.x < b.branch) cells[C.CHANNEL]!.push(it);
        else if (it.x < b.location) cells[C.BRANCH]!.push(it);
        else cells[C.LOCATION]!.push(it);
      };
      for (const it of main[k]!) place(it, false);
      for (const it of wrap[k]!) place(it, true);
      const row = cells.map(joinCell);
      const used: TextItem[][] = [...cells];
      ([0, 1] as const).forEach((side) => {
        const [bank, acct, name] = splitParty(party.main[side], party.wrap[side], side, b);
        const base = side === 0 ? C['FROM BANK'] : C['TO BANK'];
        row[base] = bank;
        row[base + 1] = acct;
        row[base + 2] = name;
        used[base] = used[base + 1] = used[base + 2] = [...party.main[side], ...party.wrap[side]];
      });
      rows.push(row);
      conf.push(used.map((c) => (c.length ? Math.min(...c.map((i) => i.conf ?? 100)) : 100)));
    });
  });

  const notes = [`อ่านตามผังหน้าของเกียรตินาคินภัทร (หัวตาราง 3 บรรทัด) — ${rows.length - preLines.length - 1} แถวรายการ`];
  if (orphans.length) {
    notes.push(`ข้อความในตาราง ${orphans.length} บรรทัดไม่อยู่ในแถวรายการใด (ไม่นำเข้า): ${orphans.slice(0, 3).join(' / ').slice(0, 160)}`);
  }
  return {
    table: { fileType, rows, confidence: hasConf ? conf : undefined, pages: pages.length, notes },
    label: 'เกียรตินาคินภัทร (KKP)',
  };
}

/** ลองอ่านตามผังหน้าที่รู้จัก — null = ไม่ตรงผังใด ให้ใช้ tableFromItems แบบทั่วไป */
export function tableFromKnownLayout(items: TextItem[], fileType: RawTable['fileType']): KnownLayoutResult | null {
  return readKkp(items, fileType);
}
