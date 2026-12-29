# ArtFreeGuide マルチTTS保存・継続ブラッシュアップ仕様書 (`docs/tts-spec.md`)

- **ステータス**: Draft (v1.0)
- **関連ドキュメント**: [`docs/opus-tts-plan.md`](./opus-tts-plan.md)
- **対象範囲**: 音声ガイド（ナレーション）のマルチTTS事前生成、R2/D1保存、品質ランク管理、聴き比べ・昇格、フィードバック連動の継続的ブラッシュアップ

---

## 1. 背景と目的

ArtFreeGuide の音声ガイドは現在、事前生成した Ogg/Opus 音声を Cloudflare R2（`artfreeguide-audio`）に保存・配信し、未生成作品や追記セグメントでは Web Speech API へフォールバックする構成をとっている。

本仕様書は、以下の要件を満たす **「無課金・課金の複数TTSを柔軟に併用し、音声を保存しながら継続的にブラッシュアップできる基盤」** を定義する。

1. **マルチTTS共存**: 無課金TTS（広く全作品をカバーするベースライン）と、課金・高品質TTS（名画・ツアー・人気作向け）を複数プロバイダ・複数ボイスで同一作品に並存保存できること。
2. **デプロイ不要の差し替え（昇格・ロールバック）**: 聴き比べたうえで、どのバージョンを本番配信するかをポインタ（`latest.json`）切替のみで即時反映・巻き戻しできること。
3. **継続的ブラッシュアップ循環**: 閲覧数・ツアー重要度・鑑賞者フィードバック・解説文の改訂（`contentHash` 変化）に応じて「次に磨き上げるべき作品」を可視化し、段階的に音声品質を引き上げ続けられること。

---

## 2. TTS ティア（品質ランク）とプロバイダ体系

音声の役割とコスト構造を明確にするため、TTS を 4 つのティアに分類する。

| Tier | 役割 | 主なプロバイダ / モデル | 実行方式 | 想定ユースケース |
|---|---|---|---|---|
| **Tier 0** | 即時フォールバック | **Web Speech API**（ブラウザ内蔵） | クライアント即時 | R2未生成作品、Q&A/深掘り追記、Safari `< 18.4` |
| **Tier 1** | 無課金ベースライン | **`edge-tts`**（Keita / Nanami 等、新規追加）<br>**Gemini Flash TTS (Free)** (`--key-tier=free`) | ローカル/バッチ事前生成 → R2 | 未生成作品の迅速な網羅、解説改訂直後の暫定音声 |
| **Tier 2** | 準高品質・低コスト | **Gemini Flash TTS (Tier 1)** (`--key-tier=primary`)<br>**Azure AI Speech Neural** | ローカル/バッチ事前生成 → R2 | 中核カタログ、多言語（en/fr/zh/es）拡充 |
| **Tier 3** | プレミアム（高表現力） | **ElevenLabs** (`eleven_v4` 等)<br>その他将来の高品質商用TTS | ローカル/バッチ事前生成 → R2 | ツアー収録作、名画、再生数・評価上位作、展示タイアップ |

### 設計ルール
- **Workers 非対応エンジンの扱い**: Edge TTS 等の WebSocket カスタムヘッダー要件があるエンジンは Cloudflare Workers 上でリアルタイム実行しない。**必ずバッチ（Node）で事前生成し、Ogg/Opus 化して R2 に保存**する。
- **ライセンス区分の明示**: 無料枠で商用利用権が付かないプロバイダ（例：ElevenLabs Free 枠）は `commercialOk: false` として記録し、`production` 昇格時に誤って採用されないようガードする。
- **再生速度の最適化**: 事前生成TTS（Tier 1〜3）は [`src/lib/ttsSpeed.ts`](../src/lib/ttsSpeed.ts) に従い `1.0x` をデフォルトとし、Web Speech API（Tier 0）のみ言語別の既定速度（日本語 `1.5x`〜`1.7x` 等）を適用する。

---

## 3. ストレージ & データモデル設計

