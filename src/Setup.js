/** Menu, one-time setup, and LINE QR links. Path A (Google Form + PIN) lives in FormPathA.js, switched off. */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ระบบห้องน้ำ')
    .addItem('ติดตั้งระบบ (ครั้งแรก หรือซ่อมของที่หาย)', 'setup')
    .addItem('อัปเดตลิงก์ QR (หลังแก้ Rooms)', 'refreshLinks')
    .addItem('พิมพ์ป้าย QR ติดห้องน้ำ', 'showQrSigns')
    .addSeparator()
    .addItem('LINE: ยกเลิกการผูก (คลิกแถวใน Staff ก่อน)', 'unbindLine')
    .addItem('LINE: ทดสอบระบบ (จำลอง ไม่ใช้ LINE จริง)', 'testLineFlow')
    .addSeparator()
    .addItem('อัปเดต Dashboard', 'refreshDashboard')
    .addItem('สร้างรายงานรายเดือน', 'buildMonthly')
    .addItem('คำนวณ Daily ใหม่จาก Log', 'rebuildDaily')
    .addSeparator()
    .addItem('ทดสอบส่งแจ้งเตือน', 'testAlert')
    .addToUi();
}

/** Safe to run again: it only creates what is missing and never deletes data. */
function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(APP.TZ);
  setupSettings_();
  setupStaff_();
  setupRooms_();
  setupDaily_();
  lineLogSheet_();
  ensureMonthlySheet_();
  retireFormPath_();
  const links = syncLineLinks_();
  installTriggers_();
  refreshDashboard_(loadContext_(), readDaily_().map);
  removeEmptyDefaultSheets_();
  orderSheets_();
  notify_([
    'ติดตั้งเสร็จแล้ว (ใช้ LINE อย่างเดียว)',
    '',
    'ขั้นต่อไป:',
    '1. ใส่ห้องจริงในแท็บ Rooms (แถวตัวอย่าง A1-M, A1-F, A1-D ลบได้)',
    '2. เมนู ระบบห้องน้ำ > อัปเดตลิงก์ QR',
    '3. เมนู ระบบห้องน้ำ > พิมพ์ป้าย QR ติดห้องน้ำ แล้วติดทุกห้อง',
    '4. แม่บ้านสแกน QR ครั้งแรก กรอกชื่อ แล้วใช้ได้เลย ไม่ต้องให้หัวหน้าทำอะไร',
    '5. ใส่อีเมลแจ้งเตือนในแท็บ Settings แล้วกด ทดสอบส่งแจ้งเตือน',
  ].concat(linkWarnings_(links)).join('\n'));
}

/** Creates the sheet with a header row if it doesn't exist. isNew = just created. */
function ensureSheet_(name, headers, widths) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  const isNew = !sh;
  if (isNew) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground(APP.COLORS.header).setFontColor('#ffffff').setWrap(true);
    sh.setFrozenRows(1);
    (widths || []).forEach((w, i) => { if (w) sh.setColumnWidth(i + 1, w); });
  }
  return { sh: sh, isNew: isNew };
}

function setupSettings_() {
  const S = APP.SETTINGS;
  const D = APP.DEFAULTS;
  const sh = ensureSheet_(APP.SHEETS.SETTINGS, ['ตั้งค่า', 'ค่า', 'คำอธิบาย'], [200, 320, 420]).sh;
  const defaults = [
    [S.CUTOFF, D.CUTOFF, 'ส่งก่อนเวลานี้ = รอบเช้า ตั้งแต่เวลานี้ = รอบบ่าย'],
    [S.MORNING_DUE, D.MORNING_DUE, 'เลยเวลานี้แล้วห้องไหนยังไม่มีรอบเช้า = แดง และแจ้งเตือน'],
    [S.AFTERNOON_DUE, D.AFTERNOON_DUE, 'เหมือนกันสำหรับรอบบ่าย'],
    [S.WORKDAYS, D.WORKDAYS, '1 = จันทร์ ... 7 = อาทิตย์  วันอื่นไม่แจ้งเตือน'],
    [S.EMAILS, '', 'คั่นหลายอีเมลด้วย ,  เว้นว่าง = ไม่ส่งอีเมล'],
    [S.WEBHOOK, '', 'webhook ของห้องแชต Google Chat  เว้นว่าง = ไม่ส่ง'],
    [S.FORM_URL, '', 'ระบบใส่ให้'],
    [S.FORM_EDIT_URL, '', 'ระบบใส่ให้ (สำหรับคนดูแลเท่านั้น)'],
    [S.LIFF_ID, '', 'LIFF ที่ใช้ทำลิงก์ QR (จาก LINE Developers > LINE Login channel > LIFF)'],
    [S.LIFF_ID_GAS, '', 'LIFF ที่ Endpoint URL = ลิงก์ web app (/exec) ใช้เปิดหน้าใน Apps Script ปกติใส่ค่าเดียวกับบรรทัดบน'],
    [S.LINE_CHANNEL_ID, '', 'Channel ID ของ LINE Login channel (ตัวเลข 10 หลัก)'],
    [S.WEBAPP_URL, '', 'ระบบใส่ให้หลัง Deploy web app'],
  ];
  const n = sh.getLastRow();
  const have = n < 2 ? [] : sh.getRange(2, 1, n - 1, 1).getDisplayValues().map((r) => r[0].trim());
  const missing = defaults.filter((d) => have.indexOf(d[0]) < 0);
  if (missing.length) {
    const r = sh.getLastRow() + 1;
    sh.getRange(r, 2, missing.length, 1).setNumberFormat('@'); // keep "12:00" as text
    sh.getRange(r, 1, missing.length, 3).setValues(missing);
    sh.getRange(r, 3, missing.length, 1).setFontColor('#757575');
  }
}

