/**
 * LINE LIFF page + API. Deployed as a web app: execute as the owner, access "Anyone".
 * The page (doGet) calls the API through google.script.run; a page hosted elsewhere can POST (doPost).
 * Every request carries a LINE ID token; it is checked with LINE before anything else happens.
 *
 * POST body (text/plain JSON): {action: 'me'|'register'|'submit', idToken, ...}
 */

/**
 * GET: the LIFF page itself (built from liff/ by scripts/build-gas-page.js into LiffPage.html).
 * ?health=1 returns a small JSON status instead.
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.health) return json_({ ok: true, app: 'restroom-log' });
  const s = readSettings_();
  const t = HtmlService.createTemplateFromFile('LiffPage');
  t.cfgJson = JSON.stringify({ LIFF_ID: s.liffIdGas || s.liffId, ROOM: roomFromLiffParams(p), USE_GAS: true })
    .replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle('บันทึกทำความสะอาดห้องน้ำ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/** POST: JSON API for a LIFF page hosted elsewhere. */
function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_(fail_('bad_request', 'ข้อมูลไม่ถูกต้อง'));
  }
  return json_(handleApi_(body));
}

/** Called with google.script.run from the page served by doGet. */
function liffApi(jsonBody) {
  let body;
  try {
    body = JSON.parse(jsonBody || '{}');
  } catch (err) {
    return fail_('bad_request', 'ข้อมูลไม่ถูกต้อง');
  }
  return handleApi_(body);
}

/** Diagnostics from the LIFF page (shown in Executions > Cloud logs). */
function clientLog(msg) {
  console.log('[LIFF page] ' + String(msg).slice(0, 600));
}

function handleApi_(body) {
  try {
    const settings = readSettings_();
    if (!settings.lineChannelId) return fail_('not_configured', 'ระบบยังตั้งค่า LINE ไม่ครบ แจ้งผู้ดูแล');
    const auth = verifyLineIdToken_(body.idToken, settings.lineChannelId);
    if (!auth.ok) return fail_('auth', 'ยืนยันตัวตนกับ LINE ไม่ผ่าน ปิดหน้านี้แล้วสแกนใหม่');
    if (body.action === 'me') return apiMe_(auth, body);
    if (body.action === 'register') return apiSelfRegister_(auth, body);
    if (body.action === 'submit') return apiSubmit_(auth, body);
    return fail_('bad_action', 'ไม่รู้จักคำสั่งนี้');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return fail_('server', 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, message) {
  return { ok: false, error: code, message: message };
}

/** Asks LINE whether the ID token is genuine and was issued for our LINE Login channel. */
function verifyLineIdToken_(idToken, channelId) {
  if (!idToken) return { ok: false };
  const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post',
    payload: { id_token: String(idToken), client_id: String(channelId) },
    muteHttpExceptions: true,
  });
  let payload = null;
  try {
    payload = JSON.parse(res.getContentText());
  } catch (err) {
    payload = null;
  }
  if (res.getResponseCode() !== 200) return { ok: false, error: payload && payload.error_description };
  return checkLineIdToken(payload, channelId, Math.floor(Date.now() / 1000));
}

function findByLine_(staff, userId) {
  return staff.find((s) => s.lineUserId && s.lineUserId === userId) || null;
}

/** Who am I, and which room did I scan? */
function apiMe_(auth, body) {
  const ctx = loadContext_();
  const person = findByLine_(ctx.staff, auth.userId);
  const room = ctx.roomsByCode[String(body.room || '').trim()];
  const now = nowParts_();
  const slot = person && person.role === APP.ROLE_INSPECTOR
    ? APP.SLOT_LABEL.inspector
    : APP.SLOT_LABEL[shiftOf(now.minute, ctx.settings.cutoff)];
  return {
    ok: true,
    registered: !!(person && person.active),
    inactive: !!(person && !person.active),
    name: person ? person.name : '',
    role: person ? person.role : '',
    lineName: auth.name || '',
    room: room && room.active ? { code: room.code, label: roomLabel(room), hasUrinal: room.hasUrinal } : null,
    items: APP.ITEMS,
    urinal: APP.URINAL,
    pass: APP.PASS,
    fail: APP.FAIL,
    slot: slot,
    time: now.time,
  };
}

