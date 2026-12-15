# GitHub Actions シークレット（Daily Gemini Free-Tier TTS Upgrade）

2026-12-16 解決記録。

## 症状
- ワークフロー `Daily Gemini Free-Tier TTS Upgrade` が即終了。
- エラー: `ADMIN_TOKEN is required to query /api/admin/narration.`
- 失敗run: https://github.com/t-sakaki/ArtFreeGuide/actions/runs/49080630860

## 原因
GitHubリポジトリシークレットが未登録（0件）で、環境変数がすべて空だった。

## 必要なシークレット（名前のみ、値は記録しない）
| Secret名 | 入手先 |
|---|---|
| `ADMIN_TOKEN` | Cloudflare Workers本番 `art-free-guide` と staging `art-free-guide-staging` の Variables and Secrets と同じ値。本番に無かったため新規生成し3か所（本番・staging・GitHub）に同値を設定 |
| `GEMINI_API_KEY_FREE` | Google AI Studio の無料枠（課金オフ）プロジェクトのキー `artfreeguide-tts-free` |
| `CLOUDFLARE_API_TOKEN` | Cloudflare My Profile → API Tokens。権限: Account → D1 Edit、Workers R2 Storage Edit（トークン名 `artfreeguide-github-actions`） |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflareダッシュボードの Account ID |

任意のRepository Variable: `PRODUCTION_BASE_URL`（未設定時は workers.dev URL）。

## 確認
- 手動実行 #8 が成功: https://github.com/t-sakaki/ArtFreeGuide/actions/runs/49623309625
- ja は無料枠上限で安全停止し、残りは翌日以降の実行で継続する仕様。
