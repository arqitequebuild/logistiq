'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchDeliveryById } from '@/lib/supabase';
import { isPinConfigured, type Delivery } from '@/lib/types';
import { BuyerPinView } from './BuyerPinView';
import { RiderView } from './RiderView';
import { PinIcon } from './Icons';

type ViewMode = 'rider' | 'buyer';

interface DeliveryWorkspaceProps {
  id: string;
}

export function DeliveryWorkspace({ id }: DeliveryWorkspaceProps) {
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [source, setSource] = useState<'supabase' | 'local' | 'demo'>('local');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<ViewMode>('buyer');
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
    let active = true;

    fetchDeliveryById(id)
      .then((res) => {
        if (!active) return;
        setDelivery(res.delivery);
        setSource(res.source);
        if (res.delivery) {
          // Default to high-contrast Rider View once a pin or landmark is set
          setMode(isPinConfigured(res.delivery) ? 'rider' : 'buyer');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const shareUrl = origin ? `${origin}/d/${id}` : `/d/${id}`;

  if (loading) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-line border-t-brand" />
        <p className="mt-3 text-sm font-semibold text-ink-muted">Loading delivery…</p>
      </div>
    );
  }

  if (!delivery) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
          <PinIcon className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-ink">Delivery Not Found</h1>
        <p className="mt-2 max-w-xs text-sm text-ink-muted">
          We couldn&apos;t find delivery <code className="font-mono font-bold text-ink">{id}</code>.
          If this app is running in local demo mode, links are stored on the seller&apos;s browser until Supabase keys are added.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-center rounded-xl bg-brand px-5 text-sm font-bold text-white"
          >
            Go to Seller Dispatch
          </Link>
          <Link
            href="/d/demo-pin"
            className="inline-flex h-12 items-center justify-center rounded-xl border border-ink bg-white px-5 text-sm font-bold text-ink"
          >
            Try Demo Link
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg px-4 pt-3">
      {/* Compact Sticky Top Switcher Bar */}
      <header className="sticky top-0 z-30 -mx-4 mb-3 border-b border-line bg-canvas/95 px-4 pb-2.5 pt-2 backdrop-blur">
        <div className="mb-2 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-extrabold tracking-tight text-ink"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-white">
              <PinIcon className="h-3.5 w-3.5" />
            </span>
            Logistiq
          </Link>
          <div className="flex items-center gap-1.5">
            {source === 'demo' && (
              <span className="rounded-full border border-emerald-200 bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                Demo Preview
              </span>
            )}
            <span className="rounded-full border border-line bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-ink-muted">
              #{delivery.id}
            </span>
          </div>
        </div>

        {/* High-contrast Tab Switcher */}
        <div
          role="tablist"
          aria-label="Delivery mode"
          className="grid grid-cols-2 rounded-xl border border-line bg-surface p-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'rider'}
            onClick={() => setMode('rider')}
            className={`h-10 rounded-lg text-xs font-extrabold transition-colors ${
              mode === 'rider'
                ? 'bg-ink text-white'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Rider View
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'buyer'}
            onClick={() => setMode('buyer')}
            className={`h-10 rounded-lg text-xs font-extrabold transition-colors ${
              mode === 'buyer'
                ? 'bg-brand text-white'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Buyer Pin Setup
          </button>
        </div>
      </header>

      <main>
        {mode === 'rider' ? (
          <RiderView
            delivery={delivery}
            shareUrl={shareUrl}
            onUpdated={(next) => setDelivery(next)}
            onSwitchToBuyer={() => setMode('buyer')}
          />
        ) : (
          <BuyerPinView
            delivery={delivery}
            shareUrl={shareUrl}
            onUpdated={(next) => setDelivery(next)}
            onSwitchToRider={() => setMode('rider')}
          />
        )}
      </main>
    </div>
  );
}