### 3.1 Cloudflare R2 レイアウト（既存仕様を維持・活用）

既存の [`docs/opus-tts-plan.md`](./opus-tts-plan.md) のキー構造を維持する。

```text
narration/{NARRATION_ENV}/{artworkId}/{locale}/{mode}/{contentHash}/latest.json
narration/{NARRATION_ENV}/{artworkId}/{locale}/{mode}/{contentHash}/{voiceConfigHash}/manifest.json
narration/{NARRATION_ENV}/{artworkId}/{locale}/{mode}/{contentHash}/{voiceConfigHash}/audio.opus
```

- **`contentHash`**: 正規化済み解説テキスト（`composeGuideModeText`）の SHA-256 先頭16文字。解説文がブラッシュアップされると自動で別キーになり、古い音声の誤再生を防ぐ。
- **`voiceConfigHash`**: `{ provider, modelId, voiceId, outputFormat, voiceSettings }` の SHA-256 先頭16文字。同じ解説文に対して複数TTS・複数ボイスの音声を不変オブジェクトとして並存保存できる。
- **`latest.json`**: 現在その `(artworkId, locale, mode, contentHash)` で本番配信する `voiceConfigHash` を指すポインタ。

### 3.2 `manifest.json` 拡張フィールド（後方互換）

既存の `version: 1` スキーマを壊さず、以下の任意メタデータを追加可能にする。

```json
{
  "version": 1,
  "artworkId": "sunflowers",
  "canonicalTitle": "ひまわり",
  "canonicalArtist": "フィンセント・ファン・ゴッホ",
  "locale": "ja",
  "mode": "standard",
  "contentHash": "a1b2c3d4e5f60718",
  "voiceConfigHash": "9f8e7d6c5b4a3210",
  "provider": "gemini",
  "modelId": "gemini-3.8-flash-lite-tts",
  "voiceId": "Kore",
  "outputFormat": "ogg_opus_48000",
  "durationMs": 142300,
  "byteLength": 1140200,
  "segments": [],
  "createdAt": "2026-12-08T00:00:00.000Z",

  "tier": 1,
  "commercialOk": true,
  "label": "Gemini Flash (Free) - Kore",
  "notes": "初期ベースライン生成"
}
```

### 3.3 D1 インデックス設計（新規マイグレーション `d1/migrations/0009_narration_tracks.sql`）

R2 の `list()` だけでは「どの作品がどのティアで何バージョン持っているか」「解説文更新により音声が陳腐化した作品」を高速に集計できないため、D1 に軽量インデックスを持つ。

```sql
CREATE TABLE IF NOT EXISTS narration_tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  env TEXT NOT NULL,                 -- 'staging' | 'production'
  artwork_id TEXT NOT NULL,
  canonical_title TEXT NOT NULL,
  canonical_artist TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL,
  mode TEXT NOT NULL,                -- 'short' | 'standard' | 'deep'
  content_hash TEXT NOT NULL,
  voice_config_hash TEXT NOT NULL,
  provider TEXT NOT NULL,            -- 'edge-tts' | 'gemini' | 'azure' | 'elevenlabs' | ...
  model_id TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  tier INTEGER NOT NULL DEFAULT 1,   -- 1 | 2 | 3
  commercial_ok INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  byte_length INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 0, -- latest.json と一致する現行採用版 = 1
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  promoted_at TEXT,
  UNIQUE(env, artwork_id, locale, mode, content_hash, voice_config_hash)
);

CREATE INDEX IF NOT EXISTS idx_narration_tracks_lookup
  ON narration_tracks (env, artwork_id, locale, mode, is_active);

CREATE INDEX IF NOT EXISTS idx_narration_tracks_tier
  ON narration_tracks (env, locale, mode, tier, is_active);
```

- **整合性ポリシー**: 配信の唯一の正（Source of Truth）は引き続き **R2（`latest.json` + `manifest.json` + `audio.opus`）** とする。D1 `narration_tracks` は管理画面・候補抽出用のインデックスであり、R2 からの再同期コマンド（`--sync-d1`）でいつでも再構築可能とする。

