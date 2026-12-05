// ทดสอบการอ่าน statement ตามรูปแบบจริงของ กสิกรไทย / ไฟล์ส่งออกมาตรฐาน (SCB) / ออมสิน / ธ.ก.ส. / กรุงไทย
// ใช้ไฟล์สังเคราะห์ที่จำลองโครงสร้างและความแปลกของไฟล์จริง (ดู tests/helpers/bankSamples.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readStatementFile } from '../../src/ingest';
import { inspectTable, pickBestTable } from '../../src/ingest/detectColumns';
import { parseRows } from '../../src/ingest/parseRows';
import { parseBaacDetails } from '../../src/ingest/details';
import { consolidate } from '../../src/ingest/consolidate';
import { bankFromBotCode, bankFromCell, normalizeAccountForBank, normalizeBank } from '../../src/core/normalize';
import { DEFAULT_SETTINGS } from '../../src/core/types';
import {
  baacLikeFile, gsbLikeFile, gsbOps, kbankLikeFile, ktbLikeFile, stdExportLikeFile, stdOps, TTB_OWNER_NAME, TTB_OWNER_NO, ttbLikeFile, ttbOps,
} from '../helpers/bankSamples';
import { KKP_OWNER_NAME, KKP_OWNER_NO, kkpItems, kkpOps } from '../helpers/kkpSample';
import { KKP_COLUMNS, tableFromKnownLayout } from '../../src/ingest/pdfLayouts';
import type { TextItem } from '../../src/ingest/tableFromItems';

async function run(file: File, password?: string) {
  const res = await readStatementFile(file, { password });
  const idx = pickBestTable(res.tables);
  const table = res.tables[idx]!;
  const { mapping, owner } = inspectTable(table);
  return { res, idx, table, mapping, owner, parsed: parseRows(table, mapping, 'f_test') };
}

describe('กสิกรไทย (ต้นทาง/ปลายทาง + ถอน/ฝาก)', () => {
  it('ตรวจรูปแบบ เจ้าของบัญชี และอ่านทุกแถวถูกทิศ', async () => {
    const { mapping, owner, parsed } = await run(await kbankLikeFile());
    expect(mapping.format).toBe('from-to-statement');
    expect(owner).toMatchObject({ bank: 'KBANK', number: '1112333334', name: 'นาย ทดสอบ ระบบ' });
    expect(owner.meta?.['ประเภทบัญชี']).toBe('เงินฝากออมทรัพย์');
    expect(owner.period).toContain('01/01/2568');

    // แถว "เปิดบัญชี" ยอด 0 ถูกข้ามพร้อมเหตุผลที่ชัด ไม่นับเป็นข้อผิดพลาด
    expect(parsed.stats.skipped).toHaveLength(1);
    expect(parsed.stats.skipped[0]!.reason).toContain('0 บาท');
    expect(parsed.rows.map((r) => [r.direction, r.amount, r.kind])).toEqual([
      ['in', 2000, 'cash_deposit'], ['in', 150, 'transfer'], ['in', 60, 'transfer'],
      ['out', 700, 'transfer'], ['out', 300, 'cash_withdrawal'], ['in', 0.75, 'interest'],
    ]);
    expect(parsed.rows.every((r) => r.directionSource === 'column')).toBe(true);
    expect(parsed.stats.balanceMismatches).toBe(0);
    expect(parsed.stats.balanceChecked).toBe(6);
  });

  it('คู่บัญชี: ขาเข้าใช้ฝั่งต้นทาง ขาออกใช้ฝั่งปลายทาง (ธนาคารจากชื่อ)', async () => {
    const { parsed } = await run(await kbankLikeFile());
    const [, inSCB, qr, outBBL] = parsed.rows;
    expect(inSCB!.cp).toMatchObject({ bank: 'SCB', number: '5099988877', name: 'นางสาว สมหญิง ตัวอย่าง', inferred: false });
    expect(qr!.cp.number).toBeUndefined(); // QR ร้านค้า ไม่มีข้อมูลผู้จ่าย
    expect(outBBL!.cp).toMatchObject({ bank: 'BBL', number: '7011122233', inferred: false });
  });

  it('เก็บหลักฐานเสริม (IP พิกัด รหัสตู้) และตัดพิกัด 0,0 ทิ้ง', async () => {
    const { parsed } = await run(await kbankLikeFile());
    const out = parsed.rows[3]!;
    expect(out.extra).toMatchObject({ ip: '203.0.113.17', lat: '13.75000000', lng: '100.50000000', teller: 'T0000004', branch: '0004' });
    const atm = parsed.rows[4]!;
    expect(atm.extra).toMatchObject({ atmId: 'T0000042', atmBank: 'กสิกรไทย' });
    expect(atm.extra?.lat).toBeUndefined();
  });
});

