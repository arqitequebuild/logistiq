/**
 * state.js  –  Brick 5
 * ---------------------
 * Two persistence layers, one API surface:
 *
 *   Layer A — localStorage  (always available, zero config)
 *   Layer B — Supabase      (activated by filling in config.js)
 *
 * Brick 5 change: branch_id is now threaded through every Supabase
 * call so each write is scoped to the seller's active branch, and
 * every read is filtered to that branch by the new RLS policies.
 *
 * The branch_id is obtained from auth.js at call time — state.js
 * never imports auth.js directly (avoids circular deps).  Callers
 * in index.html pass the activeBranchId as a parameter to the
 * functions that need it (saveBatch, loadBatchFromSupabase,
 * subscribeToOrderUpdates).  All other public signatures are
 * unchanged from Brick 4.
 */

import { createOrder }                                    from './schema.js';
import { USE_SUPABASE, SUPABASE_URL, SUPABASE_ANON_KEY,
         SUPABASE_CDN, ORDERS_TABLE,
         DEFAULT_BRANCH_ID }                              from './config.js';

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
    branchId:   row.branch_id,   // Brick 5: preserve branch_id on hydration
    createdAt:  row.created_at,
  });
}

/**
 * Maps an Order to a Supabase DB row (snake_case columns).
 *
 * @param {import('./schema.js').Order} order
 * @param {string} batchId
 * @param {string} branchId  active branch — required for RLS INSERT check
 * @returns {object}
 */
function orderToRow(order, batchId, branchId) {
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
    branch_id:   branchId ?? DEFAULT_BRANCH_ID,
    // created_at is set by the DB default, don't override on upsert
  };
}

/**
 * Upserts a single order row into Supabase.
 * Does nothing if Supabase is not configured.
 *
 * @param {import('./schema.js').Order} order
 * @param {string} batchId
 * @param {string} branchId
 * @returns {Promise<void>}
 */
async function sbUpsertOne(order, batchId, branchId) {
  if (!USE_SUPABASE) return;
  try {
    const sb = await getClient();
    const { error } = await sb
      .from(ORDERS_TABLE)
      .upsert(orderToRow(order, batchId, branchId), { onConflict: 'id' });
    if (error) console.error('[state:sb] upsert error:', error.message);
  } catch (err) {
    console.error('[state:sb] upsert failed:', err);
  }
}

/**
 * Fetches all orders for a given batchId from Supabase.
 * Scoped to branchId so the RLS policy (Seller read own branch) passes.
 *
 * @param {string} batchId
 * @param {string} [branchId]  defaults to DEFAULT_BRANCH_ID
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function loadBatchFromSupabase(batchId, branchId = DEFAULT_BRANCH_ID) {
  if (!USE_SUPABASE) return [];
  try {
    const sb = await getClient();
    const { data, error } = await sb
      .from(ORDERS_TABLE)
      .select('*')
      .eq('batch_id',  batchId)
      .eq('branch_id', branchId)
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
 * when configured, tagged with branchId.
 *
 * @param {import('./schema.js').Order[]} batch
 * @param {string} [branchId]  active branch — required for RLS; defaults to DEFAULT_BRANCH_ID
 * @returns {Promise<void>}
 */
export async function saveBatch(batch, branchId = DEFAULT_BRANCH_ID) {
  lsSave(batch);
  if (USE_SUPABASE) {
    const batchId = getBatchId();
    await Promise.all(batch.map(o => sbUpsertOne(o, batchId, branchId)));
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
 * @param {string} [branchId]
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function addOrderToBatch(order, branchId = DEFAULT_BRANCH_ID) {
  const batch  = lsLoad();
  const exists = batch.some(o => o.id === order.id);
  if (!exists) batch.push(order);
  await saveBatch(batch, branchId);
  return batch;
}

/**
 * Updates a single order in the batch by ID.
 * Appends if the ID is not found.
 *
 * @param {import('./schema.js').Order} updatedOrder
 * @param {string} [branchId]
 * @returns {Promise<import('./schema.js').Order[]>}
 */
export async function updateOrderInBatch(updatedOrder, branchId = DEFAULT_BRANCH_ID) {
  const batch = lsLoad();
  const idx   = batch.findIndex(o => o.id === updatedOrder.id);
  if (idx === -1) batch.push(updatedOrder);
  else            batch[idx] = updatedOrder;
  await saveBatch(batch, branchId);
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
 * given batchId, scoped to a branchId.
 *
 * @param {string}   batchId
 * @param {string}   branchId
 * @param {function(import('./schema.js').Order): void} onUpdate
 * @returns {Promise<function(): void>}  unsubscribe()
 */
export async function subscribeToOrderUpdates(batchId, branchId, onUpdate) {
  // Support the old 2-arg signature from Brick 4 (branchId omitted)
  if (typeof branchId === 'function') {
    onUpdate  = branchId;
    branchId  = DEFAULT_BRANCH_ID;
  }
  if (!USE_SUPABASE) return () => {};

  try {
    const sb = await getClient();

    // Channel name must be unique per batchId+branchId combination
    const channelName = `orders:${branchId}:${batchId}`;

    const channel = sb
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event:  'UPDATE',
          schema: 'public',
          table:  ORDERS_TABLE,
          // Supabase Realtime supports only one eq filter per subscription;
          // we filter on batch_id here and RLS handles branch isolation.
          filter: `batch_id=eq.${batchId}`,
        },
        (payload) => {
          if (payload.new) onUpdate(rowToOrder(payload.new));
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.info('[state:rt] Realtime subscribed:', channelName);
        }
      });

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
