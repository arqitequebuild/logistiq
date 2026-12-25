/**
 * parser.js  –  Brick 2
 * ----------------------
 * Parses messy Philippine Messenger / SMS order text into the
 * canonical Logistiq Order schema (schema.js).
 *
 * All functions are PURE: string-in / value-out, zero side-effects.
 * They never touch the DOM, localStorage, or the URL hash.
 *
 * Extraction strategy
 * -------------------
 * 1. Run each labeled-field regex first (they are unambiguous).
 * 2. Remove every matched span from the working text so the
 *    remaining lines are cleaner for heuristic extraction.
 * 3. Extract phone, COD, barangay, purok from the cleaned text.
 * 4. Treat the first non-empty line that survived as the buyer name.
 * 5. Treat anything left over that looks like a product as items.
 */

import { createOrder } from './schema.js';

// ─────────────────────────────────────────────────────────────
// 1.  SAMPLE ORDERS  (used by the "Load Sample" button)
// ─────────────────────────────────────────────────────────────

/**
 * A set of realistic messy PH order texts for quick testing.
 * Each entry has a `label` (shown in the UI) and `text`.
 *
 * @type {Array<{label: string, text: string}>}
 */
export const SAMPLE_ORDERS = [
  {
    label: 'Comma-separated (Visayas style)',
    text:  'Anna Cruz, 09171234567, Purok 3 Brgy. Poblacion Tabuc, COD ₱350, 1 pink maxi dress S, 2 gold hoop earrings',
  },
  {
    label: 'Labeled fields (Tagalog seller)',
    text:  'Pangalan: Maria Santos\nTel: +63 917 888 9999\nBarangay: Tabuc Poniente\nPurok: Sitio Bagong Pag-asa\nLandmark: Malapit sa elementary school\nCOD: ₱1,200\nOrder: 3 pcs floral terno set M\n1 pair baby sandals size 2',
  },
  {
    label: 'Mixed / no labels (North Luzon style)',
    text:  'Josefina Reyes\n0932-456-7890\nBgy Mabini, Zone 4\nkatabi ng waiting shed\nphp 480\nblue duster xl x2\nwhite sando 3pack',
  },
  {
    label: 'WhatsApp forward (country code)',
    text:  'name: Ben Dela Cruz\nphone: 639051234567\naddress: Prk Uno Brgy San Roque Tarlac City\nlandmark: near Jollibee\ncod 750\nitem: Slim-fit chinos 32 black\nitem: white polo shirt L',
  },
  {
    label: 'Ultra-messy single line',
    text:  'rowena villanueva 09554448877 sitio mabuhay brgy san antonio 850piso rubber shoes size 7 pink bag small',
  },
];


// ─────────────────────────────────────────────────────────────
// 2.  LABELED-FIELD PATTERNS
//     Each pattern captures: the value that follows a known label.
//     Flags: i = case-insensitive
// ─────────────────────────────────────────────────────────────

// "Name: ..." / "Pangalan: ..." / "Customer: ..."
const RX_LABEL_NAME = /(?:^|\n)\s*(?:name|pangalan|customer)\s*[:：]\s*(.+)/i;

// "Phone: ..." / "Tel: ..." / "Cp: ..." / "Contact: ..." / "Cel: ..."
const RX_LABEL_PHONE = /(?:^|\n)\s*(?:phone|tel|cp|contact|cel|mobile|num|number)\s*[:：]\s*(.+)/i;

// "Barangay: ..." / "Brgy: ..." / "Address: ..."
const RX_LABEL_BARANGAY = /(?:^|\n)\s*(?:barangay|brgy|bgy|bgry|address|lugar)\s*[:：]\s*(.+)/i;

// "Purok: ..." / "Sitio: ..." / "Zone: ..." / "Street: ..."
const RX_LABEL_PUROK = /(?:^|\n)\s*(?:purok|prk|sitio|zone|street|st)\s*[:：]\s*(.+)/i;

// "Landmark: ..." / "Directions: ..." / "Paano pumunta: ..."
const RX_LABEL_LANDMARK = /(?:^|\n)\s*(?:landmark|direction[s]?|directions|paano pumunta|near|malapit)\s*[:：]\s*(.+)/i;

// "COD: ₱350" / "bayad: 480" / "Total: PHP 1200"
const RX_LABEL_COD = /(?:^|\n)\s*(?:cod|bayad|total|amount|presyo|cash)\s*[:：]?\s*[₱pP]?[hH][pP]?\s*([\d,]+(?:\.\d{1,2})?)/i;

// "Item: ..." / "Order: ..." / "Items: ..."
const RX_LABEL_ITEM = /(?:^|\n)\s*(?:item[s]?|order[s]?)\s*[:：]\s*(.+)/gi;


// ─────────────────────────────────────────────────────────────
// 3.  INLINE / POSITIONAL PATTERNS
// ─────────────────────────────────────────────────────────────

