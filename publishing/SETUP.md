# 身仕度 編集室 — 公式環境の導入状況

2026-12-25 00:15 JST時点。公式環境を有効化済み。承認済みの動作確認用2ページで、Cloudflare定期起動→自動公開→実配信全画像照合→自動取り下げと再配置まで成功。既存14号・最新2026-12を維持。公式UIのファイル選択から保存までのE2Eと実際の2027年1月号の予約・公開は未確認。詳細は末尾の完了記録を参照。

## 対象

- Repository: `mijitaku/mijitaku.github.io` / `main`
- 公開サイト: https://mijitaku.github.io/
- 初回対象: 2027年1月号。公開日は2026年12月28日の可能性がある（時刻は未確定）。
- 公式mainの準備基準: `e477273cacc31d0ae8dbf5f63cbcb4073d337c9f`
- トレーニング版の準備基準: `d9aa612c699ae129574f77b2ba23a0fe5119afa0`
- Worker: `mijitaku-editor-official` / https://mijitaku-editor-official.achievement1229.workers.dev/ 。既存のtraining Workerは変更していない。

## 実装

予約保存・取消・手動公開・日本時間の日時入力・スマホ確認画面はトレーニングで検証した実装を使用する。公式Workerと公開スクリプトには公式repositoryの固定チェックを置く。

公式サイトはActionsによるカスタムPagesビルドを使用している。公開workflowは予約反映→既存pages.ymlによるサイト/OGP生成と配置→目録および全画像の照合を順に行う。GITHUB_TOKENでのpushだけでは通常のpush workflowが起動しないため、pages.ymlをworkflow_callとして再利用する。pages.ymlのcheckoutはmainを取得し、公開直前の新しい画像と目録をビルドする。

予約がなければサイト再配置を省略する。反映待ちが残れば次回の定期実行でも再配置・照合する。全画像一致前はpublishedにしない。通常のmain pushによる既存Pages公開も継続する。

既存トップページ、目録、既刊画像、メンバー情報は導入時に変更しない。トレーニング用の予約・画像・テスト用公開workflowは移さない。publishingはPages配信物から除外する。ただし公式GitHub repositoryは公開なので、予約した未公開画像もrepository上では閲覧できる既存仕様である。

## 接続設定（実装は承認済み、認証設定を継続）

1. 専用Workerを作成し、確認されたworkers.dev URLを使用する。名前とURLが使用可能か確認する。
2. 公式repositoryだけにインストールするGitHub Appを用意する。必要権限はContents read/write、Actions read/write、必須Metadata read。ユーザー・組織の追加権限やWebhookは不要。Callbackは専用Workerの`/auth/callback`。
3. 専用Workerへ通常変数GITHUB_CLIENT_ID、Secret GITHUB_CLIENT_SECRETと新しいSESSION_SECRETを設定する。既存trainingのSecretsは変更しない。
4. 定期起動用に、owner=mijitaku・対象=mijitaku.github.ioのみ・Actions read/writeと必須Metadata readの期限付きfine-grained PATを用意し、専用WorkerのPUBLICATION_GITHUB_TOKENへ保存する。予定期限は2027-01-22。値や認証コードをチャット・Git・ログへ記載しない。
5. 公式コードを配置し、空の予約一覧、本人のログインと公式repository権限、空キューのworkflow動作、既存14号と最新2026-12を確認する。
6. PUBLICATION_ENABLED=true、SCHEDULED_PUBLICATION_ENABLED=true、Cron `7,22,37,52 * * * *`を設定し、wrangler.jsoncも実設定へ同期する。
7. 実Cloudflare scheduledのrunIdとGitHub workflow_dispatchを照合する。時刻通りの公開や5時間以内を保証しない。必要なら「今すぐ公開」で指定した予約のみを公開できる。
8. 本人が完成稿を2027-01として保存し、確定した12月28日の日時を指定する。保存された予約JSON・全ページ数・画像を確認する。予定前の公開は行わない。

## 検証結果と残る確認

