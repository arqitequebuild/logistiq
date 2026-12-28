# Logistiq — 3-in-1 Last-Mile Delivery Web App (PH)

Ultra-lightweight, offline-first PWA designed for weak 3G/4G networks and budget Android/iOS phones in the Philippines. Powered by a single shareable delivery link (`/d/[id]`).

## Architecture Highlights
- **Zero Heavy Map SDKs:** No Google Maps JS SDK or Leaflet bundles. Uses zero-cost deep links (`google.com/maps/search/?api=1&query=LAT,LNG` and `waze.com/ul?ll=LAT,LNG&navigate=yes`).
- **Zero Login Wall:** Buyers and riders open `/d/[id]` directly with zero signup.
- **Zero-SDK Supabase REST + Storage Client:** Lightweight native `fetch` wrapper ([src/lib/supabase.ts](src/lib/supabase.ts)) avoids `@supabase/supabase-js` client bloat, with automatic `localStorage` fallback when env vars are unset or offline.
- **Mandatory `< 70KB` Gate Photo Compression:** Client-side HTML5 `<canvas>` compressor ([src/lib/image-compress.ts](src/lib/image-compress.ts)) resizes phone camera photos to max `800px` width and iteratively compresses JPEG quality below `70KB` before upload.
- **Offline-First Rider Profit Co-Pilot:** Persistent bottom drawer saved in `localStorage` calculating Net Profit (`₱`), Net `₱/km`, Haversine GPS distance estimation, and daily net earnings.

## Quick Setup (₱0 Free Tier)

1. **Install & run locally:**
   ```bash
   npm install
   npm run dev
   ```
2. **Enable cross-device sync via Supabase:**
   - Run [supabase_schema.sql](supabase_schema.sql) in **Supabase Dashboard → SQL Editor**.
   - Copy [.env.example](.env.example) to `.env.local` and fill in:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - *(Optional)* `GROQ_API_KEY` or `GEMINI_API_KEY` for `/api/parse-order` AI parsing (defaults to instant ₱0 regex/heuristic parser).
3. **Deploy to Vercel:**
   - Push to GitHub and import on Vercel (zero config required). Add the same env vars in **Vercel → Project Settings → Environment Variables**.

## Routes
- `/` — **Seller Chat-to-Dispatch:** Paste messy Messenger/Viber orders, instant parse, generate copyable `/d/[id]` links + Messenger template, view recent deliveries.
- `/d/[id]` — **Unified Buyer & Rider Link:**
  - Defaults to **Buyer Pin Setup** when `awaiting_pin` (GPS + accuracy, manual coordinates/Maps link paste, `< 70KB` compressed gate photo, landmark note, "Copy Link for Rider").
  - Defaults to sunlight-readable **Rider View** once pinned/landmarked (huge COD / PAID banner, Google Maps & Waze deep links, Call/SMS, zoomable gate photo, status actions, offline net profit drawer).
- `/d/demo-pin` — Built-in sample preview.
- `POST /api/parse-order` — Optional free-tier Groq/Gemini parser with instant heuristic fallback.

*(Legacy static migration files remain under `supabase/` for historical reference.)*
