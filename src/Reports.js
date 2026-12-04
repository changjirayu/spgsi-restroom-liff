/** Dashboard (today) and the monthly report that looks like the paper form. */

function refreshDashboard() {
  refreshDashboard_(loadContext_(), readDaily_().map);
  toast_('อัปเดต Dashboard แล้ว');
}

function refreshDashboard_(ctx, dailyMap) {
  const ss = ss_();
  const sh = ss.getSheetByName(APP.SHEETS.DASH) || ss.insertSheet(APP.SHEETS.DASH);
  const now = nowParts_();
  const isWorkday = ctx.settings.workdays.indexOf(now.dow) >= 0;
  const rows = dashboardRows(ctx.rooms, entriesOn_(dailyMap, now.date), now.minute, ctx.settings, isWorkday);
  const C = APP.COLORS;

  sh.clear();
  sh.getRange('A1').setValue('สถานะวันนี้ ' + thaiDate_(now.date) + '  (อัปเดต ' + now.time + ')')
    .setFontSize(14).setFontWeight('bold');
  sh.getRange('A2').setValue(isWorkday
    ? 'เขียว = ผ่าน   ส้ม = มีข้อไม่ผ่าน   แดง = เลยเวลาแล้วยังไม่มีบันทึก   เทา = ยังไม่ถึงเวลา'
    : 'วันนี้ไม่ใช่วันทำงาน (ตั้งในแท็บ Settings) ระบบไม่แจ้งเตือน').setFontColor('#757575');

  const head = ['ห้อง', 'รอบเช้า', 'รอบบ่าย', 'ผู้ตรวจ'];
  sh.getRange(4, 1, 1, head.length).setValues([head])
    .setFontWeight('bold').setBackground(C.header).setFontColor('#ffffff');
  let next = 5;
  if (rows.length) {
    const values = rows.map((r) => [r.code + ' ' + r.label, r.morning.text, r.afternoon.text, r.inspector.text]);
    const bg = rows.map((r) => ['#ffffff', C[r.morning.status], C[r.afternoon.status], C[r.inspector.status]]);
    sh.getRange(next, 1, values.length, head.length).setValues(values).setBackgrounds(bg)
      .setWrap(true).setVerticalAlignment('top');
    next += values.length;
  } else {
    sh.getRange(next, 1).setValue('ยังไม่มีห้องที่ใช้งาน เพิ่มในแท็บ Rooms');
    next += 1;
  }

  const counts = personCounts(Object.keys(dailyMap).map((k) => dailyMap[k]), now.date.slice(0, 7));
  next += 1;
  sh.getRange(next, 1).setValue('เดือนนี้ ใครทำไปกี่รอบ').setFontWeight('bold');
  next += 1;
  sh.getRange(next, 1, 1, 3).setValues([['ชื่อ', 'รอบทำความสะอาด', 'ครั้งที่ตรวจ']])
    .setFontWeight('bold').setBackground(C.header).setFontColor('#ffffff');
  if (counts.length) sh.getRange(next + 1, 1, counts.length, 3).setValues(counts);

  sh.setColumnWidth(1, 280);
  sh.setColumnWidths(2, 3, 210);
  sh.setFrozenRows(4);
}

function ensureMonthlySheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(APP.SHEETS.MONTHLY);
  if (sh) return sh;
  sh = ss.insertSheet(APP.SHEETS.MONTHLY);
  sh.getRange('A1:A2').setValues([['ห้อง'], ['เดือน (ปปปป-ดด)']]).setFontWeight('bold');
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(sheet_(APP.SHEETS.ROOMS).getRange('A2:A'), true)
    .setAllowInvalid(false).build();
  sh.getRange('B1').setDataValidation(rule).setBackground('#fff1c2');
  sh.getRange('B2').setNumberFormat('@').setValue(fmt_(new Date(), 'yyyy-MM')).setBackground('#fff1c2');
  sh.getRange('C1').setValue('เลือกห้องและเดือน แล้วกดเมนู ระบบห้องน้ำ > สร้างรายงานรายเดือน').setFontColor('#757575');
  sh.setColumnWidth(1, 110);
  return sh;
}