### 3.4 フィードバックとの紐付け

[`src/app/api/feedback/route.ts`](../src/app/api/feedback/route.ts) の送信ペイロードに任意の音声メタデータを追加する。

- 追加任意フィールド: `narrationProvider`, `voiceConfigHash`, `contentHash`
- 「朗読が不自然（`narration`）」等の報告がどの音声バージョンに対して行われたかを記録し、改善対象の特定と別TTSへの差し替え判断に利用する。

---

## 4. API 仕様

### 4.1 公開API（既存維持）
- `GET /api/narration`: `(title|artworkId, artist, locale, mode, contentHash, [voiceConfigHash])` を解決し `{ status, audioUrl, manifest }` を返す。
  - `voiceConfigHash` 未指定時は `latest.json` を参照。指定時は特定バージョンを直接返却（管理画面での聴き比べにもそのまま再利用可能）。
- `GET / HEAD /api/narration/audio`: R2 から `audio.opus` を Range 206 対応でストリーミング配信。

### 4.2 管理者API（すべて `denyAdmin` で保護）

| メソッド & パス | 用途 | 主なパラメータ / レスポンス |
|---|---|---|
| `GET /api/admin/narration` | 作品別の音声カバレッジ一覧 | Query: `env`, `locale`, `mode`, `status` (`all` \| `missing` \| `stale` \| `ready`), `tier`, `q`<br>Res: 作品ごとの現行 `contentHash`、採用中トラック（provider/tier/voice）、保存済みバージョン数、陳腐化フラグ（`isStale`）、読み上げ不満件数 |
| `GET /api/admin/narration/versions` | 1作品の全保存バージョン一覧 | Query: `env`, `artworkId`, `locale`, `mode`, `contentHash`<br>Res: 並存する全 `voiceConfigHash` のメタデータ＋試聴用 `audioUrl`＋`isActive` フラグ |
| `POST /api/admin/narration/promote` | 採用バージョンの昇格 / ロールバック | Body: `{ env, artworkId, locale, mode, contentHash, voiceConfigHash }`<br>処理: R2 に該当 `manifest.json` / `audio.opus` が存在し、`env === 'production'` の場合は `commercialOk !== false` を検証 → R2 `latest.json` を更新 → D1 `narration_tracks.is_active` を更新 |
| `DELETE /api/admin/narration/version` | 不要な非アクティブ版の削除 | Body: `{ env, artworkId, locale, mode, contentHash, voiceConfigHash }`<br>制約: `isActive === true` のバージョンは削除不可（先に別バージョンへ切替必須） |
| `GET /api/admin/narration/candidates` | ブラッシュアップ優先候補リスト | Query: `env`, `locale`, `mode`, `targetTier`, `limit`<br>Res: 優先度スコア順に並んだ作品一覧と理由タグ（`tour`, `stale`, `feedback`, `popular`, `missing`） |

---

## 5. 管理画面 UI 仕様（`/admin/narration`）

既存の `/admin/guides`・`/admin/readings`・`/admin/tours` と同じ管理レイアウト・認証（`ADMIN_EMAILS` / `ADMIN_TOKEN`）で実装する。

### 5.1 画面構成
1. **カバレッジ・サマリーバー**
   - 対象作品総数 / 事前生成カバー率（%）
   - ティア別内訳（Tier 0: Web Speech / Tier 1 / Tier 2 / Tier 3）
   - 要対応件数（解説更新による陳腐化 `stale` / 読み上げ不満フィードバックあり）
2. **フィルタ & 検索バー**
   - 環境（`staging` / `production`）、言語（`ja`, `en`, `fr`, `zh`, `es`）、モード（`standard`, `short`, `deep`）
   - 状態フィルタ（`すべて` / `未生成` / `解説更新・要再生成` / `Tier 1のみ` / `複数版あり` / `フィードバックあり`）
