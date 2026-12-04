/**
 * Menu: runs the LINE API (self-register -> scan -> submit) against the real Sheet with a fake LINE account
 * that is treated as already verified. LINE itself is not called, so this works before LINE is set up.
 * It leaves one LineLog row (note "ทดสอบระบบ LINE") and one Staff row marked "ออกแล้ว" so its id is never reused.
 */
function testLineFlow() {
  // Bring sheets made by older versions up to date (all idempotent).
  setupSettings_();
  setupStaff_();
  setupRooms_();
  lineLogSheet_();

  const out = [];
  const check = (name, ok, detail) => out.push((ok ? '✓ ' : '✗ ') + name + (!ok && detail ? '  [' + detail + ']' : ''));
  const room = readRooms_().find((r) => r.active);
  if (!room) {
    notify_('ต้องมีอย่างน้อย 1 ห้องที่ใช้งานในแท็บ Rooms');
    return;
  }
  const fake = { ok: true, userId: 'Utest' + Utilities.getUuid().replace(/-/g, '').slice(0, 27), name: 'น้องทดสอบ 🌸' };
  try {
    const bad = JSON.parse(doPost({ postData: { contents: '{not json' } }).getContent());
    check('คำขอที่ไม่ใช่ JSON ถูกปฏิเสธ', bad.error === 'bad_request', JSON.stringify(bad));

    let r = apiMe_(fake, { room: room.code });
    check('LINE ใหม่: ระบบรู้ว่ายังไม่ลงทะเบียน และส่งชื่อ LINE มาให้ใส่ไว้ก่อน',
      r.ok && !r.registered && r.lineName === fake.name, JSON.stringify(r));

    r = apiSelfRegister_(fake, { name: ' ' });
    check('ไม่กรอกชื่อ: ลงทะเบียนไม่ได้', !r.ok && r.error === 'bad_name', JSON.stringify(r));

    r = apiSelfRegister_(fake, { name: '  ทดสอบ   ลงทะเบียนเอง ' });
    check('กรอกชื่อ: ลงทะเบียนสำเร็จทันที', r.ok && r.name === 'ทดสอบ ลงทะเบียนเอง', JSON.stringify(r));

    const mine = readStaff_().filter((s) => s.lineUserId === fake.userId);
    check('มีแถวใหม่ใน Staff 1 แถว สถานะทำงาน มีรหัสพนักงาน',
      mine.length === 1 && mine[0].active && /^S\d+$/.test(mine[0].id), JSON.stringify(mine));

    r = apiSelfRegister_(fake, { name: 'ชื่ออื่น' });
    check('ลงทะเบียนซ้ำ: ไม่สร้างแถวใหม่ และใช้ชื่อเดิม',
      r.ok && r.name === 'ทดสอบ ลงทะเบียนเอง' && readStaff_().filter((s) => s.lineUserId === fake.userId).length === 1,
      JSON.stringify(r));

    r = apiMe_(fake, { room: room.code });
    check('สแกนห้อง ' + room.code + ': รู้ชื่อและห้อง',
      r.ok && r.registered && r.name === 'ทดสอบ ลงทะเบียนเอง' && r.room && r.room.code === room.code, JSON.stringify(r));

    r = apiMe_(fake, { room: 'NO-SUCH-ROOM' });
    check('ห้องที่ไม่มีในระบบ: ไม่เปิดฟอร์ม', r.ok && r.room === null, JSON.stringify(r));

    const sent = apiSubmit_(fake, { room: room.code, results: { 'สบู่': APP.FAIL }, note: 'ทดสอบระบบ LINE (ลบได้)' });
    check('ส่งผลตรวจ (สบู่ไม่ผ่าน): บันทึกสำเร็จ', sent.ok && sent.failed.join() === 'สบู่', JSON.stringify(sent));

    const again = apiSubmit_(fake, { room: room.code, results: {}, note: '' });
    check('กดส่งซ้ำภายใน 1 นาที: ไม่บันทึกซ้ำ',
      again.ok && again.time === sent.time && again.failed.join() === 'สบู่', JSON.stringify(again));

    const ll = sheet_(APP.SHEETS.LINELOG);
    const last = ll.getRange(ll.getLastRow(), 1, 1, APP.LINELOG_HEADERS.length).getValues()[0];
    check('มีแถวใหม่ในแท็บ LineLog', last[5] === fake.userId && last[2] === mine[0].id, JSON.stringify(last.slice(0, 6)));

    const e = readDaily_().map[nowParts_().date + '|' + room.code];
    check('แท็บ Daily วันนี้มีห้องนี้', !!(e && (e.morning || e.afternoon || e.inspector)));

    const unbound = apiSubmit_({ ok: true, userId: 'Unobody', name: '' }, { room: room.code, results: {} });
    check('LINE ที่ไม่ได้ลงทะเบียน: ส่งไม่ได้', !unbound.ok && unbound.error === 'not_registered', JSON.stringify(unbound));
  } catch (err) {
    out.push('✗ ผิดพลาด: ' + (err && err.message ? err.message : err));
  } finally {
    // Keep the row (so the staff id is never reused) but switch it off and unbind the fake LINE account.
    const p = readStaff_().find((s) => s.lineUserId === fake.userId);
    if (p) {
      const sh = sheet_(APP.SHEETS.STAFF);
      sh.getRange(p.row, 6, 1, 2).setValues([[APP.STATUS_LEFT, 'แถวทดสอบระบบ (ปล่อยไว้ได้)']]);
      writeStaffLine_(p.row, '', '', '');
    }
  }
  const failed = out.filter((l) => l.indexOf('✗') === 0).length;
  console.log(out.join('\n')); // also kept in Executions > Cloud logs
  toast_(failed ? 'ทดสอบ LINE: ไม่ผ่าน ' + failed + ' ข้อ' : 'ทดสอบ LINE: ผ่านทุกข้อ (' + out.length + ' ข้อ)');
  notify_([
    'ทดสอบระบบ LINE (จำลอง ไม่ได้เรียก LINE จริง)',
    'ห้อง: ' + room.code,
    failed ? 'ไม่ผ่าน ' + failed + ' ข้อ' : 'ผ่านทุกข้อ',
    '',
  ].concat(out).concat(['', 'แถวทดสอบใน LineLog มีหมายเหตุ "ทดสอบระบบ LINE" ลบได้']).join('\n'));
}
