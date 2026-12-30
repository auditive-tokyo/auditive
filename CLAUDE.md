# Auditive

## 📁 Project Structure

```
src/
├── api/            # API呼び出し関数（fetch ラッパー）
├── auth/           # Authentication context & routes
├── components/
│   ├── Content/    # Page creation, editing, display
│   ├── Menu/       # Navigation system
│   └── CyberCursor/  # Custom cursor effect
├── hooks/          # Custom hooks (useSiteSettings, usePageIndex)
├── lib/
│   ├── amplify/    # AWS Amplify configuration (Cognito auth only)
│   └── pagePath.ts # ページの URL（?p=）の組み立てと解決
└── types/          # TypeScript definitions
```

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph Browser["ブラウザ (React + Vite SPA / GitHub Pages)"]
        subgraph PublicView["公開ビュー（未認証の訪問者 / 誰でも）"]
            View["ページ閲覧 / Menu"]
            MD["Markdown → HTML レンダリング"]
            ContactUI["お問い合わせフォーム"]
        end
        subgraph AdminView["管理ビュー（Cognito 認証済みの管理者のみ）"]
            Editor["ページ作成・編集・削除 / メニュー並べ替え"]
            Amplify["Amplify (認証トークン取得)"]
        end
    end

    subgraph AWS["AWS (ap-northeast-1)"]
        APIGW["API Gateway (REST, stage: prod)"]
        Cognito["Cognito User Pool (管理者のみ / セルフサインアップ無効)"]

        subgraph Lambdas["Lambda"]
            CRUD["content_crud"]
            CONTACT["contact_form"]
        end

        subgraph Data["データストア"]
            DDBContent[("DynamoDB: content-table<br/>正 (source of truth)")]
            DDBConfig[("DynamoDB: site-config")]
            DDBRate[("DynamoDB: rate-limit")]
            S3[("S3: auditive-content-bucket (非公開 / Block Public Access)<br/>markdown / contents-list.json / site-config.json")]
            S3Media[("S3: 画像 (auditive-media スタック / 非公開)<br/>images/YYYY/MM/uuid.webp")]
        end
        CF["CloudFront (画像の配信 / OAC)"]
    end

    Zoho["Zoho SMTP (メール送信)"]

    %% --- 公開読み取り (認証不要 / API GW が非公開 S3 をプロキシ) ---
    View -- "GET /contents, /contents/{id}, /site-config" --> APIGW
    APIGW -- "AWS 統合 + IAM ロールで GetObject" --> S3
    S3 -- "オブジェクト本文" --> APIGW
    APIGW -- "markdown / JSON (Cache-Control 5分)" --> MD

    %% --- お問い合わせ (認証不要) ---
    ContactUI -- "POST /contact" --> APIGW
    APIGW --> CONTACT
    CONTACT -- "レートリミット" --> DDBRate
    CONTACT -- "メール送信" --> Zoho

    %% --- 管理者ログイン ---
    Amplify -- "ログイン" --> Cognito
    Cognito -- "ID トークン" --> Amplify

    %% --- 管理者書き込み (Cognito 認可が必須) ---
    Editor -- "POST/PUT/DELETE /admin/* + ID トークン" --> APIGW
    APIGW -- "Cognito Authorizer で検証" --> CRUD
    CRUD -- "書き込み (正)" --> DDBContent
    CRUD -- "menu order / default page" --> DDBConfig
    CRUD -- "write-through (md + 一覧 JSON)" --> S3

    %% --- 画像 ---
    Editor -- "POST /admin/image-upload → 署名付き POST を受け取る" --> APIGW
    Editor -- "画像を直接アップロード" --> S3Media
    View -- "画像を表示" --> CF
    CF -- "OAC で GetObject" --> S3Media