/** Menu: build the paper-style grid for the room in B1 and month in B2. */
function buildMonthly() {
  const sh = ensureMonthlySheet_();
  const code = String(sh.getRange('B1').getDisplayValue()).trim();
  const m = String(sh.getRange('B2').getDisplayValue()).trim().match(/^(\d{4})-(\d{1,2})$/);
  if (!code || !m) {
    notify_('เลือกรหัสห้องในช่อง B1 และใส่เดือนแบบ 2026-12 ในช่อง B2 ก่อน');
    return;
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const ctx = loadContext_();
  const room = ctx.roomsByCode[code];
  if (!room) {
    notify_('ไม่พบห้อง ' + code + ' ในแท็บ Rooms');
    return;
  }
  const daily = readDaily_();
  const entries = Object.keys(daily.map).map((k) => daily.map[k]).filter((e) => e.roomCode === code);
  const grid = monthlyGrid(entries, year, month, room.hasUrinal);

  const W = 1 + APP.ITEMS.length * 2 + 4;
  const TOP = 4;
  const area = sh.getRange(TOP, 1, sh.getMaxRows() - TOP + 1, Math.max(sh.getMaxColumns(), W));
  area.breakApart();
  area.clear();

  const mm = String(month).padStart(2, '0');
  sh.getRange(TOP, 1).setValue('รายงานการทำความสะอาดห้องน้ำ (สร้างจากระบบ)').setFontWeight('bold').setFontSize(13);
  sh.getRange(TOP + 1, 1).setValue(
    'ห้อง: ' + code + ' ' + roomLabel(room) +
    (room.dept ? '   แผนก: ' + room.dept : '') +
    '   เดือน: ' + mm + '/' + year +
    '   อ้างอิงแบบฟอร์ม ' + APP.DOC_REF);

  const H1 = TOP + 2;
  const H2 = TOP + 3;
  const lastCols = ['ผู้ตรวจ', 'คนทำรอบเช้า', 'คนทำรอบบ่าย', 'หมายเหตุ'];
  sh.getRange(H1, 1, 2, 1).merge().setValue('วัน/เดือน/ปี');
  APP.ITEMS.forEach((item, i) => {
    const c = 2 + i * 2;
    sh.getRange(H1, c, 1, 2).merge().setValue(item);
    sh.getRange(H2, c, 1, 2).setValues([['เช้า', 'บ่าย']]);
  });
  lastCols.forEach((t, i) => sh.getRange(H1, 2 + APP.ITEMS.length * 2 + i, 2, 1).merge().setValue(t));
  sh.getRange(H1, 1, 2, W).setFontWeight('bold').setBackground(APP.COLORS.header).setFontColor('#ffffff')
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);

  const DATA = H2 + 1;
  const body = sh.getRange(DATA, 1, grid.length, W);
  body.setNumberFormat('@').setValues(grid).setVerticalAlignment('top').setFontSize(10);
  sh.getRange(DATA, 2, grid.length, APP.ITEMS.length * 2).setHorizontalAlignment('center');
  const bg = grid.map((row) => row.map((v, c) => {
    if (c >= 1 && c <= APP.ITEMS.length * 2) {
      if (v === 'X') return APP.COLORS.late;
      if (v === '-') return '#eeeeee';
    }
    return '#ffffff';
  }));
  body.setBackgrounds(bg);
  sh.getRange(H1, 1, grid.length + 2, W).setBorder(true, true, true, true, true, true, '#9e9e9e', SpreadsheetApp.BorderStyle.SOLID);

  const end = DATA + grid.length;
  sh.getRange(end + 1, 1).setValue('/ = ได้มาตรฐาน    X = ไม่ได้มาตรฐาน    ว่าง = ไม่มีบันทึก    - = ห้องนี้ไม่มีรายการนี้');
  sh.getRange(end + 2, 1).setValue('พิมพ์: ไฟล์ > ดาวน์โหลด > PDF  เลือกแนวนอน และ "พอดีกับความกว้าง"').setFontColor('#757575');

  sh.setColumnWidth(1, 110);
  sh.setColumnWidths(2, APP.ITEMS.length * 2, 46);
  sh.setColumnWidth(W - 3, 150);
  sh.setColumnWidths(W - 2, 2, 120);
  sh.setColumnWidth(W, 240);
  ss_().setActiveSheet(sh);
  toast_('สร้างรายงาน ' + code + ' เดือน ' + mm + '/' + year + ' แล้ว');
}
