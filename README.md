# 📦 Logistiq

> Zero-upfront Philippine last-mile logistics orchestration for social sellers, online shops, and local provincial couriers.

**Stack:** Pure HTML5 · CSS3 · Vanilla JavaScript (ES modules) · No build step · No paid APIs

---

## Roadmap

| Brick | Focus | Status |
|-------|-------|--------|
| **1** | Clean project scaffold & core data schema | ✅ Done |
| **2** | PH Address & Order Parser | 🔜 Next |
| **3** | Buyer Confirmation Flow + OpenStreetMap Pin Drop | ⬜ Planned |
| **4** | Supabase / Google Sheets sync + Rider View | ⬜ Planned |

---

## Brick 1 – What's here

```
logistiq/
├── index.html          # Seller dashboard shell
├── confirm.html        # Buyer order confirmation page
├── css/
│   └── styles.css      # Shared design tokens + dark-mode UI
├── js/
│   ├── schema.js       # Order object definition + STATUS enum
│   ├── parser.js       # Stub parser (implemented in Brick 2)
│   ├── state.js        # URL hash encoder/decoder + localStorage
│   └── export.js       # CSV export + print manifest
└── README.md
```

---

## Data Schema

Every order in Logistiq conforms to this shape (defined in `js/schema.js`):

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Auto-generated ID, format `lq_<ts>_<rand>` |
| `buyerName` | `string` | Full name of the buyer |
| `phone` | `string` | PH mobile number, normalized to `09XXXXXXXXX` |
| `barangay` | `string` | Barangay name |
| `purokSitio` | `string` | Purok, Sitio, or Street |
| `landmark` | `string` | Human-readable landmark for the rider |
| `codAmount` | `number` | Cash-on-delivery amount in PHP |
| `items` | `string[]` | List of item descriptions |
| `status` | `STATUS` | One of: `pending` `confirmed` `dispatched` `delivered` `rts` |
| `lat` | `number\|null` | WGS-84 latitude (set in Brick 3) |
| `lng` | `number\|null` | WGS-84 longitude (set in Brick 3) |
| `createdAt` | `string` | ISO 8601 timestamp |

### Status Flow

```
pending → confirmed → dispatched → delivered
                                 ↘ rts
```

---

## Sharing Links (`#logistiq?`)

Logistiq uses URL hash encoding to share orders with buyers — zero backend required.

1. Seller parses an order → clicks "Generate Buyer Link"
2. App encodes the order as base64 JSON into the URL hash: `confirm.html#logistiq?eyJpZCI6...`
3. Buyer opens the link, verifies their details, clicks Confirm
4. Buyer's browser encodes the updated order back into a new hash
5. Buyer shares that link back to the seller (Messenger, Viber, SMS)

No server, no account, no cost.

---

## Running Locally

**Option A – VS Code Live Server**
1. Install the [Live Server extension](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer)
2. Right-click `index.html` → "Open with Live Server"

**Option B – Python**
```bash
# Python 3
python -m http.server 8080
# then open http://localhost:8080
```

**Option C – Node (no build)**
```bash
npx serve .
```

> ⚠️ Open via `http://` not `file://` — ES modules require a server due to CORS.

---

## Deploying

This is a pure static site. Drop the folder into:

- **Vercel** – `vercel deploy` or connect your GitHub repo. No config needed.
- **Cloudflare Pages** – connect repo, build command: *(none)*, output dir: `/`

---

## Brick 2 Preview – PH Address & Order Parser

The next brick will fill in `js/parser.js` with:

- Regex patterns for Philippine mobile numbers (09XX, +639XX formats)
- Barangay/Purok/Sitio extraction with Tagalog/Visayan prefix variants (`Brgy`, `Bgy`, `Bgry`, `Purok`, `Prk`, `Sitio`)
- COD amount extraction handling ₱, "php", "piso", plain numbers
- Buyer name heuristics (first line, "Name:", "Pangalan:")
- Item list extraction (lines that look like product descriptions)
- A test harness with real-world messy order samples