3. **作品一覧テーブル**
   - 作品名・作家名・ツアー収録バッジ
   - 現行音声バッジ（例：`Tier 3 · ElevenLabs (EIKO)` / `Tier 1 · edge-tts (Keita)` / `Tier 0 · Web Speech`）
   - 保存済みバージョン数（例：`3 versions`）
   - 優先度スコア・改善理由タグ
4. **詳細ドロワー：聴き比べ & ワンクリック昇格**
   - 対象作品に並存している全バージョンをカード表示し、**ブラウザ上でそのまま再生・聴き比べ**が可能。
   - 各バージョンに「**この音声を本番採用（昇格）**」ボタンを配置（現行版には「採用中」バッジ、旧版に戻せば即ロールバック）。
   - 未生成または上位ティアを追加したい場合、対象作品・プロバイダを指定した `node scripts/pregenerate_narration.mjs ...` コマンドを自動生成してワンクリックコピーできる。

---

## 6. ブラッシュアップ優先度スコア算出ロジック

限られた課金TTS予算や生成時間を最も効果的に使うため、各 `(artworkId, locale, mode)` に対して優先度スコアを算出する。

| 要因 | 加点目安 | 意図 |
|---|---|---|
| 読み上げ不満フィードバックあり（未解消） | `+50` | 鑑賞者が明確に違和感を報告した音声を最優先で改善 |
| ツアー収録作品（`playlists.ts` / `featured_tours`） | `+35` | 多くの来訪者が連続再生する導線の品質を担保 |
| 解説文が更新され音声が陳腐化（`stale`） | `+30` | 以前あった事前生成音声が Web Speech に落ちた状態を復旧 |
| 現在の音声が Tier 0（Web Speech） | `+25` | まず無課金ベースライン（Tier 1）で全作品をカバー |
| 閲覧数・いいね数（直近30日、対数スケール） | `+0〜30` | よく聴かれている人気作品から優先的に Tier 2 / Tier 3 へ昇格 |
| 現在 Tier 1 かつ `targetTier >= 2` | `+15` | ベースラインから高品質TTSへの計画的アップグレード |

---

## 7. CLI・事前生成パイプライン拡張（`scripts/pregenerate_narration.mjs`）

### 7.1 `edge-tts` アダプタ追加（`scripts/tts-adapters/edge-tts.mjs`）
- 対応ボイス例:
  - `ja`: `ja-JP-KeitaNeural`, `ja-JP-NanamiNeural`（決定論的ローテーション対応）
  - `en`: `en-US-AndrewMultilingualNeural`, `en-GB-RyanNeural`
  - `fr`: `fr-FR-HenriNeural`, `fr-FR-DeniseNeural`
  - `zh`: `zh-CN-YunxiNeural`, `zh-CN-XiaoxiaoNeural`
  - `es`: `es-ES-AlvaroNeural`, `es-ES-ElviraNeural`
- 出力を `ffmpeg` で Ogg/Opus（48kHz, mono, 48〜64kbps）へ変換し、`verifyOpusBuffer` で RFC 7845 検証。
- セグメント単位の再生時間から `buildSegmentTimingsFromDurations` で文同期タイムスタンプを生成。

### 7.2 並存保存と安全な昇格オプション
- `--no-promote`: `audio.opus` と `manifest.json` を R2 にアップロードし D1 へ登録するが、`latest.json` は書き換えない（**聴き比べ前の試作生成モード**）。
- `--promote-if-higher-tier`: 既存の `latest.json` より高いティア（例：Tier 1 → Tier 3）のときだけ自動で `latest.json` を更新し、誤って上位版を下位版で上書きする事故を防止する。
- `--sync-d1`: R2 上の既存マニフェスト・`latest.json` をスキャンして D1 `narration_tracks` を一括同期する。

