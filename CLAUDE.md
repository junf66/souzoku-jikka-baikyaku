# 相続した実家売却（jikka-uru.jp）作業手順

## サイト概要
- URL: https://jikka-uru.jp/ （独自ドメイン、`CNAME`）
- 内容: 相続した実家の売却目安診断ツール（TOP）＋ 地域別参考相場ページ（47都道府県＋主要13都市）
- 静的HTML（WordPressではない）

## 公開の仕組み
- GitHub Pages（legacy）で **`main` ブランチの直下** を公開
- 作業ブランチ `claude/inherited-home-diagnostic-mvp-4GXhW`（GitHub上の既定ブランチ）と `main` を同じ内容に保つ
- 本番反映 = `main` への push。**ユーザーのOKを得てから**行う

## フォルダ構成
| 場所 | 中身 |
|---|---|
| `index.html` / `script.js` / `styles.css` | TOPの診断ツール |
| `areas/<県>/index.html`, `areas/city/<市>/index.html` | 地域ページ（自動生成。手で直さない） |
| `build/generate-areas.mjs` | 地域ページを作るスクリプト（テンプレートはここを直す） |
| `build/fetch-reinfolib.mjs` | 国交省 不動産情報ライブラリから取引データ取得 |
| `data/` | 都道府県・都市・取引データ |
| `.github/workflows/` | データ更新ワークフロー（手動実行） |
| `guide/<記事名>/index.html` | 記事ページ（手書き）。追加したら `index.html`・`sitemap.html`・`sitemap.xml` にもリンクを足す |
| `sitemap.xml` / `robots.txt` | Search Console用 |

## 地域ページの再生成
```
node build/generate-areas.mjs
```

## テスト（地域ページの相場表示）
```
node --test build/test-areas.mjs
```
- 相場の数字のそばに「集計した市区町村・種類・取引時期・件数・取得日」が出ているか、JSONリンクの件数が実ファイルと合っているかを確認する

## Search Console 振り返り（読み取りのみ）
```
python -X utf8 C:\Users\furus\Documents\gsc-reader\gsc.py query https://jikka-uru.jp/ 60 pages
python -X utf8 C:\Users\furus\Documents\gsc-reader\gsc.py query https://jikka-uru.jp/ 60 queries
```
- `sites` や引数なしでは実行しない（全サイトが出るため）
- gsc_client.json・token.json・.env の中身は表示しない