- ローカル27テスト成功。既存21テストを公式向けに適合し、公開先固定1件と公開スクリプトの実Git動作5件を追加。
- 日時の分/秒/小数秒、未来・不正日時、取消除外、指定予約だけの手動公開、既存データ保持、画像コピー、再送、全画像照合、誤った公開先での停止を確認。
- 公開画像のネットワーク照合テストはローカルの模擬応答で実施。公式環境での実公開成功を意味しない。
- 生成Workerの構文確認とworkflow YAML解析が成功。実GitHub Actionsでの新しいworkflow連携、専用Worker、公式認証、本人のスマホ操作は配置後に確認する。
- trainingのスマホ保存成功・自動公開検証済みの記録はtraining/publishing/SETUP.mdが正。公式実環境の検証と混同しない。

## 2026-12-24の配置記録

- 公式への導入は利用者の「良いです」で承認済み。公式専用のGitHub App/PATの準備も承認範囲。トレーニングの既存認証や権限は変更しない。
- 初回配置完了commit: `1be96be5aa318c2e143c96ef7948edcbf440fb09`。18ファイルをGitHub UIで保存。Connectorで取得したblob SHAとローカルGit形式ハッシュが全件一致。既存index.htmlとsite-data.jsも準備前と同一（合計20ファイル照合）。
- Pagesビルドrun `51582175527`（push、Deploy Mijitaku）がsuccess。最初のpages.yml更新commitは`5ee4d13f2f6f90e48dd5cf56bfd9314599bf3ba2`。
- 空キューの手動確認run `51582268735`（workflow_dispatch）、apply job `159427002889` が21:11:34 JSTにsuccess。Validate and apply reservationsでテストと公開スクリプトが成功。予約なしのためdeploy/verifyはskipped。これは自動公開検証ではない。
- Cloudflare Workerコードは生成bundleを入力し、編集欄の全内容が69311文字で元bundleと一致。21:13:51 JSTにコードversion `aeb80535`をデプロイ。通常変数の追加後、互換性フラグ反映version `050234f6`が21:15:54 JSTに100%アクティブ。
- 実設定: REPOSITORY=mijitaku/mijitaku.github.io、PUBLICATION_ENABLED=false、SCHEDULED_PUBLICATION_ENABLED=false、Cronなし。認証Secretsはまだ設定していない。互換性日付は新規Worker既定の2026-12-24、fetch_redirect_errorを明示指定。wranglerも同じ日付に同期。
- 実 /health はservice=mijitaku-editor-official、configured=false、enabled=false。認証未設定に対応した停止状態を確認。
- 実サイトsite-data.jsの直接取得はクラウドブラウザのURLポリシーで拒否。迂回せず、今回の実サイト目録確認は未完了とする。リポジトリの目録・トップが同一であることとPagesビルド成功は確認済み。
- 新規GitHub App作成画面はConfirm access / Verify via email。本人確認を完了後、専用Appの作成・公式repoだけへのインストール・専用Secretsの保存を進める。
- 2027年1月号の紙面アップロード・日時確定・予約保存・実公開はまだ行っていない。trainingの12/30の予約は独立しており、公式導入の待機条件にはしない。

## 2026-12-24 23:04 JST 認証接続と有効化

- GitHubのメール本人確認後、専用App `mijitaku-official-editor`を作成（App ID6379026、公開識別子Client ID `Iv23li6LEDJCNI4AY5wI`）。owner=mijitaku、公式repository1件だけにインストール。Contents/Actions read-writeと必須Metadata readのみ。Webhook無効、ユーザー・組織権限なし。既存training Appは変更していない。Private keyは作成不要でインストール成功し、作成していない。
- OAuth用Secretと新規SESSION_SECRETを専用Workerに暗号化保存。version `c4aceb7a`、22:55:52 JST。
- 定期起動PAT `mijitaku-official-scheduler-20261224`（ID25521324）、owner=mijitaku・公式repository1件・Actions read/writeと必須Metadata read・ユーザー権限なし・2027-01-22期限を発行後詳細で確認。PUBLICATION_GITHUB_TOKENへ暗号化保存、version `364547f5`、22:58:59 JST。値はチャットやGitへ記録していない。既存trainingトークンは変更していない。
- 公式編集室のGitHub認証が成功し、「ログイン済み」と空の一覧を確認。認証済みGET /api/reservationsでjobs=[]を取得。
- PUBLICATION_ENABLED=trueを23:01:01 JST（version `5848f846`）、SCHEDULED_PUBLICATION_ENABLED=trueを23:01:34 JST（version `11651bd6`）にデプロイ。11651bd6が100%アクティブ。GET /api/reservationsのenabled=true、jobs=[]を確認。
- Cron `7,22,37,52 * * * *`を23:04 JSTごろ設定画面の「保存」まで実施。保存後に実行予定リンクを確認。GitHub schedule `11,26,41,56 * * * *`も有効。共通concurrency groupで直列化する。
- 初回実scheduledログとGitHub実行IDの照合を継続する。空キューの確認を自動での紙面公開成功とは表現しない。
- 公式でのファイル選択→紙面確認→予約保存E2Eは未確認。trainingで本人がスマホ保存できたことと区別する。2027-01完成稿のアップロードと公開日時確定は本人の次の操作。

