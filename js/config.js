/**
 * config.js
 * ---------
 * Runtime configuration for Logistiq.
 *
 * HOW TO ACTIVATE SUPABASE
 * ────────────────────────
 * 1. Create a free project at https://supabase.com
 * 2. Run supabase/schema.sql in the Supabase SQL Editor.
 * 3. Copy your project URL and anon key from:
 *      Supabase Dashboard → Project Settings → API
 * 4. Replace the empty strings below with those values.
 * 5. Deploy. Done.
 *
 * When both values are empty the app runs entirely on localStorage
 * with zero network calls — identical to Bricks 1–3.
 *
 * IMPORTANT: The anon key is safe to expose in a static site.
 * It is scoped to your Supabase project's Row-Level Security rules.
 * Never put the service_role key here.
 */

// ── Fill these in to enable Supabase ─────────────────────────
export const SUPABASE_URL      = 'https://inspegdjevgfeaczorqa.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_0oWblt2SU85FLSIcX-q4Vw_S-lNDtB1';

/**
 * True only when both credentials are present.
 * All Supabase code-paths are gated behind this flag so the app
 * degrades gracefully when credentials are absent.
 *
 * @type {boolean}
 */
export const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * The Supabase JS client CDN URL (ESM build, no bundler needed).
 * Pinned to a minor version for stability.
 */
export const SUPABASE_CDN =
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/**
 * Name of the Supabase table that stores orders.
 * Must match the table created by supabase/schema.sql.
 */
export const ORDERS_TABLE = 'orders';

/**
 * Branch registry table (created by migration 002).
 */
export const BRANCHES_TABLE = 'branches';

/**
 * User ↔ branch membership table (created by migration 002).
 */
export const BRANCH_MEMBERS_TABLE = 'branch_members';

/**
 * Default branch ID used when Supabase is off (localStorage-only mode).
 * Also the value stamped on orders migrated from the Brick 4 open pilot.
 */
export const DEFAULT_BRANCH_ID = 'demo';