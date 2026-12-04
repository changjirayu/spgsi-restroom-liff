// Tests for the LINE LIFF additions in src/Logic.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const ctx = vm.createContext({ console });
  for (const f of ['Config.js', 'Logic.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx, { filename: f });
  }
  return vm.runInContext(`({ APP, checkLineIdToken, nextStaffId, lineRoomLink,
    cleanResults, safeCellText, personRecord, makeRecord, settingsFromPairs, cleanPersonName, roomFromLiffParams })`, ctx);
}
const L = load();
const j = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b) => assert.deepStrictEqual(j(a), b);

const ROOMS = { 'A1-F': { code: 'A1-F', location: 'อาคาร A', floor: '1', type: 'หญิง', hasUrinal: false, active: true } };

test('checkLineIdToken accepts a token for our channel and rejects the rest', () => {
  const good = { iss: 'https://access.line.me', sub: 'U123', aud: '2000000001', exp: 2000, name: 'Somsri' };
  eq(L.checkLineIdToken(good, '2000000001', 1000), { ok: true, userId: 'U123', name: 'Somsri' });
  assert.equal(L.checkLineIdToken({ ...good, aud: '999' }, '2000000001', 1000).ok, false);
  assert.equal(L.checkLineIdToken({ ...good, iss: 'https://evil' }, '2000000001', 1000).ok, false);
  assert.equal(L.checkLineIdToken({ ...good, exp: 999 }, '2000000001', 1000).ok, false);
  assert.equal(L.checkLineIdToken({ ...good, sub: '' }, '2000000001', 1000).ok, false);
  assert.equal(L.checkLineIdToken(null, '2000000001', 1000).ok, false);
  assert.equal(L.checkLineIdToken({ error: 'invalid_request' }, '2000000001', 1000).ok, false);
});

test('nextStaffId continues the highest S-number', () => {
  assert.equal(L.nextStaffId([]), 'S001');
  assert.equal(L.nextStaffId(['S001', 'S009', '', 'X5', 'S010']), 'S011');
});

test('lineRoomLink builds the LIFF URL with the room code', () => {
  assert.equal(L.lineRoomLink('2000000001-AbCd', 'A1-M'), 'https://liff.line.me/2000000001-AbCd?room=A1-M');
  assert.equal(L.lineRoomLink('', 'A1-M'), '');
});

test('cleanResults defaults to pass, keeps only fail, blanks urinal when absent', () => {
  const r = L.cleanResults({ 'สบู่': 'ไม่ผ่าน', 'กระจก': 'hack', 'โถปัสสาวะ': 'ไม่ผ่าน' }, false);
  assert.equal(r['สบู่'], 'ไม่ผ่าน');
  assert.equal(r['กระจก'], 'ผ่าน');
  assert.equal(r['กลิ่น'], 'ผ่าน');
  assert.equal(r['โถปัสสาวะ'], '');
  assert.equal(L.cleanResults(null, true)['โถปัสสาวะ'], 'ผ่าน');
});

test('safeCellText stops formulas and trims length', () => {
  assert.equal(L.safeCellText('=IMPORTXML("x")'), "'=IMPORTXML(\"x\")");
  assert.equal(L.safeCellText('+1'), "'+1");
  assert.equal(L.safeCellText('  กระดาษหมด  '), 'กระดาษหมด');
  assert.equal(L.safeCellText('x'.repeat(600)).length, 500);
  assert.equal(L.safeCellText(null), '');
});

test('personRecord records the staff id and uses the role for the slot', () => {
  const input = { date: '2026-12-04', time: '13:20', roomChoice: 'A1-F', results: { 'กระดาษชำระ': 'ไม่ผ่าน' }, note: 'หมด' };
  const r = L.personRecord(input, { id: 'S002', name: 'มาลี', role: 'แม่บ้าน' }, ROOMS, 720);
  eq(r, {
    date: '2026-12-04', time: '13:20', roomCode: 'A1-F', roomName: 'ห้องน้ำหญิง อาคาร A ชั้น 1',
    staffId: 'S002', pin: '', name: 'มาลี', role: 'แม่บ้าน', slot: 'afternoon', failed: ['กระดาษชำระ'], note: 'หมด',
  });
  assert.equal(L.personRecord(input, { id: 'S009', name: 'สุดา', role: 'ผู้ตรวจ' }, ROOMS, 720).slot, 'inspector');
});

test('makeRecord still resolves PIN submissions and now carries the staff id', () => {
  const staff = { '4821': { id: 'S001', name: 'สมศรี', role: 'แม่บ้าน' } };
  const r = L.makeRecord({ date: '2026-12-04', time: '08:00', roomChoice: 'A1-F', pin: '4821', results: {} }, staff, ROOMS, 720);
  assert.equal(r.staffId, 'S001');
  assert.equal(r.pin, '4821');
  assert.equal(r.slot, 'morning');
});

test('settingsFromPairs reads LINE settings', () => {
  const s = L.settingsFromPairs([['LINE LIFF ID', ' 2000000001-AbCd '], ['LINE Login channel ID', '2000000001']]);
  assert.equal(s.liffId, '2000000001-AbCd');
  assert.equal(s.lineChannelId, '2000000001');
});

test('cleanPersonName trims, collapses spaces, rejects too-short or formula-like names', () => {
  assert.equal(L.cleanPersonName('  สมศรี   ใจดี  '), 'สมศรี ใจดี');
  assert.equal(L.cleanPersonName('Nok 🌸'), 'Nok 🌸');
  assert.equal(L.cleanPersonName('ก'), '');
  assert.equal(L.cleanPersonName(''), '');
  assert.equal(L.cleanPersonName(null), '');
  assert.equal(L.cleanPersonName('=HYPERLINK("x")'), 'HYPERLINK("x")');
  assert.equal(L.cleanPersonName('a\u0000b\nc'), 'a b c');
  assert.equal(L.cleanPersonName('x'.repeat(100)).length, 60);
});

test('roomFromLiffParams reads ?room= or the LIFF first-hop liff.state', () => {
  assert.equal(L.roomFromLiffParams({ room: ' A1-M ' }), 'A1-M');
  assert.equal(L.roomFromLiffParams({ 'liff.state': '?room=A1-F' }), 'A1-F');
  assert.equal(L.roomFromLiffParams({ 'liff.state': '?x=1&room=B%202-M&y=2' }), 'B 2-M');
  assert.equal(L.roomFromLiffParams({ 'liff.state': '?x=1' }), '');
  assert.equal(L.roomFromLiffParams({ 'liff.state': '?room=%E0%A4%A' }), '');
  assert.equal(L.roomFromLiffParams(null), '');
});
