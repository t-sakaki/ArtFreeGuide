import Link from 'next/link';
import NarrationAdmin from '@/components/NarrationAdmin';

/** Manage multi-TTS pre-generated narrations, compare versions, and promote upgrades. */
export default function AdminNarrationPage() {
  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100 sm:p-10">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-2 font-sans">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold">音声ガイド（TTS）管理・ブラッシュアップ</h1>
            <div className="flex gap-4 text-xs text-teal-400">
              <Link href="/admin/tours" className="hover:underline">
                特集ツアー管理
              </Link>
              <Link href="/admin/guides" className="hover:underline">
                解説修正キュー
              </Link>
              <Link href="/admin/readings" className="hover:underline">
                読み替え辞書
              </Link>
              <Link href="/" className="hover:underline">
                トップへ戻る
              </Link>
            </div>
          </div>
          <p className="text-sm text-slate-400">
            R2 に保存された複数TTS（無課金・Gemini・ElevenLabs）の聴き比べと本番採用（昇格／ロールバック）、
            および日次 Gemini 無料枠 Cron の優先置換候補を確認できます。
          </p>
        </header>
        <NarrationAdmin />
      </div>
    </main>
  );
}
