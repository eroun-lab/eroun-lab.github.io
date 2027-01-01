# YEORO IT · Voice Studio v0.1

> **내 목소리 TTS 스튜디오 — Consent Lock + 녹음/업로드 + Fish Audio BYOK**
> 여로 IT 1호 정적 웹앱 · 서버 0 · 키 저장 0(브라우저에만)
> **라이브: https://eroun-lab.github.io/voice-studio/**

---

## 1. 무엇인가

| 항목 | 내용 |
|---|---|
| 이름 | **YEORO IT · Voice Studio v0.1** |
| 위치 | https://eroun-lab.github.io/voice-studio/ (저장소 `eroun-lab/eroun-lab.github.io`의 `voice-studio/`) |
| 구조 | 순수 정적 3파일 (`index.html` · `styles.css` · `app.js`) — 빌드 도구·프레임워크·서버 없음 |
| 하는 일 | ① 본인 확인 문장 + 동의 체크(**Consent Lock**) ② 마이크 녹음 또는 오디오 파일 업로드 → 브라우저 안에서 파형·길이·피크(dBFS) 실측 ③ **Fish Audio API 키(BYOK)** 로 내 목소리 TTS 생성 → `.mp3` 다운로드 + 로컬 생성 기록 |
| 서버 저장 | **0.** API 키·음성 클립·생성 결과·기록 어디에도 서버로 저장하지 않습니다. 키는 선택한 저장소(`sessionStorage` 또는 `localStorage`)에만, 결과 기록은 브라우저 **IndexedDB**에만 남습니다 |
| 상태 | **v0.1 라이브 공개** — 데스크톱·모바일 검수 완료 |

### 파일

```
voice-studio/
├── index.html     ← 단일 페이지 (Step 1~3 + 푸터)
├── styles.css     ← 다크 옵시디언(#0C0E12) · 앰버(#E6D5B8) · 스틸블루(#7899B8), Noto Serif KR × Pretendard
├── app.js         ← Consent Lock · 녹음/업로드 · 파형/피크 분석 · MessagePack 인코더 · Fish Audio 호출 · IndexedDB 기록
└── README.md      ← 이 문서
```

---

## 2. 30초 사용법

1. **로컬로 열기** — 폴더에서 `python3 -m http.server 8000` 실행 → `http://localhost:8000/`
   (마이크 녹음은 `https://` 또는 `localhost`에서만 동작합니다. GitHub Pages는 https를 자동 제공합니다.)
2. **Step 1 — Consent Lock**: 화면의 본인 확인 문장을 소리 내어 읽으며 **마이크로 직접 녹음**하거나, 이미 가진 클립(`wav`/`mp3`/`m4a`)을 끌어다 놓습니다. 동의 체크 전에는 녹음·업로드·생성이 모두 잠깁니다.
   - 클립은 **브라우저 안에서만** 44.1 kHz 모노 16-bit WAV로 변환되고, 파형 캔버스 · 길이 · 피크/RMS dBFS · 샘플레이트가 실측 표시됩니다.
   - `이 클립에서 말한 문장` 칸은 원샷 복제 시 `references[].text`로 그대로 나갑니다. **녹음한 경우엔 그 순간 화면에 있던 확인 문장이 자동 입력**됩니다. 업로드한 파일은 직접 적어 주세요.
