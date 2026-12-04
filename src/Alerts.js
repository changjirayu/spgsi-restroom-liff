/** Email / Google Chat alerts. Channels come from the Settings tab; empty = off. */

function sendAlert_(subject, body, settings) {
  const sent = [];
  if (settings.emails.length) {
    try {
      MailApp.sendEmail({ to: settings.emails.join(','), subject: '[ห้องน้ำ] ' + subject, body: body });
      sent.push('อีเมล');
    } catch (e) {
      console.error('ส่งอีเมลไม่สำเร็จ', e);
    }
  }
  if (settings.webhook) {
    try {
      const res = UrlFetchApp.fetch(settings.webhook, {
        method: 'post',
        contentType: 'application/json; charset=UTF-8',
        payload: JSON.stringify({ text: '*' + subject + '*\n' + body }),
        muteHttpExceptions: true,
      });
      if (res.getResponseCode() < 300) sent.push('Google Chat');
      else console.error('ส่ง Google Chat ไม่สำเร็จ', res.getResponseCode(), res.getContentText());
    } catch (e) {
      console.error('ส่ง Google Chat ไม่สำเร็จ', e);
    }
  }
  return sent;
}

function alertFailure_(rec, settings) {
  const lines = [
    'ห้อง: ' + rec.roomCode + ' ' + rec.roomName,
    'ข้อที่ไม่ผ่าน: ' + rec.failed.join(', '),
    'โดย: ' + rec.name + ' (' + rec.role + ')',
    'เวลา: ' + thaiDate_(rec.date) + ' ' + rec.time,
  ];
  if (rec.note) lines.push('หมายเหตุ: ' + rec.note);
  sendAlert_(rec.roomCode + ' ไม่ผ่าน: ' + rec.failed.join(', '), lines.join('\n'), settings);
}

function alertUnknownPin_(rec, settings) {
  sendAlert_('มีการส่งด้วยรหัสที่ไม่มีในแท็บ Staff',
    'รหัส: ' + rec.pin + '\nห้อง: ' + rec.roomCode + '\nเวลา: ' + thaiDate_(rec.date) + ' ' + rec.time, settings);
}

/** Time trigger (every 30 min): refresh the dashboard and alert once per room per round. */
function checkOverdue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const ctx = loadContext_();
    const daily = readDaily_();
    refreshDashboard_(ctx, daily.map);
    const now = nowParts_();
    const p = props_();
    for (const k of Object.keys(p.getProperties())) {
      if (k.indexOf('ALERTED_') === 0 && k.indexOf('ALERTED_' + now.date) !== 0) p.deleteProperty(k);
    }
    if (ctx.settings.workdays.indexOf(now.dow) < 0) return;
    const late = overdueRooms(ctx.rooms, entriesOn_(daily.map, now.date), now.minute, ctx.settings);
    for (const slot of ['morning', 'afternoon']) {
      const key = 'ALERTED_' + now.date + '_' + slot;
      const done = JSON.parse(p.getProperty(key) || '[]');
      const fresh = late[slot].filter((c) => done.indexOf(c) < 0);
      if (!fresh.length) continue;
      const list = fresh.map((c) => c + ' ' + roomLabel(ctx.roomsByCode[c])).join('\n');
      sendAlert_('รอบ' + APP.SLOT_LABEL[slot] + ' ยังไม่มีบันทึก ' + fresh.length + ' ห้อง',
        list + '\n\nดูสถานะ: ' + ss_().getUrl(), ctx.settings);
      p.setProperty(key, JSON.stringify(done.concat(fresh)));
    }
  } finally {
    lock.releaseLock();
  }
}

/** Menu: send a test message to every configured channel. */
function testAlert() {
  const settings = readSettings_();
  if (!settings.emails.length && !settings.webhook) {
    notify_('ยังไม่ได้ใส่ "' + APP.SETTINGS.EMAILS + '" หรือ "' + APP.SETTINGS.WEBHOOK + '" ในแท็บ Settings');
    return;
  }
  const sent = sendAlert_('ทดสอบการแจ้งเตือน', 'ถ้าได้รับข้อความนี้ แปลว่าการแจ้งเตือนใช้ได้แล้ว', settings);
  notify_(sent.length ? 'ส่งแล้วทาง: ' + sent.join(', ') : 'ส่งไม่สำเร็จ ดู log ที่ ส่วนขยาย > Apps Script > การดำเนินการ');
}
