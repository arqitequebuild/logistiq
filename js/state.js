/**
 * state.js  –  Brick 4
 * ---------------------
 * Two persistence layers, one API surface:
 *
 *   Layer A — localStorage  (always available, zero config)
 *   Layer B — Supabase      (activated by filling in config.js)
 *
 * Every exported function keeps the SAME signature it had in Brick 1-3.
 * Callers in index.html and rider.html never need to know which layer
 * is active — they just call saveBatch / loadBatch / etc. and the
 * right backend is used automatically.
 *
 * URL Hash encoding (encodeOrderToHash / decodeHashToOrder) is
 * backend-agnostic and unchanged from Brick 1.
 *
 * Supabase note
 * ─────────────
 * The Supabase JS client is loaded lazily (dynamic import from CDN)
 * the first time a Supabase function is called.  This means the CDN
 * script is never fetched when USE_SUPABASE is false.
 */

import { createOrder }                                    from './schema.js';
import { USE_SUPABASE, SUPABASE_URL, SUPABASE_ANON_KEY,
         SUPABASE_CDN, ORDERS_TABLE }                     from './config.js';

// ── Constants ──────────────────────────────────────────────────
const HASH_PREFIX   = '#logistiq?';
const STORAGE_KEY   = 'logistiq_batch';

// ── Supabase client singleton ──────────────────────────────────
// Initialised once on first use; null until then.
let _supabase = null;

/**
 * Returns an initialised Supabase client, loading the SDK from CDN
 * on first call.  Throws if credentials are missing.
 *
 * @returns {Promise<import('@supabase/supabase-js').SupabaseClient>}
 */
async function getClient() {
  if (_supabase) return _supabase;

  // Dynamic import keeps the CDN fetch conditional on USE_SUPABASE
  const { createClient } = await import(SUPABASE_CDN);
  _supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return _supabase;
}


// ════════════════════════════════════════════════════════════════
// URL HASH  —  zero-backend order sharing
// ════════════════════════════════════════════════════════════════

/**
 * Encodes an Order into a URL-safe base64 hash fragment.
 *
 * @param {import('./schema.js').Order} order
 * @returns {string}  e.g. "#logistiq?eyJpZCI6ImxxX..."
 */
export function encodeOrderToHash(order) {
  try {
    const json    = JSON.stringify(order);
    const encoded = btoa(unescape(encodeURIComponent(json)));
    return `${HASH_PREFIX}${encoded}`;
  } catch (err) {
    console.error('[state] encodeOrderToHash failed:', err);
    return HASH_PREFIX;
  }
}

/**
 * Decodes a #logistiq? hash back into an Order object.
 * Returns null if the hash is missing, malformed, or not a Logistiq hash.
 *
 * @param {string} hash  window.location.hash
 * @returns {import('./schema.js').Order|null}
 */
export function decodeHashToOrder(hash) {
  if (!hash || !hash.startsWith(HASH_PREFIX)) return null;
  try {
    const encoded = hash.slice(HASH_PREFIX.length);
    const json    = decodeURIComponent(escape(atob(encoded)));
    return createOrder(JSON.parse(json));
  } catch (err) {
    console.error('[state] decodeHashToOrder failed:', err);
    return null;
  }
}

/**
 * Encodes a batch ID into a URL hash for the rider view.
 * Format: #batch=<batchId>
 *
 * @param {string} batchId
 * @returns {string}
 */
export function encodeBatchHash(batchId) {
  return `#batch=${encodeURIComponent(batchId)}`;
}

/**
 * Extracts a batch ID from a rider-view URL hash.
 * Returns null if the hash doesn't start with #batch=
 *
 * @param {string} hash
 * @returns {string|null}
 */
export function decodeBatchHash(hash) {
  if (!hash || !hash.startsWith('#batch=')) return null;
  try {
    return decodeURIComponent(hash.slice('#batch='.length));
  } catch {
    return null;
  }
}


// ════════════════════════════════════════════════════════════════
// LOCALSTORAGE  —  always-available offline layer
// ════════════════════════════════════════════════════════════════

function lsSave(batch) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(batch));
  } catch (err) {
    console.error('[state:ls] save failed:', err);
  }
}

