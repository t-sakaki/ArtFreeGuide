---
name: neo4j-aura-free-recovery
description: ArtFreeGuide の Neo4j AuraDB Free が自動停止（Paused）したとき、削除予告への対応、既存インスタンスの無料再開（Resume）、データ保全・ライブ接続確認を安全に行う。データベース再構築・有料化・通常のグラフ開発には使用しない。
---

# Neo4j AuraDB Free の停止・削除予告からの復旧

## 何が起こるか

- AuraDB Free は更新・変更・書き込みクエリ等の活動が連続72時間ないと自動停止する。読み取りだけでは自動停止を防げるとは限らない。
- 停止が30日間続くとインスタンスとデータが永久削除される。削除予告を受けたら、期限を読む（時刻が明記されていなければ推測しない）。期限当日まで待たない。
- 一時停止中の再開は既存の無料インスタンスを起動する操作であり、新規作成や有料プランへの変更ではない。
- このポリシー・画面は変更される可能性がある。実行時は末尾の公式資料で確認する。

## ArtFreeGuide 固有の注意

`src/lib/graph/client.ts` は Cloudflare Workers から Neo4j HTTP Query API v2 を呼び出す。接続失敗時は `src/lib/graph/queries.ts` が `src/lib/graph/artGraph.data.json` の同梱スナップショットにフォールバックする。そのため画面にグラフが表示されても、ライブ Neo4j が稼働している証明にはならない。同梱データは実 DB の完全バックアップとして扱わない。

## 再開手順

1. 本人が再開を依頼した場合に限り、[Aura Console](https://console.neo4j.io/) を開く。既にログイン済みの管理画面があれば優先し、未ログインなら本人に既存アカウントでのログインを依頼する。新規登録は不要。
2. Instances（インスタンス一覧）で正しい組織・プロジェクト・対象インスタンスを特定する。必要な場合は既存の接続先と照合するが、接続URI、メールアドレス、資格情報等をログや公開リポジトリに出さない。対象を特定できなければ停止して本人に確認する。
3. **Type: AuraDB Free** と **PAUSED** を確認する。再開前の Nodes（ノード数）、Relationships（リレーション数）を記録する。既に RUNNING なら再開操作は不要。
4. 対象カードの「… / More instance actions」→ **Resume Instance** を選択する。必要なら無料の再開であることを確認する。操作は一度だけ行い、**RESUMING** を確認する。
5. 数分程度起動を待ち、一覧を更新して緑色の **RUNNING** と Connect が有効になることを確認する。起動途中に件数が一時的に0になることがあるため、直ちにデータ消失と判断しない。RUNNING 後も件数が戻らない、エラーが出る、対象が消えている、長時間起動が進まない場合は再開の連打・再作成をせず、状態を報告する。
6. 無料プランのままか、再開前と同じ件数かを確認し、結果を本人に伝える。件数一致は確認指標であり完全な整合性の証明ではない。必要に応じて、既存の正当な接続で読み取り専用の件数照合を行う（例: `MATCH (n) RETURN count(n) AS nodes`、`MATCH ()-[r]->() RETURN count(r) AS relationships`）。
7. アプリ側の確認が必要な場合は、既知の作品で `GET /api/graph?title=...` を読み取り専用で確認する。`graph.source` が `neo4j` ならライブ側、`snapshot` ならフォールバック側。接続できない場合は既存環境変数・ログを秘密値を表示せずに点検し、設定変更は別途承認を得る。Console の稼働確認とアプリの接続確認は別々に報告する。

## データ保全と再発防止

- 削除予告が届いたら、再開またはデータのエクスポートを優先する。本人の承認と保存先が確認できる場合は、対象カードの「…」→「Inspect / Snapshots」等で、利用可能なスナップショットから Export する。無料プランに自動定期バックアップがあるとは想定せず、画面と公式資料に従う。ファイルをダウンロードできたこと、容量、日時を記録し、権限を制限した場所に保存する。
- スナップショットやバックアップにはデータおよび機密情報が含まれ得る。公開 GitHub にコミットしない。再開しただけでバックアップ済みとは言わない。
- 削除予告メールとコンソールの状態を定期的に点検する。読み取り・ダミー書き込みでの恒久維持を勝手に実装せず、必要なバックアップや運用方法は別途相談する。
- 誤操作防止：Upgrade、Create instance、Delete、Reset To Blank、Restore、Clone、Recover Database Credentials はこの復旧手順では実行しない。有料化・支払情報追加・資格情報変更・データ上書きも行わない。

## 検証済みの実例（匿名化）

2026-12-29、削除予告を受けた既存 AuraDB Free の PAUSED → RESUMING → RUNNING をコンソールから確認。221ノード、315リレーションは再開前後で一致した。起動途中は0件表示も観測。無料プランのまま、課金や認証情報変更はなし。ライブアプリ接続の実測とバックアップはこの操作の検証範囲外。

## 公式資料

- [Neo4j サポート：一時停止・再開・自動削除のポリシー](https://support.neo4j.com/s/article/17480821630355--Aura-Instance-Access-Issues-Understanding-Pausing-Resuming-and-Auto-Delete-Policy)
- [Neo4j Aura：Instance actions](https://neo4j.com/docs/aura/managing-instances/instance-actions/)
- [Neo4j Aura：Backup, export, restore, and upload](https://neo4j.com/docs/aura/managing-instances/backup-restore-export/)
