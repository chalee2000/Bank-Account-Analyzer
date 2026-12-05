// ชื่อ-นามสกุล ที่มา รูปบุคคล และประวัติคดีอาญาของบัญชี — ใช้ทั้งเมนูคลิกขวาบนผังเครือข่ายและแผงรายละเอียดบัญชี
import { useEffect, useRef, useState } from 'preact/hooks';
import { accounts, cs, notify, setAccountNote } from '../state';
import { bankDisplay, formatAccountNumber } from '../core/normalize';
import {
  blankCriminal, CRIMINAL_STATUSES, criminalDateHint, draftOf, geoHint, idCardHint, isBlankCriminal, noteOf, phoneHint,
  type CriminalDraft, type PersonDraft,
} from '../core/person';
import { newId, type CriminalStatus } from '../store/model';
import { imageFileToAvatar } from './avatar';
import { Field, Modal } from './common';
import { Icon } from './icons';

export { draftOf, geoHint, idCardHint, keepUnsavedCriminal, noteOf, phoneHint, savedCriminalIds, type PersonDraft } from '../core/person';

const Hint = ({ h }: { h: { text: string; warn: boolean } | null }) =>
  h ? <span class="tiny" style={{ color: h.warn ? 'var(--warning)' : 'var(--text-3)' }} role={h.warn ? 'alert' : undefined}>{h.text}</span> : null;

export function PersonPhoto({ src, size = 56, alt }: { src?: string; size?: number; alt: string }) {
  return src ? (
    <img class="person-photo" src={src} width={size} height={size} alt={alt} />
  ) : (
    <span class="person-photo empty" style={{ width: size + 'px', height: size + 'px' }} aria-hidden="true"><Icon name="user" size={Math.round(size * 0.45)} /></span>
  );
}

/**
 * ช่องกรอกชื่อ/ที่มา/รูป — ไม่บันทึกเอง: แจ้งผู้ใช้งานผ่าน onChange
 * onCommit: เรียกเมื่อควรบันทึกทันที (ออกจากช่องข้อความ หรือเปลี่ยน/ลบรูป) — ใช้ในแผงที่บันทึกอัตโนมัติ
 */