function setupStaff_() {
  const res = ensureSheet_(APP.SHEETS.STAFF, APP.STAFF_HEADERS, [80, 140, 200, 110, 110, 100, 240, 110, 260, 140, 200]);
  const sh = res.sh;
  ensureHeaders_(sh, APP.STAFF_HEADERS);
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('H:K').setNumberFormat('@');
  sh.getRange('A1').clearNote();
  sh.getRange('C1').setNote('แม่บ้านลงทะเบียนเองผ่าน LINE ระบบเพิ่มแถวให้\nแก้ชื่อหรือบทบาท (แม่บ้าน / ผู้ตรวจ) ได้ตลอด\nคนที่ออก: เปลี่ยนสถานะเป็น "ออกแล้ว"');
  const list = (values) => SpreadsheetApp.newDataValidation().requireValueInList(values, true).build();
  sh.getRange('D2:D500').setDataValidation(list([APP.ROLE_CLEANER, APP.ROLE_INSPECTOR]));
  sh.getRange('F2:F500').setDataValidation(list([APP.STATUS_ACTIVE, APP.STATUS_LEFT]));
  if (!sh.isColumnHiddenByUser(APP.STAFF_COL.PIN)) sh.hideColumns(APP.STAFF_COL.PIN); // PIN is only for path A
  ensureStaffIds_();
}

function setupRooms_() {
  const res = ensureSheet_(APP.SHEETS.ROOMS, APP.ROOM_HEADERS, [90, 160, 60, 140, 100, 100, 80, 300, 300]);
  const sh = res.sh;
  ensureHeaders_(sh, APP.ROOM_HEADERS);
  sh.getRange('C:C').setNumberFormat('@');
  sh.getRange('A1').setNote('รหัสห้องห้ามซ้ำ และห้ามมีตัว ·\nแก้แล้วกดเมนู ระบบห้องน้ำ > อัปเดตลิงก์ QR');
  if (!sh.isColumnHiddenByUser(APP.ROOM_COL.FORM_LINK)) sh.hideColumns(APP.ROOM_COL.FORM_LINK); // path A only
  sh.getRange('E2:E500').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(APP.ROOM_TYPES, true).build());
  sh.getRange('F2:G500').insertCheckboxes();
  sh.getRange('H2:I500').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  // Checkbox columns count as content, so look for actual room codes before adding samples.
  const hasRooms = sh.getRange('A2:A').getDisplayValues().some((r) => r[0].trim());
  if (!hasRooms) { // empty list: add sample rooms to test with
    sh.getRange(2, 1, 3, 7).setValues([
      ['A1-M', 'อาคาร A', '1', '', 'ชาย', true, true],
      ['A1-F', 'อาคาร A', '1', '', 'หญิง', false, true],
      ['A1-D', 'อาคาร A', '1', '', 'คนพิเศษ', false, true],
    ]);
  }
}

function setupDaily_() {
  const sh = ensureSheet_(APP.SHEETS.DAILY, APP.DAILY_HEADERS,
    [95, 80, 220, 70, 110, 160, 70, 110, 160, 70, 110, 160, 260, 70]).sh;
  sh.getRange('A:M').setNumberFormat('@'); // keep dates and times as plain text
  if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    sh.protect().setDescription('Daily: ระบบเขียนเอง').setWarningOnly(true);
  }
}

/** The Staff row the supervisor clicked, or null with a message shown. */
function selectedStaff_() {
  const sh = ss_().getActiveSheet();
  if (sh.getName() !== APP.SHEETS.STAFF) {
    notify_('ไปที่แท็บ Staff แล้วคลิกแถวของคนนั้นก่อน');
    return null;
  }
  ensureStaffIds_();
  const row = sh.getActiveRange().getRow();
  const person = readStaff_().find((s) => s.row === row);
  if (!person) {
    notify_('แถวที่เลือกไม่มีรายชื่อ');
    return null;
  }
  return person;
}

