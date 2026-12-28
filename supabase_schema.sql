-- =============================================================
-- Logistiq 3-in-1 Last-Mile Delivery — Supabase Schema
-- =============================================================
-- Run this entire file in:
--   Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- Creates:
--   1. public.deliveries table (zero-login single-link model)
--   2. updated_at trigger + fast lookup indexes
--   3. Row-Level Security (RLS) policies for anon read/create/update
--   4. Public Storage bucket `gate-photos` with compressed JPEG limits
--      (<= 100KB enforced server-side, client compresses to < 70KB)
--
-- Note: Security for /d/[id] relies on unguessable short delivery IDs
-- so buyers and riders NEVER hit a login wall on weak mobile data.
-- =============================================================

-- 1. Deliveries Table
CREATE TABLE IF NOT EXISTS public.deliveries (
  id              TEXT          PRIMARY KEY,
  buyer_name      TEXT          NOT NULL DEFAULT '',
  buyer_phone     TEXT          NOT NULL DEFAULT '',
  items_summary   TEXT          NOT NULL DEFAULT '',
  cod_amount      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  raw_address     TEXT          NOT NULL DEFAULT '',

  -- Buyer "Confirm Gate & Landmark" fields
  landmark_note   TEXT          NOT NULL DEFAULT '',
  gps_lat         DOUBLE PRECISION,
  gps_lng         DOUBLE PRECISION,
  gps_accuracy_m  REAL,
  gate_photo_url  TEXT          NOT NULL DEFAULT '',

  -- Lifecycle status
  status          TEXT          NOT NULL DEFAULT 'awaiting_pin'
                  CHECK (status IN ('awaiting_pin', 'ready', 'delivered', 'rts')),

  -- Metadata
  raw_message     TEXT          NOT NULL DEFAULT '',
  pin_confirmed_at TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- 2. Auto-update updated_at
CREATE OR REPLACE FUNCTION public.set_delivery_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_deliveries_updated_at ON public.deliveries;
CREATE TRIGGER trg_deliveries_updated_at
  BEFORE UPDATE ON public.deliveries
  FOR EACH ROW EXECUTE FUNCTION public.set_delivery_updated_at();

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_deliveries_created_at
  ON public.deliveries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deliveries_status
  ON public.deliveries (status);

-- 4. Row-Level Security (Zero Login Wall for Buyers & Riders)
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read deliveries" ON public.deliveries;
CREATE POLICY "Public read deliveries"
  ON public.deliveries
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public insert deliveries" ON public.deliveries;
CREATE POLICY "Public insert deliveries"
  ON public.deliveries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public update deliveries" ON public.deliveries;
CREATE POLICY "Public update deliveries"
  ON public.deliveries
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Explicitly grant table access (no DELETE to preserve delivery history)
GRANT SELECT, INSERT, UPDATE ON public.deliveries TO anon, authenticated;

-- 5. Storage Bucket for Compressed Gate / Landmark Photos (< 70KB JPEG)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gate-photos',
  'gate-photos',
  true,
  102400, -- 100KB hard ceiling server-side (client targets < 70KB)
  ARRAY['image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 102400,
  allowed_mime_types = ARRAY['image/jpeg', 'image/webp'];

-- Storage RLS Policies for `gate-photos`
DROP POLICY IF EXISTS "Public view gate photos" ON storage.objects;
CREATE POLICY "Public view gate photos"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'gate-photos');

DROP POLICY IF EXISTS "Public upload gate photos" ON storage.objects;
CREATE POLICY "Public upload gate photos"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'gate-photos');

DROP POLICY IF EXISTS "Public overwrite gate photos" ON storage.objects;
CREATE POLICY "Public overwrite gate photos"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'gate-photos')
  WITH CHECK (bucket_id = 'gate-photos');

-- =============================================================
-- Done! Test with:
--   SELECT id, buyer_name, status, cod_amount FROM public.deliveries LIMIT 5;
-- =============================================================