/**
 * First scan from an unknown LINE account: the housekeeper types her real name (pre-filled from LINE)
 * and gets a new Staff row straight away. No approval step (decided 2026-12-04).
 */
function apiSelfRegister_(auth, body) {
  const name = cleanPersonName(body.name);
  if (!name) return fail_('bad_name', 'กรอกชื่อ-นามสกุลก่อน (อย่างน้อย 2 ตัวอักษร)');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const staff = readStaff_();
    const existing = findByLine_(staff, auth.userId);
    if (existing) {
      return existing.active
        ? { ok: true, name: existing.name, role: existing.role }
        : fail_('inactive', 'บัญชีนี้ถูกปิดแล้ว ติดต่อหัวหน้า');
    }
    const id = nextStaffId(staff.map((s) => s.id));
    const row = Math.max(1, ...staff.map((s) => s.row)) + 1;
    const lineName = safeCellText(auth.name || '').slice(0, 60);
    const note = 'ลงทะเบียนเองผ่าน LINE' + (lineName ? ' (ชื่อใน LINE: ' + lineName + ')' : '');
    const sh = sheet_(APP.SHEETS.STAFF);
    sh.getRange(row, 1, 1, APP.STAFF_HEADERS.length).setNumberFormat('@').setValues([[
      '', '', name, APP.ROLE_CLEANER, '', APP.STATUS_ACTIVE, note,
      id, auth.userId, fmt_(new Date(), 'yyyy-MM-dd HH:mm'), 'ลงทะเบียนเอง (LINE)',
    ]]);
    sendAlert_('มีคนลงทะเบียนใหม่ผ่าน LINE: ' + name,
      'ชื่อ: ' + name + '\nรหัสพนักงาน: ' + id + '\n' + note + '\nแก้ชื่อหรือบทบาทได้ในแท็บ Staff: ' + ss_().getUrl(),
      readSettings_());
    return { ok: true, name: name, role: APP.ROLE_CLEANER };
  } finally {
    lock.releaseLock();
  }
}

/** Saves one cleaning round (or one inspection) for the scanned room. */
function apiSubmit_(auth, body) {
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ctx = loadContext_();
    const person = findByLine_(ctx.staff, auth.userId);
    if (!person || !person.active) return fail_('not_registered', 'ยังไม่ได้ลงทะเบียน ให้หัวหน้าออกรหัสลงทะเบียนให้');
    const room = ctx.roomsByCode[String(body.room || '').trim()];
    if (!room || !room.active) return fail_('bad_room', 'ไม่พบห้องนี้ สแกน QR ในห้องอีกครั้ง');

    // A double tap within a minute returns the first result instead of saving twice.
    const dupKey = 'sub_' + auth.userId + '_' + room.code;
    const prev = cache.get(dupKey);
    if (prev) return JSON.parse(prev);

    const results = cleanResults(body.results, room.hasUrinal);
    const note = safeCellText(body.note);
    const ts = new Date();
    lineLogSheet_().appendRow([ts, room.code, person.id, person.name, person.role, auth.userId]
      .concat(APP.ITEMS.map((i) => results[i])).concat([note]));

    const rec = personRecord({
      date: fmt_(ts, 'yyyy-MM-dd'), time: fmt_(ts, 'HH:mm'), roomChoice: room.code, results: results, note: note,
    }, { id: person.id, name: person.name, role: person.role }, ctx.roomsByCode, ctx.settings.cutoff);
    const daily = readDaily_();
    writeDailyEntry_(daily, applyRecordToDaily(daily.map, rec));
    refreshDashboard_(ctx, daily.map);
    if (rec.failed.length) alertFailure_(rec, ctx.settings);

    const out = { ok: true, name: person.name, room: roomLabel(room), time: rec.time, slot: APP.SLOT_LABEL[rec.slot], failed: rec.failed };
    cache.put(dupKey, JSON.stringify(out), 60);
    return out;
  } finally {
    lock.releaseLock();
  }
}
