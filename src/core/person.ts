// ข้อมูลบุคคลที่ผู้สืบสวนบันทึกเอง: เลขประจำตัวประชาชน พิกัดที่อยู่ เบอร์โทร และประวัติคดีอาญา — ตรวจรูปแบบเพื่อเตือนพิมพ์ผิด (ไม่ได้ยืนยันตัวตน)
import type { AccountNote, CriminalRecord, CriminalStatus } from '../store/model';
import { formatThaiDate, parseDateTime } from './thai';

/** ตัดขีด/ช่องว่างออกจากเลขบัตรประชาชน */
export const thaiIdDigits = (s: string): string => s.replace(/[\s-]/g, '');

/** เลขประจำตัวประชาชน 13 หลัก: หลักสุดท้ายต้องตรงกับผลรวมถ่วงน้ำหนัก (13..2) — ใช้ตรวจการพิมพ์ผิด */
export function isValidThaiId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

/** แสดงแบบ 1-2345-67890-12-3 (ถ้าไม่ใช่ 13 หลัก แสดงตามที่กรอก) */
export function formatThaiId(s: string): string {
  const d = thaiIdDigits(s);
  return /^\d{13}$/.test(d) ? `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}` : s;
}

/**
 * อ่านพิกัด "ละติจูด, ลองจิจูด" — รับ "13.7563, 100.5018", "13.7563 100.5018", "(13.7563,100.5018)"
 * และลิงก์แผนที่ที่มี "@13.7563,100.5018" หรือ "q=13.7563,100.5018"; คืน null ถ้าไม่ใช่สองตัวเลขในช่วงที่ถูกต้อง
 */
