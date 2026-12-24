/* ──────────────────────────────────────────────────────────────
   수면·카페인 골든타임 계산기 · 이로운연구소 (EROUN) — 100% 클라이언트 계산
   ────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SANS = '"Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo",sans-serif';
  const MONO = '"JetBrains Mono","Noto Sans Mono CJK KR",ui-monospace,monospace';

  const SENS = {
    normal: { half: 5, cutoff: 6, label: '보통' },
    sensitive: { half: 7, cutoff: 8, label: '민감' },
  };
  const CYCLE_REC = { cyc: 5, dur: 450 };          // 7시간 30분 — 가장 개운한 추천
  const CYCLE_OTHERS = [
    { cyc: 6, dur: 540, tag: '푹 자는 날' },
    { cyc: 4, dur: 360, tag: '바쁜 날 최소' },
    { cyc: 3, dur: 270, tag: '최소한만' },
  ];

  const state = { mode: 'wake', wakeMin: 7 * 60, fall: 15, sens: 'normal' };

  /* ── 시간 헬퍼 ── */
  const mod = (m) => ((m % 1440) + 1440) % 1440;
  const fmtHM = (abs) => {
    const m = mod(Math.round(abs));
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  const dayOf = (abs) => Math.floor(abs / 1440);
  function dayLabel(abs) {
    const d = dayOf(abs);
    if (d === -1) return '어제';
    if (d === 0) return '오늘';
    if (d === 1) return '내일';
    if (d === 2) return '모레';
    return d > 0 ? `+${d}일` : `${d}일`;
  }
  function durLabel(min) {
    const h = Math.floor(min / 60), m = min % 60;
    const parts = [];
    if (h) parts.push(h + '시간');
    if (m) parts.push(m + '분');
    return parts.join(' ') || '0분';
  }
  function hmSpan(min) {
    min = Math.max(0, Math.round(min));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}시간 ${m}분` : `${m}분`;
  }
  function nowAbs() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  /* ── 계산 ── */
  function buildView() {
    const now = nowAbs();
    const fall = state.fall;
    const s = SENS[state.sens];
    const mode = state.mode;
    let wakeAbs, bedRef;
    if (mode === 'wake') {
      wakeAbs = state.wakeMin;                       // 오늘 기준 목표 기상
      if (wakeAbs - fall - CYCLE_REC.dur <= now) wakeAbs += 1440; // 이미 지났으면 내일로
      bedRef = wakeAbs - fall - CYCLE_REC.dur;
    } else {
      bedRef = now;                                  // 지금 바로 눕는다
      wakeAbs = now + fall + CYCLE_REC.dur;          // 추천 기상
    }
    return {
      now, fall, s, mode, wakeAbs, bedRef,
      primary: bedRef - s.cutoff * 60,
      c6: bedRef - 360,
      c8: bedRef - 480,
      napStart: wakeAbs + 360,
      napEnd: wakeAbs + 420,
      napBest: wakeAbs + 390,
    };
  }
  const cycleTime = (v, dur) => (v.mode === 'wake' ? v.wakeAbs - v.fall - dur : v.now + v.fall + dur);

  let lastView = null;

  /* ── 렌더 ── */
  function render() {
    const v = buildView();
    lastView = v;

    $('now-clock').textContent = fmtHM(v.now);

    /* 01 hero */
    if (v.mode === 'wake') {
      $('hero-kicker').textContent = '추천 취침 시각';
      $('hero-time').textContent = fmtHM(v.bedRef);
      $('hero-day').textContent = dayLabel(v.bedRef);
      $('hero-sub').innerHTML = `기상 <b>${fmtHM(v.wakeAbs)}</b> (${dayLabel(v.wakeAbs)}) · ${durLabel(CYCLE_REC.dur)} 수면 (5사이클) + 입면 ${v.fall}분`;
    } else {
      $('hero-kicker').textContent = '추천 기상 시각';
      $('hero-time').textContent = fmtHM(v.wakeAbs);
      $('hero-day').textContent = dayLabel(v.wakeAbs);
      $('hero-sub').innerHTML = `지금 눕기 → 입면 ${v.fall}분 + ${durLabel(CYCLE_REC.dur)} 수면 (5사이클) → <b>${dayLabel(v.wakeAbs)} ${fmtHM(v.wakeAbs)}</b> 기상`;
    }

    /* 02 사이클 */
    $('cycles-kicker').textContent = v.mode === 'wake' ? '수면 사이클별 취침 시각' : '수면 사이클별 기상 시각';
    const recT = cycleTime(v, CYCLE_REC.dur);
    $('rec-len').textContent = durLabel(CYCLE_REC.dur);
    $('rec-cyc').textContent = `${CYCLE_REC.cyc}사이클`;
    $('rec-time').textContent = fmtHM(recT);
    $('rec-day').textContent = dayLabel(recT);
    $('cycle-grid').innerHTML = CYCLE_OTHERS.map((c) => {
      const t = cycleTime(v, c.dur);
      return `<div class="cycle-sm">
        <span class="cycle-len"><b>${durLabel(c.dur)}</b></span>
        <span class="cycle-time"><span>${fmtHM(t)}</span><span class="ct-day">${dayLabel(t)}</span></span>
        <span class="cycle-tag">${c.cyc}사이클 · ${c.tag}</span>
      </div>`;
    }).join('');

    /* 03 카페인 */
    const s = v.s;
    $('caf-chip').textContent = `취침 ${fmtHM(v.bedRef)} 기준`;
    $('cut-6').textContent = fmtHM(v.c6);
    $('cut-6-day').textContent = dayLabel(v.c6);
    $('cut-8').textContent = fmtHM(v.c8);
    $('cut-8-day').textContent = dayLabel(v.c8);
    const isSens = state.sens === 'sensitive';
    $('cutoff-6').classList.toggle('active', !isSens);
    $('cutoff-8').classList.toggle('active', isSens);
    $('cut-6-tag').textContent = !isSens ? '권장 마지노선' : '일반 기준';
    $('cut-8-tag').textContent = isSens ? '권장 마지노선' : '더 안전';

    const cafNow = $('caf-now');
    if (v.now <= v.primary) {
      const left = v.primary - v.now;
      cafNow.className = 'caf-now ok';
      cafNow.innerHTML = `지금 마셔도 돼요 — 마지노선은 <b>${dayLabel(v.primary)} ${fmtHM(v.primary)}</b>이에요.` +
        (left <= 12 * 60 ? ` (약 ${hmSpan(left)} 남음)` : '');
    } else {
      const untilBed = Math.max(0, v.bedRef - v.now);
      const rem = 150 * Math.pow(0.5, untilBed / (s.half * 60));
      cafNow.className = 'caf-now warn';
      cafNow.innerHTML = `지금은 참는 게 좋아요 — 지금 아메리카노 한 잔(150mg)을 마시면 취침 시 약 <b>${Math.round(rem)}mg</b>이 남아요.`;
    }
    buildChart(v);
    $('caf-legend-note').textContent = `반감기 ${s.half}시간(${s.label}) · ${fmtHM(v.primary)}에 마셨을 때`;

    /* 04 파워낮잠 */
    $('nap-window').textContent = `${fmtHM(v.napStart)} – ${fmtHM(v.napEnd)}`;
    $('nap-day').textContent = dayLabel(v.napStart);
    $('nap-sub').innerHTML = `가장 좋은 타이밍은 <b>${fmtHM(v.napBest)} ~ ${fmtHM(v.napBest + 20)}</b> (20분) · 기상 ${fmtHM(v.wakeAbs)} 후 6~7시간`;

    scheduleCard();
  }

  /* ── 카페인 잔여량 차트 (SVG) ── */
  const SERIES = [
    { name: '아메리카노', mg: 150, color: '#f6b26b', grad: 'gAm' },
    { name: '에너지드링크', mg: 80, color: '#7dd3fc', grad: 'gEn' },
  ];

  function buildChart(v) {
    const W = 640, H = 270, padL = 46, padR = 18, padT = 30, padB = 38;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const cutoffH = v.s.cutoff;
    const halfMin = v.s.half * 60;
    const x0 = v.bedRef - cutoffH * 60, x1 = v.bedRef + 120;
    const yMax = 160;
    const xOf = (t) => padL + ((t - x0) / (x1 - x0)) * plotW;
    const yOf = (mg) => padT + plotH * (1 - Math.min(mg, yMax) / yMax);

    const vAm = Math.round(150 * Math.pow(0.5, (cutoffH * 60) / halfMin));
    const vEn = Math.round(80 * Math.pow(0.5, (cutoffH * 60) / halfMin));
    const ariaTxt = `취침 ${fmtHM(v.bedRef)} 기준 카페인 잔여량 타임라인. 마지노선(${cutoffH}시간 전)에 마시면 취침 때 아메리카노 ${vAm}mg, 에너지드링크 ${vEn}mg이 남아요.`;

    let out = `<title id="caf-chart-title">${ariaTxt}</title><defs>
      <linearGradient id="gAm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6b26b" stop-opacity="0.30"/><stop offset="1" stop-color="#f6b26b" stop-opacity="0"/></linearGradient>
      <linearGradient id="gEn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dd3fc" stop-opacity="0.22"/><stop offset="1" stop-color="#7dd3fc" stop-opacity="0"/></linearGradient>
    </defs>`;

    /* y 눈금 */
    for (let mg = 0; mg <= yMax; mg += 40) {
      const y = yOf(mg).toFixed(1);
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,${mg === 0 ? .22 : .07})" stroke-width="1"/>`;
      out += `<text x="${padL - 8}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${mg}</text>`;
    }

    /* x 눈금 (2시간 간격) */
    for (let h = -cutoffH; h <= 2; h += 2) {
      const t = v.bedRef + h * 60, x = xOf(t).toFixed(1);
      out += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + plotH}" stroke="rgba(255,255,255,${h === 0 ? .14 : .05})" stroke-width="1"/>`;
      out += `<text x="${x}" y="${H - 12}" text-anchor="middle" class="${h === 0 ? 'ax-bed' : ''}">${fmtHM(t)}</text>`;
    }

    /* 곡선 + 면적 */
    for (const se of SERIES) {
      const pts = [];
      for (let t = x0; t <= x1; t += 10) {
        const mg = se.mg * Math.pow(0.5, (t - x0) / halfMin);
        pts.push(`${xOf(t).toFixed(1)} ${yOf(mg).toFixed(1)}`);
      }
      const line = 'M' + pts.join(' L');
      const x1px = xOf(x1).toFixed(1), x0px = xOf(x0).toFixed(1), y0 = yOf(0).toFixed(1);
      out += `<path d="${line} L ${x1px} ${y0} L ${x0px} ${y0} Z" fill="url(#${se.grad})"/>`;
      out += `<path d="${line}" fill="none" stroke="${se.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    /* 지금 표시 (차트 범위 안에 있을 때만) */
    if (v.mode === 'wake' && v.now > x0 && v.now < x1) {
      const nx = xOf(v.now).toFixed(1);
      out += `<line x1="${nx}" y1="${padT}" x2="${nx}" y2="${padT + plotH}" stroke="#c7cdea" stroke-width="1.4" stroke-dasharray="2 5"/>`;
      out += `<text x="${(+nx + 5).toFixed(1)}" y="${padT + 16}" class="cut-lbl">지금</text>`;
    }

    /* 취침 시각 선 */
    const bx = xOf(v.bedRef).toFixed(1);
    out += `<line x1="${bx}" y1="${padT - 8}" x2="${bx}" y2="${padT + plotH}" stroke="#f6b26b" stroke-width="1.6" stroke-dasharray="5 5"/>`;
    out += `<text x="${bx}" y="${padT - 12}" text-anchor="middle" class="bed-lbl">취침 ${fmtHM(v.bedRef)}</text>`;
    out += `<text x="${padL + 4}" y="${padT - 12}" class="cut-lbl">마지노선 ${cutoffH}시간 전</text>`;

    /* 취침 시점 잔여량 점 + 라벨 */
    const offs = [-12, 26];
    SERIES.forEach((se, i) => {
      const val = se.mg * Math.pow(0.5, (cutoffH * 60) / halfMin);
      const y = yOf(val).toFixed(1);
      out += `<circle cx="${bx}" cy="${y}" r="4.5" fill="${se.color}" stroke="#0a0f24" stroke-width="2"/>`;
      out += `<text x="${(+bx + 10).toFixed(1)}" y="${(+y + offs[i]).toFixed(1)}" class="val-lbl" fill="${se.color}">${Math.round(val)}mg</text>`;
    });

    const svg = $('caf-chart');
    svg.innerHTML = out;
  }

  /* ── 결과 카드 (1080 × 1920) ── */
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
  function fitTxt(c, s, x, y, weight, size, family, color, maxW, align, minSize) {
    let sz = size;
    c.font = `${weight} ${sz}px ${family}`;
    while (c.measureText(s).width > maxW && sz > (minSize || 28)) { sz -= 4; c.font = `${weight} ${sz}px ${family}`; }
    c.fillStyle = color; c.textAlign = align || 'left';
    c.fillText(s, x, y); c.textAlign = 'left';
  }
  function pill(c, x, y, label, font, color, bg, border) {
    c.font = font;
    const tw = c.measureText(label).width;
    const w = tw + 44, h = 58;
    rr(c, x, y, w, h, h / 2);
    c.fillStyle = bg; c.fill();
    if (border) { c.strokeStyle = border; c.lineWidth = 2.5; c.stroke(); }
    c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(label, x + 22, y + h / 2 + 2);
    c.textBaseline = 'alphabetic';
    return w;
  }
  /* 초승달을 실제 경로로 그린다 (투명 구멍을 내면 PNG에 알파가 남으므로) */
  function crescent(c, cx, cy, r, color) {
    const dx = 0.42, dy = -0.28, rr = 0.86;
    const d = Math.hypot(dx, dy);
    const phi = Math.atan2(dy, dx);
    const alpha = Math.acos((d * d + 1 - rr * rr) / (2 * d));
    const t1 = phi + alpha;
    const t2 = phi - alpha + Math.PI * 2;
    const ix = cx + dx * r, iy = cy + dy * r, ir = rr * r;
    const p1x = cx + r * Math.cos(t1), p1y = cy + r * Math.sin(t1);
    const p2x = cx + r * Math.cos(phi - alpha), p2y = cy + r * Math.sin(phi - alpha);
    const g1 = Math.atan2(p1y - iy, p1x - ix);
    let g2 = Math.atan2(p2y - iy, p2x - ix);
    while (g2 < g1) g2 += Math.PI * 2;
    c.beginPath();
    c.arc(cx, cy, r, t1, t2, false);
    c.arc(ix, iy, ir, g2, g1, true);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  function drawCard() {
    const v = lastView;
    if (!v) return;
    const c = ctx;
    c.clearRect(0, 0, W, H);

    /* 배경 */
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#080d24'); bg.addColorStop(0.5, '#0b1132'); bg.addColorStop(1, '#0f0f2e');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    let g = c.createRadialGradient(880, 250, 0, 880, 250, 680);
    g.addColorStop(0, 'rgba(246,178,107,0.32)'); g.addColorStop(0.45, 'rgba(246,178,107,0.08)'); g.addColorStop(1, 'rgba(246,178,107,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, 1000);
    g = c.createRadialGradient(140, 1860, 0, 140, 1860, 620);
    g.addColorStop(0, 'rgba(124,106,255,0.24)'); g.addColorStop(1, 'rgba(124,106,255,0)');
    c.fillStyle = g; c.fillRect(0, 1220, W, 700);

    /* 별 */
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 110; i++) {
      const x = rnd() * W, y = rnd() * H, r = rnd() * 2.2 + 0.6;
      c.fillStyle = `rgba(255,255,255,${(0.12 + rnd() * 0.5).toFixed(2)})`;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }

    /* 프레임 */
    c.strokeStyle = 'rgba(255,255,255,0.13)'; c.lineWidth = 3;
    rr(c, 40, 40, W - 80, H - 80, 52); c.stroke();

    const L = 96, R = W - 96;

    /* 헤더 */
    crescent(c, L + 16, 140, 20, '#f6b26b');
    txt(c, 'EROUN · 이로운연구소', L + 48, 152, `700 34px ${SANS}`, '#f2f3ff');
    txt(c, '허준의 밤잠 처방', R, 142, `700 31px ${SANS}`, '#d6dbf5', 'right');
    txt(c, 'HEO JUN · SLEEP RHYTHM', R, 174, `600 19px ${MONO}`, '#7a83b0', 'right');
    c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(L, 204); c.lineTo(R, 204); c.stroke();

    /* 장식 달 */
    crescent(c, 916, 332, 78, '#f6b26b');

    /* 큰 취침 → 기상 */
    txt(c, '오늘 밤 수면 골든타임', L, 322, `700 40px ${SANS}`, '#f6b26b');

    txt(c, `취침 · ${dayLabel(v.bedRef)}`, L, 462, `600 28px ${SANS}`, '#9aa2cc');
    txt(c, `기상 · ${dayLabel(v.wakeAbs)}`, 590, 462, `600 28px ${SANS}`, '#9aa2cc');
    fitTxt(c, fmtHM(v.bedRef), L - 4, 592, 800, 132, MONO, '#fff8ef', 380, 'left', 60);
    txt(c, '→', 492, 576, `700 60px ${SANS}`, '#f6b26b');
    fitTxt(c, fmtHM(v.wakeAbs), 590, 592, 800, 132, MONO, '#fff8ef', 384, 'left', 60);

    txt(c, `${durLabel(CYCLE_REC.dur)} 수면 · 5사이클 · 입면 ${v.fall}분`, L, 668, `500 33px ${SANS}`, '#b8bfe3');

    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(L, 734); c.lineTo(R, 734); c.stroke();

    /* 마지막 커피 마지노선 */
    const s = v.s;
    txt(c, '마지막 커피 마지노선', L, 814, `700 40px ${SANS}`, '#f6b26b');
    txt(c, `취침 ${fmtHM(v.bedRef)} 기준`, R, 812, `600 28px ${SANS}`, '#9aa2cc', 'right');
    const cw = fitTxt(c, fmtHM(v.primary), L - 4, 940, 800, 104, MONO, '#ffe1ba', 360, 'left', 60);
    // day tag pill 옆에
    const ptxt = fmtHM(v.primary);
    c.font = `800 104px ${MONO}`;
    const tw = c.measureText(ptxt).width;
    pill(c, L + tw + 22, 862, dayLabel(v.primary), `700 32px ${SANS}`, '#ffd9ac', 'rgba(246,178,107,0.14)', 'rgba(246,178,107,0.4)');

    txt(c, `${s.label}(${s.half}시간) 반감기 기준 · 마지노선은 취침 ${s.cutoff}시간 전`, L, 1010, `500 30px ${SANS}`, '#b8bfe3');
    const alt = s.cutoff === 6 ? `${fmtHM(v.c8)} (8시간 전 · 더 안전)` : `${fmtHM(v.c6)} (6시간 전 · 일반 기준)`;
    txt(c, `다른 기준 · ${alt}`, L, 1060, `500 28px ${SANS}`, '#9aa2cc');

    c.beginPath(); c.moveTo(L, 1122); c.lineTo(R, 1122); c.stroke();

    /* 20분 파워낮잠 */
    txt(c, '20분 파워낮잠', L, 1202, `700 40px ${SANS}`, '#f6b26b');
    txt(c, `기상 ${fmtHM(v.wakeAbs)}(${dayLabel(v.wakeAbs)}) 후 6~7시간`, R, 1200, `500 28px ${SANS}`, '#9aa2cc', 'right');
    fitTxt(c, `${fmtHM(v.napBest)} – ${fmtHM(v.napBest + 20)}`, L - 4, 1322, 800, 96, MONO, '#fff8ef', 600, 'left', 56);
    txt(c, `${fmtHM(v.napStart)} ~ ${fmtHM(v.napEnd)} 사이에 20분만, 알람은 반드시 맞춰 두고`, L, 1384, `500 30px ${SANS}`, '#b8bfe3');

    c.beginPath(); c.moveTo(L, 1444); c.lineTo(R, 1444); c.stroke();

    /* 다른 사이클 옵션 */
    txt(c, v.mode === 'wake' ? '다른 취침 시각 옵션' : '다른 기상 시각 옵션', L, 1508, `700 34px ${SANS}`, '#b3bbec');
    const opts = CYCLE_OTHERS;
    const xs = [L, 400, 690];
    opts.forEach((o, i) => {
      const t = cycleTime(v, o.dur);
      txt(c, `${durLabel(o.dur)} · ${o.cyc}사이클`, xs[i], 1568, `500 27px ${SANS}`, '#9aa2cc');
      txt(c, fmtHM(t), xs[i] - 2, 1630, `700 56px ${MONO}`, '#f1f3ff');
    });

    /* CTA */
    rr(c, L, 1668, R - L, 148, 36); c.fillStyle = '#f6b26b'; c.fill();
    txt(c, '나도 계산해보기 →', L + 44, 1738, `700 50px ${SANS}`, '#1c1206');
    txt(c, 'eroun-lab.github.io/sleep-rhythm', L + 44, 1788, `700 29px ${MONO}`, 'rgba(28,18,6,0.78)');

    txt(c, '개인차가 있는 일반 참고 기준이며 의학적 진단이 아닙니다', W / 2, 1862, `500 25px ${SANS}`, '#7a83b0', 'center');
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
      a.download = `eroun-heojun-sleep-${dateStamp()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      status.textContent = '결과 카드 PNG를 저장했어요 · 1080 × 1920';
    }, 'image/png');
  });

  /* ── 입력 바인딩 ── */
  function updateFill(el) {
    const min = +el.min, max = +el.max, v = +el.value;
    const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill', Math.max(0, Math.min(100, pct)).toFixed(2) + '%');
  }

  const tabs = [$('tab-wake'), $('tab-now')];
  const panels = [$('panel-wake'), $('panel-now')];
  function setMode(mode, focusTab) {
    state.mode = mode;
    tabs.forEach((t, i) => {
      const on = (i === 0 && mode === 'wake') || (i === 1 && mode === 'now');
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
      if (on && focusTab) t.focus();
    });
    render();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => setMode(i === 0 ? 'wake' : 'now'));
    t.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setMode(i === 0 ? 'now' : 'wake', true);
      }
    });
  });

  $('wake-time').addEventListener('input', (e) => {
    const m = /^(\d{2}):(\d{2})/.exec(e.target.value || '');
    if (!m) return;
    state.wakeMin = (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) % 1440;
    render();
  });
  $('wake-time').addEventListener('blur', (e) => {
    if (!e.target.value) { e.target.value = '07:00'; state.wakeMin = 420; render(); }
  });

  const fallRange = $('fall-range');
  fallRange.addEventListener('input', () => {
    state.fall = +fallRange.value;
    $('fall-out').textContent = state.fall;
    updateFill(fallRange);
    render();
  });
  updateFill(fallRange);

  document.querySelectorAll('input[name="sens"]').forEach((r) => {
    r.addEventListener('change', () => {
      if (r.checked) { state.sens = r.value; render(); }
    });
  });

  /* 30초마다 현재 시각 갱신 */
  setInterval(() => {
    const prev = nowAbs();
    if (prev !== lastNow) { lastNow = prev; if (state.mode === 'now') render(); else $('now-clock').textContent = fmtHM(prev); }
  }, 30000);
  let lastNow = nowAbs();

  /* 첫 렌더 + 폰트 준비 후 카드 다시 그리기 */
  render();
  drawCard();
  if (document.fonts && document.fonts.ready) {
    const kr = '오늘밤수면골든타임취침기상마지막커피마지노선시간전기준분사이클반감기표낮잠파워다른옵션나도계산해보기개인차가있는일반참고기준이며의학적진단이아닙니다취침·기상·허준의밤잠처방';
    Promise.all([
      document.fonts.load('700 40px "Noto Sans KR"', kr),
      document.fonts.load('500 30px "Noto Sans KR"', kr),
      document.fonts.load('600 30px "Noto Sans KR"', kr),
      document.fonts.load('800 100px "JetBrains Mono"', '0123456789:→–'),
      document.fonts.load('600 30px "JetBrains Mono"', '0123456789:'),
    ]).then(() => drawCard()).catch(() => {});
    document.fonts.ready.then(() => drawCard());
  }
})();
