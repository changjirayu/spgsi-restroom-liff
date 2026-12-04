# ระบบบันทึกทำความสะอาดห้องน้ำ (LINE + Google Apps Script)

ระบบนี้ใช้แทนแบบฟอร์มกระดาษตรวจความสะอาดห้องน้ำที่แขวนไว้ในแต่ละห้อง (แบบฟอร์ม PCS, IS-F/O-02-01) ของ SPGS International School Bangkok

แม่บ้าน **สแกน QR ที่ติดในห้องน้ำ** แล้วหน้าบันทึกจะเปิดใน LINE ระบบรู้ว่าใครเป็นคนสแกนจาก **บัญชี LINE** แม่บ้านแตะ **ผ่าน / ไม่ผ่าน** 10 รายการเหมือนกระดาษเดิมแล้วกดส่ง ข้อมูลไปลง **Google Sheet** ของโรงเรียน

ไม่ต้องลงแอปเพิ่ม ไม่ต้องจำรหัส และไม่ต้อง login Google

```
แม่บ้านสแกน QR ──► LINE เปิดหน้า LIFF ──► หน้าเว็บ (GitHub Pages, branch gh-pages)
                     │ ยืนยันตัวตน              │ POST (fetch)
                     ▼                          ▼
              บัตรยืนยันจาก LINE ──► Apps Script web app เช็กบัตรกับ LINE ──► Google Sheet
                 (ID token)          แล้วบันทึก LineLog / Daily           Dashboard, รายงานรายเดือน
                                     และแจ้งเตือนถ้าไม่ผ่านหรือเลยเวลา        อีเมล / Google Chat
```

## หน้าที่ของแต่ละส่วน

| ส่วน | ทำอะไร | ค่าใช้จ่าย |
|---|---|---|
| LINE Login channel + LIFF | เปิดหน้าใน LINE และยืนยันตัวตน (ID token) | ฟรี |
| GitHub Pages (branch `gh-pages`) | โฮสต์หน้าเว็บ ซึ่งเป็นไฟล์ static จากโฟลเดอร์ `liff/` | ฟรี (repo สาธารณะ ใช้ไม่ถึง 1% ของโควตา) |
| Google Apps Script (web app) | หลังบ้าน (`doPost`) และหน้าสำรอง (`doGet`) | ฟรีในโควตา Google Workspace |
| Google Sheet | เก็บข้อมูล, Dashboard, รายงานรายเดือน, ตั้งค่า | ฟรี |

LINE **ไม่ได้เก็บข้อมูลการทำความสะอาด** ระบบได้จาก LINE แค่รหัสบัญชี (userId) กับชื่อ LINE ตอนลงทะเบียน

## โครงสร้างไฟล์

```
src/                 โค้ด Apps Script (clasp push จากโฟลเดอร์นี้)
  Config.js          ค่าคงที่: 10 รายการตรวจ, ชื่อแท็บ, คอลัมน์, ชื่อค่าใน Settings
  Logic.js           ฟังก์ชันล้วน ไม่เรียก service ของ Google เลย จึงทดสอบบนเครื่องได้
  WebApp.js          doPost (API ที่หน้า LIFF เรียก), เช็ก ID token กับ LINE, doGet + liffApi (หน้าสำรอง)
  Sheets.js          อ่านเขียนแท็บต่างๆ
  Records.js         แปลงการส่งเป็นแถวใน Daily, คำนวณ Daily ใหม่ทั้งหมด
  Reports.js         Dashboard และรายงานรายเดือนหน้าตาแบบกระดาษเดิม
  Alerts.js          แจ้งเตือนอีเมล / Google Chat, เช็กห้องที่เลยเวลาทุก 30 นาที
  Setup.js           เมนู, ติดตั้งระบบ, ลิงก์ QR LINE
  QrSigns.js + QrSignsPage.html   ป้าย QR สำหรับพิมพ์ (สร้าง QR ในเบราว์เซอร์ ไม่ส่งลิงก์ไปบริการภายนอก)
  SelfTest.js        เมนูทดสอบระบบ LINE แบบจำลองกับ Sheet จริง
  FormPathA.js       ทาง A (Google Form + PIN) ปิดใช้งานอยู่ เก็บไว้เผื่อเปิดคืน
  LiffPage.html      หน้าสำรองที่สร้างอัตโนมัติจาก liff/ ห้ามแก้เอง
liff/                หน้า LIFF ที่ใช้จริง (index.html, style.css, app.js, config.js) ขึ้น GitHub Pages ผ่าน branch gh-pages
                     ใช้ ?mock=form ดูหน้าตาได้โดยไม่ต้องมี LINE
scripts/build-gas-page.js   รวม liff/ เป็น src/LiffPage.html (หน้าสำรอง)
test/                node --test (logic, LINE)
```

