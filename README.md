<p align="right"><strong>한국어</strong> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

설치 없이 사진에 프레임을 씌우고 촬영 정보를 넣는 브라우저 편집기

**[웹에서 바로 편집](https://jim361.github.io/PhotoFrame-Web/)** · [오프라인 HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [시작 화면](docs/assets/readme/web-start.png) · [프레임 배치 코드](src/frame-ui/solverCanvas.ts) · [빌드와 검증](docs/BUILD.md)

[![사진 없이 시작하는 PhotoFrame Web 작업실](docs/assets/readme/web-start.png)](docs/assets/readme/web-start.png)

## 내 사진에 프레임 적용하기

- **사진 열기** · JPG나 PNG를 선택하거나 작업실에 끌어 놓으세요.
- **프레임** · 오른쪽에서 원하는 프레임을 선택하면 아래 작품의 배치로 시작합니다.
- **표시** · 촬영 정보와 문구를 입력하면 프레임에 맞춰 배치됩니다. 롤 프리셋과 공통 글자 서식도 여기서 바꿀 수 있습니다.
- **배치** · 미리보기에서 글이나 로고를 끌거나 방향키로 옮기세요. 다른 프레임을 거쳐 돌아와도 직접 수정한 위치가 유지됩니다.
- **출력과 내보내기** · 비율과 여백을 정하고 한 장은 JPEG·PNG로, 여러 장은 ZIP으로 받으세요.

모아보기에서 고른 사진은 **선택한 완성본 모아보기**로 확인하세요. 여러 장에 같은 프레임을 적용한 뒤에는 알림의 **미리보기**에서 달라진 사진만 저장할 수 있습니다.

## 프레임별 기본 배치

도쿄와 하코네에서 찍은 다섯 작품은 이 README에서 볼 수 있습니다. 웹 편집기와 오프라인 HTML에는 예시 사진이 들어 있지 않습니다.

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="스카이트리 위 푸른 하늘에 TOKYO를 크게 넣은 잡지 표지"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="은행나무 거리 사진 하단에 촬영 정보와 색 조각을 넣은 정보 바"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="도쿄타워의 붉은 조명과 나란히 놓인 세로 띠지"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; 잡지 표지 · 정보 바 · 세로 띠지</p>

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="63.5%" alt="해 질 녘 도심의 색을 테두리까지 흐리게 이어 붙인 프레임"></a>
  <a href="docs/assets/readme/hakone-instant.jpg"><img src="docs/assets/readme/hakone-instant.jpg" width="34.5%" alt="하코네 단풍 사진 아래 흰 여백에 촬영 정보와 작가명을 배치한 즉석사진풍 테두리"></a>
</p>
<p align="center">흐린 배경 · 테두리</p>

하코네 사진처럼 만들려면 **테두리**를 고르세요. 카메라·렌즈·필름은 왼쪽 아래에, 작가명과 직접 등록한 로고는 하단 중앙에 놓입니다. 검은 바깥 여백까지 원하면 **출력 → 4:5**를 선택하세요.

## 같은 롤에서 고른 사진 여러 장

- **롤 프리셋** · 촬영 정보를 한 번 입력해 선택한 사진에 일괄 적용
- **내 프레임 스타일** · 배치를 저장하고 다른 사진에 재사용
- **기기 내 처리** · 사진은 전송되지 않으며 새로고침하면 사진과 편집 이력이 사라짐
- **로고 추가** · 표시 → 글·로고에서 사용 권한이 있는 PNG를 등록한 뒤 카메라 로고 목록에서 선택하세요. 카메라명이나 사진 정보로 로고를 자동 선택하지 않습니다.

[Windows용 PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)에서는 크롭·수평 보정과 필름 스캔 복원도 할 수 있습니다.

React · TypeScript · Canvas · [사진 출처와 서드파티 고지](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