/**
 * PH mobile: 09XX-XXX-XXXX | +63 9XX ... | (63)9XX... | 639XXXXXXXXX
 * Allows optional spaces, dashes, dots between digit groups.
 */
const RX_PHONE = /(?:\+?63|0)[\s.\-]?9\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}/g;

/**
 * Barangay inline: "Brgy Poblacion" / "Barangay San Roque" / "Bgy. Mabini"
 */
const RX_BARANGAY_INLINE = /\b(?:barangay|brgy\.?|bgy\.?|bgry\.?)\s+([A-Za-z][\w\s\-]*?)(?=[,\n]|$)/i;

/**
 * Purok / Sitio inline: "Purok 3" / "Prk. Uno" / "Sitio Bagong Pag-asa" / "Zone 4"
 */
const RX_PUROK_INLINE = /\b(?:purok|prk\.?|sitio|zone)\s+([\w\s\-]+?)(?=[,\n]|$)/i;

/**
 * COD inline patterns (not labeled):
 *   "₱350" / "P 350" / "php 480" / "480 piso" / "cod 750" / "850piso"
 * We capture the numeric portion with optional commas/decimals.
 */
const RX_COD_INLINE = /(?:₱|php|piso|peso|cod)\s*([\d,]+(?:\.\d{1,2})?)|(\b[\d,]+(?:\.\d{1,2})?)\s*(?:piso|peso\b)/gi;

/**
 * Lines that are almost certainly item descriptions:
 * starts with a digit-quantity ("2 pcs", "1x", "3 "), or contains
 * size indicators (S/M/L/XL/XXL, size \d+), or color words.
 * Used as a last-pass heuristic — not perfect, but useful.
 */
const RX_ITEM_LINE = /^\s*(?:\d+\s*(?:x|pcs?|pairs?|sets?|pc)?\s+.{3,}|.{3,}\s+(?:xs|s|m|l|xl|xxl|xxxl|\bsize\s*\d+))/i;


// ─────────────────────────────────────────────────────────────
// 4.  FIELD-LEVEL EXTRACTORS  (exported for unit testing)
// ─────────────────────────────────────────────────────────────

/**
 * Normalizes a raw PH mobile number string to 09XXXXXXXXX format.
 * Strips country code (+63 / 63), spaces, dashes, dots.
 *
 * @param {string} raw
 * @returns {string}  09XXXXXXXXX or the cleaned raw if pattern fails.
 */
export function normalizePhone(raw) {
  // Strip everything that isn't a digit
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) {
    digits = '0' + digits.slice(2);  // 639XXXXXXXXX → 09XXXXXXXXX
  }
  if (digits.startsWith('9') && digits.length === 10) {
    digits = '0' + digits;           // 9XXXXXXXXX → 09XXXXXXXXX
  }
  return digits.length === 11 ? digits : raw.trim();
}

/**
 * Extracts and normalizes a PH mobile number from arbitrary text.
 *
 * @param {string} text
 * @returns {string}  09XXXXXXXXX or ''.
 */
export function extractPhone(text) {
  // Try labeled field first
  const labeled = text.match(RX_LABEL_PHONE);
  if (labeled) {
    const candidate = labeled[1].trim();
    return normalizePhone(candidate);
  }
  // Fall back to inline regex scan
  const matches = text.match(RX_PHONE);
  if (matches && matches.length > 0) {
    return normalizePhone(matches[0]);
  }
  return '';
}

/**
 * Extracts the buyer's full name.
 * Priority: labeled field → first non-empty line that is NOT a phone
 * number, NOT a known address keyword, and NOT a COD amount.
 *
 * @param {string} text
 * @returns {string}
 */
