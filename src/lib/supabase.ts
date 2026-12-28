import type { Delivery } from './types';

/**
 * Zero-SDK Supabase REST + Storage client with automatic localStorage fallback.
 *
 * Avoids pulling ~40KB+ of @supabase/supabase-js into the initial mobile payload.
 * When NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are omitted,
 * or when a rider/buyer is offline, every operation falls back cleanly to localStorage.
 */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const STORAGE_BUCKET = process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET || 'gate-photos';

const LS_KEY = 'logistiq_deliveries_v1';
const MAX_LOCAL_ITEMS = 40;

export const DEMO_DELIVERY_ID = 'demo-pin';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function normalizeRow(row: Record<string, unknown>): Delivery {
  return {
    id: String(row.id || ''),
    buyer_name: String(row.buyer_name || ''),
    buyer_phone: String(row.buyer_phone || ''),
    items_summary: String(row.items_summary || ''),
    cod_amount: Number(row.cod_amount || 0),
    raw_address: String(row.raw_address || ''),
    landmark_note: String(row.landmark_note || ''),
    gps_lat: row.gps_lat === null || row.gps_lat === undefined ? null : Number(row.gps_lat),
    gps_lng: row.gps_lng === null || row.gps_lng === undefined ? null : Number(row.gps_lng),
    gps_accuracy_m:
      row.gps_accuracy_m === null || row.gps_accuracy_m === undefined
        ? null
        : Number(row.gps_accuracy_m),
    gate_photo_url: String(row.gate_photo_url || ''),
    status: (['awaiting_pin', 'ready', 'delivered', 'rts'].includes(String(row.status))
      ? String(row.status)
      : 'awaiting_pin') as Delivery['status'],
    raw_message: String(row.raw_message || ''),
    pin_confirmed_at: row.pin_confirmed_at ? String(row.pin_confirmed_at) : null,
    delivered_at: row.delivered_at ? String(row.delivered_at) : null,
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  };
}

// ── localStorage cache helpers ─────────────────────────────────

export function readLocalDeliveries(): Delivery[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeRow(item as Record<string, unknown>));
  } catch {
    return [];
  }
}

export function writeLocalDelivery(delivery: Delivery): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalDeliveries().filter((d) => d.id !== delivery.id);
    const updated = [delivery, ...existing].slice(0, MAX_LOCAL_ITEMS);
    window.localStorage.setItem(LS_KEY, JSON.stringify(updated));
  } catch {
    // Storage full (e.g., multiple base64 photos in offline demo mode): retry trimming photos oldest first
    try {
      const existing = readLocalDeliveries()
        .filter((d) => d.id !== delivery.id)
        .slice(0, 12)
        .map((d) => ({ ...d, gate_photo_url: d.gate_photo_url.startsWith('data:') ? '' : d.gate_photo_url }));
      window.localStorage.setItem(LS_KEY, JSON.stringify([delivery, ...existing]));
    } catch {
      // Ignore quota failures gracefully
    }
  }
}

export function getLocalDelivery(id: string): Delivery | null {
  return readLocalDeliveries().find((d) => d.id === id) || null;
}

export function removeLocalDelivery(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const next = readLocalDeliveries().filter((d) => d.id !== id);
    window.localStorage.setItem(LS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
}

// ── Remote + Fallback API ──────────────────────────────────────

export interface SaveResult {
  delivery: Delivery;
  source: 'supabase' | 'local';
  warning?: string;
}

export async function createDelivery(delivery: Delivery): Promise<SaveResult> {
  writeLocalDelivery(delivery);

  if (!isSupabaseConfigured()) {
    return { delivery, source: 'local' };
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/deliveries`, {
      method: 'POST',
      headers: supabaseHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        id: delivery.id,
        buyer_name: delivery.buyer_name,
        buyer_phone: delivery.buyer_phone,
        items_summary: delivery.items_summary,
        cod_amount: delivery.cod_amount,
        raw_address: delivery.raw_address,
        landmark_note: delivery.landmark_note,
        gps_lat: delivery.gps_lat,
        gps_lng: delivery.gps_lng,
        gps_accuracy_m: delivery.gps_accuracy_m,
        gate_photo_url: delivery.gate_photo_url,
        status: delivery.status,
        raw_message: delivery.raw_message,
        pin_confirmed_at: delivery.pin_confirmed_at,
        delivered_at: delivery.delivered_at,
      }),
    });

    if (!res.ok) {
      return {
        delivery,
        source: 'local',
        warning: `Saved locally on this device (Supabase returned ${res.status}).`,
      };
    }

    const rows = (await res.json()) as Record<string, unknown>[];
    const saved = rows[0] ? normalizeRow(rows[0]) : delivery;
    writeLocalDelivery(saved);
    return { delivery: saved, source: 'supabase' };
  } catch {
    return {
      delivery,
      source: 'local',
      warning: 'Offline — saved locally on this device.',
    };
  }
}

export async function listRecentDeliveries(limit = 15): Promise<{
  deliveries: Delivery[];
  source: 'supabase' | 'local';
}> {
  const local = readLocalDeliveries();
  if (!isSupabaseConfigured()) {
    return { deliveries: local.slice(0, limit), source: 'local' };
  }

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/deliveries?select=*&order=created_at.desc&limit=${limit}`,
      { headers: supabaseHeaders(), cache: 'no-store' }
    );
    if (!res.ok) return { deliveries: local.slice(0, limit), source: 'local' };
    const rows = (await res.json()) as Record<string, unknown>[];
    const remote = rows.map(normalizeRow);
    // Merge so offline-only drafts stay visible
    const map = new Map<string, Delivery>();
    for (const d of remote) map.set(d.id, d);
    for (const d of local) if (!map.has(d.id)) map.set(d.id, d);
    const merged = Array.from(map.values())
      .sort((a, b) => (b.created_at > a.created_at ? 1 : -1))
      .slice(0, limit);
    return { deliveries: merged, source: 'supabase' };
  } catch {
    return { deliveries: local.slice(0, limit), source: 'local' };
  }
}

