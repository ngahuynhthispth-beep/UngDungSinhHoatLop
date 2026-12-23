// js/core.js — Logic thuần của app Sinh hoạt lớp 1/8 (dùng chung trình duyệt + kiểm thử Node)
(function (global) {
  'use strict';

  var PHASES = ['chuanbi', 'tudanhgia', 'todanhgia', 'chieu', 'ketthuc'];
  var PHASE_LABELS = {
    chuanbi: 'Chuẩn bị',
    tudanhgia: 'Tự đánh giá',
    todanhgia: 'Tổ đánh giá',
    chieu: 'Chiếu kết quả',
    ketthuc: 'Kết thúc'
  };
  // 2 = Làm tốt, 1 = Đang cố gắng, 0 = Cần cố hơn (không mặt buồn, không màu đỏ)
  var LEVELS = [
    { value: 0, label: 'Cần cố hơn', face: '🌱' },
    { value: 1, label: 'Đang cố gắng', face: '🙂' },
    { value: 2, label: 'Làm tốt', face: '😊' }
  ];
  var REVIEW_REASONS = [
    'Còn làm việc riêng',
    'Chưa giơ tay phát biểu',
    'Làm bài còn vội',
    'Chưa xếp hàng ngay ngắn',
    'Chưa lắng nghe bạn',
    'Nói chuyện khi cô giảng'
  ];

  var DEFAULT_CRITERIA_BANK = [
    'Em lắng nghe cô và bạn',
    'Em giơ tay phát biểu bài sôi nổi',
    'Em làm bài cẩn thận',
    'Em chơi hòa thuận, giúp bạn',
    'Em giữ vệ sinh, gọn gàng',
    'Em xếp hàng ngay ngắn',
    'Em nói lời lễ phép'
  ];
  var DEFAULT_SELECTED = DEFAULT_CRITERIA_BANK.slice(0, 4);

  // 4 tổ 9/9/9/8, 10 nhóm iPad: Tổ1 3+3+3, Tổ2 3+3+3, Tổ3 4+5, Tổ4 4+4
  function defaultGroups() {
    return [
      { id: 'T1N1', to: 1, members: ['Minh An', 'Phúc Anh', 'Nguyên Bình'] },
      { id: 'T1N2', to: 1, members: ['Thanh Bình', 'Bảo Đăng', 'Yên Di'] },
      { id: 'T1N3', to: 1, members: ['Ánh Dương', 'Bảo Hân', 'Phạm Bảo Hân'] },
      { id: 'T2N1', to: 2, members: ['Công Hậu', 'Gia Hưng', 'Hà Kha'] },
      { id: 'T2N2', to: 2, members: ['Minh Khang', 'Gia Khánh', 'Minh Khôi'] },
      { id: 'T2N3', to: 2, members: ['Đăng Khôi', 'Minh Khuê', 'Bảo Lam'] },
      { id: 'T3N1', to: 3, members: ['Vy Lê', 'Bảo Long', 'Huyền My', 'Hoàng Ngân'] },
      { id: 'T3N2', to: 3, members: ['Minh Nhật', 'An Nhiên', 'Hoàng Phúc', 'Uyên Phương', 'Hoàng Quân'] },
      { id: 'T4N1', to: 4, members: ['Anh Quân', 'Tuệ Tâm', 'Hương Thảo', 'Anh Thư'] },
      { id: 'T4N2', to: 4, members: ['Bảo Trân', 'Nhã Uyên', 'Ngọc Uyên', 'Hải Yến'] }
    ];
  }

  function defaultState() {
    var groups = defaultGroups();
    return {
      settings: {
        groups: groups,
        leaders: { '1': 'Minh An', '2': 'Công Hậu', '3': 'Vy Lê', '4': 'Anh Quân' },
        criteriaBank: DEFAULT_CRITERIA_BANK.slice(),
        selectedCriteria: DEFAULT_SELECTED.slice(),
        weekLabel: 'Tuần này'
      },
      current: {
        phase: 'chuanbi',
        weekLabel: 'Tuần này',
        criteria: DEFAULT_SELECTED.slice(),
        submissions: {},
        reviews: {}
      },
      history: []
    };
  }

  function groupLabel(group) {
    var m = /^T(\d+)N(\d+)$/.exec(group.id || '');
    if (m) return 'Tổ ' + m[1] + ' · Nhóm ' + m[2];
    return 'Tổ ' + group.to + ' · ' + group.id;
  }

  // Token dạng T1N1-<bí mật>: phần trước dấu '-' đầu tiên là mã nhóm
  function tokenGroupId(token) {
    if (!token || typeof token !== 'string') return null;
    var i = token.indexOf('-');
    if (i <= 0) return null;
    return token.slice(0, i);
  }

  function toArray(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      return Object.keys(v).sort(function (a, b) { return Number(a) - Number(b); })
        .map(function (k) { return v[k]; });
    }
    return [];
  }

  function allPupils(groups) {
    var out = [];
    (groups || []).forEach(function (g) {
      toArray(g.members).forEach(function (name) { out.push({ name: name, groupId: g.id, to: g.to }); });
    });
    return out;
  }

  function findGroup(groups, groupId) {
    return (groups || []).filter(function (g) { return g.id === groupId; })[0] || null;
  }

  function validRatings(ratings, criteriaCount) {
    var r = toArray(ratings);
    if (r.length !== criteriaCount) return false;
    return r.every(function (v) { return v === 0 || v === 1 || v === 2; });
  }

  // Kiểm tra bài tự đánh giá gửi qua inbox. Trả về null nếu hợp lệ, hoặc chuỗi lí do lỗi.
  function validateSelf(payload, groups, criteria) {
    if (!payload || typeof payload !== 'object') return 'payload trống';
    var group = findGroup(groups, payload.groupId);
    if (!group) return 'nhóm không tồn tại';
    if (toArray(group.members).indexOf(payload.name) === -1) return 'bạn không thuộc nhóm này';
    if (!validRatings(payload.ratings, criteria.length)) return 'mức tự đánh giá chưa đủ hoặc sai';
    var praise = toArray(payload.praise);
    var names = allPupils(groups).map(function (p) { return p.name; });
    var seen = {};
    for (var i = 0; i < praise.length; i++) {
      var p = praise[i];
      if (!p || names.indexOf(p.to) === -1) return 'bạn được khen không có trong lớp';
      if (p.to === payload.name) return 'không tự khen mình';
      if (seen[p.to]) return 'khen trùng một bạn';
      seen[p.to] = true;
      if (criteria.indexOf(p.reason) === -1) return 'lí do khen không thuộc tiêu chí tuần';
    }
    return null;
  }

  // Kiểm tra kết quả tổ đánh giá gửi qua inbox.
  function validateReview(payload, groups, criteria, fromGroupId) {
    if (!payload || typeof payload !== 'object') return 'payload trống';
    var from = findGroup(groups, fromGroupId);
    if (!from) return 'nhóm gửi không tồn tại';
    var pupils = allPupils(groups);
    var target = pupils.filter(function (p) { return p.name === payload.pupil; })[0];
    if (!target) return 'bạn được đánh giá không có trong lớp';
    if (target.to !== from.to) return 'chỉ đánh giá bạn trong cùng tổ';
    if (payload.status !== 'agreed' && payload.status !== 'adjusted') return 'trạng thái tổ chốt sai';
    if (!validRatings(payload.finalRatings, criteria.length)) return 'mức tổ chốt chưa đủ hoặc sai';
    if (payload.status === 'adjusted') {
      if (REVIEW_REASONS.indexOf(payload.noteReason) === -1) return 'lí do trao đổi chưa hợp lệ';
      var nc = payload.noteCriterion;
      if (typeof nc !== 'number' || nc < 0 || nc >= criteria.length) return 'tiêu chí trao đổi chưa hợp lệ';
    }
    return null;
  }

  // Mức cuối cùng hiển thị: tổ đã chốt thì lấy mức tổ, chưa thì lấy tự đánh giá
  function finalRatings(name, current) {
    var review = current.reviews && current.reviews[name];
    if (review) return toArray(review.finalRatings);
    var sub = current.submissions && current.submissions[name];
    if (sub) return toArray(sub.ratings);
    return null;
  }

  function praiseReceived(current) {
    var counts = {}; // name -> {count, reasons:{reason: n}, from:[names]}
    Object.keys(current.submissions || {}).forEach(function (from) {
      toArray(current.submissions[from].praise).forEach(function (p) {
        if (!counts[p.to]) counts[p.to] = { count: 0, reasons: {}, from: [] };
        counts[p.to].count++;
        counts[p.to].reasons[p.reason] = (counts[p.to].reasons[p.reason] || 0) + 1;
        counts[p.to].from.push(from);
      });
    });
    return counts;
  }

  function nextPhase(phase) {
    var i = PHASES.indexOf(phase);
    if (i === -1 || i === PHASES.length - 1) return null;
    return PHASES[i + 1];
  }

  var api = {
    PHASES: PHASES, PHASE_LABELS: PHASE_LABELS, LEVELS: LEVELS,
    REVIEW_REASONS: REVIEW_REASONS,
    DEFAULT_CRITERIA_BANK: DEFAULT_CRITERIA_BANK, DEFAULT_SELECTED: DEFAULT_SELECTED,
    defaultGroups: defaultGroups, defaultState: defaultState,
    groupLabel: groupLabel, tokenGroupId: tokenGroupId, toArray: toArray,
    allPupils: allPupils, findGroup: findGroup, validRatings: validRatings,
    validateSelf: validateSelf, validateReview: validateReview,
    finalRatings: finalRatings, praiseReceived: praiseReceived, nextPhase: nextPhase
  };
  global.SHCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