export function extractBuyerName(text) {
  // Try labeled field first
  const labeled = text.match(RX_LABEL_NAME);
  if (labeled) return labeled[1].trim();

  // Walk lines, skip anything that looks like phone / address / COD
  const lines = text.split(/\n|,/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (RX_PHONE.test(line))                            { RX_PHONE.lastIndex = 0; continue; }
    RX_PHONE.lastIndex = 0;
    if (/\b(?:brgy|barangay|bgy|bgry|purok|prk|sitio|zone|landmark)\b/i.test(line)) continue;
    if (/(?:₱|php|piso|cod|bayad)/i.test(line))        continue;
    if (/^\d/.test(line))                               continue; // starts with digit → likely item or number
    // Looks like a name if it has at least two word-characters and no special chars
    if (/^[A-Za-zÀ-ÿ\s.'-]{3,}$/.test(line) && line.split(/\s+/).length >= 2) {
      return titleCase(line);
    }
  }
  return '';
}

/**
 * Extracts the barangay name.
 *
 * @param {string} text
 * @returns {string}
 */
export function extractBarangay(text) {
  // Labeled: "Barangay: Tabuc Poniente"
  const labeled = text.match(RX_LABEL_BARANGAY);
  if (labeled) {
    // The value might contain purok info too — take up to the first comma/newline
    return labeled[1].split(/[,\n]/)[0].trim();
  }
  // Inline: "Brgy Poblacion"
  const inline = text.match(RX_BARANGAY_INLINE);
  if (inline) return inline[1].trim();
  return '';
}

/**
 * Extracts the purok / sitio / zone designation.
 *
 * @param {string} text
 * @returns {string}
 */
export function extractPurokSitio(text) {
  // Labeled
  const labeled = text.match(RX_LABEL_PUROK);
  if (labeled) return labeled[1].split(/[,\n]/)[0].trim();
  // Inline
  const inline = text.match(RX_PUROK_INLINE);
  if (inline) return `${inline[0].split(/\s+/)[0]} ${inline[1]}`.trim();
  return '';
}

/**
 * Extracts the landmark / directions string.
 *
 * @param {string} text
 * @returns {string}
 */
export function extractLandmark(text) {
  const labeled = text.match(RX_LABEL_LANDMARK);
  if (labeled) return labeled[1].trim();
  return '';
}

/**
 * Extracts the COD (cash-on-delivery) amount in PHP.
 * Handles: "COD: ₱1,200", "php 480", "850piso", "bayad 750"
 *
 * @param {string} text
 * @returns {number}  Parsed float, or 0.
 */
export function extractCOD(text) {
  // Labeled: "COD: ₱350" / "bayad: 480"
  const labeled = text.match(RX_LABEL_COD);
  if (labeled) {
    return parsePeso(labeled[1]);
  }

  // Inline scan – collect all matches, pick the largest
  // (sellers sometimes write "P350" and "total 350"; we want the most prominent)
  RX_COD_INLINE.lastIndex = 0;
  const amounts = [];
  let m;
  while ((m = RX_COD_INLINE.exec(text)) !== null) {
    const raw = (m[1] || m[2] || '').replace(/,/g, '');
    const val = parseFloat(raw);
    if (!isNaN(val) && val > 0) amounts.push(val);
  }
  if (amounts.length > 0) return Math.max(...amounts);
  return 0;
}

/**
 * Extracts labeled item lines ("Item: X") and heuristic item lines
 * (quantity patterns, size keywords).
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractItems(text) {
  const items = new Set();

  // 1. Explicitly labeled lines
  RX_LABEL_ITEM.lastIndex = 0;
  let m;
  while ((m = RX_LABEL_ITEM.exec(text)) !== null) {
    const val = m[1].trim();
    if (val) items.add(val);
  }

  // 2. Heuristic scan over remaining lines
  const lines = text.split(/\n|,/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (items.has(line)) continue;
    // Skip lines claimed by other extractors
    if (RX_PHONE.test(line))                                           { RX_PHONE.lastIndex = 0; continue; }
    RX_PHONE.lastIndex = 0;
    if (/\b(?:brgy|barangay|bgy|bgry|purok|prk|sitio|zone|landmark)\b/i.test(line)) continue;
    if (/(?:₱|php|piso|cod|bayad|bayaran)/i.test(line))               continue;
    if (RX_LABEL_NAME.test(line) || RX_LABEL_PHONE.test(line))        continue;
    if (RX_LABEL_BARANGAY.test(line) || RX_LABEL_PUROK.test(line))    continue;
    if (RX_LABEL_LANDMARK.test(line))                                  continue;

    if (RX_ITEM_LINE.test(line)) {
      items.add(line.trim());
    }
  }

  return [...items];
}


// ─────────────────────────────────────────────────────────────
// 5.  PRIMARY ENTRY POINT
// ─────────────────────────────────────────────────────────────

/**
 * Parses a raw PH order message into a canonical Logistiq Order.
 *
 * Fields the parser cannot extract remain at their schema defaults
 * (empty string / 0 / null) so the seller can fill them in manually.
 *
 * @param {string} rawText
 * @returns {import('./schema.js').Order}
 */
export function parseOrderText(rawText) {
  if (!rawText || !rawText.trim()) return createOrder();

  // Normalize line endings and collapse excessive blank lines
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  return createOrder({
    buyerName:  extractBuyerName(text),
    phone:      extractPhone(text),
    barangay:   extractBarangay(text),
    purokSitio: extractPurokSitio(text),
    landmark:   extractLandmark(text),
    codAmount:  extractCOD(text),
    items:      extractItems(text),
    // id, status, lat, lng, createdAt get schema defaults
  });
}


// ─────────────────────────────────────────────────────────────
// 6.  INTERNAL HELPERS  (not exported)
// ─────────────────────────────────────────────────────────────

/**
 * Converts "anna cruz" → "Anna Cruz".
 * @param {string} str
 * @returns {string}
 */
function titleCase(str) {
  return str
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, ch => ch.toUpperCase());
}

/**
 * Strips commas and parses a peso string to a float.
 * "1,200" → 1200.00
 * @param {string} raw
 * @returns {number}
 */
function parsePeso(raw) {
  const cleaned = String(raw).replace(/,/g, '').trim();
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}
