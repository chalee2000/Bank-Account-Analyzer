// เลขประจำตัวประชาชน พิกัดที่อยู่ เบอร์โทร และประวัติคดีอาญาที่ผู้สืบสวนกรอก (ข้อมูลสมมติ) — ตรวจรูปแบบเพื่อเตือนพิมพ์ผิด
import { describe, it, expect } from 'vitest';
import {
  blankCriminal, criminalDateHint, draftOf, formatLatLng, formatThaiId, formatThaiPhone, geoHint, idCardHint, isBlankCriminal,
  isValidThaiId, keepUnsavedCriminal, noteOf, parseLatLng, parsePhones, phoneHint, savedCriminalIds, thaiIdDigits, type PersonDraft,
} from '../../src/core/person';
import type { AccountNote } from '../../src/store/model';

describe('เลขประจำตัวประชาชน', () => {
  it('หลักสุดท้ายตามสูตรถ่วงน้ำหนัก 13..2', () => {
    expect(isValidThaiId('1234567890121')).toBe(true);
    expect(isValidThaiId('1234567890123')).toBe(false);
    expect(isValidThaiId('123456789012')).toBe(false);
    expect(isValidThaiId('12345678901a1')).toBe(false);
  });
  it('ตัดขีด/ช่องว่าง และจัดรูปแบบ 1-2345-67890-12-1', () => {
    expect(thaiIdDigits('1-2345 67890-12-1')).toBe('1234567890121');
    expect(formatThaiId('1234567890121')).toBe('1-2345-67890-12-1');
    expect(formatThaiId('12345')).toBe('12345');
  });
  it('คำเตือนใต้ช่อง: ไม่ครบ 13 หลัก / หลักตรวจสอบไม่ตรง / ถูกต้อง', () => {
    expect(idCardHint('')).toBeNull();
    expect(idCardHint('12345')).toEqual({ text: 'ควรเป็นตัวเลข 13 หลัก', warn: true });
    expect(idCardHint('1234567890123')!.warn).toBe(true);
    expect(idCardHint('1-2345-67890-12-1')).toEqual({ text: 'รูปแบบถูกต้อง: 1-2345-67890-12-1', warn: false });
  });
});

describe('พิกัดที่อยู่', () => {
  it('อ่านได้หลายรูปแบบ รวมลิงก์แผนที่', () => {
    for (const s of ['13.7563, 100.5018', '13.7563 100.5018', '(13.7563,100.5018)', 'https://maps.example/@13.7563,100.5018,17z', 'https://maps.example/?q=13.7563,100.5018']) {
      expect(parseLatLng(s), s).toEqual({ lat: 13.7563, lng: 100.5018 });
    }
    expect(parseLatLng('-33.8, 151.2')).toEqual({ lat: -33.8, lng: 151.2 });
  });
  it('นอกช่วงหรือไม่ใช่ตัวเลข → null และมีคำเตือน', () => {
    expect(parseLatLng('95, 100')).toBeNull();
    expect(parseLatLng('13.7, 190')).toBeNull();
    expect(parseLatLng('บ้านเลขที่ 9')).toBeNull();
    expect(geoHint('บ้านเลขที่ 9')!.warn).toBe(true);
    expect(geoHint('13.7563, 100.5018')).toEqual({ text: 'ละติจูด 13.756300 · ลองจิจูด 100.501800', warn: false });
    expect(formatLatLng({ lat: 13.7563, lng: 100.5018 })).toBe('13.756300, 100.501800');
  });
});

