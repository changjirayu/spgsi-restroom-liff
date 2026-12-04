/**
 * Pure functions: no SpreadsheetApp, FormApp or other services, so they run in Node tests too.
 * Times are 'HH:mm' strings or minutes since midnight. Dates are 'yyyy-MM-dd' strings.
 */

function parseHHMM(s) {
  const m = String(s == null ? '' : s).trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** 'morning' before the cutoff minute, 'afternoon' from it on. */
function shiftOf(minuteOfDay, cutoffMin) {
  return minuteOfDay < cutoffMin ? 'morning' : 'afternoon';
}

/** Sheets turns "0123" into 123; put the zeros back. */
function normalizePin(v) {
  if (v == null) return '';
  const s = String(v).trim();
  return /^\d{1,4}$/.test(s) ? s.padStart(4, '0') : s;
}

/** Regex for Google Form validation: only these PINs can submit. null when there are none. */
function buildPinPattern(pins) {
  const seen = [];
  for (const p of pins) {
    const n = normalizePin(p);
    if (/^\d{4}$/.test(n) && seen.indexOf(n) < 0) seen.push(n);
  }
  return seen.length ? '^(' + seen.join('|') + ')$' : null;
}

function isTrivialPin(p) {
  if (!/^\d{4}$/.test(p)) return true;
  if (/^(\d)\1{3}$/.test(p)) return true;
  const d = p.split('').map(Number);
  const steps = [d[1] - d[0], d[2] - d[1], d[3] - d[2]];
  return steps.every((x) => x === 1) || steps.every((x) => x === -1);
}

/** New 4-digit PIN (1000-9999) not in `used` (Set or array) and not trivial. */
function randomPin(used, rng) {
  const has = typeof used.has === 'function' ? (x) => used.has(x) : (x) => used.indexOf(x) >= 0;
  const rand = rng || Math.random;
  for (let i = 0; i < 20000; i++) {
    const s = String(1000 + Math.floor(rand() * 9000));
    if (!has(s) && !isTrivialPin(s)) return s;
  }
  throw new Error('สร้าง PIN ใหม่ไม่ได้ เพราะรหัสเกือบเต็มแล้ว');
}

function findDuplicatePins(pins) {
  const count = {};
  const order = [];
  for (const p of pins) {
    const n = normalizePin(p);
    if (!n) continue;
    if (!(n in count)) { count[n] = 0; order.push(n); }
    count[n] += 1;
  }
  return order.filter((n) => count[n] > 1);
}

function roomLabel(room) {
  let s = 'ห้องน้ำ' + (room.type || '');
  if (room.location) s += ' ' + room.location;
  if (room.floor !== '' && room.floor != null) s += ' ชั้น ' + room.floor;
  return s;
}

function roomChoiceText(room) {
  return room.code + ' · ' + roomLabel(room);
}

function roomCodeFromChoice(choice) {
  return String(choice == null ? '' : choice).split('·')[0].trim();
}

/** Preset answers for the grid: pass everywhere, blank urinal when the room has none. */
function gridAnswersForRoom(hasUrinal) {
  return APP.ITEMS.map((item) => (item === APP.URINAL && !hasUrinal ? null : APP.PASS));
}

function failedItems(results) {
  return APP.ITEMS.filter((item) => String(results[item] == null ? '' : results[item]).trim() === APP.FAIL);
}

/**
 * One submission by a known (or unknown) person -> one record.
 * input: {date, time, roomChoice, pin?, results: {item: 'ผ่าน'|'ไม่ผ่าน'|''}, note}
 * person: {id, name, role} or null
 */
function personRecord(input, person, roomsByCode, cutoffMin) {
  const pin = normalizePin(input.pin);
  const role = person ? person.role : APP.ROLE_CLEANER;
  const code = roomCodeFromChoice(input.roomChoice);
  const room = roomsByCode[code];
  const minute = parseHHMM(input.time);
  return {
    date: input.date,
    time: input.time,
    roomCode: code,
    roomName: room ? roomLabel(room) : String(input.roomChoice || ''),
    staffId: person && person.id ? person.id : '',
    pin: pin,
    name: person ? person.name : 'รหัสไม่รู้จัก (' + pin + ')',
    role: role,
    slot: role === APP.ROLE_INSPECTOR ? 'inspector' : shiftOf(minute == null ? 0 : minute, cutoffMin),
    failed: failedItems(input.results || {}),
    note: String(input.note == null ? '' : input.note).trim(),
  };
}

/** Google Form submission: the person is whoever owns the PIN. */
function makeRecord(input, staffByPin, roomsByCode, cutoffMin) {
  return personRecord(input, staffByPin[normalizePin(input.pin)] || null, roomsByCode, cutoffMin);
}

/**
 * Checks the JSON that LINE's verify endpoint returned for an ID token.
 * LINE already checks the signature; this double-checks it was issued for our channel and is still valid.
 */
function checkLineIdToken(payload, channelId, nowSec) {
  if (!payload || payload.error) return { ok: false, error: (payload && payload.error_description) || 'invalid' };
  if (String(payload.aud) !== String(channelId)) return { ok: false, error: 'wrong_channel' };
  if (payload.iss !== 'https://access.line.me') return { ok: false, error: 'wrong_issuer' };
  if (!(Number(payload.exp) > nowSec)) return { ok: false, error: 'expired' };
  if (!payload.sub) return { ok: false, error: 'no_subject' };
  return { ok: true, userId: String(payload.sub), name: String(payload.name || '') };
}

/** Internal staff id: S001, S002, ... never reused. */
function nextStaffId(ids) {
  let max = 0;
  for (const id of ids) {
    const m = String(id || '').match(/^S(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'S' + String(max + 1).padStart(3, '0');
}

/**
 * Room code from the web app's query: ?room=A1-M, or LIFF's first hop ?liff.state=%3Froom%3DA1-M.
 */
function roomFromLiffParams(params) {
  const p = params || {};
  if (p.room) return String(p.room).trim();
  const st = String(p['liff.state'] || '');
  const m = st.match(/[?&]room=([^&#]+)/);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1].replace(/\+/g, ' ')).trim();
  } catch (e) {
    return '';
  }
}

function lineRoomLink(liffId, roomCode) {
  return liffId ? 'https://liff.line.me/' + liffId + '?room=' + encodeURIComponent(roomCode) : '';
}

/** Results sent by the LIFF page: anything that isn't an explicit fail counts as pass. */
function cleanResults(raw, hasUrinal) {
  const out = {};
  for (const item of APP.ITEMS) {
    if (item === APP.URINAL && !hasUrinal) { out[item] = ''; continue; }
    out[item] = raw && raw[item] === APP.FAIL ? APP.FAIL : APP.PASS;
  }
  return out;
}

/**
 * Name a housekeeper types when registering herself: single-spaced, no control characters,
 * no leading formula characters, at most 60 characters. '' when shorter than 2 characters.
 */
function cleanPersonName(s) {
  const t = String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/^[\s=+\-@]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return Array.from(t).length >= 2 ? t : '';
}

/** Free text going into a cell: no formulas, at most 500 characters. */
function safeCellText(s) {
  const t = String(s == null ? '' : s).trim().slice(0, 500);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function emptyDaily(date, roomCode, roomName) {
  return { date: date, roomCode: roomCode, roomName: roomName, morning: null, afternoon: null, inspector: null, notes: [], count: 0 };
}

/** Upsert into map keyed 'date|roomCode'. The latest submission per slot wins; notes pile up. */
function applyRecordToDaily(map, rec) {
  const key = rec.date + '|' + rec.roomCode;
  if (!map[key]) map[key] = emptyDaily(rec.date, rec.roomCode, rec.roomName);
  const e = map[key];
  if (rec.roomName) e.roomName = rec.roomName;
  const cur = e[rec.slot];
  if (!cur || rec.time >= cur.time) e[rec.slot] = { time: rec.time, name: rec.name, failed: rec.failed.slice() };
  if (rec.note) e.notes.push(rec.time + ' ' + rec.name + ': ' + rec.note);
  e.count += 1;
  return e;
}

function dailyToRow(e) {
  const s = (x) => (x ? [x.time, x.name, x.failed.join(', ')] : ['', '', '']);
  return [e.date, e.roomCode, e.roomName]
    .concat(s(e.morning), s(e.afternoon), s(e.inspector))
    .concat([e.notes.join('\n'), e.count]);
}

/** Inverse of dailyToRow; expects display strings as read from the sheet. */
function rowToDaily(r) {
  const s = (i) => (String(r[i] || '')
    ? {
      time: String(r[i]),
      name: String(r[i + 1] || ''),
      failed: String(r[i + 2] || '').split(',').map((x) => x.trim()).filter(Boolean),
    }
    : null);
  const notes = String(r[12] || '');
  return {
    date: String(r[0] || ''),
    roomCode: String(r[1] || ''),
    roomName: String(r[2] || ''),
    morning: s(3),
    afternoon: s(6),
    inspector: s(9),
    notes: notes ? notes.split('\n') : [],
    count: Number(r[13]) || 0,
  };
}

function slotText(slot) {
  if (!slot) return '';
  const head = slot.failed.length ? APP.FAIL + ': ' + slot.failed.join(', ') : APP.PASS;
  return head + '\n' + slot.time + ' ' + slot.name;
}

/**
 * Today's status per active room.
 * dailyByCode: {roomCode: dailyEntry} for today. cfg: {cutoff, morningDue, afternoonDue} in minutes.
 * status: ok | fail | late | wait | na
 */
function dashboardRows(rooms, dailyByCode, nowMin, cfg, isWorkday) {
  const cell = (slot, kind) => {
    if (slot) return { text: slotText(slot), status: slot.failed.length ? 'fail' : 'ok' };
    if (kind === 'inspector' || !isWorkday) return { text: '-', status: 'na' };
    if (kind === 'afternoon' && nowMin < cfg.cutoff) return { text: '-', status: 'na' };
    const due = kind === 'morning' ? cfg.morningDue : cfg.afternoonDue;
    if (nowMin >= due) return { text: 'ยังไม่มี (เลยเวลา)', status: 'late' };
    return { text: 'รอ', status: 'wait' };
  };
  return rooms.filter((r) => r.active && r.code).map((r) => {
    const e = dailyByCode[r.code] || null;
    return {
      code: r.code,
      label: roomLabel(r),
      morning: cell(e && e.morning, 'morning'),
      afternoon: cell(e && e.afternoon, 'afternoon'),
      inspector: cell(e && e.inspector, 'inspector'),
    };
  });
}

/** Active rooms with no record after each deadline. The caller checks for working days. */
function overdueRooms(rooms, dailyByCode, nowMin, cfg) {
  const out = { morning: [], afternoon: [] };
  for (const r of rooms) {
    if (!r.active || !r.code) continue;
    const e = dailyByCode[r.code];
    if (nowMin >= cfg.morningDue && !(e && e.morning)) out.morning.push(r.code);
    if (nowMin >= cfg.afternoonDue && !(e && e.afternoon)) out.afternoon.push(r.code);
  }
  return out;
}

/**
 * Rows like the paper sheet: date, then each item's morning/afternoon mark,
 * then inspector, morning cleaner, afternoon cleaner, notes.
 * Marks: '/' pass, 'X' fail, '' no record, '-' item not in this room.
 * month is 1-12.
 */
function monthlyGrid(entries, year, month, hasUrinal) {
  const pad = (n) => String(n).padStart(2, '0');
  const prefix = year + '-' + pad(month) + '-';
  const byDate = {};
  for (const e of entries) if (e.date.indexOf(prefix) === 0) byDate[e.date] = e;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const rows = [];
  for (let d = 1; d <= days; d++) {
    const e = byDate[prefix + pad(d)];
    const row = [pad(d) + '/' + pad(month) + '/' + year];
    for (const item of APP.ITEMS) {
      for (const k of ['morning', 'afternoon']) {
        if (item === APP.URINAL && !hasUrinal) { row.push('-'); continue; }
        const s = e && e[k];
        row.push(!s ? '' : (s.failed.indexOf(item) >= 0 ? 'X' : '/'));
      }
    }
    const ins = e && e.inspector;
    row.push(ins ? ins.name + (ins.failed.length ? ' (' + APP.FAIL + ': ' + ins.failed.join(', ') + ')' : '') : '');
    row.push(e && e.morning ? e.morning.time + ' ' + e.morning.name : '');
    row.push(e && e.afternoon ? e.afternoon.time + ' ' + e.afternoon.name : '');
    row.push(e ? e.notes.join('\n') : '');
    rows.push(row);
  }
  return rows;
}

/** [[label, value], ...] from the Settings sheet -> typed settings with defaults. */
function settingsFromPairs(pairs) {
  const S = APP.SETTINGS;
  const raw = {};
  for (const p of pairs) raw[String(p[0]).trim()] = String(p[1] == null ? '' : p[1]).trim();
  const orDefault = (v, d) => (v == null ? d : v);
  const cutoff = orDefault(parseHHMM(raw[S.CUTOFF]), parseHHMM(APP.DEFAULTS.CUTOFF));
  const workdays = String(raw[S.WORKDAYS] || APP.DEFAULTS.WORKDAYS)
    .split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
  return {
    cutoff: cutoff,
    morningDue: orDefault(parseHHMM(raw[S.MORNING_DUE]), cutoff),
    afternoonDue: orDefault(parseHHMM(raw[S.AFTERNOON_DUE]), parseHHMM(APP.DEFAULTS.AFTERNOON_DUE)),
    workdays: workdays,
    emails: String(raw[S.EMAILS] || '').split(',').map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)),
    webhook: raw[S.WEBHOOK] || '',
    liffId: raw[S.LIFF_ID] || '',
    liffIdGas: raw[S.LIFF_ID_GAS] || '',
    lineChannelId: raw[S.LINE_CHANNEL_ID] || '',
  };
}

/** [[name, cleaningRounds, inspections]] for dates starting with monthPrefix ('yyyy-MM'). */
function personCounts(entries, monthPrefix) {
  const t = {};
  const bump = (name, k) => {
    if (!t[name]) t[name] = [name, 0, 0];
    t[name][k] += 1;
  };
  for (const e of entries) {
    if (e.date.indexOf(monthPrefix) !== 0) continue;
    if (e.morning) bump(e.morning.name, 1);
    if (e.afternoon) bump(e.afternoon.name, 1);
    if (e.inspector) bump(e.inspector.name, 2);
  }
  return Object.keys(t).map((k) => t[k]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'));
}
