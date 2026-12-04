/** Turning form submissions (Log rows) into Daily rows. */

/** Column index of each question in the Log sheet, matched by header text with a positional fallback. */
function logColumns_(headers) {
  const idx = (title) => headers.indexOf(title);
  const cols = { ts: 0, room: idx(APP.Q.ROOM), pin: idx(APP.Q.PIN), note: idx(APP.Q.NOTE), items: {} };
  if (cols.room < 0) cols.room = 1;
  if (cols.pin < 0) cols.pin = 2;
  APP.ITEMS.forEach((item, i) => {
    const c = idx(APP.Q.GRID + ' [' + item + ']');
    cols.items[item] = c >= 0 ? c : 3 + i;
  });
  if (cols.note < 0) cols.note = 3 + APP.ITEMS.length;
  return cols;
}

function recordFromLogRow_(cols, row, ctx) {
  const ts = row[cols.ts];
  if (!(ts instanceof Date)) return null;
  const results = {};
  for (const item of APP.ITEMS) results[item] = row[cols.items[item]];
  return makeRecord({
    date: fmt_(ts, 'yyyy-MM-dd'),
    time: fmt_(ts, 'HH:mm'),
    roomChoice: row[cols.room],
    pin: row[cols.pin],
    results: results,
    note: row[cols.note],
  }, ctx.staffByPin, ctx.roomsByCode, ctx.settings.cutoff);
}

/** Installable trigger: runs on every form submission. */
function onFormSubmitHandler(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = e && e.range ? e.range.getSheet() : logSheet_();
    const rowNum = e && e.range ? e.range.getRow() : sh.getLastRow();
    const lastCol = sh.getLastColumn();
    const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    const row = sh.getRange(rowNum, 1, 1, lastCol).getValues()[0];
    const ctx = loadContext_();
    const rec = recordFromLogRow_(logColumns_(headers), row, ctx);
    if (!rec) return;
    const daily = readDaily_();
    writeDailyEntry_(daily, applyRecordToDaily(daily.map, rec));
    refreshDashboard_(ctx, daily.map);
    if (rec.failed.length) alertFailure_(rec, ctx.settings);
    if (!ctx.staffByPin[rec.pin]) alertUnknownPin_(rec, ctx.settings);
  } finally {
    lock.releaseLock();
  }
}

/** A LineLog row -> record. Uses today's name for the staff id when the person is still listed. */
function recordFromLineRow_(row, ctx) {
  const ts = row[0];
  if (!(ts instanceof Date)) return null;
  const id = String(row[2]).trim();
  const person = ctx.staffById[id] || { id: id, name: String(row[3]), role: String(row[4]) || APP.ROLE_CLEANER };
  const results = {};
  APP.ITEMS.forEach((item, i) => { results[item] = row[6 + i]; });
  return personRecord({
    date: fmt_(ts, 'yyyy-MM-dd'),
    time: fmt_(ts, 'HH:mm'),
    roomChoice: row[1],
    results: results,
    note: row[6 + APP.ITEMS.length],
  }, person, ctx.roomsByCode, ctx.settings.cutoff);
}

/** Menu: recompute the whole Daily tab from Log and LineLog (after fixing names, rooms or the cutoff time). */
function rebuildDaily() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ctx = loadContext_();
    const timed = []; // [timestampMs, record] from both sources, applied oldest first
    const log = logSheet_();
    if (log && log.getLastRow() >= 2) {
      const lastCol = log.getLastColumn();
      const cols = logColumns_(log.getRange(1, 1, 1, lastCol).getValues()[0].map(String));
      for (const row of log.getRange(2, 1, log.getLastRow() - 1, lastCol).getValues()) {
        const rec = recordFromLogRow_(cols, row, ctx);
        if (rec) timed.push([row[0].getTime(), rec]);
      }
    }
    const ll = ss_().getSheetByName(APP.SHEETS.LINELOG);
    if (ll && ll.getLastRow() >= 2) {
      for (const row of ll.getRange(2, 1, ll.getLastRow() - 1, APP.LINELOG_HEADERS.length).getValues()) {
        const rec = recordFromLineRow_(row, ctx);
        if (rec) timed.push([row[0].getTime(), rec]);
      }
    }
    timed.sort((a, b) => a[0] - b[0]);
    const map = {};
    for (const t of timed) applyRecordToDaily(map, t[1]);
    const sh = sheet_(APP.SHEETS.DAILY);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, APP.DAILY_HEADERS.length).clearContent();
    const rows = Object.keys(map).sort().map((k) => dailyToRow(map[k]));
    if (rows.length) sh.getRange(2, 1, rows.length, APP.DAILY_HEADERS.length).setValues(rows);
    refreshDashboard_(ctx, map);
    toast_('คำนวณ Daily ใหม่แล้ว ' + rows.length + ' แถว');
  } finally {
    lock.releaseLock();
  }
}
