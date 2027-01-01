/* ==========================================================================
   YEORO IT · Voice Studio v0.1
   Consent Lock + 로컬 녹음/업로드 + 파형 분석 + Fish Audio BYOK TTS
   - 서버 없음: 모든 처리는 브라우저 안에서. 키는 선택한 저장소(session/local)에만.
   - Fish Audio 공식 스펙 (2027-01-01 확인):
       POST https://api.fish.audio/v1/tts
         Authorization: Bearer <KEY>, model: s3-pro-free | s3-pro
         JSON 또는 MessagePack 본문 → audio/mpeg
         원샷(references)은 MessagePack 전용: [{ audio: <bytes>, text: <대본> }]
       POST https://api.fish.audio/model  (multipart/form-data)
         type=tts, title, train_mode=fast, visibility=private, voices=@file → 201 { _id, state }
   ========================================================================== */
(function () {
  'use strict';

  // ------------------------------------------------------------------------
  // Constants
  // ------------------------------------------------------------------------
  var API_BASE = 'https://api.fish.audio';

  var MODELS = {
    's3-pro-free': { maxBytes: 65536, pricePerM: 0, maxSeconds: 0 },
    's3-pro': { maxBytes: 262144, pricePerM: 15, maxSeconds: 0 }
  };

  var SENTENCES = [
    '나는 본인의 목소리로만 이 음성 모델을 생성하며, 타인의 목소리를 동의 없이 복제하거나 사용하지 않겠습니다.',
    '오늘은 이 목소리로 첫 문장을 읽습니다. 달빛 아래 고요한 밤, 여로의 문이 천천히 열립니다.',
    '이 녹음은 오직 나의 목소리를 위한 것입니다. 다른 사람의 목소리는 결코 흉내 내지 않겠습니다.',
    '바람은 산등성이를 넘고, 강물은 오래된 이야기를 품은 채 천천히 흘러갑니다.',
    '이 문장은 본인 확인을 위해 지금 이 순간 제 목소리로 직접 읽었으며, 제 동의 하에 테스트합니다.'
  ];

  var EXAMPLES = {
    yeoudal: '아리아리 여우달아, 구름 뒤에 숨어다오. 내 그림자 아홉 갈래, 우리 님이 볼까 하니.',
    greeting: '안녕하세요. 여로 IT, 보이스 스튜디오입니다. 오늘 처음으로 제 목소리로 이 문장을 읽어 봅니다.',
    narration: '달빛 젖은 고갯마루, 흰 꼬리를 감추고서. 사람의 옷 여며 입고, 그대 문 앞 서성였네.'
  };

  var KEY_SESSION = 'yeoro.voice.key.session';
  var KEY_LOCAL = 'yeoro.voice.key.local';
  var CONSENT_STORE = 'yeoro.voice.consent.v1';

  var MAX_FILE_BYTES = 25 * 1024 * 1024;
  var MAX_RECORD_MS = 120000;
  var TARGET_RATE = 44100;
  var REQUEST_TIMEOUT_MS = 180000;

  var DB_NAME = 'yeoro-voice-studio';
  var DB_STORE = 'generations';

  // ------------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function fmtClock(sec) {
    var s = Math.max(0, sec || 0);
    var m = Math.floor(s / 60);
    var rest = s - m * 60;
    var whole = Math.floor(rest);
    var tenths = Math.floor((rest - whole) * 10);
    return String(m).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + tenths;
  }

  function fmtDb(db) {
    if (!isFinite(db)) return '−∞ dBFS';
    var v = db.toFixed(1);
    if (Number(v) === 0) v = '0.0';
    return (db > 0 ? '+' : '') + v.replace('-', '−') + ' dBFS';
  }

  function fmtStamp(d) {
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var toastTimer = null;
  function showToast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  function userError(message) {
    var e = new Error(message);
    e.userMessage = message;
    return e;
  }

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------
  var state = {
    consent: false,
    sentenceIndex: 0,
    clip: null,          // { wavBlob, wavBytes, buckets, durationSec, sourceRate, peakDb, rmsDb, channels, sizeBytes, name, source }
    clipUrl: null,
    apiKey: '',
    keyStorage: 'session',
    model: 's3-pro-free',
    referenceId: '',
    busy: false,
    recording: false,
    result: null,
    history: [],
    memoryHistory: [],   // IndexedDB 불가 시 폴백
    useMemoryHistory: false
  };

  // ------------------------------------------------------------------------
  // DOM refs
  // ------------------------------------------------------------------------
  var el = {};

  function cacheDom() {
    [
      'consentSentence', 'shuffleSentence', 'consentCheck', 'clipGrid', 'dropzone', 'fileInput',
      'pickFileBtn', 'recordBtn', 'recordBtnLabel', 'recTimer', 'clipResult', 'clipSourceTag',
      'clipFileName', 'clipFileSize', 'waveCanvas', 'mDuration', 'mPeak', 'mRms', 'mFormat',
      'mRate', 'clipAudio', 'clipHints', 'clipTranscript', 'clipError', 'apiKey', 'toggleKey',
      'clearKey', 'refId', 'cloneTitle', 'createModelBtn', 'cloneStatus', 'ttsText', 'byteCount',
      'limitInfo', 'costEstimate', 'generateBtn', 'generateBtnLabel', 'generateHint', 'errorBox',
      'resultCard', 'resultBadge', 'resultAudio', 'rMode', 'rModel', 'rLatency', 'rSize',
      'downloadBtn', 'resultFileName', 'clearHistory', 'historyList', 'historyEmpty',
      's1State', 's2State', 's3State', 'toast'
    ].forEach(function (id) { el[id] = document.getElementById(id); });
  }

  // ------------------------------------------------------------------------
  // Consent Lock
  // ------------------------------------------------------------------------
  function pickSentence(initial) {
    var prev = state.sentenceIndex;
    var next = prev;
    var guard = 0;
    do {
      next = Math.floor(Math.random() * SENTENCES.length);
    } while (!initial && next === prev && guard++ < 12);
    state.sentenceIndex = next;
    el.consentSentence.textContent = SENTENCES[next];
  }

  function applyConsentUI() {
    var locked = !state.consent;
    el.clipGrid.classList.toggle('locked', locked);
    el.recordBtn.disabled = locked;
    el.pickFileBtn.disabled = locked;
    el.fileInput.disabled = locked;
    el.dropzone.setAttribute('aria-disabled', String(locked));
  }

  function onConsentChange() {
    state.consent = !!el.consentCheck.checked;
    try { localStorage.setItem(CONSENT_STORE, state.consent ? '1' : '0'); } catch (e) { /* ignore */ }
    if (!state.consent && state.recording) stopRecording();
    applyConsentUI();
    refreshUI();
  }

  // ------------------------------------------------------------------------
  // Audio decode → mono 44.1 kHz WAV
  // ------------------------------------------------------------------------
  function decodeToMono44k(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { reject(userError('이 브라우저는 Web Audio API를 지원하지 않아요.')); return; }
      var ac;
      try { ac = new AC({ sampleRate: TARGET_RATE }); }
      catch (e) { try { ac = new AC(); } catch (e2) { reject(userError('오디오를 해석할 수 없는 환경이에요.')); return; } }

      var settled = false;
      function done(err, val) {
        if (settled) return;
        settled = true;
        try { ac.close(); } catch (e) { /* ignore */ }
        if (err) reject(err); else resolve(val);
      }

      var onDecode = function (buf) {
        try {
          var ch = buf.numberOfChannels;
          var len = buf.length;
          var mono = new Float32Array(len);
          for (var c = 0; c < ch; c++) {
            var data = buf.getChannelData(c);
            for (var i = 0; i < len; i++) mono[i] += data[i] / ch;
          }
          var srcRate = buf.sampleRate;
          var duration = buf.duration;

          if (srcRate === TARGET_RATE) {
            done(null, { samples: mono, sampleRate: srcRate, sourceRate: srcRate, channels: ch, durationSec: duration });
            return;
          }
          var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          if (!OAC) {
            done(null, { samples: mono, sampleRate: srcRate, sourceRate: srcRate, channels: ch, durationSec: duration });
            return;
          }
          // 44.1 kHz 미만이면 업샘플하지 않고 원본 유지 (예: 16 kHz).
          if (srcRate < TARGET_RATE) {
            done(null, { samples: mono, sampleRate: srcRate, sourceRate: srcRate, channels: ch, durationSec: duration });
            return;
          }
          var targetLen = Math.max(1, Math.ceil(duration * TARGET_RATE));
          var oac = new OAC(1, targetLen, TARGET_RATE);
          var srcBuf = oac.createBuffer(1, len, srcRate);
          srcBuf.copyToChannel(mono, 0);
          var node = oac.createBufferSource();
          node.buffer = srcBuf;
          node.connect(oac.destination);
          node.start(0);
          oac.oncomplete = function (ev) {
            var rendered = ev.renderedBuffer;
            done(null, {
              samples: rendered.getChannelData(0),
              sampleRate: TARGET_RATE,
              sourceRate: srcRate,
              channels: ch,
              durationSec: rendered.duration
            });
          };
          oac.onerror = function () { done(userError('오디오 변환에 실패했어요.')); };
          oac.startRendering();
        } catch (e) {
          done(userError('오디오를 해석하지 못했어요. 지원 형식(wav·mp3·m4a·flac·ogg)인지 확인해 주세요.'));
        }
      };

      try {
        // decodeAudioData는 콜백 또는 Promise를 모두 지원 (콜백 우선)
        var p = ac.decodeAudioData(arrayBuffer.slice(0), onDecode, function () {
          done(userError('오디오 파일을 디코딩하지 못했어요. 지원 형식(wav·mp3·m4a·flac·ogg)인지, 파일이 손상되지 않았는지 확인해 주세요.'));
        });
        if (p && typeof p.catch === 'function') {
          p.catch(function () {
            done(userError('오디오 파일을 디코딩하지 못했어요. 지원 형식(wav·mp3·m4a·flac·ogg)인지 확인해 주세요.'));
          });
        }
      } catch (e) {
        done(userError('오디오 파일을 읽지 못했어요.'));
      }
    });
  }

  function sniffWavRate(arrayBuffer) {
    try {
      if (arrayBuffer.byteLength < 28) return 0;
      var dv = new DataView(arrayBuffer);
      if (dv.getUint32(0, false) !== 0x52494646 || dv.getUint32(8, false) !== 0x57415645) return 0; // RIFF / WAVE
      return dv.getUint32(24, true) || 0;
    } catch (e) { return 0; }
  }

  function encodeWavPcm16(samples, sampleRate) {
    var len = samples.length;
    var buffer = new ArrayBuffer(44 + len * 2);
    var view = new DataView(buffer);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF');
    view.setUint32(4, 36 + len * 2, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);        // PCM
    view.setUint16(22, 1, true);        // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, len * 2, true);
    var off = 44;
    for (var i = 0; i < len; i++) {
      var s = samples[i];
      if (s > 1) s = 1; else if (s < -1) s = -1;
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
    return new Uint8Array(buffer);
  }

  function analyzeSamples(samples, bucketCount) {
    var len = samples.length;
    var peak = 0;
    var sumSq = 0;
    var buckets = new Float32Array(bucketCount);
    for (var i = 0; i < len; i++) {
      var v = samples[i];
      var a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sumSq += v * v;
      var bi = Math.floor(i * bucketCount / len);
      if (bi >= bucketCount) bi = bucketCount - 1;
      if (a > buckets[bi]) buckets[bi] = a;
    }
    var maxB = 0;
    for (var j = 0; j < bucketCount; j++) if (buckets[j] > maxB) maxB = buckets[j];
    if (maxB > 0) for (var k = 0; k < bucketCount; k++) buckets[k] /= maxB;
    var rms = len > 0 ? Math.sqrt(sumSq / len) : 0;
    return {
      peak: peak,
      peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
      rms: rms,
      rmsDb: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
      buckets: buckets
    };
  }

  // ------------------------------------------------------------------------
  // Waveform canvas
  // ------------------------------------------------------------------------
  var waveProgress = 0;
  var waveResizeObserver = null;

  function drawWave() {
    var canvas = el.waveCanvas;
    if (!canvas) return;
    var cssW = canvas.clientWidth || 600;
    var cssH = canvas.clientHeight || 104;
    if (cssW <= 0 || cssH <= 0) return;
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    var pxW = Math.round(cssW * dpr);
    var pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // center hairline
    ctx.fillStyle = 'rgba(230, 213, 184, 0.14)';
    ctx.fillRect(0, cssH / 2 - 0.5, cssW, 1);

    var buckets = state.clip && state.clip.buckets;
    if (!buckets || buckets.length === 0) return;

    var bars = Math.max(36, Math.min(150, Math.floor(cssW / 4.2)));
    var gap = cssW / bars;
    var barW = Math.max(1.5, Math.min(4, gap * 0.56));
    var mid = cssH / 2;
    var maxAmp = cssH * 0.43;
    var n = buckets.length;

    for (var i = 0; i < bars; i++) {
      var b0 = Math.floor(i * n / bars);
      var b1 = Math.max(b0 + 1, Math.floor((i + 1) * n / bars));
      var m = 0;
      for (var j = b0; j < b1 && j < n; j++) if (buckets[j] > m) m = buckets[j];
      var amp = Math.max(1.2, m * maxAmp);
      var x = i * gap + (gap - barW) / 2;
      var played = (i + 0.5) / bars <= waveProgress;
      ctx.fillStyle = played ? '#E6D5B8' : 'rgba(120, 153, 184, 0.58)';
      var y = mid - amp;
      var h = amp * 2;
      var r = Math.min(barW / 2, 1.6);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, barW, h, r);
      } else {
        ctx.rect(x, y, barW, h);
      }
      ctx.fill();
    }

    // playhead
    if (waveProgress > 0 && waveProgress <= 1) {
      var px = waveProgress * cssW;
      ctx.fillStyle = 'rgba(230, 213, 184, 0.85)';
      ctx.fillRect(Math.min(cssW - 1, Math.max(0, px - 0.5)), 4, 1, cssH - 8);
    }
  }

  function updateWaveAria() {
    var c = state.clip;
    if (!c) return;
    el.waveCanvas.setAttribute('aria-label',
      '녹음 파형 — 길이 ' + fmtClock(c.durationSec) + ', 피크 ' + fmtDb(c.peakDb) + ', RMS ' + fmtDb(c.rmsDb));
  }

  // ------------------------------------------------------------------------
  // Clip processing
  // ------------------------------------------------------------------------
  function showClipError(msg) {
    el.clipError.textContent = msg;
    el.clipError.classList.remove('hidden');
  }
  function clearClipError() {
    el.clipError.textContent = '';
    el.clipError.classList.add('hidden');
  }

  function extOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }

  var OK_EXT = { wav: 1, mp3: 1, m4a: 1, flac: 1, ogg: 1, opus: 1, aac: 1, webm: 1 };

  function processClip(blob, source, name) {
    clearClipError();
    if (!blob || !blob.size) { showClipError('빈 파일이에요. 다른 오디오 파일을 골라 주세요.'); return Promise.resolve(); }
    if (blob.size > MAX_FILE_BYTES) {
      showClipError('파일이 너무 커요 (' + fmtBytes(blob.size) + '). 최대 25 MB까지 올릴 수 있어요.');
      return Promise.resolve();
    }

    el.clipResult.classList.add('hidden');
    el.clipFileName.textContent = name || 'voice.wav';

    var origRate = 0;
    return blob.arrayBuffer().then(function (ab) {
      origRate = sniffWavRate(ab);
      return decodeToMono44k(ab);
    }).then(function (dec) { dec.originalRate = origRate || dec.sourceRate; return dec; }).then(function (dec) {
      if (!dec.samples || dec.samples.length < 800) {
        throw userError('오디오가 너무 짧아요. 최소 0.1초 이상의 소리가 필요합니다.');
      }
      var analysis = analyzeSamples(dec.samples, 240);
      var wavBytes = encodeWavPcm16(dec.samples, dec.sampleRate);
      var wavBlob = new Blob([wavBytes], { type: 'audio/wav' });

      if (state.clipUrl) { try { URL.revokeObjectURL(state.clipUrl); } catch (e) { /* ignore */ } }
      state.clipUrl = URL.createObjectURL(wavBlob);

      state.clip = {
        wavBlob: wavBlob,
        wavBytes: wavBytes,
        buckets: analysis.buckets,
        durationSec: dec.durationSec,
        sampleRate: dec.sampleRate,
        sourceRate: dec.originalRate || dec.sourceRate,
        channels: dec.channels,
        peakDb: analysis.peakDb,
        peak: analysis.peak,
        rmsDb: analysis.rmsDb,
        sizeBytes: wavBlob.size,
        name: name || 'voice.wav',
        source: source
      };
      waveProgress = 0;
      renderClip();
      refreshUI();
    }).catch(function (err) {
      var msg = (err && err.userMessage) || '오디오를 처리하지 못했어요. 지원 형식(wav·mp3·m4a·flac·ogg)인지 확인해 주세요.';
      showClipError(msg);
    });
  }

  function renderClip() {
    var c = state.clip;
    if (!c) return;
    el.clipResult.classList.remove('hidden');

    el.clipSourceTag.textContent = c.source === 'record' ? '녹음' : '업로드';
    el.clipSourceTag.classList.toggle('upload', c.source !== 'record');
    el.clipFileName.textContent = c.name;
    el.clipFileSize.textContent = fmtBytes(c.sizeBytes);

    el.mDuration.textContent = fmtClock(c.durationSec);
    el.mPeak.textContent = fmtDb(c.peakDb);
    el.mRms.textContent = fmtDb(c.rmsDb);
    el.mFormat.textContent = 'WAV · 모노 16-bit';
    el.mRate.textContent = (c.sampleRate / 1000).toFixed(c.sampleRate % 1000 ? 1 : 0) + ' kHz';

    el.mPeak.classList.toggle('warn', isFinite(c.peakDb) && c.peakDb < -30 && c.peakDb >= -40);
    el.mPeak.classList.toggle('bad', !isFinite(c.peakDb) || c.peakDb < -40 || c.peak >= 0.999);
    el.mDuration.classList.toggle('warn', c.durationSec < 10 || c.durationSec > 300);

    el.clipAudio.src = state.clipUrl;

    // hints
    var hints = [];
    if (!isFinite(c.peakDb) || c.peakDb < -40) {
      hints.push({ bad: true, text: '거의 무음입니다. 마이크 입력이나 파일 볼륨을 확인해 주세요.' });
    } else if (c.peak >= 0.999) {
      hints.push({ bad: true, text: '소리가 가득 차서 찢어질 수 있어요(클리핑). 조금 작게 다시 녹음해 보세요.' });
    } else if (c.peakDb < -30) {
      hints.push({ text: '녹음 레벨이 작아요(피크 −30 dBFS 미만). 마이크에 조금 더 가까이서 녹음하면 품질이 좋아집니다.' });
    }
    if (c.durationSec < 10) {
      hints.push({ text: '10초 미만이에요. 원샷 복제는 10~30초 클립에서 가장 안정적입니다.' });
    }
    if (c.durationSec > 300) {
      hints.push({ bad: true, text: '5분을 넘는 클립은 Fish Audio가 거부합니다(400). 10~30초로 잘라 주세요.' });
    }
    if (c.sourceRate !== c.sampleRate) {
      hints.push({ text: '원본 ' + (c.sourceRate / 1000).toFixed(1) + ' kHz → ' + (c.sampleRate / 1000).toFixed(1) + ' kHz 모노 WAV로 변환해 브라우저 안에만 보관합니다.' });
    }
    if (!hints.length) {
      hints.push({ text: '복제에 알맞은 길이와 레벨입니다. 이제 Step 2에서 키를 연결하세요.' });
    }
    el.clipHints.innerHTML = hints.map(function (h) {
      return '<p class="hint-line' + (h.bad ? ' bad' : '') + '">' + escapeHtml(h.text) + '</p>';
    }).join('');

    updateWaveAria();
    requestAnimationFrame(drawWave);
  }

  function handleFile(file) {
    if (!file) return;
    if (!state.consent) { showClipError('먼저 Consent Lock 동의를 체크해 주세요.'); return; }
    var ext = extOf(file.name);
    var isAudioType = (file.type || '').indexOf('audio/') === 0;
    if (!OK_EXT[ext] && !isAudioType) {
      showClipError('지원하지 않는 파일 형식이에요. wav · mp3 · m4a · flac · ogg 파일을 올려 주세요.');
      return;
    }
    // 새 파일은 대본이 다르므로 비운다.
    el.clipTranscript.value = '';
    processClip(file, 'upload', file.name);
  }

  // ------------------------------------------------------------------------
  // Recording
  // ------------------------------------------------------------------------
  var mediaRecorder = null;
  var recChunks = [];
  var recStream = null;
  var recStartTs = 0;
  var recTimerInt = null;
  var recMaxTimer = null;
  var recSentence = '';

  function setRecTimerText() {
    var ms = Date.now() - recStartTs;
    var s = ms / 1000;
    var m = Math.floor(s / 60);
    var rest = s - m * 60;
    el.recTimer.textContent = String(m).padStart(2, '0') + ':' + rest.toFixed(1).padStart(4, '0');
  }

  function startRecording() {
    if (!state.consent || state.recording) return;
    clearClipError();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      showClipError('이 브라우저는 마이크 녹음을 지원하지 않아요. 파일 업로드를 이용해 주세요.');
      return;
    }
    if (window.isSecureContext === false) {
      showClipError('마이크 녹음은 HTTPS 또는 localhost에서만 됩니다. 파일 업로드를 이용해 주세요.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      recStream = stream;
      recChunks = [];
      recSentence = SENTENCES[state.sentenceIndex];
      var mime = '';
      var candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      for (var i = 0; i < candidates.length; i++) {
        if (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(candidates[i])) { mime = candidates[i]; break; }
      }
      try {
        mediaRecorder = mime ? new window.MediaRecorder(recStream, { mimeType: mime }) : new window.MediaRecorder(recStream);
      } catch (e) {
        mediaRecorder = new window.MediaRecorder(recStream);
      }
      mediaRecorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) recChunks.push(ev.data);
      };
      mediaRecorder.onerror = function () {
        showClipError('녹음 중 오류가 났어요. 다시 시도하거나 파일 업로드를 이용해 주세요.');
        finishRecordingUI();
      };
      mediaRecorder.onstop = function () {
        var type = mediaRecorder.mimeType || mime || 'audio/webm';
        var blob = new Blob(recChunks, { type: type });
        recChunks = [];
        finishRecordingUI();
        if (blob.size < 200) {
          showClipError('녹음이 비어 있어요. 마이크 권한과 입력 장치를 확인해 주세요.');
          return;
        }
        el.clipTranscript.value = recSentence;
        var stamp = fmtStamp(new Date());
        processClip(blob, 'record', '녹음_' + stamp + '.wav').then(function () {
          // 녹음 결과의 대본은 녹음 시작 시점 문장으로 유지
          if (state.clip && state.clip.source === 'record') el.clipTranscript.value = recSentence;
          refreshUI();
        });
      };

      try {
        mediaRecorder.start();
      } catch (e) {
        showClipError('녹음을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
        if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
        return;
      }

      state.recording = true;
      recStartTs = Date.now();
      el.recordBtn.classList.add('recording');
      el.recordBtnLabel.textContent = '녹음 중지';
      el.recTimer.textContent = '00:00.0';
      recTimerInt = setInterval(setRecTimerText, 100);
      recMaxTimer = setTimeout(function () {
        if (state.recording) {
          showToast('최대 2분에 도달해 녹음을 멈췄습니다.');
          stopRecording();
        }
      }, MAX_RECORD_MS);
      refreshUI();
    }).catch(function (err) {
      var name = err && err.name;
      var msg = '마이크를 시작하지 못했어요.';
      if (name === 'NotAllowedError' || name === 'SecurityError') msg = '마이크 권한이 거부됐어요. 주소창의 마이크 권한을 허용하거나 파일 업로드를 이용해 주세요.';
      else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') msg = '마이크 장치를 찾지 못했어요. 파일 업로드를 이용해 주세요.';
      else if (name === 'NotReadableError') msg = '마이크를 다른 앱이 쓰고 있어요. 그 앱을 닫고 다시 시도해 주세요.';
      showClipError(msg);
    });
  }

  function finishRecordingUI() {
    state.recording = false;
    clearInterval(recTimerInt); recTimerInt = null;
    clearTimeout(recMaxTimer); recMaxTimer = null;
    el.recordBtn.classList.remove('recording');
    el.recordBtnLabel.textContent = '마이크로 직접 녹음';
    el.recTimer.textContent = '00:00.0';
    if (recStream) {
      recStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* ignore */ } });
      recStream = null;
    }
    mediaRecorder = null;
    refreshUI();
  }

  function stopRecording() {
    if (!state.recording) return;
    try {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
      else finishRecordingUI();
    } catch (e) {
      finishRecordingUI();
    }
  }

  // ------------------------------------------------------------------------
  // API key management
  // ------------------------------------------------------------------------
  function safeGet(store, key) { try { return store.getItem(key); } catch (e) { return null; } }
  function safeSet(store, key, val) { try { store.setItem(key, val); } catch (e) { /* ignore */ } }
  function safeRemove(store, key) { try { store.removeItem(key); } catch (e) { /* ignore */ } }

  function loadStoredKey() {
    var local = safeGet(window.localStorage, KEY_LOCAL);
    var sess = safeGet(window.sessionStorage, KEY_SESSION);
    if (local) { state.keyStorage = 'local'; return local; }
    if (sess) { state.keyStorage = 'session'; return sess; }
    return '';
  }

  function persistKey() {
    if (state.keyStorage === 'local') {
      safeSet(window.localStorage, KEY_LOCAL, state.apiKey);
      safeRemove(window.sessionStorage, KEY_SESSION);
    } else {
      safeSet(window.sessionStorage, KEY_SESSION, state.apiKey);
      safeRemove(window.localStorage, KEY_LOCAL);
    }
  }

  function onKeyInput() {
    state.apiKey = el.apiKey.value.trim();
    if (state.apiKey) persistKey();
    else { safeRemove(window.sessionStorage, KEY_SESSION); safeRemove(window.localStorage, KEY_LOCAL); }
    refreshUI();
  }

  function onStorageChange(value) {
    state.keyStorage = value === 'local' ? 'local' : 'session';
    if (state.apiKey) persistKey();
  }

  function clearKey() {
    state.apiKey = '';
    el.apiKey.value = '';
    safeRemove(window.sessionStorage, KEY_SESSION);
    safeRemove(window.localStorage, KEY_LOCAL);
    showToast('API 키를 메모리와 저장소에서 즉시 삭제했습니다.');
    refreshUI();
  }

  // ------------------------------------------------------------------------
  // Text meta (bytes / cost)
  // ------------------------------------------------------------------------
  var textEncoder = new TextEncoder();

  function textBytes() {
    return textEncoder.encode(el.ttsText.value).length;
  }

  function updateTextMeta() {
    var bytes = textBytes();
    var model = state.model;
    var lim = MODELS[model];
    el.byteCount.textContent = bytes.toLocaleString() + ' UTF-8 bytes';
    el.limitInfo.textContent = '한도 ' + lim.maxBytes.toLocaleString() + ' bytes';
    el.limitInfo.classList.toggle('over', bytes > lim.maxBytes);
    if (lim.pricePerM === 0) {
      el.costEstimate.textContent = '예상 비용 $0 (무료 테스트 모델)';
    } else {
      var cost = bytes / 1e6 * lim.pricePerM;
      el.costEstimate.textContent = '예상 비용 $' + cost.toFixed(5) + ' ($15 / 1M bytes)';
    }
    refreshUI();
  }

  // ------------------------------------------------------------------------
  // Readiness / step states
  // ------------------------------------------------------------------------
  function setStepState(node, text, kind) {
    node.textContent = text;
    node.classList.remove('on', 'mid');
    if (kind === 'on') node.classList.add('on');
    else if (kind === 'mid') node.classList.add('mid');
  }

  function currentTranscript() {
    return (el.clipTranscript.value || '').trim();
  }

  function evaluateReadiness() {
    var reasons = [];
    if (!state.consent) reasons.push('Consent Lock 동의');
    if (!state.apiKey) reasons.push('API 키');
    var hasRef = state.referenceId.length > 0;
    var hasClip = !!state.clip;
    if (!hasRef && !hasClip) reasons.push('Step 1 클립 또는 Reference Voice ID');
    if (!hasRef && hasClip && !currentTranscript()) reasons.push('클립 대본(원샷용)');
    var bytes = textBytes();
    if (!el.ttsText.value.trim()) reasons.push('읽을 문장');
    if (bytes > MODELS[state.model].maxBytes) reasons.push('텍스트 한도 초과');
    return { ok: reasons.length === 0, reasons: reasons };
  }

  function refreshUI() {
    // Step 1 state
    if (!state.consent) setStepState(el.s1State, '잠김', '');
    else if (!state.clip) setStepState(el.s1State, '동의됨', 'mid');
    else setStepState(el.s1State, '클립 준비', 'on');

    // Step 2 state
    if (!state.apiKey) setStepState(el.s2State, '키 없음', '');
    else if (state.referenceId) setStepState(el.s2State, '키 + 보이스 ID', 'on');
    else setStepState(el.s2State, '키 연결됨', 'on');

    // Model create button
    var canCreate = state.consent && !!state.clip && !!state.apiKey && !state.busy;
    el.createModelBtn.disabled = !canCreate;

    // Step 3 state
    var ready = evaluateReadiness();
    if (state.busy) setStepState(el.s3State, '생성 중', 'mid');
    else if (ready.ok) setStepState(el.s3State, '생성 가능', 'on');
    else setStepState(el.s3State, '대기', '');

    el.generateBtn.disabled = !ready.ok || state.busy;
    el.generateHint.classList.toggle('ready', ready.ok && !state.busy);
    if (state.busy) {
      el.generateHint.textContent = 'Fish Audio로 요청을 보내고 응답을 기다리는 중입니다…';
    } else if (ready.ok) {
      var modeLabel = state.referenceId
        ? 'Reference Voice ID · JSON 요청'
        : '원샷 클립 · MessagePack 요청';
      el.generateHint.textContent = '준비 완료 — ' + modeLabel + ' · ' + state.model + ' · ' + textBytes().toLocaleString() + ' bytes';
    } else {
      el.generateHint.textContent = '필요: ' + ready.reasons.join(' · ');
    }
  }

  // ------------------------------------------------------------------------
  // MessagePack encoder (minimal, spec-compliant subset)
  // Supports: null, bool, int/float64, str, bin, array, map
  // ------------------------------------------------------------------------
  function msgpackEncode(value) {
    var enc = new TextEncoder();
    var parts = [];
    var total = 0;

    function push(u8) { parts.push(u8); total += u8.length; }
    function head() { push(Uint8Array.from(arguments)); }
    function put16(tag, n) { push(Uint8Array.of(tag, (n >>> 8) & 0xff, n & 0xff)); }
    function put32(tag, n) { push(Uint8Array.of(tag, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff)); }

    function write(v) {
      if (v === null || v === undefined) { head(0xc0); return; }
      if (v === true) { head(0xc3); return; }
      if (v === false) { head(0xc2); return; }
      var t = typeof v;

      if (t === 'number') {
        if (Number.isInteger(v) && v >= 0 && v <= 0xffffffff) {
          if (v < 128) { head(v); return; }
          if (v <= 0xff) { head(0xcc, v); return; }
          if (v <= 0xffff) { put16(0xcd, v); return; }
          put32(0xce, v); return;
        }
        var fb = new Uint8Array(9);
        fb[0] = 0xcb;
        new DataView(fb.buffer).setFloat64(1, v, false);
        push(fb);
        return;
      }

      if (t === 'string') {
        var sb = enc.encode(v);
        var sn = sb.length;
        if (sn < 32) head(0xa0 | sn);
        else if (sn <= 0xff) head(0xd9, sn);
        else if (sn <= 0xffff) put16(0xda, sn);
        else put32(0xdb, sn);
        push(sb);
        return;
      }

      if (v instanceof Uint8Array || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
        var bin = v instanceof Uint8Array ? v : new Uint8Array(v.buffer || v, v.byteOffset || 0, v.byteLength);
        var bn = bin.length;
        if (bn <= 0xff) head(0xc4, bn);
        else if (bn <= 0xffff) put16(0xc5, bn);
        else put32(0xc6, bn);
        push(bin);
        return;
      }

      if (Array.isArray(v)) {
        var an = v.length;
        if (an < 16) head(0x90 | an);
        else if (an <= 0xffff) put16(0xdc, an);
        else put32(0xdd, an);
        for (var i = 0; i < an; i++) write(v[i]);
        return;
      }

      if (t === 'object') {
        var keys = Object.keys(v);
        var mn = keys.length;
        if (mn < 16) head(0x80 | mn);
        else if (mn <= 0xffff) put16(0xde, mn);
        else put32(0xdf, mn);
        for (var k = 0; k < mn; k++) { write(keys[k]); write(v[keys[k]]); }
        return;
      }

      throw new Error('msgpack: unsupported type ' + t);
    }

    write(value);
    var out = new Uint8Array(total);
    var off = 0;
    for (var p = 0; p < parts.length; p++) { out.set(parts[p], off); off += parts[p].length; }
    return out;
  }

  // ------------------------------------------------------------------------
  // Fish Audio error mapping
  // ------------------------------------------------------------------------
  function friendlyError(status, message, code) {
    var suffix = message ? ' — ' + message : '';
    if (status === 400) {
      if (/reference audio/i.test(message || '')) return '참조 오디오가 거부됐어요(400). 클립이 5분을 넘거나 비어 있지 않은지, 대본이 실제 내용과 맞는지 확인해 주세요.';
      if (/text length/i.test(message || '')) return '텍스트가 이 모델의 한도를 넘었어요(400). 문장을 나눠서 요청해 주세요.' + suffix;
      return '요청이 거부됐어요(400).' + suffix;
    }
    if (status === 401) return 'API 키가 올바르지 않습니다(401). Fish Audio에서 발급한 키를 다시 확인해 주세요.';
    if (status === 402) return 'API 크레딧이 부족합니다(402). 무료 모델 s3-pro-free로 바꾸거나 Fish Audio API Billing에서 크레딧을 충전해 주세요.';
    if (status === 403) return '이 키에 필요한 권한이 없습니다(403). Scoped 키라면 tts:write(모델 생성은 models:write) 권한을 켜 주세요.' + suffix;
    if (status === 413) return '업로드가 너무 큽니다(413). 클립을 10~30초로 줄여 주세요.';
    if (status === 429) return '요청 한도를 초과했습니다(429). 잠시 후 다시 시도해 주세요.';
    if (status >= 500) return 'Fish Audio 서버 오류(' + status + ')입니다. 잠시 후 다시 시도해 주세요.';
    return '요청 실패(' + status + (code ? ' · ' + code : '') + ')' + suffix;
  }

  function parseErrorBody(res) {
    return res.text().then(function (raw) {
      var message = '';
      try {
        var j = JSON.parse(raw);
        message = j.message || j.detail || j.error || '';
        if (typeof message !== 'string') message = JSON.stringify(message);
      } catch (e) {
        message = raw ? raw.slice(0, 300) : '';
      }
      return { message: message, code: res.headers.get('x-fish-error-code') || '' };
    }).catch(function () { return { message: '', code: '' }; });
  }

  // ------------------------------------------------------------------------
  // Create voice model (POST /model, multipart)
  // ------------------------------------------------------------------------
  function setCloneStatus(text, kind) {
    el.cloneStatus.textContent = text || '';
    el.cloneStatus.classList.remove('err', 'busy');
    if (kind === 'err') el.cloneStatus.classList.add('err');
    else if (kind === 'busy') el.cloneStatus.classList.add('busy');
  }

  function createModel() {
    if (state.busy) return;
    if (!state.consent || !state.clip || !state.apiKey) return;
    state.busy = true;
    refreshUI();
    setCloneStatus('음성 모델을 만드는 중입니다… 클립을 비공개(private) 모델로 업로드합니다.', 'busy');

    var fd = new FormData();
    fd.append('type', 'tts');
    fd.append('title', (el.cloneTitle.value || '').trim() || 'YEORO IT Voice');
    fd.append('train_mode', 'fast');
    fd.append('visibility', 'private');
    fd.append('voices', new File([state.clip.wavBlob], 'voice.wav', { type: 'audio/wav' }));
    var tr = currentTranscript();
    if (tr) fd.append('texts', tr);

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeout = setTimeout(function () { if (controller) controller.abort(); }, REQUEST_TIMEOUT_MS);

    fetch(API_BASE + '/model', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + state.apiKey },
      body: fd,
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) {
        return parseErrorBody(res).then(function (info) {
          throw userError(friendlyError(res.status, info.message, info.code));
        });
      }
      return res.json();
    }).then(function (data) {
      if (!data || !data._id) throw userError('모델 응답에 ID가 없습니다. Fish Audio 문서를 확인해 주세요.');
      state.referenceId = data._id;
      el.refId.value = data._id;
      var st = data.state || 'unknown';
      if (st === 'trained') {
        setCloneStatus('✓ 음성 모델이 생성됐습니다 (state: trained · visibility: private). ID를 채웠어요 — 이제 JSON 요청으로 생성합니다.');
        showToast('음성 모델 생성 완료 — Reference Voice ID가 채워졌습니다.');
      } else {
        setCloneStatus('모델이 생성됐지만 상태가 "' + st + '"입니다. 잠시 뒤 다시 시도하거나 원샷 모드(ID 칸을 비움)를 쓰세요.', 'busy');
      }
    }).catch(function (err) {
      if (err && err.name === 'AbortError') setCloneStatus('시간이 초과됐어요(180초). 네트워크를 확인하고 다시 시도해 주세요.', 'err');
      else if (err && err.userMessage) setCloneStatus(err.userMessage, 'err');
      else setCloneStatus('네트워크 오류로 api.fish.audio에 닿지 못했어요. 연결·방화벽을 확인해 주세요.', 'err');
    }).then(function () {
      clearTimeout(timeout);
      state.busy = false;
      refreshUI();
    });
  }

  // ------------------------------------------------------------------------
  // Generate TTS
  // ------------------------------------------------------------------------
  function showError(msg) {
    el.errorBox.textContent = msg;
    el.errorBox.classList.remove('hidden');
  }
  function clearError() {
    el.errorBox.textContent = '';
    el.errorBox.classList.add('hidden');
  }

  function looksLikeMp3(u8) {
    if (!u8 || u8.length < 3) return false;
    if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) return true; // "ID3"
    if (u8[0] === 0xff && (u8[1] & 0xe0) === 0xe0) return true;           // frame sync
    return false;
  }

  function generate() {
    if (state.busy) return;
    var ready = evaluateReadiness();
    if (!ready.ok) { refreshUI(); return; }
    clearError();

    var text = el.ttsText.value.trim();
    var model = state.model;
    var useRef = state.referenceId.length > 0;
    var headers = {
      Authorization: 'Bearer ' + state.apiKey,
      model: model
    };
    var body;
    var modeLabel;
    try {
      if (useRef) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({ text: text, reference_id: state.referenceId, format: 'mp3' });
        modeLabel = 'Reference Voice ID';
      } else {
        headers['Content-Type'] = 'application/msgpack';
        body = msgpackEncode({
          text: text,
          references: [{ audio: state.clip.wavBytes, text: currentTranscript() }],
          format: 'mp3'
        });
        modeLabel = '원샷 클립';
      }
    } catch (e) {
      showError('요청을 만들지 못했어요: ' + (e && e.message ? e.message : e));
      return;
    }

    state.busy = true;
    el.generateBtnLabel.textContent = '생성 중…';
    el.resultCard.classList.add('hidden');
    refreshUI();

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timedOut = false;
    var timeout = setTimeout(function () { timedOut = true; if (controller) controller.abort(); }, REQUEST_TIMEOUT_MS);
    var started = (window.performance && performance.now) ? performance.now() : Date.now();

    fetch(API_BASE + '/v1/tts', {
      method: 'POST',
      headers: headers,
      body: body,
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) {
        return parseErrorBody(res).then(function (info) {
          throw userError(friendlyError(res.status, info.message, info.code));
        });
      }
      var ct = res.headers.get('content-type') || '';
      return res.blob().then(function (blob) {
        return { blob: blob, contentType: ct };
      });
    }).then(function (out) {
      var blob = out.blob;
      if (!blob || blob.size < 256) throw userError('응답이 비어 있어 재생하지 않았어요. 잠시 후 다시 시도해 주세요.');
      if (out.contentType && out.contentType.indexOf('audio') === -1) {
        throw userError('오디오가 아닌 응답(' + out.contentType + ')을 받았어요. 재생하지 않았습니다.');
      }
      return blob.slice(0, 3).arrayBuffer().then(function (headBuf) {
        if (!looksLikeMp3(new Uint8Array(headBuf))) {
          throw userError('받은 파일이 MP3 오디오가 아니어서 재생하지 않았어요. (서버 오류일 수 있습니다)');
        }
        return blob;
      });
    }).then(function (blob) {
      var elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - started;
      renderResult(blob, {
        modeLabel: modeLabel,
        model: model,
        elapsedMs: elapsed,
        createdAt: Date.now(),
        text: text
      });
      return saveHistoryRecord({
        id: 'gen_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        createdAt: Date.now(),
        text: text,
        model: model,
        modeLabel: modeLabel,
        elapsedMs: elapsed,
        blob: blob,
        bytes: blob.size
      });
    }).catch(function (err) {
      var msg;
      if (timedOut) msg = '시간이 초과됐어요(180초). 네트워크 연결을 확인하고 다시 시도해 주세요.';
      else if (err && err.name === 'AbortError') msg = '요청이 중단됐어요.';
      else if (err && err.userMessage) msg = err.userMessage;
      else msg = '네트워크 오류로 api.fish.audio에 닿지 못했어요. 인터넷 연결이나 광고 차단기·방화벽이 api.fish.audio를 막고 있지 않은지 확인해 주세요.';
      showError(msg);
    }).then(function () {
      clearTimeout(timeout);
      state.busy = false;
      el.generateBtnLabel.textContent = '내 목소리로 생성하기';
      refreshUI();
    });
  }

  function renderResult(blob, meta) {
    var url = URL.createObjectURL(blob);
    if (state.result && state.result.url) { try { URL.revokeObjectURL(state.result.url); } catch (e) { /* ignore */ } }
    var stamp = fmtStamp(new Date(meta.createdAt));
    var filename = 'yeoro_voice_' + stamp + '.mp3';
    state.result = { blob: blob, url: url, filename: filename, meta: meta };

    el.resultBadge.textContent = meta.model;
    el.resultAudio.src = url;
    el.rMode.textContent = meta.modeLabel;
    el.rModel.textContent = meta.model;
    el.rLatency.textContent = (meta.elapsedMs / 1000).toFixed(2) + '초';
    el.rSize.textContent = fmtBytes(blob.size);
    el.downloadBtn.href = url;
    el.downloadBtn.download = filename;
    el.resultFileName.textContent = filename;
    el.resultCard.classList.remove('hidden');
    showToast('생성 완료 — 아래에서 듣고 .mp3로 저장하세요.');
  }

  // ------------------------------------------------------------------------
  // History (IndexedDB with memory fallback)
  // ------------------------------------------------------------------------
  var dbPromise = null;
  var historyUrls = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
      var req;
      try { req = window.indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb open failed')); };
      req.onblocked = function () { reject(new Error('idb blocked')); };
    });
    return dbPromise;
  }

  function dbGetAll() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readonly');
        var store = tx.objectStore(DB_STORE);
        var req = store.getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function dbPut(rec) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function dbDelete(id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function dbClear() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function loadHistory() {
    dbGetAll().then(function (rows) {
      state.useMemoryHistory = false;
      state.history = rows.sort(function (a, b) { return b.createdAt - a.createdAt; });
      renderHistory();
    }).catch(function () {
      state.useMemoryHistory = true;
      state.history = state.memoryHistory.slice();
      renderHistory();
    });
  }

  function saveHistoryRecord(rec) {
    if (state.useMemoryHistory) {
      state.memoryHistory.unshift(rec);
      state.history = state.memoryHistory.slice();
      renderHistory();
      return Promise.resolve();
    }
    return dbPut(rec).then(function () {
      state.history.unshift(rec);
      renderHistory();
    }).catch(function () {
      state.useMemoryHistory = true;
      state.memoryHistory.unshift(rec);
      state.history = state.memoryHistory.slice();
      renderHistory();
    });
  }

  function revokeHistoryUrls() {
    historyUrls.forEach(function (url) { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } });
    historyUrls.clear();
  }

  function renderHistory() {
    revokeHistoryUrls();
    var list = el.historyList;
    list.innerHTML = '';
    var items = state.history;
    el.historyEmpty.classList.toggle('hidden', items.length > 0);
    if (!items.length) return;

    items.forEach(function (rec) {
      var url = URL.createObjectURL(rec.blob);
      historyUrls.set(rec.id, url);
      var li = document.createElement('li');
      li.className = 'history-item';
      var excerpt = rec.text.length > 90 ? rec.text.slice(0, 90) + '…' : rec.text;
      var fn = 'yeoro_voice_' + fmtStamp(new Date(rec.createdAt)) + '.mp3';
      li.innerHTML =
        '<div class="hi-main">' +
          '<p class="hi-text">“' + escapeHtml(excerpt) + '”</p>' +
          '<p class="hi-meta">' + escapeHtml(fmtDate(rec.createdAt)) + ' · ' + escapeHtml(rec.model) + ' · ' +
            escapeHtml(rec.modeLabel) + ' · ' + fmtBytes(rec.bytes) + ' · ' + (rec.elapsedMs / 1000).toFixed(2) + 's</p>' +
          '<audio controls preload="none" src="' + url + '"></audio>' +
        '</div>' +
        '<div class="hi-actions">' +
          '<a class="btn-ghost btn-sm" href="' + url + '" download="' + escapeHtml(fn) + '">저장</a>' +
          '<button type="button" class="btn-danger-ghost btn-sm" data-del="' + escapeHtml(rec.id) + '">삭제</button>' +
        '</div>';
      list.appendChild(li);
    });
  }

  function deleteHistory(id) {
    if (state.useMemoryHistory) {
      state.memoryHistory = state.memoryHistory.filter(function (r) { return r.id !== id; });
      state.history = state.memoryHistory.slice();
      renderHistory();
      showToast('기록 한 건을 삭제했습니다.');
      return;
    }
    dbDelete(id).then(function () {
      state.history = state.history.filter(function (r) { return r.id !== id; });
      renderHistory();
      showToast('기록 한 건을 삭제했습니다.');
    }).catch(function () {
      state.history = state.history.filter(function (r) { return r.id !== id; });
      renderHistory();
    });
  }

  function clearHistory() {
    if (!state.history.length) { showToast('삭제할 기록이 없습니다.'); return; }
    if (state.useMemoryHistory) {
      state.memoryHistory = [];
      state.history = [];
      renderHistory();
      showToast('로컬 기록을 모두 삭제했습니다.');
      return;
    }
    dbClear().then(function () {
      state.history = [];
      renderHistory();
      showToast('로컬 기록을 모두 삭제했습니다.');
    }).catch(function () {
      state.history = [];
      renderHistory();
    });
  }

  // ------------------------------------------------------------------------
  // Event wiring
  // ------------------------------------------------------------------------
  function wireEvents() {
    el.shuffleSentence.addEventListener('click', function () { pickSentence(false); });

    el.consentCheck.addEventListener('change', onConsentChange);

    el.pickFileBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!el.fileInput.disabled) el.fileInput.click();
    });
    el.dropzone.addEventListener('click', function (e) {
      if (e.target === el.fileInput || e.target.closest('button')) return;
      if (!el.fileInput.disabled) el.fileInput.click();
    });
    el.dropzone.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && !el.fileInput.disabled && e.target === el.dropzone) {
        e.preventDefault(); el.fileInput.click();
      }
    });
    el.fileInput.addEventListener('change', function () {
      var f = el.fileInput.files && el.fileInput.files[0];
      handleFile(f);
      el.fileInput.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      el.dropzone.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation();
        if (!el.fileInput.disabled) el.dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      el.dropzone.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation();
        el.dropzone.classList.remove('dragover');
      });
    });
    el.dropzone.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation();
      el.dropzone.classList.remove('dragover');
      if (el.fileInput.disabled) return;
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });

    el.recordBtn.addEventListener('click', function () {
      if (state.recording) stopRecording();
      else startRecording();
    });

    el.clipAudio.addEventListener('timeupdate', function () {
      var dur = el.clipAudio.duration;
      if (isFinite(dur) && dur > 0) {
        waveProgress = Math.min(1, el.clipAudio.currentTime / dur);
        drawWave();
      }
    });
    el.clipAudio.addEventListener('ended', function () { waveProgress = 0; drawWave(); });

    el.clipTranscript.addEventListener('input', refreshUI);

    el.apiKey.addEventListener('input', onKeyInput);
    el.toggleKey.addEventListener('click', function () {
      var showing = el.apiKey.type === 'text';
      el.apiKey.type = showing ? 'password' : 'text';
      el.toggleKey.textContent = showing ? '보기' : '숨기기';
      el.toggleKey.setAttribute('aria-pressed', String(!showing));
    });
    $$('input[name="keyStorage"]').forEach(function (r) {
      r.addEventListener('change', function () { if (r.checked) onStorageChange(r.value); });
    });
    el.clearKey.addEventListener('click', clearKey);

    $$('input[name="model"]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (r.checked) { state.model = r.value; updateTextMeta(); }
      });
    });

    el.refId.addEventListener('input', function () {
      state.referenceId = el.refId.value.trim();
      refreshUI();
    });

    el.createModelBtn.addEventListener('click', createModel);

    el.ttsText.addEventListener('input', updateTextMeta);

    $$('.chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-example');
        if (!EXAMPLES[key]) return;
        el.ttsText.value = EXAMPLES[key];
        updateTextMeta();
        el.ttsText.focus();
      });
    });

    el.generateBtn.addEventListener('click', generate);

    el.historyList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del]');
      if (btn) deleteHistory(btn.getAttribute('data-del'));
    });
    el.clearHistory.addEventListener('click', clearHistory);

    if (typeof ResizeObserver !== 'undefined' && el.waveCanvas) {
      waveResizeObserver = new ResizeObserver(function () { drawWave(); });
      waveResizeObserver.observe(el.waveCanvas);
    } else {
      window.addEventListener('resize', drawWave);
    }
  }

  // ------------------------------------------------------------------------
  // Init
  // ------------------------------------------------------------------------
  function init() {
    cacheDom();

    // consent: 저장된 동의 상태는 복원하지 않는다 (매 세션 새로 동의)
    try { localStorage.removeItem(CONSENT_STORE); } catch (e) { /* ignore */ }
    state.consent = false;
    el.consentCheck.checked = false;

    pickSentence(true);
    applyConsentUI();

    // key
    var stored = loadStoredKey();
    if (stored) {
      state.apiKey = stored.trim();
      el.apiKey.value = state.apiKey;
    }
    $$('input[name="keyStorage"]').forEach(function (r) {
      r.checked = r.value === state.keyStorage;
    });

    state.model = ($('input[name="model"]:checked') || {}).value || 's3-pro-free';

    wireEvents();
    updateTextMeta();
    refreshUI();
    loadHistory();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 디버그·테스트용 최소 노출 (읽기 전용 아님 — 앱 내부 상태 확인용)
  window.__YEORO_VOICE_STUDIO__ = {
    version: '0.1',
    state: state,
    msgpackEncode: msgpackEncode,
    encodeWavPcm16: encodeWavPcm16
  };
})();
