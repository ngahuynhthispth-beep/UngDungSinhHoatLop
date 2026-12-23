// js/app.js — Sinh hoạt lớp 1/8: tự đánh giá + khen bạn (bản thật)
// Giáo viên đăng nhập (cùng tài khoản Magic Class) ở trang không có ?nhom=
// Học sinh vào bằng link nhóm ?nhom=<token>, chỉ thấy nhóm/tổ của mình.
(function () {
  'use strict';
  var C = window.SHCore;
  var app = document.getElementById('app');
  var netEl = document.getElementById('netStatus');

  firebase.initializeApp(window.__FIREBASE_CONFIG__);
  var db = firebase.database();
  var auth = firebase.auth();

  var params = new URLSearchParams(location.search);
  var groupToken = params.get('nhom');
  var myGroupId = C.tokenGroupId(groupToken);

  var session = null;      // sinhHoat/session (đọc công khai)
  var state = null;        // sinhHoat/state (chỉ giáo viên)
  var tokens = {};         // sinhHoatTokens (chỉ giáo viên)
  var teacher = null;
  var teacherTab = 'dieuhanh';
  var online = navigator.onLine;

  // ---------- tiện ích ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  }
  function randSecret() {
    var a = new Uint8Array(12);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a)
      : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    return Array.from(a).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function faceOf(v) { return C.LEVELS[v] ? C.LEVELS[v].face : '—'; }
  function facesHtml(ratings) {
    if (!ratings) return '<span class="badge amber">Chưa gửi</span>';
    return ratings.map(function (v) {
      return '<span title="' + esc(C.LEVELS[v].label) + '">' + faceOf(v) + '</span>';
    }).join(' ');
  }

  // ---------- mạng + hộp thư chờ gửi (wifi yếu) ----------
  var OUTBOX_KEY = 'sinhHoatOutbox';
  function outbox() {
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveOutbox(list) { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)); updateNet(); }
  function updateNet() {
    var pending = outbox().length;
    netEl.textContent = (online ? '🟢 Có mạng' : '🟠 Wifi yếu — lưu tạm trên máy')
      + (pending ? ' · chờ gửi ' + pending : '');
    netEl.className = 'net' + (online ? '' : ' off');
  }
  window.addEventListener('online', function () { online = true; updateNet(); flushOutbox(); });
  window.addEventListener('offline', function () { online = false; updateNet(); });
  db.ref('.info/connected').on('value', function (s) {
    online = !!s.val() && navigator.onLine;
    updateNet();
    if (online) flushOutbox();
  });

  // Học sinh gửi bài qua sinhHoatInbox/<token>/<reqId> (chỉ tạo mới, xem database.rules.json)
  function sendInbox(type, payload) {
    var item = {
      reqId: Date.now().toString(36) + randSecret().slice(0, 8),
      token: groupToken,
      body: { type: type, groupId: myGroupId, createdAt: Date.now(), payload: payload }
    };
    var list = outbox(); list.push(item); saveOutbox(list);
    return flushOutbox();
  }
  var flushing = false;
  function flushOutbox() {
    if (flushing || !online) { updateNet(); return Promise.resolve(); }
    var list = outbox();
    if (!list.length) { updateNet(); return Promise.resolve(); }
    flushing = true;
    var item = list[0];
    return db.ref('sinhHoatInbox/' + item.token + '/' + item.reqId).set(item.body)
      .then(function () {
        saveOutbox(outbox().filter(function (x) { return x.reqId !== item.reqId; }));
        flushing = false;
        return flushOutbox();
      })
      .catch(function () { flushing = false; updateNet(); });
  }
  setInterval(flushOutbox, 15000);
  updateNet();

  // ---------- phiên học (session) dùng chung ----------
  db.ref('sinhHoat/session').on('value', function (snap) {
    session = snap.val();
    if (groupToken) renderPupil();
    else if (teacher && state) renderTeacher();
  });

  function publishSession() {
    if (!state) return Promise.resolve();
    var s = {
      phase: state.current.phase,
      weekLabel: state.current.weekLabel,
      criteria: state.current.criteria,
      groups: state.settings.groups,
      leaders: state.settings.leaders,
      submissions: state.current.submissions || {},
      reviews: state.current.reviews || {},
      updatedAt: Date.now()
    };
    session = s;
    return db.ref('sinhHoat/session').set(s);
  }
  function saveState() {
    return db.ref('sinhHoat/state').set(state).then(publishSession);
  }

  // ---------- giáo viên: đăng nhập, khởi tạo, xử lí hộp thư ----------
  function normalizeState(raw) {
    var d = C.defaultState();
    if (!raw) return d;
    var st = raw;
    st.settings = st.settings || d.settings;
    st.settings.groups = C.toArray(st.settings.groups).map(function (g) {
      return { id: g.id, to: g.to, members: C.toArray(g.members) };
    });
    st.settings.leaders = st.settings.leaders || {};
    st.settings.criteriaBank = C.toArray(st.settings.criteriaBank);
    st.settings.selectedCriteria = C.toArray(st.settings.selectedCriteria);
    st.current = st.current || d.current;
    st.current.criteria = C.toArray(st.current.criteria);
    st.current.submissions = st.current.submissions || {};
    st.current.reviews = st.current.reviews || {};
    Object.keys(st.current.submissions).forEach(function (name) {
      var sub = st.current.submissions[name];
      sub.ratings = C.toArray(sub.ratings);
      sub.praise = C.toArray(sub.praise);
    });
    Object.keys(st.current.reviews).forEach(function (name) {
      st.current.reviews[name].finalRatings = C.toArray(st.current.reviews[name].finalRatings);
    });
    st.history = C.toArray(st.history);
    return st;
  }

  function ensureTokens() {
    return db.ref('sinhHoatTokens').once('value').then(function (snap) {
      tokens = snap.val() || {};
      var updates = {};
      var haveGroup = {};
      Object.keys(tokens).forEach(function (t) {
        if (tokens[t] && tokens[t].active) haveGroup[tokens[t].groupId] = t;
      });
      state.settings.groups.forEach(function (g) {
        if (!haveGroup[g.id]) {
          var t = g.id + '-' + randSecret();
          tokens[t] = { groupId: g.id, active: true, createdAt: Date.now() };
          updates[t] = tokens[t];
        }
      });
      if (Object.keys(updates).length) return db.ref('sinhHoatTokens').update(updates);
    });
  }
  function tokenForGroup(groupId) {
    var found = null;
    Object.keys(tokens).forEach(function (t) {
      if (tokens[t] && tokens[t].active && tokens[t].groupId === groupId) found = t;
    });
    return found;
  }
  function groupLink(groupId) {
    return location.origin + location.pathname + '?nhom=' + tokenForGroup(groupId);
  }

  var processingInbox = false;
  function processInbox() {
    if (processingInbox || !state) return;
    processingInbox = true;
    db.ref('sinhHoatInbox').once('value').then(function (snap) {
      var all = snap.val() || {};
      var changed = false;
      var deletions = [];
      Object.keys(all).forEach(function (token) {
        Object.keys(all[token] || {}).forEach(function (reqId) {
          var req = all[token][reqId];
          var ok = false;
          if (req && req.type === 'self') {
            if (!C.validateSelf(req.payload, state.settings.groups, state.current.criteria)
                && req.payload.groupId === req.groupId) {
              state.current.submissions[req.payload.name] = {
                ratings: C.toArray(req.payload.ratings),
                praise: C.toArray(req.payload.praise),
                groupId: req.groupId,
                at: req.createdAt
              };
              ok = true;
            }
          } else if (req && req.type === 'review') {
            if (!C.validateReview(req.payload, state.settings.groups, state.current.criteria, req.groupId)) {
              state.current.reviews[req.payload.pupil] = {
                status: req.payload.status,
                finalRatings: C.toArray(req.payload.finalRatings),
                noteCriterion: typeof req.payload.noteCriterion === 'number' ? req.payload.noteCriterion : -1,
                noteReason: req.payload.noteReason || '',
                byGroup: req.groupId,
                at: req.createdAt
              };
              ok = true;
            }
          }
          // Bài hợp lệ hay không cũng xoá khỏi hộp thư để không kẹt hàng đợi;
          // bài sai định dạng không vào kết quả.
          deletions.push(db.ref('sinhHoatInbox/' + token + '/' + reqId).remove());
          if (ok) changed = true;
        });
      });
      return Promise.all(deletions).then(function () {
        processingInbox = false;
        if (changed) return saveState().then(renderTeacher);
      });
    }).catch(function () { processingInbox = false; });
  }

  function startTeacher(user) {
    teacher = user;
    db.ref('sinhHoat/state').once('value').then(function (snap) {
      var firstRun = !snap.val();
      state = normalizeState(snap.val());
      return ensureTokens().then(function () {
        return firstRun ? saveState() : publishSession();
      });
    }).then(function () {
      renderTeacher();
      db.ref('sinhHoatInbox').on('value', function () { processInbox(); });
      processInbox();
    }).catch(function (err) {
      app.innerHTML = '<div class="card"><h1>Chưa mở được dữ liệu</h1>'
        + '<p>Có thể bộ khóa Firebase (database.rules.json) chưa được Publish, '
        + 'hoặc tài khoản chưa phải giáo viên. Chị xem file HUONG_DAN.md nhé.</p>'
        + '<p><small>' + esc(err && err.message) + '</small></p>'
        + '<button onclick="location.reload()">Thử lại</button></div>';
    });
  }

  function renderLogin(msg) {
    app.innerHTML = '<div class="card" style="max-width:480px;margin:40px auto">'
      + '<h1 class="center">🌻 Sinh hoạt lớp 1/8</h1>'
      + '<p class="center">Trang giáo viên — đăng nhập bằng tài khoản Magic Class của chị.</p>'
      + (msg ? '<p class="warn">' + esc(msg) + '</p>' : '')
      + '<label>Email</label><input type="email" id="email" autocomplete="username">'
      + '<label>Mật khẩu</label><input type="password" id="password" autocomplete="current-password">'
      + '<p><button class="primary" id="loginBtn" style="width:100%">Đăng nhập</button></p>'
      + '<p><small>Học sinh vào bằng mã QR của nhóm, không đăng nhập ở đây. Phụ huynh không xem phần này.</small></p></div>';
    document.getElementById('loginBtn').onclick = function () {
      var email = document.getElementById('email').value.trim();
      var password = document.getElementById('password').value;
      auth.signInWithEmailAndPassword(email, password).catch(function () {
        renderLogin('Email hoặc mật khẩu chưa đúng, chị thử lại nhé.');
      });
    };
  }

  if (!groupToken) {
    auth.onAuthStateChanged(function (user) {
      if (!user) { teacher = null; renderLogin(); return; }
      db.ref('teachers/' + user.uid).once('value').then(function (snap) {
        if (snap.val() === true) startTeacher(user);
        else {
          auth.signOut();
          renderLogin('Tài khoản này chưa được cấp quyền giáo viên (teachers/<uid>).');
        }
      }).catch(function () { renderLogin('Chưa kiểm tra được quyền giáo viên, chị thử lại nhé.'); });
    });
  }

  // ---------- bảng tổ đánh giá (dùng chung giáo viên + iPad tổ) ----------
  var reviewDraft = {}; // pupil -> {criterion, reason, ratings}
  function reviewTableHtml(to, cur, groups) {
    var pupils = C.allPupils(groups).filter(function (p) { return p.to === to; });
    var received = C.praiseReceived(cur);
    var html = '<div class="card"><h3>Tổ ' + to + '</h3><div style="overflow-x:auto"><table>'
      + '<tr><th>Bạn</th><th>Tự đánh giá</th><th>Được khen</th><th>Tổ chốt</th><th></th></tr>';
    pupils.forEach(function (p) {
      var sub = cur.submissions[p.name];
      var rev = cur.reviews[p.name];
      var rec = received[p.name];
      var recHtml = rec ? rec.count + ' lượt<br><small>'
        + Object.keys(rec.reasons).map(function (r) { return esc(r); }).join('; ') + '</small>' : '—';
      var finalHtml = rev
        ? facesHtml(C.toArray(rev.finalRatings)) + '<br><span class="badge '
          + (rev.status === 'agreed' ? 'green">Thống nhất' : 'amber">Đã trao đổi') + '</span>'
          + (rev.noteReason ? '<br><small>' + esc(cur.criteria[rev.noteCriterion] || '')
            + ': ' + esc(rev.noteReason) + '</small>' : '')
        : '<span class="badge amber">Chưa chốt</span>';
      html += '<tr><td><strong>' + esc(p.name) + '</strong></td>'
        + '<td class="face-cell">' + (sub ? facesHtml(C.toArray(sub.ratings)) : '<span class="badge amber">Chưa gửi</span>') + '</td>'
        + '<td>' + recHtml + '</td><td class="face-cell">' + finalHtml + '</td>'
        + '<td><div class="row">'
        + '<button class="green" data-act="agree" data-name="' + esc(p.name) + '"'
        + (sub ? '' : ' disabled') + '>Thống nhất</button>'
        + '<button data-act="discuss" data-name="' + esc(p.name) + '"'
        + (sub ? '' : ' disabled') + '>Có ý kiến</button>'
        + '</div></td></tr>';
      if (reviewDraft[p.name]) {
        var d = reviewDraft[p.name];
        html += '<tr><td colspan="5"><div class="note">'
          + '<strong>Trao đổi về bạn ' + esc(p.name) + '</strong> — nói một điều tốt trước, '
          + 'nhận xét việc cụ thể, tổ trưởng điều phối không tự quyết nhé.'
          + '<label>Tiêu chí cần cố hơn</label><div class="row">'
          + cur.criteria.map(function (cr, i) {
              return '<button data-act="disc-criterion" data-name="' + esc(p.name) + '" data-i="' + i + '"'
                + (d.criterion === i ? ' class="sel"' : '') + '>' + esc(cr) + '</button>';
            }).join('') + '</div>'
          + '<label>Lí do cụ thể</label><div class="row">'
          + C.REVIEW_REASONS.map(function (r) {
              return '<button data-act="disc-reason" data-name="' + esc(p.name) + '" data-r="' + esc(r) + '"'
                + (d.reason === r ? ' class="sel"' : '') + '>' + esc(r) + '</button>';
            }).join('') + '</div>'
          + cur.criteria.map(function (cr, i) {
              return '<div class="criterion">' + esc(cr) + '</div><div class="faces">'
                + C.LEVELS.slice().reverse().map(function (lv) {
                    return '<button class="face-btn' + (d.ratings[i] === lv.value ? ' sel' : '')
                      + '" data-act="disc-rate" data-name="' + esc(p.name) + '" data-i="' + i
                      + '" data-v="' + lv.value + '"><span class="face">' + lv.face + '</span>'
                      + lv.label + '</button>';
                  }).join('') + '</div>';
            }).join('')
          + '<p class="row"><button class="primary" data-act="disc-send" data-name="' + esc(p.name)
          + '">Tổ chốt kết quả</button>'
          + '<button class="ghost" data-act="disc-cancel" data-name="' + esc(p.name) + '">Đóng</button></p>'
          + '</div></td></tr>';
      }
    });
    return html + '</table></div></div>';
  }
  function submitReview(pupil, status, finalRatings, noteCriterion, noteReason) {
    if (groupToken) {
      sendInbox('review', {
        pupil: pupil, status: status, finalRatings: finalRatings,
        noteCriterion: noteCriterion, noteReason: noteReason
      });
      toast('Đã gửi kết quả của tổ 🌻');
      // Hiển thị tạm trên máy này trong lúc chờ máy cô nhận
      if (session) {
        session.reviews = session.reviews || {};
        session.reviews[pupil] = { status: status, finalRatings: finalRatings,
          noteCriterion: noteCriterion, noteReason: noteReason };
        renderPupil();
      }
    } else {
      state.current.reviews[pupil] = { status: status, finalRatings: finalRatings,
        noteCriterion: noteCriterion, noteReason: noteReason, byGroup: 'giaovien', at: Date.now() };
      saveState().then(renderTeacher);
    }
  }

  // ---------- giáo viên: các màn hình ----------
  function progressCounts() {
    var pupils = C.allPupils(state.settings.groups);
    var sent = pupils.filter(function (p) { return state.current.submissions[p.name]; }).length;
    var reviewed = pupils.filter(function (p) { return state.current.reviews[p.name]; }).length;
    return { total: pupils.length, sent: sent, reviewed: reviewed };
  }
  function phaseBarHtml() {
    var now = state.current.phase;
    return '<div class="phasebar">' + C.PHASES.map(function (ph) {
      var cls = ph === now ? 'now' : (C.PHASES.indexOf(ph) < C.PHASES.indexOf(now) ? 'done' : '');
      return '<span class="phase-chip ' + cls + '">' + C.PHASE_LABELS[ph] + '</span>';
    }).join('<span>→</span>') + '</div>';
  }
  function teacherDieuHanh() {
    var pc = progressCounts();
    var next = C.nextPhase(state.current.phase);
    var html = '';
    html += '<div class="card"><h2>Tiêu chí tuần này (chọn 3–5)</h2><div class="row">'
      + state.settings.criteriaBank.map(function (cr) {
          var sel = state.settings.selectedCriteria.indexOf(cr) !== -1;
          return '<button data-act="toggle-criterion" data-cr="' + esc(cr) + '"'
            + (sel ? ' class="sel"' : '') + '>' + (sel ? '✓ ' : '') + esc(cr) + '</button>';
        }).join('')
      + '</div><p><small>Đổi tiêu chí áp dụng cho buổi chưa bắt đầu. Buổi đang chạy giữ tiêu chí đã chốt lúc bắt đầu.</small></p></div>';

    html += '<div class="grid c3">'
      + '<div class="card center"><div class="big-num">' + pc.total + '</div>Học sinh</div>'
      + '<div class="card center"><div class="big-num">4</div>Tổ</div>'
      + '<div class="card center"><div class="big-num">' + state.settings.groups.length
      + '</div>Nhóm iPad</div></div>'
      + '<div class="card"><h2>Buổi sinh hoạt: ' + esc(state.current.weekLabel) + '</h2>'
      + phaseBarHtml()
      + '<p>Đã tự đánh giá: <strong>' + pc.sent + '/' + pc.total + '</strong> · '
      + 'Tổ đã chốt: <strong>' + pc.reviewed + '/' + pc.total + '</strong></p>'
      + '<div class="row">'
      + (next ? '<button class="primary" data-act="phase-next">'
          + (state.current.phase === 'chuanbi'
            ? '▶ Bắt đầu buổi sinh hoạt'
            : 'Chuyển sang: ' + C.PHASE_LABELS[next] + ' →')
          + '</button>' : '')
      + (state.current.phase !== 'chuanbi'
          ? '<button class="ghost" data-act="phase-back">← Quay lại bước trước</button>' : '')
      + '<span class="spacer"></span>'
      + '<button class="ghost" data-act="logout">Đăng xuất</button></div>'
      + '<p><small>Máy cô cần mở trang này trong buổi sinh hoạt để nhận bài các nhóm gửi lên. '
      + 'Wifi yếu thì iPad lưu tạm và tự gửi lại khi có mạng.</small></p></div>';

    html += '<h2>Bản đồ tiến độ các nhóm</h2><div class="progress-map">'
      + state.settings.groups.map(function (g) {
          var members = C.toArray(g.members);
          var done = members.every(function (n) { return state.current.submissions[n]; });
          return '<div class="group-box' + (done ? ' done' : '') + '"><strong>'
            + esc(C.groupLabel(g)) + '</strong> '
            + (done ? '<span class="badge green">Đã xong</span>' : '<span class="badge amber">Đang làm</span>')
            + members.map(function (n) {
                var sent = !!state.current.submissions[n];
                return '<div class="member"><span>' + esc(n)
                  + (state.settings.leaders[g.to] === n ? ' ⭐' : '') + '</span>'
                  + (sent
                      ? '<span class="sent">Đã gửi ✓</span>'
                        + '<button class="ghost" data-act="reopen" data-name="' + esc(n) + '">Mở lại</button>'
                      : '<span class="waiting">Chưa gửi</span>')
                  + '</div>';
              }).join('') + '</div>';
        }).join('') + '</div>';
    return html;
  }

  function teacherToDanhGia() {
    return '<p class="note">Quy tắc họp tổ: nói một điều tốt trước, nhận xét việc cụ thể, '
      + 'tổ trưởng điều phối không tự quyết. Bạn nào không ai có ý kiến thì bấm <strong>Thống nhất</strong> ngay, '
      + 'chỉ bạn có ý kiến mới trao đổi lí do và đánh giá lại.</p>'
      + [1, 2, 3, 4].map(function (to) {
          return reviewTableHtml(to, state.current, state.settings.groups);
        }).join('');
  }

  function tvHtml(cur, groups) {
    var received = C.praiseReceived(cur);
    var ranked = Object.keys(received).sort(function (a, b) {
      return received[b].count - received[a].count;
    });
    var speakers = [];
    Object.keys(cur.submissions).forEach(function (from) {
      C.toArray(cur.submissions[from].praise).forEach(function (p) {
        speakers.push({ from: from, to: p.to, reason: p.reason });
      });
    });
    speakers = speakers.slice(0, 6);
    var html = '<div class="tv"><h1>🌻 ' + esc(cur.weekLabel) + ' 🌻</h1>'
      + '<p class="center">' + cur.criteria.map(esc).join(' · ') + '</p>'
      + '<div class="grid c4">'
      + [1, 2, 3, 4].map(function (to) {
          var pupils = C.allPupils(groups).filter(function (p) { return p.to === to; });
          return '<div class="card"><h2 class="center">Tổ ' + to + '</h2>'
            + pupils.map(function (p) {
                var fin = C.finalRatings(p.name, cur);
                var rec = received[p.name];
                return '<div class="pupil-row"><span>' + esc(p.name)
                  + (rec ? ' <span class="badge green">💛 ' + rec.count + '</span>' : '')
                  + '</span><span class="faces-mini">'
                  + (fin ? fin.map(faceOf).join('') : '…') + '</span></div>';
              }).join('') + '</div>';
        }).join('') + '</div>';
    if (ranked.length) {
      html += '<div class="card"><h2>💛 Gương sáng tuần này</h2><div class="grid c3">'
        + ranked.slice(0, 6).map(function (name) {
            return '<div class="group-box done center"><div style="font-size:30px">🌟</div>'
              + '<strong style="font-size:24px">' + esc(name) + '</strong><br>'
              + received[name].count + ' lượt khen<br><small>'
              + Object.keys(received[name].reasons).map(esc).join('; ') + '</small></div>';
          }).join('') + '</div></div>';
    }
    if (speakers.length) {
      html += '<div class="card"><h2>🎤 Mời bạn nói lí do khen</h2>'
        + speakers.map(function (s) {
            return '<p>Bạn <strong>' + esc(s.from) + '</strong>: “Em khen bạn <strong>'
              + esc(s.to) + '</strong> vì bạn ' + esc(s.reason.replace(/^Em /, '').toLowerCase()) + '.”</p>';
          }).join('') + '</div>';
    }
    return html + '</div>';
  }

  function teacherLichSu() {
    var history = state.history || [];
    var praiseTotal = {};
    var weeks = history.concat([{
      weekLabel: state.current.weekLabel + ' (đang chạy)',
      criteria: state.current.criteria,
      submissions: state.current.submissions, reviews: state.current.reviews
    }]);
    weeks.forEach(function (w) {
      var rec = C.praiseReceived(w);
      Object.keys(rec).forEach(function (n) { praiseTotal[n] = (praiseTotal[n] || 0) + rec[n].count; });
    });
    var pupils = C.allPupils(state.settings.groups);
    var longNotPraised = pupils.filter(function (p) { return !praiseTotal[p.name]; });
    var html = '<p class="note">Lịch sử chỉ mình chị xem, phụ huynh không xem phần này.</p>';
    if (!history.length) html += '<div class="card">Chưa có tuần nào được lưu. '
      + 'Kết thúc buổi sinh hoạt và bấm lưu tuần thì kết quả sẽ hiện ở đây.</div>';
    html += history.slice().reverse().map(function (w) {
      var rec = C.praiseReceived(w);
      var praisedCount = Object.keys(rec).length;
      return '<div class="card"><h3>' + esc(w.weekLabel) + '</h3>'
        + '<p>Tiêu chí: ' + C.toArray(w.criteria).map(esc).join(' · ') + '<br>'
        + 'Có ' + praisedCount + '/' + pupils.length + ' bạn được khen.</p>'
        + '<div style="overflow-x:auto"><table><tr><th>Bạn</th><th>Tự đánh giá</th><th>Tổ chốt</th><th>Lượt khen</th></tr>'
        + pupils.map(function (p) {
            var sub = (w.submissions || {})[p.name];
            var rev = (w.reviews || {})[p.name];
            return '<tr><td>' + esc(p.name) + '</td><td class="face-cell">'
              + (sub ? facesHtml(C.toArray(sub.ratings)) : '—') + '</td><td class="face-cell">'
              + (rev ? facesHtml(C.toArray(rev.finalRatings)) : '—') + '</td><td>'
              + (rec[p.name] ? rec[p.name].count : 0) + '</td></tr>';
          }).join('') + '</table></div></div>';
    }).join('');
    html += '<div class="card"><h3>Bạn lâu chưa được khen</h3>'
      + (longNotPraised.length
          ? '<p>' + longNotPraised.map(function (p) { return esc(p.name); }).join(', ')
            + '</p><p><small>Chị gợi ý các con để ý việc tốt của những bạn này tuần tới nhé.</small></p>'
          : '<p>Bạn nào cũng đã được khen rồi 🌻</p>')
      + '</div>';
    return html;
  }

  function teacherCaiDat() {
    var groups = state.settings.groups;
    var html = '<div class="card"><h2>Tên tuần</h2><div class="row">'
      + '<input type="text" id="weekLabel" value="' + esc(state.settings.weekLabel) + '" style="max-width:320px">'
      + '<button data-act="save-week">Lưu tên tuần</button></div>'
      + '<p><small>Ví dụ: Tuần 18. Tên tuần áp dụng khi bắt đầu buổi mới.</small></p></div>';

    html += '<div class="card"><h2>Ngân hàng tiêu chí</h2>'
      + state.settings.criteriaBank.map(function (cr) {
          return '<div class="member"><span>' + esc(cr) + '</span>'
            + '<button class="ghost" data-act="remove-criterion" data-cr="' + esc(cr) + '">Xoá</button></div>';
        }).join('')
      + '<div class="row" style="margin-top:10px"><input type="text" id="newCriterion" '
      + 'placeholder="Tiêu chí mới, ví dụ: Em giữ vở sạch chữ đẹp" style="max-width:420px">'
      + '<button data-act="add-criterion">Thêm tiêu chí</button></div></div>';

    html += '<div class="card"><h2>Xếp tổ và nhóm iPad</h2>'
      + '<p><small>Nhóm nằm trọn trong một tổ, thường 3–4 bạn, thiếu iPad thì nhóm 5 bạn. '
      + 'Chuyển bạn sang nhóm khác bằng ô chọn bên cạnh tên. ⭐ là tổ trưởng.</small></p>'
      + [1, 2, 3, 4].map(function (to) {
          var toGroups = groups.filter(function (g) { return g.to === to; });
          var toPupils = C.allPupils(groups).filter(function (p) { return p.to === to; });
          return '<h3>Tổ ' + to + ' (' + toPupils.length + ' bạn)</h3>'
            + '<label>Tổ trưởng</label><select id="leader-' + to + '" style="max-width:320px">'
            + toPupils.map(function (p) {
                return '<option' + (state.settings.leaders[to] === p.name ? ' selected' : '')
                  + '>' + esc(p.name) + '</option>';
              }).join('') + '</select> '
            + '<button data-act="save-leader" data-to="' + to + '">Lưu tổ trưởng</button>'
            + '<div class="progress-map" style="margin-top:12px">'
            + toGroups.map(function (g) {
                return '<div class="group-box"><strong>' + esc(C.groupLabel(g)) + '</strong> ('
                  + C.toArray(g.members).length + ' bạn)'
                  + C.toArray(g.members).map(function (n) {
                      return '<div class="member"><span>' + esc(n) + '</span>'
                        + '<select data-move="' + esc(n) + '" style="width:auto">'
                        + groups.map(function (og) {
                            return '<option value="' + og.id + '"'
                              + (og.id === g.id ? ' selected' : '') + '>'
                              + esc(C.groupLabel(og)) + '</option>';
                          }).join('') + '</select></div>';
                    }).join('')
                  + '<p><button class="ghost" data-act="remove-group" data-g="' + g.id
                  + '">Xoá nhóm trống</button></p></div>';
              }).join('') + '</div>'
            + '<p><button data-act="add-group" data-to="' + to + '">+ Thêm nhóm ở Tổ ' + to + '</button></p>';
        }).join('') + '</div>';

    html += '<div class="card no-print"><h2>Mã QR từng nhóm iPad</h2>'
      + '<p>In thẻ QR dán ở bàn nhóm, hoặc mở link trên từng iPad một lần rồi lưu vào màn hình chính. '
      + 'Link nhóm là link riêng, đừng gửi vào nhóm phụ huynh.</p>'
      + '<p class="row"><button class="primary" onclick="window.print()">🖨 In thẻ QR</button></p></div>'
      + '<div class="qr-grid">'
      + groups.map(function (g) {
          return '<div class="qr-card"><strong style="font-size:22px">' + esc(C.groupLabel(g)) + '</strong>'
            + '<div>' + C.toArray(g.members).map(esc).join(' · ') + '</div>'
            + '<div class="qr" id="qr-' + g.id + '"></div>'
            + '<div class="link">' + esc(groupLink(g.id)) + '</div>'
            + '<p class="no-print row" style="justify-content:center">'
            + '<button class="ghost" data-act="copy-link" data-g="' + g.id + '">Chép link</button>'
            + '<button class="ghost" data-act="regen-token" data-g="' + g.id + '">Tạo link mới</button></p></div>';
        }).join('') + '</div>';
    return html;
  }

  function renderTeacher() {
    if (!state) return;
    var tabs = [
      ['dieuhanh', '🎛 Điều hành'], ['todanhgia', '👥 Tổ đánh giá'],
      ['chieu', '📺 Chiếu TV'], ['lichsu', '🗓 Lịch sử tuần'], ['caidat', '⚙️ Cài đặt + QR']
    ];
    var body = '';
    if (teacherTab === 'dieuhanh') body = teacherDieuHanh();
    else if (teacherTab === 'todanhgia') body = teacherToDanhGia();
    else if (teacherTab === 'chieu') body = tvHtml(state.current, state.settings.groups);
    else if (teacherTab === 'lichsu') body = teacherLichSu();
    else body = teacherCaiDat();
    app.innerHTML = '<h1>Trung tâm điều hành — Giáo viên</h1>'
      + '<div class="tabs no-print">' + tabs.map(function (t) {
          return '<button data-act="tab" data-tab="' + t[0] + '"'
            + (teacherTab === t[0] ? ' class="sel"' : '') + '>' + t[1] + '</button>';
        }).join('') + '</div>' + body;
    if (teacherTab === 'caidat' && window.QRCode) {
      state.settings.groups.forEach(function (g) {
        var el = document.getElementById('qr-' + g.id);
        if (el) new QRCode(el, { text: groupLink(g.id), width: 180, height: 180 });
      });
    }
    document.querySelectorAll('select[data-move]').forEach(function (sel) {
      sel.onchange = function () { movePupil(sel.getAttribute('data-move'), sel.value); };
    });
  }
  function movePupil(name, toGroupId) {
    state.settings.groups.forEach(function (g) {
      g.members = C.toArray(g.members).filter(function (n) { return n !== name; });
    });
    var target = C.findGroup(state.settings.groups, toGroupId);
    if (target) target.members.push(name);
    saveState().then(function () { renderTeacher(); toast('Đã chuyển bạn ' + name); });
  }

  // ---------- học sinh: màn hình nhóm iPad ----------
  var pupilDraft = null; // {name, ratings:[], praise:{to: reason}}
  function renderPupil() {
    if (!session) {
      app.innerHTML = '<div class="card center"><h1>🌻 Sinh hoạt lớp 1/8</h1>'
        + '<p style="font-size:22px">Cô chưa mở buổi sinh hoạt, các con chờ cô nhé!</p></div>';
      return;
    }
    var groups = C.toArray(session.groups).map(function (g) {
      return { id: g.id, to: g.to, members: C.toArray(g.members) };
    });
    var group = C.findGroup(groups, myGroupId);
    if (!group) {
      app.innerHTML = '<div class="card center"><h1>Link nhóm chưa đúng</h1>'
        + '<p>Các con báo cô kiểm tra lại mã QR của nhóm nhé.</p></div>';
      return;
    }
    var cur = {
      phase: session.phase, weekLabel: session.weekLabel,
      criteria: C.toArray(session.criteria),
      submissions: session.submissions || {}, reviews: session.reviews || {}
    };
    Object.keys(cur.submissions).forEach(function (n) {
      cur.submissions[n].ratings = C.toArray(cur.submissions[n].ratings);
      cur.submissions[n].praise = C.toArray(cur.submissions[n].praise);
    });
    Object.keys(cur.reviews).forEach(function (n) {
      cur.reviews[n].finalRatings = C.toArray(cur.reviews[n].finalRatings);
    });
    var head = '<h1 class="center">' + esc(C.groupLabel(group)) + ' · ' + esc(cur.weekLabel) + '</h1>';

    if (cur.phase === 'chuanbi') {
      app.innerHTML = head + '<div class="card center"><p style="font-size:24px">'
        + 'Các con đọc tiêu chí tuần này nhé:</p>'
        + cur.criteria.map(function (cr) {
            return '<p style="font-size:26px;font-weight:800">🌻 ' + esc(cr) + '</p>';
          }).join('')
        + '<p style="font-size:22px">Chờ cô bấm bắt đầu nhé!</p></div>';
      return;
    }
    if (cur.phase === 'ketthuc') {
      app.innerHTML = head + '<div class="card center"><div style="font-size:70px">🌻</div>'
        + '<p style="font-size:28px;font-weight:800">Buổi sinh hoạt xong rồi. Cảm ơn các con!</p></div>';
      return;
    }
    if (cur.phase === 'chieu') {
      app.innerHTML = head + '<div class="card center"><p style="font-size:26px;font-weight:800">'
        + 'Các con nhìn lên tivi xem kết quả của lớp mình nhé! 📺</p></div>'
        + reviewTableHtml(group.to, cur, groups);
      return;
    }
    if (cur.phase === 'todanhgia') {
      app.innerHTML = head
        + '<p class="note">Tổ mình họp nhé: nói một điều tốt trước, nhận xét việc cụ thể, '
        + 'tổ trưởng điều phối không tự quyết. Bạn nào không ai có ý kiến thì bấm '
        + '<strong>Thống nhất</strong> ngay.</p>'
        + reviewTableHtml(group.to, cur, groups);
      return;
    }
    // tudanhgia
    if (!pupilDraft) {
      app.innerHTML = head + '<p class="center" style="font-size:24px;font-weight:800">'
        + 'Bạn nào cầm iPad thì chạm tên của mình nhé!</p><div class="name-grid">'
        + group.members.map(function (n) {
            var sent = !!cur.submissions[n];
            return '<button class="name-btn' + (sent ? ' done' : '') + '" data-act="pick-name" '
              + 'data-name="' + esc(n) + '"' + (sent ? ' disabled' : '') + '>'
              + esc(n) + (sent ? '<br><small>Đã gửi ✓</small>' : '') + '</button>';
          }).join('') + '</div>'
        + (group.members.every(function (n) { return cur.submissions[n]; })
            ? '<div class="card center"><p style="font-size:26px;font-weight:800">'
              + 'Nhóm mình xong rồi! 🎉 Các con chờ các nhóm khác nhé.</p></div>' : '');
      return;
    }
    var d = pupilDraft;
    var allNames = C.allPupils(groups).map(function (p) { return p.name; })
      .filter(function (n) { return n !== d.name; });
    var praiseNames = Object.keys(d.praise);
    app.innerHTML = head
      + '<div class="card"><h2 class="center">Bạn ' + esc(d.name) + ' tự đánh giá</h2>'
      + cur.criteria.map(function (cr, i) {
          return '<div class="criterion">' + esc(cr) + '</div><div class="faces">'
            + C.LEVELS.slice().reverse().map(function (lv) {
                return '<button class="face-btn' + (d.ratings[i] === lv.value ? ' sel' : '')
                  + '" data-act="rate" data-i="' + i + '" data-v="' + lv.value + '">'
                  + '<span class="face">' + lv.face + '</span>' + lv.label + '</button>';
              }).join('') + '</div>';
        }).join('')
      + '<h2>💛 Khen bạn</h2><p>Chạm tên bạn mình muốn khen, khen bao nhiêu bạn cũng được nhé!</p>'
      + '<div class="praise-list">'
      + allNames.map(function (n) {
          return '<button class="praise-btn' + (d.praise[n] ? ' sel' : '')
            + '" data-act="praise-pick" data-name="' + esc(n) + '">'
            + (d.praise[n] ? '💛 ' : '') + esc(n) + '</button>';
        }).join('') + '</div>'
      + praiseNames.map(function (n) {
          return '<div class="note" style="margin-top:12px"><strong>Em khen bạn ' + esc(n)
            + ' vì bạn…</strong><div class="row" style="margin-top:8px">'
            + cur.criteria.map(function (cr) {
                return '<button data-act="praise-reason" data-name="' + esc(n) + '" data-cr="'
                  + esc(cr) + '"' + (d.praise[n] === cr ? ' class="sel"' : '') + '>'
                  + esc(cr.replace(/^Em /, '')) + '</button>';
              }).join('')
            + '<button class="ghost" data-act="praise-remove" data-name="' + esc(n) + '">Bỏ khen</button>'
            + '</div></div>';
        }).join('')
      + '<p class="row" style="margin-top:20px"><button class="primary" data-act="send-self" '
      + 'style="flex:1;font-size:24px;padding:18px">Gửi cho cô ➤</button>'
      + '<button class="ghost" data-act="cancel-self">Quay lại</button></p></div>';
  }

  // ---------- chuyển bước buổi sinh hoạt (giáo viên) ----------
  function setPhase(phase) {
    if (phase === 'tudanhgia' && state.current.phase === 'chuanbi') {
      // Bắt đầu buổi mới: chốt tiêu chí + tên tuần, xoá bài cũ nếu chưa lưu
      var hasOld = Object.keys(state.current.submissions).length > 0;
      if (hasOld && !confirm('Buổi trước chưa lưu vào lịch sử. Bắt đầu buổi mới sẽ xoá kết quả cũ, chị chắc chắn chứ?')) return;
      state.current = {
        phase: phase,
        weekLabel: state.settings.weekLabel || 'Tuần này',
        criteria: state.settings.selectedCriteria.slice(),
        submissions: {}, reviews: {}
      };
    } else if (phase === 'ketthuc') {
      // Kết thúc: lưu tuần vào lịch sử rồi về chuẩn bị
      state.history = state.history || [];
      state.history.push({
        weekLabel: state.current.weekLabel,
        endedAt: Date.now(),
        criteria: state.current.criteria,
        submissions: state.current.submissions,
        reviews: state.current.reviews
      });
      state.current = {
        phase: 'chuanbi',
        weekLabel: state.settings.weekLabel || 'Tuần này',
        criteria: state.settings.selectedCriteria.slice(),
        submissions: {}, reviews: {}
      };
      toast('Đã lưu ' + state.history[state.history.length - 1].weekLabel + ' vào lịch sử 🌻');
    } else {
      state.current.phase = phase;
    }
    saveState().then(renderTeacher);
  }

  // ---------- xử lí nút bấm ----------
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var act = el.getAttribute('data-act');
    var name = el.getAttribute('data-name');

    if (act === 'tab') { teacherTab = el.getAttribute('data-tab'); renderTeacher(); }
    else if (act === 'logout') { auth.signOut(); }
    else if (act === 'phase-next') {
      var next = C.nextPhase(state.current.phase);
      if (next) setPhase(next);
    }
    else if (act === 'phase-back') {
      var i = C.PHASES.indexOf(state.current.phase);
      if (i > 0) setPhase(C.PHASES[i - 1]);
    }
    else if (act === 'toggle-criterion') {
      var cr = el.getAttribute('data-cr');
      var sel = state.settings.selectedCriteria;
      var idx = sel.indexOf(cr);
      if (idx !== -1) {
        if (sel.length <= 3) { toast('Chọn ít nhất 3 tiêu chí chị nhé'); return; }
        sel.splice(idx, 1);
      } else {
        if (sel.length >= 5) { toast('Chọn tối đa 5 tiêu chí chị nhé'); return; }
        sel.push(cr);
      }
      if (state.current.phase === 'chuanbi') state.current.criteria = sel.slice();
      saveState().then(renderTeacher);
    }
    else if (act === 'reopen') {
      delete state.current.submissions[name];
      delete state.current.reviews[name];
      saveState().then(function () { renderTeacher(); toast('Đã mở lại cho bạn ' + name); });
    }
    else if (act === 'save-week') {
      state.settings.weekLabel = document.getElementById('weekLabel').value.trim() || 'Tuần này';
      if (state.current.phase === 'chuanbi') state.current.weekLabel = state.settings.weekLabel;
      saveState().then(function () { renderTeacher(); toast('Đã lưu tên tuần'); });
    }
    else if (act === 'add-criterion') {
      var v = document.getElementById('newCriterion').value.trim();
      if (!v) return;
      if (state.settings.criteriaBank.indexOf(v) === -1) state.settings.criteriaBank.push(v);
      saveState().then(renderTeacher);
    }
    else if (act === 'remove-criterion') {
      var cr2 = el.getAttribute('data-cr');
      state.settings.criteriaBank = state.settings.criteriaBank.filter(function (x) { return x !== cr2; });
      state.settings.selectedCriteria = state.settings.selectedCriteria.filter(function (x) { return x !== cr2; });
      saveState().then(renderTeacher);
    }
    else if (act === 'save-leader') {
      var to = el.getAttribute('data-to');
      state.settings.leaders[to] = document.getElementById('leader-' + to).value;
      saveState().then(function () { renderTeacher(); toast('Đã lưu tổ trưởng Tổ ' + to); });
    }
    else if (act === 'add-group') {
      var to2 = Number(el.getAttribute('data-to'));
      var nums = state.settings.groups.filter(function (g) { return g.to === to2; })
        .map(function (g) { return Number((/N(\d+)$/.exec(g.id) || [])[1] || 0); });
      var newId = 'T' + to2 + 'N' + (Math.max.apply(null, nums.concat([0])) + 1);
      state.settings.groups.push({ id: newId, to: to2, members: [] });
      ensureTokens().then(function () { return saveState(); }).then(renderTeacher);
    }
    else if (act === 'remove-group') {
      var gid = el.getAttribute('data-g');
      var g = C.findGroup(state.settings.groups, gid);
      if (g && C.toArray(g.members).length) { toast('Nhóm còn bạn, chị chuyển các bạn đi trước nhé'); return; }
      state.settings.groups = state.settings.groups.filter(function (x) { return x.id !== gid; });
      saveState().then(renderTeacher);
    }
    else if (act === 'copy-link') {
      var link = groupLink(el.getAttribute('data-g'));
      if (navigator.clipboard) navigator.clipboard.writeText(link);
      toast('Đã chép link nhóm');
    }
    else if (act === 'regen-token') {
      var gid2 = el.getAttribute('data-g');
      if (!confirm('Tạo link mới thì link/QR cũ của nhóm này không dùng được nữa. Chị chắc chắn chứ?')) return;
      var updates = {};
      Object.keys(tokens).forEach(function (t) {
        if (tokens[t] && tokens[t].groupId === gid2 && tokens[t].active) {
          tokens[t].active = false; updates[t + '/active'] = false;
        }
      });
      var nt = gid2 + '-' + randSecret();
      tokens[nt] = { groupId: gid2, active: true, createdAt: Date.now() };
      updates[nt] = tokens[nt];
      db.ref('sinhHoatTokens').update(updates).then(function () {
        renderTeacher(); toast('Đã tạo link mới, chị in lại thẻ QR của nhóm nhé');
      });
    }
    // --- tổ đánh giá (giáo viên + iPad) ---
    else if (act === 'agree' || act === 'discuss' || act.indexOf('disc-') === 0) {
      var cur = groupToken
        ? { criteria: C.toArray(session.criteria), submissions: session.submissions || {}, reviews: session.reviews || {} }
        : state.current;
      var sub = cur.submissions[name];
      if (act === 'agree') {
        delete reviewDraft[name];
        submitReview(name, 'agreed', C.toArray(sub.ratings), -1, '');
      } else if (act === 'discuss') {
        reviewDraft[name] = { criterion: -1, reason: '', ratings: C.toArray(sub.ratings) };
        groupToken ? renderPupil() : renderTeacher();
      } else if (act === 'disc-cancel') {
        delete reviewDraft[name];
        groupToken ? renderPupil() : renderTeacher();
      } else if (act === 'disc-criterion') {
        reviewDraft[name].criterion = Number(el.getAttribute('data-i'));
        groupToken ? renderPupil() : renderTeacher();
      } else if (act === 'disc-reason') {
        reviewDraft[name].reason = el.getAttribute('data-r');
        groupToken ? renderPupil() : renderTeacher();
      } else if (act === 'disc-rate') {
        reviewDraft[name].ratings[Number(el.getAttribute('data-i'))] = Number(el.getAttribute('data-v'));
        groupToken ? renderPupil() : renderTeacher();
      } else if (act === 'disc-send') {
        var d = reviewDraft[name];
        if (d.criterion < 0 || !d.reason) {
          toast(groupToken ? 'Tổ chọn tiêu chí và lí do trước nhé!' : 'Chị chọn tiêu chí và lí do trước nhé');
          return;
        }
        delete reviewDraft[name];
        submitReview(name, 'adjusted', d.ratings, d.criterion, d.reason);
      }
    }
    // --- học sinh tự đánh giá ---
    else if (act === 'pick-name') {
      pupilDraft = { name: name, ratings: C.toArray(session.criteria).map(function () { return -1; }), praise: {} };
      renderPupil();
    }
    else if (act === 'rate') {
      pupilDraft.ratings[Number(el.getAttribute('data-i'))] = Number(el.getAttribute('data-v'));
      renderPupil();
    }
    else if (act === 'praise-pick') {
      if (pupilDraft.praise[name]) delete pupilDraft.praise[name];
      else pupilDraft.praise[name] = '';
      renderPupil();
    }
    else if (act === 'praise-reason') {
      pupilDraft.praise[name] = el.getAttribute('data-cr');
      renderPupil();
    }
    else if (act === 'praise-remove') {
      delete pupilDraft.praise[name];
      renderPupil();
    }
    else if (act === 'cancel-self') { pupilDraft = null; renderPupil(); }
    else if (act === 'send-self') {
      var d2 = pupilDraft;
      if (d2.ratings.some(function (v) { return v < 0; })) {
        toast('Con chạm mặt cho đủ các tiêu chí nhé!'); return;
      }
      var praise = Object.keys(d2.praise).map(function (toName) {
        return { to: toName, reason: d2.praise[toName] };
      });
      if (praise.some(function (p) { return !p.reason; })) {
        toast('Con chọn lí do khen cho từng bạn nhé!'); return;
      }
      sendInbox('self', { name: d2.name, groupId: myGroupId, ratings: d2.ratings, praise: praise });
      if (session) {
        session.submissions = session.submissions || {};
        session.submissions[d2.name] = { ratings: d2.ratings, praise: praise, groupId: myGroupId };
      }
      pupilDraft = null;
      toast(online ? 'Đã gửi cho cô 🌻' : 'Wifi yếu, máy lưu tạm rồi tự gửi cho cô sau nhé 🌻');
      renderPupil();
    }
  });

  if (groupToken) renderPupil();
  flushOutbox();
})();