## 停止と復旧

問題時は公式WorkerのPUBLICATION_ENABLED/SCHEDULED_PUBLICATION_ENABLEDをfalseにし、公式Publish reservations workflowを停止する。既存のDeploy Mijitaku workflowは維持する。すでに公開処理が始まった予約は停止だけで取り消されないため、該当commitと実サイトを確認して対応する。強制pushや画像/jobの削除は行わない。

## 参照

- https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows
- https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow


## 2026-12-24 公式テストの追加承認

- 利用者の「いいよん」で、動作確認用と明記した古い年月の2ページを公式に自動公開し、全ページ照合後すぐ一覧から外すテストを承認。画像・job記録は保持する。実際の2027年1月号とtraining予約は変更しない。
- 対象は2000-01、revision `20261224000000000000000000000001`。取消対照は2000-02、revision末尾02。紙面は専用に作成した別々の2画像。予約作成時刻の2分後を公開予定とする。
- Test official publicationのreserveは既存の画像保存・予約API関数を使い、再送と取消も確認する。公開workflowの手動起動はしない。通常の定期起動により公開する。
- Publish reservationsが全ページを照合してpublishedになった後、workflow_runでcleanupを実行。対象revision・作成者・folder・ページ数・latest維持・取消号未掲載・既存14号を検証し、2000-01だけを一覧から外す。その後既存pages.ymlを再利用して反映する。画像/jobは残す。
- cleanupの対象不一致・未公開・最新号変更・既存号欠落で停止する単体テスト3件を追加。予約作成と実自動公開はこれから確認する。
- この検証はbackendの保存処理と自動公開の確認。クラウドブラウザの/app.jsや実site-data.jsのアクセス制限は回避せず、UIファイル選択から保存までの成功とは表現しない。

## 2026-12-24 23:38 JST 自動起動照合・公式テスト予約

- 初回Cloudflare実scheduledは23:22:11.010 JST。httpStatus=200、runId `51603719939`、scheduledTime=1798122129000、requestId=b38f2561639d8710780299aef1e29510、version11651bd6-4418-47fa-a0b3-cbdbe8678269。GitHub同IDのworkflow_dispatch/successと一致。空キューの自動起動確認であり、紙面公開成功とは区別する。
- 追加script commit `a8bd33bfaf1e44aaceb0a9711cb9227bcbc3a9fb`、cleanupテストcommit `393c4255aaf8dabb7e690cb6c8a3173541543185`、workflow commit `c00bffa77240602cfb0b27b4f338e2ca2687e400`、承認記録commit `f582c1102cca8920f5a9d6e3fb659f73b60feef9`。4ファイルの保存済みblob SHAとローカル内容の一致を確認。追加分を含む30テスト成功。
- Test official publicationをreserve/mainで実行したrun `51606093617`はsuccess。画像保存・予約保存・再送・取消を実GitHubで確認。2000-01は23:36:37.274 JST作成、公開予定23:38:37.274 JST、2ページ、reserved。公開処理の手動起動は行っていない。
- 次は実際の自動公開によるpublished/全画像照合、その後のworkflow_run cleanupとPages再配置、一覧からテスト号消去を確認する。自動起動だけで継続確認を止めず、この追加テスト完了まで確認対象を更新済み。


