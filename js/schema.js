/**
 * schema.js
 * ---------
 * Defines the canonical Logistiq order object and status enum.
 *
 * Every module that creates or reads an order MUST conform to this shape.
 * This is the single source of truth for the data model.
 *
 * Plug-in note: When Supabase is added (Brick 4), this schema maps
 * directly to the `orders` table columns with no structural change.
 */

// ── Status Enum ───────────────────────────────────────────────
/**
 * @readonly
 * @enum {string}
 */
export const STATUS = Object.freeze({
  PENDING:    'pending',    // Order received, not yet buyer-confirmed
  CONFIRMED:  'confirmed',  // Buyer verified address/COD
  DISPATCHED: 'dispatched', // Rider picked up the parcel
  DELIVERED:  'delivered',  // Successfully handed to buyer
  RTS:        'rts',        // Return-to-sender (failed delivery)
});

// ── Order Factory ─────────────────────────────────────────────
/**
 * Creates a new order object with defaults.
 *
 * @param {Partial<Order>} fields - Overrides for any order field.
 * @returns {Order}
 */
export function createOrder(fields = {}) {
  return {
    /** @type {string} Unique order ID (UUID or timestamp-based) */
    id: fields.id ?? generateId(),

    /** @type {string} Full name of the buyer */
    buyerName: fields.buyerName ?? '',

    /** @type {string} Philippine mobile number, e.g. 09171234567 */
    phone: fields.phone ?? '',

    /** @type {string} Barangay name */
    barangay: fields.barangay ?? '',

    /** @type {string} Purok, Sitio, or Street */
    purokSitio: fields.purokSitio ?? '',

    /** @type {string} Human-readable landmark for the rider */
    landmark: fields.landmark ?? '',

    /** @type {number} Cash-on-delivery amount in PHP */
    codAmount: fields.codAmount ?? 0,

    /**
     * @type {string[]}
     * List of item descriptions, e.g. ["Pink dress S", "Earrings x2"]
     */
    items: Array.isArray(fields.items) ? fields.items : [],

    /** @type {string} One of STATUS values */
    status: fields.status ?? STATUS.PENDING,

    /**
     * @type {number|null}
     * WGS-84 latitude. Null until buyer drops a pin (Brick 3).
     */
    lat: fields.lat ?? null,

    /**
     * @type {number|null}
     * WGS-84 longitude. Null until buyer drops a pin (Brick 3).
     */
    lng: fields.lng ?? null,

    /** @type {string} ISO 8601 timestamp, set once at creation */
    createdAt: fields.createdAt ?? new Date().toISOString(),
  };
}

// ── Helpers ───────────────────────────────────────────────────
/**
 * Generates a lightweight unique ID.
 * Format: "lq_<timestamp>_<random4>"
 * Does not require crypto; sufficient for client-side dedup.
 *
 * @returns {string}
 */
function generateId() {
  const ts   = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `lq_${ts}_${rand}`;
}

/**
 * Returns true if `value` is a valid STATUS string.
 *
 * @param {string} value
 * @returns {boolean}
 */
export function isValidStatus(value) {
  return Object.values(STATUS).includes(value);
}

/**
 * @typedef {ReturnType<typeof createOrder>} Order
 */