function lsLoad() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(o => createOrder(o));
  } catch (err) {
    console.error('[state:ls] load failed:', err);
    return [];
  }
}


// ════════════════════════════════════════════════════════════════
// SUPABASE  —  cloud persistence layer
// ════════════════════════════════════════════════════════════════

/**
 * Maps a flat Supabase DB row to our Order schema.
 * Supabase stores items as a JSON column; everything else is a
 * direct column-to-field mapping.
 *
 * @param {object} row
 * @returns {import('./schema.js').Order}
 */
function rowToOrder(row) {
  return createOrder({
    id:         row.id,
    buyerName:  row.buyer_name,
    phone:      row.phone,
    barangay:   row.barangay,
    purokSitio: row.purok_sitio,
    landmark:   row.landmark,
    codAmount:  row.cod_amount,
    items:      Array.isArray(row.items) ? row.items : [],
    status:     row.status,
    lat:        row.lat,
    lng:        row.lng,
    batchId:    row.batch_id,
    createdAt:  row.created_at,
  });
}

/**
 * Maps an Order to a Supabase DB row (snake_case columns).
 *
 * @param {import('./schema.js').Order} order
 * @param {string} batchId
 * @returns {object}
 */
function orderToRow(order, batchId) {
  return {
    id:          order.id,
    buyer_name:  order.buyerName,
    phone:       order.phone,
    barangay:    order.barangay,
    purok_sitio: order.purokSitio,
    landmark:    order.landmark,
    cod_amount:  order.codAmount,
    items:       order.items,     // stored as jsonb
    status:      order.status,
    lat:         order.lat,
    lng:         order.lng,
    batch_id:    batchId,
    // created_at is set by the DB default, don't override on upsert
  };
}

/**
 * Upserts a single order row into Supabase.
 * Does nothing if Supabase is not configured.
 *
 * @param {import('./schema.js').Order} order
 * @param {string} batchId
 * @returns {Promise<void>}
 */
async function sbUpsertOne(order, batchId) {
  if (!USE_SUPABASE) return;
  try {
    const sb = await getClient();
    const { error } = await sb
      .from(ORDERS_TABLE)
      .upsert(orderToRow(order, batchId), { onConflict: 'id' });
    if (error) console.error('[state:sb] upsert error:', error.message);
  } catch (err) {
    console.error('[state:sb] upsert failed:', err);
  }
}

/**
 * Fetches all orders for a given batchId from Supabase.
 *
 * @param {string} batchId
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function loadBatchFromSupabase(batchId) {
  if (!USE_SUPABASE) return [];
  try {
    const sb = await getClient();
    const { data, error } = await sb
      .from(ORDERS_TABLE)
      .select('*')
      .eq('batch_id', batchId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[state:sb] loadBatch error:', error.message);
      return [];
    }
    return (data || []).map(rowToOrder);
  } catch (err) {
    console.error('[state:sb] loadBatch failed:', err);
    return [];
  }
}


// ════════════════════════════════════════════════════════════════
// BATCH ID  —  stable identifier shared in the rider link
// ════════════════════════════════════════════════════════════════

const BATCH_ID_KEY = 'logistiq_batch_id';

/**
 * Returns the current seller session's batch ID.
 * Creates and persists one if none exists yet.
 *
 * The batch ID is a human-readable date stamp + random suffix so
 * riders can identify the batch at a glance:
 *   e.g. "batch_2025-07-14_k3f9"
 *
 * @returns {string}
 */
export function getBatchId() {
  let id = localStorage.getItem(BATCH_ID_KEY);
  if (!id) {
    const date = new Date().toISOString().slice(0, 10);
    const rand = Math.random().toString(36).slice(2, 6);
    id = `batch_${date}_${rand}`;
    localStorage.setItem(BATCH_ID_KEY, id);
  }
  return id;
}

/**
 * Resets the batch ID (call when starting a fresh delivery run).
 * Next call to getBatchId() will generate a new one.
 */
export function resetBatchId() {
  localStorage.removeItem(BATCH_ID_KEY);
}


// ════════════════════════════════════════════════════════════════
// PUBLIC API  —  same signatures as Bricks 1–3
// ════════════════════════════════════════════════════════════════

