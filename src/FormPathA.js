/**
 * ทาง A: Google Form + PIN 4 หลัก  ** ปิดใช้งานอยู่ ** (ตัดสินใจใช้ LINE อย่างเดียว 4 ธ.ค. 2026)
 * Nothing here is on the menu or called by setup anymore, except getForm_ (used to close the old form).
 * Kept so path A can be switched back on: add 'refreshForm' / 'fillMissingPins' back to the menu,
 * call getOrCreateForm_ + syncForm_ from setup, and re-create the onFormSubmitHandler trigger.
 * Records.js still reads the old Log tab so historical form submissions stay in Daily.
 */

function getForm_() {
  const id = props_().getProperty('FORM_ID');
  if (!id) return null;
  try {
    return FormApp.openById(id);
  } catch (e) {
    return null;
  }
}

function getOrCreateForm_() {
  const existing = getForm_();
  if (existing) return existing;
  const ss = ss_();
  const form = FormApp.create(APP.FORM_FILE_NAME);
  form.setTitle(APP.FORM_TITLE)
    .setDescription(APP.FORM_DESCRIPTION)
    .setConfirmationMessage(APP.CONFIRMATION)
    .setCollectEmail(false)
    .setAllowResponseEdits(false)
    .setLimitOneResponsePerUser(false)
    .setShowLinkToRespondAgain(false)
    .setProgressBar(false)
    .setPublishingSummary(false);
  const room = form.addListItem().setTitle(APP.Q.ROOM).setHelpText('ใส่มาจาก QR แล้ว ไม่ต้องเปลี่ยน').setRequired(true);
  room.setChoiceValues(['(ยังไม่มีห้อง)']);
  const pin = form.addTextItem().setTitle(APP.Q.PIN).setHelpText('กดรหัสของตัวเอง 4 ตัว').setRequired(true);
  const grid = form.addGridItem().setTitle(APP.Q.GRID)
    .setHelpText('ตั้งเป็น "' + APP.PASS + '" ไว้ให้แล้ว แตะ "' + APP.FAIL + '" เฉพาะข้อที่มีปัญหา')
    .setRows(APP.ITEMS).setColumns([APP.PASS, APP.FAIL]);
  const note = form.addParagraphTextItem().setTitle(APP.Q.NOTE);
  props_().setProperties({
    FORM_ID: form.getId(),
    ITEM_ROOM: String(room.getId()),
    ITEM_PIN: String(pin.getId()),
    ITEM_GRID: String(grid.getId()),
    ITEM_NOTE: String(note.getId()),
  });
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  const log = findFormSheet_(form);
  if (log) {
    if (!ss.getSheetByName(APP.SHEETS.LOG)) log.setName(APP.SHEETS.LOG);
    protectLog_(log);
  }
  return form;
}

function findFormSheet_(form) {
  const id = form.getId();
  const sheets = ss_().getSheets();
  return sheets.find((s) => { const u = s.getFormUrl(); return u && u.indexOf(id) >= 0; })
    || sheets.find((s) => s.getFormUrl())
    || null;
}

function protectLog_(sh) {
  if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return;
  const p = sh.protect().setDescription('Log: ฟอร์มเขียนลงเอง ห้ามแก้ด้วยมือ');
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
}

/** The housekeepers are not on the school domain, so the form must not ask them to sign in. */
function applyAccess_(form) {
  const problems = [];
  try {
    form.setRequireLogin(false);
  } catch (e) {
    problems.push('ปิด "ต้อง login" ไม่สำเร็จ: ' + e.message);
  }
  try {
    if (typeof form.setPublished === 'function') form.setPublished(true);
  } catch (e) {
    problems.push('เผยแพร่ฟอร์มไม่สำเร็จ: ' + e.message);
  }
  try {
    if (form.requiresLogin()) problems.push('ฟอร์มยังบังคับ login ผู้ใช้ในโดเมนอยู่');
  } catch (e) {
    // requiresLogin is only available on Workspace accounts
  }
  return problems;
}

function refreshForm() {
  const form = getForm_();
  if (!form) {
    notify_('ยังไม่ได้ติดตั้ง ให้กดเมนู ระบบห้องน้ำ > ติดตั้งระบบ ก่อน');
    return;
  }
  const r = syncForm_(form);
  notify_(['อัปเดตแล้ว: ห้องที่ใช้งาน ' + r.rooms + ' ห้อง, รหัสที่ใช้ได้ ' + r.pins + ' คน']
    .concat(syncWarnings_(r)).join('\n'));
}