## ติดตั้งใหม่ตั้งแต่ศูนย์

ต้องมี Node.js, [clasp](https://github.com/google/clasp) และบัญชี Google Workspace ของโรงเรียน

1. `clasp login` แล้วรัน `clasp create --type sheets --title "ระบบบันทึกทำความสะอาดห้องน้ำ" --rootDir src` ในโฟลเดอร์นี้
2. `node scripts/build-gas-page.js && clasp push`
3. เปิด Sheet ที่สร้างขึ้น > เมนู **ระบบห้องน้ำ > ติดตั้งระบบ** แล้วอนุญาตสิทธิ์
4. `clasp create-deployment --description "web app"` แล้วจดลิงก์ `https://script.google.com/macros/s/<deploymentId>/exec`
   - `appsscript.json` ตั้งให้รันในชื่อเจ้าของ และให้ทุกคนเรียกได้ (`ANYONE_ANONYMOUS`)
5. LINE Developers: สร้าง Provider > **LINE Login channel** (ภูมิภาค Thailand, App type: Web app) แล้วกด **Publish**
6. ใน channel > **LIFF** > Add: Size **Full**, Endpoint URL = `https://<github-user>.github.io/<repo>/`, Scopes **openid** และ **profile**, Add friend Off
7. ใส่ LIFF ID และลิงก์ `/exec` จากข้อ 4 ลงใน `liff/config.js` แล้วรัน `git subtree push --prefix liff origin gh-pages`
   จากนั้นตั้ง GitHub repo > Settings > Pages > Source = branch `gh-pages` / root
8. แท็บ Settings: ใส่ "LINE LIFF ID" และ "LINE Login channel ID"
9. ใส่ห้องจริงในแท็บ Rooms > เมนู **อัปเดตลิงก์ QR** > เมนู **พิมพ์ป้าย QR ติดห้องน้ำ**

## แก้โค้ด

```sh
node --test test/                      # ทดสอบ logic บนเครื่อง

# แก้หน้า LIFF (liff/)
git push && git subtree push --prefix liff origin gh-pages   # หน้าเว็บอัปเดตภายในราว 1 นาที

# แก้หลังบ้าน (src/)
node scripts/build-gas-page.js         # อัปเดตหน้าสำรองให้ตรงกับ liff/
clasp push
clasp update-deployment <deploymentId> # อัปเดต web app โดยลิงก์ /exec ยังเหมือนเดิม
```

ถ้าสร้าง deployment ใหม่แทนการ update ลิงก์ `/exec` จะเปลี่ยน ต้องแก้ `API_URL` ใน `liff/config.js` ด้วย ส่วนลิงก์ QR บนป้ายไม่เปลี่ยน เพราะชี้ไปที่ LIFF

## ใช้งานประจำ

- **แม่บ้านคนใหม่:** สแกน QR ครั้งแรก ระบบใส่ชื่อ LINE ไว้ให้ แก้เป็นชื่อจริงแล้วกดลงทะเบียน ใช้ได้ทันที **ไม่ต้องให้หัวหน้าอนุมัติ** ระบบเพิ่มแถวในแท็บ Staff ให้เอง พร้อมรหัสพนักงาน และจดชื่อใน LINE ไว้ในหมายเหตุ
- **คนที่ออก:** เปลี่ยนสถานะใน Staff เป็น "ออกแล้ว" แล้วจะบันทึกไม่ได้อีก ห้ามลบแถว เพราะรหัสพนักงานต้องไม่ถูกใช้ซ้ำ
- **เปลี่ยนมือถือหรือบัญชี LINE:** สแกนแล้วลงทะเบียนใหม่ จะได้แถวใหม่ แถวเก่าให้ตั้งเป็น "ออกแล้ว"
- **ผู้ตรวจ:** ลงทะเบียนแบบเดียวกัน แล้วเปลี่ยนบทบาทใน Staff เป็น "ผู้ตรวจ" ผลของผู้ตรวจจะไปอยู่ในช่องผู้ตรวจ
- **เพิ่มหรือแก้ห้อง:** แก้แท็บ Rooms > เมนู อัปเดตลิงก์ QR > พิมพ์ป้ายใหม่ให้ห้องที่เพิ่ม
- **รายงานรายเดือนให้ PCS:** แท็บ Monthly เลือกห้องและเดือน > เมนู สร้างรายงานรายเดือน > ไฟล์ > ดาวน์โหลด PDF

## แท็บใน Sheet

| แท็บ | ใครแก้ | เก็บอะไร |
|---|---|---|
| Dashboard | ระบบ | สถานะวันนี้ทุกห้อง (เช้า / บ่าย / ผู้ตรวจ) อัปเดตทุกครั้งที่มีคนส่ง และทุก 30 นาที |
| LineLog | ระบบ (ล็อก) | ทุกครั้งที่กดส่ง |
| Daily | ระบบ | 1 แถว = 1 ห้อง 1 วัน |
| Monthly | คนดูแล | รายงานรายเดือนแบบกระดาษเดิม |
| Staff | ระบบ + คนดูแล | รายชื่อ, บทบาท, สถานะ, รหัสพนักงาน, LINE user ID |
| Rooms | คนดูแล | รหัสห้อง, จุด, ชั้น, ประเภท, มีโถปัสสาวะไหม, ใช้งานไหม, ลิงก์ QR LINE |
| Settings | คนดูแล | เวลาตัดรอบเช้า/บ่าย, เวลาที่ต้องเสร็จ, วันทำงาน, อีเมล / Google Chat webhook, ค่า LINE |

## ความปลอดภัยและข้อมูลส่วนบุคคล

- ทุกคำขอต้องมี ID token จาก LINE หลังบ้านเช็กกับ `https://api.line.me/oauth2/v2.1/verify` ทุกครั้ง ไม่เชื่อ userId หรือชื่อที่หน้าเว็บส่งมา
- ไม่มีขั้นอนุมัติคนลงทะเบียน (ตัดสินใจเมื่อ 4 ธ.ค. 2026) ใครมีลิงก์หรือรูป QR ก็ลงทะเบียนได้ แต่ทุกแถวจดชื่อใน LINE ไว้ ตรวจย้อนหลังได้
- เก็บแค่ชื่อ, บทบาท, LINE userId และผลการตรวจ ไม่เก็บเบอร์โทร เลขบัตร หรือรูป แม่บ้านเป็นพนักงาน PCS จึงควรแจ้งตาม PDPA ว่าเก็บอะไร เพื่ออะไร และเก็บนานเท่าไหร่
- ไม่มีรหัสลับใน repo นี้ ไฟล์ `.clasp.json` (script ID / Sheet ID) และ `NOTES.local.md` (ลิงก์ของระบบจริง) ไม่ได้ commit

## ข้อจำกัดที่รู้แล้ว

- **ห้ามโฮสต์หน้า LIFF บน Apps Script** (ทดสอบเมื่อ 4 ธ.ค. 2026) หน้า `doGet` อยู่ใน iframe ของ Google ทำให้ `liff.init()` ค้างในแอป LINE และพาไป login LINE ในเบราว์เซอร์ไม่ได้ หน้าจริงจึงอยู่บน GitHub Pages ส่วน `doGet` เก็บไว้เป็นทางสำรอง
- **แนะนำให้สแกนด้วยแอป LINE** (ไอคอนสแกนในช่องค้นหาหน้าแรก) ตามที่ป้ายเขียนไว้ ถ้าสแกนด้วยกล้อง iPhone จะเด้งเข้าแอป LINE ได้ แต่ถ้าเครื่องไหนเปิดในเบราว์เซอร์ จะต้อง login LINE บนเว็บอีกขั้น

- ชื่อใน Dashboard และ Daily เป็นชื่อตอนที่ส่ง ถ้าแก้ชื่อใน Staff แล้วอยากให้ของเก่าเปลี่ยนตาม ให้กดเมนู **คำนวณ Daily ใหม่จาก Log**
- ทาง A (Google Form + PIN) ปิดอยู่ ฟอร์มเดิมปิดรับคำตอบแล้ว ส่วนแท็บ Log กับคอลัมน์ PIN ถูกซ่อน ถ้าจะเปิดคืน ดูหัวไฟล์ `src/FormPathA.js`
- LINE Login channel ที่ Publish แล้วย้อนกลับเป็น Developing ไม่ได้
