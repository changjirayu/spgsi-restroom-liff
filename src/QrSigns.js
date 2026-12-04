/**
 * Menu: printable QR signs, one per active room (2 per A4 page).
 * The QR images are drawn in the viewer's browser, so the links never go to a third-party QR service.
 */
function showQrSigns() {
  const rooms = readRooms_().filter((r) => r.active);
  if (!rooms.length) {
    notify_('ยังไม่มีห้องที่ใช้งานในแท็บ Rooms');
    return;
  }
  const sh = sheet_(APP.SHEETS.ROOMS);
  const C = APP.ROOM_COL;
  const links = sh.getRange(1, C.LINE_LINK, sh.getLastRow(), 1).getValues();
  const signs = rooms.map((r) => ({ code: r.code, label: roomLabel(r), line: String(links[r.row - 1][0] || '') }));
  if (!signs.some((s) => s.line)) {
    notify_('ยังไม่มีลิงก์ LINE ให้ใส่ LINE LIFF ID ในแท็บ Settings แล้วกดเมนู อัปเดตลิงก์ QR ก่อน');
    return;
  }
  const t = HtmlService.createTemplateFromFile('QrSignsPage');
  t.signsJson = JSON.stringify(signs).replace(/</g, '\\u003c');
  SpreadsheetApp.getUi().showModalDialog(t.evaluate().setWidth(1000).setHeight(720), 'ป้าย QR ติดห้องน้ำ');
}
