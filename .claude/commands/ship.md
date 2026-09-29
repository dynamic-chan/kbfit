---
description: 변경분을 검증하고 브랜치를 만들어 PR을 올린다 (머지는 하지 않는다)
---

현재 변경분을 PR로 올린다. 순서:

1. `git status`로 변경 확인. master에 있으면 `feat/<짧은-설명>` 브랜치를 만든다.
2. `npx tsc --noEmit`, `npx expo lint`, `npm test`를 실행한다. 하나라도 실패하면 고치고 다시 실행한다.
3. 앱 동작이 바뀐 변경이면 에뮬레이터 E2E를 실행한다 (`scripts/e2e.ps1`이 있으면 그것을 사용). 결과와 스크린샷은 `e2e-results/`에 남긴다. 에뮬레이터가 없으면 PR 본문에 "미실행"이라고 명시한다.
4. `qa-reviewer` 서브에이전트로 diff를 리뷰하고, 높음 심각도 지적은 고친다.
5. 논리 단위로 커밋한다 (비밀값, `.env`, 키스토어 제외).
6. `git push -u origin <branch>` 후 `gh pr create`로 PR을 만든다. 본문은 `.github/pull_request_template.md`를 채운다. 실제로 실행한 검증만 체크하고, 하지 않은 것은 체크하지 않는다.
7. PR 링크를 보고한다. **머지는 사용자가 한다.**
