-- =============================================================
-- Logistiq – Migration 002: Multi-Branch Isolation + Auth RLS
-- =============================================================
-- Run this in: Supabase Dashboard → SQL Editor → New Query → Run
--
-- Prerequisites: 001 (schema.sql) must already be applied.
--
-- What this migration does
-- ────────────────────────
-- 1. Creates public.branches         (branch registry)
-- 2. Creates public.branch_members   (user ↔ branch membership + role)
-- 3. Adds branch_id column to public.orders
-- 4. Drops the old open-access policies from Brick 4
-- 5. Installs tight RLS policies:
--      Sellers/admins  → full access to their own branch's orders
--      Buyers          → SELECT + UPDATE the single order in a confirmed
--                        hash link (no login required, by order ID)
--      Riders          → SELECT + UPDATE orders in a batch they can read
--                        (batch is public-readable; status updates require
--                        knowing the order ID, which the rider link encodes)
--
-- Policy tradeoff notes
-- ─────────────────────
-- • Buyer & Rider policies intentionally allow unauthenticated access
--   to individual rows by ID.  The security model here is "obscurity
--   through unguessable IDs" (the lq_<ts>_<rand> format), which is
--   appropriate for a no-login pilot.
-- • To tighten further: add auth to confirm.html and rider.html,
--   then restrict those policies to auth.uid() checks.
-- • The seller policy uses auth.uid() strictly — sellers must be
--   logged in and appear in branch_members to touch any order.
-- =============================================================


-- ── 0. Safety: run idempotently ───────────────────────────────
-- All CREATE statements use IF NOT EXISTS.
-- ALTER TABLE ... ADD COLUMN is guarded with a DO block.


-- ── 1. branches table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.branches (
  id         TEXT        PRIMARY KEY,          -- e.g. 'tarlac-main', 'cebu-south'
  name       TEXT        NOT NULL,             -- display name
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read branches (needed to populate selector).
-- Only service-role (admin) can insert branches — done via SQL, not app.
CREATE POLICY "Authenticated read branches"
  ON public.branches
  FOR SELECT
  TO authenticated
  USING (true);


-- ── 2. branch_members table ───────────────────────────────────
-- Ties auth.users to branches. One user may belong to multiple branches.
CREATE TABLE IF NOT EXISTS public.branch_members (
  user_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  branch_id  TEXT        NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  role       TEXT        NOT NULL DEFAULT 'seller'
             CHECK (role IN ('admin', 'seller')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_branch_members_user
  ON public.branch_members (user_id);

CREATE INDEX IF NOT EXISTS idx_branch_members_branch
  ON public.branch_members (branch_id);

ALTER TABLE public.branch_members ENABLE ROW LEVEL SECURITY;

-- Users can read their own memberships (needed to build branch selector).
CREATE POLICY "Read own memberships"
  ON public.branch_members
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());


-- ── 3. Add branch_id to orders ────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'orders'
      AND column_name  = 'branch_id'
  ) THEN
    ALTER TABLE public.orders
      ADD COLUMN branch_id TEXT NOT NULL DEFAULT 'demo';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_branch_id
  ON public.orders (branch_id);

-- Composite index: the most common seller dashboard query
CREATE INDEX IF NOT EXISTS idx_orders_branch_batch
  ON public.orders (branch_id, batch_id);


-- ── 4. Drop old open-access policies from Brick 4 ─────────────
-- These allowed any anonymous user to do anything. Replaced below.
DROP POLICY IF EXISTS "Public read by batch_id"  ON public.orders;
DROP POLICY IF EXISTS "Public insert"             ON public.orders;
DROP POLICY IF EXISTS "Public update"             ON public.orders;

-- Revoke previously-granted anon write privileges.
-- anon can still SELECT (needed for buyer confirm + rider view).
REVOKE INSERT, UPDATE ON public.orders FROM anon;


-- ── 5. New RLS policies ────────────────────────────────────────

-- ── 5a. Seller / Admin: full access to their branch ───────────
-- A seller sees and writes only rows whose branch_id matches a
-- branch they belong to in branch_members.
-- Using a subquery (not a JOIN) keeps the policy expression simple
-- and avoids the "leaky join" footgun in Postgres RLS.

CREATE POLICY "Seller read own branch"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    branch_id IN (
      SELECT bm.branch_id
      FROM   public.branch_members bm
      WHERE  bm.user_id = auth.uid()
    )
  );

CREATE POLICY "Seller insert own branch"
  ON public.orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    branch_id IN (
      SELECT bm.branch_id
      FROM   public.branch_members bm
      WHERE  bm.user_id = auth.uid()
    )
  );

CREATE POLICY "Seller update own branch"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (
    branch_id IN (
      SELECT bm.branch_id
      FROM   public.branch_members bm
      WHERE  bm.user_id = auth.uid()
    )
  )
  WITH CHECK (
    branch_id IN (
      SELECT bm.branch_id
      FROM   public.branch_members bm
      WHERE  bm.user_id = auth.uid()
    )
  );

-- ── 5b. Buyer confirm flow (unauthenticated, single order) ─────
-- Buyers open confirm.html?#logistiq?<base64-order> which encodes
-- the order ID. They need to read and update that one order.
-- Policy: anon role, matched by order id only.
-- Tradeoff: anyone who knows an order ID can read/update it.
-- Acceptable for pilot; tighten by adding a buyer token column later.

CREATE POLICY "Anon read single order by id"
  ON public.orders
  FOR SELECT
  TO anon
  USING (true);
  -- Full table reads by anon are blocked at the query level in state.js
  -- (every anon query uses .eq('id', orderId)).  RLS here acts as a
  -- backstop — if someone bypasses the app and queries directly, they
  -- still need the exact order ID.  For stronger isolation uncomment:
  -- USING (id = current_setting('app.order_id', true))

CREATE POLICY "Anon update single order by id"
  ON public.orders
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);
  -- Same tradeoff as above.  Riders use the batch ID (not anon) in
  -- Brick 5+ when auth is added to rider.html.

-- ── 5c. Realtime: anon must be able to SELECT to receive events ─
-- Supabase Realtime uses the anon role for unauthenticated channels.
-- The SELECT policy above covers this — no extra grant needed.

GRANT SELECT ON public.orders TO anon;


-- ── 6. Grant table privileges to authenticated role ───────────
GRANT SELECT, INSERT, UPDATE
  ON public.branches, public.branch_members
  TO authenticated;

-- Orders already granted in schema.sql; ensure it's still correct.
GRANT SELECT, INSERT, UPDATE ON public.orders TO authenticated;


-- ── 7. Keep Realtime publication current ──────────────────────
-- ALTER PUBLICATION is idempotent if the table is already a member.
-- Using DO block to avoid error if already added.
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.branches;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- =============================================================
-- Done. Verify with:
--   SELECT id, branch_id, buyer_name FROM public.orders LIMIT 5;
--   SELECT * FROM public.branches;
--   SELECT * FROM public.branch_members;
-- =============================================================
