/**
 * auth.js  –  Brick 5
 * --------------------
 * Supabase Auth wrapper + branch membership loader.
 *
 * Responsibilities
 * ────────────────
 *  • Sign in with email+password or magic link (OTP)
 *  • Sign out
 *  • Listen for auth state changes (session restored from storage)
 *  • Load the list of branches the signed-in user belongs to
 *  • Expose the active session and active branch ID to callers
 *
 * This module is intentionally UI-free: it exports functions and
 * fires a custom DOM event ("lq:authchange") that index.html listens
 * to for rendering the auth bar and branch selector.
 *
 * When USE_SUPABASE is false every exported function is a no-op
 * so the app continues to work in localStorage-only mode.
 */

import {
  USE_SUPABASE, SUPABASE_CDN,
  BRANCHES_TABLE, BRANCH_MEMBERS_TABLE, DEFAULT_BRANCH_ID,
} from './config.js';

// ── Shared Supabase client reference ─────────────────────────
// Imported lazily from state.js via the same singleton pattern.
// We re-export a getter so both modules share one client instance.
let _client = null;

export async function getAuthClient() {
  if (_client) return _client;
  if (!USE_SUPABASE) return null;
  const { createClient } = await import(SUPABASE_CDN);
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = await import('./config.js');
  _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return _client;
}

// ── In-memory session state ───────────────────────────────────
let _session  = null;   // Supabase session object or null
let _branches = [];     // [{id, name}] the current user belongs to
let _activeBranchId = DEFAULT_BRANCH_ID;

/** Returns the current Supabase session (null = signed out). */
export function getSession()      { return _session; }

/** Returns branches the signed-in user belongs to. */
export function getBranches()     { return _branches; }

/** Returns the currently active branch ID. */
export function getActiveBranchId() { return _activeBranchId; }

/**
 * Sets the active branch ID and fires lq:authchange so the UI
 * re-renders with the new branch scope.
 *
 * @param {string} branchId
 */
export function setActiveBranchId(branchId) {
  _activeBranchId = branchId;
  _fire();
}


// ── Auth actions ──────────────────────────────────────────────

/**
 * Signs in with email and password.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{error: string|null}>}
 */
export async function signInWithPassword(email, password) {
  if (!USE_SUPABASE) return { error: null };
  const sb = await getAuthClient();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  return { error: error?.message ?? null };
}

/**
 * Sends a magic-link (OTP) email. The user clicks the link and is
 * signed in automatically via the onAuthStateChange handler below.
 *
 * @param {string} email
 * @returns {Promise<{error: string|null}>}
 */
export async function sendMagicLink(email) {
  if (!USE_SUPABASE) return { error: null };
  const sb = await getAuthClient();
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: {
      // After clicking the link the user lands back on index.html
      emailRedirectTo: window.location.origin + '/index.html',
    },
  });
  return { error: error?.message ?? null };
}

/**
 * Signs out the current user and clears local state.
 *
 * @returns {Promise<void>}
 */
export async function signOut() {
  if (!USE_SUPABASE) return;
  const sb = await getAuthClient();
  await sb.auth.signOut();
  // onAuthStateChange fires SIGNED_OUT which clears _session
}


// ── Branch membership loader ──────────────────────────────────

/**
 * Fetches the branches the given user belongs to.
 * Returns [] on error so the UI degrades gracefully.
 *
 * @param {string} userId
 * @returns {Promise<Array<{id: string, name: string}>>}
 */
async function loadBranchesForUser(userId) {
  try {
    const sb = await getAuthClient();

    // Fetch memberships for this user
    const { data: memberships, error: memErr } = await sb
      .from(BRANCH_MEMBERS_TABLE)
      .select('branch_id')
      .eq('user_id', userId);

    if (memErr || !memberships?.length) return [];

    const branchIds = memberships.map(m => m.branch_id);

    // Fetch branch names
    const { data: branches, error: brErr } = await sb
      .from(BRANCHES_TABLE)
      .select('id, name')
      .in('id', branchIds)
      .order('name');

    if (brErr) return [];
    return branches ?? [];

  } catch {
    return [];
  }
}


// ── Auth state listener ───────────────────────────────────────

/**
 * Bootstraps the auth listener.  Call once at app start.
 * Fires lq:authchange whenever the session changes so the UI
 * can re-render the auth bar and branch selector.
 *
 * @returns {Promise<void>}
 */
export async function initAuth() {
  if (!USE_SUPABASE) {
    // No Supabase — stay in localStorage mode, fire once to settle UI
    _fire();
    return;
  }

  const sb = await getAuthClient();

  // getSession() resolves any existing session stored in localStorage
  // by the Supabase client (magic-link callback, persisted JWT).
  const { data: { session } } = await sb.auth.getSession();
  await _applySession(session);

  // Listen for future sign-in / sign-out / token refresh events
  sb.auth.onAuthStateChange(async (_event, newSession) => {
    await _applySession(newSession);
  });
}

async function _applySession(session) {
  _session = session;

  if (session?.user) {
    _branches = await loadBranchesForUser(session.user.id);
    // Default to the first branch the user belongs to, unless one
    // was already chosen and is still valid.
    const still_valid = _branches.some(b => b.id === _activeBranchId);
    if (!still_valid) {
      _activeBranchId = _branches[0]?.id ?? DEFAULT_BRANCH_ID;
    }
  } else {
    _branches       = [];
    _activeBranchId = DEFAULT_BRANCH_ID;
  }

  _fire();
}

/** Dispatches lq:authchange on document with current state snapshot. */
function _fire() {
  document.dispatchEvent(new CustomEvent('lq:authchange', {
    detail: {
      session:        _session,
      user:           _session?.user ?? null,
      branches:       _branches,
      activeBranchId: _activeBranchId,
    },
  }));
}
