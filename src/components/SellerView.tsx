'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  SAMPLE_ORDERS,
  buildBuyerShareMessage,
  formatPeso,
  generateDeliveryId,
  parseOrderHeuristic,
} from '@/lib/parser';
import {
  createDelivery,
  isSupabaseConfigured,
  listRecentDeliveries,
  removeLocalDelivery,
} from '@/lib/supabase';
import type { Delivery, ParsedOrder } from '@/lib/types';
import { CheckIcon, CopyIcon, PinIcon } from './Icons';

const STATUS_BADGE: Record<Delivery['status'], { label: string; className: string }> = {
  awaiting_pin: { label: 'Awaiting Pin', className: 'bg-amber-100 text-amber-900 border-amber-200' },
  ready: { label: 'Pin Ready', className: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  delivered: { label: 'Delivered', className: 'bg-zinc-900 text-white border-zinc-900' },
  rts: { label: 'RTS', className: 'bg-red-100 text-red-900 border-red-200' },
};

function shortTimeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

export function SellerView() {
  const [rawText, setRawText] = useState('');
  const [fields, setFields] = useState<ParsedOrder>({
    buyer_name: '',
    buyer_phone: '',
    items_summary: '',
    cod_amount: 0,
    raw_address: '',
    landmark_note: '',
  });
  const [parseEngine, setParseEngine] = useState<string | null>(null);
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdDelivery, setCreatedDelivery] = useState<Delivery | null>(null);
  const [createdSource, setCreatedSource] = useState<'supabase' | 'local' | null>(null);
  const [saveWarning, setSaveWarning] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [recent, setRecent] = useState<Delivery[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [origin, setOrigin] = useState('');
  const [supabaseReady, setSupabaseReady] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setSupabaseReady(isSupabaseConfigured());

    listRecentDeliveries(12)
      .then(({ deliveries }) => setRecent(deliveries))
      .finally(() => setLoadingRecent(false));
  }, []);

  function handleRawChange(value: string) {
    setRawText(value);
    setErrorMsg('');
    if (!value.trim()) {
      setParseEngine(null);
      return;
    }
    const parsed = parseOrderHeuristic(value);
    setFields(parsed);
    setParseEngine('instant');
  }

  function applySample(text: string) {
    handleRawChange(text);
  }

  async function handleAiParse() {
    if (!rawText.trim()) {
      setErrorMsg('Paste a Messenger or Viber order message first.');
      return;
    }
    setIsAiParsing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/parse-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawText }),
      });
      if (!res.ok) throw new Error('Parse request failed');
      const data = (await res.json()) as { parsed: ParsedOrder; engine: string };
      setFields(data.parsed);
      setParseEngine(data.engine);
    } catch {
      const fallback = parseOrderHeuristic(rawText);
      setFields(fallback);
      setParseEngine('instant');
    } finally {
      setIsAiParsing(false);
    }
  }

  async function handleGenerateLink(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSaveWarning('');

    if (!fields.buyer_name.trim() && !fields.raw_address.trim() && !fields.items_summary.trim()) {
      setErrorMsg('Add at least a buyer name, item, or address before generating a link.');
      return;
    }

    setIsSaving(true);
    const now = new Date().toISOString();
    const id = generateDeliveryId();
    const delivery: Delivery = {
      id,
      buyer_name: fields.buyer_name.trim(),
      buyer_phone: fields.buyer_phone.trim(),
      items_summary: fields.items_summary.trim(),
      cod_amount: Math.max(0, Number(fields.cod_amount) || 0),
      raw_address: fields.raw_address.trim(),
      landmark_note: fields.landmark_note.trim(),
      gps_lat: null,
      gps_lng: null,
      gps_accuracy_m: null,
      gate_photo_url: '',
      status: 'awaiting_pin',
      raw_message: rawText.trim(),
      pin_confirmed_at: null,
      delivered_at: null,
      created_at: now,
      updated_at: now,
    };

    try {
      const result = await createDelivery(delivery);
      setCreatedDelivery(result.delivery);
      setCreatedSource(result.source);
      if (result.warning) setSaveWarning(result.warning);
      setRecent((prev) => [result.delivery, ...prev.filter((d) => d.id !== result.delivery.id)].slice(0, 12));
    } catch {
      setErrorMsg('Could not save delivery. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  async function copyText(key: string, text: string) {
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
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
  }

  function handleResetForm() {
    setRawText('');
    setFields({
      buyer_name: '',
      buyer_phone: '',
      items_summary: '',
      cod_amount: 0,
      raw_address: '',
      landmark_note: '',
    });
    setParseEngine(null);
    setCreatedDelivery(null);
    setSaveWarning('');
    setErrorMsg('');
  }

  function handleDeleteLocal(id: string) {
    removeLocalDelivery(id);
    setRecent((prev) => prev.filter((d) => d.id !== id));
    if (createdDelivery?.id === id) setCreatedDelivery(null);
  }

  const shareUrl = createdDelivery ? `${origin}/d/${createdDelivery.id}` : '';
  const messengerMsg = createdDelivery ? buildBuyerShareMessage(createdDelivery, shareUrl) : '';

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg px-4 pb-12 pt-5">
      {/* Compact Header */}
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white">
            <PinIcon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold leading-tight tracking-tight text-ink">
              Logistiq
            </h1>
            <p className="text-xs font-medium text-ink-muted">
              Chat-to-Dispatch · One link for buyer &amp; rider
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            supabaseReady
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {supabaseReady ? 'Cloud Sync' : 'Local Mode'}
        </span>
      </header>

      {/* Generated Delivery Link Banner */}
      {createdDelivery && (
        <section
          aria-live="polite"
          className="mb-5 rounded-2xl border-2 border-brand bg-white p-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand">
              <CheckIcon className="h-4 w-4" />
              Delivery Link Ready
            </span>
            <span className="text-xs font-medium text-ink-muted">
              {createdSource === 'supabase' ? 'Synced to cloud' : 'Saved on device'}
            </span>
          </div>

          {saveWarning && (
            <p className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
              {saveWarning}
            </p>
          )}

          <div className="mb-3 rounded-xl border border-line bg-canvas px-3 py-2.5 font-mono text-sm font-semibold text-ink break-all">
            {shareUrl || `/d/${createdDelivery.id}`}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => copyText('link', shareUrl || `/d/${createdDelivery.id}`)}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-sm font-bold text-white active:bg-brand-dark"
            >
              {copiedKey === 'link' ? (
                <>
                  <CheckIcon className="h-4 w-4" /> Copied Link
                </>
              ) : (
                <>
                  <CopyIcon className="h-4 w-4" /> Copy Link
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => copyText('msg', messengerMsg)}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-ink bg-white px-3 text-sm font-bold text-ink active:bg-canvas"
            >
              {copiedKey === 'msg' ? (
                <>
                  <CheckIcon className="h-4 w-4" /> Copied Msg
                </>
              ) : (
                <>
                  <CopyIcon className="h-4 w-4" /> Copy Template
                </>
              )}
            </button>
          </div>

          <div className="mt-3 rounded-xl border border-line bg-canvas p-3">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Messenger / Viber template
            </p>
            <p className="whitespace-pre-line text-xs leading-relaxed text-ink">
              {messengerMsg}
            </p>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <Link
              href={`/d/${createdDelivery.id}`}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-line bg-white px-3 text-xs font-bold text-ink hover:bg-canvas"
            >
              Open /d/{createdDelivery.id} →
            </Link>
            <button
              type="button"
              onClick={handleResetForm}
              className="h-10 px-2 text-xs font-semibold text-ink-muted underline underline-offset-2"
            >
              New Order
            </button>
          </div>
        </section>
      )}

      {/* Main Seller Form */}
      <form
        onSubmit={handleGenerateLink}
        className="rounded-2xl border border-line bg-surface p-4"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <label htmlFor="raw-order" className="text-sm font-bold text-ink">
            Paste Messenger / Viber Order
          </label>
          {parseEngine && (
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
              {parseEngine === 'groq'
                ? 'Groq AI'
                : parseEngine === 'gemini'
                ? 'Gemini AI'
                : 'Instant parser'}
            </span>
          )}
        </div>

        <textarea
          id="raw-order"
          rows={4}
          value={rawText}
          onChange={(e) => handleRawChange(e.target.value)}
          placeholder={'Paste messy chat text here...\ne.g. Anna Cruz, 09171234567, Purok 3 Brgy. Poblacion, COD ₱350, 1 pink dress S'}
          className="w-full rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-subtle"
        />

        {/* Sample quick-fill chips + optional AI parse */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_ORDERS.map((sample, idx) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => applySample(sample.text)}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:border-ink hover:text-ink"
              >
                Sample {idx + 1}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleAiParse}
            disabled={isAiParsing || !rawText.trim()}
            className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-bold text-ink disabled:opacity-40"
          >
            {isAiParsing ? 'Parsing…' : 'Smart Parse'}
          </button>
        </div>

        {/* Editable Extracted Fields */}
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="buyer-name" className="mb-1 block text-xs font-semibold text-ink-muted">
                Buyer Name
              </label>
              <input
                id="buyer-name"
                type="text"
                value={fields.buyer_name}
                onChange={(e) => setFields((f) => ({ ...f, buyer_name: e.target.value }))}
                placeholder="Maria Santos"
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div>
              <label htmlFor="buyer-phone" className="mb-1 block text-xs font-semibold text-ink-muted">
                Mobile Number
              </label>
              <input
                id="buyer-phone"
                type="tel"
                inputMode="tel"
                value={fields.buyer_phone}
                onChange={(e) => setFields((f) => ({ ...f, buyer_phone: e.target.value }))}
                placeholder="09171234567"
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm tabular-nums text-ink placeholder:text-ink-subtle"
              />
            </div>
          </div>

          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <div>
              <label htmlFor="cod-amount" className="mb-1 block text-xs font-semibold text-ink-muted">
                COD Amount (₱)
              </label>
              <input
                id="cod-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={fields.cod_amount === 0 ? '' : fields.cod_amount}
                onChange={(e) =>
                  setFields((f) => ({
                    ...f,
                    cod_amount: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                  }))
                }
                placeholder="0 (PAID)"
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-bold tabular-nums text-ink placeholder:text-ink-subtle"
              />
            </div>
            <button
              type="button"
              onClick={() => setFields((f) => ({ ...f, cod_amount: 0 }))}
              className={`h-11 rounded-xl border px-3.5 text-xs font-bold ${
                fields.cod_amount === 0
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-white text-ink-muted'
              }`}
            >
              PAID (₱0)
            </button>
          </div>

          <div>
            <label htmlFor="items-summary" className="mb-1 block text-xs font-semibold text-ink-muted">
              Items Summary
            </label>
            <input
              id="items-summary"
              type="text"
              value={fields.items_summary}
              onChange={(e) => setFields((f) => ({ ...f, items_summary: e.target.value }))}
              placeholder="e.g. 2x Floral terno M, 1x sandals"
              className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-subtle"
            />
          </div>

          <div>
            <label htmlFor="raw-address" className="mb-1 block text-xs font-semibold text-ink-muted">
              Raw Address / Barangay
            </label>
            <input
              id="raw-address"
              type="text"
              value={fields.raw_address}
              onChange={(e) => setFields((f) => ({ ...f, raw_address: e.target.value }))}
              placeholder="Purok 3, Brgy. Poblacion, City"
              className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-subtle"
            />
          </div>

          <div>
            <label htmlFor="landmark-note" className="mb-1 block text-xs font-semibold text-ink-muted">
              Landmark Hint (optional — buyer can confirm)
            </label>
            <input
              id="landmark-note"
              type="text"
              value={fields.landmark_note}
              onChange={(e) => setFields((f) => ({ ...f, landmark_note: e.target.value }))}
              placeholder="e.g. Green gate beside sari-sari store"
              className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-subtle"
            />
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={isSaving}
          className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-extrabold text-white active:bg-brand-dark disabled:opacity-60"
        >
          <PinIcon className="h-5 w-5" />
          {isSaving ? 'Generating Link…' : 'Generate Delivery Link'}
        </button>
      </form>

      {/* Recent Deliveries */}
      <section className="mt-6">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Recent Deliveries
          </h2>
          <Link
            href="/d/demo-pin"
            className="text-xs font-bold text-brand underline underline-offset-2"
          >
            Preview Rider Demo →
          </Link>
        </div>

        {loadingRecent ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-center text-xs text-ink-muted">
            Loading recent deliveries…
          </p>
        ) : recent.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-5 text-center">
            <p className="text-sm font-semibold text-ink">No deliveries yet</p>
            <p className="mt-1 text-xs text-ink-muted">
              Tap a sample above and generate your first shareable <code className="font-mono">/d/[id]</code> link.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {recent.map((d) => {
              const badge = STATUS_BADGE[d.status];
              const link = origin ? `${origin}/d/${d.id}` : `/d/${d.id}`;
              return (
                <li
                  key={d.id}
                  className="rounded-2xl border border-line bg-surface p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {d.buyer_name || 'Unnamed Buyer'}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {d.items_summary || d.raw_address || d.id}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2.5">
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <span className="font-extrabold text-ink">
                        {d.cod_amount > 0 ? formatPeso(d.cod_amount) : 'PAID'}
                      </span>
                      <span className="text-ink-subtle">· {shortTimeAgo(d.created_at)}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(`row-${d.id}`, link)}
                        className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px] font-bold text-ink"
                      >
                        {copiedKey === `row-${d.id}` ? 'Copied!' : 'Copy'}
                      </button>
                      <Link
                        href={`/d/${d.id}`}
                        className="rounded-lg bg-ink px-2.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        Open
                      </Link>
                      {!supabaseReady && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLocal(d.id)}
                          aria-label={`Remove ${d.buyer_name || d.id}`}
                          className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-ink-subtle hover:text-red-700"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <footer className="mt-8 text-center text-[11px] text-ink-subtle">
        Zero map SDKs · Zero login walls · Works offline on weak mobile data
      </footer>
    </div>
  );
}
