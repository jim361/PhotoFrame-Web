<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <strong>English</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

Frame your photos in the browser and add the camera, lens and film you used.

**[Open editor](https://jim361.github.io/PhotoFrame-Web/)** · [Offline HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [Start screen](docs/assets/readme/web-start.png) · [Layout engine](src/frame-ui/solverCanvas.ts) · [Build and tests](docs/BUILD.md)

[![A Tokyo sunset with a blurred background and frame previews of the same photo on the right](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

## Frame your photo

The editor is in Korean. The labels below match the controls on screen.

- **Open photos (사진 열기)** · Choose a JPG or PNG, or drag it into the workspace.
- **Frame (프레임 → 사진)** · Preview five layouts with your photo. The screenshot above uses Blurred Background (흐린 배경).
- **Details (표시)** · Enter the camera, lens and film under 촬영 정보. Add a caption and credit under 글·로고.
- **Placement (배치)** · Drag text and logos into place. Switch frames and come back to find your adjustments intact.
- **Output (출력)** · Set the aspect ratio and margins, then click Export (내보내기). Save one photo as JPEG or PNG, or several as a ZIP.

## Adjust text and logos in the enlarged footer

Choose Info Bar (**프레임 → 정보 바**) and enter `TOKYO` under **표시 → 글·로고**. Click **하단 확대** below the preview, then open **배치** to position the caption at a larger scale.

[![Placement view with TOKYO selected in the enlarged info bar beneath a street scene near Tokyo Station](docs/assets/readme/web-placement.png)](docs/assets/readme/web-placement.png)

- **Fine adjustments** · Drag text or a logo in the enlarged footer. The full preview reflects the change. Click the item again to fine-tune its position with the arrow keys.
- **Switching tabs** · The photo and footer stay in place as you move between Details, Placement and Output. Click **배치 완료** to return to the previous tab.
- **Preferences** · The browser remembers whether the footer is open. The moving tab highlight and icon zoom respect your device’s reduced motion setting.

## Default frame layouts

These five examples use photos taken in Tokyo and Hakone. The web editor and offline HTML both open with an empty workspace.

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="Magazine cover with TOKYO set against the blue sky above Tokyo Skytree"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="Camera details and a color palette beneath a ginkgo-lined street"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="A vertical band echoes the red lights of Tokyo Tower"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; Magazine cover · Info bar · Vertical band</p>

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="63.5%" alt="A blurred frame picks up the colors of the skyline at sunset"></a>
  <a href="docs/assets/readme/hakone-instant.jpg"><img src="docs/assets/readme/hakone-instant.jpg" width="34.5%" alt="A white instant-style border with camera details and a byline below autumn leaves in Hakone"></a>
</p>
<p align="center">Blurred background · Border</p>

Choose **Border (테두리)** for the Hakone layout. The camera, lens and film sit at the lower left, with the credit and your own logo centered below. Choose **출력 → 4:5** for the black outer margins.

## Apply settings to several photos

- **Roll presets (롤 프리셋)** · Enter camera details once for selected shots from the same roll.
- **Saved styles (내 프레임 스타일)** · Save a layout for later or use 프레임 일괄 적용 to copy it to several photos.
- **Review your selection (선택한 완성본 모아보기)** · Preview and export the photos you picked in the gallery. After a batch edit, click 미리보기 in the notification to export only the photos that changed.

## Photos and logos

- **Photos** · Photos stay on your device. Reloading or closing the tab clears the photos and edit history, so export first.
- **Logos** · Use **표시 → 글·로고 → 로고 추가** to add a PNG you have permission to use. Choose the logo from the list. The editor doesn’t select one based on the camera name. Offline HTML keeps logos only in the current tab.

[PhotoFrame Studio for Windows](https://github.com/jim361/PhotoFrame-Studio) also supports cropping, leveling and film scan restoration.

React · TypeScript · Canvas · [Image credits and notices](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
