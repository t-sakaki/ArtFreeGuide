'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import AdminGate from '@/components/AdminGate';
import type {
  NarrationAdminItem,
  NarrationAdminSummary,
  NarrationTier,
  NarrationUpgradeReason,
} from '@/lib/narrationAdmin';

type StatusFilter =
  | 'all'
  | 'needs_upgrade'
  | 'engaged'
  | 'missing'
  | 'stale'
  | 'low-tier'
  | 'ready'
  | 'multi'
  | 'feedback';

const TIER_LABEL: Record<NarrationTier, string> = {
  0: 'Tier 0 · Web Speech',
  1: 'Tier 1 · 無料ベース',
  2: 'Tier 2 · Gemini / Azure',
  3: 'Tier 3 · ElevenLabs',
};

const TIER_BADGE: Record<NarrationTier, string> = {
  0: 'bg-slate-800/90 text-slate-300 border-slate-700',
  1: 'bg-amber-950/70 text-amber-300 border-amber-800/70',
  2: 'bg-sky-950/70 text-sky-300 border-sky-800/70',
  3: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70',
};

const REASON_LABEL: Record<NarrationUpgradeReason, string> = {
  feedback: '不満報告あり',
  tour: 'ツアー収録',
  stale: '解説更新・要再生成',
  missing: '未生成',
  'low-tier': '低品質TTS',
  popular: '再生あり',
  liked: '高評価',
};

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '-';
  const sec = Math.round(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatKb(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  return `${Math.round(bytes / 1024)} KB`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function NarrationPanel({ session }: { session: Session }) {
  const [env, setEnv] = useState<'production' | 'staging'>('production');
  const [locale, setLocale] = useState('ja');
  const [mode, setMode] = useState('standard');
  const [status, setStatus] = useState<StatusFilter>('needs_upgrade');
  const [q, setQ] = useState('');

  const [items, setItems] = useState<NarrationAdminItem[]>([]);
  const [summary, setSummary] = useState<NarrationAdminSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ env, locale, mode, status });
      if (q.trim()) qs.set('q', q.trim());
      const res = await fetch(`/api/admin/narration?${qs.toString()}`, {
        headers: { authorization: `Bearer ${session.access_token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `読み込みに失敗しました (${res.status})`);
        setItems([]);
        setSummary(null);
        return;
      }
      setItems(data.items ?? []);
      setSummary(data.summary ?? null);
    } catch (err: any) {
      setError(err?.message || '読み込みに失敗しました');
    } finally {
      setLoading(false);
    }
  }, [env, locale, mode, status, q, session.access_token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(
    action: 'promote' | 'delete_version',
    item: NarrationAdminItem,
    voiceConfigHash: string
  ) {
    const key = `${action}:${item.artworkId}:${voiceConfigHash}`;
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/narration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action,
          env,
          artworkId: item.artworkId,
          locale: item.locale,
          mode: item.mode,
          contentHash: item.contentHash,
          voiceConfigHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `操作に失敗しました (${res.status})`);
        return;
      }
      setNotice(
        action === 'promote'
          ? `「${item.canonicalTitle}」の採用音声を ${voiceConfigHash.slice(0, 8)} に切り替えました。`
          : `「${item.canonicalTitle}」の非アクティブ音声 ${voiceConfigHash.slice(0, 8)} を削除しました。`
      );
      await load();
    } catch (err: any) {
      setError(err?.message || '操作に失敗しました');
    } finally {
      setBusyKey(null);
    }
  }

  function buildCliCommand(item: NarrationAdminItem, provider: 'gemini' | 'elevenlabs') {
    const escaped = item.canonicalTitle.replace(/"/g, '\\"');
    if (provider === 'gemini') {
      return `node scripts/pregenerate_narration.mjs --env=${env} --provider=gemini --key-tier=free --locales=${item.locale} --modes=${item.mode} --titles="${escaped}"`;
    }
    return `node scripts/pregenerate_narration.mjs --env=${env} --provider=elevenlabs --locales=${item.locale} --modes=${item.mode} --titles="${escaped}" --confirm-budget`;
  }

  async function copyCommand(id: string, cmd: string) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => setCopiedId(prev => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const coveragePct =
    summary && summary.totalWorks > 0
      ? Math.round(((summary.totalWorks - summary.missingCount - summary.staleCount) / summary.totalWorks) * 100)
      : 0;

  return (
    <div className="space-y-6 font-sans">
      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <p className="text-[11px] text-slate-400">対象作品数</p>
            <p className="mt-1 text-2xl font-bold text-slate-100">{summary.totalWorks}</p>
            <p className="mt-0.5 text-[11px] text-teal-400">R2カバー率 {coveragePct}%</p>
          </div>
          <div className="rounded-2xl border border-emerald-900/60 bg-emerald-950/30 p-4">
            <p className="text-[11px] text-emerald-300/80">Tier 3 (ElevenLabs)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-300">{summary.tierCounts[3]}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">プレミアム音声</p>
          </div>
          <div className="rounded-2xl border border-sky-900/60 bg-sky-950/30 p-4">
            <p className="text-[11px] text-sky-300/80">Tier 2 (Gemini/Azure)</p>
            <p className="mt-1 text-2xl font-bold text-sky-300">{summary.tierCounts[2]}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">日次Cronで拡充</p>
          </div>
          <div className="rounded-2xl border border-amber-900/60 bg-amber-950/30 p-4">
            <p className="text-[11px] text-amber-300/80">要改善 / 置換候補</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{summary.needsUpgradeCount}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              未生成 {summary.missingCount} / 陳腐化 {summary.staleCount} / 低品質 {summary.lowTierCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <p className="text-[11px] text-slate-400">複数バージョン並存</p>
            <p className="mt-1 text-2xl font-bold text-slate-100">{summary.multiVersionCount}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">聴き比べ・切替可</p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <select
          value={env}
          onChange={e => setEnv(e.target.value as 'production' | 'staging')}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
        >
          <option value="production">production</option>
          <option value="staging">staging</option>
        </select>

        <select
          value={locale}
          onChange={e => setLocale(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
        >
          <option value="ja">日本語 (ja)</option>
          <option value="en">English (en)</option>
          <option value="fr">Français (fr)</option>
          <option value="zh">中文 (zh)</option>
          <option value="es">Español (es)</option>
        </select>

        <select
          value={mode}
          onChange={e => setMode(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
        >
          <option value="standard">standard</option>
          <option value="short">short</option>
          <option value="deep">deep</option>
        </select>

        <select
          value={status}
          onChange={e => setStatus(e.target.value as StatusFilter)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
        >
          <option value="needs_upgrade">日次Gemini置換候補（優先順）</option>
          <option value="engaged">再生・評価あり</option>
          <option value="all">すべて</option>
          <option value="missing">未生成 (Web Speech)</option>
          <option value="stale">解説更新・要再生成</option>
          <option value="low-tier">低品質TTS (Tier 1)</option>
          <option value="ready">高品質済 (Tier 2+)</option>
          <option value="multi">複数バージョンあり</option>
          <option value="feedback">不満フィードバックあり</option>
        </select>

        <input
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="作品名・作家名・slug で絞り込み..."
          className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500"
        />

        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-xl border border-teal-500/40 bg-teal-500/15 px-3 py-2 text-xs font-bold text-teal-300 hover:bg-teal-500/25 disabled:opacity-40"
        >
          {loading ? '読込中...' : '再読込'}
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-800/70 bg-rose-950/50 px-4 py-3 text-xs text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-teal-800/70 bg-teal-950/50 px-4 py-3 text-xs text-teal-300">
          {notice}
        </p>
      )}

      {/* Artwork List */}
      <div className="space-y-2">
        {items.length === 0 && !loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            該当する作品はありません。
          </div>
        )}

        {items.map((item, idx) => {
          const isOpen = expandedId === item.artworkId;
          const isCronTarget = status === 'needs_upgrade' && idx < 5 && item.needsGeminiUpgrade;
          return (
            <div
              key={`${item.artworkId}:${item.contentHash}`}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : item.artworkId)}
                className="w-full p-4 text-left hover:bg-slate-900/90 transition-colors flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-100">{item.canonicalTitle}</span>
                    {item.canonicalArtist && (
                      <span className="text-xs text-slate-400">— {item.canonicalArtist}</span>
                    )}
                    {isCronTarget && (
                      <span className="rounded-full border border-teal-500/50 bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300">
                        次回Cron候補
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={`rounded-full border px-2 py-0.5 font-medium ${TIER_BADGE[item.activeTier]}`}>
                      {item.activeVersion
                        ? `${TIER_LABEL[item.activeTier]} (${item.activeVersion.provider} / ${item.activeVersion.voiceName || item.activeVersion.voiceId})`
                        : TIER_LABEL[0]}
                    </span>
                    {item.activeVersion?.createdAt && (
                      <span className="text-slate-500">
                        作成 {formatDateTime(item.activeVersion.createdAt)}
                      </span>
                    )}
                    {item.versions.length > 1 && (
                      <span className="rounded-full border border-purple-800/70 bg-purple-950/60 px-2 py-0.5 text-purple-300">
                        {item.versions.length} versions
                      </span>
                    )}
                    {item.upgradeReasons.map(r => (
                      <span
                        key={r}
                        className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300"
                      >
                        {REASON_LABEL[r]}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
                  {item.playCount > 0 && (
                    <span title="再生回数" className="text-sky-300">
                      ▶ {item.playCount}回
                    </span>
                  )}
                  {item.likeCount > 0 && (
                    <span title="いいね / ハート数" className="text-rose-300">
                      ♥ {item.likeCount}
                    </span>
                  )}
                  <span title="優先度スコア">優先度 {item.priorityScore}</span>
                  <span>{isOpen ? '▲' : '▼'}</span>
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      slug: <code className="text-slate-300">{item.artworkId}</code> / contentHash:{' '}
                      <code className="text-slate-300">{item.contentHash}</code>
                      {item.staleVersionCount > 0 && ` / 旧解説音声 ${item.staleVersionCount}件`}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyCommand(`${item.artworkId}:gemini`, buildCliCommand(item, 'gemini'))}
                        className="rounded-lg border border-sky-700/60 bg-sky-950/50 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-900/50"
                      >
                        {copiedId === `${item.artworkId}:gemini` ? 'コピーしました' : 'Gemini生成コマンドをコピー'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyCommand(`${item.artworkId}:elevenlabs`, buildCliCommand(item, 'elevenlabs'))
                        }
                        className="rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-900/50"
                      >
                        {copiedId === `${item.artworkId}:elevenlabs`
                          ? 'コピーしました'
                          : 'ElevenLabs生成コマンドをコピー'}
                      </button>
                    </div>
                  </div>

                  {item.versions.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      この解説（contentHash）に対する R2 保存済み音声はまだありません（現在は Web Speech API で再生されます）。
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {item.versions.map(v => {
                        const promoteBusy = busyKey === `promote:${item.artworkId}:${v.voiceConfigHash}`;
                        const deleteBusy = busyKey === `delete_version:${item.artworkId}:${v.voiceConfigHash}`;
                        const showVoiceId = v.voiceName && v.voiceName !== v.voiceId;
                        const settingsEntries = v.voiceSettings ? Object.entries(v.voiceSettings) : [];
                        return (
                          <div
                            key={v.voiceConfigHash}
                            className={`rounded-xl border p-3 space-y-2 ${
                              v.isActive
                                ? 'border-teal-600/60 bg-teal-950/25'
                                : 'border-slate-800 bg-slate-900/60'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                {v.isActive && (
                                  <span className="rounded-full bg-teal-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                                    採用中
                                  </span>
                                )}
                                <span className={`rounded-full border px-2 py-0.5 text-[11px] ${TIER_BADGE[v.tier]}`}>
                                  Tier {v.tier} · {v.provider}
                                </span>
                                <span className="text-slate-200 font-bold">{v.voiceName || v.voiceId}</span>
                                {showVoiceId && (
                                  <code className="text-[10px] text-slate-500">{v.voiceId}</code>
                                )}
                                <span className="text-slate-500 text-[11px]">({v.modelId})</span>
                                {v.keyTier && (
                                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                                    key:{v.keyTier}
                                  </span>
                                )}
                                {v.generatedBy && (
                                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                                    {v.generatedBy}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                {!v.isActive && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={Boolean(busyKey)}
                                      onClick={() => void runAction('promote', item, v.voiceConfigHash)}
                                      className="rounded-lg bg-teal-500 hover:bg-teal-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-40"
                                    >
                                      {promoteBusy ? '切替中...' : 'この音声を採用（昇格）'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(busyKey)}
                                      onClick={() => void runAction('delete_version', item, v.voiceConfigHash)}
                                      className="rounded-lg border border-rose-800/70 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-300 hover:bg-rose-900/50 disabled:opacity-40"
                                    >
                                      {deleteBusy ? '削除中...' : '削除'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                              <span>作成日時: {formatDateTime(v.createdAt)}</span>
                              <span>
                                {formatDuration(v.durationMs)} · {formatKb(v.byteLength)} · {v.segmentCount}文
                              </span>
                              <span>hash: <code>{v.voiceConfigHash.slice(0, 8)}</code></span>
                              {settingsEntries.length > 0 && (
                                <span className="text-slate-500">
                                  設定: {settingsEntries.map(([k, val]) => `${k}=${String(val)}`).join(', ')}
                                </span>
                              )}
                            </div>

                            <audio controls preload="none" src={v.audioUrl} className="w-full h-9" />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.promotionHistory.length > 0 && (
                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 space-y-1.5">
                      <p className="text-[11px] font-bold text-slate-300">
                        採用・切替履歴（latest.json）
                      </p>
                      <ul className="space-y-1 text-[11px] text-slate-400">
                        {item.promotionHistory.slice(0, 8).map((h, hIdx) => (
                          <li key={`${h.voiceConfigHash}-${h.promotedAt}-${hIdx}`} className="flex flex-wrap items-center gap-2">
                            <span className="text-slate-500">{formatDateTime(h.promotedAt)}</span>
                            <span className="text-slate-200 font-medium">
                              {h.provider ? `${h.provider} / ` : ''}
                              {h.voiceName || h.voiceId || h.voiceConfigHash.slice(0, 8)}
                            </span>
                            {h.modelId && <span className="text-slate-500">({h.modelId})</span>}
                            {h.by && (
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                by {h.by}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function NarrationAdmin() {
  return <AdminGate>{session => <NarrationPanel session={session} />}</AdminGate>;
}