export function PersonFields(props: { draft: PersonDraft; onChange: (d: PersonDraft) => void; onCommit?: (d: PersonDraft) => void }) {
  const { draft } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const setPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const photo = await imageFileToAvatar(file);
      const next = { ...draft, photo };
      props.onChange(next);
      props.onCommit?.(next);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'err');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const removePhoto = () => {
    const next = { ...draft, photo: undefined };
    props.onChange(next);
    props.onCommit?.(next);
  };

  return (
    <div class="stack">
      <div
        class={'person-photo-row' + (drag ? ' drag' : '')}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void setPhoto(e.dataTransfer?.files?.[0]); }}
      >
        <PersonPhoto src={draft.photo} size={72} alt={draft.label ? `รูปของ ${draft.label}` : 'รูปบุคคล'} />
        <div class="stack tight">
          <div class="row wrap">
            <button type="button" class="btn sm" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Icon name="image" size={15} />{busy ? 'กำลังย่อรูป…' : draft.photo ? 'เปลี่ยนรูป' : 'ใส่รูปบุคคล'}
            </button>
            {draft.photo && <button type="button" class="btn sm ghost" onClick={removePhoto}><Icon name="trash" size={15} />ลบรูป</button>}
          </div>
          <span class="tiny muted">เลือกไฟล์หรือลากรูปมาวาง · ระบบตัดเป็นจัตุรัสและย่อให้เล็ก เก็บในเครื่องนี้เท่านั้น</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden aria-label="เลือกรูปบุคคล" onChange={(e) => void setPhoto((e.target as HTMLInputElement).files?.[0])} />
      </div>
      <label class="field">
        <span>เลขประจำตัวประชาชน</span>
        <input
          class="input" value={draft.idCard} placeholder="เช่น 1-2345-67890-12-3" inputMode="numeric" autocomplete="off" maxLength={20}
          onInput={(e) => props.onChange({ ...draft, idCard: (e.target as HTMLInputElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
        <Hint h={idCardHint(draft.idCard)} />
      </label>
      <Field label="ชื่อ-นามสกุล (ใช้แสดงแทนในทุกหน้า)">
        <input
          class="input" value={draft.label} placeholder="เช่น นายสมมติ ตัวอย่าง"
          onInput={(e) => props.onChange({ ...draft, label: (e.target as HTMLInputElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
      </Field>
      <Field label="ที่อยู่">
        <textarea
          class="textarea" rows={2} value={draft.address} placeholder="เช่น บ้านเลขที่ … ถนน … แขวง/ตำบล … เขต/อำเภอ … จังหวัด … รหัสไปรษณีย์"
          onInput={(e) => props.onChange({ ...draft, address: (e.target as HTMLTextAreaElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
      </Field>
      <label class="field">
        <span>เบอร์โทร</span>
        <input
          class="input" type="tel" value={draft.phone} placeholder="เช่น 081-234-5678 (หลายเบอร์คั่นด้วย ,)" autocomplete="off"
          onInput={(e) => props.onChange({ ...draft, phone: (e.target as HTMLInputElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
        <Hint h={phoneHint(draft.phone)} />
      </label>
      <label class="field">
        <span>พิกัดที่อยู่ (ละติจูด, ลองจิจูด)</span>
        <input
          class="input" value={draft.geo} placeholder="เช่น 13.756331, 100.501765 หรือวางลิงก์แผนที่ที่มีพิกัด" autocomplete="off"
          onInput={(e) => props.onChange({ ...draft, geo: (e.target as HTMLInputElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
        <Hint h={geoHint(draft.geo)} />
      </label>
      <Field label="ที่มา / หมายเหตุ">
        <textarea
          class="textarea" rows={3} value={draft.note} placeholder="เช่น ตามข้อมูล KYC เลขที่หนังสือ … / ภาพจาก CCTV วันที่ …"
          onInput={(e) => props.onChange({ ...draft, note: (e.target as HTMLTextAreaElement).value })}
          onBlur={() => props.onCommit?.(draft)}
        />
      </Field>
      <div class="tiny muted">เลขบัตร ชื่อ ที่อยู่ เบอร์โทร พิกัด และรูปเป็นข้อมูลที่ผู้สืบสวนบันทึกจากหลักฐานอื่น ระบบไม่ได้ยืนยันว่าเป็นเจ้าของหรือผู้ใช้บัญชีจริง — ควรระบุที่มาไว้เสมอ · เก็บในเครื่องนี้และในไฟล์คดีเข้ารหัสเท่านั้น</div>
      <CriminalHistory draft={draft} onChange={props.onChange} onCommit={props.onCommit} />
    </div>
  );
}

/** ประวัติคดีอาญา: หลายคดีต่อบุคคล แต่ละคดีมีเลขคดี วันที่ ข้อหา หน่วยงาน สถานะ และผลคดี/ที่มา */
function CriminalHistory(props: { draft: PersonDraft; onChange: (d: PersonDraft) => void; onCommit?: (d: PersonDraft) => void }) {
  const { draft } = props;
  const list = draft.criminal;
  const boxRef = useRef<HTMLDivElement>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [askDelete, setAskDelete] = useState<string | null>(null);

  // เพิ่มคดีแล้วเลื่อนไปและวางเคอร์เซอร์ที่ช่องแรกของคดีใหม่
  useEffect(() => {
    if (!focusId) return;
    const el = boxRef.current?.querySelector<HTMLInputElement>(`[data-rec="${focusId}"] input`);
    el?.focus();
    el?.scrollIntoView?.({ block: 'nearest' });
    setFocusId(null);
  }, [focusId]);

  const setRec = (id: string, patch: Partial<CriminalDraft>) =>
    ({ ...draft, criminal: list.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const edit = (id: string, patch: Partial<CriminalDraft>) => props.onChange(setRec(id, patch));
  const add = () => {
    const r = blankCriminal(newId('cr_'));
    props.onChange({ ...draft, criminal: [...list, r] });
    setFocusId(r.id);
  };
  const remove = (id: string) => {
    const next = { ...draft, criminal: list.filter((r) => r.id !== id) };
    setAskDelete(null);
    props.onChange(next);
    props.onCommit?.(next);
  };
  const commit = () => props.onCommit?.(draft);

  return (
    <section class="stack tight crime-history" aria-labelledby="crime-history-h" ref={boxRef}>
      <div class="row">
        <h4 id="crime-history-h" class="grow">ประวัติคดีอาญา{list.length ? ` (${list.length} คดี)` : ''}</h4>
        <button type="button" class="btn sm" onClick={add}><Icon name="plus" size={15} />เพิ่มคดี</button>
      </div>
      {!list.length && <div class="tiny muted">ยังไม่มีบันทึก — กด “เพิ่มคดี” เมื่อพบประวัติจากหลักฐานหรือระบบทะเบียนประวัติ</div>}
      {list.map((r, i) => {
        const date = criminalDateHint(r.date);
        return (
          <div key={r.id} class="crime-rec" data-rec={r.id} role="group" aria-label={`คดีที่ ${i + 1}`}>
            <div class="row">
              <b class="grow small">คดีที่ {i + 1}</b>
              {askDelete === r.id ? (
                <span class="row" role="group" aria-label={`ยืนยันลบคดีที่ ${i + 1}`}>
                  <span class="tiny" style="color:var(--warning)">ลบคดีนี้?</span>
                  <button type="button" class="btn sm danger" onClick={() => remove(r.id)}>ลบ</button>
                  <button type="button" class="btn sm ghost" onClick={() => setAskDelete(null)}>ยกเลิก</button>
                </span>
              ) : (
                <button
                  type="button" class="btn sm ghost icon" title={`ลบคดีที่ ${i + 1}`} aria-label={`ลบคดีที่ ${i + 1}`}
                  onClick={() => (isBlankCriminal(r) ? remove(r.id) : setAskDelete(r.id))}
                ><Icon name="trash" size={15} /></button>
              )}
            </div>
            <div class="crime-grid">
              <Field label="เลขคดี">
                <input class="input" value={r.caseNo} placeholder="เช่น คดีอาญาที่ 123/2567" autocomplete="off"
                  onInput={(e) => edit(r.id, { caseNo: (e.target as HTMLInputElement).value })} onBlur={commit} />
              </Field>
              <label class="field">
                <span>วันที่</span>
                <input class="input" value={r.date} placeholder="เช่น 12/01/2567" autocomplete="off"
                  onInput={(e) => edit(r.id, { date: (e.target as HTMLInputElement).value })} onBlur={commit} />
                <Hint h={date} />
              </label>
            </div>
            <Field label="ข้อหา">
              <input class="input" value={r.charge} placeholder="เช่น ร่วมกันฉ้อโกงประชาชน / ฟอกเงิน" autocomplete="off"
                onInput={(e) => edit(r.id, { charge: (e.target as HTMLInputElement).value })} onBlur={commit} />
            </Field>
            <div class="crime-grid">
              <Field label="สถานีตำรวจ / หน่วยงาน">
                <input class="input" value={r.agency} placeholder="เช่น สภ.สมมติ / ศาลอาญา" autocomplete="off"
                  onInput={(e) => edit(r.id, { agency: (e.target as HTMLInputElement).value })} onBlur={commit} />
              </Field>
              <Field label="สถานะคดี">
                <select class="select" value={r.status}
                  onChange={(e) => {
                    const next = setRec(r.id, { status: (e.target as HTMLSelectElement).value as CriminalStatus | '' });
                    props.onChange(next);
                    props.onCommit?.(next);
                  }}>
                  <option value="">ไม่ระบุ</option>
                  {CRIMINAL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
            </div>
            <Field label="ผลคดี / โทษ / ที่มาของข้อมูล">
              <textarea class="textarea" rows={2} value={r.detail} placeholder="เช่น จำคุก 1 ปี รอลงอาญา · ตามหนังสือ … เลขที่ … ลงวันที่ …"
                onInput={(e) => edit(r.id, { detail: (e.target as HTMLTextAreaElement).value })} onBlur={commit} />
            </Field>
          </div>
        );
      })}
      <div class="tiny muted">ประวัติคดีเป็นข้อมูลประกอบจากแหล่งอื่น ไม่ใช่หลักฐานว่าบุคคลนี้กระทำผิดในเรื่องที่กำลังสืบสวน · คดีที่ยังไม่ถึงที่สุด ต้องสันนิษฐานไว้ก่อนว่าผู้ต้องหา/จำเลยไม่มีความผิด · ไม่ถูกนำไปใช้ในการวิเคราะห์หรือใส่ในรายงานโดยอัตโนมัติ</div>
    </section>
  );
}

/** หน้าต่างจากเมนูคลิกขวาบนผัง: แก้แล้วกดบันทึกครั้งเดียว */
export function PersonModal({ id, onClose }: { id: string; onClose: () => void }) {
  const a = accounts.value[id];
  const [draft, setDraft] = useState<PersonDraft>(() => draftOf(cs.value?.accountNotes[id]));
  const [saving, setSaving] = useState(false);
  if (!a) return null;
  const save = async () => {
    setSaving(true);
    try {
      await setAccountNote(id, noteOf(draft));
      notify('บันทึกข้อมูลบุคคลแล้ว');
      onClose();
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title="ข้อมูลบุคคล" onClose={onClose} footer={<>
      <button class="btn" onClick={onClose}>ยกเลิก</button>
      <button class="btn primary" disabled={saving} onClick={save}>บันทึก</button>
    </>}>
      <div class="stack">
        <div class="person-account">
          <b>{a.number ? formatAccountNumber(a.number) : 'ไม่ทราบเลขบัญชี'}</b>{a.bank ? ' · ' + bankDisplay(a.bank) : ''}
          {a.name && <div class="small secondary">ชื่อบัญชีตามข้อมูลธนาคาร: {a.name}</div>}
        </div>
        <PersonFields draft={draft} onChange={setDraft} />
      </div>
    </Modal>
  );
}