describe('ไฟล์ส่งออกมาตรฐาน (SCB)', () => {
  it('เลือกชีตข้อมูล ไม่ใช่ชีตข้อความดิบที่ตัวอักษรเพี้ยน', async () => {
    const { res, idx, mapping, owner } = await run(await stdExportLikeFile());
    expect(res.tables).toHaveLength(2);
    expect(idx).toBe(0);
    expect(mapping.format).toBe('std-export');
    expect(owner).toMatchObject({ bank: 'SCB', number: '4012345678', name: 'นางสาว ทดสอบ ตัวอย่าง' });
    expect(owner.meta?.['เลขที่หนังสือขอข้อมูล']).toBe('10001');
  });

  it('เติม 0 นำหน้าเลขบัญชีที่ Excel ตัด และรู้ธนาคารจากรหัสตัวเลข', async () => {
    const { parsed } = await run(await stdExportLikeFile());
    const inbound = parsed.rows.find((r) => r.direction === 'in' && r.kind === 'transfer')!;
    expect(inbound.cp).toMatchObject({ bank: 'GSB', number: '020123456789' }); // 20123456789 (11 หลัก) → 12 หลักของออมสิน
    const outbound = parsed.rows.find((r) => r.direction === 'out' && r.kind === 'transfer')!;
    expect(outbound.cp).toMatchObject({ bank: 'SCB', number: '5111222333', name: 'นาย ปลายทาง ตัวอย่าง' });
    expect(parsed.stats.notes.join(' ')).toContain('เติมเลข 0 นำหน้า');
  });

  it('จัดประเภทรายการ: ถอน/ฝากเงินสด และ "อื่นๆ" ไม่นับเป็นถอนเงินสด', async () => {
    const { parsed } = await run(await stdExportLikeFile());
    const ops = stdOps();
    const count = (k: string) => ops.filter((o) => o.kind === k).length;
    expect(parsed.rows).toHaveLength(ops.length);
    expect(parsed.rows.filter((r) => r.kind === 'cash_withdrawal')).toHaveLength(count('atm'));
    expect(parsed.rows.filter((r) => r.kind === 'cash_deposit')).toHaveLength(count('dep'));
    expect(parsed.rows.filter((r) => r.kind === 'other')).toHaveLength(count('fee'));
    expect(parsed.rows.find((r) => r.kind === 'cash_withdrawal')!.extra).toMatchObject({ atmId: 'M0001', atmBank: 'กสิกรไทย' });
    expect(parsed.rows.find((r) => r.direction === 'out' && r.kind === 'transfer')!.extra?.ip).toBe('203.0.113.45');
  });

  it('ยอดปัดบาทเต็ม: ไม่ฟ้องยอดคงเหลือไม่ต่อเนื่องเมื่อคลาดไม่เกิน 0.50 และแจ้งเป็นหมายเหตุ', async () => {
    const { parsed } = await run(await stdExportLikeFile());
    expect(parsed.stats.balanceChecked).toBeGreaterThan(50);
    expect(parsed.stats.balanceMismatches).toBe(0);
    expect(parsed.stats.notes.join(' ')).toContain('บาทเต็ม');
  });

  it('แถวสลับลำดับในไฟล์: จัดเรียงตามเวลาแล้วยอดคงเหลือต้องต่อเนื่อง', async () => {
    const { parsed } = await run(await stdExportLikeFile({ shuffle: true }));
    const ts = parsed.rows.map((r) => r.ts);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(parsed.stats.balanceMismatches).toBe(0);
  });

  it('ยอดที่ไม่ปัด (มีเศษสตางค์) ต้องตรงทุกสตางค์ ไม่ผ่อนเกณฑ์', async () => {
    // ไฟล์ที่จำนวนเงินมีสตางค์ ไม่ใช่เคสปัดบาทเต็ม — ตรวจผ่านการอ่าน kbank ที่ยอด 0.75 ตรงเป๊ะ
    const { parsed } = await run(await kbankLikeFile());
    expect(parsed.stats.notes.join(' ')).not.toContain('บาทเต็ม');
  });
});

