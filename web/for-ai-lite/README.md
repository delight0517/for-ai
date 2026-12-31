# For AI 로컬 기록실

서버와 외부 분석 서비스 없이 동작하는 정적 웹앱입니다. IndexedDB에 기록을 저장하고 검색, 우선순위, 태그, 확인 보관, 만료 정리와 AI 문맥 미리보기·복사를 지원합니다. 만료된 기록은 숨기며 사용자가 삭제를 선택할 때만 제거합니다.

## 실행

```sh
python3 -m http.server 8080 --directory web/for-ai-lite
```

브라우저에서 http://localhost:8080/ 을 여세요. 서비스 워커는 HTTPS 또는 localhost에서 첫 방문 후 오프라인 화면을 제공합니다. 모바일 브라우저의 홈 화면 추가 기능을 사용할 수 있습니다.

## Cloudflare Pages

정적 파일만 게시하면 됩니다. 빌드 명령은 비워 두고 출력 디렉터리를 `web/for-ai-lite`로 설정하세요. 기존 Flutter 웹 배포와 분리한 프로젝트나 별도 경로에 게시하세요. 하위 경로에서도 상대 경로로 동작합니다. 파일 변경 시 서비스 워커의 캐시 버전을 올려 새 버전을 배포하세요.

서버 API, 계정 로그인, 기기 간 자동 동기화는 포함하지 않습니다. JSON 백업을 직접 가져올 수 있습니다. 브라우저 저장소 삭제 시 기록이 사라질 수 있습니다. 기존 Flutter 저장소와 백업 형식은 별개입니다.

## 검사

```sh
node --test web/for-ai-lite/tests/*.test.cjs
node --check web/for-ai-lite/app.js
node --check web/for-ai-lite/sw.js
```
