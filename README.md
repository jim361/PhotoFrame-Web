<p align="right"><strong>한국어</strong> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

설치 없이 사진에 프레임을 씌우고 촬영 정보를 넣는 브라우저 편집기

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="스카이트리 위 푸른 하늘에 TOKYO를 크게 넣은 잡지 표지"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="은행나무 거리 사진 하단에 촬영 정보와 색 조각을 넣은 정보 바"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="도쿄타워의 붉은 조명과 나란히 놓인 세로 띠지"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; 잡지 표지 · 정보 바 · 세로 띠지</p>

**[웹에서 바로 편집](https://jim361.github.io/PhotoFrame-Web/)** · [오프라인 HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [시작 화면](docs/assets/readme/web-start.png) · [프레임 배치 코드](src/frame-ui/solverCanvas.ts) · [빌드와 검증](docs/BUILD.md)

## 예시에서 내 사진으로

- **프레임 예시** · 도쿄에서 찍은 사진 다섯 장을 보고 **이 프레임으로 사진 열기** 선택
- **프레임** · 내 사진으로 모양 비교, 테두리 너비와 하단 높이 조절
- **표시** · 카메라·렌즈·필름, 제목과 작가명, 직접 등록한 PNG 로고 배치
- **인화와 내보내기** · 비율과 여백 설정, 한 장은 JPEG·PNG, 여러 장은 ZIP으로 다운로드

[![알프스 샘플로 프레임 다섯 가지를 비교하는 PhotoFrame Web 편집 화면](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="51%" alt="해 질 녘 도심의 색을 테두리까지 흐리게 이어 붙인 프레임"></a>
  <a href="docs/assets/readme/shops-ivory.jpg"><img src="docs/assets/readme/shops-ivory.jpg" width="47.38%" alt="야간 상점가의 붉은 기둥을 감싼 아이보리 테두리"></a>
</p>
<p align="center">흐린 배경 · 아이보리 테두리</p>

## 같은 롤에서 고른 사진 여러 장

- **롤 프리셋** · 촬영 정보를 한 번 입력해 선택한 사진에 일괄 적용
- **내 프레임 스타일** · 배치를 저장하고 다른 사진에 재사용
- **기기 내 처리** · 사진은 전송되지 않으며 새로고침하면 사진과 편집 이력이 사라짐
- **로고 추가** · 표시 → 글·로고에서 사용 권한이 있는 `제조사명.png` 선택

[Windows용 PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)에서는 크롭·수평 보정과 필름 스캔 복원도 할 수 있습니다.

React · TypeScript · Canvas · [사진 출처와 서드파티 고지](THIRD_PARTY_NOTICES.md)

Tokyo on film · Photography by y_stone02
