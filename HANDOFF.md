# Tab Groups Plus (예전 이름 Vertical Tabs Custom) — current handoff

Updated: 2026-12-16 (Asia/Seoul)

## 새 세션은 여기부터 읽기

이 문서 하나로 지금까지의 상황을 이어받을 수 있게 정리했어요. 아래 "Previous update" 부분은 예전 기록이에요.

### 작업 규칙 (사용자가 정한 것)
- 답변·커밋 메시지·코드 주석·PR 설명은 모두 **한국어**. 사용자는 Git/PR에 익숙하지 않으니 용어를 쉽게 풀어서 설명한다.
- 실제 secondbrain 볼트는 건드리지 않는다. 테스트는 **샌드박스 볼트**에서만 한다.
- 수정은 항상 **PR**로 올리고, 무엇을 왜 바꿨는지 쉽게 설명한다. `npm run build`가 통과한 상태로만 올린다. 사용자가 샌드박스에서 확인하고 승인하면 main에 머지한다.
- 설정 데이터(data.json) 형식을 바꿀 때 기존 설정이 깨지지 않게 한다 (새 키는 기본값을 두고, 없으면 기본값으로 읽기).
- 기능마다 모바일 지원 여부를 밝힌다 (지금까지 새 기능은 모두 데스크톱 전용).
- **Esc에 새 동작을 걸지 않는다** (사용자가 싫어함). 팝업은 취소 버튼·바깥 클릭으로 닫는다.
- 선택지를 물을 때는 짧은 선택 카드/질문으로 묻는다.
- 샌드박스 시험 중 **옵시디언 창을 앞으로 가져오지 않는다** (탭에 커서를 옮기는 기능 실행, CLI 재시작 등). 꼭 필요하면 먼저 묻는다. CDP 명령은 한 번에 약 3~6KB까지만 보내져서, 긴 시험 코드는 나눠 보낸다.
- 테스트 빌드는 `main.js`, `manifest.json`, `styles.css`를 **zip 하나로 묶어서** 준다 (채팅에서 .js 파일은 내려받기가 안 됨). 사용자는 압축을 풀어 샌드박스 볼트의 `.obsidian\plugins\vertical-tabs-custom\`에 덮어쓴다.
- 버전 태그/릴리스는 태그 push로만 만들어진다(`.github/workflows/release.yml`, 초안 생성). 사용자는 릴리스 기준으로 버전을 본다.

### 현재 상태
- main = `0.17.7-custom.36` (릴리스 공개됨, 2026-12-16).
- **이름 바꿈 (PR #15, custom.31, 2026-12-16 사용자 결정):** 원본 Vertical Tabs와 기능이 아주 달라져서 플러그인 이름(`manifest.json`의 `name`)을 **Tab Groups Plus**로, GitHub 저장소 이름을 `obsidian-tab-groups-plus`로 바꿨다(예전 주소는 GitHub가 자동으로 넘겨 줌). README는 원본 안내·영상을 빼고 지금 기능 기준 한국어 안내로 다시 썼다. **플러그인 id `vertical-tabs-custom`과 플러그인 폴더 이름은 그대로**다(설정·단축키·BRAT가 이어지게, 사용자 결정). 명령 팔레트 앞머리도 'Tab Groups Plus:'로 바뀐다. 이 PC의 작업 폴더 원격 주소도 새 주소로 바꿨다. BRAT 등록 주소는 사용자가 원하면 새 이름으로 바꾼다. 2026-12-16 main에 머지(`03e3be4`)하고 `0.17.7-custom.31` 태그와 릴리스를 공개했다.
- **PR #1** (기능 2 '항상 새 탭으로 열기'): 사용자가 샌드박스에서 확인·승인해 2026-12-15에 main에 머지(`ad3bee7`)하고 `0.17.7-custom.20` 태그와 릴리스를 공개했다. 작업 브랜치 `claude/project-thread-mypiaf`는 지우지 않고 남겨 두었다.
- **PR #3** (브랜치 `claude/new-group-direction`, 버전 `0.17.7-custom.21`): 기능 1 '새 그룹 만들기'. 사용자가 샌드박스에서 확인해 2026-12-15에 main에 머지(`dce77c7`)하고 `0.17.7-custom.21` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다.
- **PR #6** (브랜치 `claude/close-last-new-tab`, 버전 `0.17.7-custom.22`): '마지막 새 탭을 닫으면 그룹도 닫기'. 사용자가 샌드박스에서 확인해 2026-12-15에 main에 머지(`12019fb`)하고 `0.17.7-custom.22` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다.
- **PR #7** (브랜치 `claude/web-tab`, 버전 `0.17.7-custom.23`): 기능 3 web tab 1단계. 사용자가 샌드박스에서 확인해 2026-12-15에 main에 머지(`24fb432`)하고 `0.17.7-custom.23` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 2단계(custom.24)는 '새 탭 = 웹 뷰어 기본 페이지', 'web tab 그룹에서 md 열면 가장 최근 문서 그룹에 항상 새 탭'.
- **PR #8** (브랜치 `claude/web-tab-2`, 버전 `0.17.7-custom.24`): 기능 3 web tab 2단계. 사용자가 샌드박스에서 확인해 2026-12-15에 main에 머지(`b12e53e`)하고 `0.17.7-custom.24` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다.
- **PR #9** (브랜치 `claude/web-tab-prune`, 버전 `0.17.7-custom.25`): web tab으로 지정한 그룹을 해제하지 않고 닫으면 그 id가 `webTabGroups`에 남던 문제 수정. 배치를 다 불러온 뒤(layoutReady)와 배치 변경이 1초 멈췄을 때, 본문·팝아웃 창에 없는 그룹 id를 지운다. 사용자가 확인해 2026-12-15에 main에 머지(`86387d0`)하고 `0.17.7-custom.25` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다.
- **PR #10** (브랜치 `claude/tab-bundle`, 버전 `0.17.7-custom.26`): 기능 4 크롬식 탭 묶음 ①단계. 첫 초안(`5e624f0`)은 크롬 조사 뒤 2026-12-15에 같은 브랜치에서 다시 만들었다(`0a8570d`). 다른 세션의 코드 리뷰에서 나온 8개를 모두 고쳤다(`de35bf4`, 리뷰 보고서: 공유 노트 폴더의 `pr10-review.md`). 사용자가 샌드박스에서 시연 체크리스트(아래 아티팩트) 37개 항목을 확인해 2026-12-15에 main에 머지(`80747fa`)하고 `0.17.7-custom.26` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 단축키를 바꿔 쓰는 경우: 묶음 기능은 키가 아니라 옵시디언 명령(`workspace:new-tab`, `workspace:undo-close-pane`)의 동작을 보므로 단축키가 달라도 같다. 자세한 내용은 아래 '남은 기능' 4번과 PR 설명.
- **PR #11** (브랜치 `claude/tab-bundle-drag`, 버전 `0.17.7-custom.27`): 기능 4 크롬식 탭 묶음 ②단계(끌기). 탭을 묶음 탭 사이에 놓으면 들어가고 떨어진 곳에 놓으면 빠짐(묶음 바로 옆이면 남음, 탭 하나 묶음은 탭을 따라감), 이름표를 끌어 묶음 통째로 옮기기(같은 탭 줄·다른 그룹, 다른 묶음 한가운데면 그 뒤로, 접힘 유지). 다른 세션의 코드 리뷰 6개를 모두 고쳤다(`e3640f2`, 리뷰 보고서: 공유 노트 폴더의 `pr11-review.md`). Claude가 샌드박스에서 computer use(실제 마우스)로 본 창·팝아웃 창 끌기를 확인하다가 두 문제를 찾아 고쳤다: 팝아웃 창에서 묶음이 전혀 동작하지 않던 것(`5b72bd4`, 팝아웃 탭 줄의 `getRoot()`가 `floatingSplit`을 돌려줌), 접힌 묶음 앞뒤로 끌 때 세로 줄 높이가 0이라 안 보이던 것(`322ca85`). Esc 취소와 본 창에서 이름표를 다른 그룹 탭 줄로 옮기기는 흉내 낸 마우스 입력의 한계로 CDP로만 확인했다(PR 설명 참고). 2026-12-16 main에 머지(`3a7bcf1`)하고 `0.17.7-custom.27` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 이 PC에서는 작업 폴더 상위의 `vtc-bundle-drag` worktree에서 개발했다.
- **PR #12** (브랜치 `claude/webview-favicon`, 버전 `0.17.7-custom.28`): 웹 뷰어 탭 머리의 사이트 로고 지키기. 로고는 옵시디언 코어 웹 뷰어가 그리는데, 코어의 `WorkspaceLeaf.updateHeader`(탭 고정·고정 해제, 탭 연결, 다른 그룹으로 옮기기·끼워 넣기 때 불림)가 아이콘을 지구본으로 다시 그리고, 웹 뷰어는 로고 주소가 같으면 다시 넣지 않아 새로고침해도 돌아오지 않았다. `updateHeader`를 감싸서 다시 그린 직후 웹 뷰어가 만들어 둔 로고 요소(`view.faviconImgEl`)를 다시 붙인다. 코드: `src/services/WebViewFavicon.ts`. 설정 스위치 없음, 데스크톱 전용(웹 뷰어가 데스크톱에만 있음). 접힌 막대 로고도 탭 머리에서 복사하므로 함께 고쳐진다. 탭 머리의 스피커(소리 재생) 표시는 이 플러그인이 아니라 Media Extended 플러그인이 그리는 것이라 손대지 않았다(사용자 결정, 2026-12-16). 사용자가 샌드박스에서 확인해 2026-12-16 main에 머지(`6e1bada`)하고 `0.17.7-custom.28` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 이 PC에서는 작업 폴더 상위의 `vtc-favicon` worktree에서 개발했다.
- **PR #13** (브랜치 `claude/pause-hidden`, 버전 `0.17.7-custom.29`): 추가 기능 '보이지 않으면 재생 멈추기'(디자인 10쪽). 웹 뷰어 탭의 영상·소리는 ① 그 탭이 든 그룹을 Folding 막대로 접거나(Ctrl+막대 클릭으로 접히는 경우 포함) ② 같은 그룹에서 다른 탭을 골라 가려지면 일시정지한다. 다른 그룹 클릭·창 최소화에서는 계속 재생, 다시 보여도 자동 재생 안 함. 설정 스위치·버튼·알림 없음, 모든 웹 뷰어 탭, 데스크톱 전용. 코드: `src/services/PauseHiddenMedia.ts`. 탭 바꾸기는 `WorkspaceTabs.updateTabDisplay` 앞뒤로 탭 화면(`display:none`)을 비교한다(탭 번호는 앞쪽에 끼워 넣을 때 어긋나서, 리뷰 지적으로 바꿈). 접기는 `FoldingTabGroups.apply()`에서 접힘으로 바뀔 때 `pauseGroupMedia`. 멈추기는 webview의 모든 프레임(`@electron/remote`의 `framesInSubtree`, 다른 사이트 iframe 포함)에서 `video`·`audio`를 `pause()`. 쌓아 보기에서는 멈추지 않음. 사이드바 탭 그룹에서 탭을 바꿔도 멈추고, Shadow DOM 안 영상·Web Audio 소리는 못 멈춘다(리뷰 '참고', 고치지 않음, 리뷰 보고서: 공유 노트 폴더의 `pr13-review.md`). 사용자가 샌드박스에서 팝아웃 창·창 최소화·확인 목록을 확인해 2026-12-16 main에 머지(`2839260`)하고 `0.17.7-custom.29` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 이 PC에서는 작업 폴더 상위의 `vtc-pause-hidden` worktree에서 개발했다.
- **PR #14** (브랜치 `claude/site-commands`, 버전 `0.17.7-custom.30`): 기능 5 '지정 사이트 명령어화'(디자인 11쪽). 설정 '사이트' 칸에 이름+주소를 적으면 명령 '사이트 열기: 이름'이 생기고(기본 단축키 없음), 리본 스위치를 켜면 왼쪽 리본에 사이트 로고(파비콘, 못 받으면 이름 첫 글자)가 놓인다. 웹 뷰어로 열고 web tab 규칙을 따른다(web tab이 없으면 지금 그룹에 새 탭, 보고 있는 탭이 빈 탭이면 그 탭에). 같은 주소가 이미 열려 있으면 그 탭으로 이동(처음 열었을 때 넘어간 주소, 예: naver.com → www.naver.com도 같게 봄, 키 `landing`). 손잡이를 끌어 순서 바꾸기 = 리본 순서. 데이터 `sites`(기본 [], 로고는 data URL로 저장, 100KB까지). 리본은 옵시디언 내부 `leftRibbon`을 쓰므로 구조가 다르면 리본만 건너뛴다. 코드: `src/services/SiteCommands.ts`·`SiteLayout.ts`·`SiteSettings.ts`, `src/styles/SiteCommands.scss`. 데스크톱 전용. 다른 세션의 코드 리뷰 8개를 반영했다(`866ca6e`, 리뷰 보고서: 공유 노트 폴더의 `pr14-review.md`). Claude가 샌드박스에서 CDP와 computer use(실제 설정 창에서 손잡이 끌기)로 확인했다. 단축키를 걸어 눌러 보기, 팝아웃 창, 재시작 뒤 동작은 릴리스 뒤 사용자가 직접 확인했다(2026-12-16). 2026-12-16 main에 머지(`509dfda`)하고 `0.17.7-custom.30` 태그와 릴리스를 공개했다. 작업 브랜치는 지우지 않고 남겨 두었다. 이 PC에서는 작업 폴더 상위의 `vtc-site-commands` 클론에서 개발했다.
- 2026-11-02 커밋(custom.15, `57207da`)에서 원본 기능 대부분을 지웠다. 지금 남은 것은 Folding 탭 그룹, Zen 모드, '오른쪽에 새 그룹과 빈 탭 열기' 명령, 그리고 '항상 새 탭으로 열기'. 원본(oxdc) 업데이트를 그대로 합치기는 사실상 어렵다.
- 모바일: Folding·새 그룹·새 탭 열기는 데스크톱 전용(코드에서 `Platform.isDesktop` 확인). Zen은 양쪽. `manifest.json`의 `isDesktopOnly`는 false.
- README.md는 custom.31에서 지금 기능 기준 한국어 안내로 다시 썼다.
- **예전 이름 정리 (custom.32, 2026-12-16 사용자 결정):** 작성자를 `tlatndms2-droid`로 바꾸고 원작자 후원 버튼(`manifest.json`의 `fundingUrl`, `.github/FUNDING.yml`)과 원본 이슈 양식(`.github/ISSUE_TEMPLATE/`)을 뺐다. 콘솔 경고 앞머리는 `[Tab Groups Plus]`. 원본·옛 파일을 지웠다: `NEWS.md`, `KEYS.txt`, `update-keys.sh`, `version-beta-bump.mjs`(`npm run version:beta`도 뺌), `images/`, `FOLDING_VALIDATION.md`, `Folding_Tab_Group_Planning_Pack.zip`(사용자 기획 원본), `handoff-assets/custom5/`, `NEW_PC_START.md`. PR #16으로 2026-12-16 main에 머지(`19e243e`)하고 `0.17.7-custom.32` 태그와 릴리스를 공개했다. 아티팩트 제목·머리말(디자인 문서, 상황판, 아티팩트 모음, 정리 문서)과 이 PC의 프로젝트 CLAUDE.md도 새 이름으로 바꿨다. 필요하면 지우기 전 커밋 `eb04ef9`에서 되살린다(예: `git show eb04ef9:NEW_PC_START.md`). 플러그인 id·저장 키(`vertical-tabs-custom:...`)·`package.json`의 `name`은 설정이 깨지지 않게 그대로 뒀다.
- **여러 탭 골라 닫기 (PR #17, custom.33, 2026-12-16 사용자 확정, 디자인 12쪽):** 크롬식 탭 묶음의 Ctrl·Shift+클릭으로 탭을 여러 개 고른 채 그중 하나를 우클릭해 '닫기' = 고른 탭 모두 닫기, '다른 탭들 닫기' = 고른 탭만 남기고 같은 탭 줄의 나머지 닫기(크롬과 같음). 고르지 않은 탭을 우클릭하면 고른 것이 풀리고 그 탭만 다룬다. 고정 탭은 닫지 않는다(고른 탭이 모두 고정이면 '닫기'가 꺼짐, 고르지 않은 탭이 모두 고정이면 '다른 탭들 닫기'가 꺼짐). '모두 닫기'·'뒤 탭들 닫기'·고정·새 창으로 이동 등 다른 메뉴, **Ctrl+W와 X 버튼은 그대로 탭 하나**(사용자 결정). 새 메뉴·설정 스위치 없음, 메뉴 글자에 탭 수 없음, 데스크톱 전용. 코드: `TabBundle.retargetCloseItems`·`closeLeaves`(옵시디언 `View.onTabMenu`가 넣은 항목을 i18next 글자 `interface.menu.close`/`close-others`와 section `close`로 찾아 `onClick`만 바꿈, 못 찾으면 콘솔 경고), 계산은 `TabBundleLayout.selectedCloseTargets`(단위 테스트 있음). 탭은 하나씩 `detach()`하므로 마지막 새 탭 닫기 규칙·묶음 정리가 그대로 적용된다. 다른 세션 리뷰(공유 노트 폴더 `pr-multi-close-review.md`): 꼭 고칠 것 없음, 2건 반영. 샌드박스에서 CDP로 표의 다섯 경우·묶음·Folding 확인, 팝아웃 창과 실제 마우스는 확인 못 함. 2026-12-16 main에 머지(`1cd3463`)하고 `0.17.7-custom.33` 태그와 릴리스를 공개했다. 작업 브랜치 `claude/multi-close`는 남겨 두었다(이 PC의 작업 폴더 상위 `vtc-multi-close` 클론에서 개발).
- **크롬식 탭 묶음 ③단계 (PR #18, custom.34, 2026-12-16 사용자 확정, 디자인 10쪽):** '묶음 닫기'나 Folding 막대 '그룹 닫기'로 묶음이 통째로 닫히면 최근 20개 목록(data.json `closedTabBundles`, 기본 [])에 이름·색·탭마다 연 화면을 남긴다. 탭 줄 ∨ 메뉴 '닫은 묶음 ▸'(목록이 비면 숨김, 줄마다 '지우기')과 명령 '닫은 묶음 다시 열기'(목록 창)로 지금 탭 줄 끝에 같은 이름·색으로 다시 연다. 지운 파일 탭은 건너뛰고(없으면 알림), 웹 페이지 탭은 web tab 그룹으로 옮기지 않는다(`WebTab.runPlain`). 이름·색 창의 '묶음 삭제' = 목록에 남기지 않고 닫기(확인 창 없음). 접힌 묶음 이름표에 0.5초 올리면 탭 목록 미리보기, 항목 클릭 = 펼치고 이동. 명령 6개 추가(기본 키 없음): 닫은 묶음 다시 열기, 지금 묶음 접기, 묶음 접기/펼치기…, 새 묶음에 탭 추가, 묶음에서 빼기, 이름·색 창 열기. 목록 창은 Esc 무시, '취소'·바깥 클릭으로 닫음. 코드: `TabBundle.ts`(`rememberBundle`·`reopenClosed`·`addClosedBundlesMenu`·`BundlePreview`·`ChooseBundle`), `TabBundleLayout.ts`(`rememberClosedBundle`·`parseClosedBundles`, 단위 테스트), `FoldingTabGroups.beforeCloseGroups`(마지막 빈 탭 정리 경로는 저장 안 함). 다른 세션 리뷰(공유 노트 폴더 `bundle-stage3-review.md`): 꼭 고칠 것 1건(팝아웃 창 미리보기 타이머) 고침, '고치면 좋은 것' 5건은 PR 설명에 남김(목록 창 '취소'에 초점 두고 Enter, ↑↓ 스크롤, Folding으로 닫은 묶음 + Ctrl+Shift+T 중복, 이름 바꾼 파일, 빈 하위 메뉴). 샌드박스에서 CDP로 확인, 팝아웃 창과 실제 마우스는 확인 못 함. 2026-12-16 main에 머지(`d8d4cc5`)하고 `0.17.7-custom.34` 태그와 릴리스를 공개했다. 작업 브랜치 `claude/bundle-stage3`는 남겨 두었다(이 PC의 작업 폴더 상위 `vtc-bundle-stage3` 클론에서 개발).
- **탭 묶음 ③단계 후속 5건 (PR #19, custom.35, 2026-12-16):** PR #18 리뷰의 '고치면 좋은 것' 5건을 고쳤다. ① 닫은 묶음 목록 창에서 버튼('취소'·'지우기')에 초점이 있으면 Enter는 그 버튼을 누른다. 옵시디언이 창을 열 때 첫 '지우기'에 주는 초점은 풀고(리뷰 꼭 고칠 것: 안 풀면 열자마자 Enter가 첫 줄을 지움), Tab으로 줄의 버튼에 가면 선택 표시도 따라간다(`ChooseBundle.open`·`blurOutside`). ② ↑↓로 옮기면 선택 줄이 보이게 스크롤(`reveal`). ③ 다시 연 묶음의 옛 탭 id를 옵시디언 내부 `workspace.undoHistory`와 `closedLeaves`에서 빼서 Ctrl+Shift+T가 같은 탭을 또 열지 않는다(`forgetUndoOf`, 탭 id는 메모리 WeakMap `closedBundleLeaves`; '묶음 닫기'·Folding '그룹 닫기' 둘 다). ④ `vault.on("rename")`에서 `renameClosedBundlePaths`로 닫은 묶음의 파일 경로를 고쳐 저장(폴더 이름 바꾸기 포함, 단위 테스트). ⑤ ∨ 메뉴 '닫은 묶음 ▸'에서 마지막 줄까지 지우면 하위 메뉴를 닫고 줄을 감춘다. 다른 세션 리뷰(공유 노트 폴더 `local_dea10aab-…\bundle3-fixes-review.md`)의 '고치면 좋은 것'으로 남긴 것: Ctrl+Shift+T로 몇 탭을 먼저 되살린 뒤 목록에서 다시 열면 같은 탭이 둘이 될 수 있음(반대 순서, custom.34부터), 플러그인만 끄고 켜면 ③ 처리가 빠짐(WeakMap이 비어서). 샌드박스에서 5건 모두 재현→수정→재현 사라짐을 CDP로 확인(①은 CDP 실제 키 입력). 팝아웃 창·실제 마우스·실제 작은 화면·재시작 뒤는 확인 못 함. 2026-12-16 main에 머지(`b2ed78b`)하고 `0.17.7-custom.35` 태그와 릴리스를 공개했다. 작업 브랜치 `claude/bundle3-fixes`는 남겨 두었다(`vtc-bundle-stage3` 클론에서 개발).
- **캔버스 링크 클릭 시 보던 탭이 바뀌던 버그 (PR #20, custom.36, 2026-12-16 사용자 제보):** 캔버스 링크 카드(또는 노트의 웹 링크)를 누르면 web tab 그룹에는 잘 열리지만, 원래 그룹에서 보던 탭이 뒤로 가고 옆 탭이 앞으로 나왔다. 원인: 옵시디언 `openUrl`이 `getLeaf("tab")`으로 지금 그룹에 새 탭을 만들어 **선택**하고, `WebTab.redirect`가 그 탭을 web tab 그룹으로 옮기며 닫기만 해서 닫힌 자리의 옆 탭이 선택된 채 남았다. 고침: `getLeaf` 패치에서 새 탭마다 그 그룹에서 보이던 탭을 기억하고(`freshLeaves`를 WeakMap으로), 새 탭을 닫을 때 그 탭이 보이고 있었으면 원래 탭을 다시 선택한다(`WebTab.discard`, 규칙은 `src/services/FreshLeafLayout.ts`의 `tabToReshow`, 테스트 `tests/fresh-leaf-layout.test.mjs`). `moveToDocument`(web tab 그룹에서 md 열기)도 같다. 샌드박스에서 custom.35/36을 바꿔 넣어 재현·해결을 비교 확인했다(링크 클릭은 같은 경로 `window.open → handleOpenUrl`로 시험, 실제 마우스 클릭은 안 함). 리뷰(공유 노트 `canvas-link-fix-review.md`)의 '고치면 좋은 것' 3건은 남겨 두었다: ① 다른 플러그인이 새 탭을 먼저 활성 탭으로 만든 경우 활성 탭은 되돌리지 않음 ② web tab 그룹이 있으면 모든 새 탭에 붙는 '새로 만든 탭' 표시가 웹 페이지가 아닌 파일이 열려도 지워지지 않음(custom.35부터 있던 문제, 나중에 그 탭에서 웹 페이지를 열면 그 탭이 닫힘) ③ 테스트는 순수 함수만. 2026-12-16 main에 머지(`7a19a9c`)하고 `0.17.7-custom.36` 태그와 릴리스를 공개했다. 작업 브랜치 `claude/canvas-link-fix`는 지우지 않고 남겨 두었다.

### 기능 2 '항상 새 탭으로 열기' (PR #1) 구조
- 코드: `src/services/AlwaysNewTab.ts`, 스타일 `src/styles/AlwaysNewTab.scss`, 설정 키 `alwaysOpenInNewTab`(기본 false, 설정 화면 '탭 열기' 구역).
- 화면마다 고치지 않고 옵시디언이 파일을 여는 공통 통로를 바꿨다: `WorkspaceLeaf.canNavigate`, `Workspace.getLeaf`, `WorkspaceLeaf.openFile`, `Workspace.openLinkText`, `WorkspaceLeaf.setEphemeralState`.
- 그냥 클릭 = 지금 그룹에 새 탭. 이미 다른 탭에 열린 문서면 그 탭으로 이동(스크롤 위치·강조 전달). 지금 보고 있는 문서 안의 제목 링크는 새 탭 없이 이동.
- 여는 곳을 직접 고르면(Ctrl+클릭, '오른쪽에 열기' 등) 옵시디언 기본 동작 그대로다. 이미 열린 문서도 하나 더 연다.
- **Alt+W/A/S/D를 누른 채 클릭** = 위/왼쪽/아래/오른쪽에 새 그룹을 만들어 연다 (이미 열린 문서도 하나 더). 두 키면 먼저 누른 키. 키를 누르는 동안 마우스 옆에 방향 안내 표시. 키는 `event.code`로 읽어 한글 입력 상태에서도 동작.
- 처음에는 Shift+W/A/S/D였지만 대문자·쌍자음 입력과 겹쳐서 2026-12-14에 Alt로 바꿨다. 마우스가 링크·파일 위에 있을 때만 같은 키의 다른 단축키보다 먼저 쓴다 (예: 맞춤법 검사 Alt+S).
- 캔버스의 파일 이름은 옵시디언 기본이 더블클릭으로 열기다. 방향 키를 누른 채 더블클릭해도 그 방향에 열린다.
- 캔버스 카드(파일 카드·글 카드)를 **편집하는 중**에는 편집 칸이 iframe(안쪽 창)이라 그 안의 마우스가 바깥 문서에 오지 않는다. 마우스가 iframe에 들어오면(`pointerover`) 그 문서에도 같은 마우스 처리를 붙이고, 힌트 좌표는 캔버스 확대·축소를 반영해 바깥 창 좌표로 바꾼다. 키는 옵시디언이 바깥 창으로 넘겨줘서 따로 붙이지 않았다. (2026-12-15 사용자 제보로 수정)
- 방향 키를 누른 동안의 Alt+클릭은 '그냥 클릭'으로 바꿔 전달한다. 원래 click은 반드시 `preventDefault` 해야 한다 (안 막으면 Chromium이 링크 다운로드 창을 띄운다).
- 2026-12-14에 샌드박스에서 CDP로 검증함. 실제 키보드로 더 볼 것은 PR #1 설명의 확인 목록 참고.

### 남은 기능 (모두 데스크톱 전용, 기획 확정)
1. (완료: **새 그룹 만들기**, PR #3, custom.21) 접힌 막대 우클릭 메뉴의 '오른쪽에 새 그룹 만들기'를 설정 스위치 없이 '새 그룹 만들기'로 바꿨다(사용자 결정). 그냥 클릭 = 지금 그룹에 빈 탭, Alt+W/A/S/D 누른 채 클릭 = 그 방향 새 그룹. 메뉴 항목 옆 표시가 '지금 그룹에' ↔ '↑ 위에' 등으로 바뀐다. 메뉴 없이 **접힌 막대 위에서 Alt+W/A/S/D를 누른 채 막대를 클릭**해도 그 방향에 새 그룹이 생긴다(사용자 제안, 12-15). 이때 안내는 '↑ 위에 새 그룹 만들기'이고, '항상 새 탭으로 열기' 안내는 막대 위에서 숨긴다. 메뉴는 남겨 둔다(사용자 결정). 막대 키 처리: `BarDirectionKeys`. 명령 4개 '새 그룹 만들기: 위/아래/왼쪽/오른쪽' (오른쪽은 예전 id `new-group-right` 유지). 코드: `src/services/NewGroup.ts`, `src/styles/NewGroup.scss`. 메뉴는 Folding 모드의 막대에만 있다(다른 메뉴에 넣을지는 미정).
- (완료: **마지막 새 탭을 닫으면 그룹도 닫기**, PR #6, custom.22) Folding 모드에서 그룹에 '새 탭'(view type `empty`) 하나만 남았을 때 그 탭을 닫으면 막대 우클릭 '그룹 닫기'(`closeGroups`)처럼 그룹과 막대도 닫는다. X 버튼과 Ctrl+W 모두 같다(사용자 결정), 설정 스위치 없음(사용자 결정). 문서가 있는 마지막 탭은 지금처럼 '새 탭'으로 바뀌고 그룹이 남는다. 같은 창(루트)에 그룹이 하나뿐이면 닫지 않는다. 코드: `FoldingTabGroups.closeGroupWithLastNewTab` (탭 닫기 `WorkspaceLeaf.detach` 가로채기 안). 창에 그룹이 하나뿐인 경우와 팝아웃 창은 샌드박스에서 확인하지 못했다.
2. (완료: 항상 새 탭으로 열기)
3. (완료: **web tab**, 1단계 PR #7 custom.23, 2단계 PR #8 custom.24) 설정 'web tab 사용'(키 `webTabEnabled`, 기본 false)과 지정한 그룹 id 목록(`webTabGroups`, 기본 [])을 data.json에 둔다. 지정은 접힌 막대 우클릭 메뉴와 탭 줄 ∨ 메뉴 두 곳(사용자 결정, 설정이 켜져 있을 때만 보임). 지정한 그룹 탭 줄 오른쪽에 아이콘과 'web tab · 그룹 이름'(이름 없으면 'web tab'). 접힌 막대에도 아이콘과 'web tab ·'을 붙이고 막대 색을 다르게 한다(사용자 요청). 색은 설정 'web tab 막대 색'(키 `webTabColor`, 기본 빈 값 = 테마 강조색, 되돌리기 버튼 있음). 웹 뷰어 열기(`WorkspaceLeaf.setViewState`의 webviewer)를 가로채 web tab 그룹에 연다. 이미 web tab 그룹 안에서 열면 그대로. 여러 개면 '어느 web tab에서 열까요?' 팝업(↑↓·Enter·취소·바깥 클릭, Esc는 아무 동작 없음, X 버튼 숨김). 열려고 새로 만든 탭은 닫는다. 코드: `src/services/WebTab.ts`, `src/styles/WebTab.scss`. 2단계(custom.24): web tab 그룹에 처음 끼워 넣는 탭('+', Ctrl+T, 새 그룹 만들기)은 웹 뷰어 기본 페이지(코어 웹 뷰어 `localOptions.homepage`, 없으면 about:blank)로 연다. 옮겨 온 탭과 파일을 열려고 만든 탭은 제외(`WorkspaceTabs.insertChild` 가로채기). web tab 그룹에서 파일(md 등)을 열면 가장 최근 문서 그룹에 새 탭으로, 문서 그룹이 없으면 오른쪽에 새 그룹을 만들어 연다. 보던 웹페이지는 남기고, 열려고 만든 탭만 닫는다.
   - 원래 기획: **web tab**: 그룹 우클릭 메뉴로 지정(여러 개 가능), 전용 아이콘(탭 윤곽+지구본). 웹 뷰어는 web tab에 모여 열림, 여러 개면 팝업으로 선택(Esc 안 씀, 취소 버튼·바깥 클릭). 새 탭 = 코어 웹 뷰어 기본 페이지. md 파일은 가장 최근 쓴 문서 그룹에.
4. **크롬식 탭 그룹(묶음)**: Windows 크롬 UX 그대로. 설정 스위치 없음, 데이터 `tabBundles`, 데스크톱 전용.
   - ①단계(custom.26, PR #10, 브랜치 `claude/tab-bundle`)는 2026-12-15에 아래 결정대로 다시 만들었다(여러 탭 고르기, 크롬식 메뉴·한 창, 색 규칙, 접을 때 건너뛰기, 새 탭 위치, 명령 2개, 버그 2개). 2026-12-15 머지·릴리스(custom.26). ②단계(끌기)는 PR #11로 2026-12-16 머지·릴리스(custom.27). ③단계(닫은 묶음 다시 열기·삭제, 미리보기, 명령)는 PR #18로 2026-12-16 머지·릴리스(custom.34)해서 기능 4는 끝났다. 처음 초안은 디자인 8쪽만 보고 만들어 크롬의 여러 탭 고르기 등을 놓쳐서, 2026-12-15 크롬 동작을 다시 조사(크롬 도움말·Chromium 코드·사용자 녹화)하고 디자인 8쪽을 다시 쓰고 9쪽을 보탰다. 조사 보고서·비교표(크롬 동작 32개 비교, 출처 포함): 이 PC의 `C:\Users\tlatn\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_1a7fc72f-e822-475d-bd85-109654fa7017\chrome-tab-groups-research.md` (Claude 세션끼리 쓰는 노트 폴더라 다른 PC에는 없다. 결정 내용은 이 문서와 디자인 8·9쪽에 다 옮겨 두었다).
   - 사용자 결정(12-15): 이름표 우클릭 = 이름·색·버튼 한 창 / 묶인 탭에서 연 링크·파일 = 같은 묶음 안 / 묶인 탭에서 Ctrl+T = 탭 줄 맨 끝(묶음 없음) / 닫은 묶음 다시 열기 = 나중 단계 / '새 창으로 이동' = 뺌 / 단축키 = 명령만, 기본 키 없음 / 이름표 미리보기 = 나중 단계.
   - 색: 크롬 순서 파랑·보라·분홍·빨강·주황·노랑·초록·청록·회색, 새 묶음 색 = 이 순서에서 가장 적게 쓴 첫 색(Chromium `GetNextColor`). ①초안은 회색부터라 고쳐야 함.
   - 단계: ① 다시 정리(버그 2개 + Ctrl·Shift 여러 탭 고르기 + 크롬식 메뉴·한 창 + 색 규칙 + 새 탭 위치 + 명령 2개) → ② 끌기(넣기·빼기·이름표로 통째 옮기기, ①초안의 '떼면 다시 모으기'는 크롬과 반대라 바꿈) → ③ 닫은 묶음 다시 열기·삭제, 미리보기, 키보드 명령.
   - ①초안에서 찾은 버그: 이름표에 `-webkit-app-region: no-drag`가 없어 실제 마우스 클릭·우클릭이 안 됨 / 보고 있는 묶인 탭의 색 줄이 옵시디언 스타일에 덮임.
   - 사용자 결정(12-15 추가): 묶음 밖 탭에서 Ctrl+T·'+' = 옵시디언 기본 그대로 / 여러 탭은 한 그룹(탭 줄) 안에서만 고름, 다른 그룹 탭을 Ctrl·Shift+클릭하면 새로 고름 / 떨어진 탭을 묶으면 고른 탭 중 맨 앞 탭 자리로 모음 / 메뉴 글자에 탭 수를 쓰지 않음('새 묶음에 탭 추가'). 이제 정하지 않은 것은 없다.
   - Alt+W/A/S/D로 묶인 탭의 문서를 다른 그룹에 열면 원래 탭은 묶음에 그대로이고, 새로 연 탭은 묶음에 들어가지 않는다.
5. (완료: PR #14, custom.30) **지정 사이트 명령어화** (예전 이름 '사이트 명령', 12-15 사용자가 이름 바꿈): 설정에 이름+주소, 사이트별 명령·리본 아이콘(파비콘). 리본은 방향 키를 쓰지 않음(web tab 규칙만). 설정 목록을 끌어서 순서 바꾸기(= 리본 순서).
6. (완료: PR #17, custom.33) **여러 탭 골라 닫기**: 위 '현재 상태' 참고. 디자인 13쪽.
- 주의: 디자인 페이지에는 방향 키가 그냥 W/A/S/D로 적혀 있지만, 2026-12-14 사용자 결정으로 **모든 곳에서 Alt+W/A/S/D**로 바뀌었다.

### 함께 보면 좋은 아티팩트 (claude.ai 계정에 저장, 링크로 열기)
- 디자인 페이지(UI/UX 명세 14쪽, 가장 최신 기획, 12-16 custom.36 반영. 5쪽 = 마지막 새 탭 닫기, 6·7쪽 = web tab, 8·9쪽 = 크롬식 탭 묶음(12-15 크롬 조사 반영), 10쪽 = 탭 묶음 ③단계(닫은 묶음·삭제·미리보기·명령), 11쪽 = 보이지 않으면 재생 멈추기, 12쪽 = 지정 사이트 명령어화, 13쪽 = 여러 탭 골라 닫기, 14쪽 = 설정 화면): https://claude.ai/artifact/NBBddGXidCb36FvB8mxA9p
- Tab Groups Plus 상황판(화이트보드, 예전 이름 Vertical Tabs 상황판): https://claude.ai/artifact/JmV8HRAUbWPTUfxS915GTr
- 정리 문서(12-14 이후 결정은 미반영, 예전 기록): https://claude.ai/artifact/K7dBdoGj7wGsn9tJRGyKdU
- 프로젝트 지침 보드: https://claude.ai/artifact/UYeuYaUDnz6hCaZipYBEx1
- 탭 묶음 ①단계 시연 체크리스트(37개 항목, 동작 그림): https://claude.ai/artifact/89XMHM1rDGGKEQJHVJAjyH
- 아티팩트 모음(위 링크들을 한곳에 모은 페이지): https://claude.ai/artifact/2F2Bd5KoRpPHkyA9x8nHwD
- 같은 이름의 예전 복사본(디자인 DVsN…, 상황판 22rw…, 지침 86E3…)은 쓰지 않는다.

## Previous update — 0.17.7-custom.11

- Reduced duplicate work when folding or activating a group. Unchanged bar/sidebar attributes and workspace position labels no longer emit unnecessary DOM/store updates. Existing controls and 240ms animation are preserved.
- Trusted click measurements in an isolated Obsidian 1.14.4 Sandbox with four groups and copied secondbrain Canvas fixtures: expansion apply calls 5 → 2, collapse 2 → 1. Two unchanged apply calls produced zero bar/sidebar mutations. This is a reduction in redundant work, not a proven overall latency fix: matched four-click runs had maximum frame gaps of 90–153ms before and 90–187ms after. Separate plugin-isolation trials indicate additional Canvas plugin interaction costs; those plugins were not modified.
- Thirteen layout tests, TypeScript, focused ESLint, production build and diff checks passed. Sandbox checks passed for 38px bars/icons, collapse/expand, Ctrl-click focus/restore, sidebar labels/open/close, external activation revealing a folded group, 40px divider drag, manual widths after activation, mode off/on and reduced motion. No captured runtime exceptions in the final interaction pass.
- Normal Sandbox restart loaded custom.11 and preserved all four group IDs, fold states, manual-width flags and widths (38/300/372/38px). Evidence and pre-test backups: `C:/Users/tlatn/Documents/Codex/VerticalTabsPerfEvidence-20261006/`; valid comparison files are `control-old.json` and `control-new.json`.
- Sandbox remains available for review. Original Vault files/plugin installation were not changed. Current approved delivery plan includes public Release asset verification and BRAT verification, superseding the historical exclusions below for this update.

## Previous update — 0.17.7-custom.10

- Fixed outer-divider drags losing pointer movement/release over embedded web contents. A transparent host shield and temporary webview/iframe pointer suppression exist only during the resize gesture; release, Escape, cancellation, blur and mode disable remove them through the existing cleanup path.
- Reproduced on custom.9 using Obsidian's Web viewer and ChatGPT: 160px drag left the group at 474px and the gesture active; the markdown control moved to 314px and ended normally.
- custom.10 Sandbox on Obsidian 1.13.7 passed left/right pointer tracking within 1px, release termination, Escape rollback, shield removal, and a real click received by the ChatGPT guest after drag. Simulated blur and mode-disable cleanup passed. Repeated the interaction pass after normal restart; widths and unblocked web input persisted. No captured host runtime errors.
- Thirteen existing layout tests, TypeScript, focused ESLint and production build passed. All three installed assets hash-match the build. Evidence/backups: `C:/Users/tlatn/Documents/Codex/ResizeEvidence-20260927/custom10-*`.
- Sandbox remains open with ChatGPT Web viewer beside a Markdown note. Real Vault untouched; no login or chat submission performed. Delivery target custom.10; existing Release re-download and BRAT reinstall exclusions remain.

## Previous update — 0.17.7-custom.9

- Outer divider dragging exchanges width between the nearest expanded groups across collapsed bars. Bars remain 38px and unrelated expanded groups retain their widths. Internal split/sidebar handles remain native.
- Manual resize uses a 200px minimum (half the pair width when crowded). Manual widths survive tab activation and restart; automatic opening retains the 260px target for groups without manual widths. Escape cancels the drag.
- Thirteen layout tests, TypeScript, production build and focused ESLint passed. Obsidian 1.13.7 Sandbox pointer tests: 12 drag samples matched pointer movement within 1px; three collapsed bars stayed exactly 38px; release, tab activation, minimum clamp, rightward drag, expand/collapse, Escape and nearest-pair-only allocation with three open groups passed. No captured runtime errors; zero idle refreshes in 1.2s. Normal restart preserved IDs, widths within 1px, fold state and manual-width flags.
- Evidence/backups: `C:/Users/tlatn/Documents/Codex/ResizeEvidence-20260927/custom9-*`. Sandbox left open with five groups, middle three collapsed. Real Vault untouched.
- Delivery target: `0.17.7-custom.9`. Existing exclusions for Release asset re-download and BRAT reinstall/update verification remain.

## Previous update — 0.17.7-custom.8

- Shared Bar right-click → `그룹 닫기` now opens a submenu listing each native group in screen order, followed by a separator and `전체 그룹`. Each individual row contains its number, group name and current tab title so duplicate names are distinguishable.
- Choosing one group closes only that group's tabs. Choosing `전체 그룹` closes all groups in that Bar's bundle. Single-group Bars retain the direct close action. No files are deleted.
- Guarded the brief detached-active-leaf state encountered while closing a currently active group.
- TypeScript, production build, ten existing tests and focused ESLint passed. Isolated Obsidian 1.13.7 pointer tests covered duplicate-name labels, upper/lower-only close, multi-tab selected group, all-in-bundle close, unaffected outside group, single-group direct close and source-file existence. Final interaction pass recorded no runtime errors.
- Normal restart loaded custom.8 and exactly retained the selected-group removal plus every remaining group/tab. Idle refresh count remained zero over 1.2s. Evidence and backups: `C:/Users/tlatn/Documents/Codex/FoldingEvidence-20260921/custom8-*`. Sandbox is left open with the upper test group removed, lower C1 and outside A retained.
- Delivery target: `0.17.7-custom.8`; existing exclusions for Release asset re-download and BRAT reinstall/update verification remain.

## Previous update — 0.17.7-custom.7

- Fixed folding's resize feedback loop: only group-title/visibility changes in the shared view store schedule folding refresh; identical geometry no longer requests another workspace resize. Unchanged Bar titles/attributes/weights are not rewritten. Disabled mode clears its UI only when needed.
- Existing 240ms animation, Ctrl-click focus/restore, fixed sidebar toggle, group names, empty groups and manual divider resize behavior remain intact.
- Same visible Sandbox and six native click operations: custom.6 had 14 idle refreshes in 1.2s, custom.7 had zero. Mean renderer TaskDuration in each 650ms sampling interval decreased from about 443ms to 302ms (about 32%). Frame timing still varies with app/system load; this is not a guarantee of zero dropped frames in other Vaults.
- TypeScript, production build, ten existing tests and focused ESLint passed. Actual Sandbox clicks checked focus restore/widths, sidebar toggle, rename/restore and manual resize. Reduced-motion and disabled-mode checks passed. Normal process restart preserved group IDs/names/widths/fold states and empty D; 1.5s post-restart sampling found zero idle refreshes.
- Sandbox remains open on custom.7. Evidence and backups are under `C:/Users/tlatn/Documents/Codex/FoldingEvidence-20260921/custom7-*`.
- Delivery target: `0.17.7-custom.7`. Existing exclusion of Release asset re-download and BRAT reinstall/update verification remains in effect.

## Previous update — 0.17.7-custom.6

- Right sidebar toggle now lives in a dedicated 32px edge strip outside folding bundles, below the window caption controls. It remains clickable with the rightmost group collapsed and with the sidebar open or closed.
- Ctrl-click a Bar to expand only that bundle; Ctrl-click the same Bar again to restore the previous open/collapsed layout and focus. Switching the Ctrl-click target retains the original restore layout. Ordinary Bar clicks, mode changes, or group structure changes clear the temporary restore snapshot; it is not persisted across application restarts.
- Closing the last tab keeps the native group identity, title and location, with Obsidian's native New tab view. Closing that empty tab also keeps the group. Applies only while Folding mode is enabled.
- Bar right-click → `그룹 닫기` explicitly closes the bundle's tabs and removes its groups, without deleting files. Closing the final named bundle leaves Obsidian's fresh default group. Shared Bars close all their contained native groups.
- Verified custom.6 in isolated Obsidian 1.13.7 Sandbox, including native pointer clicks, nested groups, final-group close, mode-off cleanup, and normal process restart. Exact group IDs, names, widths, fold states and the empty tab survived restart. No captured errors in the final interaction passes.
- Ten existing layout tests, TypeScript, production build and focused ESLint passed. Full ESLint initially identified issues in this change; these were corrected and focused ESLint passed. The two known pre-existing warnings remain outside the changed file.
- Evidence: `C:/Users/tlatn/Documents/Codex/FoldingEvidence-20260921/custom6-*.json` and `.png`. Pre-test workspace/data backups: `custom6-before/`. Sandbox remains open, with D empty and collapsed and the right sidebar open.
- Delivery target: `0.17.7-custom.6`. Existing boundary retained: no Release asset re-download or BRAT reinstall/update verification.

The following cross-PC handoff section is the historical custom.5 baseline.

## 다른 PC에서 이어받기 — 먼저 읽기

이 프로젝트는 기존 Obsidian Vertical Tabs를 확장한 **Vertical Tabs Custom**입니다. 실제 Tab Group 구조를 유지하면서, 좌우 영역을 세로바로 접고 펼치는 기능을 개발했습니다.

- 저장소: https://github.com/tlatndms2-droid/obsidian-tab-groups-plus
- 작업 브랜치: `main`. 인수인계 직전 코드 기준: `10056ec6d6114c03638d7d618eb7b24e0ee17228`.
- 현재 버전: `0.17.7-custom.5`. 공개 Release와 `main.js`, `manifest.json`, `styles.css` 자산 등록을 2026-09-21 GitHub API로 확인했습니다. 자산 재다운로드는 하지 않았습니다.
- 새 PC 안내였던 `NEW_PC_START.md`는 custom.32에서 지웠습니다(커밋 `eb04ef9`에 있음). 아래의 이전 PC 절대경로는 참고 기록이며 새 PC에서 그대로 사용하지 않습니다.
- 현재 코드와 이 문서의 최신 동작 설명이 기획 ZIP보다 우선합니다. ZIP의 ‘아이콘 없음’, 이전 세로 글자 배치는 custom.3 이후 변경되었습니다. ZIP의 검증 보고서는 **기획 검토**이며 실제 앱 검증 결과는 `FOLDING_VALIDATION.md`였습니다(custom.32에서 지움, 커밋 `eb04ef9`에 있음).

### 그동안 완료된 진행

| 버전 | 사용자에게 보이는 결과 | 코드 커밋 |
|---|---|---|
| custom.1 | 기본 탭 목록 메뉴에서 그룹 숨기기/표시 | `20daf53` |
| custom.2 | 좌우 영역 접기/펼치기, 공유 세로바, 이름 변경, 이동과 상태 복원 | `16b72ab` |
| custom.3 | 38px 세로바, 16px 아이콘, 회전 제목, 접기/펼치기 애니메이션 | `a5336a4` |
| custom.4 | 그룹 사이 경계를 드래그하면 선택한 너비 유지 | `526f8f0` |
| custom.5 | 여러 그룹을 펼칠 때 일부 내용 공간이 사라지지 않도록 너비 재분배 | `10056ec` |

기존 검증 기록상 custom.5는 테스트 10개, TypeScript, production 빌드, 격리 Sandbox 동작 및 재시작 확인을 통과했습니다. ESLint는 오류 없이 기존 경고 2개가 남았습니다. 이번 인수인계에서는 코드를 바꾸거나 이 검증을 다시 실행하지 않았습니다.

### 현재 남은 진행과 중단 지점

| 항목 | 상태 / 다음 행동 |
|---|---|
| 새 PC 작업 환경 | 새 PC에서 저장소 복제와 의존성 설치 필요. 이 PC에서는 새 PC 실행 여부를 확인할 수 없음 |
| 사용자 실제 사용 확인 | 인수인계 시점 자료에서 custom.5의 최종 사용자 확인은 확인되지 않음. 아래 확인 항목으로 피드백 수집 |
| 추가 개발 | 별도로 확정된 다음 기능이나 미해결 수정 목록은 현재 자료에 없음. 이전 기획을 미구현으로 오해해 처음부터 다시 구현하지 않기 |
| Release 재다운로드 / BRAT 검증 | 사용자의 명시적 요청으로 생략. 미완료 개발 항목으로 간주해 자동 실행하지 않기 |
| 다음 수정 | 사용자가 문제 또는 원하는 변경을 정하면 그 범위에서 이어가기 |

사용자 확인 항목(이번 인수인계 작업의 새 검증 결과가 아님):

- [ ] 탭 그룹의 `∨` 메뉴에서 Folding Tab Group Mode를 켜면 왼쪽 세로바·아이콘·회전 제목이 보이는가?
- [ ] 여러 세로바를 눌러 접고 펼쳐도 열린 그룹의 내용과 모든 세로바가 보이는가?
- [ ] 그룹 사이 경계를 드래그한 뒤 마우스를 놓아도 너비가 유지되는가?
- [ ] Obsidian을 정상 종료하고 다시 열면 필요한 모드·접힘·너비 상태가 유지되는가?

### 함께 전달되는 자료와 제외된 자료

- 소스, 스타일, 테스트, 빌드 설정, `package-lock.json`, 버전 파일은 저장소에 포함됩니다.
- 기획 원본 ZIP(`Folding_Tab_Group_Planning_Pack.zip`)은 custom.32에서 저장소에서 지웠습니다(커밋 `eb04ef9`에 있음).
- 이전 Sandbox 검증 자료(`handoff-assets/custom5/`)는 custom.32에서 지웠습니다(커밋 `eb04ef9`에 있음).
- `node_modules`, `dist`, 개인 Vault, Obsidian 프로필, 인증정보, Codex 전역 설정·개인 스킬·대화 기록은 포함하지 않습니다. 필요한 도구와 경로는 새 PC에서 준비합니다.
- 전체 Sandbox와 과거 모든 검증 파일은 이전 PC에 남아 있습니다. 현재 앱 창과 세션이 그대로 이동하는 것은 아닙니다.

## Current implementation

- Version: 0.17.7-custom.10; plugin ID: vertical-tabs-custom.
- Adds desktop-only Folding Tab Group Mode to the existing native tab-list menu.
- Existing native group Hide/Show implementation from custom.1 is retained.
- Earlier statements that the custom implementation has not started are obsolete; history is available in Git.
- Source input: Folding_Tab_Group_Planning_Pack.zip (original user file; removed from the repo in custom.32, see commit `eb04ef9`).

## User-approved behavior

- One folding bundle per outer side-by-side column; internal rows/columns keep their real Tab Groups.
- Rows-only workspace shares one Bar and cannot collapse its sole bundle.
- 38px left Bar, 16px overlapping-tab icon and rotated title near the top; icon/title sit below the header controls to avoid Windows caption buttons. Click toggles, right-click renames a real group, drag reorders columns within the same Window.
- Native split-handle dragging takes priority over folding widths and disables animation during resize. Stored dimensions include the 38px Bar so releasing the pointer preserves the selected width.
- Collapse/expand uses a 240ms eased width transition; contents hide after collapse finishes. Reduced-motion preferences disable transitions.
- Opening groups redistributes available content width: target 260px per open bundle including its 38px Bar, proportional surplus, equal shares when crowded. Comfortable saved dimensions are retained; root-width changes recalculate allocation.
- Last expanded bundle cannot collapse. Other bundles do not automatically collapse.
- Selecting an internal tab expands its bundle; Bar expansion restores its last visible active tab.
- Existing Hide remains independent. Bar expansion does not unhide groups; explicitly activating a hidden tab shows that group.
- Group names share existing Vertical Tabs storage. Shared names follow screen order.
- Mode is shared across this Vault's Windows. Normal application shutdown preserves folding; plugin disable/manual reload clears folding state.
- Mobile Folding, cross-window bundle dragging and top/bottom bundle dropping are out of scope.

## Code and validation

- FoldingTabGroups service owns lifecycle, native menu integration, Bar interactions and local persistence.
- FoldingLayout is the pure grouping rule, covered by ten Node tests.
- NativeGroupVisibilityMenu binds to the invoking document, including popouts, and tolerates the absent floating root during cold startup.
- Build: node node_modules/typescript/bin/tsc --noEmit --skipLibCheck; node esbuild.config.mjs production; copy manifest.json into dist.
- Tests: node --test tests/folding-layout.test.mjs.
- Lint: node node_modules/eslint/bin/eslint.js . (two pre-existing warnings, no errors).
- FOLDING_VALIDATION.md was removed in custom.32 (see commit `eb04ef9`).

## Sandbox and delivery boundaries

- Sandbox Vault: C:/Users/tlatn/Documents/Codex/FoldingSandbox-20260921
- Dedicated profile: C:/Users/tlatn/Documents/Codex/FoldingProfile-20260921
- CDP port: 19371; always rediscover the page target after restart.
- Final cold-start validation: Obsidian 1.13.7. Initial interaction checks also ran on 1.12.7.
- Evidence: C:/Users/tlatn/Documents/Codex/FoldingEvidence-20260921
- Leave the Sandbox open and its fixtures intact for user review. Do not modify the live Vault.
- Delivery tag: 0.17.7-custom.10.
- User explicitly requested stopping after GitHub Release creation. Do not re-download Release assets or run BRAT installation/update verification unless newly requested.
