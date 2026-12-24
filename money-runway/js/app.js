/* ──────────────────────────────────────────────────────────────
   김만덕의 비상금 금고 · 이로운연구소 (EROUN) — 100% 클라이언트 계산
   ────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const DAYS_PER_MONTH = 365.25 / 12; // 30.4375
  const SANS = '"Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo",sans-serif';
  const MONO = '"JetBrains Mono","Noto Sans Mono CJK KR",ui-monospace,monospace';

  const state = { cash: 600, fixed: 150, save: 50, rate: 4, goal: 10000, showNumbers: true };

  /* ── 포맷 헬퍼 ── */
  const fmtInt = (n) => Math.round(n).toLocaleString('ko-KR');
  const fmt1 = (n) => (Math.round(n * 10) / 10).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtAmt = (n) => (Number.isInteger(Math.round(n * 10) / 10) ? fmtInt(n) : fmt1(n));

  function wonLabel(n) {
    n = Math.round(n);
    if (n >= 10000) {
      const eok = Math.floor(n / 10000), rem = n % 10000;
      return eok + '억' + (rem ? ' ' + fmtInt(rem) + '만' : '') + ' 원';
    }
    return fmtInt(n) + '만 원';
  }

  function periodShort(n) {
    if (!isFinite(n)) return '도달 불가';
    if (n <= 0) return '이미 달성';
    const tm = Math.round(n);
    if (tm < 1) return '1개월 미만';
    if (tm > 1200) return '100년 이상';
    const y = Math.floor(tm / 12), m = tm % 12;
    if (y > 0 && m > 0) return `${y}년 ${m}개월`;
    if (y > 0) return `${y}년`;
    return `${m}개월`;
  }
  const unreachable = (n) => !isFinite(n) || n > 1200;

  /* ── 계산 ── */
  function monthsToGoal(P, M, ratePct, FV) {
    if (FV <= 0) return 0;
    if (P >= FV) return 0;
    const r = ratePct / 100 / 12;
    if (r <= 0) return M > 0 ? (FV - P) / M : Infinity;
    const A = P + M / r;
    if (A <= 0) return Infinity;
    const B = FV + M / r;
    if (B <= A) return 0;
    return Math.log(B / A) / Math.log(1 + r);
  }

  function calc() {
    const { cash, fixed, save, rate, goal } = state;
    const runway = fixed > 0 ? cash / fixed : Infinity;
    const savedAmt = fixed * 0.1;
    const runwayAfter = fixed > 0 ? cash / (fixed * 0.9) : Infinity;
    return {
      runway,
      runwayAfter,
      goalN: monthsToGoal(cash, save, rate, goal),
      goalNAfter: monthsToGoal(cash, save + savedAmt, rate, goal),
      savedAmt,
    };
  }

  /* ── 슬라이더 채움 표시 ── */
  function updateFill(el) {
    const min = +el.min, max = +el.max, v = +el.value;
    const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill', Math.max(0, Math.min(100, pct)).toFixed(2) + '%');
  }

  /* ── 숫자 ↔ 슬라이더 바인딩 ── */
  function bindPair({ key, numId, rangeId, min, max }) {
    const num = $(numId), range = $(rangeId);

    const apply = (v, fromRange) => {
      v = Number.isFinite(v) ? Math.max(0, v) : 0;
      state[key] = v;
      if (fromRange) {
        num.value = v;
      } else {
        range.value = Math.min(max, Math.max(min, v));
      }
      updateFill(range);
      render();
    };

    num.addEventListener('input', () => {
      if (num.value === '') { state[key] = 0; range.value = min; updateFill(range); render(); return; }
      const v = parseFloat(num.value);
      if (Number.isFinite(v)) apply(v, false);
    });
    num.addEventListener('blur', () => {
      const v = parseFloat(num.value);
      if (num.value === '' || !Number.isFinite(v)) { num.value = 0; state[key] = 0; render(); }
    });
    range.addEventListener('input', () => apply(+range.value, true));
    updateFill(range);
  }

  /* ── 렌더 ── */
  function render() {
    const { cash, fixed, save, rate, goal } = state;
    const c = calc();

    /* 01 · 생존 런웨이 */
    const runwayInf = !isFinite(c.runway);
    const m = c.runway;
    const level = runwayInf ? 'safe' : m >= 6 ? 'safe' : m >= 3 ? 'warn' : 'risk';
    const badge = $('runway-badge');
    badge.className = 'badge badge-' + level;
    badge.textContent = level === 'safe' ? '안전' : level === 'warn' ? '주의' : '위험';

    const monthsEl = $('runway-months');
    if (runwayInf) {
      monthsEl.textContent = '∞';
      $('runway-sub').innerHTML = '<b>고정비 0만 원</b> · 고정비가 없으면 현금이 줄지 않아요';
      $('runway-formula').textContent = '월 필수 고정비를 넣으면 생존 런웨이를 계산해요';
    } else {
      monthsEl.textContent = m >= 1000 ? '999+' : fmt1(m);
      const days = Math.floor(m * DAYS_PER_MONTH);
      $('runway-sub').innerHTML = `<b>D-${fmtInt(days)}</b> · 약 ${fmtInt(days)}일 · 현금이 바닥나기까지`;
      $('runway-formula').textContent = `현금 ${fmtInt(cash)}만 원 ÷ 월 고정비 ${fmtInt(fixed)}만 원 = ${fmt1(m)}개월`;
    }
    const marker = $('zone-marker');
    marker.style.left = (runwayInf ? 100 : Math.max(0, Math.min(m, 12) / 12 * 100)) + '%';
    marker.className = 'zone-marker' + (level === 'warn' ? ' m-warn' : level === 'risk' ? ' m-risk' : '');

    /* 02 · 목표 자산 도달 */
    $('goal-chip').textContent = '목표 ' + wonLabel(goal);
    const goalValue = $('goal-value');
    const gn = c.goalN;
    if (gn <= 0) {
      goalValue.className = 'mid-line is-text';
      goalValue.innerHTML = '<span class="mid-accent">이미 달성</span><span class="mid-note">현재 현금이 목표 자산을 넘어요</span>';
    } else if (unreachable(gn)) {
      goalValue.className = 'mid-line is-text';
      goalValue.innerHTML = '<span class="mid-warn">도달 불가</span><span class="mid-note">월 저축액이나 수익률을 올려 보세요</span>';
    } else {
      const tm = Math.round(gn);
      if (tm < 1) {
        goalValue.className = 'mid-line is-text';
        goalValue.innerHTML = '<span class="mid-accent">1개월 미만</span><span class="mid-note">한 달 안에 목표를 넘어요</span>';
      } else {
        const y = Math.floor(tm / 12), mo = tm % 12;
        let html = '';
        if (y > 0) html += `<span class="mid-num">${y}</span><span class="mid-unit">년</span>`;
        if (mo > 0) html += `<span class="mid-num">${mo}</span><span class="mid-unit">개월</span>`;
        goalValue.className = 'mid-line';
        goalValue.innerHTML = html;
      }
    }
    $('goal-sub').textContent = `월 ${fmtInt(save)}만 원 저축 · 연 ${fmt1(rate)}% 복리 · 현재 ${fmtInt(cash)}만 원`;

    /* 03 · 고정비 10% 절감 */
    const cutRunway = $('cut-runway'), cutRunwayBefore = $('cut-runway-before');
    const cutGoal = $('cut-goal'), cutGoalBefore = $('cut-goal-before');
    if (fixed <= 0) {
      cutRunway.textContent = '—'; cutRunwayBefore.textContent = '고정비를 먼저 입력해 주세요';
      cutGoal.textContent = '—'; cutGoalBefore.textContent = '—';
      $('cut-hint').textContent = '월 필수 고정비를 넣으면 10% 절감 효과를 계산해 드려요.';
    } else {
      const rd = c.runwayAfter - c.runway;
      cutRunway.textContent = '+' + fmt1(rd) + '개월';
      cutRunwayBefore.textContent = `${fmt1(c.runway)} → ${fmt1(c.runwayAfter)}개월`;

      const n0 = c.goalN, n1 = c.goalNAfter;
      if (n0 <= 0) {
        cutGoal.textContent = '이미 달성';
        cutGoalBefore.textContent = '목표를 이미 넘겼어요';
      } else if (unreachable(n0) && unreachable(n1)) {
        cutGoal.textContent = '—';
        cutGoalBefore.textContent = '도달 불가 → 도달 불가';
      } else if (unreachable(n0) && !unreachable(n1)) {
        cutGoal.textContent = '도달 가능!';
        cutGoalBefore.textContent = `도달 불가 → ${periodShort(n1)}`;
      } else if (!unreachable(n0) && !unreachable(n1)) {
        const diff = Math.round(n0) - Math.round(n1);
        cutGoal.textContent = diff >= 1 ? `−${diff}개월` : '변화 없음';
        cutGoalBefore.textContent = `${periodShort(n0)} → ${periodShort(n1)}`;
      } else {
        cutGoal.textContent = '—'; cutGoalBefore.textContent = '—';
      }
      $('cut-hint').textContent = `줄인 고정비(월 ${fmtAmt(c.savedAmt)}만 원)를 그대로 저축·투자에 더한다고 가정했어요.`;
    }

    /* 목표 프리셋 활성 표시 */
    document.querySelectorAll('.preset').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Math.round(+btn.dataset.goal) === Math.round(goal)));
    });

    scheduleCard();
  }

  /* ── 공유 카드 (1080 × 1920) ── */
  const canvas = $('share-canvas');
  const ctx = canvas.getContext('2d');
  const W = 1080, H = 1920;
  let rafId = null;

  function scheduleCard() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = null; drawCard(); });
  }

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function txt(c, s, x, y, font, color, align) {
    c.font = font; c.fillStyle = color; c.textAlign = align || 'left';
    c.fillText(s, x, y); c.textAlign = 'left';
  }
  /* 글자가 maxW를 넘으면 글자 크기를 줄여 그리기 */
  function fitTxt(c, s, x, y, weight, size, family, color, maxW, align, minSize) {
    let sz = size;
    c.font = `${weight} ${sz}px ${family}`;
    while (c.measureText(s).width > maxW && sz > (minSize || 28)) { sz -= 4; c.font = `${weight} ${sz}px ${family}`; }
    c.fillStyle = color; c.textAlign = align || 'left';
    c.fillText(s, x, y); c.textAlign = 'left';
  }

  const LEVEL_STYLE = {
    safe: { dot: '#6ee7b7', bg: 'rgba(52,211,153,0.17)', bd: 'rgba(52,211,153,0.5)', label: '안전' },
    warn: { dot: '#fcd34d', bg: 'rgba(251,191,36,0.17)', bd: 'rgba(251,191,36,0.5)', label: '주의' },
    risk: { dot: '#fda4af', bg: 'rgba(251,113,133,0.17)', bd: 'rgba(251,113,133,0.55)', label: '위험' },
  };

  function drawCard() {
    const c = ctx;
    const st = state;
    const res = calc();
    const show = st.showNumbers;

    c.clearRect(0, 0, W, H);

    /* 배경 */
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d151e'); bg.addColorStop(0.52, '#0a1017'); bg.addColorStop(1, '#0b1a17');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    let g = c.createRadialGradient(930, 120, 0, 930, 120, 660);
    g.addColorStop(0, 'rgba(52,211,153,0.26)'); g.addColorStop(1, 'rgba(52,211,153,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, 900);
    g = c.createRadialGradient(80, 1840, 0, 80, 1840, 580);
    g.addColorStop(0, 'rgba(251,191,36,0.16)'); g.addColorStop(1, 'rgba(251,191,36,0)');
    c.fillStyle = g; c.fillRect(0, 1220, W, 700);

    /* 은은한 그리드 */
    c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 2;
    for (let x = 36; x < W; x += 72) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 36; y < H; y += 72) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }

    /* 프레임 */
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 3;
    rr(c, 40, 40, W - 80, H - 80, 52); c.stroke();

    const L = 96, R = W - 96;

    /* 헤더 */
    c.fillStyle = '#34d399';
    c.beginPath(); c.arc(L + 13, 140, 13, 0, Math.PI * 2); c.fill();
    txt(c, 'EROUN · 이로운연구소', L + 42, 152, `800 34px ${SANS}`, '#f1f5f9');
    txt(c, '김만덕의 비상금 금고', R, 142, `700 31px ${SANS}`, '#c7d2dd', 'right');
    txt(c, 'KIM MANDEOK · VAULT', R, 174, `600 19px ${MONO}`, '#6b7c8f', 'right');
    c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(L, 204); c.lineTo(R, 204); c.stroke();

    /* ── 01 생존 런웨이 ── */
    txt(c, '생존 런웨이', L, 298, `700 40px ${SANS}`, '#6ee7b7');

    const runwayInf = !isFinite(res.runway);
    let bigTxt;
    if (!show) bigTxt = '•••';
    else if (runwayInf) bigTxt = '∞';
    else bigTxt = res.runway >= 1000 ? '999+' : fmt1(res.runway);

    let bigSize = 224;
    c.font = `800 ${bigSize}px ${MONO}`;
    while (c.measureText(bigTxt).width > 640 && bigSize > 120) { bigSize -= 8; c.font = `800 ${bigSize}px ${MONO}`; }
    const bigW = c.measureText(bigTxt).width;
    txt(c, bigTxt, L - 10, 548, `800 ${bigSize}px ${MONO}`, '#f8fafc');
    if (show) txt(c, '개월', L - 10 + bigW + 12, 544, `800 64px ${SANS}`, '#8fa0b3');

    /* 배지 + D-day */
    const level = runwayInf ? 'safe' : res.runway >= 6 ? 'safe' : res.runway >= 3 ? 'warn' : 'risk';
    const ls = LEVEL_STYLE[level];
    const bw = 232, bh = 88, bx = L, by = 598;
    rr(c, bx, by, bw, bh, 44); c.fillStyle = ls.bg; c.fill(); c.strokeStyle = ls.bd; c.lineWidth = 3; c.stroke();
    c.fillStyle = ls.dot; c.beginPath(); c.arc(bx + 46, by + bh / 2, 10, 0, Math.PI * 2); c.fill();
    txt(c, ls.label, bx + 70, by + 60, `800 44px ${SANS}`, ls.dot);

    const days = runwayInf ? 0 : Math.floor(res.runway * DAYS_PER_MONTH);
    let ddayTxt;
    if (!show) ddayTxt = 'D-day •••';
    else if (runwayInf) ddayTxt = '고정비 0만 원';
    else ddayTxt = `D-${fmtInt(days)} · 약 ${fmtInt(days)}일`;
    txt(c, ddayTxt, bx + bw + 34, by + 60, `600 42px ${MONO}`, '#a9b7c6');

    /* 구간 게이지 */
    const zx = L, zw = R - L, zy = 760, zh = 14;
    c.save();
    rr(c, zx, zy, zw, zh, zh / 2); c.clip();
    c.fillStyle = 'rgba(251,113,133,0.62)'; c.fillRect(zx, zy, zw * 3 / 12, zh);
    c.fillStyle = 'rgba(251,191,36,0.46)'; c.fillRect(zx + zw * 3 / 12, zy, zw * 3 / 12, zh);
    c.fillStyle = 'rgba(52,211,153,0.46)'; c.fillRect(zx + zw * 6 / 12, zy, zw * 6 / 12, zh);
    c.restore();
    const mx = zx + (runwayInf ? 1 : Math.max(0, Math.min(res.runway, 12)) / 12) * zw;
    c.fillStyle = '#f8fafc';
    c.beginPath(); c.arc(mx, zy + zh / 2, 20, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#0c131b'; c.lineWidth = 8; c.stroke();
    c.strokeStyle = ls.dot; c.lineWidth = 5;
    c.beginPath(); c.arc(mx, zy + zh / 2, 25, 0, Math.PI * 2); c.stroke();

    txt(c, '0', zx, 826, `600 26px ${MONO}`, '#6b7c8f');
    txt(c, '3개월', zx + zw * 0.25, 826, `600 26px ${MONO}`, '#6b7c8f', 'center');
    txt(c, '6개월', zx + zw * 0.5, 826, `600 26px ${MONO}`, '#6b7c8f', 'center');
    txt(c, '12개월+', zx + zw, 826, `600 26px ${MONO}`, '#6b7c8f', 'right');

    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(L, 878); c.lineTo(R, 878); c.stroke();

    /* ── 02 목표 자산 도달 ── */
    txt(c, '목표 자산 도달', L, 972, `700 40px ${SANS}`, '#6ee7b7');
    txt(c, '목표 ' + (show ? wonLabel(st.goal) : '••'), R, 970, `600 32px ${SANS}`, '#8fa0b3', 'right');

    const gn = res.goalN;
    let gvTxt, gvColor = '#f8fafc';
    if (!show) { gvTxt = '••년 ••개월'; }
    else if (gn <= 0) { gvTxt = '이미 달성'; gvColor = '#6ee7b7'; }
    else if (unreachable(gn)) { gvTxt = '도달 불가'; gvColor = '#fcd34d'; }
    else {
      const tm = Math.round(gn);
      const y = Math.floor(tm / 12), mo = tm % 12;
      gvTxt = (y > 0 ? `${y}년 ` : '') + (mo > 0 ? `${mo}개월` : '');
      if (!gvTxt) gvTxt = '1개월 미만';
      if (tm < 1) { gvTxt = '1개월 미만'; gvColor = '#6ee7b7'; }
    }
    fitTxt(c, gvTxt, L, 1128, 800, 122, SANS, gvColor, R - L, 'left', 60);

    const gsTxt = show
      ? `월 ${fmtInt(st.save)}만 원 저축 · 연 ${fmt1(st.rate)}% 복리 · 현재 ${fmtInt(st.cash)}만 원`
      : '목표·저축·수익률 비공개';
    txt(c, gsTxt, L, 1204, `500 33px ${SANS}`, '#8fa0b3');

    c.beginPath(); c.moveTo(L, 1262); c.lineTo(R, 1262); c.stroke();

    /* ── 03 고정비 10% 줄이면 ── */
    txt(c, '고정비 10% 줄이면', L, 1352, `700 40px ${SANS}`, '#6ee7b7');
    txt(c, '줄인 돈은 저축·투자에 더한다고 가정', R, 1350, `500 26px ${SANS}`, '#5f7185', 'right');

    const col2 = 556;
    txt(c, '생존 기간', L, 1424, `600 32px ${SANS}`, '#8fa0b3');
    txt(c, '목표 도달', col2, 1424, `600 32px ${SANS}`, '#8fa0b3');

    const fixedOk = st.fixed > 0;
    const rd = res.runwayAfter - res.runway;
    const cutR = !show ? '비공개' : !fixedOk ? '—' : '+' + fmt1(rd) + '개월';
    const cutRSub = !show ? '•• → ••' : !fixedOk ? '고정비를 입력하세요' : `${fmt1(res.runway)} → ${fmt1(res.runwayAfter)}개월`;
    fitTxt(c, cutR, L, 1528, 800, 92, MONO, show && fixedOk ? '#6ee7b7' : '#8fa0b3', 420, 'left', 48);
    txt(c, cutRSub, L, 1586, `500 29px ${MONO}`, '#7d8fa3');

    let cutG, cutGSub, cutGColor = '#fcd34d';
    const n0 = res.goalN, n1 = res.goalNAfter;
    if (!show) { cutG = '비공개'; cutGSub = '•• → ••'; }
    else if (!fixedOk) { cutG = '—'; cutGSub = '고정비를 입력하세요'; }
    else if (n0 <= 0) { cutG = '이미 달성'; cutGSub = '목표를 이미 넘겼어요'; }
    else if (unreachable(n0) && unreachable(n1)) { cutG = '—'; cutGSub = '도달 불가 → 도달 불가'; }
    else if (unreachable(n0) && !unreachable(n1)) { cutG = '도달 가능!'; cutGSub = `도달 불가 → ${periodShort(n1)}`; }
    else if (!unreachable(n0) && !unreachable(n1)) {
      const diff = Math.round(n0) - Math.round(n1);
      cutG = diff >= 1 ? `−${diff}개월` : '변화 없음';
      cutGSub = `${periodShort(n0)} → ${periodShort(n1)}`;
    } else { cutG = '—'; cutGSub = '—'; }
    fitTxt(c, cutG, col2, 1528, 800, 92, SANS, (show && fixedOk) ? cutGColor : '#8fa0b3', 420, 'left', 48);
    txt(c, cutGSub, col2, 1586, `500 29px ${MONO}`, '#7d8fa3');

    /* ── CTA ── */
    rr(c, L, 1636, R - L, 160, 38); c.fillStyle = '#34d399'; c.fill();
    txt(c, '나도 계산해보기 →', L + 46, 1714, `800 54px ${SANS}`, '#042318');
    txt(c, 'eroun-lab.github.io/money-runway', L + 46, 1768, `600 31px ${MONO}`, 'rgba(4,35,24,0.78)');

    txt(c, '참고용 계산 · 투자 권유 아님 · 입력값은 기기에만', W / 2, 1852, `500 26px ${SANS}`, '#5f7185', 'center');
  }

  /* ── PNG 저장 ── */
  function dateStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  }

  $('btn-download').addEventListener('click', () => {
    const status = $('save-status');
    status.textContent = '';
    canvas.toBlob((blob) => {
      if (!blob) { status.textContent = '저장에 실패했어요. 다시 시도해 주세요.'; return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eroun-kimmandeok-vault-${dateStamp()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      status.textContent = '결과 카드 PNG를 저장했어요 · 1080 × 1920';
    }, 'image/png');
  });

  /* ── 초기 바인딩 ── */
  bindPair({ key: 'cash', numId: 'cash-num', rangeId: 'cash-range', min: 0, max: 5000 });
  bindPair({ key: 'fixed', numId: 'fixed-num', rangeId: 'fixed-range', min: 0, max: 1000 });
  bindPair({ key: 'save', numId: 'save-num', rangeId: 'save-range', min: 0, max: 500 });

  /* 목표 자산 — 숫자 입력 + 프리셋 버튼 */
  const goalNum = $('goal-num');
  goalNum.addEventListener('input', () => {
    if (goalNum.value === '') { state.goal = 0; render(); return; }
    const v = parseFloat(goalNum.value);
    if (Number.isFinite(v)) { state.goal = Math.max(0, v); render(); }
  });
  goalNum.addEventListener('blur', () => {
    const v = parseFloat(goalNum.value);
    if (goalNum.value === '' || !Number.isFinite(v)) { goalNum.value = 0; state.goal = 0; render(); }
  });

  const rateRange = $('rate-range');
  rateRange.addEventListener('input', () => {
    state.rate = +rateRange.value;
    $('rate-out').textContent = fmt1(state.rate);
    updateFill(rateRange);
    render();
  });
  updateFill(rateRange);

  document.querySelectorAll('.preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.goal = +btn.dataset.goal;
      $('goal-num').value = state.goal;
      render();
    });
  });

  $('toggle-numbers').addEventListener('change', (e) => {
    state.showNumbers = e.target.checked;
    scheduleCard();
  });

  window.addEventListener('resize', scheduleCard);

  /* 첫 렌더 + 폰트 준비 후 카드 다시 그리기 */
  render();
  drawCard();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { drawCard(); });
    Promise.all([
      document.fonts.load('800 100px "Noto Sans KR"', '생존런웨이목표자산도달고정비줄이면월저축연복리현재만원년개월이미달성불가변화없음가능안전주의위험비공개'),
      document.fonts.load('700 40px "Noto Sans KR"', '생존런웨이목표자산도달고정비줄이면생존기간목표도달나도계산해보기이로운연구소김만덕의비상금금고'),
      document.fonts.load('600 30px "Noto Sans KR"', '생존기간목표도달월만원저축연복리현재참고용계산투자권유아님입력값은기기에만줄인돈은저축투자에더한다고가정'),
      document.fonts.load('500 30px "Noto Sans KR"', '월만원저축연복리현재목표저축수익률비공개참고용계산투자권유아님입력값은기기에만줄인돈은저축투자에더한다고가정'),
      document.fonts.load('800 224px "JetBrains Mono"', '0123456789.+−·'),
      document.fonts.load('600 30px "JetBrains Mono"', '0123456789·'),
    ]).then(() => drawCard()).catch(() => {});
  }
})();
