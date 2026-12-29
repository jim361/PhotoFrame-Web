<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <strong>日本語</strong></p>

# PhotoFrame Web 1.0.0

インストール不要で、写真にフレームと撮影情報を添えられるブラウザー用エディター。

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="東京スカイツリーの上の青空に TOKYO と大きく記した雑誌の表紙"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="イチョウ並木の写真の下に撮影情報とカラーパレットを配置"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="東京タワーの赤い光に合わせた縦帯"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; 雑誌の表紙・情報バー・縦帯</p>

**[ブラウザで編集](https://jim361.github.io/PhotoFrame-Web/)** · [オフライン HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [スタート画面](docs/assets/readme/web-start.png) · [レイアウト処理](src/frame-ui/solverCanvas.ts) · [ビルドと検証](docs/BUILD.md)

## 東京の作例から自分の写真へ

- **作例** · 東京で撮った5枚からレイアウトを選び、自分の写真を開く
- **フレーム** · 同じ写真でデザインを比較し、余白の幅と下部の高さを調整
- **表示** · カメラ、レンズ、フィルム、タイトル、撮影者名、登録したPNGロゴを配置
- **プリントと書き出し** · 比率と余白を決め、1枚はJPEG・PNG、複数枚はZIPで保存

[![アルプスの写真でフレームを比較するPhotoFrame Webの編集画面](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="51%" alt="夕暮れの街の色をぼかして背景に広げたフレーム"></a>
  <a href="docs/assets/readme/shops-ivory.jpg"><img src="docs/assets/readme/shops-ivory.jpg" width="47.38%" alt="赤い柱が並ぶ夜の商店街を囲むアイボリーの縁取り"></a>
</p>
<p align="center">背景ぼかし・アイボリーの縁取り</p>

## 同じフィルムから選んだ複数の写真

- **撮影情報のプリセット** · 一度入力した情報を選択した写真にまとめて適用
- **スタイル** · 作例のタイトルを引き継がず、レイアウトを再利用
- **端末内で処理** · 写真は外部に送信されません。ページを更新する前に書き出してください。
- **ロゴの登録** · 使用権のある`メーカー名.png`を選択。オフライン版のロゴは現在のタブでのみ有効です。

編集画面は韓国語です。[Windows版PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)では、トリミング、水平補正、フィルムスキャンの修復もできます。

React · TypeScript · Canvas · [写真の出典とライセンス](THIRD_PARTY_NOTICES.md)

Tokyo on film · Photography by y_stone02