### 7.3 日次 Gemini 無料枠アップグレード Cron（実装済み）
- **音声モデル**: 既定は `gemini-3.8-flash-lite-tts`。切り替えるときは GitHub Actions の Repository Variable `GEMINI_TTS_MODEL`（ローカルでは同名のプロセス環境変数）だけを設定する。未設定・空白ならアダプターの既定値を使う。解説生成用の `GEMINI_MODEL` とは別。直接実行時は `--model-<言語>` → `--model-id` → `GEMINI_TTS_MODEL` → 既定の順で優先する。
- **再開と品質**: モデル名は `voiceConfigHash` に入るため、旧モデルの途中音声は混ざらない。同じ設定であれば保存済みの段落から再開できる。日本語の作品名・作家名の読み、段落のつなぎ目での声色や速度、文節ハイライトのずれを確認する。詳細は[生成単位と予算](tts-generation-units.md)と[Googleの移行ガイド](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-lite-tts#migration-guide)を参照。
- **ランナー**: [`scripts/daily_gemini_tts_upgrade.mjs`](../scripts/daily_gemini_tts_upgrade.mjs)
- **ワークフロー**: [`.github/workflows/daily-gemini-tts-upgrade.yml`](../.github/workflows/daily-gemini-tts-upgrade.yml)（毎日 18:00 UTC = 03:00 JST 自動実行、`workflow_dispatch` で手動・dry-run 実行可）
- **仕組み**:
  1. `GET /api/admin/narration?status=needs_upgrade` から管理画面と同一の優先度スコア順（不満報告 > ツアー > 解説更新による陳腐化 > 未生成 > Tier 1 低品質）で候補作品を取得。
  2. 無料枠の昇格対象は現行 contentHash の Tier 0/1 のみ。Tier 2/3 のフィードバックは管理画面で確認し、同一Tierの自動再生成はしない。現行の非採用Gemini音声が保存済みの場合は、同じ不変オブジェクトを生成し直さず昇格確認待ちとする。
  3. 候補を作品名の部分一致ではなく `artworkId, locale, mode, contentHash` で引き渡す。D1の最新行・言語別の正規化で一致しない場合は生成前に停止する。
  4. 子プロセスから有料キー（`GEMINI_API_KEY` / `GOOGLE_AI_API_KEY`）を明示的に除外し、**`GEMINI_API_KEY_FREE` のみ＋`--key-tier=free`** で `scripts/pregenerate_narration.mjs` を実行。
  5. 日次候補は管理APIの厳格R2モードで取得する。列挙したpointer/manifestの読み取り失敗、途中で切れた一覧・不正なカーソル・20頁上限到達は欠損にせず停止。候補時点の `latest.json` のETag（存在しない場合はnull）を子処理へ渡す。Cloudflare RESTの[厳密なスロットprefix付きオブジェクト一覧](https://developers.cloudflare.com/api/r2/objects/methods/list/)で合成直前・アップロード直前に当該不変バージョンの完全/部分既存とpointer変化を確認し、存在・不明・変化なら停止。昇格直前にもpointerと両成果物の存在を再確認する。日次のPUT失敗は結果不確定となるため自動再試行せず、次回に実スロットを確認する。現行Wranglerの無条件PUTとの間には競合窓が残るため、日次と手動昇格/生成は同時に行わない（原子的条件付き書込は未実装）。
  6. 1実行あたり全言語で共有する上限10リクエスト、または429で安全停止する。上限はプロジェクトの無料割当を保証しない。Summary の Upgraded は同一の現行 contentHash において、アップロードした voiceConfigHash の音声・manifest・latestポインタが再取得時に有効なもののみ。アップロード成功でも現行スロットに反映されなければ失敗扱い。対象が無い場合は正常終了し、対象があるのに完了0件の場合は終了コード1を返す。
- **必要な GitHub Actions Secrets**（名前は workflow `env:` とスクリプトの `process.env.*` で一致済み）:

  | Secret 名 | 用途 | 値の入手先 |
  |---|---|---|
  | `ADMIN_TOKEN` | `GET /api/admin/narration` の `?token=`（`denyAdmin` が照合） | **Worker secret**。staging の `art-free-guide-staging` には既にある。production（`art-free-guide`）には現状なく `ADMIN_TASK_TOKEN` のみ。同じ文字列を `npx wrangler secret put ADMIN_TOKEN --env production` で本番にも入れ、その**同じ値**を GitHub Actions Secret に登録。Cloudflare Dashboard → Workers & Pages → `art-free-guide` / `art-free-guide-staging` → Settings → Variables and Secrets でも確認可（値の再表示は不可なので、失念時は新規発行して両方へ put） |
  | `GEMINI_API_KEY_FREE` | 日次 Cron 専用の無料枠 Gemini TTS キー（有料キーは使わない） | **Google AI Studio**（Cloudflare ではない）。課金無効プロジェクトの API キー。Worker secret には不要（オフライン合成のみ） |
  | `CLOUDFLARE_API_TOKEN` | `wrangler d1` / `wrangler r2` 用（D1 読取・R2 書込） | Cloudflare Dashboard → **My Profile → API Tokens** で作成（または既存トークンを再利用）。必要権限の目安: Account → D1 Edit、Account → Workers R2 Storage Edit。Worker 側にも同名 secret があるが**値はダッシュボードから読めない**ため、手元の既存トークンか新規発行が必要 |
  | `CLOUDFLARE_ACCOUNT_ID` | wrangler のアカウント指定 | Cloudflare Dashboard → 右サイドバー **Account ID**（Workers 概要にも表示）。このリポジトリのアカウントは `dfb9cb355eec087a1581be925e6ab8bb` |

  - *(任意 Repository Variable)* `PRODUCTION_BASE_URL`: 既定値は `https://art-free-guide.taira-sakakibara.workers.dev`
  - **注意**: production Worker に `ADMIN_TOKEN` が無いと、GitHub 側だけ埋めても `/api/admin/narration` は 503/401 になる。`ADMIN_TASK_TOKEN` は別エンドポイント用で `denyAdmin` では受け付けない。

---

## 8. 段階的実装ロードマップ

| Phase | 内容 | 主な成果物 | 完了条件（受け入れ基準） |
|---|---|---|---|
| **Phase 1** | 無課金ベースライン拡充 | `scripts/tts-adapters/edge-tts.mjs`、`registry.mjs` 登録、ユニットテスト、`--no-promote` / `--promote-if-higher-tier` オプション | `edge-tts` で Ogg/Opus + manifest 生成・R2保存が通り、`adapters.test.mjs` 全通過 |
| **Phase 2** | メタデータ基盤 & 管理者API | `d1/migrations/0009_narration_tracks.sql`、`--sync-d1`、`/api/admin/narration/*`（一覧・バージョン・昇格・削除・候補）＋テスト | 既存 209 トラックを D1 へ同期でき、API 経由で `latest.json` の切替・ロールバックが動作 |
| **Phase 3** | 管理画面 UI | `/admin/narration`（一覧・フィルタ・聴き比べプレイヤー・ワンクリック昇格・CLIコマンド生成） | staging 上で複数TTSバージョンの聴き比べと本番採用切替が完結 |
| **Phase 4** | フィードバック連動・自動循環 | `/api/feedback` への音声バージョン紐付け、優先度スコア算出、解説更新（`guide-corrections`）後の陳腐化検知 | 読み上げ不満報告や解説修正が `/admin/narration` の優先候補に自動反映される |

---

## 9. 運用・セキュリティ・コスト上の制約

- **課金安全装置**: 有料プロバイダ実行時は引き続き `--dry-run` による事前文字数見積もり、`--max-chars` 上限、タイムアウト/5xx 時の無条件リトライ禁止（二重課金防止）を維持する。
- **権限保護**: `/api/admin/narration/*` および `/admin/narration` はすべて [`src/lib/adminAuth.ts`](../src/lib/adminAuth.ts) の `denyAdmin` で保護し、未認証アクセスは 401/403 を返す。
- **既存配信への無影響**: 本仕様の追加によって既存の `GET /api/narration`・`GET /api/narration/audio`・`useNarrationAudio` の再生契約は変更しない。D1 障害時でも R2 からの音声配信は完全に継続する。
