<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <strong>English</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

A browser editor for adding frames and camera details to photographs.

**[Open editor](https://jim361.github.io/PhotoFrame-Web/)** · [Offline HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [Start screen](docs/assets/readme/web-start.png) · [Layout engine](src/frame-ui/solverCanvas.ts) · [Build and tests](docs/BUILD.md)

[![PhotoFrame Web starts with an empty workspace](docs/assets/readme/web-start.png)](docs/assets/readme/web-start.png)

## Frame your photo

- **Open a photo** · Choose a JPG or PNG, or drag it into the workspace.
- **Frame** · Choose a frame on the right to start with its layout below.
- **Details** · Enter your camera details, title and credit. The editor places them automatically.
- **Placement** · Drag text or logos in the preview or use the arrow keys. The editor remembers the positions when you switch frames.
- **Output and export** · Choose margins and aspect ratio. Download JPEG, PNG or a ZIP of multiple photos.

Use the gallery to preview and export your selection. After applying a frame to multiple photos, open the preview from the notification to export just the photos that changed.

## Default frame layouts

These five photographs from Tokyo and Hakone appear only in the README. The web editor and offline HTML contain no example photos.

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

Choose **Border** for the Hakone layout. The camera, lens and film sit at the lower left, with the credit and your own logo centered below. Choose **Output → 4:5** for the black outer margins.

## Several photos from the same roll

- **Roll presets** · Enter camera details once and apply them to selected shots.
- **Saved styles** · Reuse a layout without copying the title from the example.
- **On-device processing** · Photos stay on your device. Export before reloading the tab to keep your work.
- **Personal logos** · Add a PNG you have permission to use, then select it from the list. Camera names and metadata never select a logo. Offline HTML keeps logos only in the current tab.

The editor UI is in Korean. [PhotoFrame Studio for Windows](https://github.com/jim361/PhotoFrame-Studio) also supports cropping, leveling and film scan restoration.

React · TypeScript · Canvas · [Image credits and notices](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
