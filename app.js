/*
 * LIFF page: scan the room QR inside LINE -> who am I (from LINE) -> 10 items pass/fail -> send.
 * Preview without LINE: add ?mock=form (or register / noroom / error), optionally &room=A1-M.
 */
(function () {
  'use strict';

  var ICONS = {
    'กระจก': '🪞', 'อ่างล้างมือ': '🚰', 'สบู่': '🧴', 'โถส้วม': '🚽', 'โถปัสสาวะ': '🚹',
    'กระดาษชำระ': '🧻', 'พื้น': '🧹', 'ผนัง': '🧱', 'ถังขยะ': '🗑️', 'กลิ่น': '👃',
  };
  var cfg = window.RESTROOM_CONFIG || {};
  var state = { idToken: '', room: '', me: null, results: {}, sending: false, mock: '', mockRegistered: false, loadingTimer: null, stage: 'start', t0: Date.now() };

  function $(id) { return document.getElementById(id); }

  function show(name) {
    if (name !== 'loading' && state.loadingTimer) {
      clearTimeout(state.loadingTimer);
      state.loadingTimer = null;
    }
    var screens = document.querySelectorAll('[data-screen]');
    for (var i = 0; i < screens.length; i++) screens[i].hidden = screens[i].getAttribute('data-screen') !== name;
    window.scrollTo(0, 0);
  }

  function showError(message, canRetry) {
    $('error-msg').textContent = message;
    $('error-retry').hidden = canRetry === false;
    show('error');
  }

  function slotText(slot, time) {
    return (slot === 'ผู้ตรวจ' ? 'ตรวจห้อง' : 'รอบ' + slot) + ' · ' + time;
  }

  // ---- API ----
  // Served by Apps Script (cfg.USE_GAS): call the server directly with google.script.run.
  // Hosted elsewhere: POST to the web app; a text/plain body keeps it a "simple" CORS request.
  function api(action, data) {
    if (state.mock) return mockApi(action, data);
    var body = Object.assign({ action: action, idToken: state.idToken }, data || {});
    if (cfg.USE_GAS && window.google && google.script && google.script.run) {
      return new Promise(function (resolve, reject) {
        google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).liffApi(JSON.stringify(body));
      });
    }
    return fetch(cfg.API_URL, { method: 'POST', body: JSON.stringify(body) }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  // ---- start ----
  function start() {
    show('loading');
    // Never spin forever: after 20 s say so and offer a retry.
    state.loadingTimer = setTimeout(function () {
      report('timeout');
      showError('โหลดนานเกินไป ตรวจสัญญาณเน็ต หรือเปิดหน้านี้ด้วยแอป LINE แล้วลองใหม่' + diag());
    }, 25000);
    state.mock = new URLSearchParams(location.search).get('mock') || '';
    var ready;
    if (state.mock) {
      document.body.classList.add('is-mock');
      state.idToken = 'mock';
      ready = Promise.resolve(true);
    } else if (!cfg.LIFF_ID || (!cfg.API_URL && !cfg.USE_GAS)) {
      showError('ยังไม่ได้ตั้งค่า LIFF_ID และ API_URL', false);
      return;
    } else {
      state.stage = 'liff.init';
      ready = liff.init({ liffId: cfg.LIFF_ID }).then(function () {
        state.stage = 'liff.ready';
        if (!liff.isLoggedIn()) {
          // Opened outside the LINE app (e.g. the phone camera opened a browser).
          // Inside Apps Script the page is in an iframe and LINE's login page refuses to load there,
          // so ask for the LINE app instead of calling liff.login().
          if (cfg.USE_GAS) {
            showOpenInLine();
            return false;
          }
          liff.login({ redirectUri: location.href });
          return false;
        }
        state.stage = 'getIDToken';
        state.idToken = liff.getIDToken();
        if (!state.idToken) {
          showError('ไม่ได้รับการยืนยันตัวตนจาก LINE (ผู้ดูแล: เปิด scope openid ใน LIFF)', false);
          return false;
        }
        return true;
      });
    }
    ready.then(function (ok) {
      if (!ok) return;
      // Read the room after liff.init: LIFF restores the original ?room= query during init.
      // Inside Apps Script the page sits in an iframe without that query, so the server passes it in.
      state.room = (cfg.ROOM || new URLSearchParams(location.search).get('room') || '').trim();
      return loadMe();
    }).catch(function (err) {
      console.error(err);
      report('error ' + (err && (err.message || err.code) || err));
      // LINE worked but the school's web app could not be reached: say so, and show who LINE says we are.
      if (!state.mock && state.idToken && window.liff && !cfg.USE_GAS) return showLineOnly();
      var detail = err && (err.message || err.code) ? ' (' + (err.code ? err.code + ': ' : '') + (err.message || '') + ')' : '';
      showError('เชื่อมต่อไม่ได้ ตรวจสัญญาณเน็ตแล้วลองใหม่' + detail + diag());
    });
  }

  // Small diagnostics so a screenshot (and the Apps Script log) shows where loading stopped.
  function diag() {
    var inClient = '?';
    try { inClient = window.liff && liff.isInClient ? String(liff.isInClient()) : 'no-sdk'; } catch (e) { inClient = 'n/a'; }
    return '\n[ขั้น: ' + state.stage + ' · ในแอป LINE: ' + inClient + ' · ' + Math.round((Date.now() - state.t0) / 1000) + 's]';
  }

  function report(what) {
    try {
      if (cfg.USE_GAS && window.google && google.script && google.script.run) {
        google.script.run.clientLog(what + ' | ' + diag().trim() + ' | ' + navigator.userAgent);
      }
    } catch (e) { /* best effort */ }
  }

  function showOpenInLine() {
    var room = (cfg.ROOM || new URLSearchParams(location.search).get('room') || '').trim();
    $('open-in-line').href = 'https://line.me/R/app/' + cfg.LIFF_ID + (room ? '?room=' + encodeURIComponent(room) : '');
    show('openinline');
  }

  function showLineOnly() {
    var t = null;
    try { t = liff.getDecodedIDToken(); } catch (e) { t = null; }
    $('lineonly-name').textContent = t && t.name ? t.name : '(ไม่ทราบชื่อ)';
    show('lineonly');
  }

  $('lineonly-retry').addEventListener('click', function () { location.reload(); });

  function loadMe() {
    state.stage = 'api:me';
    return api('me', { room: state.room }).then(function (me) {
      state.stage = 'me:' + (me && me.ok ? 'ok' : (me && me.error) || 'fail');
      if (!me.ok) return showError(me.message || 'เกิดข้อผิดพลาด');
      state.me = me;
      if (me.inactive) return showError('บัญชีนี้ถูกปิดแล้ว ติดต่อหัวหน้า', false);
      if (!me.registered) return showRegister();
      if (!me.room) {
        $('noroom-name').textContent = me.name;
        return show('noroom');
      }
      renderForm();
    });
  }

  // ---- first-time self-registration (name pre-filled from LINE, editable) ----
  function showRegister() {
    $('reg-name').value = (state.me && state.me.lineName) || '';
    $('reg-msg').textContent = '';
    show('register');
    setTimeout(function () { $('reg-name').focus(); }, 60);
  }

  $('reg-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var name = $('reg-name').value.replace(/\s+/g, ' ').trim();
    if (Array.from(name).length < 2) {
      $('reg-msg').textContent = 'กรอกชื่อ-นามสกุลก่อน';
      return;
    }
    var btn = $('reg-submit');
    btn.disabled = true;
    $('reg-msg').textContent = '';
    api('register', { name: name }).then(function (r) {
      if (!r.ok) {
        $('reg-msg').textContent = r.message || 'ลงทะเบียนไม่สำเร็จ';
        return;
      }
      $('welcome-name').textContent = r.name;
      show('registered');
    }).catch(function () {
      $('reg-msg').textContent = 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง';
    }).then(function () { btn.disabled = false; });
  });

  $('welcome-next').addEventListener('click', function () {
    show('loading');
    loadMe().catch(function () { showError('เชื่อมต่อไม่ได้ ตรวจสัญญาณเน็ตแล้วลองใหม่'); });
  });

  // ---- checklist ----
  function renderForm() {
    var me = state.me;
    $('room-label').textContent = me.room.label;
    $('room-code').textContent = me.room.code;
    $('hello-name').textContent = me.name;
    $('slot').textContent = slotText(me.slot, me.time);
    $('form-msg').textContent = '';
    $('note').value = '';
    var list = $('items');
    list.innerHTML = '';
    state.results = {};
    me.items.forEach(function (item) {
      if (item === me.urinal && !me.room.hasUrinal) return;
      state.results[item] = me.pass;
      list.appendChild(itemRow(item));
    });
    updateSubmit();
    show('form');
  }

  function itemRow(item) {
    var me = state.me;
    var li = document.createElement('li');
    li.className = 'item';
    var icon = document.createElement('span');
    icon.className = 'icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = ICONS[item] || '•';
    var label = document.createElement('span');
    label.className = 'label';
    label.textContent = item;
    var seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', item);
    var pass = button('pass', me.pass);
    var fail = button('fail', me.fail);
    function set(value) {
      state.results[item] = value;
      pass.setAttribute('aria-pressed', String(value === me.pass));
      fail.setAttribute('aria-pressed', String(value === me.fail));
      li.classList.toggle('is-fail', value === me.fail);
      updateSubmit();
    }
    pass.addEventListener('click', function () { set(me.pass); });
    fail.addEventListener('click', function () { set(me.fail); });
    set(me.pass);
    seg.appendChild(pass);
    seg.appendChild(fail);
    li.appendChild(icon);
    li.appendChild(label);
    li.appendChild(seg);
    return li;
  }

  function button(cls, text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    return b;
  }

  function failedItems() {
    return Object.keys(state.results).filter(function (k) { return state.results[k] === state.me.fail; });
  }

  function updateSubmit() {
    var n = failedItems().length;
    $('submit').textContent = n ? 'ส่ง (ไม่ผ่าน ' + n + ' ข้อ)' : 'ส่ง';
  }

  $('submit').addEventListener('click', function () {
    if (state.sending) return;
    state.sending = true;
    var btn = $('submit');
    btn.disabled = true;
    btn.textContent = 'กำลังส่ง...';
    $('form-msg').textContent = '';
    api('submit', { room: state.me.room.code, results: state.results, note: $('note').value }).then(function (r) {
      if (!r.ok) return showError(r.message || 'ส่งไม่สำเร็จ');
      renderDone(r);
    }).catch(function () {
      $('form-msg').textContent = 'ส่งไม่สำเร็จ ตรวจสัญญาณเน็ตแล้วกดส่งอีกครั้ง';
    }).then(function () {
      state.sending = false;
      btn.disabled = false;
      updateSubmit();
    });
  });

  // ---- done ----
  function renderDone(r) {
    $('done-room').textContent = r.room;
    $('done-meta').textContent = slotText(r.slot, r.time) + ' · ' + r.name;
    var f = $('done-failed');
    f.hidden = !r.failed.length;
    f.textContent = r.failed.length ? 'แจ้งหัวหน้าแล้ว: ' + r.failed.join(', ') : '';
    $('close-hint').hidden = true;
    show('done');
  }

  $('close').addEventListener('click', function () {
    if (!state.mock && window.liff && liff.isInClient()) {
      liff.closeWindow();
    } else {
      $('close-hint').hidden = false;
    }
  });

  $('error-retry').addEventListener('click', function () { location.reload(); });

  // ---- preview data (?mock=...) ----
  function mockApi(action, data) {
    var items = ['กระจก', 'อ่างล้างมือ', 'สบู่', 'โถส้วม', 'โถปัสสาวะ', 'กระดาษชำระ', 'พื้น', 'ผนัง', 'ถังขยะ', 'กลิ่น'];
    var men = state.room === 'A1-M';
    var room = state.mock === 'noroom' ? null : {
      code: men ? 'A1-M' : 'A1-F',
      label: men ? 'ห้องน้ำชาย อาคาร A ชั้น 1' : 'ห้องน้ำหญิง อาคาร A ชั้น 1',
      hasUrinal: men,
    };
    return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(function () {
      if (state.mock === 'error') return { ok: false, error: 'auth', message: 'ยืนยันตัวตนกับ LINE ไม่ผ่าน ปิดหน้านี้แล้วสแกนใหม่' };
      if (action === 'me') {
        return {
          ok: true, registered: state.mock !== 'register' || state.mockRegistered, inactive: false,
          name: state.mockName || 'สมศรี', lineName: 'Nok 🌸', role: 'แม่บ้าน', room: room, items: items, urinal: 'โถปัสสาวะ',
          pass: 'ผ่าน', fail: 'ไม่ผ่าน', slot: 'เช้า', time: '08:12',
        };
      }
      if (action === 'register') {
        state.mockRegistered = true;
        state.mockName = data.name;
        return { ok: true, name: data.name, role: 'แม่บ้าน' };
      }
      return {
        ok: true, name: 'สมศรี', room: room.label, time: '08:12', slot: 'เช้า',
        failed: Object.keys(data.results).filter(function (k) { return data.results[k] === 'ไม่ผ่าน'; }),
      };
    });
  }

  start();
})();
