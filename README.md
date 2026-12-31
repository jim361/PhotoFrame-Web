<p align="right"><strong>한국어</strong> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

설치 없이 사진에 프레임을 씌우고 카메라·렌즈·필름 정보를 담는 브라우저 편집기

**[웹에서 바로 편집](https://jim361.github.io/PhotoFrame-Web/)** · [오프라인 HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [시작 화면](docs/assets/readme/web-start.png) · [프레임 배치 코드](src/frame-ui/solverCanvas.ts) · [빌드와 검증](docs/BUILD.md)

[![도쿄의 일몰에 흐린 배경을 적용하고 오른쪽에서 같은 사진으로 프레임을 비교하는 작업실](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

## 내 사진에 프레임 적용하기

- **사진 열기** · JPG나 PNG를 선택하거나 작업실에 끌어 놓으세요.
- **프레임 → 사진** · 내 사진으로 다섯 가지 프레임을 비교하세요. 위 화면에는 **흐린 배경**을 적용했습니다.
- **표시** · **촬영 정보**에서 카메라·렌즈·필름을, **글·로고**에서 문구와 작가명을 입력하세요.
- **배치** · 글이나 로고를 원하는 곳으로 끌어 놓으세요. 다른 프레임을 거쳐 돌아와도 조정한 위치가 유지됩니다.
- **출력** · 비율과 여백을 정한 뒤 **내보내기**를 누르세요. 한 장은 JPEG·PNG로, 여러 장은 ZIP으로 저장합니다.

## 하단 확대에서 글과 로고 옮기기

**프레임 → 정보 바**를 선택하고 **표시 → 글·로고**에서 `TOKYO`를 입력하세요. 미리보기 아래의 **하단 확대**를 켜고 **배치** 탭을 열면 작은 문구도 크게 보면서 옮길 수 있습니다.

[![도쿄역 앞 거리 사진의 정보 바를 확대하고 TOKYO 문구를 선택한 배치 화면](docs/assets/readme/web-placement.png)](docs/assets/readme/web-placement.png)

- **미세 조정** · 확대 영역에서 글이나 로고를 드래그하면 전체 미리보기에도 반영됩니다. 방향키로 더 조정하려면 옮긴 항목을 다시 클릭하세요.
- **탭 전환** · **표시 → 배치 → 출력**으로 오가도 사진과 확대 영역이 같은 자리에 유지됩니다. **배치 완료**를 누르면 이전 탭으로 돌아갑니다.
- **표시 설정** · 브라우저는 하단 확대를 열어 뒀는지 기억합니다. 기기에서 모션 줄이기를 켜면 오른쪽 탭의 선택 표시가 이동하거나 아이콘이 커지는 애니메이션이 꺼집니다.

## 프레임별 기본 배치

도쿄와 하코네에서 찍은 다섯 장으로 만든 예시입니다. 웹 편집기와 오프라인 HTML은 모두 빈 작업실에서 시작합니다.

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

## 여러 장에 같은 설정 적용하기

- **롤 프리셋** · 같은 롤에서 고른 사진에 촬영 정보를 한 번에 적용하세요.
- **내 프레임 스타일** · 배치를 저장해 다시 쓰거나 **프레임 일괄 적용**으로 여러 장에 복사하세요.
- **선택한 완성본 모아보기** · 모아보기에서 고른 사진을 확인하고 내보내세요. 일괄 적용 알림의 **미리보기**에서는 바뀐 사진만 저장할 수 있습니다.

## 사진과 로고 보관

- **사진** · 사진은 기기 안에서 처리합니다. 새로고침하거나 탭을 닫으면 사진과 편집 이력이 사라지므로 먼저 내보내세요.
- **로고** · **표시 → 글·로고 → 로고 추가**에서 사용 권한이 있는 PNG를 등록하고 직접 선택하세요. 카메라명으로 자동 선택되지 않습니다. 오프라인 HTML에서는 현재 탭에서만 로고가 유지됩니다.

[Windows용 PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)에서는 크롭·수평 보정과 필름 스캔 복원도 할 수 있습니다.

React · TypeScript · Canvas · [사진 출처와 서드파티 고지](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
