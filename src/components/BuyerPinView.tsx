'use client';

import { useRef, useState } from 'react';
import { buildRiderShareMessage, formatPeso } from '@/lib/parser';
import { parseCoordinatesInput } from '@/lib/geo';
import { compressGatePhoto, formatKB } from '@/lib/image-compress';
import { updateDelivery, uploadGatePhoto } from '@/lib/supabase';
import type { Delivery } from '@/lib/types';
import { CameraIcon, CheckIcon, CopyIcon, CrosshairIcon, PinIcon } from './Icons';

interface BuyerPinViewProps {
  delivery: Delivery;
  shareUrl: string;
  onUpdated: (delivery: Delivery) => void;
  onSwitchToRider: () => void;
}

function accuracyMeta(meters: number | null): { label: string; className: string } {
  if (meters === null) return { label: 'Manual pin', className: 'bg-zinc-100 text-zinc-700' };
  if (meters <= 20) return { label: `±${Math.round(meters)}m · Exact`, className: 'bg-emerald-100 text-emerald-900' };
  if (meters <= 60) return { label: `±${Math.round(meters)}m · Good`, className: 'bg-amber-100 text-amber-900' };
  return { label: `±${Math.round(meters)}m · Weak GPS`, className: 'bg-red-100 text-red-900' };
}