describe('ออมสิน (ไฟล์ส่งออกมาตรฐาน + รหัสรายการในช่อง note)', () => {
  it('ตรวจรูปแบบออมสินจากรหัสธนาคาร 030 และเจ้าของบัญชี 12 หลัก', async () => {
    const { mapping, owner } = await run(await gsbLikeFile());
    expect(mapping.format).toBe('gsb-export');
    expect(owner.formatLabel).toContain('ออมสิน');
    expect(owner).toMatchObject({ bank: 'GSB', number: '020111222333', name: 'นาย ทดสอบ ออมสินสมมติ' });
    expect(owner.meta?.['วันที่ธนาคารตรวจค้นข้อมูล (checkdate)']).toBe('15/09/2569');
  });

  it('จัดประเภทจากโครงสร้างของแถว: "ฝาก/ถอน" ไม่ถูกนับเป็นเงินสดทั้งหมด', async () => {
    const { parsed } = await run(await gsbLikeFile());
    const byCode = (code: string) => parsed.rows.filter((r) => r.description?.endsWith(code));
    expect(parsed.rows).toHaveLength(gsbOps().length);
    // ผลรวมตามชนิดตรงกับที่ไฟล์สังเคราะห์กำหนด
    const want = gsbOps().reduce<Record<string, number>>((m, o) => ((m[o.kind] = (m[o.kind] ?? 0) + 1), m), {});
    const got = parsed.rows.reduce<Record<string, number>>((m, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {});
    expect(got).toEqual(want);
    expect(byCode('MASWC').map((r) => r.kind)).toEqual(['cash_withdrawal', 'cash_withdrawal']);
    expect(byCode('MASFE')[0]).toMatchObject({ kind: 'fee', amount: 10, direction: 'out' });
    expect(byCode('IIPS')[0]).toMatchObject({ kind: 'interest', amount: 11.82, direction: 'in' });
    expect(byCode('CBOFFSW')[0]!.kind).toBe('payment'); // ออกทางระบบ ไม่มีบัญชีปลายทาง — ไม่ใช่ถอนเงินสด
    expect(byCode('ORSDC')[0]!.kind).toBe('cash_deposit'); // เลขบัญชีต้นทางเป็น 0 + ตู้ของกรุงไทย
    expect(parsed.rows[0]!.description).toBe('ฝาก PPSDTR');
  });

  it('คู่บัญชี: เติม 0 ตามจำนวนหลักของธนาคาร และรู้ธนาคารจากรหัสตัวเลข', async () => {
    const { parsed } = await run(await gsbLikeFile());
    const [inKbank, outKbank, outGsb] = parsed.rows;
    expect(inKbank!.cp).toMatchObject({ bank: 'KBANK', number: '0921000111' });
    expect(outKbank!.cp).toMatchObject({ bank: 'KBANK', number: '0811111111' });
    expect(outGsb!.cp).toMatchObject({ bank: 'GSB', number: '020999888777', name: 'นางสาว ปลายทาง ออมสิน' });
  });

  it('รหัสเครื่องที่เป็นชื่อระบบ (BATCH / tomcat JDBC driver) ไม่ถูกเก็บเป็นรหัสตู้ ส่วนตู้จริงเก็บพร้อมธนาคารเจ้าของ', async () => {
    const { parsed } = await run(await gsbLikeFile());
    const ids = parsed.rows.map((r) => r.extra?.atmId).filter(Boolean);
    expect(ids.some((v) => /batch|jdbc/i.test(v!))).toBe(false);
    const atm = parsed.rows.find((r) => r.description?.endsWith('MASWC'))!;
    expect(atm.extra).toMatchObject({ atmId: 'T091B030B326G262', atmBank: 'ออมสิน', branch: '000326' });
  });

  it('หลักวินาทีซ้ำหลักนาทีทุกแถว → ใช้เวลาถึงหลักนาที และแจ้งหมายเหตุ', async () => {
    const { parsed } = await run(await gsbLikeFile());
    expect(parsed.rows.every((r) => new Date(r.ts).getUTCSeconds() === 0)).toBe(true);
    expect(new Date(parsed.rows[0]!.ts).toISOString()).toBe('2026-06-29T09:05:00.000Z');
    expect(parsed.stats.notes.join(' ')).toContain('หลักวินาทีซ้ำกับหลักนาที');
  });

  it('ดอกเบี้ยลงเวลาตีสองแต่อยู่ท้ายวันในไฟล์: ตรวจยอดตามลำดับในไฟล์ (ไม่ฟ้องไม่ต่อเนื่อง) และผลยังเรียงตามเวลา', async () => {
    const { parsed } = await run(await gsbLikeFile());
    expect(parsed.stats.balanceChecked).toBe(gsbOps().length - 1);
    expect(parsed.stats.balanceMismatches).toBe(0);
    expect(parsed.rows.some((r) => r.flags.includes('balance_mismatch'))).toBe(false);
    const ts = parsed.rows.map((r) => r.ts);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(parsed.rows.map((r) => r.seq)).toEqual(parsed.rows.map((_, i) => i));
    expect(parsed.stats.notes.join(' ')).toContain('ลำดับรายการในไฟล์');
  });
});

describe('ทีทีบี (ไฟล์ส่งออกมาตรฐาน หัวตารางตัวพิมพ์ใหญ่ + TXNO เป็นรหัสประเภทรายการ)', () => {
  it('ตรวจรูปแบบจากหัวตารางตัวพิมพ์ใหญ่ ระบุธนาคารในป้าย และไม่เก็บ "-" เป็นเลขที่หนังสือ', async () => {
    const { mapping, owner } = await run(await ttbLikeFile());
    expect(mapping.format).toBe('std-export');
    expect(owner.formatLabel).toContain('ไฟล์ส่งออกมาตรฐานจากธนาคาร — ทีทีบี');
    expect(owner).toMatchObject({ bank: 'TTB', number: TTB_OWNER_NO, name: TTB_OWNER_NAME });
    expect(owner.meta?.['เลขที่หนังสือขอข้อมูล']).toBeUndefined();
    expect(owner.meta).toMatchObject({ 'วันที่หนังสือขอข้อมูล': '02/04/2568', 'วันที่ธนาคารตรวจค้นข้อมูล (checkdate)': '01/04/2568' });
  });

  it('TXNO ที่ซ้ำไม่กี่ค่าทั้งไฟล์ = รหัสประเภทรายการ: ต่อท้ายคำอธิบาย ไม่ใช่เลขอ้างอิง', async () => {
    const { mapping, parsed } = await run(await ttbLikeFile());
    expect(mapping.reference).toBeUndefined();
    expect(parsed.rows.every((r) => r.reference === undefined)).toBe(true);
    expect(parsed.rows[0]!.description).toBe('โอน 2711');
  });

  it('เบอร์โทร/อีเมลที่เหมือนกันทุกแถวเก็บเป็นข้อมูลบัญชี ไม่ใช่หลักฐานรายธุรกรรม', async () => {
    const { owner, parsed } = await run(await ttbLikeFile());
    expect(owner.meta?.['เบอร์โทรศัพท์ (ช่อง telephone — ค่าเดียวกันทุกรายการ)']).toBe('0800000001, 0800000002');
    expect(owner.meta?.['อีเมล (ช่อง email — ค่าเดียวกันทุกรายการ)']).toBe('owner@example.com');
    expect(parsed.rows.some((r) => r.extra?.phone || r.extra?.email)).toBe(false);
    // IP ต่างกันรายรายการ ยังเป็นหลักฐานรายธุรกรรมตามเดิม
    expect(parsed.rows.filter((r) => r.extra?.ip === '198.51.100.7')).toHaveLength(9);
  });

  it('ชนิดรายการ: "อื่นๆ" 10 บาทที่คู่กับการกดเงินตู้ = ค่าธรรมเนียม ส่วน "อื่นๆ" ที่ไม่คู่กับการถอนคงเป็นรายการอื่น', async () => {
    const { parsed } = await run(await ttbLikeFile());
    expect(parsed.rows.map((r) => r.kind)).toEqual(ttbOps().map((o) => o.kind));
    expect(parsed.stats.balanceMismatches).toBe(0);
    expect(parsed.stats.notes.join(' ')).toContain('เป็นค่าธรรมเนียม');
  });

  it('ธนาคารเจ้าของเครื่อง KKBA = เกียรตินาคินภัทร · เลขบัญชีที่ปิดบังเหลือ 4 หลักคงไว้ตามที่ธนาคารให้', async () => {
    const { parsed } = await run(await ttbLikeFile());
    const kkp = parsed.rows.find((r) => r.cp.bank === 'KKP')!;
    expect(kkp.extra).toMatchObject({ atmId: 'I000000B069B0009', atmBank: 'เกียรตินาคินภัทร' });
    expect(parsed.rows.find((r) => r.cp.bank === 'BBL')!.cp).toMatchObject({ number: 'X4321', name: 'นาย ปิดบัง เลขบัญชี' });
  });
});

describe('เกียรตินาคินภัทร (PDF หัวตาราง 3 บรรทัด + ชื่อที่ขึ้นบรรทัดใหม่)', () => {
  const runKkp = (items: TextItem[] = kkpItems()) => {
    const known = tableFromKnownLayout(items, 'pdf-text')!;
    const { mapping, owner } = inspectTable(known.table);
    return { known, table: known.table, mapping, owner, parsed: parseRows(known.table, mapping, 'f_kkp') };
  };

  it('วางข้อความลงคอลัมน์ตามตำแหน่งหัวคอลัมน์ ชื่อที่แบ่งไว้เหนือ/ใต้แถวกลับเข้าแถวเดิม ไม่เอาหัวเอกสาร/เลขหน้าที่พิมพ์ซ้ำ', () => {
    const { table } = runKkp();
    const h = table.rows.findIndex((r) => r[0] === 'No.');
    expect(table.rows[h]).toEqual([...KKP_COLUMNS]);
    // หัวเอกสาร (หน้าแรกเท่านั้น) เป็นแถวเซลล์เดียวก่อนหัวตาราง
    expect(table.rows.slice(0, h).every((r) => r.length === 1)).toBe(true);
    expect(table.rows.slice(0, h).join(' ')).toContain(KKP_OWNER_NO);
    const data = table.rows.slice(h + 1);
    expect(data.map((r) => r[0])).toEqual(kkpOps().map((_, i) => String(i + 1)));
    expect(table.rows.flat().some((c) => /^Page \d/.test(c))).toBe(false);
    expect(table.rows.flat().filter((c) => c.includes('Confidential'))).toHaveLength(1); // หัวเอกสารหน้า 2 ไม่ซ้ำเข้ามา
    const col = (k: (typeof KKP_COLUMNS)[number]) => KKP_COLUMNS.indexOf(k);
    const loan = data[2]!;
    expect(loan[col('TO ACCOUNT NO')]).toBe('0000009999000111222');
    expect(loan[col('TO ACCOUNT NAME')]).toBe('KKP BANK HIRE PURCHASE/PLOAN/HOUSING/SME/POLICY');
    expect(data[4]![col('TO ACCOUNT NAME')]).toBe('KASIKORNBANK PUBLIC COMPANY LIMITED');
    expect(data[3]!.slice(col('TO BANK'), col('TO ACCOUNT NAME') + 1)).toEqual(['', '', '']); // ถอนเงินสดที่ตู้ ไม่มีฝั่งปลายทาง
    expect(data[3]![col('LOCATION')]).toBe('SCBA-T001');
    expect(data[6]!.slice(col('FROM BANK'), col('FROM ACCOUNT NAME') + 1)).toEqual(['', '', '']); // ดอกเบี้ย ไม่มีฝั่งต้นทาง
    expect(data[0]!.slice(col('TRANSACTION AMOUNT'), col('CHANNEL') + 1)).toEqual(['5,000.00', '5,000.00', 'ONLINE']);
  });

  it('ตรวจรูปแบบ — เจ้าของบัญชีจากฝั่งต้นทางของ Debit/ปลายทางของ Credit และข้อมูลจากหัวเอกสาร', () => {
    const { mapping, owner } = runKkp();
    expect(mapping.format).toBe('kkp-statement');
    expect(mapping.amountMode).toBe('drcr-column');
    expect(owner.formatLabel).toContain('เกียรตินาคินภัทร');
    expect(owner).toMatchObject({ bank: 'KKP', number: KKP_OWNER_NO, name: KKP_OWNER_NAME, period: 'ตั้งแต่วันที่ 01/01/2024 ถึง 31/12/2024' });
    expect(owner.meta).toMatchObject({ 'เลขที่หนังสือขอข้อมูล': 'ตช 0027.6/9999', 'ประเภทบัญชี': 'Savings Account', 'สาขา': '9 : Testbranch' });
    expect(owner.notes).toBeUndefined();
  });

  it('ทิศทางจาก TRAN TYPE · จัดประเภทจากช่องทางและฝั่งคู่โอน · ยอดคงเหลือต่อเนื่อง', () => {
    const { parsed } = runKkp();
    expect(parsed.stats.skipped).toEqual([]);
    expect(parsed.rows.map((r) => r.kind)).toEqual(kkpOps().map((o) => o.kind));
    expect(parsed.rows.map((r) => r.direction)).toEqual(kkpOps().map((o) => (o.type === 'Credit' ? 'in' : 'out')));
    expect(parsed.stats.balanceChecked).toBe(kkpOps().length - 1);
    expect(parsed.stats.balanceMismatches).toBe(0);
    // ตัวย่อธนาคารแบบ KKP (KBAN / AYUD / AGRI) → รหัสของแอป
    expect(parsed.rows.map((r) => r.cp.bank)).toEqual(['KBANK', 'KTB', 'KKP', undefined, 'KBANK', undefined, undefined, 'BAY', 'BAAC']);
    expect(parsed.rows[2]!.cp).toMatchObject({ number: '0000009999000111222', name: 'KKP BANK HIRE PURCHASE/PLOAN/HOUSING/SME/POLICY' });
    expect(parsed.rows[3]!.extra).toMatchObject({ atmId: 'SCBA-T001', atmBank: 'ไทยพาณิชย์' });
    expect(parsed.rows[3]!.location).toBe('SCBA-T001');
    expect(new Date(parsed.rows[0]!.ts).toISOString()).toBe('2024-01-05T09:15:20.000Z');
  });

  it('ลำดับรายการ (No.) ขาดช่วง → แจ้งให้ตรวจว่าไฟล์ครบ', () => {
    const { owner, parsed } = runKkp(kkpItems({ skipNo: 4 }));
    expect(parsed.rows).toHaveLength(kkpOps().length - 1);
    expect(owner.notes?.join(' ')).toContain('ขาดช่วง 1 เลข เช่น 4');
  });

  it('หน้าที่ไม่มีหัวตารางใช้ตำแหน่งคอลัมน์ของหน้าก่อน; ข้อความที่ไม่อยู่ในแถวใดแจ้งไว้ ไม่ปนเข้ารายการ', () => {
    const items = kkpItems().filter((i) => !(i.page === 2 && i.y > 120 && i.y < 135));
    const { table, parsed } = runKkp(items);
    expect(parsed.rows).toHaveLength(kkpOps().length);
    expect(parsed.stats.balanceMismatches).toBe(0);
    expect(table.notes?.join(' ')).toMatch(/ไม่อยู่ในแถวรายการใด/);
  });

  it('PDF ที่ไม่ใช่ผังนี้ → ไม่อ่านด้วยผังเฉพาะ (ใช้วิธีทั่วไป)', () => {
    const it = (str: string, x: number, y: number): TextItem => ({ str, x, y, w: str.length * 5, h: 9, page: 1 });
    expect(tableFromKnownLayout([it('วันที่', 30, 50), it('รายการ', 120, 50), it('ถอน', 300, 50), it('ฝาก', 360, 50), it('ยอดคงเหลือ', 420, 50), it('01/03/2567', 30, 64), it('โอน', 120, 64), it('100.00', 300, 64), it('900.00', 420, 64)], 'pdf-text')).toBeNull();
  });
});

describe('ธ.ก.ส. (จำนวนเงินคอลัมน์เดียว ทิศทางดูจากยอดคงเหลือ)', () => {
  it('อ่านหัวเอกสารที่เซลล์ merge: ชื่อไม่ปนที่อยู่ และเก็บข้อมูลบัญชีเป็น meta', async () => {
    const { mapping, owner } = await run(await baacLikeFile());
    expect(mapping.format).toBe('baac-detail');
    expect(owner).toMatchObject({ bank: 'BAAC', number: '011122233344', name: 'นายทดสอบ ตัวอย่าง' });
    expect(owner.meta).toMatchObject({ 'สาขา': '0000 - สาขาตัวอย่าง', 'สถานะบัญชี': 'A - บัญชีใช้งานปกติ', 'วันที่เปิดบัญชี': '01/01/2550', 'เลขประจำตัว (ID)': '1234567890123' });
    expect(owner.meta?.['วันที่ปิดบัญชี']).toBeUndefined(); // "-" = ไม่มีค่า
    expect(owner.meta?.['ที่อยู่']).toContain('99/9');
  });

  it('ปี พ.ศ. ใน Date จริง, ทิศทางจากส่วนต่างยอดคงเหลือ, แถวแรกใช้คำสำคัญและติดธง', async () => {
    const { parsed } = await run(await baacLikeFile());
    expect(parsed.rows).toHaveLength(8);
    expect(new Date(parsed.rows[0]!.ts).toISOString()).toBe('2024-03-04T09:15:30.000Z');
    expect(parsed.rows.map((r) => r.direction)).toEqual(['out', 'in', 'out', 'in', 'out', 'in', 'out', 'in']);
    expect(parsed.rows[0]).toMatchObject({ directionSource: 'keyword', kind: 'cash_withdrawal' });
    expect(parsed.rows[0]!.flags).toContain('direction_from_keyword');
    expect(parsed.rows[1]!.directionSource).toBe('balance');
    expect(parsed.stats.balanceMismatches).toBe(0);
  });

  it('ยอดติดลบ = กลับรายการ (เงินไหลกลับเข้าบัญชี) ไม่ใช่เงินออก', async () => {
    const { parsed } = await run(await baacLikeFile());
    const reversal = parsed.rows[5]!;
    expect(reversal).toMatchObject({ direction: 'in', amount: 1000, kind: 'other' });
    expect(reversal.flags).toContain('reversal');
  });

  it('ค่าธรรมเนียม ดอกเบี้ย (ดอกเบี้ยจ่าย = เงินเข้า) และผู้โอนจากแม่แบบรายละเอียด', async () => {
    const { parsed } = await run(await baacLikeFile());
    expect(parsed.rows[6]).toMatchObject({ direction: 'out', kind: 'fee', amount: 10 });
    expect(parsed.rows[7]).toMatchObject({ direction: 'in', kind: 'interest', amount: 4.25 });
    const credit = parsed.rows[3]!;
    expect(credit.cp).toMatchObject({ bank: 'KTB', number: '4855566677', name: 'TEST PERSON', inferred: false });
    expect(credit.reference).toBeUndefined(); // รายการนี้ไม่มีรหัสอ้างอิง
    expect(parsed.rows[1]!.reference).toBe('00000000101SPSC10');
    expect(parsed.rows[0]!.extra).toMatchObject({ atmId: 'T0000043', atmBank: 'กสิกรไทย' });
  });

  it('ใช้ "รวมทั้งสิ้น N รายการ" ท้ายตารางตรวจความครบถ้วน', async () => {
    const { parsed } = await run(await baacLikeFile());
    expect(parsed.stats.declaredRows).toBe(8);
    expect(parsed.stats.warnings).toEqual([]);
    expect(parsed.stats.skipped.map((s) => s.reason)).toEqual(['แถวสรุป/ยอดรวม']);
  });
});

describe('กรุงไทย (ผู้โอน/ผู้รับโอน ไม่มียอดคงเหลือ)', () => {
  it('ตรวจรูปแบบและเจ้าของบัญชีจากหัวเอกสารบรรทัดเดียว', async () => {
    const { mapping, owner } = await run(await ktbLikeFile());
    expect(mapping.format).toBe('ktb-statement');
    expect(owner).toMatchObject({ bank: 'KTB', number: '1234567890', name: 'นางสาว ตัวอย่าง ทดสอบ' });
    expect(owner.meta).toMatchObject({ 'สาขา': 'ทดสอบ', 'เลขประจำตัวประชาชน': '1234567890123' });
  });

  it('ทิศทางจากช่อง "รายการ" และจากฝั่งผู้โอน/ผู้รับโอน — ไม่เดา', async () => {
    const { parsed } = await run(await ktbLikeFile());
    expect(parsed.rows.map((r) => [r.direction, r.amount, r.kind, r.directionSource])).toEqual([
      ['in', 1000, 'cash_deposit', 'column'],
      ['out', 400, 'transfer', 'parties'],
      ['in', 600, 'transfer', 'parties'],
      ['out', 500, 'cash_withdrawal', 'column'],
      ['out', 35, 'payment', 'column'],
      ['in', 80, 'transfer', 'parties'],
    ]);
    expect(parsed.rows.every((r) => !r.flags.includes('direction_from_keyword'))).toBe(true);
  });

  it('คู่บัญชีจากคอลัมน์ธนาคาร+เลขบัญชีใต้หัวที่ merge (รู้จัก "ทีทีบี")', async () => {
    const { parsed } = await run(await ktbLikeFile());
    expect(parsed.rows[1]!.cp).toMatchObject({ bank: 'KTB', number: '1234567899' });
    expect(parsed.rows[2]!.cp).toMatchObject({ bank: 'KBANK', number: '0911122233' });
    expect(parsed.rows[5]!.cp).toMatchObject({ bank: 'TTB', number: '9222233344' });
    expect(parsed.rows[3]!.extra).toMatchObject({ atmId: 'T00042' });
    expect(parsed.rows[4]!.description).toContain('12C-0000000001');
  });
});

describe('การรวมหลายไฟล์', () => {
  it('ส่งต่อหลักฐานเสริมและข้อมูลบัญชีเข้าสู่ธุรกรรมรวม และไม่ปะปนบัญชีต่างธนาคาร', async () => {
    const files = [await kbankLikeFile(), await baacLikeFile(), await ktbLikeFile()];
    const inputs = [];
    for (const [i, f] of files.entries()) {
      const { owner, parsed } = await run(f);
      inputs.push({ fileId: `f${i}`, owner: { bank: owner.bank, number: owner.number!, name: owner.name, meta: owner.meta }, rows: parsed.rows });
    }
    const out = consolidate(inputs, [], DEFAULT_SETTINGS);
    expect(out.txns.length).toBe(6 + 8 + 6);
    expect(out.txns.some((t) => t.extra?.ip === '203.0.113.17')).toBe(true);
    const baac = Object.values(out.accounts).find((a) => a.bank === 'BAAC' && a.hasStatement)!;
    expect(baac.meta?.['สาขา']).toBe('0000 - สาขาตัวอย่าง');
    // ผู้โอนของ ธ.ก.ส. (KTB:4855566677) กับบัญชีเจ้าของไฟล์กรุงไทย (KTB:1234567890) เป็นคนละบัญชี
    expect(out.accounts['KTB:4855566677']).toBeDefined();
    expect(out.accounts['KTB:1234567890']?.hasStatement).toBe(true);
  });
});

describe('ตัวช่วยรหัสธนาคาร / เลขบัญชี / แม่แบบรายละเอียด', () => {
  it('รหัสธนาคาร ธปท. → รหัสของแอป', () => {
    expect(bankFromBotCode('14')).toBe('SCB');
    expect(bankFromBotCode('014')).toBe('SCB');
    expect(bankFromBotCode(30)).toBe('GSB');
    expect(bankFromBotCode('065')).toBe('TTB'); // ธนชาตควบรวมเป็น ttb
    expect(bankFromBotCode('087')).toBe('BOT087'); // ไม่รู้จัก → คงรหัสไว้ ไม่ปะปนกับธนาคารอื่น
    expect(bankFromBotCode('0')).toBeUndefined();
    expect(bankFromBotCode('abc')).toBeUndefined();
  });

  it('ค่าในเซลล์ "ธนาคาร": รหัสตัวเลข ชื่อไทย ตัวย่อ หรือชื่อที่ไม่รู้จัก', () => {
    expect(bankFromCell('4')).toBe('KBANK');
    expect(bankFromCell('ทีทีบี')).toBe('TTB');
    expect(bankFromCell('ออมสิน')).toBe('GSB');
    expect(bankFromCell('BAAC')).toBe('BAAC');
    expect(bankFromCell('ธนาคารสมมติ')).toBe('ธนาคารสมมติ');
    expect(bankFromCell('  ')).toBeUndefined();
    expect(normalizeBank('KBNK')).toBe('KBANK'); // รหัสเจ้าของตู้ ATM
    // ตัวย่อธนาคารในรายการของเกียรตินาคินภัทร
    expect(bankFromCell('KBAN')).toBe('KBANK');
    expect(bankFromCell('AYUD')).toBe('BAY');
    expect(bankFromCell('AGRI')).toBe('BAAC');
    expect(normalizeBank('SCBA-T001')).toBe('SCB'); // รหัสตู้ที่นำหน้าด้วยตัวย่อธนาคารเจ้าของตู้
  });

  it('เติม 0 นำหน้าเฉพาะเลขล้วนที่สั้นกว่าหลักมาตรฐาน 1–3 หลัก', () => {
    expect(normalizeAccountForBank('20123456789', 'GSB')).toMatchObject({ number: '020123456789', padded: true });
    expect(normalizeAccountForBank('228900265', 'KBANK')).toMatchObject({ number: '0228900265', padded: true });
    expect(normalizeAccountForBank('20111222', 'KKP')).toMatchObject({ number: '0020111222', padded: true });
    expect(normalizeAccountForBank('0228900265', 'KBANK')?.padded).toBeUndefined();
    expect(normalizeAccountForBank('12345', 'KBANK')?.number).toBe('12345'); // สั้นเกินไป ไม่เดา
    expect(normalizeAccountForBank('1234567890', undefined)?.number).toBe('1234567890'); // ไม่รู้ธนาคาร ไม่เติม
    expect(normalizeAccountForBank('1234XXX890', 'KBANK')?.masked).toBe(true);
  });

  it('แม่แบบรายละเอียดของ ธ.ก.ส.', () => {
    expect(parseBaacDetails('ถอน :  ผ่านตู้ ATM/ADM รหัส T0000043 ของธนาคาร KBNK')).toEqual({ atmId: 'T0000043', atmBank: 'กสิกรไทย' });
    expect(parseBaacDetails(' รหัสอ้างอิงธุรกรรม  00000000101SPSC10')).toEqual({ reference: '00000000101SPSC10' });
    const info = parseBaacDetails('รับเงินโอน : รับโอนจากธนาคารรหัส 030 เลขที่บัญชีผู้โอน 20198765432 ชื่อบัญชี นาย ตัวอย่าง');
    expect(info.cp).toEqual({ bank: 'GSB', number: '020198765432', name: 'นาย ตัวอย่าง' });
    expect(parseBaacDetails('ข้อความอื่น ๆ')).toEqual({});
  });
});

describe('Excel ที่ตั้งรหัสผ่าน', () => {
  const fixture = () => new File([readFileSync(resolve(__dirname, '../fixtures/static/agile-encrypted.xlsx'))], 'agile-encrypted.xlsx');

  it('ไม่ใส่รหัส → ขอรหัส; รหัสผิด → แจ้งว่าผิด', async () => {
    await expect(readStatementFile(fixture())).rejects.toMatchObject({ name: 'FilePasswordError', wrong: false, fileKind: 'Excel' });
    await expect(readStatementFile(fixture(), { password: 'ผิด' })).rejects.toMatchObject({ name: 'FilePasswordError', wrong: true });
  });

  it('รหัสถูก (รวมอักษรไทย) → อ่านได้เหมือนไฟล์ปกติ และ SHA-256 เป็นของไฟล์ที่เข้ารหัส', async () => {
    const res = await readStatementFile(fixture(), { password: 'ทดสอบ-8421' });
    expect(res.kind).toBe('xlsx');
    expect(res.tables[0]!.rows[1]).toEqual(['วันที่', 'เวลา', 'รายการ', 'ถอน', 'ฝาก', 'คงเหลือ']);
    expect(res.tables[0]!.rows).toHaveLength(5);
    expect(res.notes.join(' ')).toContain('ถอดรหัส');
    expect(res.sha256).toMatch(/^[0-9a-f]{64}$/);
    const t = res.tables[0]!;
    const { mapping, owner } = inspectTable(t);
    const parsed = parseRows(t, mapping, 'enc');
    expect(owner.number).toBe('1112333334');
    expect(parsed.rows.map((r) => [r.direction, r.amount])).toEqual([['in', 5000], ['out', 4800], ['out', 200]]);
  });
});