describe('บันทึกข้อมูลบุคคล', () => {
  it('เลขบัตรครบเก็บเป็นตัวเลขล้วน พิกัดเก็บแบบมาตรฐาน ข้อความตัดช่องว่าง; เปิดอีกครั้งเลขบัตรแสดงแบบมีขีด', () => {
    const n = noteOf({ idCard: ' 1-2345-67890-12-1 ', label: ' นายสมมติ ', address: ' 9 ถนนสมมติ ', phone: '0812345678 / +66 2 123 4567', geo: '13.7563 100.5018', note: '', photo: undefined, criminal: [] });
    expect(n).toEqual({ idCard: '1234567890121', label: 'นายสมมติ', address: '9 ถนนสมมติ', phone: '081-234-5678, 02-123-4567', geo: '13.756300, 100.501800', note: '', photo: '', criminal: [] });
    expect(draftOf(n).idCard).toBe('1-2345-67890-12-1');
    // กรอกไม่ครบ/อ่านพิกัดไม่ได้ → เก็บตามที่กรอก (ข้อมูลจากหลักฐานอาจไม่ครบ)
    const raw = noteOf({ idCard: '12345', label: '', address: '', phone: '0812345678, โทรผ่านไลน์', geo: 'ใกล้ตลาด', note: '', photo: undefined, criminal: [] });
    expect(raw.idCard).toBe('12345');
    expect(raw.phone).toBe('0812345678, โทรผ่านไลน์');
    expect(raw.geo).toBe('ใกล้ตลาด');
  });
});

describe('เบอร์โทร', () => {
  it('มือถือ บ้านกรุงเทพฯ บ้านต่างจังหวัด และ +66 → รูปแบบมาตรฐาน', () => {
    expect(formatThaiPhone('0812345678')).toBe('081-234-5678');
    expect(formatThaiPhone('081 234 5678')).toBe('081-234-5678');
    expect(formatThaiPhone('+66812345678')).toBe('081-234-5678');
    expect(formatThaiPhone('+66 2 123 4567')).toBe('02-123-4567');
    expect(formatThaiPhone('021234567')).toBe('02-123-4567');
    expect(formatThaiPhone('053123456')).toBe('053-123-456');
    expect(formatThaiPhone('(06) 1234-5678')).toBe('061-234-5678');
  });
  it('ไม่ใช่รูปแบบเบอร์ไทย → null', () => {
    for (const s of ['12345', '0112345678', '081234567', '08123456789', 'โทรผ่านไลน์']) expect(formatThaiPhone(s), s).toBeNull();
  });
  it('หลายเบอร์ ตัดเบอร์ซ้ำ และคำเตือนใต้ช่อง', () => {
    expect(parsePhones('0812345678, 081-234-5678; 021234567')).toEqual({ ok: ['081-234-5678', '02-123-4567'], bad: [] });
    expect(phoneHint('')).toBeNull();
    expect(phoneHint('0812345678')).toEqual({ text: 'รูปแบบถูกต้อง: 081-234-5678', warn: false });
    expect(phoneHint('0812345678, 021234567')).toEqual({ text: '2 เบอร์: 081-234-5678, 02-123-4567', warn: false });
    expect(phoneHint('0812345678, 12345')!.warn).toBe(true);
  });
});