export function BuyerPinView({
  delivery,
  shareUrl,
  onUpdated,
  onSwitchToRider,
}: BuyerPinViewProps) {
  const [lat, setLat] = useState<number | null>(delivery.gps_lat);
  const [lng, setLng] = useState<number | null>(delivery.gps_lng);
  const [accuracy, setAccuracy] = useState<number | null>(delivery.gps_accuracy_m);
  const [coordInput, setCoordInput] = useState(
    delivery.gps_lat !== null && delivery.gps_lng !== null
      ? `${delivery.gps_lat.toFixed(6)}, ${delivery.gps_lng.toFixed(6)}`
      : ''
  );
  const [showManual, setShowManual] = useState(false);
  const [landmark, setLandmark] = useState(delivery.landmark_note);
  const [photoPreview, setPhotoPreview] = useState(delivery.gate_photo_url);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [compressionNote, setCompressionNote] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedRider, setCopiedRider] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleGetGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('GPS is not supported on this browser. Paste coordinates below instead.');
      setShowManual(true);
      return;
    }

    setIsLocating(true);
    setErrorMsg('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setLat(nextLat);
        setLng(nextLng);
        setAccuracy(pos.coords.accuracy);
        setCoordInput(`${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}`);
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        const msgMap: Record<number, string> = {
          1: 'Location permission blocked. Allow GPS in browser settings or paste coordinates below.',
          2: 'GPS signal unavailable. Step near a window/gate and retry.',
          3: 'GPS timed out on weak signal. Try again or paste coordinates manually.',
        };
        setErrorMsg(msgMap[err.code] || 'Could not detect location.');
        setShowManual(true);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function handleApplyManualCoords() {
    const parsed = parseCoordinatesInput(coordInput);
    if (!parsed) {
      setErrorMsg('Paste valid coordinates like "14.5995, 120.9842" or a Google Maps link.');
      return;
    }
    setErrorMsg('');
    setLat(parsed.lat);
    setLng(parsed.lng);
    setAccuracy(null);
    setCoordInput(`${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)}`);
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCompressing(true);
    setErrorMsg('');
    setCompressionNote('');
    try {
      const result = await compressGatePhoto(file);
      setPhotoBlob(result.blob);
      setPhotoPreview(result.dataUrl);
      setCompressionNote(
        `${formatKB(result.originalBytes)} → ${formatKB(result.compressedBytes)} JPEG (${result.width}×${result.height})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process that photo.');
    } finally {
      setIsCompressing(false);
    }
  }

  async function handleSave() {
    setErrorMsg('');
    setSavedNotice('');

    if (lat === null && lng === null && !landmark.trim() && !photoPreview) {
      setErrorMsg('Please lock your GPS pin, add a gate photo, or write a landmark note.');
      return;
    }

    setIsSaving(true);
    try {
      let finalPhotoUrl = photoPreview;
      if (photoBlob) {
        const uploaded = await uploadGatePhoto(delivery.id, photoBlob, photoPreview);
        finalPhotoUrl = uploaded.url;
      }

      const now = new Date().toISOString();
      const result = await updateDelivery(
        delivery.id,
        {
          gps_lat: lat,
          gps_lng: lng,
          gps_accuracy_m: accuracy,
          landmark_note: landmark.trim(),
          gate_photo_url: finalPhotoUrl,
          status: delivery.status === 'delivered' ? 'delivered' : 'ready',
          pin_confirmed_at: now,
        },
        delivery
      );

      onUpdated(result.delivery);
      setPhotoBlob(null);
      setSavedNotice(
        result.warning ||
          (result.source === 'supabase'
            ? 'Gate pin & photo locked! Forward this link to your rider.'
            : 'Saved on this device! Forward this link to your rider.')
      );
    } catch {
      setErrorMsg('Could not save right now. Check connection and tap Save again.');
    } finally {
      setIsSaving(false);
    }
  }

  async function copy(text: string, which: 'link' | 'template') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (which === 'link') {
      setCopiedRider(true);
      window.setTimeout(() => setCopiedRider(false), 2000);
    } else {
      setCopiedTemplate(true);
      window.setTimeout(() => setCopiedTemplate(false), 2000);
    }
  }

  const acc = accuracyMeta(accuracy);
  const hasPin = lat !== null && lng !== null;
  const riderSaved = Boolean(delivery.pin_confirmed_at) || Boolean(savedNotice);

  return (
    <div className="space-y-4 pb-10">
      {/* Order Summary */}
      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Your Order
            </p>
            <h1 className="mt-0.5 text-lg font-extrabold text-ink">
              {delivery.buyer_name || 'Buyer'}
            </h1>
            {delivery.items_summary && (
              <p className="mt-1 text-sm text-ink-muted">{delivery.items_summary}</p>
            )}
            {delivery.raw_address && (
              <p className="mt-1 text-xs text-ink-subtle">{delivery.raw_address}</p>
            )}
          </div>
          <div
            className={`shrink-0 rounded-xl px-3 py-2 text-right tabular-nums ${
              delivery.cod_amount > 0
                ? 'bg-amber-50 text-amber-950 border border-amber-200'
                : 'bg-brand-soft text-brand border border-emerald-200'
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wide">
              {delivery.cod_amount > 0 ? 'COD' : 'Status'}
            </p>
            <p className="text-base font-black leading-tight">
              {delivery.cod_amount > 0 ? formatPeso(delivery.cod_amount) : 'PAID'}
            </p>
          </div>
        </div>
      </section>

      {/* Lock My Exact Gate & Pin Card */}
      <section className="rounded-2xl border-2 border-ink bg-surface p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
            <PinIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-ink leading-tight">
              Lock My Exact Gate &amp; Pin
            </h2>
            <p className="text-xs text-ink-muted">
              No app or login needed — helps the rider arrive on the first try.
            </p>
          </div>
        </div>

        {/* Step 1: GPS Pin */}
        <div className="space-y-2.5 border-t border-line pt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
            1. Exact GPS Location
          </p>

          <button
            type="button"
            onClick={handleGetGps}
            disabled={isLocating}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-extrabold text-white active:bg-brand-dark disabled:opacity-60"
          >
            <CrosshairIcon className="h-5 w-5" />
            {isLocating ? 'Getting GPS Fix…' : hasPin ? 'Update My GPS Location' : 'Use My Current GPS Location'}
          </button>

          {hasPin && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-brand-soft px-3 py-2.5">
              <div className="font-mono text-xs font-bold text-ink tabular-nums">
                {lat.toFixed(6)}, {lng.toFixed(6)}
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${acc.className}`}>
                {acc.label}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="text-xs font-semibold text-ink-muted underline underline-offset-2"
          >
            {showManual ? 'Hide manual coordinates' : 'Or paste coordinates / Google Maps link'}
          </button>

          {showManual && (
            <div className="flex gap-2">
              <input
                type="text"
                value={coordInput}
                onChange={(e) => setCoordInput(e.target.value)}
                placeholder="14.5995, 120.9842 or Maps URL"
                className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 text-xs font-mono text-ink"
              />
              <button
                type="button"
                onClick={handleApplyManualCoords}
                className="h-11 shrink-0 rounded-xl border border-ink bg-white px-3 text-xs font-bold text-ink"
              >
                Set Pin
              </button>
            </div>
          )}
        </div>

        {/* Step 2: Compressed Gate / Landmark Photo */}
        <div className="mt-4 space-y-2.5 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              2. Gate / Landmark Photo
            </p>
            <span className="text-[10px] font-semibold text-brand">Auto-shrunk &lt; 70KB</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelected}
            className="hidden"
          />

          {photoPreview ? (
            <div className="overflow-hidden rounded-xl border border-line bg-canvas">
              <img
                src={photoPreview}
                alt="Buyer gate or landmark preview"
                className="max-h-56 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-[11px] font-semibold text-brand">
                  {compressionNote || 'Gate photo attached'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-bold text-ink underline"
                  >
                    Retake
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoPreview('');
                      setPhotoBlob(null);
                      setCompressionNote('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-xs font-semibold text-red-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isCompressing}
              className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line bg-canvas px-4 text-ink hover:border-ink disabled:opacity-60"
            >
              <CameraIcon className="h-6 w-6 text-ink-muted" />
              <span className="text-sm font-bold">
                {isCompressing ? 'Compressing photo…' : 'Snap or Upload Gate Photo'}
              </span>
              <span className="text-[11px] text-ink-subtle">
                Resized on your phone to max 800px (&lt; 70KB JPEG)
              </span>
            </button>
          )}
        </div>

        {/* Step 3: Landmark Note */}
        <div className="mt-4 space-y-2 border-t border-line pt-4">
          <label
            htmlFor="buyer-landmark"
            className="block text-xs font-bold uppercase tracking-wide text-ink-muted"
          >
            3. Landmark Note for Rider
          </label>
          <textarea
            id="buyer-landmark"
            rows={2}
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="e.g., Green gate beside sari-sari store, Purok 3"
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle"
          />
        </div>

        {errorMsg && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || isCompressing}
          className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-base font-extrabold text-white active:bg-zinc-800 disabled:opacity-60"
        >
          <CheckIcon className="h-5 w-5" />
          {isSaving ? 'Saving Gate Pin…' : 'Save & Lock My Gate'}
        </button>
      </section>

      {/* Post-save: Copy Link for Rider */}
      {riderSaved && (
        <section
          aria-live="polite"
          className="rounded-2xl border-2 border-brand bg-brand-soft p-4"
        >
          <p className="text-sm font-extrabold text-brand">
            {savedNotice || 'Gate pin is locked and ready for your rider!'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Forward this same link to Grab, Lalamove, J&amp;T, Maxim, or your local rider:
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => copy(shareUrl, 'link')}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-extrabold text-white"
            >
              {copiedRider ? (
                <>
                  <CheckIcon className="h-4 w-4" /> Link Copied!
                </>
              ) : (
                <>
                  <CopyIcon className="h-4 w-4" /> Copy Link for Rider
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => copy(buildRiderShareMessage(delivery, shareUrl), 'template')}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-ink bg-white px-4 text-sm font-bold text-ink"
            >
              {copiedTemplate ? 'Template Copied!' : 'Copy Full Message'}
            </button>
          </div>

          <button
            type="button"
            onClick={onSwitchToRider}
            className="mt-3 w-full text-center text-xs font-bold text-ink underline underline-offset-2"
          >
            Preview what the rider sees →
          </button>
        </section>
      )}
    </div>
  );
}
