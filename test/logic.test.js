// Tests for src/Logic.js (pure functions, no Apps Script services).
// Run: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const ctx = vm.createContext({ console });
  for (const f of ['Config.js', 'Logic.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  }
  return vm.runInContext(`({ APP, parseHHMM, shiftOf, normalizePin, buildPinPattern, isTrivialPin,
    randomPin, findDuplicatePins, roomLabel, roomChoiceText, roomCodeFromChoice, gridAnswersForRoom,
    failedItems, makeRecord, applyRecordToDaily, dailyToRow, rowToDaily, slotText, dashboardRows,
    overdueRooms, monthlyGrid, settingsFromPairs, personCounts })`, ctx);
}
const L = load();
// Objects created inside the vm context have foreign prototypes; compare as plain JSON.
const j = (x) => JSON.parse(JSON.stringify(x));
const eq = (actual, expected) => assert.deepStrictEqual(j(actual), expected);

const ROOM_M = { code: 'A1-M', location: 'อาคาร A', floor: '1', type: 'ชาย', hasUrinal: true, active: true };
const ROOM_F = { code: 'A1-F', location: 'อาคาร A', floor: '1', type: 'หญิง', hasUrinal: false, active: true };
const ROOM_OFF = { code: 'B1-M', location: 'อาคาร B', floor: '1', type: 'ชาย', hasUrinal: true, active: false };
const STAFF = {
  '4821': { name: 'สมศรี', role: 'แม่บ้าน' },
  '9001': { name: 'สุดา', role: 'ผู้ตรวจ' },
};
const ROOMS = { 'A1-M': ROOM_M, 'A1-F': ROOM_F };
const CFG = { cutoff: 720, morningDue: 720, afternoonDue: 990 };

test('parseHHMM reads H:MM and H.MM, rejects junk', () => {
  assert.equal(L.parseHHMM('12:00'), 720);
  assert.equal(L.parseHHMM('7:30'), 450);
  assert.equal(L.parseHHMM('16.30'), 990);
  assert.equal(L.parseHHMM(' 08:05 '), 485);
  assert.equal(L.parseHHMM(''), null);
  assert.equal(L.parseHHMM(null), null);
  assert.equal(L.parseHHMM('25:00'), null);
  assert.equal(L.parseHHMM('abc'), null);
});

test('shiftOf splits at the cutoff minute', () => {
  assert.equal(L.shiftOf(719, 720), 'morning');
  assert.equal(L.shiftOf(720, 720), 'afternoon');
});

test('normalizePin pads numbers that Sheets stripped of leading zeros', () => {
  assert.equal(L.normalizePin(123), '0123');
  assert.equal(L.normalizePin(' 4821 '), '4821');
  assert.equal(L.normalizePin(''), '');
  assert.equal(L.normalizePin(null), '');
});

test('buildPinPattern dedupes, normalizes and anchors', () => {
  assert.equal(L.buildPinPattern(['1111', '2222', ' 3333 ', 12, '2222', 'abcd', '']), '^(1111|2222|3333|0012)$');
  assert.equal(L.buildPinPattern([]), null);
  assert.equal(L.buildPinPattern(['abc']), null);
});

test('isTrivialPin flags repeated and sequential digits', () => {
  for (const p of ['1111', '1234', '4321', '0123', '9876']) assert.equal(L.isTrivialPin(p), true, p);
  for (const p of ['4821', '1357', '2468', '1000']) assert.equal(L.isTrivialPin(p), false, p);
});

test('randomPin skips used and trivial pins', () => {
  const want = [1000, 1234, 4821];
  let i = 0;
  const rng = () => (want[i++] - 1000 + 0.5) / 9000;
  assert.equal(L.randomPin(new Set(['1000']), rng), '4821');
  i = 0;
  assert.equal(L.randomPin(['1000'], rng), '4821');
});

test('findDuplicatePins finds pins used more than once', () => {
  eq(L.findDuplicatePins(['1111', 1111, '2222', '', '3333', '3333']), ['1111', '3333']);
});

test('room label, choice text and code round trip', () => {
  assert.equal(L.roomLabel(ROOM_M), 'ห้องน้ำชาย อาคาร A ชั้น 1');
  assert.equal(L.roomLabel({ code: 'X', type: '', location: 'โรงอาหาร', floor: '' }), 'ห้องน้ำ โรงอาหาร');
  assert.equal(L.roomChoiceText(ROOM_M), 'A1-M · ห้องน้ำชาย อาคาร A ชั้น 1');
  assert.equal(L.roomCodeFromChoice(L.roomChoiceText(ROOM_M)), 'A1-M');
  assert.equal(L.roomCodeFromChoice('A1-M'), 'A1-M');
  assert.equal(L.roomCodeFromChoice(''), '');
});

test('gridAnswersForRoom presets pass and leaves urinal blank when the room has none', () => {
  const f = L.gridAnswersForRoom(false);
  assert.equal(f.length, 10);
  assert.equal(f[L.APP.ITEMS.indexOf('โถปัสสาวะ')], null);
  assert.equal(f[0], 'ผ่าน');
  assert.ok(L.gridAnswersForRoom(true).every((x) => x === 'ผ่าน'));
});

test('failedItems returns failed items in checklist order', () => {
  eq(L.failedItems({ 'กลิ่น': 'ไม่ผ่าน', 'กระจก': 'ไม่ผ่าน', 'สบู่': 'ผ่าน', 'โถปัสสาวะ': '' }), ['กระจก', 'กลิ่น']);
  eq(L.failedItems({}), []);
});

test('makeRecord derives slot, name and room from the submission', () => {
  const base = { date: '2026-12-04', roomChoice: 'A1-M · ห้องน้ำชาย อาคาร A ชั้น 1', results: { 'กระดาษชำระ': 'ไม่ผ่าน' } };
  const m = L.makeRecord({ ...base, time: '08:12', pin: 4821, note: ' หมด เติมแล้ว ' }, STAFF, ROOMS, 720);
  eq(m, {
    date: '2026-12-04', time: '08:12', roomCode: 'A1-M', roomName: 'ห้องน้ำชาย อาคาร A ชั้น 1',
    staffId: '', pin: '4821', name: 'สมศรี', role: 'แม่บ้าน', slot: 'morning', failed: ['กระดาษชำระ'], note: 'หมด เติมแล้ว',
  });
  assert.equal(L.makeRecord({ ...base, time: '13:40', pin: '4821' }, STAFF, ROOMS, 720).slot, 'afternoon');
  assert.equal(L.makeRecord({ ...base, time: '09:00', pin: '9001' }, STAFF, ROOMS, 720).slot, 'inspector');
  const unknown = L.makeRecord({ ...base, time: '09:00', pin: '5555' }, STAFF, ROOMS, 720);
  assert.equal(unknown.name, 'รหัสไม่รู้จัก (5555)');
  assert.equal(unknown.slot, 'morning');
  const strayRoom = L.makeRecord({ ...base, roomChoice: 'Z9 · ห้องที่ลบไปแล้ว', time: '09:00', pin: '4821' }, STAFF, ROOMS, 720);
  assert.equal(strayRoom.roomCode, 'Z9');
  assert.equal(strayRoom.roomName, 'Z9 · ห้องที่ลบไปแล้ว');
});

test('applyRecordToDaily keeps the latest per slot, collects notes and counts', () => {
  const map = {};
  const rec = (time, pin, results, note) => L.makeRecord(
    { date: '2026-12-04', time, roomChoice: 'A1-M', pin, results, note }, STAFF, ROOMS, 720);
  L.applyRecordToDaily(map, rec('09:30', '4821', {}, ''));
  L.applyRecordToDaily(map, rec('08:00', '4821', { 'สบู่': 'ไม่ผ่าน' }, 'สบู่หมด'));
  L.applyRecordToDaily(map, rec('14:05', '9001', {}, ''));
  const e = map['2026-12-04|A1-M'];
  eq(e.morning, { time: '09:30', name: 'สมศรี', failed: [] });
  assert.equal(e.afternoon, null);
  eq(e.inspector, { time: '14:05', name: 'สุดา', failed: [] });
  eq(e.notes, ['08:00 สมศรี: สบู่หมด']);
  assert.equal(e.count, 3);
});

test('dailyToRow and rowToDaily round trip', () => {
  const map = {};
  L.applyRecordToDaily(map, L.makeRecord({ date: '2026-12-04', time: '13:20', roomChoice: 'A1-M', pin: '4821',
    results: { 'กระดาษชำระ': 'ไม่ผ่าน', 'พื้น': 'ไม่ผ่าน' }, note: 'กระดาษหมด' }, STAFF, ROOMS, 720));
  const e = map['2026-12-04|A1-M'];
  const row = L.dailyToRow(e);
  assert.equal(row.length, L.APP.DAILY_HEADERS.length);
  eq(row, ['2026-12-04', 'A1-M', 'ห้องน้ำชาย อาคาร A ชั้น 1', '', '', '', '13:20', 'สมศรี', 'กระดาษชำระ, พื้น',
    '', '', '', '13:20 สมศรี: กระดาษหมด', 1]);
  // Sheets display values come back as strings.
  eq(L.rowToDaily(row.map(String)), j(e));
});

test('slotText shows result, time and name', () => {
  assert.equal(L.slotText(null), '');
  assert.equal(L.slotText({ time: '08:12', name: 'สมศรี', failed: [] }), 'ผ่าน\n08:12 สมศรี');
  assert.equal(L.slotText({ time: '13:20', name: 'มาลี', failed: ['กระดาษชำระ'] }), 'ไม่ผ่าน: กระดาษชำระ\n13:20 มาลี');
});

function todayMap() {
  const map = {};
  const add = (time, pin, results) => L.applyRecordToDaily(map, L.makeRecord(
    { date: '2026-12-04', time, roomChoice: 'A1-M', pin, results }, STAFF, ROOMS, 720));
  add('08:12', '4821', {});
  add('13:20', '4821', { 'สบู่': 'ไม่ผ่าน' });
  const byCode = {};
  for (const e of Object.values(map)) byCode[e.roomCode] = e;
  return byCode;
}

test('dashboardRows colours each slot by status', () => {
  const rooms = [ROOM_M, ROOM_F, ROOM_OFF];
  const late = L.dashboardRows(rooms, todayMap(), 1000, CFG, true);
  assert.equal(late.length, 2, 'inactive room is hidden');
  eq(late.map((r) => [r.code, r.morning.status, r.afternoon.status, r.inspector.status]), [
    ['A1-M', 'ok', 'fail', 'na'],
    ['A1-F', 'late', 'late', 'na'],
  ]);
  const early = L.dashboardRows(rooms, {}, 600, CFG, true);
  eq(early.map((r) => [r.morning.status, r.afternoon.status]), [['wait', 'na'], ['wait', 'na']]);
  const holiday = L.dashboardRows(rooms, {}, 1000, CFG, false);
  eq(holiday.map((r) => [r.morning.status, r.afternoon.status]), [['na', 'na'], ['na', 'na']]);
  assert.equal(late[1].morning.text, 'ยังไม่มี (เลยเวลา)');
});

test('overdueRooms lists active rooms past each deadline', () => {
  const rooms = [ROOM_M, ROOM_F, ROOM_OFF];
  eq(L.overdueRooms(rooms, todayMap(), 600, CFG), { morning: [], afternoon: [] });
  eq(L.overdueRooms(rooms, todayMap(), 800, CFG), { morning: ['A1-F'], afternoon: [] });
  eq(L.overdueRooms(rooms, todayMap(), 1000, CFG), { morning: ['A1-F'], afternoon: ['A1-F'] });
});

test('monthlyGrid reproduces the paper layout', () => {
  const map = {};
  const add = (date, time, pin, results, note) => L.applyRecordToDaily(map, L.makeRecord(
    { date, time, roomChoice: 'A1-F', pin, results, note }, STAFF, ROOMS, 720));
  add('2026-02-03', '08:00', '4821', { 'สบู่': 'ไม่ผ่าน' }, 'สบู่หมด');
  add('2026-02-03', '13:00', '4821', {}, '');
  add('2026-02-03', '14:00', '9001', {}, '');
  add('2026-03-01', '08:00', '4821', {}, ''); // other month: ignored
  const rows = L.monthlyGrid(Object.values(map), 2026, 2, false);
  assert.equal(rows.length, 28);
  assert.equal(rows[0].length, 1 + 20 + 4);
  const col = (item, slot) => 1 + L.APP.ITEMS.indexOf(item) * 2 + (slot === 'afternoon' ? 1 : 0);
  const d3 = rows[2];
  assert.equal(d3[0], '03/02/2026');
  assert.equal(d3[col('กระจก', 'morning')], '/');
  assert.equal(d3[col('สบู่', 'morning')], 'X');
  assert.equal(d3[col('สบู่', 'afternoon')], '/');
  assert.equal(d3[col('โถปัสสาวะ', 'morning')], '-');
  eq(d3.slice(21), ['สุดา', '08:00 สมศรี', '13:00 สมศรี', '08:00 สมศรี: สบู่หมด']);
  assert.equal(rows[0][col('กระจก', 'morning')], '');
  assert.equal(rows[0][col('โถปัสสาวะ', 'morning')], '-');
});

test('settingsFromPairs applies defaults and cleans lists', () => {
  const s = L.settingsFromPairs([
    ['เวลาตัดรอบ เช้า/บ่าย', '11:30'],
    ['อีเมลแจ้งเตือน', 'a@x.com, bad, b@y.com'],
    ['วันทำงาน', '1,2, 3,9,x'],
  ]);
  eq(s, { cutoff: 690, morningDue: 690, afternoonDue: 990, workdays: [1, 2, 3], emails: ['a@x.com', 'b@y.com'], webhook: '', liffId: '', liffIdGas: '', lineChannelId: '' });
  const d = L.settingsFromPairs([]);
  eq(d, { cutoff: 720, morningDue: 720, afternoonDue: 990, workdays: [1, 2, 3, 4, 5], emails: [], webhook: '', liffId: '', liffIdGas: '', lineChannelId: '' });
});

test('personCounts tallies cleaning rounds and inspections for one month', () => {
  const map = {};
  const add = (date, time, pin) => L.applyRecordToDaily(map, L.makeRecord(
    { date, time, roomChoice: 'A1-M', pin, results: {} }, STAFF, ROOMS, 720));
  add('2026-12-01', '08:00', '4821');
  add('2026-12-01', '13:00', '4821');
  add('2026-12-02', '08:00', '4821');
  add('2026-12-02', '10:00', '9001');
  add('2026-11-30', '08:00', '4821');
  eq(L.personCounts(Object.values(map), '2026-12'), [['สมศรี', 3, 0], ['สุดา', 0, 1]]);
});
