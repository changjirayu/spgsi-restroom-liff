/** Reading and writing the spreadsheet tabs. */

function props_() {
  return PropertiesService.getScriptProperties();
}

function ss_() {
  return SpreadsheetApp.getActive();
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบแท็บ ' + name + ' ให้กดเมนู ระบบห้องน้ำ > ติดตั้งระบบ ก่อน');
  return sh;
}

function fmt_(d, pattern) {
  return Utilities.formatDate(d, APP.TZ, pattern);
}

/** Current date/time in Bangkok. dow: 1 = Monday ... 7 = Sunday. */
function nowParts_() {
  const d = new Date();
  const time = fmt_(d, 'HH:mm');
  return { date: fmt_(d, 'yyyy-MM-dd'), time: time, minute: parseHHMM(time), dow: Number(fmt_(d, 'u')) };
}

function thaiDate_(isoDate) {
  const p = isoDate.split('-');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function notify_(msg) {
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    console.log(msg); // run from the editor or a trigger: no dialog available
  }
}

function toast_(msg) {
  try {
    ss_().toast(msg, 'ระบบห้องน้ำ', 8);
  } catch (e) {
    console.log(msg);
  }
}

function isTrue_(v) {
  return v === true || String(v).trim().toUpperCase() === 'TRUE';
}

function readSettings_() {
  const sh = sheet_(APP.SHEETS.SETTINGS);
  const n = sh.getLastRow();
  return settingsFromPairs(n < 2 ? [] : sh.getRange(2, 1, n - 1, 2).getDisplayValues());
}

function setSetting_(label, value) {
  const sh = sheet_(APP.SHEETS.SETTINGS);
  const n = sh.getLastRow();
  const labels = n < 2 ? [] : sh.getRange(2, 1, n - 1, 1).getDisplayValues().map((r) => r[0].trim());
  const i = labels.indexOf(label);
  const row = i >= 0 ? i + 2 : n + 1;
  if (i < 0) sh.getRange(row, 1).setValue(label);
  sh.getRange(row, 2).setNumberFormat('@').setValue(value);
}

function readRooms_() {
  const sh = sheet_(APP.SHEETS.ROOMS);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, APP.ROOM_HEADERS.length).getValues()
    .map((r, i) => ({
      row: i + 2,
      code: String(r[0]).trim(),
      location: String(r[1]).trim(),
      floor: String(r[2]).trim(),
      dept: String(r[3]).trim(),
      type: String(r[4]).trim(),
      hasUrinal: isTrue_(r[5]),
      active: isTrue_(r[6]),
    }))
    .filter((r) => r.code);
}

function readStaff_() {
  const sh = sheet_(APP.SHEETS.STAFF);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, APP.STAFF_HEADERS.length).getValues()
    .map((r, i) => {
      const s = {
        row: i + 2,
        pin: normalizePin(r[0]),
        nick: String(r[1]).trim(),
        full: String(r[2]).trim(),
        role: String(r[3]).trim() || APP.ROLE_CLEANER,
        company: String(r[4]).trim(),
        status: String(r[5]).trim(),
        id: String(r[APP.STAFF_COL.ID - 1]).trim(),
        lineUserId: String(r[APP.STAFF_COL.LINE_ID - 1]).trim(),
      };
      s.name = s.nick || s.full || s.pin;
      s.active = s.status !== APP.STATUS_LEFT;
      return s;
    })
    .filter((s) => s.pin || s.nick || s.full);
}

function staffByPin_(staff) {
  const m = {};
  for (const s of staff) if (s.pin && !m[s.pin]) m[s.pin] = { id: s.id, name: s.name, role: s.role };
  return m;
}

function staffById_(staff) {
  const m = {};
  for (const s of staff) if (s.id && !m[s.id]) m[s.id] = { id: s.id, name: s.name, role: s.role };
  return m;
}

/** Gives every listed person without one an internal id (S001...). Ids are never reused. */
function ensureStaffIds_() {
  const sh = sheet_(APP.SHEETS.STAFF);
  const staff = readStaff_();
  const ids = staff.map((s) => s.id);
  for (const s of staff) {
    if (s.id) continue;
    const id = nextStaffId(ids);
    ids.push(id);
    sh.getRange(s.row, APP.STAFF_COL.ID).setValue(id);
  }
}

function writeStaffLine_(row, userId, at, by) {
  sheet_(APP.SHEETS.STAFF).getRange(row, APP.STAFF_COL.LINE_ID, 1, 3).setNumberFormat('@').setValues([[userId, at, by]]);
}

/** Adds any missing header cells at the end of row 1 (for sheets made by older versions). */
function ensureHeaders_(sh, headers) {
  const have = sh.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
  headers.forEach((hd, i) => {
    if (have[i]) return;
    sh.getRange(1, i + 1).setValue(hd).setFontWeight('bold')
      .setBackground(APP.COLORS.header).setFontColor('#ffffff').setWrap(true);
  });
}

function lineLogSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(APP.SHEETS.LINELOG);
  if (sh) return sh;
  sh = ss.insertSheet(APP.SHEETS.LINELOG);
  sh.getRange(1, 1, 1, APP.LINELOG_HEADERS.length).setValues([APP.LINELOG_HEADERS])
    .setFontWeight('bold').setBackground(APP.COLORS.header).setFontColor('#ffffff');
  sh.setFrozenRows(1);
  const p = sh.protect().setDescription('LineLog: ระบบเขียนลงเอง ห้ามแก้ด้วยมือ');
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
  return sh;
}

function roomsByCode_(rooms) {
  const m = {};
  for (const r of rooms) if (!m[r.code]) m[r.code] = r;
  return m;
}

function loadContext_() {
  const staff = readStaff_();
  const rooms = readRooms_();
  return {
    staff: staff,
    rooms: rooms,
    staffByPin: staffByPin_(staff),
    staffById: staffById_(staff),
    roomsByCode: roomsByCode_(rooms),
    settings: readSettings_(),
  };
}

/** The form response sheet: named Log, or failing that, whichever sheet the form writes to. */
function logSheet_() {
  const ss = ss_();
  return ss.getSheetByName(APP.SHEETS.LOG) || ss.getSheets().find((s) => s.getFormUrl()) || null;
}

/** Daily tab as {sh, map: {'date|room': entry}, rowOf: {'date|room': rowNumber}}. */
function readDaily_() {
  const sh = sheet_(APP.SHEETS.DAILY);
  const n = sh.getLastRow();
  const map = {};
  const rowOf = {};
  if (n >= 2) {
    sh.getRange(2, 1, n - 1, APP.DAILY_HEADERS.length).getDisplayValues().forEach((r, i) => {
      const e = rowToDaily(r);
      if (!e.date) return;
      const k = e.date + '|' + e.roomCode;
      map[k] = e;
      rowOf[k] = i + 2;
    });
  }
  return { sh: sh, map: map, rowOf: rowOf };
}

function writeDailyEntry_(daily, e) {
  const k = e.date + '|' + e.roomCode;
  const row = dailyToRow(e);
  let r = daily.rowOf[k];
  if (!r) {
    r = daily.sh.getLastRow() + 1;
    daily.rowOf[k] = r;
  }
  daily.sh.getRange(r, 1, 1, row.length).setValues([row]);
}

function entriesOn_(dailyMap, date) {
  const byCode = {};
  for (const k of Object.keys(dailyMap)) {
    const e = dailyMap[k];
    if (e.date === date) byCode[e.roomCode] = e;
  }
  return byCode;
}
