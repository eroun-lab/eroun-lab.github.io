/* ══════════════════════════════════════════════════════════════════
   「삶」 시리즈 — 공통 인터랙티브 리더 엔진 (바닐라 JS, 빌드 없음)
   표지 → 프롤로그 → 장면 1..N → 에필로그 → 사료 카드 → 기념관 → 결과 카드
   ══════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var DATA = window.LIFE_SERIES;
  var app = document.getElementById("app");
  if (!DATA || !app) {
    if (app) app.textContent = "데이터를 불러오지 못했습니다.";
    return;
  }

  var META = DATA.meta;
  var SOURCES = DATA.sources;
  var EPISODES = DATA.episodes;
  var byId = {};
  EPISODES.forEach(function (e) { byId[e.id] = e; });

  var STORAGE_KEY = "eroun.life-series.v1";
  var NEXT_LINES = {
    "01_14_retreat": "1주일 뒤, 1932년 도쿄의 겨울. 이름을 버리고, 마차 두 대를 기다리는 청년.",
    "02_lee_bongchang": "2주일 뒤, 1923년 서울 효제동의 새벽. 직공 쉰 명을 거느린 사업가가 지붕 위에 선다.",
    "03_kim_sangok": "2월, 다음 삶을 준비하고 있습니다. #삶시리즈"
  };

  var F_SERIF = '"Noto Serif KR", "Noto Serif CJK KR", "Nanum Myeongjo", serif';
  var F_SANS = '"Noto Sans KR", "Pretendard", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';

  var headCrumb = document.getElementById("headCrumb");
  var soundBtn = document.getElementById("soundToggle");
  var reconToast = document.getElementById("reconToast");
  var reconTimer = null;

  /* ───────────── 작은 도우미 ───────────── */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dateNumber(iso) {
    var p = String(iso).split("-");
    return p[0] + ". " + (+p[1]) + ". " + (+p[2]) + ".";
  }

  /* ───────────── 공개일 봉인 (KST 기준) ───────────── */

  var KST_OFFSET = 9 * 60 * 60 * 1000;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var WEEK_KO = ["일", "월", "화", "수", "목", "금", "토"];

  function unlockTime(ep) {
    if (!ep || !ep.unlockAt) return null;
    var t = Date.parse(ep.unlockAt);
    return isNaN(t) ? null : t;
  }
  function isLocked(ep) {
    var t = unlockTime(ep);
    return t !== null && Date.now() < t;
  }
  function kstDayIndex(ms) {
    return Math.floor((ms + KST_OFFSET) / DAY_MS);
  }
  function daysUntilUnlock(ep, now) {
    var t = unlockTime(ep);
    if (t === null) return 0;
    var d = kstDayIndex(t) - kstDayIndex(now == null ? Date.now() : now);
    return d > 0 ? d : 0;
  }
  function releaseLabel(ep) {
    var t = unlockTime(ep);
    if (t === null) return ep.release || "";
    var d = new Date(t + KST_OFFSET);
    return d.getUTCFullYear() + ". " + (d.getUTCMonth() + 1) + ". " + d.getUTCDate() +
      " (" + WEEK_KO[d.getUTCDay()] + ")";
  }
  function releaseShort(ep) {
    var t = unlockTime(ep);
    if (t === null) return ep.release || "";
    var d = new Date(t + KST_OFFSET);
    return d.getUTCFullYear() + ". " + (d.getUTCMonth() + 1) + ". " + d.getUTCDate();
  }
  function countdownText(ep, now) {
    var t = unlockTime(ep) || 0;
    var left = Math.max(0, t - (now == null ? Date.now() : now));
    var totalMin = Math.floor(left / 60000);
    var d = Math.floor(totalMin / 1440);
    var h = Math.floor((totalMin % 1440) / 60);
    var m = totalMin % 60;
    return d + "일 " + pad2(h) + "시간 " + pad2(m) + "분 남음";
  }
  function lockIconSvg() {
    return '<svg class="lock-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="3.1" y="7" width="9.8" height="6.6" rx="1.2"/>' +
      '<path d="M5.4 7V5.1a2.6 2.6 0 0 1 5.2 0V7"/>' +
      '<circle cx="8" cy="10.3" r="1" fill="currentColor" stroke="none"/>' +
      "</svg>";
  }
  function sealMedallionSvg() {
    return '<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">' +
      '<circle cx="60" cy="60" r="54" stroke-width="1" opacity=".55"/>' +
      '<circle cx="60" cy="60" r="48" stroke-width="1.4" stroke-dasharray="3 4" opacity=".7"/>' +
      '<circle cx="60" cy="60" r="40" stroke-width="1" opacity=".35"/>' +
      '<rect x="45" y="58" width="30" height="21" rx="2.5" stroke-width="2"/>' +
      '<path d="M51.5 58V50.5a8.5 8.5 0 0 1 17 0V58" stroke-width="2"/>' +
      '<circle cx="60" cy="67.5" r="2.6" fill="currentColor" stroke="none"/>' +
      '<path d="M60 69.5v4.5" stroke-width="2" stroke-linecap="round"/>' +
      "</svg>";
  }

  var lockTimer = null;
  function lockTimerStop() {
    if (lockTimer) { window.clearInterval(lockTimer); lockTimer = null; }
  }
  function lockTimerStart(ep) {
    lockTimerStop();
    var tick = function () {
      if (!isLocked(ep)) { lockTimerStop(); render(); return; }
      var v = document.getElementById("sealCountdown");
      if (!v) { lockTimerStop(); return; }
      v.textContent = countdownText(ep);
      var dEl = document.getElementById("sealDday");
      if (dEl) dEl.textContent = "D-" + daysUntilUnlock(ep);
    };
    lockTimer = window.setInterval(tick, 1000);
  }

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function scrollInstantTop() {
    try { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); }
    catch (e) { window.scrollTo(0, 0); }
  }
  function sourceChip(key) {
    var s = SOURCES[key];
    if (!s) return "";
    return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
      esc(s.org) + " · " + esc(s.title) + ' <span class="ext" aria-hidden="true">↗</span></a></li>';
  }
  function conditionMet(cond, prog) {
    if (!cond) return false;
    var p = cond.split(":");
    return prog.choices[p[0]] === p[1];
  }

  /* ───────────── 저장소 (localStorage) ───────────── */

  function freshProg() {
    return { choices: {}, maxStep: -1, seenNotice: false, updatedAt: 0 };
  }
  function loadStore() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { progress: {} };
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { progress: {} };
      if (!parsed.progress || typeof parsed.progress !== "object") parsed.progress = {};
      return parsed;
    } catch (e) {
      return { progress: {} };
    }
  }
  function saveStore() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) {}
  }
  var store = loadStore();

  function ensureProg(epId) {
    var p = store.progress[epId];
    if (!p || typeof p !== "object") {
      p = freshProg();
      store.progress[epId] = p;
    }
    if (!p.choices || typeof p.choices !== "object") p.choices = {};
    if (typeof p.maxStep !== "number") p.maxStep = -1;
    return p;
  }
  function hasProgress(ep) {
    var p = store.progress[ep.id];
    if (!p) return false;
    return Object.keys(p.choices || {}).length > 0 || p.maxStep > 0;
  }

  /* ───────────── 해시 라우트 ───────────── */

  function stepsFor(ep) {
    var out = ["prologue"];
    ep.scenes.forEach(function (_, i) { out.push("scene-" + (i + 1)); });
    out.push("epilogue", "sources", "memorials", "share");
    return out;
  }
  function parseHash() {
    var raw = location.hash.replace(/^#\/?/, "");
    if (!raw) return { view: "hub" };
    var parts = raw.split("/").filter(Boolean);
    if (parts[0] === "ep" && byId[parts[1]]) {
      return { view: "ep", epId: parts[1], step: parts[2] || null };
    }
    return { view: "hub" };
  }
  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }
  function stepCrumb(ep, step) {
    if (step === "prologue") return "프롤로그";
    var m = step.match(/^scene-(\d+)$/);
    if (m) return "장면 " + m[1] + " / " + ep.scenes.length;
    if (step === "epilogue") return "에필로그";
    if (step === "sources") return "사료 카드";
    if (step === "memorials") return "기념관 안내";
    if (step === "share") return "결과 카드";
    return "";
  }

  /* ───────────── 소리 (기본 꺼짐 · Web Audio 합성) ───────────── */

  var Sound = (function () {
    var ctx = null, master = null, noise = null;
    var enabled = false;
    var amb = null;
    var type = "room";
    var PROFILE = {
      room:    { f: 300,  q: 0.5, g: 0.007 },
      radio:   { f: 1200, q: 0.8, g: 0.013 },
      paper:   { f: 900,  q: 0.5, g: 0.010 },
      clock:   { f: 700,  q: 1.2, g: 0.007 },
      train:   { f: 220,  q: 0.6, g: 0.020 },
      boom:    { f: 120,  q: 0.6, g: 0.011 },
      wave:    { f: 320,  q: 0.5, g: 0.017 },
      fire:    { f: 420,  q: 0.7, g: 0.011 },
      door:    { f: 170,  q: 0.6, g: 0.007 },
      tram:    { f: 260,  q: 0.6, g: 0.011 },
      shutter: { f: 700,  q: 0.7, g: 0.009 },
      crowd:   { f: 600,  q: 0.5, g: 0.013 },
      glass:   { f: 1500, q: 0.8, g: 0.009 },
      ice:     { f: 1000, q: 0.9, g: 0.009 },
      gunshot: { f: 150,  q: 0.6, g: 0.005 },
      bowl:    { f: 380,  q: 0.5, g: 0.007 },
      silence: { f: 100,  q: 0.5, g: 0.0001 }
    };

    function ensure() {
      if (ctx) return true;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(ctx.destination);
        var len = Math.floor(ctx.sampleRate * 2);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noise.getChannelData(0);
        var last = 0;
        for (var i = 0; i < len; i++) {
          var w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.2;
        }
        return true;
      } catch (e) { ctx = null; return false; }
    }
    function stopAmbient() {
      if (!amb) return;
      try {
        amb.src.stop();
        amb.src.disconnect();
        amb.filter.disconnect();
        amb.gain.disconnect();
      } catch (e) {}
      amb = null;
    }
    function startAmbient() {
      if (!enabled || !ensure()) return;
      stopAmbient();
      try {
        var p = PROFILE[type] || PROFILE.room;
        var src = ctx.createBufferSource();
        src.buffer = noise; src.loop = true;
        var filter = ctx.createBiquadFilter();
        filter.type = "lowpass"; filter.frequency.value = p.f; filter.Q.value = p.q;
        var gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(filter); filter.connect(gain); gain.connect(master);
        src.start();
        gain.gain.linearRampToValueAtTime(p.g, ctx.currentTime + 0.9);
        amb = { src: src, filter: filter, gain: gain };
      } catch (e) {}
    }
    function setScene(t) {
      type = t || "room";
      if (!enabled) return;
      if (!amb) { startAmbient(); return; }
      try {
        var p = PROFILE[type] || PROFILE.room;
        var t0 = ctx.currentTime;
        amb.filter.frequency.linearRampToValueAtTime(p.f, t0 + 0.8);
        amb.gain.gain.linearRampToValueAtTime(p.g, t0 + 0.8);
      } catch (e) {}
    }
    function setEnabled(on) {
      enabled = !!on;
      if (enabled) {
        if (!ensure()) { enabled = false; return false; }
        try { if (ctx.state === "suspended") ctx.resume(); } catch (e) {}
        startAmbient();
      } else {
        stopAmbient();
        try { if (ctx && ctx.state === "running") ctx.suspend(); } catch (e) {}
      }
      return enabled;
    }
    function burst(freq, q, dur, vol) {
      if (!enabled || !ensure()) return;
      try {
        var src = ctx.createBufferSource();
        src.buffer = noise;
        var filter = ctx.createBiquadFilter();
        filter.type = "bandpass"; filter.frequency.value = freq; filter.Q.value = q;
        var gain = ctx.createGain();
        var t = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(filter); filter.connect(gain); gain.connect(master);
        src.start(t, Math.random() * 1.4, dur + 0.05);
      } catch (e) {}
    }
    function rustle() { burst(1700, 0.8, 0.18, 0.03); }
    function chime() {
      if (!enabled || !ensure()) return;
      try {
        var t = ctx.currentTime;
        [523.25, 783.99].forEach(function (f, i) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "sine"; o.frequency.value = f;
          var t0 = t + i * 0.07;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.018, t0 + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
          o.connect(g); g.connect(master);
          o.start(t0); o.stop(t0 + 1.25);
        });
      } catch (e) {}
    }
    return {
      setEnabled: setEnabled,
      setScene: setScene,
      rustle: rustle,
      chime: chime,
      isEnabled: function () { return enabled; }
    };
  })();

  function updateSoundUI() {
    if (!soundBtn) return;
    var on = Sound.isEnabled();
    soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    soundBtn.title = on ? "소리 끄기" : "소리 켜기";
  }
  if (soundBtn) {
    soundBtn.addEventListener("click", function () {
      var next = !Sound.isEnabled();
      Sound.setEnabled(next);
      updateSoundUI();
      if (next) Sound.chime();
    });
  }

  /* ───────────── 장식 모티프 (순수 헤어라인 SVG · 인물 이미지 없음) ───────────── */

  function motifSvg(kind) {
    var base = '<svg viewBox="0 0 420 160" fill="none" stroke="#c9a978" stroke-width="1.2" stroke-linecap="square" aria-hidden="true" focusable="false">';
    if (kind === "bridge") {
      return base +
        '<line x1="6" y1="112" x2="414" y2="112" opacity=".4"/>' +
        '<path d="M18 112V94H132V112M44 112Q75 68 106 112M132 94H242V112M158 112Q188 68 218 112M242 94H334V112M266 112Q292 74 318 112M334 94H402V112M360 112Q374 86 392 112" opacity=".85"/>' +
        '<path d="M176 124l22 9-13 7 28 11-11 6 24 9" opacity=".7"/>' +
        '<line x1="18" y1="126" x2="130" y2="126" opacity=".25"/>' +
        '<line x1="290" y1="126" x2="402" y2="126" opacity=".25"/>' +
        "</svg>";
    }
    if (kind === "carriage") {
      return base +
        '<circle cx="118" cy="108" r="28" opacity=".8"/>' +
        '<circle cx="118" cy="108" r="4" opacity=".7"/>' +
        '<path d="M90 108H146M118 80V136M98 88l40 40M138 88l-40 40" opacity=".45"/>' +
        '<path d="M152 96H262V116M176 96V72H240V96" opacity=".85"/>' +
        '<circle cx="272" cy="108" r="28" opacity=".8"/>' +
        '<circle cx="272" cy="108" r="4" opacity=".7"/>' +
        '<path d="M244 108H300M272 80V136M252 88l40 40M292 88l-40 40" opacity=".45"/>' +
        '<path d="M330 66l16-14M348 72l20-6M342 52l8-20M324 50l-2-20" opacity=".8"/>' +
        '<circle cx="336" cy="58" r="5" opacity=".9"/>' +
        "</svg>";
    }
    return base +
      '<path d="M14 118 Q44 104 66 82 L108 46 L150 82 Q172 104 202 118 M140 118 Q170 106 192 86 L234 50 L276 86 Q298 106 328 118 M266 118 Q296 106 318 86 L360 50 L402 86" opacity=".85"/>' +
      '<path d="M108 46V62M234 50V66M360 50V66" opacity=".5"/>' +
      '<line x1="30" y1="134" x2="392" y2="134" opacity=".35"/>' +
      '<path d="M344 134V96M362 134V104M380 134V88" opacity=".7"/>' +
      "</svg>";
  }

  /* ───────────── 허브 ───────────── */

  function badgeForCard(ep) {
    if (ep.minAge) return '<span class="ep-badge age">15세 이상 안내</span>';
    if (ep.representative) return '<span class="ep-badge">시리즈 대표작</span>';
    return '<span class="ep-badge">' + esc(ep.badge) + "</span>";
  }

  function epCardHtml(ep) {
    if (isLocked(ep)) {
      var dday = daysUntilUnlock(ep);
      var rel = releaseLabel(ep);
      return '<a class="ep-card is-locked' + (ep.representative ? " is-featured" : "") + '" href="#/ep/' + ep.id + '" aria-label="' + esc(ep.title) + " — " + esc(rel) + ' 공개 예정, 봉인됨">' +
        '<div class="ep-card-top"><span class="ep-no">' + ep.ordinal + " / 03</span>" +
        '<span class="ep-badge lock">' + lockIconSvg() + "D-" + dday + " · " + esc(releaseShort(ep)) + " 공개 예정</span></div>" +
        '<div class="ep-art" aria-hidden="true">' + motifSvg(ep.motif) + "</div>" +
        '<h3 class="ep-title">삶<small>("' + esc(ep.name) + '")</small></h3>' +
        '<p class="ep-date">' + esc(rel) + " 공개 · " + esc(ep.runtime) + "</p>" +
        '<p class="ep-q">' + esc(ep.question) + "</p>" +
        '<p class="ep-sealed-note">' + lockIconSvg() + "봉인된 기록 · 공개일에 열립니다</p>" +
        '<div class="ep-foot"><span class="go is-dim">' + lockIconSvg() + "공개 예정 · D-" + dday + '</span>' +
        '<span class="len">장면 ' + ep.sceneCount + " + 에필로그</span></div>" +
        "</a>";
    }
    var p = store.progress[ep.id];
    var chosenCount = ep.scenes.filter(function (s) { return p && p.choices && p.choices[s.id]; }).length;
    var progHtml = "";
    if (chosenCount > 0) {
      var dots = ep.scenes.map(function (_, i) {
        return '<i class="' + (p.choices["s" + (i + 1)] ? "on" : "") + '"></i>';
      }).join("");
      progHtml = '<div class="ep-progress"><span class="mini-dots" aria-hidden="true">' + dots +
        "</span><span>" + chosenCount + " / " + ep.sceneCount + " 장면 골랐음 · 이어 보기</span></div>";
    }
    return '<a class="ep-card' + (ep.representative ? " is-featured" : "") + '" href="#/ep/' + ep.id + '" aria-label="' + esc(ep.title) + " 체험하기\">" +
      '<div class="ep-card-top"><span class="ep-no">' + ep.ordinal + " / 03</span>" + badgeForCard(ep) + "</div>" +
      '<div class="ep-art" aria-hidden="true">' + motifSvg(ep.motif) + "</div>" +
      '<h3 class="ep-title">삶<small>("' + esc(ep.name) + '")</small></h3>' +
      '<p class="ep-date">' + esc(ep.release) + " · " + esc(ep.runtime) + "</p>" +
      '<p class="ep-q">' + esc(ep.question) + "</p>" +
      '<p class="ep-log">' + esc(ep.logline) + "</p>" +
      progHtml +
      '<div class="ep-foot"><span class="go">체험 시작 <span class="arrow" aria-hidden="true">→</span></span>' +
      '<span class="len">장면 ' + ep.sceneCount + " + 에필로그</span></div>" +
      "</a>";
  }

  function footerHtml() {
    return '<footer class="site-foot"><div class="wrap foot-grid">' +
      '<div class="foot-brand"><span class="seal" aria-hidden="true">삶</span>' +
      "<p><b>이로운연구소 EROUN</b> · 세상을 이롭게 만드는 IP<br>" +
      "역사·기억 인터랙티브 「삶」 시리즈. 무료 · 로그인 없음 · 광고 없음.<br>" +
      "장면의 대사는 재구성입니다. 날짜·수치·인용은 공공 사료로 확인했습니다.</p></div>" +
      '<div class="foot-meta"><span class="foot-hash">#삶시리즈 #이로운연구소</span><br>' +
      '<a href="' + esc(META.youtube) + '" target="_blank" rel="noopener noreferrer">유튜브 · 이로운연구소 EROUN ↗</a><br>' +
      "<span>© 2027 EROUN Lab.</span></div></div></footer>";
  }

  function hubHtml() {
    var cards = EPISODES.map(epCardHtml).join("");
    var plate = EPISODES.map(function (ep) {
      return '<li><a href="#/ep/' + ep.id + '">' +
        '<span class="no">' + ep.ordinal + "</span>" +
        '<span class="nm">삶("' + esc(ep.name) + '")<small>' + esc(ep.question) + "</small></span>" +
        '<span class="dt">' + esc(ep.release.replace("2027. ", "")) + "</span></a></li>";
    }).join("");
    return '<div class="view view-hub">' +
      '<section class="hub-hero"><div class="wrap hub-hero-inner">' +
      '<div class="hub-copy">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>EROUN ARCHIVE · 2027 JANUARY</span>' +
      '<h1 class="hub-title"><span class="word">삶</span>' +
      '<span class="paren">삶("1·4 후퇴") · 삶("이봉창") · 삶("김상옥")</span></h1>' +
      '<p class="hub-sub">그날, 그 사람의 자리에 서 보는 역사.</p>' +
      '<p class="hub-sub2">선택은 당신이 하고, 결과는 역사가 들려준다.</p>' +
      '<p class="hub-desc">한 사람(또는 한 도시)의 결정적 순간 앞에 당신을 세웁니다. 정답을 맞히는 퀴즈가 아닙니다. 틀려도 되는 선택을 하고, 그다음에 역사를 만납니다. 마지막에 남는 것은 지식이 아니라 여운 — “나는 저 자리에서 무엇을 골랐을까.”</p>' +
      '<ul class="hub-badges"><li>무료</li><li>로그인 없음</li><li>광고 없음</li><li>사료 확인</li><li>약 10분</li></ul>' +
      "</div>" +
      '<aside class="hub-plate" aria-label="2027년 1월, 세 편의 삶">' +
      '<p class="plate-cap">2027. 1 — 세 편의 삶</p>' +
      '<ul class="plate-list">' + plate + "</ul>" +
      '<p class="plate-foot"><span>장면 6 · 7 · 7</span><span>사료 카드 · 기념관 안내 포함</span></p>' +
      "</aside>" +
      "</div></section>" +
      '<section class="hub-episodes" id="episodes"><div class="wrap">' +
      '<div class="sec-head"><h2>1월의 세 편</h2><p>표지 → 프롤로그 → 장면 → 에필로그 → 사료 카드 · 약 10분</p></div>' +
      '<div class="ep-grid">' + cards + "</div>" +
      "</div></section>" +
      '<section class="hub-about"><div class="wrap">' +
      '<div class="about-grid">' +
      '<div class="about-cell"><span class="n">01 — 정답 없음</span><h3>틀려도 되는 선택</h3><p>모든 선택에 즉각적인 결과가 따릅니다. 실제와 다른 길을 골라도 “당신은 틀리지 않았다. 다만 역사는 이렇게 갔다.”라고 말합니다.</p></div>' +
      '<div class="about-cell"><span class="n">02 — 사료로 확인</span><h3>지어낸 어록은 없다</h3><p>날짜·수치·인용은 한국민족문화대백과사전, 국가보훈부 공훈전자사료관, 국가기록원, 국사편찬위원회 등 공공 사료로 확인했습니다. 갈리는 기록은 숨기지 않고 병기했습니다.</p></div>' +
      '<div class="about-cell"><span class="n">03 — 얼굴 이미지 없음</span><h3>타이포그래피로만</h3><p>실존 인물의 생성 이미지는 쓰지 않습니다. 황동 헤어라인과 스캔라인, 활자만으로 그날의 공기를 만듭니다.</p></div>' +
      "</div>" +
      '<div class="yt-callout"><p><b>유튜브에서 「삶」 시리즈를 만나 보세요.</b> 40초 쇼츠로 소개한 뒤, 전체 이야기는 이 페이지에서 이어집니다. 결과 카드를 저장해 영상 설명란·고정댓글에 남긴 체험 링크와 함께 나눠 보세요.</p>' +
      '<a class="btn small" href="' + esc(META.youtube) + '" target="_blank" rel="noopener noreferrer">유튜브 채널 <span class="arrow" aria-hidden="true">↗</span></a></div>' +
      "</div></section>" +
      footerHtml() +
      "</div>";
  }

  /* ───────────── 표지 ───────────── */

  function coverHtml(ep) {
    var steps = stepsFor(ep);
    var p = store.progress[ep.id];
    var resumable = hasProgress(ep);
    var resumeStep = resumable ? steps[Math.max(0, Math.min(p.maxStep, steps.length - 1))] : "prologue";
    var actions;
    if (resumable) {
      var resumeName = stepCrumb(ep, resumeStep).toLowerCase();
      actions = '<a class="btn primary" href="#/ep/' + ep.id + "/" + resumeStep + '">' + (resumeStep === "share" ? "결과 카드 다시 보기" : "이어서 하기 · " + esc(resumeName)) + ' <span class="arrow" aria-hidden="true">→</span></a>' +
        '<button type="button" class="btn" data-action="restart-ep" data-ep="' + ep.id + '">처음부터</button>';
    } else {
      actions = '<a class="btn primary" href="#/ep/' + ep.id + '/prologue">삶 속으로 들어가기 <span class="arrow" aria-hidden="true">→</span></a>';
    }
    var tags = '<span class="tag brass">' + esc(ep.representative ? "시리즈 대표작 · 추천 시작편" : ep.badge) + "</span>" +
      '<span class="tag">' + esc(ep.runtime) + "</span>" +
      '<span class="tag">장면 ' + ep.sceneCount + " + 에필로그</span>" +
      '<span class="tag">' + esc(ep.tone) + "</span>";
    var age = ep.minAge ? '<div class="cover-age"><b>' + ep.minAge + '세 이상 안내</b> 폭력 묘사와 자결 장면이 포함되어 있습니다.</div>' : "";
    return '<div class="view view-cover"><div class="wrap">' +
      '<a class="crumb" href="#/">← 삶 시리즈</a>' +
      '<div class="cover-grid">' +
      '<div class="cover-main">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>' + ep.ordinal + " / 03 · " + esc(ep.release) + " 공개</span>" +
      '<h1 class="cover-title"><span class="life">삶</span><span class="name">("' + esc(ep.name) + '")</span></h1>' +
      '<p class="cover-date">' + esc(ep.dateLine) + "</p>" +
      '<p class="cover-logline">' + esc(ep.logline) + "</p>" +
      '<div class="cover-tags">' + tags + "</div>" +
      age +
      '<div class="cover-actions">' + actions + "</div>" +
      '<p class="cover-premise">' + esc(ep.premiseNote) + "</p>" +
      "</div>" +
      '<aside class="cover-plate" aria-label="작품 정보">' +
      '<div class="cover-art" aria-hidden="true">' + motifSvg(ep.motif) + "</div>" +
      '<dl class="cover-facts">' +
      "<div><dt>플레이어</dt><dd>" + esc(ep.role) + "<small>" + esc(ep.roleNote) + "</small></dd></div>" +
      "<div><dt>핵심 질문</dt><dd>" + esc(ep.question) + "</dd></div>" +
      "<div><dt>배경</dt><dd>" + esc(ep.place) + "</dd></div>" +
      "<div><dt>장면</dt><dd>" + ep.sceneCount + "장면 + 에필로그</dd></div>" +
      "<div><dt>예상 시간</dt><dd>" + esc(ep.runtime) + "</dd></div>" +
      "<div><dt>공개</dt><dd>" + esc(ep.release) + "</dd></div>" +
      "</dl>" +
      '<p class="cover-note">장면의 대사는 재구성입니다. 날짜·수치·인용은 공공 사료로 확인했고, 사료가 갈리는 곳은 사료 카드에 함께 적었습니다.</p>' +
      "</aside>" +
      "</div></div></div>";
  }

  /* ───────────── 봉인된 표지 (공개 전) ───────────── */

  function sealedHtml(ep) {
    var now = Date.now();
    var dday = daysUntilUnlock(ep, now);
    var rel = releaseLabel(ep);
    return '<div class="view view-sealed" data-ep="' + ep.id + '">' +
      '<div class="wrap">' +
      '<div class="sealed-grid">' +
      '<div class="sealed-main">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>' + ep.ordinal + " / 03 · SEALED · " + esc(rel) + " 공개 예정</span>" +
      '<div class="seal-medallion" aria-hidden="true">' + sealMedallionSvg() + '<span class="seal-word">봉인</span></div>' +
      '<h1 class="cover-title sealed-title"><span class="life">삶</span><span class="name">("' + esc(ep.name) + '")</span></h1>' +
      '<p class="sealed-q">' + esc(ep.question) + "</p>" +
      '<div class="sealed-release"><span class="k">공개일</span><strong>' + esc(rel) + ' 00:00</strong><span class="kst">KST</span></div>' +
      '<div class="sealed-countdown" role="timer" aria-label="공개까지 남은 시간">' +
      '<span class="cd-cap">공개까지</span>' +
      '<strong class="cd-value" id="sealCountdown">' + esc(countdownText(ep, now)) + "</strong>" +
      "</div>" +
      '<div class="sealed-actions"><a class="btn primary" href="#/">← 시리즈 목록으로</a></div>' +
      '<p class="sealed-note">이 기록은 ' + esc(rel) + ' 00:00(KST)까지 봉인되어 있습니다. 공개 시각이 지나면 이 화면이 열립니다.</p>' +
      "</div>" +
      '<aside class="sealed-plate" aria-label="공개 정보">' +
      '<div class="cover-art" aria-hidden="true">' + motifSvg(ep.motif) + "</div>" +
      '<dl class="cover-facts">' +
      "<div><dt>공개일</dt><dd>" + esc(rel) + ' 00:00<small>한국 표준시 (KST)</small></dd></div>' +
      '<div><dt>남은 날</dt><dd id="sealDday">D-' + dday + "<small>공개일 기준</small></dd></div>" +
      "<div><dt>장면</dt><dd>" + ep.sceneCount + "장면 + 에필로그</dd></div>" +
      "<div><dt>예상 시간</dt><dd>" + esc(ep.runtime) + "</dd></div>" +
      "</dl>" +
      '<p class="cover-note">봉인이 풀리기 전에는 장면·선택지·에필로그가 표시되지 않습니다.</p>' +
      "</aside>" +
      "</div></div></div>";
  }

  /* ───────────── 리더 ───────────── */

  function progressBarHtml(ep, step) {
    var N = ep.scenes.length;
    var cur = -1;
    if (/^scene-\d+$/.test(step)) cur = (+step.split("-")[1]) - 1;
    else if (step === "epilogue" || step === "sources" || step === "memorials" || step === "share") cur = N;
    var segs = "";
    for (var i = 0; i < N; i++) {
      var cls = "seg";
      if (i < cur) cls += " done";
      else if (i === cur) cls += " now";
      segs += '<span class="' + cls + '"></span>';
    }
    var now = cur < 0 ? 0 : Math.min(cur + 1, N);
    return '<div class="progress-line" role="progressbar" aria-label="장면 진행" aria-valuemin="0" aria-valuemax="' + N + '" aria-valuenow="' + now + '">' + segs + "</div>";
  }

  function currentName(ep, step) {
    if (ep.id === "01_14_retreat") return null;
    if (step === "prologue") return ep.prologueName || ep.name;
    var m = step.match(/^scene-(\d+)$/);
    if (m && ep.nameByScene) return ep.nameByScene["s" + m[1]] || ep.name;
    return ep.name;
  }

  function railHtml(ep, step, prog) {
    var steps = stepsFor(ep);
    var curScene = 0;
    var m = step.match(/^scene-(\d+)$/);
    if (m) curScene = +m[1];
    var items = ep.scenes.map(function (s, i) {
      var stepName = "scene-" + (i + 1);
      var visited = steps.indexOf(stepName) <= prog.maxStep || !!prog.choices[s.id];
      var isCur = curScene === i + 1;
      return '<li class="' + (isCur ? "current " : "") + (visited ? "visited" : "") + '">' +
        '<button type="button" data-action="goto-step" data-step="' + stepName + '"' +
        (visited ? "" : ' disabled aria-disabled="true"') + (isCur ? ' aria-current="step"' : "") + ">" +
        '<span class="n">' + pad2(i + 1) + "</span><span>" + esc(s.title) + "</span></button></li>";
    }).join("");
    var name = currentName(ep, step);
    return '<aside class="rail" aria-label="장면 목록">' +
      '<a class="rail-ep" href="#/ep/' + ep.id + '">' + esc(ep.title) + "</a>" +
      '<p class="rail-date">' + esc(dateNumber(ep.date)) + "</p>" +
      (name ? '<p class="rail-name">지금의 이름<b>' + esc(name) + "</b></p>" : "") +
      '<ol class="rail-scenes">' + items + "</ol>" +
      '<div class="rail-links">' +
      '<a href="#/ep/' + ep.id + '/sources">사료 카드</a>' +
      '<a href="#/ep/' + ep.id + '/memorials">기념관 안내</a>' +
      '<a href="#/ep/' + ep.id + '/share">결과 카드</a>' +
      "</div></aside>";
  }

  function prologueHtml(ep) {
    var lines = ep.prologue.map(function (p, i) {
      return "<p" + (i === ep.prologue.length - 1 ? ' class="last"' : "") + ">" + esc(p) + "</p>";
    }).join("");
    return '<article class="prologue">' +
      '<span class="scene-label">' + esc(ep.prologueLabel) + "</span>" +
      '<div class="prologue-lines">' + lines + "</div>" +
      (ep.prologueNote ? '<p class="prologue-note">' + esc(ep.prologueNote) + "</p>" : "") +
      '<div class="end-actions">' +
      '<a class="btn primary" href="#/ep/' + ep.id + '/scene-1">장면 1로 <span class="arrow" aria-hidden="true">→</span></a>' +
      '<a class="btn ghost" href="#/ep/' + ep.id + '">← 표지</a>' +
      "</div></article>";
  }

  function choiceAvailable(c, prog) {
    if (!c.branchFrom) return true;
    return conditionMet(c.branchFrom, prog);
  }

  function sceneNav(ep, idx, hasChoice) {
    var N = ep.scenes.length;
    var prev = idx === 0 ? "prologue" : "scene-" + idx;
    var next = idx === N - 1 ? "epilogue" : "scene-" + (idx + 2);
    var nextLabel = idx === N - 1 ? "에필로그로" : "다음 장면";
    var nextEl = hasChoice
      ? '<a class="btn primary" href="#/ep/' + ep.id + "/" + next + '">' + nextLabel + ' <span class="arrow" aria-hidden="true">→</span></a>'
      : '<button type="button" class="btn primary" disabled aria-disabled="true">' + nextLabel + " →</button>";
    return '<nav class="scene-nav" aria-label="장면 이동">' +
      '<a class="btn ghost" href="#/ep/' + ep.id + "/" + prev + '">← ' + (idx === 0 ? "프롤로그" : "이전 장면") + "</a>" +
      '<span class="nav-mid">' + (idx + 1) + " / " + N + "</span>" +
      nextEl + "</nav>";
  }

  function quoteHtml(q) {
    if (!q) return "";
    return '<blockquote class="quote"><p>“' + esc(q.text) + '”</p><footer>' + esc(q.by) + "</footer></blockquote>";
  }

  function sceneHtml(ep, idx, prog, animateSceneId) {
    var scene = ep.scenes[idx];
    var N = ep.scenes.length;
    var chosenId = state.rechoosing === scene.id ? null : prog.choices[scene.id];
    var chosen = null;
    if (chosenId) {
      chosen = scene.choices.filter(function (c) { return c.id === chosenId; })[0] || null;
    }
    var available = scene.choices.filter(function (c) { return choiceAvailable(c, prog); });

    var head = '<header class="scene-head">' +
      '<div class="scene-meta"><span class="scene-label">' + esc(scene.label) + '</span>' +
      '<span class="scene-step">장면 ' + (idx + 1) + " / " + N + "</span></div>" +
      '<h1 class="scene-title">' + esc(scene.title) + "</h1></header>";
    var body = '<div class="scene-body">' + scene.body.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + "</div>";

    if (!chosen) {
      var btns = available.map(function (c, i) {
        var key = String.fromCharCode(65 + i);
        return '<button type="button" class="choice" data-action="choice" data-scene="' + scene.id + '" data-choice="' + c.id + '">' +
          '<span class="key" aria-hidden="true">' + key + "</span>" +
          '<span class="txt">' + esc(c.text) + "</span>" +
          '<span class="go" aria-hidden="true">→</span></button>';
      }).join("");
      return '<article class="scene">' + head + body +
        '<div class="choices" role="group" aria-label="선택지">' + btns + "</div>" +
        '<p class="choice-hint">정답은 없습니다. 어느 쪽을 골라도 다음 장면으로 이어집니다.</p>' +
        sceneNav(ep, idx, false) + "</article>";
    }

    var diverges = !(scene.actualChoice && scene.actualChoice === chosen.id);
    var override = !!chosen.actualOverride;
    var actualParas = override ? chosen.actualOverride : scene.actual;
    var quote = override ? null : scene.quote;
    var after = override ? null : scene.actualAfter;
    var note = override ? null : scene.note;
    var srcKeys = override ? (chosen.actualOverrideSources || scene.sources) : scene.sources;
    var srcLine = override ? (chosen.actualOverrideSourceLine || scene.actualSourceLine) : scene.actualSourceLine;

    var animatePanel = animateSceneId === scene.id;
    var panel = '<div class="unfold' + (animatePanel ? "" : " open") + '" data-unfold><div class="unfold-inner">' +
      '<section class="actual" aria-label="그때, 실제로는">' +
      '<div class="actual-head"><span class="stamp">사료</span><h2>그때, 실제로는</h2><span class="rule" aria-hidden="true"></span></div>' +
      '<div class="actual-body">' +
      actualParas.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
      quoteHtml(quote) +
      (after ? after.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") : "") +
      (note ? '<div class="actual-note"><p>' + esc(note.text) + "</p><footer>" + esc(note.by) + "</footer></div>" : "") +
      "</div>" +
      '<div class="actual-foot"><p class="src-line">' + esc(srcLine) + "</p>" +
      '<ul class="src-chips">' + srcKeys.map(sourceChip).join("") + "</ul></div>" +
      "</section></div></div>";

    var outcome = '<div class="outcome" data-outcome>' +
      '<div class="chosen-line"><div><span class="cl-label">당신의 선택</span><p>' + esc(chosen.text) + "</p></div>" +
      '<button type="button" class="rechoose" data-action="rechoose" data-scene="' + scene.id + '">다시 고르기</button></div>' +
      '<div class="outcome-result">' + chosen.result.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + "</div>" +
      (diverges ? '<p class="not-wrong">당신은 틀리지 않았다. 다만 역사는 이렇게 갔다.</p>' : "") +
      panel +
      "</div>";

    return '<article class="scene">' + head + body + outcome + sceneNav(ep, idx, true) + "</article>";
  }

  function epilogueHtml(ep, prog) {
    var container = "";
    var groups = [];
    if (ep.epilogue) groups.push(ep.epilogue);
    if (ep.epilogueBreak) groups.push(ep.epilogueBreak);
    if (ep.epilogueAfter) groups.push(ep.epilogueAfter);
    groups.forEach(function (g, i) {
      if (i > 0) container += '<hr class="epilogue-break">';
      container += g.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
    });
    var closing = (ep.epilogueClosing || []).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");

    var branchHtml = "";
    if (ep.branchEpilogue && conditionMet(ep.branchEpilogue.when, prog)) {
      branchHtml = '<div class="epilogue-branch">' +
        ep.branchEpilogue.lines.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
        '<span class="fn">근거 — 국가기록원 「1·4후퇴」 주제설명</span></div>';
    }

    var chosenList = [];
    ep.scenes.forEach(function (s, i) {
      var c = s.choices.filter(function (x) { return x.id === prog.choices[s.id]; })[0];
      if (c) chosenList.push({ i: i + 1, s: s, c: c });
    });
    var recap = "";
    if (chosenList.length) {
      recap = '<details class="recap"><summary>당신이 고른 ' + chosenList.length + "개의 선택 보기</summary><ol>" +
        chosenList.map(function (x) {
          return '<li><span class="n">' + pad2(x.i) + "</span><span><b>" + esc(x.s.title) + '</b><span class="txt">' + esc(x.c.text) + "</span></span></li>";
        }).join("") + "</ol></details>";
    }

    var epIdx = -1;
    EPISODES.forEach(function (e, i) { if (e.id === ep.id) epIdx = i; });
    var nextEp = EPISODES[epIdx + 1] || null;
    var teaser = nextEp
      ? '<div class="next-teaser"><div><span class="nt-label">다음 편 · ' + esc(nextEp.release) + '</span><p class="nt-text">' + esc(NEXT_LINES[ep.id] || "") + "</p></div>" +
        '<a class="btn small" href="#/ep/' + nextEp.id + '"><span class="nt-title">' + esc(nextEp.title) + '</span> <span class="arrow" aria-hidden="true">→</span></a></div>'
      : '<div class="next-teaser"><div><span class="nt-label">다음 편</span><p class="nt-text">' + esc(NEXT_LINES[ep.id] || "") + "</p></div></div>";

    return '<article class="epilogue">' +
      '<header class="scene-head"><div class="scene-meta"><span class="scene-label">EPILOGUE · 에필로그</span>' +
      '<span class="scene-step">' + ep.ordinal + " / 03</span></div>" +
      '<h1 class="scene-title">그 후</h1></header>' +
      '<div class="epilogue-lines">' + container + "</div>" +
      (closing ? '<div class="epilogue-closing">' + closing + "</div>" : "") +
      (ep.epilogueNote ? '<p class="epilogue-note">' + esc(ep.epilogueNote) + "</p>" : "") +
      branchHtml + recap + teaser +
      '<div class="end-actions">' +
      '<a class="btn primary" href="#/ep/' + ep.id + '/sources">사료 카드 보기 <span class="arrow" aria-hidden="true">→</span></a>' +
      '<a class="btn" href="#/ep/' + ep.id + '/memorials">기념관 안내</a>' +
      '<a class="btn" href="#/ep/' + ep.id + '/share">결과 카드 만들기</a>' +
      "</div></article>";
  }

  function sourceListHtml(keys, more) {
    var items = keys.map(function (k, i) {
      var s = SOURCES[k];
      if (!s) return "";
      return '<li><span class="idx">' + pad2(i + 1) + "</span><div>" +
        '<span class="org">' + esc(s.org) + "</span>" +
        '<a class="title" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + "</a>" +
        '<span class="url">' + esc(s.url) + "</span></div></li>";
    }).join("");
    return '<ol class="source-list' + (more ? " more" : "") + '">' + items + "</ol>";
  }

  function sourcesHtml(ep) {
    var primary = ep.sourceCard.primary || [];
    var more = ep.sourceCard.more || [];
    var notes = (ep.sourceNotes || []).map(function (n) {
      var links = (n.sources || []).map(function (k) {
        var s = SOURCES[k];
        if (!s) return "";
        return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.org) + " · " + esc(s.title) + " ↗</a>";
      }).join("");
      return '<li><h3>' + esc(n.title) + "</h3><p>" + esc(n.body) + "</p>" + (links ? '<div class="n-src">' + links + "</div>" : "") + "</li>";
    }).join("");
    return '<div class="doc-head">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>SOURCE CARD · 사료 카드</span>' +
      '<h1>이 편에서 연 기록</h1>' +
      '<p class="lead">' + esc(ep.title) + " — 날짜·수치·인용의 근거입니다. 기관명을 눌러 원문을 확인할 수 있습니다. 사료가 갈리는 곳은 한쪽을 지우지 않고 함께 적었습니다.</p>" +
      "</div>" +
      '<section class="doc-sheet"><h2 class="doc-sec-title">이 편의 사료<span class="rule" aria-hidden="true"></span></h2>' +
      sourceListHtml(primary, false) +
      (more.length ? '<h2 class="doc-sec-title">함께 참고한 기록<span class="rule" aria-hidden="true"></span></h2>' + sourceListHtml(more, true) : "") +
      "</section>" +
      '<section class="doc-sheet"><h2 class="doc-sec-title">사료 간 차이 · 주의사항<span class="rule" aria-hidden="true"></span></h2>' +
      '<ul class="note-list">' + notes + "</ul>" +
      '<p class="doc-canon">출처 등급 — A: 한국민족문화대백과사전, 국가보훈부 공훈전자사료관, 국가기록원, 국사편찬위원회 / B: 학술논문, 기관 발간물, 당대 신문, 주요 언론 고증 기사 / C: 기념사업회, 지자체 안내, 기념관 전시(분위기·장소 안내에만). 사실은 A를 기준으로 확인하고, 기록이 갈리면 병기했습니다. 장면의 대사는 재구성입니다.</p>' +
      "</section>" +
      '<nav class="scene-nav" aria-label="문서 이동">' +
      '<a class="btn ghost" href="#/ep/' + ep.id + '/epilogue">← 에필로그</a>' +
      '<span class="nav-mid">사료 카드</span>' +
      '<a class="btn primary" href="#/ep/' + ep.id + '/memorials">기념관 안내 <span class="arrow" aria-hidden="true">→</span></a>' +
      "</nav>";
  }

  function memKind(name) {
    if (name.indexOf("묘역") !== -1) return "묘역 · 의열사";
    if (name.indexOf("동상") !== -1) return "동상";
    if (name.indexOf("표석") !== -1) return "표석";
    if (name.indexOf("기념관") !== -1 || name.indexOf("울림관") !== -1) return "기념관";
    return "유적 안내";
  }

  function memorialsHtml(ep) {
    var cards = (ep.memorials || []).map(function (m) {
      var rows = "";
      rows += "<div><dt>주소</dt><dd>" + esc(m.addr) + "</dd></div>";
      rows += "<div><dt>운영</dt><dd>" + esc(m.hours) + "</dd></div>";
      if (m.closed) rows += "<div><dt>휴관</dt><dd>" + esc(m.closed) + "</dd></div>";
      if (m.tel) rows += "<div><dt>문의</dt><dd>" + esc(m.tel) + "</dd></div>";
      if (m.url) rows += '<div><dt>안내</dt><dd><a href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">기관 안내 보기 ↗</a></dd></div>';
      var inscription = "";
      if (m.inscription) {
        inscription = '<div class="mem-inscription"><span class="mi-label">' + esc(m.inscription.label) + "</span>" +
          "<p>“" + esc(m.inscription.text) + "”</p>" +
          (m.inscription.caveat ? '<span class="caveat">' + esc(m.inscription.caveat) + "</span>" : "") + "</div>";
      }
      return '<article class="mem-card">' +
        '<span class="mem-kind">' + esc(memKind(m.name)) + "</span>" +
        "<h2>" + esc(m.name) + "</h2>" +
        '<dl class="mem-facts">' + rows + "</dl>" +
        (m.note ? '<p class="mem-note">' + esc(m.note) + "</p>" : "") +
        inscription +
        "</article>";
    }).join("");
    return '<div class="doc-head">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>MEMORIAL · 기념관 안내</span>' +
      '<h1>걸어가 볼 수 있는 곳</h1>' +
      '<p class="lead">' + esc(ep.title) + "의 기록이 남아 있는 곳입니다. 운영시간·휴관일은 바뀔 수 있으니 방문 전에 꼭 확인하세요.</p>" +
      "</div>" +
      '<div class="mem-list">' + cards + "</div>" +
      '<p class="mem-caution">' + esc(ep.memorialCaution || "방문 전 확인하세요.") + "</p>" +
      '<nav class="scene-nav" aria-label="문서 이동">' +
      '<a class="btn ghost" href="#/ep/' + ep.id + '/sources">← 사료 카드</a>' +
      '<span class="nav-mid">기념관 안내</span>' +
      '<a class="btn primary" href="#/ep/' + ep.id + '/share">결과 카드 만들기 <span class="arrow" aria-hidden="true">→</span></a>' +
      "</nav>";
  }

  function chosenFor(ep, prog) {
    var out = [];
    ep.scenes.forEach(function (s, i) {
      var c = s.choices.filter(function (x) { return x.id === prog.choices[s.id]; })[0];
      if (c) out.push({ i: i + 1, scene: s, choice: c });
    });
    return out;
  }

  function shareHtml(ep, prog) {
    var chosen = chosenFor(ep, prog);
    if (!chosen.length) {
      return '<div class="doc-head"><span class="eyebrow"><i aria-hidden="true"></i>RESULT CARD · 결과 카드</span>' +
        "<h1>아직 고른 선택이 없습니다</h1>" +
        '<p class="lead">장면을 지나며 선택을 남기면, 그 선택과 실제 기록을 담은 1080×1920 결과 카드를 만들 수 있습니다.</p></div>' +
        '<div class="end-actions"><a class="btn primary" href="#/ep/' + ep.id + '/prologue">처음부터 시작하기 <span class="arrow" aria-hidden="true">→</span></a>' +
        '<a class="btn ghost" href="#/ep/' + ep.id + '">← 표지</a></div>';
    }
    return '<div class="doc-head">' +
      '<span class="eyebrow"><i aria-hidden="true"></i>RESULT CARD · 결과 카드</span>' +
      "<h1>나의 선택, 그리고 실제 기록</h1>" +
      '<p class="lead">' + esc(ep.title) + " — 내가 고른 장면들과 그날 실제로 일어난 일을 한 장에 담았습니다. 1080×1920 PNG로 저장할 수 있습니다.</p>" +
      "</div>" +
      '<div class="share-grid">' +
      '<div class="share-canvas-wrap"><canvas id="shareCanvas" width="1080" height="1920" role="img" aria-label="' + esc(ep.title) + ' 결과 카드 미리보기"></canvas></div>' +
      '<div class="share-panel">' +
      "<h2>나의 선택</h2>" +
      '<ol class="share-recap">' + chosen.map(function (x) {
        return '<li><span class="n">' + pad2(x.i) + "</span><span>" + esc(x.choice.text) + "</span></li>";
      }).join("") + "</ol>" +
      '<div class="share-actual"><span class="sa-label">그때, 실제로는</span><p>' + esc(ep.share.actualLine) + "</p>" +
      '<span class="sa-src">— ' + esc(ep.share.actualSource) + "</span></div>" +
      '<div class="share-actions">' +
      '<button type="button" class="btn primary" data-action="save-card">결과 카드 저장 <span class="arrow" aria-hidden="true">↓</span></button>' +
      '<button type="button" class="btn" data-action="copy-text">문구 복사</button>' +
      '<button type="button" class="btn ghost" data-action="restart-ep" data-ep="' + ep.id + '">처음부터 다시 하기</button>' +
      "</div>" +
      '<p class="share-hint"><b>1080×1920 PNG.</b> 카드를 저장해 유튜브 영상 설명란·고정댓글에 남긴 체험 링크와 함께 나눠 보세요.</p>' +
      '<p class="share-status" id="shareStatus" role="status" aria-live="polite"></p>' +
      "</div></div>" +
      '<nav class="scene-nav" aria-label="문서 이동">' +
      '<a class="btn ghost" href="#/ep/' + ep.id + '/memorials">← 기념관 안내</a>' +
      '<span class="nav-mid">결과 카드</span>' +
      '<a class="btn primary" href="#/">삶 시리즈 허브로 <span class="arrow" aria-hidden="true">→</span></a>' +
      "</nav>";
  }

  function readerHtml(ep, step, prog, animateSceneId) {
    var stage;
    if (step === "prologue") stage = prologueHtml(ep);
    else if (/^scene-\d+$/.test(step)) stage = sceneHtml(ep, (+step.split("-")[1]) - 1, prog, animateSceneId);
    else if (step === "epilogue") stage = epilogueHtml(ep, prog);
    else if (step === "sources") stage = sourcesHtml(ep);
    else if (step === "memorials") stage = memorialsHtml(ep);
    else if (step === "share") stage = shareHtml(ep, prog);
    else stage = "";
    return '<div class="view view-read"><div class="wrap reader-wrap">' + progressBarHtml(ep, step) +
      '<div class="reader-grid">' + railHtml(ep, step, prog) +
      '<div class="stage" id="stage">' + stage + "</div></div></div></div>";
  }

  /* ───────────── 결과 카드 (1080×1920 Canvas PNG) ───────────── */

  function setFont(ctx, font) { ctx.font = font; }

  function wrapLines(ctx, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [];
    var line = "";
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var test = line ? line + " " + w : w;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
        continue;
      }
      if (line) { lines.push(line); line = ""; }
      if (ctx.measureText(w).width <= maxWidth) {
        line = w;
      } else {
        var chunk = "";
        var chars = Array.from(w);
        for (var j = 0; j < chars.length; j++) {
          if (ctx.measureText(chunk + chars[j]).width > maxWidth && chunk) {
            lines.push(chunk); chunk = chars[j];
          } else chunk += chars[j];
        }
        line = chunk;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawHLine(ctx, x1, x2, y, color, w) {
    ctx.save();
    ctx.strokeStyle = color || "rgba(201,169,120,0.22)";
    ctx.lineWidth = w || 1;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawShareCard(canvas, ep, chosen) {
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var W = 1080, H = 1920;
    var left = 104, right = W - 104, maxW = right - left;

    /* 배경 */
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0a0a0b";
    ctx.fillRect(0, 0, W, H);
    var g = ctx.createRadialGradient(880, -80, 40, 880, -80, 1000);
    g.addColorStop(0, "rgba(201,169,120,0.17)");
    g.addColorStop(0.55, "rgba(201,169,120,0.05)");
    g.addColorStop(1, "rgba(201,169,120,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    g = ctx.createRadialGradient(60, 1940, 40, 60, 1940, 900);
    g.addColorStop(0, "rgba(201,169,120,0.09)");
    g.addColorStop(1, "rgba(201,169,120,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,0.022)";
    for (var y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 1);

    /* 이중 헤어라인 프레임 + 코너 틱 */
    ctx.strokeStyle = "rgba(201,169,120,0.36)";
    ctx.lineWidth = 2;
    ctx.strokeRect(46, 46, W - 92, H - 92);
    ctx.strokeStyle = "rgba(201,169,120,0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(62, 62, W - 124, H - 124);
    ctx.strokeStyle = "rgba(201,169,120,0.62)";
    ctx.lineWidth = 2;
    function corner(x, y, dx, dy) {
      ctx.beginPath();
      ctx.moveTo(x + dx * 34, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * 34);
      ctx.stroke();
    }
    corner(46, 46, 1, 1); corner(W - 46, 46, -1, 1);
    corner(46, H - 46, 1, -1); corner(W - 46, H - 46, -1, -1);

    /* 상단 메타 */
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.font = "500 25px " + F_SANS;
    ctx.fillStyle = "#928b7c";
    ctx.fillText("EROUN · 삶 시리즈", left, 128);
    ctx.textAlign = "right";
    ctx.fillStyle = "#c9a978";
    ctx.fillText(ep.ordinal + " / 03", right, 128);
    ctx.textAlign = "left";

    /* 큰 ‘삶’ + 제목 */
    var titleGrad = ctx.createLinearGradient(0, 170, 0, 340);
    titleGrad.addColorStop(0, "#f7f1e2");
    titleGrad.addColorStop(0.58, "#d2bc93");
    titleGrad.addColorStop(1, "#9d8255");
    ctx.font = "600 164px " + F_SERIF;
    ctx.fillStyle = titleGrad;
    ctx.fillText("삶", left - 6, 326);

    ctx.font = "400 56px " + F_SANS;
    ctx.fillStyle = "#c9a978";
    ctx.fillText('("' + ep.name + '")', left + 2, 406);

    /* 우상단 원형 씰 */
    ctx.save();
    ctx.strokeStyle = "rgba(201,169,120,0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(right - 74, 268, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(201,169,120,0.14)";
    ctx.beginPath();
    ctx.arc(right - 74, 268, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(201,169,120,0.72)";
    ctx.font = "500 46px " + F_SERIF;
    ctx.textAlign = "center";
    ctx.fillText("삶", right - 74, 285);
    ctx.restore();
    ctx.textAlign = "left";

    ctx.font = "400 25px " + F_SANS;
    ctx.fillStyle = "#928b7c";
    ctx.fillText(dateNumber(ep.date) + " · " + ep.place, left, 466);

    drawHLine(ctx, left, right, 508, "rgba(201,169,120,0.24)", 1);

    /* 하단 고정 영역 (실제 기록 · 푸터) */
    var footerLineY = H - 214;
    drawHLine(ctx, left, right, footerLineY, "rgba(201,169,120,0.22)", 1);

    /* 실제 기록 블록을 아래에서 위로 계산 */
    var actualFont = "500 35px " + F_SERIF;
    ctx.font = actualFont;
    var actualLines = wrapLines(ctx, ep.share.actualLine, maxW);
    var actualLH = 52;
    var actualBlockH = 40 + 16 + actualLines.length * actualLH + 12 + 30;
    var actualBottom = footerLineY - 36;
    var actualTop = actualBottom - actualBlockH;

    /* ‘나의 선택’ 라벨 */
    var choicesLabelY = 590;
    ctx.font = "500 25px " + F_SANS;
    ctx.fillStyle = "#c9a978";
    ctx.fillText("나의 선택", left, choicesLabelY);
    drawHLine(ctx, left + 148, right, choicesLabelY - 8, "rgba(201,169,120,0.2)", 1);

    /* 선택 목록 — 공간에 맞게 폰트 크기 자동 조정 */
    var startY = 652;
    var availH = actualTop - 46 - startY;
    var sizes = [34, 32, 30, 28, 26, 24];
    var chosenFontSize = 34, chosenLH = 48, minGap = 22, layout = null;
    for (var s = 0; s < sizes.length; s++) {
      var fs = sizes[s];
      var lh = Math.round(fs * 1.4);
      var gp = Math.round(fs * 0.62);
      ctx.font = "400 " + fs + "px " + F_SANS;
      var rows = chosen.map(function (c) {
        return wrapLines(ctx, c.choice.text, maxW - 68);
      });
      var total = 0;
      rows.forEach(function (ls) { total += ls.length * lh; });
      total += gp * Math.max(0, chosen.length - 1);
      if (total <= availH || s === sizes.length - 1) {
        chosenFontSize = fs; chosenLH = lh; minGap = gp; layout = rows;
        break;
      }
    }
    /* 남는 세로 공간을 선택지 사이에 고르게 분배 */
    var linesTotal = 0;
    layout.forEach(function (ls) { linesTotal += ls.length * chosenLH; });
    var gap = chosen.length > 1
      ? Math.min(96, Math.max(minGap, Math.floor((availH - linesTotal) / (chosen.length - 1))))
      : minGap;
    ctx.font = "400 " + chosenFontSize + "px " + F_SANS;
    var cy = startY;
    for (var i = 0; i < chosen.length; i++) {
      var item = chosen[i];
      var lines = layout[i];
      ctx.font = "500 " + Math.round(chosenFontSize * 0.62) + "px " + F_SANS;
      ctx.fillStyle = "#8c7452";
      ctx.fillText(pad2(item.i), left, cy);
      ctx.font = "400 " + chosenFontSize + "px " + F_SANS;
      ctx.fillStyle = "#efe8d9";
      for (var l = 0; l < lines.length; l++) {
        ctx.fillText(lines[l], left + 68, cy + l * chosenLH);
      }
      cy += lines.length * chosenLH + gap;
    }

    /* 실제 기록 */
    ctx.font = "500 25px " + F_SANS;
    ctx.fillStyle = "#c9a978";
    ctx.fillText("그때, 실제로는", left, actualTop + 28);
    drawHLine(ctx, left + 198, right, actualTop + 20, "rgba(201,169,120,0.2)", 1);
    ctx.font = actualFont;
    ctx.fillStyle = "#efe8d9";
    for (var a = 0; a < actualLines.length; a++) {
      ctx.fillText(actualLines[a], left, actualTop + 40 + 16 + 34 + a * actualLH);
    }
    ctx.font = "400 22px " + F_SANS;
    ctx.fillStyle = "#928b7c";
    ctx.fillText("— " + ep.share.actualSource, left, actualTop + actualBlockH - 4);

    /* 푸터 */
    var sealTop = H - 170;
    ctx.save();
    ctx.strokeStyle = "#8c7452";
    ctx.lineWidth = 2;
    ctx.strokeRect(left, sealTop, 60, 60);
    ctx.fillStyle = "rgba(201,169,120,0.08)";
    ctx.fillRect(left, sealTop, 60, 60);
    ctx.fillStyle = "#c9a978";
    ctx.font = "600 32px " + F_SERIF;
    ctx.textAlign = "center";
    ctx.fillText("삶", left + 30, sealTop + 42);
    ctx.restore();
    ctx.textAlign = "left";
    ctx.font = "600 26px " + F_SANS;
    ctx.fillStyle = "#efe8d9";
    ctx.fillText("이로운연구소 EROUN", left + 80, sealTop + 28);
    ctx.font = "400 20px " + F_SANS;
    ctx.fillStyle = "#8c7452";
    ctx.fillText("유튜브 설명란·고정댓글에서 체험하기", left + 80, sealTop + 58);

    ctx.textAlign = "right";
    ctx.font = "500 22px " + F_SANS;
    ctx.fillStyle = "#928b7c";
    ctx.fillText("#삶시리즈 #이로운연구소", right, sealTop + 28);
    ctx.font = "400 20px " + F_SANS;
    ctx.fillStyle = "#8c7452";
    ctx.fillText("eroun-lab.github.io/life", right, sealTop + 58);
    ctx.textAlign = "left";
  }

  function paintShareCard() {
    var route = parseHash();
    var ep = byId[route.epId];
    var canvas = document.getElementById("shareCanvas");
    if (!ep || !canvas) return;
    var prog = ensureProg(ep.id);
    var chosen = chosenFor(ep, prog);
    try { drawShareCard(canvas, ep, chosen); } catch (e) {}
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('600 164px "Noto Serif KR"'),
        document.fonts.load('500 35px "Noto Serif KR"'),
        document.fonts.load('400 34px "Noto Sans KR"')
      ]).then(function () { return document.fonts.ready; })
        .then(function () {
          if (document.body.contains(canvas)) {
            try { drawShareCard(canvas, ep, chosen); } catch (e) {}
          }
        })
        .catch(function () {});
    }
  }

  function setShareStatus(msg) {
    var el = document.getElementById("shareStatus");
    if (el) el.textContent = msg;
  }

  function saveShareCard() {
    var canvas = document.getElementById("shareCanvas");
    var route = parseHash();
    var ep = byId[route.epId];
    if (!canvas || !ep) return;
    var filename = "life_series_" + ep.id + "_card.png";
    function done(blob) {
      if (!blob) { setShareStatus("카드를 만들지 못했습니다. 다시 시도해 주세요."); return; }
      try {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setShareStatus("결과 카드를 저장했습니다. (1080×1920 PNG · " + filename + ")");
        Sound.chime();
      } catch (e) {
        setShareStatus("저장에 실패했습니다. 카드를 길게 눌러 저장해 보세요.");
      }
    }
    if (canvas.toBlob) canvas.toBlob(done, "image/png");
    else { setShareStatus("이 브라우저에서는 카드 저장을 지원하지 않습니다."); }
  }

  function buildShareText(ep, prog) {
    var chosen = chosenFor(ep, prog);
    var lines = [ep.title + " — " + dateNumber(ep.date), ""];
    chosen.forEach(function (x) { lines.push("장면 " + x.i + ": " + x.choice.text); });
    lines.push("");
    lines.push("그때, 실제로는 — " + ep.share.actualLine);
    lines.push("(" + ep.share.actualSource + ")");
    lines.push("");
    lines.push("직접 체험하기: " + META.siteUrl + "#/ep/" + ep.id);
    lines.push(META.hashtags.join(" "));
    return lines.join("\n");
  }

  function copyShareText() {
    var route = parseHash();
    var ep = byId[route.epId];
    if (!ep) return;
    var text = buildShareText(ep, ensureProg(ep.id));
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        ta.remove();
        setShareStatus(ok ? "공유 문구를 복사했습니다." : "복사에 실패했습니다. 카드를 저장해 주세요.");
      } catch (e) {
        setShareStatus("복사에 실패했습니다. 카드를 저장해 주세요.");
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        setShareStatus("공유 문구를 복사했습니다.");
      }).catch(fallback);
    } else fallback();
  }

  /* ───────────── 재구성 안내 토스트 ───────────── */

  function showReconToast() {
    if (!reconToast) return;
    reconToast.textContent = META.reconstructionNotice;
    reconToast.classList.add("show");
    if (reconTimer) window.clearTimeout(reconTimer);
    reconTimer = window.setTimeout(function () {
      reconToast.classList.remove("show");
      reconTimer = null;
    }, 5400);
  }
  function hideReconToast() {
    if (!reconToast) return;
    reconToast.classList.remove("show");
    if (reconTimer) { window.clearTimeout(reconTimer); reconTimer = null; }
  }

  /* ───────────── 상태 & 렌더 ───────────── */

  var state = {
    lastKey: null,
    rechoosing: null,
    justChose: null
  };

  function render() {
    lockTimerStop();
    var route = parseHash();

    if (route.view === "hub") {
      document.body.className = "is-hub";
      if (headCrumb) headCrumb.hidden = true;
      document.title = "삶 — 그날, 그 사람의 자리에 서 보는 역사 · 이로운연구소";
      app.innerHTML = hubHtml();
      if (state.lastKey !== "hub") scrollInstantTop();
      state.lastKey = "hub";
      state.rechoosing = null;
      hideReconToast();
      Sound.setScene("room");
      return;
    }

    var ep = byId[route.epId];
    var epClass = "ep-" + ep.ordinal;

    /* 공개일 봉인 — 모든 딥링크(표지·프롤로그·장면·에필로그·사료·기념관·결과)를 가로채 봉인 화면만 보여 준다 */
    if (isLocked(ep)) {
      document.body.className = epClass + " is-sealed";
      if (headCrumb) {
        headCrumb.hidden = false;
        headCrumb.innerHTML = "<b>" + esc(ep.title) + "</b> · 공개 예정";
      }
      document.title = ep.title + " — " + releaseLabel(ep) + " 공개 예정 · 삶";
      app.innerHTML = sealedHtml(ep);
      var sealedKey = "sealed:" + ep.id;
      if (state.lastKey !== sealedKey) scrollInstantTop();
      state.lastKey = sealedKey;
      state.rechoosing = null;
      state.justChose = null;
      hideReconToast();
      Sound.setScene("silence");
      lockTimerStart(ep);
      return;
    }

    if (!route.step) {
      document.body.className = epClass;
      if (headCrumb) {
        headCrumb.hidden = false;
        headCrumb.innerHTML = "<b>" + esc(ep.title) + "</b>";
      }
      document.title = ep.title + " — 삶 · 이로운연구소";
      app.innerHTML = coverHtml(ep);
      state.lastKey = "cover:" + ep.id;
      state.rechoosing = null;
      Sound.setScene("room");
      scrollInstantTop();
      return;
    }

    var steps = stepsFor(ep);
    if (steps.indexOf(route.step) === -1) { go("#/ep/" + ep.id); return; }

    document.body.className = epClass + " is-read";
    var crumb = stepCrumb(ep, route.step);
    if (headCrumb) {
      headCrumb.hidden = false;
      headCrumb.innerHTML = "<b>" + esc(ep.title) + "</b> · " + esc(crumb);
    }
    document.title = ep.title + " · " + crumb + " — 삶 · 이로운연구소";

    var prog = ensureProg(ep.id);
    var stepIdx = steps.indexOf(route.step);
    var dirty = false;
    if (stepIdx > prog.maxStep) { prog.maxStep = stepIdx; dirty = true; }
    var showRecon = false;
    if (route.step === "scene-1" && !prog.seenNotice) {
      prog.seenNotice = true;
      dirty = true;
      showRecon = true;
    }
    if (dirty) saveStore();

    var key = "read:" + ep.id + ":" + route.step;
    var isNewRoute = state.lastKey !== key;
    var animateSceneId = state.justChose;

    app.innerHTML = readerHtml(ep, route.step, prog, animateSceneId);
    state.lastKey = key;

    /* 장면별 소리 */
    var snd = "room";
    var sm = route.step.match(/^scene-(\d+)$/);
    if (sm) {
      var sc = ep.scenes[(+sm[1]) - 1];
      if (sc && sc.sound) snd = sc.sound;
    }
    Sound.setScene(snd);

    if (isNewRoute) scrollInstantTop();
    if (showRecon) showReconToast();
    else if (isNewRoute) hideReconToast();

    if (animateSceneId) {
      state.justChose = null;
      var unfold = app.querySelector(".unfold");
      var outcome = app.querySelector(".outcome");
      window.requestAnimationFrame(function () {
        if (unfold) unfold.classList.add("open");
        window.setTimeout(function () { Sound.chime(); }, 220);
        if (outcome) {
          window.setTimeout(function () {
            try { outcome.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" }); }
            catch (e) { outcome.scrollIntoView(); }
          }, 60);
        }
      });
    }

    if (route.step === "share") paintShareCard();
  }

  /* ───────────── 이벤트 위임 ───────────── */

  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-action]") : null;
    if (!el) return;
    var action = el.getAttribute("data-action");

    if (action === "choice") {
      e.preventDefault();
      var route = parseHash();
      var ep = route.epId ? byId[route.epId] : null;
      if (!ep) return;
      var sceneId = el.getAttribute("data-scene");
      var choiceId = el.getAttribute("data-choice");
      var prog = ensureProg(ep.id);
      prog.choices[sceneId] = choiceId;
      prog.updatedAt = Date.now();
      saveStore();
      state.rechoosing = null;
      state.justChose = sceneId;
      Sound.rustle();
      render();
      return;
    }

    if (action === "rechoose") {
      e.preventDefault();
      state.rechoosing = el.getAttribute("data-scene");
      render();
      var choicesEl = app.querySelector(".choices");
      if (choicesEl) {
        try { choicesEl.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" }); }
        catch (err) { choicesEl.scrollIntoView(); }
      }
      return;
    }

    if (action === "restart-ep") {
      e.preventDefault();
      var epId = el.getAttribute("data-ep");
      if (!byId[epId]) return;
      store.progress[epId] = freshProg();
      saveStore();
      state.rechoosing = null;
      state.justChose = null;
      go("#/ep/" + epId + "/prologue");
      return;
    }

    if (action === "goto-step") {
      e.preventDefault();
      var r2 = parseHash();
      if (!r2.epId) return;
      var step = el.getAttribute("data-step");
      if (!step) return;
      go("#/ep/" + r2.epId + "/" + step);
      return;
    }

    if (action === "save-card") {
      e.preventDefault();
      saveShareCard();
      return;
    }

    if (action === "copy-text") {
      e.preventDefault();
      copyShareText();
      return;
    }
  });

  /* 해시가 바뀌면 렌더 */
  window.addEventListener("hashchange", function () {
    state.rechoosing = null;
    state.justChose = null;
    render();
  });

  /* 시작 */
  updateSoundUI();
  render();

  /* 테스트·디버그용 (읽기 전용 핸들) */
  window.__life = {
    version: META.version,
    render: render,
    state: state,
    data: DATA,
    saveShareCard: saveShareCard,
    isLocked: isLocked,
    daysUntilUnlock: daysUntilUnlock,
    releaseLabel: releaseLabel
  };
})();