describe('ประวัติคดีอาญา', () => {
  const base: PersonDraft = draftOf(undefined);
  it('ไม่มีประวัติ → ร่างว่าง และบันทึกเป็น [] (ลบคีย์ตอนบันทึก)', () => {
    expect(base.criminal).toEqual([]);
    expect(noteOf(base).criminal).toEqual([]);
  });
  it('ตัดช่องว่าง ไม่เก็บช่องที่ว่าง และไม่เก็บคดีที่ว่างทั้งแถว', () => {
    const d: PersonDraft = {
      ...base,
      criminal: [
        { id: 'cr_1', caseNo: ' คดีอาญาที่ 123/2567 ', agency: ' สภ.สมมติ ', charge: 'ฉ้อโกง', date: '12/01/2567', status: 'investigating', detail: '' },
        blankCriminal('cr_2'),
        { ...blankCriminal('cr_3'), status: 'warrant' },
      ],
    };
    expect(noteOf(d).criminal).toEqual([
      { id: 'cr_1', caseNo: 'คดีอาญาที่ 123/2567', agency: 'สภ.สมมติ', charge: 'ฉ้อโกง', date: '12/01/2567', status: 'investigating' },
      { id: 'cr_3', status: 'warrant' },
    ]);
  });
  it('เปิดอีกครั้งได้ค่าเดิม; สถานะที่ไม่รู้จัก (ไฟล์คดีที่ถูกแก้) → ไม่ระบุ; คดีไม่มี id ได้ id ตามลำดับ', () => {
    const saved = { criminal: [{ id: 'cr_9', charge: 'ฟอกเงิน', status: 'convicted' }, { charge: 'x', status: 'bogus' }] } as unknown as AccountNote;
    expect(draftOf(saved).criminal).toEqual([
      { id: 'cr_9', caseNo: '', agency: '', charge: 'ฟอกเงิน', date: '', status: 'convicted', detail: '' },
      { id: 'cr_1', caseNo: '', agency: '', charge: 'x', date: '', status: '', detail: '' },
    ]);
  });
  it('แถวว่าง: ช่องว่าง/ช่องว่างล้วนนับว่าว่าง เลือกสถานะแล้วไม่ว่าง', () => {
    expect(isBlankCriminal(blankCriminal('a'))).toBe(true);
    expect(isBlankCriminal({ ...blankCriminal('a'), charge: '   ' })).toBe(true);
    expect(isBlankCriminal({ ...blankCriminal('a'), status: 'trial' })).toBe(false);
    expect(isBlankCriminal({ ...blankCriminal('a'), detail: 'จำคุก 1 ปี' })).toBe(false);
  });
  it('ร่างใหม่จากค่าที่บันทึกคงคดีที่ยังไม่เคยบันทึก (แผงบันทึกอัตโนมัติ) แต่ไม่ดึงคดีที่ถูกลบจากที่อื่นกลับมา', () => {
    const one = { ...blankCriminal('cr_1'), charge: 'ฉ้อโกง' };
    const prevSaved = noteOf({ ...base, criminal: [one] });
    expect(savedCriminalIds(prevSaved)).toEqual(['cr_1']);
    // บันทึกที่เริ่มก่อนกด "เพิ่มคดี" กลับมา ขณะผู้ใช้พิมพ์ในคดีใหม่แล้ว → คดีใหม่ (ทั้งที่ว่างและที่กรอกแล้ว) ยังอยู่
    const typing = { ...blankCriminal('cr_2'), charge: 'ฟอกเงิน' };
    const cur: PersonDraft = { ...base, criminal: [one, typing, blankCriminal('cr_3')] };
    const next = draftOf(prevSaved);
    expect(keepUnsavedCriminal(next, cur, ['cr_1']).criminal.map((r) => r.id)).toEqual(['cr_1', 'cr_2', 'cr_3']);
    expect(keepUnsavedCriminal(next, cur, ['cr_1']).criminal[1]!.charge).toBe('ฟอกเงิน');
    // ค่าที่บันทึกมีคดีนั้นแล้ว → ใช้ค่าที่บันทึก ไม่ซ้ำ
    const savedBoth = draftOf(noteOf({ ...base, criminal: [one, typing] }));
    expect(keepUnsavedCriminal(savedBoth, cur, ['cr_1']).criminal.map((r) => r.id)).toEqual(['cr_1', 'cr_2', 'cr_3']);
    // cr_1 ถูกลบจากหน้าต่างอื่น (เคยบันทึก แต่ไม่อยู่ในค่าล่าสุด) → ไม่กลับมา
    expect(keepUnsavedCriminal(draftOf(undefined), { ...base, criminal: [one] }, ['cr_1']).criminal).toEqual([]);
    // ไม่มีอะไรต้องคง → คืนค่าเดิม
    expect(keepUnsavedCriminal(next, { ...base, criminal: [one] }, ['cr_1'])).toBe(next);
  });
  it('วันที่: ยืนยันการอ่านเป็น พ.ศ. แบบเต็ม ค.ศ. ก็อ่านถูก อ่านไม่ได้ไม่เตือน', () => {
    expect(criminalDateHint('')).toBeNull();
    expect(criminalDateHint('12/01/2567')).toEqual({ text: 'อ่านเป็น 12 มกราคม 2567', warn: false });
    expect(criminalDateHint('2024-01-12')).toEqual({ text: 'อ่านเป็น 12 มกราคม 2567', warn: false });
    expect(criminalDateHint('5 มี.ค. 66')).toEqual({ text: 'อ่านเป็น 5 มีนาคม 2566', warn: false });
    expect(criminalDateHint('ปี 2565')).toBeNull();
  });
});