## 2026-12-25 00:15 JST 公式実紙面テスト完了

- Cloudflareの実scheduledログは2026-12-24 23:52:10.868 JST、eventType=scheduled、httpStatus=200、runId `51608733840`、scheduledTime=1798123929000、requestId=784c7dcb1d7ae933e5bd66c139429e85、version11651bd6-4418-47fa-a0b3-cbdbe8678269。GitHubの同じrun ID、event=workflow_dispatch、Publish reservations/successと照合した。人による公開workflowの起動ではなく、Cloudflare scheduledからの自動起動である。
- 自動公開: https://github.com/mijitaku/mijitaku.github.io/actions/runs/51608733840 。apply job159515371666、deploy/build159515540526、deploy/deploy159515797397、verify159515969155がすべてsuccess。公開deployは23:53:16 JST完了。verifyの「Verify catalogue and every published page」が実サイト目録と全2ページのSHA256一致を確認し、予約JSONは23:53:32.687 JSTにpublished。予定23:38:37.274から確認完了まで14分55.413秒。この実測は将来の時間保証ではない。
- 自動取り下げ: https://github.com/mijitaku/mijitaku.github.io/actions/runs/51608980640 。event=workflow_run、test job159516191687、deploy/build159516546181、deploy/deploy159516782121がsuccess。published/folder/pages/createdBy、取消号未掲載、既存14号・最新2026-12維持、保存元/公開用画像一致の検証を通過し、2000-01だけを目録から除去。再配置は23:55:05 JST完了（published確認の約1分32秒後）。手動cleanupは不要だった。
- GitHub mainの目録は既存14号・最新2026-12を維持、2000-01/2000-02なし。01はpublished、02はcancelledのjob記録を保持。両予約のstaging画像と01の公開用画像2枚も保持、取消02の公開folderなし。保存元と公開用のblob SHAは1ページ目f6468383272c33be121736e80acdcab0e32882de（17168 bytes）、2ページ目bd1566788fb3f198ecde777394ef94131db05c62（16156 bytes）で一致。
- 00:14 JSTごろ通常の公式トップ、Back Number、最新号ビューアをブラウザで直接確認。トップは2026-12、Back Numberは既存13号、ビューアの号選択は既存14号で、テスト2000-01/02なし。最新号表紙は1600x2263で読み込み完了。これは取り下げ後の画面確認であり、公開中テスト2ページの直接目視ではない。テスト全ページの実配信一致は上記既存verify workflowの自動照合結果による。
- /app.jsと実/site-data.jsの直接取得に対するクラウドブラウザのポリシー拒否は回避していない。公式UIのファイル選択→確認→保存E2Eは引き続き未確認。backend保存処理・自動公開・全画像照合・自動取り下げの成功と区別する。
- 実際の2027年1月号・他の予約・training環境・既存Secrets/権限は変更していない。PUBLICATION_ENABLED/SCHEDULED_PUBLICATION_ENABLED=trueと定期公開を維持し、このテストの継続確認を終了する。


## 2026-12-29 公式編集室プレビューのページ送り修正

- 利用者から提供されたChrome Consoleで、about:srcdoc内のhistory.replaceStateがSecurityErrorとなり、最初のページ送り後にturningの解除まで到達せず停止することを確認。
- publishing/web/preview.htmlのrenderからURL履歴の書き換え1箇所を除去。プレビューのページ状態はメモリ内で保持し、公開サイトのviewerは変更していない。
- GitHub保存内容が意図した一文置換と完全一致することを確認。JavaScript構文検証と、history.replaceStateが例外になる模擬環境で1,2,4,2,1,50ページのrenderおよび先読み継続の6回確認が成功。実ChromeのクリックE2Eとは区別する。
- Cloudflare公式Workerの既存bundleに同一の一文置換だけを適用。69345文字の入力全体一致を確認してデプロイし、version 6a2adb15がアクティブ/最新になったことを確認。認証、Secrets、通常変数、予約、紙面、trainingは変更していない。
- クラウドブラウザの既知の/app.jsアクセス制限は回避していない。実際の50ページでの左右矢印操作は利用者のブラウザで確認を依頼する。
