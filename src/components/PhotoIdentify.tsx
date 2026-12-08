'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Locale, UIStrings } from '@/lib/i18n';
import type { IdentifyMode } from '@/lib/vision';

/** Enough detail for a wall label to stay legible, small enough to upload on 4G. */
const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.82;

/** Matches the ceiling in src/lib/vision.ts, minus room for the JSON envelope. */
const MAX_DATA_URL_LENGTH = 4 * 1024 * 1024;

/** Below this, the reading is shown with an extra caution to double-check. */
const LOW_CONFIDENCE = 0.6;

interface IdentifyResponse {
  title?: string | null;
  artist?: string | null;
  confidence?: number;
  source?: 'caption' | 'artwork';
  error?: string;
}

interface Reading {
  title: string;
  artist: string;
  confidence: number;
  source: 'caption' | 'artwork';
}

/** A source to draw from, plus its natural size, however the browser could decode it. */
async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  // The fast path, but it rejects formats the browser will still paint from an
  // <img> — most importantly the HEIC that an iPhone saves by default.
  try {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { source: image, width: image.naturalWidth, height: image.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function drawResizedDataUrl(source: CanvasImageSource, width: number, height: number): string {
  if (!width || !height) throw new Error('image has no dimensions');
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

/** Downscales in the browser so the worker never sees a 12 megapixel photo. */
async function toCompactDataUrl(file: File): Promise<string> {
  const { source, width, height } = await decode(file);
  try {
    return drawResizedDataUrl(source, width, height);
  } finally {
    if (source instanceof ImageBitmap) source.close();
  }
}

interface Props {
  locale: Locale;
  t: UIStrings['camera'];
  disabled?: boolean;
  /** Fills the search form, so the visitor can correct the reading before using it. */
  onPrefill: (title: string, artist: string) => void;
  onApply: (title: string, artist: string) => void;
}

/**
 * Identify an artwork from a still photo or live camera feed, targeting either
 * the museum wall label (caption plate), the artwork itself, or both (`auto`).
 *
 * Whatever comes back is only ever a suggestion: it lands in the search form
 * for the visitor to correct, and nothing is generated until they confirm.
 */
export default function PhotoIdentify({ locale, t, disabled, onPrefill, onApply }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<IdentifyMode>('auto');
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lastModeUsed, setLastModeUsed] = useState<IdentifyMode | null>(null);
  const [notFoundForPreview, setNotFoundForPreview] = useState(false);

  const [liveOpen, setLiveOpen] = useState(false);
  const [liveReady, setLiveReady] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setLiveReady(false);
  }, []);

  const closeLiveCamera = useCallback(() => {
    stopStream();
    setLiveOpen(false);
  }, [stopStream]);

  // Ensure camera hardware and in-flight requests are always released on unmount or backgrounding.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && streamRef.current) {
        closeLiveCamera();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      abortRef.current?.abort();
      stopStream();
    };
  }, [closeLiveCamera, stopStream]);

  const startLiveCamera = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      setMessage(null);
      setReading(null);
      setNotFoundForPreview(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMessage(t.cameraUnsupported ?? 'Live camera is not available in this browser. Use "Choose photo" instead.');
        return;
      }

      stopStream();
      setLiveOpen(true);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        });
      } catch (firstErr) {
        const name = firstErr instanceof Error ? firstErr.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          setLiveOpen(false);
          setMessage(t.cameraDenied ?? 'Camera access was denied. Check browser permissions or use "Choose photo".');
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          setLiveOpen(false);
          setMessage(t.cameraError ?? 'Could not start the camera. Use "Choose photo" instead.');
          return;
        }
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Some mobile browsers defer play until metadata loads; onLoadedMetadata handles readiness.
        }
      }
    },
    [stopStream, t.cameraDenied, t.cameraError, t.cameraUnsupported]
  );

  const identifyImage = useCallback(
    async (image: string, targetMode: IdentifyMode) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setReading(null);
      setMessage(null);
      setNotFoundForPreview(false);
      setPreviewUrl(image);
      setLastModeUsed(targetMode);
      setScanning(true);

      try {
        if (image.length > MAX_DATA_URL_LENGTH) {
          setMessage(t.tooLarge);
          return;
        }

        const res = await fetch('/api/identify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image, locale, mode: targetMode }),
          signal: controller.signal
        });
        const data = (await res.json()) as IdentifyResponse;

        if (!res.ok) {
          setMessage(t.failed);
          return;
        }

        const title = data.title?.trim();
        if (!title) {
          setMessage(t.notFound);
          setNotFoundForPreview(true);
          return;
        }

        const found: Reading = {
          title,
          artist: data.artist?.trim() ?? '',
          confidence: typeof data.confidence === 'number' ? data.confidence : 0,
          source: data.source === 'artwork' ? 'artwork' : 'caption'
        };
        setReading(found);
        onPrefill(found.title, found.artist);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setMessage(t.failed);
      } finally {
        if (abortRef.current === controller) {
          setScanning(false);
        }
      }
    },
    [locale, onPrefill, t.failed, t.notFound, t.tooLarge]
  );

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    closeLiveCamera();
    setMessage(null);
    setReading(null);
    setScanning(true);
    try {
      const image = await toCompactDataUrl(file);
      await identifyImage(image, mode);
    } catch {
      setMessage(t.failed);
      setScanning(false);
    }
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    try {
      const image = drawResizedDataUrl(video, video.videoWidth, video.videoHeight);
      closeLiveCamera();
      await identifyImage(image, mode);
    } catch {
      setMessage(t.failed);
    }
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startLiveCamera(next);
  };

  const guideHint =
    mode === 'caption'
      ? t.liveGuideCaption ?? 'Fill the frame with the wall label text'
      : mode === 'artwork'
        ? t.liveGuideArtwork ?? 'Fit the whole artwork inside the frame'
        : t.liveGuideAuto ?? 'Frame the wall label or the artwork';

  const modes: { id: IdentifyMode; label: string }[] = [
    { id: 'auto', label: t.modeAuto ?? 'Auto' },
    { id: 'caption', label: t.modeCaption ?? 'Wall label' },
    { id: 'artwork', label: t.modeArtwork ?? 'Artwork' }
  ];

  const alternativeMode: IdentifyMode | null =
    notFoundForPreview && previewUrl
      ? lastModeUsed === 'caption'
        ? 'artwork'
        : lastModeUsed === 'artwork'
          ? 'caption'
          : null
      : null;

  return (
    <div className="space-y-3 font-sans">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        // No `capture` attribute: leaves the OS free to offer both camera and
        // saved photos when the visitor picks "Choose photo".
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          // Lets the same photo be picked twice in a row.
          event.target.value = '';
          void handleFile(file);
        }}
      />

      {/* Mode selector: auto / wall label / artwork */}
      <div
        className="grid grid-cols-3 gap-1 bg-slate-950/70 border border-slate-800/90 rounded-xl p-1"
        role="radiogroup"
        aria-label={t.scan}
      >
        {modes.map(item => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled || scanning}
              onClick={() => setMode(item.id)}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40 ${
                active
                  ? 'bg-teal-500/20 text-teal-300 border border-teal-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Primary actions: live camera & still photo */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => (liveOpen ? closeLiveCamera() : void startLiveCamera(facingMode))}
          disabled={disabled || scanning}
          className={`border rounded-xl px-3 py-3 text-sm font-bold active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 ${
            liveOpen
              ? 'bg-teal-500/15 border-teal-500/50 text-teal-300'
              : 'bg-slate-950/80 border-slate-800 hover:border-teal-500/40 hover:bg-slate-900 text-slate-300 hover:text-teal-400'
          }`}
        >
          <span>{liveOpen ? (t.closeCamera ?? 'Close') : (t.liveButton ?? '📷 Live camera')}</span>
        </button>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || scanning}
          className="bg-slate-950/80 border border-slate-800 hover:border-teal-500/40 hover:bg-slate-900 text-slate-300 hover:text-teal-400 rounded-xl px-3 py-3 text-sm font-bold active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
        >
          <span>{t.photoButton ?? '🖼️ Choose photo'}</span>
        </button>
      </div>

      {/* Live camera viewfinder */}
      {liveOpen && (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden space-y-3 p-3 animate-fade-in">
          <div className="relative w-full aspect-[4/3] bg-black rounded-xl overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setLiveReady(true)}
              className="w-full h-full object-cover"
            />
            {/* Framing overlay matched to the selected target */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
              <div
                className={`border-2 border-teal-400/80 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] transition-all ${
                  mode === 'caption' ? 'w-11/12 h-2/5' : 'w-5/6 h-4/5'
                }`}
              />
            </div>
            <p className="pointer-events-none absolute bottom-2 inset-x-3 text-center text-[11px] font-medium text-slate-100 bg-slate-950/75 rounded-lg py-1 px-2">
              {guideHint}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCapture()}
              disabled={!liveReady || scanning}
              className="flex-1 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs py-2.5 rounded-xl active:scale-[0.98] transition-all disabled:opacity-40"
            >
              {t.capture ?? 'Capture & identify'}
            </button>
            <button
              type="button"
              onClick={handleSwitchCamera}
              disabled={scanning}
              className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold px-3 py-2.5 rounded-xl active:scale-[0.98] transition-all disabled:opacity-40"
            >
              {t.switchCamera ?? 'Switch camera'}
            </button>
            <button
              type="button"
              onClick={closeLiveCamera}
              className="text-xs text-slate-400 hover:text-slate-200 px-2 py-2.5"
            >
              {t.closeCamera ?? 'Close'}
            </button>
          </div>
        </div>
      )}

      {/* Scanning indicator with thumbnail preview */}
      {scanning && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 flex items-center gap-3">
          {previewUrl && (
            <img
              src={previewUrl}
              alt=""
              className="w-12 h-12 object-cover rounded-lg border border-slate-800 shrink-0"
            />
          )}
          <div className="flex items-center gap-2 text-xs text-teal-300 font-bold">
            <svg className="animate-spin h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span>{t.scanning}</span>
          </div>
        </div>
      )}

      {message && !scanning && (
        <div className="space-y-2 text-left" role="status">
          <p className="text-xs text-amber-400/90 leading-relaxed">{message}</p>
          {alternativeMode && previewUrl && (
            <button
              type="button"
              onClick={() => {
                setMode(alternativeMode);
                void identifyImage(previewUrl, alternativeMode);
              }}
              className="text-xs font-bold text-teal-400 hover:text-teal-300 underline underline-offset-2"
            >
              {alternativeMode === 'artwork'
                ? (t.tryArtwork ?? 'Try as artwork')
                : (t.tryCaption ?? 'Try as wall label')}
            </button>
          )}
        </div>
      )}

      {reading && !scanning && (
        <div className="bg-slate-950/70 border border-teal-900/60 rounded-2xl p-4 space-y-3 text-left animate-fade-in">
          <div className="flex items-start gap-3">
            {previewUrl && (
              <img
                src={previewUrl}
                alt=""
                className="w-14 h-14 object-cover rounded-xl border border-slate-800 shrink-0"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] text-slate-500">
                {reading.source === 'caption' ? t.fromCaption : t.fromArtwork}
              </p>
              <p className="text-sm font-bold text-slate-100 break-words">
                {reading.title}
                {reading.artist && <span className="text-slate-400 font-medium"> — {reading.artist}</span>}
              </p>
              <p className={`text-xs ${reading.confidence < LOW_CONFIDENCE ? 'text-amber-400/90' : 'text-slate-400'}`}>
                {reading.confidence < LOW_CONFIDENCE ? (t.lowConfidence ?? t.confirm) : t.confirm}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setReading(null);
                setPreviewUrl(null);
                onApply(reading.title, reading.artist);
              }}
              className="flex-1 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs py-2.5 px-3 rounded-xl active:scale-[0.98] transition-all"
            >
              {t.apply}
            </button>
            <button
              type="button"
              onClick={() => {
                setReading(null);
                setPreviewUrl(null);
                void startLiveCamera(facingMode);
              }}
              className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold px-3 py-2.5 rounded-xl active:scale-[0.98] transition-all"
            >
              {t.retake ?? 'Retake'}
            </button>
            <button
              type="button"
              onClick={() => {
                setReading(null);
                setPreviewUrl(null);
              }}
              className="text-xs text-slate-400 hover:text-slate-200 px-2 underline underline-offset-2"
            >
              {t.dismiss}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