```

### データフロー概要

> ブラウザ内は同一の React SPA だが、機能面では **公開ビュー（未認証の訪問者：閲覧・お問い合わせ）** と **管理ビュー（Cognito 認証済みの管理者：作成・編集・削除・メニュー並べ替え）** に分かれる。メニューからのアイテム追加・編集・削除など `/admin/*` を叩く操作はすべて Cognito のログインが前提で、API Gateway 側の Cognito Authorizer でトークンが検証される。

- **公開読み取り**: フロント → API Gateway → **S3 の AWS 統合**（Lambda を経由しない）。S3 バケットは非公開（Block Public Access 全ブロック）で、API Gateway が実行用 IAM ロールでサーバー側から `GetObject` し、その本文をクライアントへ返す。**署名付き URL も公開バケットも使わない**。生の markdown / JSON を返し、クライアント側で HTML にレンダリング。
- **管理者書き込み**: フロント（Cognito 認証）→ API Gateway `/admin/*` → `content_crud` Lambda → **DynamoDB（正）** に保存し、**S3 へ write-through**（`contents/{id}.md` と一覧 `contents-list.json`）。
- **画像**: 置き場所は `auditive-media` スタック（`cdk/media_stack.py`）の非公開バケットで、配信は CloudFront（OAC）。管理画面で画像をドロップ・貼り付け・「Add image」すると、ブラウザで長い辺 2000px の WebP に縮めて（EXIF も消える。GIF はそのまま）、`/admin/image-upload`（Cognito 必須）で `content_crud` から署名付き POST をもらい、S3 に直接上げる。本文には CloudFront の URL で `![](...)` が入る。SVG は受け付けない。上限 10MB。`index.html` の CSP の `connect-src` に S3 のエンドポイントを入れてある。本文から消した画像は S3 に残る（掃除はしない）。大きさと配置は URL の後ろに `#w=30&sw=100&align=center`（`w` は本文の幅に対する %、`sw` は 640px 未満のスマホでの %で、無ければ `w` と同じ。配置は left / center / right で PC とスマホ共通、文章は回り込ませない）で残し、管理画面の Preview で画像をクリックして、PC / SP を切り替えながら、つまみのドラッグとボタンで変える（`src/components/Content/shared/imageLayout.ts`、`EditableImage.tsx`）。
- **DSP 製品の配布ファイル**: `auditive-dsp` スタック（`cdk/dsp_stack.py`）の非公開バケット `auditive-dsp-downloads` に、`<製品>/<バージョン>/<ファイル名>` と `<製品>/latest.json`（最新版の情報）の形で置く。上げるのは各製品のリポジトリのリリース処理で、OIDC で `auditive-<製品>-release` ロールを引き受ける（自分のフォルダへの `s3:PutObject` だけ）。製品を足すときは `_add_release_role` を1行足し、そのリポジトリの環境 `release` を `release` ブランチ限定にしておく。
- **DSP 製品の登録とダウンロード**: 製品ページの本文に ` ```download ` ブロック（`product: boombaby`）を書くと登録フォームが出る。登録すると `/?p=download`（ダウンロードページ）に移り、同じページのリンクをメールでも送る。ボタンを押すたびに `dsp_download` Lambda が `latest.json` を読み、5分間有効の S3 の署名付き URL を返す。
  - **メールアドレスとトークンはログに出さない**（例外の中身にも入るので、種類だけを書く）。トークンは URL の `#` の後ろに入れ、`index.html` の先頭のスクリプトが Google アナリティクスより先に `sessionStorage` へ移して消す。
  - お知らせの希望は、メールにだけ入れた別のトークンで、ページのボタンを押して確認するまで有効にしない（`news_confirmed_at`）。お知らせを送るときは、これがある人だけに送る。
  - 登録用のテーブル `auditive-dsp-registrations` のキーは `lambda_functions/dsp_download/app.py` の先頭にある。削除を頼まれたら `EMAIL#<アドレス>` を Query して、その項目と、`TOKEN#…` の項目が指すトークンを消す。
  - メールは `dsp_mail` Lambda が Zoho から送る。無料プランの上限（1時間に 50〜500 通で変動）があるので、1時間に 40 通で止めている。止まっても登録とダウンロードはできる。
  - 製品を足すときは `dsp_download/app.py` の `PRODUCTS` と `src/lib/dspProducts.ts` の両方に足す。
  - 保存期間やバックアップの日数を変えたら、プライバシーポリシー（`src/components/Content/Privacy/privacy.md`）も直す。
- **Lambda のテスト**: `lambda_functions/tests`（pytest と moto。AWS にはつながらない）。`pip install -r lambda_functions/tests/requirements.txt` のあと `pytest lambda_functions/tests`。CI は `lambda-tests.yml`。
- **お問い合わせ**: フロント → API Gateway `/contact` → `contact_form` Lambda → レートリミット確認後、Zoho SMTP でメール送信。
- **認証**: Cognito User Pool（管理者のみ、セルフサインアップ無効）。フロントは Amplify 経由でトークンを取得し `/admin/*` 呼び出しに付与。
- **ページの URL**: `/?p=<親メニューの slug>/<slug>`（親が無ければ `/?p=<slug>`、slug が無ければ ID）。デフォルトのページだけは `?p=` を付けずトップ（`/`）で表示する（`App.tsx` の `urlFor`）。パスにしないのは GitHub Pages が直接開いたパスを 404 で返すため。ページは**最後の区切りだけ**で特定するので slug はサイト全体で一意（Lambda が 409 で弾く）で、親を組み替えても古いリンクは開き、正しい URL に書き換わる。規則は `src/lib/pagePath.ts` と `content_crud/app.py` の2か所で同じにしておくこと。
- **メニュー**: ヘッダーの下の帯に横並びで出し、1行に入りきらないときだけハンバーガー（引き出し）にする。項目数や画面幅では決めず、実際の幅を測る（`src/components/Menu/hooks/useFitsInOneRow.ts`）。下書き・ページの作成・並べ替え・ログアウトは引き出しにだけあるので、ログイン中はハンバーガーをいつでも出す。
- **親メニューのページ**: 親メニューを開くと、子ページをカルーセルで見せる（`src/components/Content/ParentPage/`）。画像は子ページの本文の最初の画像、説明は最初の段落を自動で使い（`src/lib/pagePreview.ts`）、画像が無ければページ名を書いたカードにする。アイキャッチを設定する機能は無い。
- **本文のリンク**: 外のサイトは新しいタブ、`auditive.tokyo` の中は今のタブで開き、ページなら読み込み直さずに切り替える（`src/components/Content/shared/ContentLink.tsx`）。編集画面の Preview だけは、保存していない内容が消えないように、どれも新しいタブで開く。`linkcard` で自分のページを指すときは `url` だけでよく、書いていない画像・タイトル・説明はカルーセルと同じ規則でそのページから補う（`LinkCard.tsx`）。
- **動画**: 管理画面で YouTube の URL を貼って「Video」を選ぶと、本文に ` ```video ` ブロック（`url` と `title`）が入る。表示はサムネイルだけで、押したらその場で `youtube-nocookie.com` のプレーヤーに切り替える（`VideoCard.tsx`）。縦長か横長かは URL の形（`/shorts/` か）で決まる。Instagram と TikTok は未対応（サムネイルの URL に期限があるため）。`index.html` の CSP の `frame-src` にプレーヤー、`connect-src` にタイトルを取る先を入れてある。
- **サイトマップ** `sitemap.xml` は `scripts/generate-sitemap.ts` が公開 API（`/contents` と `/site-config`）から作る。URL の組み立ては `src/lib/pagePath.ts` をそのまま使う（Node 22.18 以上で `.ts` をそのまま実行）。作るのは本番へのデプロイ時（`deploy.yml`）と毎日 03:00 JST（`sitemap.yml`、変わっていれば gh-pages に commit）。後者の API の URL はリポジトリの変数 `API_BASE_URL`。親メニューは公開中の子ページがあれば載せる。
- **公開一覧 `contents-list.json`** は本文を持たないが、親メニューには `isParentMenu` と `children` を載せる。親子の判定は本文の JSON を読むので、載せないとログインしていない訪問者に親メニューが普通のページに見える（2026-05〜12 はそうなっていた）。

> 補足: S3 は読み取り高速化のためのレイヤーで、コンテンツの正 (source of truth) は DynamoDB。Lambda が書き込み時に両者を同期している。