export function parseLatLng(s: string): { lat: number; lng: number } | null {
  const t = s.trim();
  if (!t) return null;
  const m = /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(t)
    ?? /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(t)
    ?? /^\(?\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/.exec(t);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export const formatLatLng = (p: { lat: number; lng: number }): string => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;

/**
 * เบอร์โทรไทยหนึ่งเบอร์ → รูปแบบมาตรฐาน หรือ null ถ้าไม่ใช่รูปแบบเบอร์ไทย
 * มือถือ 10 หลัก (06/08/09) → 081-234-5678 · กรุงเทพฯ 02 + 7 หลัก → 02-123-4567 · ต่างจังหวัด 0[3-7]x + 6 หลัก → 053-123-456
 * รับ +66 / 66 นำหน้า (แปลงเป็น 0) และขีด/ช่องว่าง/วงเล็บ
 */
export function formatThaiPhone(s: string): string | null {
  let d = s.replace(/[\s\-().]/g, '');
  if (/^\+?66\d{8,9}$/.test(d)) d = '0' + d.replace(/^\+?66/, '');
  if (!/^0\d{8,9}$/.test(d)) return null;
  if (d.length === 10 && /^0[689]/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9 && d[1] === '2') return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  if (d.length === 9 && /^0[3-7]/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return null;
}

/** หลายเบอร์คั่นด้วย , ; / หรือขึ้นบรรทัดใหม่ → เบอร์ที่อ่านได้ (รูปแบบมาตรฐาน) และส่วนที่อ่านไม่ได้ */
export function parsePhones(s: string): { ok: string[]; bad: string[] } {
  const ok: string[] = [];
  const bad: string[] = [];
  for (const part of s.split(/[,;/\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const f = formatThaiPhone(part);
    if (f) { if (!ok.includes(f)) ok.push(f); } else bad.push(part);
  }
  return { ok, bad };
}

// ---------- ประวัติคดีอาญา ----------

/** สถานะคดีตามลำดับขั้นตอน — เป็นข้อมูลที่ผู้สืบสวนบันทึก ไม่ใช่ข้อสรุปของระบบ */
export const CRIMINAL_STATUSES: { value: CriminalStatus; label: string }[] = [
  { value: 'warrant', label: 'มีหมายจับ (ยังไม่ได้ตัว)' },
  { value: 'investigating', label: 'ระหว่างสอบสวน' },
  { value: 'prosecutor', label: 'ส่งพนักงานอัยการ' },
  { value: 'trial', label: 'ระหว่างพิจารณาของศาล' },
  { value: 'convicted', label: 'ศาลพิพากษาลงโทษ' },
  { value: 'dismissed', label: 'ยกฟ้อง / สั่งไม่ฟ้อง' },
  { value: 'other', label: 'อื่น ๆ (ระบุในผลคดี/ที่มา)' },
];

/** คดีหนึ่งรายการในหน้าต่างแก้ไข — ทุกช่องเป็นข้อความ */
export interface CriminalDraft {
  id: string;
  caseNo: string;
  agency: string;
  charge: string;
  date: string;
  status: CriminalStatus | '';
  detail: string;
}

export const blankCriminal = (id: string): CriminalDraft => ({ id, caseNo: '', agency: '', charge: '', date: '', status: '', detail: '' });

/** ยังไม่ได้กรอกอะไรเลย — ไม่บันทึก */
export const isBlankCriminal = (r: CriminalDraft): boolean =>
  !r.status && ![r.caseNo, r.agency, r.charge, r.date, r.detail].some((v) => v.trim());

const criminalDraftOf = (r: CriminalRecord, i: number): CriminalDraft => ({
  id: r.id || `cr_${i}`,
  caseNo: r.caseNo ?? '', agency: r.agency ?? '', charge: r.charge ?? '', date: r.date ?? '',
  status: CRIMINAL_STATUSES.some((x) => x.value === r.status) ? r.status! : '',
  detail: r.detail ?? '',
});

/** ค่าที่บันทึก: ตัดช่องว่าง และไม่เก็บช่องที่ว่าง */
function criminalRecordOf(r: CriminalDraft): CriminalRecord {
  const out: CriminalRecord = { id: r.id };
  for (const k of ['caseNo', 'agency', 'charge', 'date', 'detail'] as const) {
    const v = r[k].trim();
    if (v) out[k] = v;
  }
  if (r.status) out.status = r.status;
  return out;
}

/** คำยืนยันใต้ช่องวันที่: อ่านเป็นวันที่ได้ → แสดงแบบเต็ม พ.ศ. (กัน พ.ศ./ค.ศ. สลับ); อ่านไม่ได้ไม่เตือน เพราะหลักฐานอาจมีแค่ปี */
export function criminalDateHint(s: string): { text: string; warn: boolean } | null {
  if (!s.trim()) return null;
  const p = parseDateTime(s);
  return p ? { text: 'อ่านเป็น ' + formatThaiDate(p.ts, true), warn: false } : null;
}

// ---------- ร่างในหน้าต่างแก้ไข (ไม่มีส่วนที่ต้องใช้เบราว์เซอร์ จึงทดสอบแบบ unit ได้) ----------

export interface PersonDraft {
  idCard: string;
  label: string;
  address: string;
  phone: string;
  geo: string;
  note: string;
  photo?: string;
  criminal: CriminalDraft[];
}

export const draftOf = (n: AccountNote | undefined): PersonDraft => ({
  idCard: n?.idCard ? formatThaiId(n.idCard) : '', label: n?.label ?? '', address: n?.address ?? '', phone: n?.phone ?? '', geo: n?.geo ?? '', note: n?.note ?? '', photo: n?.photo,
  criminal: (n?.criminal ?? []).map(criminalDraftOf),
});

/**
 * ร่างใหม่จากค่าที่บันทึก (next) โดยคงคดีที่ยังไม่เคยถูกบันทึก (อยู่ใน cur แต่ไม่อยู่ทั้งใน next และใน prevSavedIds) ไว้
 * — แผงรายละเอียดบัญชีบันทึกทุกครั้งที่ออกจากช่อง ผลการบันทึกที่เริ่มก่อนกด "เพิ่มคดี" หรือก่อนพิมพ์ในคดีใหม่
 * จึงกลับมาโดยไม่มีคดีนั้น; คดีที่เคยบันทึกแล้วแต่หายจาก next (ถูกลบจากหน้าต่างอื่น) ไม่ถูกดึงกลับมา
 */
export function keepUnsavedCriminal(next: PersonDraft, cur: PersonDraft, prevSavedIds: readonly string[]): PersonDraft {
  const pending = cur.criminal.filter((r) => !prevSavedIds.includes(r.id) && !next.criminal.some((x) => x.id === r.id));
  return pending.length ? { ...next, criminal: [...next.criminal, ...pending] } : next;
}

/** id ของคดีที่บันทึกไว้ (ตรงกับ id ใน draftOf) */
export const savedCriminalIds = (n: AccountNote | undefined): string[] => draftOf(n).criminal.map((r) => r.id);

/** ค่าที่บันทึก: ค่าว่างแปลว่าลบ (setAccountNote ลบคีย์ที่ว่างให้); เลขบัตรครบ 13 หลักเก็บเป็นตัวเลขล้วน, พิกัดที่อ่านได้เก็บแบบมาตรฐาน */
export const noteOf = (d: PersonDraft): AccountNote => {
  const digits = thaiIdDigits(d.idCard.trim());
  const ll = parseLatLng(d.geo);
  const ph = parsePhones(d.phone);
  return {
    idCard: /^\d{13}$/.test(digits) ? digits : d.idCard.trim(),
    label: d.label.trim(),
    address: d.address.trim(),
    // อ่านได้ทุกเบอร์ → เก็บแบบมาตรฐาน; มีส่วนที่อ่านไม่ได้ → เก็บตามที่กรอก (ไม่ทิ้งข้อมูลจากหลักฐาน)
    phone: ph.bad.length ? d.phone.trim() : ph.ok.join(', '),
    geo: ll ? formatLatLng(ll) : d.geo.trim(),
    note: d.note.trim(),
    photo: d.photo ?? '',
    // คดีที่ว่างทั้งแถวไม่เก็บ; ไม่เหลือเลย → [] (setAccountNote ลบคีย์ให้)
    criminal: d.criminal.filter((r) => !isBlankCriminal(r)).map(criminalRecordOf),
  };
};

/** คำเตือน/คำยืนยันใต้ช่องเลขบัตร (ไม่บังคับ — ข้อมูลจากหลักฐานอาจไม่ครบ) */
export function idCardHint(s: string): { text: string; warn: boolean } | null {
  const d = thaiIdDigits(s.trim());
  if (!d) return null;
  if (!/^\d{13}$/.test(d)) return { text: 'ควรเป็นตัวเลข 13 หลัก', warn: true };
  return isValidThaiId(d) ? { text: 'รูปแบบถูกต้อง: ' + formatThaiId(d), warn: false } : { text: 'หลักตรวจสอบ (หลักสุดท้าย) ไม่ตรง — ตรวจทานการพิมพ์อีกครั้ง', warn: true };
}

/** คำเตือน/คำยืนยันใต้ช่องพิกัด */
export function geoHint(s: string): { text: string; warn: boolean } | null {
  if (!s.trim()) return null;
  const ll = parseLatLng(s);
  return ll ? { text: `ละติจูด ${ll.lat.toFixed(6)} · ลองจิจูด ${ll.lng.toFixed(6)}`, warn: false } : { text: 'ใส่เป็น ละติจูด, ลองจิจูด เช่น 13.756331, 100.501765', warn: true };
}


/** คำเตือน/คำยืนยันใต้ช่องเบอร์โทร */
export function phoneHint(s: string): { text: string; warn: boolean } | null {
  if (!s.trim()) return null;
  const { ok, bad } = parsePhones(s);
  if (bad.length) return { text: `ไม่ใช่รูปแบบเบอร์ไทย: ${bad.join(', ')} (มือถือ 10 หลัก / บ้าน 9 หลัก / +66)`, warn: true };
  return { text: (ok.length > 1 ? `${ok.length} เบอร์: ` : 'รูปแบบถูกต้อง: ') + ok.join(', '), warn: false };
}
