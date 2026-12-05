# 来訪の記憶（Issue #191）

1回の訪問の中の文脈は Cloudflare D1 に置き、来訪をまたぐ関心は Supabase の新しいテーブルに置く。共有の解説キャッシュ（`artwork_guides`）と、聴取から更新される好みベクトル（`preference_embedding` / `preference_embedding_nv`）は変更しない。埋め込みモデルも切り替えない。関心ベクトルは、いま有効な `EMBEDDING_PROVIDER` とモデル名が一致するときだけ推薦クエリに混ぜる。

## セッション（短期）

来訪の開始時に `POST /api/session` が UUID を発行する。ブラウザはそれを `sessionStorage`（`art_free_guide_session_id`）に置く。同じタブの再読み込みは同じ ID を送り、サーバは失効前なら同じ行を返す。別タブは別の訪問になる。

失効は発行時刻から 24 時間で、最終操作では延びない。期限を過ぎた行は読み取りで無視し、次の書き込みで子行ごと削除する。

保存するもの:

- `visitor_sessions` — プロファイル ID、`anonymous` / `account`、発行時刻、失効時刻
- `session_views` — その訪問で開いた作品
- `session_questions` — その訪問の質問と回答（各 500 文字まで、直近 8 件をプロンプトに使う）

`/api/ask` はセッションがあるとき、回答の前にこの訪問の作品と質問をプロンプトへ足す。回答できた通常の質問は、従来どおり `artwork_questions` にも残す。`deep_dive` は共有の質問アーカイブと同じくセッションの質問には入れない。プロンプト用の文脈としては読む。

D1 が無い、または ID が期限切れでも、質問への回答自体は従来どおり返す。

## 長期記憶

質問の回答が画面に出たあと、ブラウザが `POST /api/memory` を呼ぶ。抽出は現行の質問用モデル（`getLLMProvider('ask')`）で、関心の名詞句だけを残す。質問文と回答文そのものは Supabase に置かない。

- `visitor_memories` — プロファイル ID、scope、関心句（40 文字まで、scope あたり 12 件）
- `visitor_interest_embeddings` — その関心句を現行の埋め込みモデルで `passage` として埋め込んだベクトル。`provider` と `model` を一緒に保存する

読み取りの範囲:

- `anonymous` は自分の `anonymous` 行だけ
- `account` は同じプロファイル ID の `account` 行と、ログイン前にその行へ付いた `anonymous` 行
- 別デバイスの匿名プロファイルは別の ID なので見えない

推薦（`/api/recommendations`）は、モデルが一致する関心ベクトルがあるときだけクエリ時に混ぜる。関心が無いときの重みは従来のまま（作品 0.6、好み 0.4）。好みベクトルの列は更新しない。

再訪時の一文は `GET /api/memory` の `preface` で、共有ガイドの外に出す。ガイド本文のキャッシュキーは変えない。

どちらも RLS を有効にし、`anon` / `authenticated` からは剥がして `service_role` だけが読み書きする。

## 適用

```bash
npx wrangler d1 migrations apply artfreeguide_db_trial --remote --env staging
npx wrangler d1 migrations apply artfreeguide_db_trial --remote --env production
```

Supabase は `supabase/migrations/010_visitor_memories.sql` を、既存マイグレーションの続きとして SQL Editor で実行する。未適用のあいだはセッション API が 500 になり、関心の読み書きは空で戻る。解説の再生と既存の推薦は止まらない。

## 確認

ローカルでは `npx vitest run src/lib/visitorSession.test.ts src/lib/visitorMemory.test.ts src/app/api/ask/route.test.ts src/app/api/session/route.test.ts src/app/api/memory/route.test.ts` と `npx tsc --noEmit`。

ステージングではマイグレーション適用後に、同じタブで作品を開いて質問し、続く質問のプロンプト用データが D1 の `session_questions` に増えること、別プロファイルの ID ではそのセッションを読めないこと、`POST /api/memory` のあと `visitor_memories` に関心句だけが入り質問文は入らないこと、を見る。24 時間後（または `expires_at` を過去にした行）は続きの質問から外れる。
