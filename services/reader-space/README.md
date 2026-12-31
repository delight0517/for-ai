# For AI 책방과 소통 광장

기존 기록실의 `reader.html`에서 열리는 책방입니다. 기기 초안은 IndexedDB에 보관합니다. 서버 저장은 로그인 후 직접 선택해야 하며, 공개 책과 광장 글은 누구나 읽을 수 있습니다. 개인 책은 소유자만 읽거나 수정할 수 있습니다. 댓글과 답글은 공개됩니다.

## 로컬 검사

Node.js 22 이상에서 실행합니다.

```sh
node --test services/reader-space/worker.test.mjs
node --check web/for-ai-lite/reader.js
```

테스트는 메모리 SQLite로 권한과 공유 흐름을 검사합니다. 실제 D1 및 브라우저 검증은 배포 환경에서 별도로 수행해야 합니다.

## Cloudflare 설치

기존 Flutter 배포를 덮어쓰지 않는 별도 Worker로 게시합니다. Cloudflare 계정과 Wrangler 로그인이 필요합니다.

```sh
cd services/reader-space
npx wrangler@4 d1 create for-ai-reader
cp wrangler.example.toml wrangler.toml
```

생성된 D1 ID로 `wrangler.toml`의 `REPLACE_WITH_CREATED_D1_ID`를 바꿉니다. 기존 Worker와 이름이 충돌하면 별도 이름을 정하세요. `RATE_SALT`에는 충분히 긴 임의 비밀 값을 설정합니다. 이 값은 IP별 인증 요청 제한에만 사용하며 저장소에 넣지 않습니다.

```sh
npx wrangler@4 d1 migrations apply for-ai-reader --remote
npx wrangler@4 secret put RATE_SALT
npx wrangler@4 deploy
```

배포 URL의 `/reader.html`에서 계정을 만든 뒤 비공개 책, 공개 책, 댓글, 로그아웃과 복구 키 로그인을 각각 확인하세요. 정적 Pages만 배포하면 기기 초안은 작동하지만 공유 API는 작동하지 않습니다. D1과 Worker 사용량에 따른 비용은 Cloudflare 계정에서 확인하세요.

## 운영과 개인정보

- 가입 시 발급되는 256비트 복구 키는 계정 비밀번호와 같은 권한을 가집니다. 서버는 해시만 저장합니다. 키를 잃으면 복구할 수 없습니다. 로그인 쿠키는 Secure, HttpOnly, SameSite=Strict입니다.
- 쓰기 요청은 동일 출처를 요구하며 소유자 조건을 SQL에 적용합니다. API는 캐시하지 않습니다.
- 게시 글 신고는 계정별 한 번 기록하며 서로 다른 계정의 신고 3건이 모이면 숨깁니다. 자동 숨김은 수동 검토를 대체하지 않습니다. 공개 서비스 운영 전 관리자 검토, 계정 악용 대응, 삭제·복구 정책을 마련하세요.
- 계정별 쓰기와 IP별 인증 요청을 시간당 제한합니다. 만료된 `limits` 행은 운영자가 주기적으로 삭제하세요.
- 기기 초안 백업에는 책 본문이 들어갑니다. 공개 저장 전 확인 창에서 공개 범위를 검토하세요.
