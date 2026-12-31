<p align="right"><a href="README.md">한국어</a> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <strong>日本語</strong></p>

# PhotoFrame Web 1.0.1

ブラウザで写真にフレームを付け、撮影に使ったカメラ・レンズ・フィルムを記録できます。

**[ブラウザで編集](https://jim361.github.io/PhotoFrame-Web/)** · [オフライン HTML](https://github.com/jim361/PhotoFrame-Web/releases/download/release-1.0.1/PhotoFrame-Web-1.0.1.html) · [スタート画面](docs/assets/readme/web-start.png) · [レイアウト処理](src/frame-ui/solverCanvas.ts) · [ビルドと検証](docs/BUILD.md)

[![東京の夕景に背景ぼかしを適用し、右側で同じ写真のフレームを比較している画面](docs/assets/readme/web-editor.png)](docs/assets/readme/web-editor.png)

## 自分の写真にフレームを適用する

編集画面は韓国語です。操作手順には画面に表示される韓国語の名称を併記しています。

- **写真を開く（사진 열기）** · JPGまたはPNGを選択するか、作業画面にドラッグします。
- **フレーム（프레임 → 사진）** · 自分の写真で5種類の仕上がりを比較できます。上の画面では「背景ぼかし（흐린 배경）」を使っています。
- **表示（표시）** · 「촬영 정보」でカメラ・レンズ・フィルムを、「글·로고」でキャプションと撮影者名を入力します。
- **配置（배치）** · 文字やロゴをドラッグして位置を調整します。別のフレームに切り替えて戻っても、調整した位置は保持されます。
- **出力（출력）** · 縦横比と余白を決めて「내보내기」を押します。1枚ならJPEGまたはPNG、複数枚ならZIPで保存できます。

## フレーム下部を拡大して文字やロゴを動かす

「프레임 → 정보 바」で情報バーを選び、「표시 → 글·로고」で `TOKYO` と入力します。プレビュー下の「하단 확대」を押してから「배치」タブを開くと、小さな文字も拡大して位置を調整できます。

[![東京駅前の写真の下にある情報バーを拡大し、TOKYOの文字を選択した配置画面](docs/assets/readme/web-placement.png)](docs/assets/readme/web-placement.png)

- **微調整** · 拡大表示した部分で文字やロゴをドラッグすると、全体のプレビューにも反映されます。移動した項目をもう一度クリックすると、矢印キーで微調整できます。
- **タブの切り替え** · 表示・配置・出力を切り替えても、写真と拡大部分の位置は変わりません。「배치 완료」を押すと直前のタブに戻ります。
- **表示設定** · ブラウザは拡大表示のオン・オフを記憶します。端末で動きを減らす設定を有効にすると、右側のタブを切り替える際の選択枠の移動やアイコンの拡大アニメーションがオフになります。

## フレームごとの標準レイアウト

東京と箱根で撮影した5枚の作例です。ウェブ版もオフラインHTMLも、写真を開く前は空の作業画面が表示されます。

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

箱根の作例には「縁取り（테두리）」を選びます。左下にカメラ・レンズ・フィルム、下部中央に撮影者名と登録したロゴが入ります。外側に黒い余白を付けるには「출력 → 4:5」を選びます。

## 複数の写真に同じ設定を適用する

- **撮影情報のプリセット（롤 프리셋）** · 同じフィルムで撮影した写真を選び、撮影情報をまとめて適用できます。
- **スタイル（내 프레임 스타일）** · レイアウトを保存して再利用したり、「프레임 일괄 적용」で複数の写真にコピーしたりできます。
- **仕上がりの確認（선택한 완성본 모아보기）** · 一覧で選んだ写真を確認して書き出せます。一括適用後の通知から「미리보기」を開くと、変更された写真だけを保存できます。

## 写真とロゴの保存

- **写真** · 処理は端末内で行います。ページを更新したりタブを閉じたりすると写真と編集履歴が消えるため、先に書き出してください。
- **ロゴ** · 「표시 → 글·로고 → 로고 추가」で使用権のあるPNGを登録し、一覧から選びます。カメラ名による自動選択はありません。オフラインHTMLのロゴは現在のタブでのみ有効です。

[Windows版PhotoFrame Studio](https://github.com/jim361/PhotoFrame-Studio)では、トリミング、水平補正、フィルムスキャンの修復もできます。

React · TypeScript · Canvas · [写真の出典とライセンス](THIRD_PARTY_NOTICES.md)

Japan on film · Photography by y_stone02