/** Push Rooms -> dropdown + QR links (form and LINE) and Staff -> PIN validation. */
function syncForm_(form) {
  const p = props_().getProperties();
  ensureStaffIds_();
  const rooms = readRooms_();
  const staff = readStaff_();
  const active = rooms.filter((r) => r.active);
  const roomItem = form.getItemById(Number(p.ITEM_ROOM)).asListItem();
  const pinItem = form.getItemById(Number(p.ITEM_PIN)).asTextItem();
  const gridItem = form.getItemById(Number(p.ITEM_GRID)).asGridItem();

  roomItem.setChoiceValues(active.length ? active.map(roomChoiceText) : ['(ยังไม่มีห้อง)']);

  const activePins = staff.filter((s) => s.active && /^\d{4}$/.test(s.pin)).map((s) => s.pin);
  const pattern = buildPinPattern(activePins);
  if (pattern) {
    pinItem.setValidation(FormApp.createTextValidation()
      .setHelpText('รหัสไม่ถูกต้อง ลองกดใหม่')
      .requireTextMatchesPattern(pattern)
      .build());
  } else {
    pinItem.clearValidation();
  }

  const sh = sheet_(APP.SHEETS.ROOMS);
  const n = sh.getLastRow();
  const liffId = readSettings_().liffId;
  if (n >= 2) {
    const C = APP.ROOM_COL;
    const links = sh.getRange(2, C.FORM_LINK, n - 1, 2).getValues();
    for (const r of rooms) {
      links[r.row - 2][0] = r.active
        ? form.createResponse()
          .withItemResponse(roomItem.createResponse(roomChoiceText(r)))
          .withItemResponse(gridItem.createResponse(gridAnswersForRoom(r.hasUrinal)))
          .toPrefilledUrl()
        : '';
      links[r.row - 2][1] = r.active ? lineRoomLink(liffId, r.code) : '';
    }
    sh.getRange(2, C.FORM_LINK, n - 1, 2).setValues(links);
  }

  setSetting_(APP.SETTINGS.FORM_URL, form.getPublishedUrl());
  setSetting_(APP.SETTINGS.FORM_EDIT_URL, form.getEditUrl());
  const webUrl = ScriptApp.getService().getUrl();
  if (webUrl) setSetting_(APP.SETTINGS.WEBAPP_URL, webUrl);

  const codes = rooms.map((r) => r.code);
  return {
    rooms: active.length,
    pins: activePins.length,
    dupPins: findDuplicatePins(staff.map((s) => s.pin)),
    dupRooms: codes.filter((c, i) => codes.indexOf(c) !== i),
    noPin: staff.filter((s) => s.active && !/^\d{4}$/.test(s.pin)).map((s) => s.name),
    access: applyAccess_(form),
  };
}

function syncWarnings_(r) {
  const w = [];
  if (r.dupPins.length) w.push('PIN ซ้ำ: ' + r.dupPins.join(', ') + ' (ระบบแยกไม่ได้ว่าใครทำ)');
  if (r.dupRooms.length) w.push('รหัสห้องซ้ำ: ' + r.dupRooms.join(', '));
  if (r.noPin.length) w.push('ยังไม่มี PIN 4 หลัก: ' + r.noPin.join(', '));
  if (r.access.length) {
    w.push(r.access.join('\n'));
    w.push('ให้เปิดฟอร์ม > เผยแพร่แล้ว > ผู้ตอบ > จัดการ > "ทุกคนที่มีลิงก์" ถ้าไม่มีตัวเลือกนี้ ต้องให้ IT ของโรงเรียนเปิดสิทธิ์');
  }
  return w.length ? ['', 'ต้องแก้:'].concat(w) : [];
}

/** Menu: give every listed person without a PIN a new unique one. Never reuses a PIN. */
function fillMissingPins() {
  const sh = sheet_(APP.SHEETS.STAFF);
  const staff = readStaff_();
  const used = new Set(staff.map((s) => s.pin).filter(Boolean));
  const log = logSheet_();
  if (log && log.getLastRow() >= 2) {
    const cols = logColumns_(log.getRange(1, 1, 1, log.getLastColumn()).getValues()[0].map(String));
    log.getRange(2, cols.pin + 1, log.getLastRow() - 1, 1).getValues()
      .forEach((r) => { const p = normalizePin(r[0]); if (p) used.add(p); });
  }
  const added = [];
  for (const s of staff) {
    if (s.pin || !(s.nick || s.full)) continue;
    const p = randomPin(used);
    used.add(p);
    sh.getRange(s.row, 1).setNumberFormat('@').setValue(p);
    added.push(s.name + ' = ' + p);
  }
  if (!added.length) {
    notify_('ทุกคนมี PIN แล้ว');
    return;
  }
  const form = getForm_();
  if (form) syncForm_(form);
  notify_('สร้าง PIN ให้ ' + added.length + ' คน' + (form ? ' และอัปเดตฟอร์มแล้ว' : '') + ':\n' + added.join('\n'));
}