3. **Step 2 — API 연결(BYOK)**:
   - [Fish Audio API 키 페이지](https://fish.audio/app/api-keys)에서 키를 발급해 붙여넣습니다.
   - 저장 방식 선택: **이 탭에서만 유지**(`sessionStorage`, 기본·권장) 또는 **브라우저 localStorage 저장**. **키 즉시 삭제** 버튼으로 메모리+두 저장소에서 한 번에 지웁니다.
   - 모델 선택: `s3-pro-free`(무료 테스트) 또는 `s3-pro`(유료, $15 / 1M UTF-8 bytes).
   - *(선택)* **Reference Voice ID**: 이미 만든 모델 ID가 있으면 넣습니다. 비워 두면 Step 1 클립을 매 요청에 원샷(zero-shot)으로 보냅니다.
   - *(선택)* **이 클립으로 음성 모델 만들기**: `POST /model`로 클립을 **비공개(private)** 모델로 만들어 ID를 자동으로 채워 줍니다.
4. **Step 3 — 생성**: 문장을 쓰거나 예시 칩(「여우달」 한 줄 / 인사말 / 나레이션)을 누르면 UTF-8 바이트 수와 예상 비용이 실시간 표시됩니다. **내 목소리로 생성하기** → 결과 플레이어 · `.mp3` 다운로드 · 로컬 생성 기록(IndexedDB, 건별 삭제 / 전체 삭제).

---

## 3. Fish Audio 공식 API 스펙 — 직접 확인한 사실만

> 2027-01-01 KST, 공식 문서(`docs.fish.audio`), `https://api.fish.audio/openapi.json` 스키마, 실제 `OPTIONS`/`POST` 응답으로 확인. 추측 없음.

### 3-1. TTS — `POST https://api.fish.audio/v1/tts`

| 항목 | 확인된 내용 |
|---|---|
| 인증 | `Authorization: Bearer <KEY>` |
| 모델 선택 | **헤더** `model: s3-pro-free` \| `s3-pro` (기본값 `s3-pro`). 오타 등 알 수 없는 값은 오류 없이 **`s3-pro`로 과금**되므로 철자 주의 |
| 본문 | `application/json` 또는 `application/msgpack` |
| 응답 | `audio/mpeg` (기본 `format: "mp3"`, `wav`/`pcm`/`opus`도 가능) |
| 모델 ID 사용(JSON) | `{ "text": "...", "reference_id": "<voice model id>", "format": "mp3" }` |
| 원샷 복제(MessagePack) | `{ "text": "...", "references": [{ "audio": <원본 바이트>, "text": "<클립의 정확한 대본>" }], "format": "mp3" }` — **`references`는 MessagePack 전용**. JSON에 base64로 넣으면 `400` 거부 |
| `ReferenceAudio` 필드 | `audio`(bytes, WAV/MP3/FLAC, 공식 권장 10~30초, 5분 초과 시 400) · `text`(정확한 대본 — 품질에 중요) 둘 다 **required** |
| 텍스트 한도 | `s3-pro-free`: **65,536 UTF-8 bytes** / 요청 · `s3-pro`: **262,144 bytes** / 요청. 초과 시 `400` |
| 가격 | `s3-pro` **$15.00 / 1M UTF-8 bytes** · `s3-pro-free` **$0** (공정 사용 한도, TTFA/DPA/ZDR 보장 없음). 한국어 등 CJK는 글자당 3 bytes로 계산. `s3-pro-free`는 기본 속도·볼륨만 허용(`latency:"low"`는 `balanced`로 처리) |
| 기타 모델 | `drama-3`($50/M), `s2.1-pro`·`s2-pro`($15/M), `s1`은 2026-12-31 폐기 → 요청 시 `s3-pro`로 처리 |
| 오류 예 | `401 {"status":401,"message":"Invalid Token"}` · `402` 크레딧/한도 부족 · `403` 스코프 부족(`tts:write`) · `429` 레이트 리밋 |

공식 문서: [Text to Speech API](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech) · [Text to Speech Guide](https://docs.fish.audio/features/text-to-speech) · [Voice Cloning](https://docs.fish.audio/features/voice-cloning) · [Quick Start](https://docs.fish.audio/developer-guide/getting-started/quickstart) · [Pricing & Rate Limits](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits)

### 3-2. 음성 모델 생성(선택 기능) — `POST https://api.fish.audio/model`

| 항목 | 확인된 내용 |
|---|---|
| 형식 | `multipart/form-data` (boundary는 브라우저가 자동 설정) |
| 필드 | `type=tts`(required) · `title`(required) · `train_mode=fast`(required, 즉시 사용 가능) · `voices=@file`(required, 최대 20개) · `texts`(선택 — 없으면 서버가 ASR 수행) · `visibility`(기본 `private`, API로 만든 모델은 `public`을 보내도 **private로 저장**) · `enhance_audio_quality`(기본 true) |
| 응답 | `201 { "_id": "...", "state": "trained" \| "created" \| "training" \| "failed", ... }` — `fast`는 대부분 즉시 `trained` |
| 사용 | 응답의 `_id`를 `POST /v1/tts`의 `reference_id`로 그대로 사용 |
| 스코프 | Scoped 키라면 `models:write` + `tts:write` 필요 |

공식 문서: [Create Model](https://docs.fish.audio/api-reference/endpoint/model/create-model) · [API Key Types, Scopes](https://docs.fish.audio/developer-guide/getting-started/api-keys-and-scopes)

### 3-3. 브라우저 직접 호출(CORS) — 실측 결과 **가능**

프록시 서버 없이 브라우저에서 `api.fish.audio`를 직접 부릅니다. 2027-01-01 실제 응답 헤더:

```
요청: OPTIONS https://api.fish.audio/v1/tts
  Origin: https://eroun-lab.github.io
  Access-Control-Request-Method: POST
  Access-Control-Request-Headers: authorization,content-type,model
응답: HTTP/2 204
  access-control-allow-origin: *
  access-control-allow-headers: authorization,content-type,model
  access-control-allow-methods: GET, POST, PUT, PATCH, DELETE, OPTIONS
  access-control-max-age: 86400
```

- 인증 없는 `POST /v1/tts`에도 `access-control-allow-origin: *` 와 `access-control-expose-headers: ... x-fish-error-code ...` 가 붙습니다(401 응답 본문도 JS에서 읽을 수 있음).
- `OPTIONS /model` 및 `POST /model`은 `access-control-allow-origin`에 **요청 Origin을 그대로 반영**하고 `Authorization`·`Content-Type` 헤더를 허용합니다(`allow-credentials: false`).
- 결론: **`/v1/tts`(JSON · MessagePack)와 `/model`(multipart) 모두 브라우저에서 직접 호출 가능.** 이 앱에는 프록시(`proxy.py` 등)나 Cloudflare Worker가 필요 없습니다.
- 단, Fish Audio가 CORS 정책을 바꾸면 네트워크 오류가 날 수 있으며, 그때도 앱은 조용히 실패하지 않고 오류 박스에 원인을 표시합니다.

### 3-4. MessagePack 원샷 요청을 어떻게 보내나

`references[].audio`는 원본 **바이트** 여야 해서 JSON(base64)이 거부됩니다. 외부 라이브러리 없이 `app.js`의 작은 `msgpackEncode()`(map·array·str·bin·float64 지원, 약 80줄)로

```
{ text: <str>, references: [{ audio: <bin: 44.1kHz 모노 16-bit WAV bytes>, text: <str> }], format: "mp3" }
```

를 `Content-Type: application/msgpack`으로 직렬화해 보냅니다. (실제 요청 본문을 Python `msgpack`으로 역직렬화해 키·바이트 길이·`RIFF/WAVE` 헤더까지 검증함 — 6번 표 참고)

---

## 4. 프라이버시 · 보안 설계

| 항목 | 설계 |
|---|---|
| API 키 | 입력한 브라우저에서만 보관. `이 탭에서만 유지`(sessionStorage, 기본) 또는 `localStorage`. **키 즉시 삭제** → 메모리·session·local 모두 제거. 키를 URL·로그·기록에 남기지 않음 |
| 음성 클립 | 업로드/녹음 파일은 메모리에서 Web Audio API로 디코딩 → 44.1 kHz 모노 16-bit WAV로 변환 → **요청 시에만** Fish Audio로 전송. 앱이 별도로 저장하지 않음 (모델을 만들면 Fish Audio **비공개** 모델로 저장됨을 UI에 명시) |
| 파형·길이·피크 | 전부 클라이언트에서 계산 (서버 분석 없음) |
| 생성 기록 | 결과 MP3 Blob + 텍스트 + 메타만 **IndexedDB**(브라우저 로컬)에 저장. 건별 삭제·전체 삭제 제공. IndexedDB를 못 쓰는 환경은 메모리 기록으로 폴백 |
| 동의 | Consent Lock 체크 전에는 녹음·업로드·모델 생성·TTS 생성 모두 비활성. 동의 상태는 저장하지 않음(매 세션 새로 체크) |
| 외부 링크 | `rel="noopener noreferrer"` |
| AI 고지 | Step 3에 "AI 생성 음성 고지" 상시 표시, 결과 카드에 `GENERATED · AI 음성` 라벨 |
| 한계 (솔직히) | Consent Lock은 **본인 동의 체크(명예 시스템)** 이며 신원 증명이 아닙니다. 브라우저 확장 프로그램·악성 스크립트가 페이지에 접근하면 키를 읽을 수 있는 일반 웹앱 수준의 한계가 있습니다. 클립·키는 이 앱 외부(Fish Audio 서버)로 전송됩니다 |

---

## 5. 검증 결과 (2027-01-01, Playwright + Chromium headless)

| # | 검증 | 결과 |
|---|---|---|
| 1 | 데스크톱 1280×900 로드 | **콘솔 에러 0 · pageerror 0** · 가로 오버플로 0 (`scrollWidth 1280 = innerWidth 1280`) · 텍스트 잘림 0 |
| 2 | 모바일 390×844 로드 | **콘솔 에러 0 · pageerror 0** · 가로 오버플로 0 (`scrollWidth 390 = innerWidth 390`) · 텍스트 잘림 0 |
| 3 | 웹폰트 | `Noto Serif KR` · `Pretendard Variable` 실제 로드 확인(`document.fonts`) |
| 4 | `my_voice_sample.wav` 업로드 | 길이 **01:08.9** (68.9107 s) · 피크 **−1.1 dBFS** (−1.12) · RMS **−18.4 dBFS** · 원본 40.0 kHz → **44.1 kHz 모노 16-bit WAV** (6,077,966 bytes / 5.80 MB) · 파형 캔버스 240버킷(최대 1.0, 평균 0.44) 실제 픽셀 28,774개 렌더 · 미리듣기 `blob:` duration 68.91068 s — ffmpeg 실측(68.911 s, −1.08 dBFS)과 일치 |
| 5 | 동의 잠금 | 체크 전 `recordBtn`·`pickFileBtn`·`generateBtn` 모두 disabled, 체크 후 해제 · 단계 배지 `잠김 → 동의됨 → 클립 준비 → 생성 가능` |
| 6 | **실제 api.fish.audio 호출(오류 경로)** | 테스트에 Fish Audio 키를 넣지 않아 **실제 합성(200 오디오 응답)은 미검증**. 대신 유효하지 않은 키로 실제 엔드포인트 3개를 호출해 앱의 요청·오류 처리를 확인:<br>· 원샷 `POST /v1/tts` `Content-Type: application/msgpack`, `model: s3-pro-free`, `Authorization` 헤더 → 본문 6,078,237 bytes를 Python `msgpack`으로 역직렬화: 키 `text`·`references`·`format=mp3`, `references[0]` = `{audio: 6,077,966 bytes, RIFF/WAVE 확인, text}` → 응답 **401** → UI `API 키가 올바르지 않습니다(401)…`<br>· `reference_id` `POST /v1/tts` `Content-Type: application/json`, 본문 `{"text":…,"reference_id":…,"format":"mp3"}` → **401** → 같은 안내<br>· `POST /model` `multipart/form-data` → **401** → `cloneStatus`에 같은 안내 |
| 7 | 성공 UI 경로(모의 응답) | **실제 API 대신 Playwright route로 응답을 가로채** (앱 코드는 실제 API만 호출) 성공 UI 검증: 모델 생성 응답 `_id` 자동 입력 → JSON/원샷 양쪽 결과 카드·`.mp3` 다운로드 링크(`yeoro_voice_YYYYMMDD_HHmmss.mp3`) → IndexedDB 기록 저장·새로고침 후 유지·건별 삭제·전체 삭제 → 키 localStorage 저장·새로고침 유지·즉시 삭제 |
| 8 | 마이크 녹음 경로 | Chromium 가짜 마이크 장치로 `MediaRecorder` → 44.1 kHz 모노 WAV 변환 확인 (1.68 s · 148,220 bytes · 대본이 화면 문장과 일치) |
| 9 | 비용·한도 표시 | 인사말 129 bytes → `s3-pro-free` $0 / `s3-pro` $0.00193 · 모델 전환 시 한도 65,536 ↔ 262,144 실시간 갱신 |

**미검증(정직하게)**: 실제 Fish Audio API 키로 성공하는 TTS 합성 1건(실제 음질·지연·과금), 실제 음성 모델 생성 1건, Fish Audio 측 rate limit 동작. 키를 넣고 처음 한 번 생성해 보면 바로 확인됩니다.

> 참고: 실제 401 응답을 받은 테스트에서 Chromium 네트워크 로그에 `Failed to load resource: ... 401` 3줄이 남는 것은 브라우저의 정상적인 실패 응답 기록이며 앱 JS 에러가 아닙니다. 정상 로드·사용(200 응답)에서는 콘솔 에러 0건입니다. `<audio>`가 `blob:` 메타데이터를 읽는 중 Chromium이 range 요청 하나를 `net::ERR_ABORTED`로 기록하는 것도 미디어 엘리먼트의 정상 동작입니다.

### 사용 시 주의

- **Consent Lock은 명예 시스템**입니다. 체크박스는 신원 인증이 아니므로, **본인 목소리에만** 사용해 주세요. 타인의 목소리를 동의 없이 복제하지 마세요.
- `s3-pro-free`는 테스트·프로토타입용이고 프로덕션에는 `s3-pro`가 권장됩니다(공식 문서).
- 키는 fish.audio → API Keys에서 `Classic` 또는 Scoped(`tts:write`, 모델 생성까지 쓰면 `models:write`)로 발급하고, 키별 USD 지출 한도를 설정해 두는 것이 안전합니다. 키를 공개 저장소·스크린샷에 올리지 마세요.
- 생성 음성의 사용 범위와 AI 표시 요구사항은 Fish Audio 약관을 따릅니다.

---

## 6. GitHub Pages 배포

- 저장소: `eroun-lab/eroun-lab.github.io` (public) — `main` 브랜치 `/ (root)`에서 Pages 빌드
- 이 앱은 `voice-studio/` 폴더에만 있습니다: `https://eroun-lab.github.io/voice-studio/`
- 모든 자산 경로가 상대 경로(`styles.css`, `app.js`)라 하위 경로 배포에서도 그대로 동작합니다.
- Pages가 HTTPS를 제공하므로 마이크 녹음(`getUserMedia`)이 바로 동작합니다.
- 업데이트 후 캐시가 남으면 파일명 해시 또는 `?v=0.1.1` 쿼리를 붙입니다.

---

## 7. 다음 버전(v0.2) 밑그림

- 결과 `.mp3`의 ID3 태그에 AI 생성 표시·모델·시각 각인(로컬에서 가능, 서버 불필요)
- 긴 글 자동 분할(문단 단위로 나눠 `reference_id` 고정 → 이어 붙이기)
- `GET /model?self=true`로 내 음성 모델 목록 불러오기 · `DELETE /model/{id}`로 모델 삭제 UI
- Consent Lock 강화: 확인 문장 해시 + 클립 해시 기록(로컬 동의 영수증), 클립 5분 초과 차단
- 스트리밍/타임스탬프, 한국어 외 UI(en/ja), `s3-pro` 속도 슬라이더(유료 모델 전용)