/**
 * Saves the full batch.
 * Always writes to localStorage; also upserts each order to Supabase
 * when configured.
 *
 * @param {import('./schema.js').Order[]} batch
 * @returns {Promise<void>}
 */
export async function saveBatch(batch) {
  lsSave(batch);
  if (USE_SUPABASE) {
    const batchId = getBatchId();
    // Fire-and-forget parallel upserts; errors are logged, not thrown
    await Promise.all(batch.map(o => sbUpsertOne(o, batchId)));
  }
}

/**
 * Loads the batch.
 * Returns the localStorage copy immediately (synchronous path) so
 * the UI renders without waiting for the network.
 * When Supabase is configured the caller should also call
 * loadBatchFromSupabase(getBatchId()) to get any remote updates.
 *
 * @returns {import('./schema.js').Order[]}
 */
export function loadBatch() {
  return lsLoad();
}

/**
 * Adds a single Order to the batch.
 * Prevents duplicate IDs.
 *
 * @param {import('./schema.js').Order} order
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function addOrderToBatch(order) {
  const batch  = lsLoad();
  const exists = batch.some(o => o.id === order.id);
  if (!exists) batch.push(order);
  await saveBatch(batch);
  return batch;
}

/**
 * Updates a single order in the batch by ID.
 * Appends if the ID is not found.
 *
 * @param {import('./schema.js').Order} updatedOrder
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function updateOrderInBatch(updatedOrder) {
  const batch = lsLoad();
  const idx   = batch.findIndex(o => o.id === updatedOrder.id);
  if (idx === -1) batch.push(updatedOrder);
  else            batch[idx] = updatedOrder;
  await saveBatch(batch);
  return batch;
}

/**
 * Removes all orders from localStorage (and starts a new batch ID).
 */
export function clearBatch() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  // Note: does NOT delete rows from Supabase — historical data is kept.
  // Start a fresh batch by resetting the batch ID.
  resetBatchId();
}


// ════════════════════════════════════════════════════════════════
// REALTIME  —  Supabase live-status subscription
// ════════════════════════════════════════════════════════════════

/**
 * Subscribes to real-time UPDATE events on the orders table for a
 * given batchId.  Calls `onUpdate(order)` whenever a rider changes
 * an order's status.
 *
 * Returns an unsubscribe function — call it to clean up.
 * No-ops gracefully when USE_SUPABASE is false.
 *
 * @param {string}   batchId
 * @param {function(import('./schema.js').Order): void} onUpdate
 * @returns {Promise<function(): void>}  unsubscribe()
 */
export async function subscribeToOrderUpdates(batchId, onUpdate) {
  if (!USE_SUPABASE) return () => {};  // noop unsubscribe

  try {
    const sb = await getClient();

    const channel = sb
      .channel(`orders:batch_id=eq.${batchId}`)
      .on(
        'postgres_changes',
        {
          event:  'UPDATE',
          schema: 'public',
          table:  ORDERS_TABLE,
          filter: `batch_id=eq.${batchId}`,
        },
        (payload) => {
          if (payload.new) onUpdate(rowToOrder(payload.new));
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.info('[state:rt] Realtime subscribed for batch:', batchId);
        }
      });

    // Return an unsubscribe cleanup function
    return () => { sb.removeChannel(channel); };

  } catch (err) {
    console.error('[state:rt] subscribe failed:', err);
    return () => {};
  }
}

/**
 * Updates a single order's status in Supabase (called by rider.html).
 * Also updates localStorage so the seller's tab reflects it on next load.
 *
 * @param {string} orderId
 * @param {string} newStatus  one of STATUS values
 * @returns {Promise<void>}
 */
export async function updateOrderStatus(orderId, newStatus) {
  // Update localStorage copy
  const batch = lsLoad();
  const order = batch.find(o => o.id === orderId);
  if (order) {
    order.status = newStatus;
    lsSave(batch);
  }

  // Push to Supabase
  if (!USE_SUPABASE) return;
  try {
    const sb = await getClient();
    const { error } = await sb
      .from(ORDERS_TABLE)
      .update({ status: newStatus })
      .eq('id', orderId);
    if (error) console.error('[state:sb] updateStatus error:', error.message);
  } catch (err) {
    console.error('[state:sb] updateStatus failed:', err);
  }
}
