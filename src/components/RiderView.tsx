'use client';

import { useState } from 'react';
import { buildGoogleMapsUrl, buildWazeUrl } from '@/lib/geo';
import { buildRiderShareMessage, formatPeso } from '@/lib/parser';
import { updateDelivery } from '@/lib/supabase';
import type { Delivery } from '@/lib/types';
import {
  CheckIcon,
  CopyIcon,
  MessageIcon,
  NavArrowIcon,
  PhoneIcon,
  PinIcon,
} from './Icons';
import { RiderProfitBar } from './RiderProfitBar';

interface RiderViewProps {
  delivery: Delivery;
  shareUrl: string;
  onUpdated: (delivery: Delivery) => void;
  onSwitchToBuyer: () => void;
}

export function RiderView({
  delivery,
  shareUrl,
  onUpdated,
  onSwitchToBuyer,
}: RiderViewProps) {
  const [photoZoomed, setPhotoZoomed] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasGps = delivery.gps_lat !== null && delivery.gps_lng !== null;
  const fallbackAddr = [delivery.landmark_note, delivery.raw_address].filter(Boolean).join(', ');
  const mapsUrl = buildGoogleMapsUrl(delivery.gps_lat, delivery.gps_lng, fallbackAddr);
  const wazeUrl = buildWazeUrl(delivery.gps_lat, delivery.gps_lng, fallbackAddr);
  const isPaid = delivery.cod_amount <= 0;
  const isDelivered = delivery.status === 'delivered';
  const isRts = delivery.status === 'rts';

  async function setStatus(status: Delivery['status']) {
    setUpdatingStatus(true);
    try {
      const res = await updateDelivery(
        delivery.id,
        {
          status,
          delivered_at: status === 'delivered' ? new Date().toISOString() : null,
        },
        delivery
      );
      onUpdated(res.delivery);
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleCopyLink() {
    const text = buildRiderShareMessage(delivery, shareUrl);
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
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-3.5 pb-28">
      {/* 1. HUGE Sunlight-Readable COD / PAID Hero */}
      <section
        className={`rounded-2xl p-4 text-center ${
          isPaid
            ? 'border-2 border-emerald-700 bg-brand text-white'
            : 'border-2 border-ink bg-ink text-white'
        }`}
      >
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] opacity-85">
          {isPaid ? 'Payment Status' : 'COD Amount to Collect'}
        </p>
        <h1 className="mt-1 text-5xl font-black tracking-tight tabular-nums leading-none">
          {isPaid ? 'PAID' : formatPeso(delivery.cod_amount)}
        </h1>
        {isPaid && (
          <p className="mt-1 text-sm font-bold text-emerald-100">
            ₱0 to collect — drop off only
          </p>
        )}
        {(isDelivered || isRts) && (
          <span className="mt-2 inline-block rounded-full bg-white/20 px-3 py-0.5 text-xs font-extrabold uppercase tracking-wide">
            {isDelivered ? 'Marked Delivered' : 'Marked RTS'}
          </span>
        )}
      </section>

      {/* 2. Navigation Deep Links (Zero heavy map SDKs!) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-maps px-4 text-base font-black text-white active:opacity-90"
        >
          <NavArrowIcon className="h-5 w-5" />
          OPEN IN GOOGLE MAPS
        </a>
        <a
          href={wazeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-waze px-4 text-base font-black text-ink active:opacity-90"
        >
          <PinIcon className="h-5 w-5" />
          WAZE
        </a>
      </div>

      {/* Coordinate / fallback indicator */}
      <p className="text-center text-[11px] font-semibold text-ink-muted tabular-nums">
        {hasGps
          ? `Locked GPS: ${delivery.gps_lat!.toFixed(5)}, ${delivery.gps_lng!.toFixed(5)}${
              delivery.gps_accuracy_m ? ` (±${Math.round(delivery.gps_accuracy_m)}m)` : ''
            }`
          : 'No GPS pin yet — navigation uses raw address fallback'}
      </p>

      {/* 3. Buyer Name + One-Tap Call / SMS */}
      <section className="rounded-2xl border-2 border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Buyer
            </p>
            <p className="truncate text-xl font-black text-ink">
              {delivery.buyer_name || 'Buyer'}
            </p>
            {delivery.buyer_phone && (
              <p className="text-sm font-bold tabular-nums text-ink-muted">
                {delivery.buyer_phone}
              </p>
            )}
          </div>
        </div>

        {delivery.buyer_phone ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <a
              href={`tel:${delivery.buyer_phone}`}
              className="flex h-[52px] items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-black text-white active:bg-brand-dark"
            >
              <PhoneIcon className="h-5 w-5" />
              CALL
            </a>
            <a
              href={`sms:${delivery.buyer_phone}`}
              className="flex h-[52px] items-center justify-center gap-2 rounded-xl border-2 border-ink bg-white px-4 text-sm font-black text-ink active:bg-canvas"
            >
              <MessageIcon className="h-5 w-5" />
              SMS
            </a>
          </div>
        ) : (
          <p className="mt-2 text-xs text-ink-subtle">No buyer phone number saved.</p>
        )}
      </section>

      {/* 4. Gate / Landmark Photo + Bold Landmark Note */}
      <section className="overflow-hidden rounded-2xl border-2 border-line bg-surface">
        {delivery.gate_photo_url ? (
          <button
            type="button"
            onClick={() => setPhotoZoomed(true)}
            className="relative block w-full bg-zinc-100 text-left"
          >
            <img
              src={delivery.gate_photo_url}
              alt="Buyer gate or landmark"
              className="max-h-64 w-full object-cover"
            />
            <span className="absolute bottom-2 right-2 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-bold text-white">
              Tap to zoom
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-between border-b border-line bg-canvas px-4 py-3 text-xs font-semibold text-ink-muted">
            <span>No gate photo uploaded yet.</span>
            <button
              type="button"
              onClick={onSwitchToBuyer}
              className="font-bold text-brand underline"
            >
              Add photo
            </button>
          </div>
        )}

        <div className="space-y-2 p-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Landmark Note
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-snug text-ink">
              {delivery.landmark_note || 'No landmark note yet.'}
            </p>
          </div>

          {delivery.raw_address && (
            <div className="border-t border-line pt-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Address
              </p>
              <p className="text-sm font-semibold text-ink-muted">{delivery.raw_address}</p>
            </div>
          )}

          {delivery.items_summary && (
            <div className="border-t border-line pt-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Parcel Items
              </p>
              <p className="text-sm font-semibold text-ink">{delivery.items_summary}</p>
            </div>
          )}
        </div>
      </section>

      {/* 5. Quick Rider Status & Share Actions */}
      <section className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={updatingStatus || isDelivered}
          onClick={() => setStatus('delivered')}
          className={`flex h-12 items-center justify-center gap-1 rounded-xl border text-xs font-extrabold ${
            isDelivered
              ? 'border-brand bg-brand text-white'
              : 'border-brand bg-white text-brand active:bg-brand-soft'
          }`}
        >
          <CheckIcon className="h-4 w-4" />
          {isDelivered ? 'Delivered' : 'Mark Done'}
        </button>
        <button
          type="button"
          disabled={updatingStatus || isRts}
          onClick={() => setStatus('rts')}
          className={`flex h-12 items-center justify-center rounded-xl border text-xs font-extrabold ${
            isRts
              ? 'border-red-700 bg-red-700 text-white'
              : 'border-line bg-white text-red-700 active:bg-red-50'
          }`}
        >
          {isRts ? 'RTS Logged' : 'Mark RTS'}
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          className="flex h-12 items-center justify-center gap-1 rounded-xl border border-ink bg-white text-xs font-extrabold text-ink active:bg-canvas"
        >
          <CopyIcon className="h-4 w-4" />
          {copied ? 'Copied!' : 'Share'}
        </button>
      </section>

      {/* Fullscreen Photo Lightbox */}
      {photoZoomed && delivery.gate_photo_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed gate photo"
          onClick={() => setPhotoZoomed(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 p-4"
        >
          <img
            src={delivery.gate_photo_url}
            alt="Zoomed gate or landmark"
            className="max-h-[82dvh] w-auto rounded-lg object-contain"
          />
          <button
            type="button"
            onClick={() => setPhotoZoomed(false)}
            className="mt-4 rounded-xl bg-white px-6 py-2.5 text-sm font-black text-ink"
          >
            Close
          </button>
        </div>
      )}

      {/* Offline-First Persistent Rider Net Profit Bottom Drawer */}
      <RiderProfitBar
        deliveryId={delivery.id}
        buyerName={delivery.buyer_name}
        destLat={delivery.gps_lat}
        destLng={delivery.gps_lng}
      />
    </div>
  );
}
