<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <strong>English</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>

# PhotoFrame Web 1.0.0

A browser editor for adding frames and camera details to photographs.

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="Magazine cover with TOKYO set against the blue sky above Tokyo Skytree"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="Camera details and a color palette beneath a ginkgo-lined street"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="A vertical band echoes the red lights of Tokyo Tower"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; Magazine cover · Info bar · Vertical band</p>

**[Open editor](https://jim361.github.io/PhotoFrame-Web/)** · [Offline HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [Start screen](docs/assets/readme/web-start.png) · [Layout engine](src/frame-ui/solverCanvas.ts) · [Build and tests](docs/BUILD.md)

## From a Tokyo print to your own photo

- **Examples** · Pick one of five prints, then open your photo with that layout.
- **Frame** · Compare designs on the same photo and adjust the border and footer.
- **Details** · Place camera, lens, film, title, credit and a PNG logo you supply.
- **Print and export** · Choose margins and aspect ratio. Download JPEG, PNG or a ZIP of multiple photos.

[![Comparing frame previews on an Alpine panorama in PhotoFrame Web](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="51%" alt="A blurred frame picks up the colors of the skyline at sunset"></a>
  <a href="docs/assets/readme/shops-ivory.jpg"><img src="docs/assets/readme/shops-ivory.jpg" width="47.38%" alt="An ivory border surrounds a shopping street lined with red columns"></a>
</p>
<p align="center">Blurred background · Ivory border</p>

## Several photos from the same roll

- **Roll presets** · Enter camera details once and apply them to selected shots.
- **Saved styles** · Reuse a layout without copying the title from the example.
- **On-device processing** · Photos stay on your device. Export before reloading the tab to keep your work.
- **Personal logos** · Add a `Manufacturer.png` you have permission to use. Offline HTML keeps logos only in the current tab.

The editor UI is in Korean. [PhotoFrame Studio for Windows](https://github.com/jim361/PhotoFrame-Studio) also supports cropping, leveling and film scan restoration.

React · TypeScript · Canvas · [Image credits and notices](THIRD_PARTY_NOTICES.md)

Tokyo on film · Photography by y_stone02