/** Menu: forget the LINE account bound to the selected person (new phone, left, mistake). */
function unbindLine() {
  const person = selectedStaff_();
  if (!person) return;
  if (!person.lineUserId) {
    notify_(person.name + ' ยังไม่ได้ผูก LINE');
    return;
  }
  writeStaffLine_(person.row, '', '', '');
  notify_('ยกเลิกการผูก LINE ของ ' + person.name + ' แล้ว ครั้งต่อไปที่สแกน ระบบจะให้ลงทะเบียนใหม่');
}

/** Path A is off: close the old Google Form (not deleted) and hide what only it used. */
function retireFormPath_() {
  const form = getForm_();
  if (form) {
    try {
      if (form.isAcceptingResponses()) {
        form.setCustomClosedFormMessage('เลิกใช้ฟอร์มนี้แล้ว ให้สแกน QR LINE ที่ติดในห้องน้ำแทน');
        form.setAcceptingResponses(false);
      }
    } catch (e) {
      console.error('ปิดฟอร์มไม่สำเร็จ', e);
    }
  }
  const log = ss_().getSheetByName(APP.SHEETS.LOG);
  if (log && !log.isSheetHidden()) log.hideSheet(); // old form answers stay; rebuildDaily still reads them
  const st = sheet_(APP.SHEETS.SETTINGS);
  const n = st.getLastRow();
  if (n >= 2) {
    const S = APP.SETTINGS;
    const hide = [S.FORM_URL, S.FORM_EDIT_URL, S.WEBAPP_URL];
    st.getRange(2, 1, n - 1, 1).getDisplayValues().forEach((r, i) => {
      if (hide.indexOf(r[0].trim()) >= 0) st.hideRows(i + 2);
    });
  }
}

/** Rooms -> LINE QR link per active room (column "ลิงก์ QR LINE"). */
function syncLineLinks_() {
  ensureStaffIds_();
  const liffId = readSettings_().liffId;
  const rooms = readRooms_();
  const sh = sheet_(APP.SHEETS.ROOMS);
  const n = sh.getLastRow();
  if (n >= 2) {
    const col = APP.ROOM_COL.LINE_LINK;
    const links = sh.getRange(2, col, n - 1, 1).getValues();
    for (const r of rooms) links[r.row - 2][0] = r.active ? lineRoomLink(liffId, r.code) : '';
    sh.getRange(2, col, n - 1, 1).setValues(links);
  }
  const codes = rooms.map((r) => r.code);
  return {
    rooms: rooms.filter((r) => r.active).length,
    hasLiff: !!liffId,
    dupRooms: codes.filter((c, i) => codes.indexOf(c) !== i),
  };
}

function linkWarnings_(r) {
  const w = [];
  if (!r.hasLiff) w.push('ยังไม่ได้ใส่ "' + APP.SETTINGS.LIFF_ID + '" ในแท็บ Settings จึงยังไม่มีลิงก์ LINE');
  if (r.dupRooms.length) w.push('รหัสห้องซ้ำ: ' + r.dupRooms.join(', '));
  return w.length ? ['', 'ต้องแก้:'].concat(w) : [];
}

/** Menu: rebuild the LINE QR links after editing Rooms. */
function refreshLinks() {
  const r = syncLineLinks_();
  notify_(['อัปเดตลิงก์ QR แล้ว: ห้องที่ใช้งาน ' + r.rooms + ' ห้อง', 'อย่าลืมพิมพ์ป้าย QR ใหม่สำหรับห้องที่เพิ่ม']
    .concat(linkWarnings_(r)).join('\n'));
}

function installTriggers_() {
  const handlers = ['onFormSubmitHandler', 'checkOverdue'];
  for (const t of ScriptApp.getProjectTriggers()) {
    if (handlers.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('checkOverdue').timeBased().everyMinutes(30).create();
}

function removeEmptyDefaultSheets_() {
  const ss = ss_();
  const ours = Object.keys(APP.SHEETS).map((k) => APP.SHEETS[k]);
  for (const sh of ss.getSheets()) {
    if (ss.getSheets().length <= 1) break;
    if (ours.indexOf(sh.getName()) >= 0 || sh.getFormUrl()) continue;
    if (sh.getLastRow() === 0 && sh.getLastColumn() === 0) ss.deleteSheet(sh);
  }
}

function orderSheets_() {
  const ss = ss_();
  const order = [APP.SHEETS.DASH, APP.SHEETS.LINELOG, APP.SHEETS.DAILY, APP.SHEETS.MONTHLY,
    APP.SHEETS.STAFF, APP.SHEETS.ROOMS, APP.SHEETS.SETTINGS];
  let pos = 1;
  for (const name of order) {
    const sh = ss.getSheetByName(name);
    if (!sh) continue;
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(pos++);
  }
  const dash = ss.getSheetByName(APP.SHEETS.DASH);
  if (dash) ss.setActiveSheet(dash);
}
