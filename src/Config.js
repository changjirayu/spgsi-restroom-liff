/**
 * Constants shared by every file. Change the checklist here and run
 * "อัปเดตฟอร์มและลิงก์ QR" only if you also accept a new Log column layout.
 *
 * Keep this file free of calls to other files: Apps Script may load it in any order.
 */
const APP = {
  TZ: 'Asia/Bangkok',
  FORM_FILE_NAME: 'ฟอร์มบันทึกทำความสะอาดห้องน้ำ',
  FORM_TITLE: 'ตรวจความสะอาดห้องน้ำ',
  FORM_DESCRIPTION: 'ระหว่างวันหมั่นเติมสบู่ กระดาษชำระ และเก็บขยะ',
  CONFIRMATION: 'บันทึกแล้ว ขอบคุณค่ะ / ครับ',
  DOC_REF: 'IS-F/O-02-01',

  // Same 10 items, same order as the PCS paper form.
  ITEMS: ['กระจก', 'อ่างล้างมือ', 'สบู่', 'โถส้วม', 'โถปัสสาวะ', 'กระดาษชำระ', 'พื้น', 'ผนัง', 'ถังขยะ', 'กลิ่น'],
  URINAL: 'โถปัสสาวะ',
  PASS: 'ผ่าน',
  FAIL: 'ไม่ผ่าน',

  ROLE_CLEANER: 'แม่บ้าน',
  ROLE_INSPECTOR: 'ผู้ตรวจ',
  STATUS_ACTIVE: 'ทำงาน',
  STATUS_LEFT: 'ออกแล้ว',
  ROOM_TYPES: ['ชาย', 'หญิง', 'คนพิเศษ'],

  // Form question titles. The Log sheet headers come from these, so don't rename them in the form.
  Q: {
    ROOM: 'ห้อง',
    PIN: 'รหัสของคุณ (4 หลัก)',
    GRID: 'ผลการตรวจ',
    NOTE: 'หมายเหตุ (ถ้ามี)',
  },

  SHEETS: {
    DASH: 'Dashboard',
    LOG: 'Log',
    LINELOG: 'LineLog',
    DAILY: 'Daily',
    MONTHLY: 'Monthly',
    STAFF: 'Staff',
    ROOMS: 'Rooms',
    SETTINGS: 'Settings',
  },

  // New columns are only ever appended, so sheets made by older versions keep working.
  STAFF_HEADERS: ['PIN', 'ชื่อเล่น', 'ชื่อ-สกุล', 'บทบาท', 'บริษัท', 'สถานะ', 'หมายเหตุ',
    'รหัสพนักงาน (ระบบใส่ให้)', 'LINE user ID (ระบบใส่ให้)', 'ผูก LINE เมื่อ', 'ลงทะเบียนโดย'],
  STAFF_COL: { PIN: 1, ID: 8, LINE_ID: 9, LINE_AT: 10, LINE_BY: 11 }, // 1-based
  ROOM_HEADERS: ['รหัสห้อง', 'จุดปฏิบัติงาน', 'ชั้น', 'แผนก', 'ประเภท', 'มีโถปัสสาวะ', 'ใช้งาน',
    'ลิงก์ QR ฟอร์ม (ระบบใส่ให้)', 'ลิงก์ QR LINE (ระบบใส่ให้)'],
  ROOM_COL: { FORM_LINK: 8, LINE_LINK: 9 }, // 1-based
  LINELOG_HEADERS: ['เวลา', 'รหัสห้อง', 'รหัสพนักงาน', 'ชื่อ', 'บทบาท', 'LINE user ID',
    'กระจก', 'อ่างล้างมือ', 'สบู่', 'โถส้วม', 'โถปัสสาวะ', 'กระดาษชำระ', 'พื้น', 'ผนัง', 'ถังขยะ', 'กลิ่น', 'หมายเหตุ'],
  DAILY_HEADERS: [
    'วันที่', 'รหัสห้อง', 'ห้อง',
    'เช้า: เวลา', 'เช้า: คนทำ', 'เช้า: ข้อไม่ผ่าน',
    'บ่าย: เวลา', 'บ่าย: คนทำ', 'บ่าย: ข้อไม่ผ่าน',
    'ผู้ตรวจ: เวลา', 'ผู้ตรวจ: ชื่อ', 'ผู้ตรวจ: ข้อไม่ผ่าน',
    'หมายเหตุ', 'จำนวนครั้งที่ส่ง',
  ],

  SETTINGS: {
    CUTOFF: 'เวลาตัดรอบ เช้า/บ่าย',
    MORNING_DUE: 'รอบเช้าต้องเสร็จก่อน',
    AFTERNOON_DUE: 'รอบบ่ายต้องเสร็จก่อน',
    WORKDAYS: 'วันทำงาน',
    EMAILS: 'อีเมลแจ้งเตือน',
    WEBHOOK: 'Google Chat webhook',
    FORM_URL: 'ลิงก์ฟอร์ม',
    FORM_EDIT_URL: 'ลิงก์แก้ไขฟอร์ม',
    LIFF_ID: 'LINE LIFF ID',
    LIFF_ID_GAS: 'LINE LIFF ID (หน้าใน Apps Script)',
    LINE_CHANNEL_ID: 'LINE Login channel ID',
    WEBAPP_URL: 'ลิงก์ web app (ใส่ใน config.js ของหน้า LIFF)',
  },
  DEFAULTS: { CUTOFF: '12:00', MORNING_DUE: '12:00', AFTERNOON_DUE: '16:30', WORKDAYS: '1,2,3,4,5' },

  SLOT_LABEL: { morning: 'เช้า', afternoon: 'บ่าย', inspector: 'ผู้ตรวจ' },
  COLORS: { ok: '#cdf4d3', fail: '#ffe0c2', late: '#ffc7c2', wait: '#f2f2f2', na: '#ffffff', header: '#1e1e1e' },
};
