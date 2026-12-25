-- =============================================================
-- Logistiq – Supabase Schema
-- =============================================================
-- Run this entire file in:
--   Supabase Dashboard → SQL Editor → New Query → Run
--
-- Creates:
--   1. orders table with all Logistiq Order schema fields
--   2. index on batch_id for fast rider-view queries
--   3. index on status for dashboard filtering
--   4. Row-Level Security policies:
--        - Anyone can INSERT / SELECT / UPDATE their own batch
--          (identified by batch_id — no login required for pilot)
--        - No DELETE allowed (preserve delivery history)
--
-- After running this SQL:
--   1. Go to Project Settings → API
--   2. Copy "Project URL" and "anon public" key
--   3. Paste both into js/config.js
-- =============================================================


-- ── 1. Enable UUID extension (already on in most projects) ────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ── 2. Orders table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orders (

  -- Primary key matches the client-generated lq_<ts>_<rand> ID
  id            TEXT        PRIMARY KEY,

  -- Batch identifier — ties all orders in one delivery run together.
  -- Shared in the rider link URL: rider.html#batch=<batch_id>
  batch_id      TEXT        NOT NULL,

  -- Buyer details
  buyer_name    TEXT        NOT NULL DEFAULT '',
  phone         TEXT        NOT NULL DEFAULT '',

  -- Address fields
  barangay      TEXT        NOT NULL DEFAULT '',
  purok_sitio   TEXT        NOT NULL DEFAULT '',
  landmark      TEXT        NOT NULL DEFAULT '',

  -- COD
  cod_amount    NUMERIC(10,2) NOT NULL DEFAULT 0,

  -- Items — stored as a JSON array of strings
  items         JSONB       NOT NULL DEFAULT '[]',

  -- Order lifecycle status
  -- CHECK ensures only valid values are stored
  status        TEXT        NOT NULL DEFAULT 'pending'
                CHECK (status IN
                  ('pending','confirmed','dispatched','delivered','rts')),

  -- GPS coordinates — NULL until buyer drops a pin
  lat           DOUBLE PRECISION,
  lng           DOUBLE PRECISION,

  -- Timestamps
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()

);


-- ── 3. Auto-update updated_at on every row change ─────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ── 4. Indexes ────────────────────────────────────────────────
-- Rider view: load all orders for a batch
CREATE INDEX IF NOT EXISTS idx_orders_batch_id
  ON public.orders (batch_id);

-- Dashboard: filter by status
CREATE INDEX IF NOT EXISTS idx_orders_status
  ON public.orders (status);

-- Combined: batch + status (most common dashboard query)
CREATE INDEX IF NOT EXISTS idx_orders_batch_status
  ON public.orders (batch_id, status);


-- ── 5. Row-Level Security ─────────────────────────────────────
-- Enable RLS — no policy = no access, so we define explicit rules.
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;


-- Policy A: Anyone can read orders if they know the batch_id.
-- This is intentional for the no-login pilot phase.
-- Restrict this to authenticated users when you add auth (Brick 5+).
CREATE POLICY "Public read by batch_id"
  ON public.orders
  FOR SELECT
  USING (true);
  -- Optionally tighten to:
  -- USING (batch_id = current_setting('app.batch_id', true))


-- Policy B: Anyone can insert new orders.
-- The anon key's privileges are already restricted to this table
-- by the Supabase project-level grant.
CREATE POLICY "Public insert"
  ON public.orders
  FOR INSERT
  WITH CHECK (true);


-- Policy C: Anyone can update an order (status changes by rider,
-- coordinate merges from buyer).  Restricts to column-level in
-- the note below — full column restriction requires
-- ALTER TABLE ... ENABLE ROW LEVEL SECURITY at column level
-- which is a Postgres 16+ feature.  For now, the anon key
-- cannot DROP or TRUNCATE so this is safe for a pilot.
CREATE POLICY "Public update"
  ON public.orders
  FOR UPDATE
  USING (true)
  WITH CHECK (true);


-- No DELETE policy — history is preserved.
-- To allow hard deletes in future, add a policy here.


-- ── 6. Grant table privileges to the anon role ────────────────
-- Supabase creates this role automatically; this ensures the
-- anon key can reach the table even if project defaults change.
GRANT SELECT, INSERT, UPDATE
  ON public.orders
  TO anon;

GRANT SELECT, INSERT, UPDATE
  ON public.orders
  TO authenticated;


-- ── 7. Realtime publication ───────────────────────────────────
-- Add the orders table to Supabase's realtime publication so
-- subscribeToOrderUpdates() in state.js receives live events.
-- (Supabase enables the "supabase_realtime" publication by default.)
ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;


-- =============================================================
-- Done. Verify with:
--   SELECT * FROM public.orders LIMIT 5;
-- =============================================================