export async function fetchDeliveryById(id: string): Promise<{
  delivery: Delivery | null;
  source: 'supabase' | 'local' | 'demo';
}> {
  const local = getLocalDelivery(id);

  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/deliveries?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
        { headers: supabaseHeaders(), cache: 'no-store' }
      );
      if (res.ok) {
        const rows = (await res.json()) as Record<string, unknown>[];
        if (rows[0]) {
          const found = normalizeRow(rows[0]);
          writeLocalDelivery(found);
          return { delivery: found, source: 'supabase' };
        }
      }
    } catch {
      // Offline fallback below
    }
  }

  if (local) return { delivery: local, source: 'local' };

  if (id === DEMO_DELIVERY_ID) {
    const demo: Delivery = {
      id: DEMO_DELIVERY_ID,
      buyer_name: 'Maria Santos',
      buyer_phone: '09178889999',
      items_summary: '3 pcs floral terno set M, 1 pair baby sandals size 2',
      cod_amount: 1200,
      raw_address: 'Sitio Bagong Pag-asa, Brgy. Poblacion, Tarlac City',
      landmark_note: 'Green gate beside blue sari-sari store, across waiting shed',
      gps_lat: 15.475482,
      gps_lng: 120.596351,
      gps_accuracy_m: 12,
      gate_photo_url: '',
      status: 'ready',
      raw_message: '',
      pin_confirmed_at: new Date().toISOString(),
      delivered_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    return { delivery: demo, source: 'demo' };
  }

  return { delivery: null, source: isSupabaseConfigured() ? 'supabase' : 'local' };
}

export async function updateDelivery(
  id: string,
  patch: Partial<
    Pick<
      Delivery,
      | 'buyer_name'
      | 'buyer_phone'
      | 'raw_address'
      | 'landmark_note'
      | 'gps_lat'
      | 'gps_lng'
      | 'gps_accuracy_m'
      | 'gate_photo_url'
      | 'status'
      | 'pin_confirmed_at'
      | 'delivered_at'
    >
  >,
  current: Delivery
): Promise<SaveResult> {
  const now = new Date().toISOString();
  const optimistic: Delivery = {
    ...current,
    ...patch,
    updated_at: now,
  };
  writeLocalDelivery(optimistic);

  if (!isSupabaseConfigured()) {
    return { delivery: optimistic, source: 'local' };
  }

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/deliveries?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: supabaseHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ ...patch, updated_at: now }),
      }
    );

    if (!res.ok) {
      return {
        delivery: optimistic,
        source: 'local',
        warning: `Saved locally (Supabase sync returned ${res.status}).`,
      };
    }

    const rows = (await res.json()) as Record<string, unknown>[];
    const updated = rows[0] ? normalizeRow(rows[0]) : optimistic;
    writeLocalDelivery(updated);
    return { delivery: updated, source: 'supabase' };
  } catch {
    return {
      delivery: optimistic,
      source: 'local',
      warning: 'Offline — saved on this device.',
    };
  }
}

export async function uploadGatePhoto(
  deliveryId: string,
  blob: Blob,
  dataUrlFallback: string
): Promise<{ url: string; source: 'supabase' | 'local' }> {
  if (!isSupabaseConfigured()) {
    return { url: dataUrlFallback, source: 'local' };
  }

  try {
    const path = `${encodeURIComponent(deliveryId)}.jpg`;
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(STORAGE_BUCKET)}/${path}`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'image/jpeg',
          'x-upsert': 'true',
          'cache-control': '3600',
        },
        body: blob,
      }
    );

    if (!res.ok) {
      return { url: dataUrlFallback, source: 'local' };
    }

    // Cache-busting timestamp ensures rider sees newly updated gate photos immediately
    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(
      STORAGE_BUCKET
    )}/${path}?v=${Date.now()}`;
    return { url: publicUrl, source: 'supabase' };
  } catch {
    return { url: dataUrlFallback, source: 'local' };
  }
}
