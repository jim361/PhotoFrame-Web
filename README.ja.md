<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <strong>日本語</strong></p>

# PhotoFrame Web 1.0.0

インストール不要で、写真にフレームと撮影情報を添えられるブラウザー用エディター。

**[ブラウザで編集](https://jim361.github.io/PhotoFrame-Web/)** · [オフライン HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.0/PhotoFrame-Web-1.0.0.html) · [スタート画面](docs/assets/readme/web-start.png) · [レイアウト処理](src/frame-ui/solverCanvas.ts) · [ビルドと検証](docs/BUILD.md)

[![写真を開く前のPhotoFrame Webの画面](docs/assets/readme/web-start.png)](docs/assets/readme/web-start.png)

## 自分の写真にフレームを適用する

- **写真を開く** · JPGまたはPNGを選択するか、作業画面にドラッグします。
- **フレーム** · 右側のフレームを選ぶと、下の作例のレイアウトが適用されます。
- **表示** · 撮影情報やタイトル、撮影者名を入力すると自動で配置されます。
- **配置** · プレビュー上で文字やロゴをドラッグするか、矢印キーで移動します。別のフレームに切り替えて戻っても、調整した位置は保持されます。
- **出力と書き出し** · 比率と余白を決め、1枚はJPEG・PNG、複数枚はZIPで保存

一覧で選んだ写真は、仕上がりを確認してから書き出せます。フレームを一括適用した後は、通知からプレビューを開くと、変更された写真だけを保存できます。

## フレームごとの標準レイアウト

東京と箱根で撮影した5枚の作例はこのREADMEでご覧いただけます。ウェブ版とオフラインHTMLには作例の写真は含まれません。

<p align="center">
  <a href="docs/assets/readme/skytree-cover.jpg"><img src="docs/assets/readme/skytree-cover.jpg" width="31.36%" alt="東京スカイツリーの上の青空に TOKYO と大きく記した雑誌の表紙"></a>
  <a href="docs/assets/readme/crossing-bar.jpg"><img src="docs/assets/readme/crossing-bar.jpg" width="28.73%" alt="イチョウ並木の写真の下に撮影情報とカラーパレットを配置"></a>
  <a href="docs/assets/readme/tower-band.jpg"><img src="docs/assets/readme/tower-band.jpg" width="37.91%" alt="東京タワーの赤い光に合わせた縦帯"></a>
</p>
<p align="center"><strong>Tokyo on film</strong> &nbsp; / &nbsp; 雑誌の表紙・情報バー・縦帯</p>

<p align="center">
  <a href="docs/assets/readme/sunset-blur.jpg"><img src="docs/assets/readme/sunset-blur.jpg" width="63.5%" alt="夕暮れの街の色をぼかして背景に広げたフレーム"></a>
  <a href="docs/assets/readme/hakone-instant.jpg"><img src="docs/assets/readme/hakone-instant.jpg" width="34.5%" alt="箱根の紅葉の下に撮影情報と撮影者名を配置したインスタント写真風の白い縁取り"></a>
</p>
<p align="center">背景ぼかし・縁取り</p>

箱根の作例には**縁取り**を選びます。左下にカメラ・レンズ・フィルム、下部中央に撮影者名と登録したロゴが入ります。外側に黒い余白を付けるには **出力 → 4:5** を選択してください。

## 同じフィルムから選んだ複数の写真

- **撮影情報のプリセット** · 一度入力した情報を選択した写真にまとめて適用
- **スタイル** · 作例のタイトルを引き継がず、レイアウトを再利用
- **端末内で処理** · 写真は外部に送信されません。ページを更新する前に書き出してください。
- **ロゴの登録** · 使用権のあるPNGを登録し、一覧から選択します。カメラ名や撮影情報による自動選択はありません。オフライン版のロゴは現在のタブでのみ有効です。

編集画面は韓国語です。[Windows版PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)では、トリミング、水平補正、フィルムスキャンの修復もできます。

React · TypeScript · Canvas · [写真の出典とライセンス](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
