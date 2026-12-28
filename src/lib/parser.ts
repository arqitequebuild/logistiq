import type { Delivery, ParsedOrder } from './types';

export interface SampleOrder {
  label: string;
  text: string;
}

/**
 * Realistic Philippine Messenger / Viber order messages (migrated & expanded
 * from the original Logistiq parser.js).
 */
export const SAMPLE_ORDERS: SampleOrder[] = [
  {
    label: 'Messenger comma-separated',
    text: 'Anna Cruz, 09171234567, Purok 3 Brgy. Poblacion Tabuc, COD ₱350, 1 pink maxi dress S, 2 gold hoop earrings',
  },
  {
    label: 'Tagalog labeled message',
    text: 'Pangalan: Maria Santos\nTel: +63 917 888 9999\nAddress: Sitio Bagong Pag-asa, Brgy. Tabuc Poniente\nLandmark: Green gate beside sari-sari store, malapit sa elementary school\nCOD: ₱1,200\nOrder: 3 pcs floral terno set M, 1 pair baby sandals size 2',
  },
  {
    label: 'Viber no labels',
    text: 'Josefina Reyes\n0932-456-7890\nBgy Mabini, Zone 4, Tarlac City\nkatabi ng waiting shed\nphp 480\n2x blue duster XL\nwhite sando 3-pack',
  },
  {
    label: 'Prepaid / Paid order',
    text: 'Name: Ben Dela Cruz\nPhone: 639051234567\nAddress: Prk Uno Brgy San Roque, Antipolo Rizal\nLandmark: near Jollibee, white steel gate\nPAID via GCash\nItem: Slim-fit chinos 32 black, white polo shirt L',
  },
];

// Labeled patterns
const RX_LABEL_NAME = /(?:^|\n)\s*(?:name|pangalan|buyer|customer|receiver)\s*[:：]\s*(.+)/i;
const RX_LABEL_PHONE = /(?:^|\n)\s*(?:phone|tel|cp|contact|cel|mobile|num|number)\s*[:：]\s*(.+)/i;
const RX_LABEL_ADDRESS = /(?:^|\n)\s*(?:address|lugar|loc|location|drop[\s-]?off)\s*[:：]\s*(.+)/i;
const RX_LABEL_BARANGAY = /(?:^|\n)\s*(?:barangay|brgy|bgy|bgry)\s*[:：]\s*(.+)/i;
const RX_LABEL_PUROK = /(?:^|\n)\s*(?:purok|prk|sitio|zone|street|st)\s*[:：]\s*(.+)/i;
const RX_LABEL_LANDMARK = /(?:^|\n)\s*(?:landmark|direction[s]?|palatandaan|paano pumunta|note[s]?)\s*[:：]\s*(.+)/i;
const RX_LABEL_COD = /(?:^|\n)\s*(?:cod|bayad|total|amount|presyo|cash|to\s*collect)\s*[:：]?\s*(?:₱|php|piso|peso|p)?\s*([\d,]+(?:\.\d{1,2})?)/i;

// Inline patterns
const RX_PHONE = /(?:\+?63|0)[\s.\-]?9\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}/g;
const RX_ADDRESS_KEYWORD = /\b(?:barangay|brgy\.?|bgy\.?|bgry\.?|purok|prk\.?|sitio|zone|subd\.?|subdivision|village|vill\.?|phase|blk\.?|block|lot|street|st\.?|ave\.?|avenue|road|rd\.?|highway|hi-way|city|municipality|province)\b/i;
const RX_LANDMARK_INLINE = /(?:^|[\n,])\s*((?:malapit|katabi|tapat|harap|likod|tabi|near|beside|across|in front of|gate|sar[i\- ]?sari|waiting shed|elementary|church|simbahan|palengke|school|jollibee|7-?11|alpha\s*mart|dali)[^\n,]*)/i;
const RX_COD_INLINE = /(?:₱|php|cod)\s*([\d,]+(?:\.\d{1,2})?)|\b([\d,]+(?:\.\d{1,2})?)\s*(?:piso|pesos?|php)\b/gi;
const RX_PAID = /\b(?:paid|bayad\s*na|gcash\s*paid|prepaid|fully\s*paid)\b/i;
const RX_ITEM_LINE = /^\s*(?:\d+\s*(?:x|pcs?|pc|pairs?|sets?|packs?|box(?:es)?|bottles?)?\s+.{2,}|.{3,}\s+(?:xs|s|m|l|xl|xxl|xxxl|\bsize\s*\d+|\bx\d+))/i;

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (ch) => ch.toUpperCase());
}

function parsePeso(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const val = parseFloat(cleaned);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('9') && digits.length === 10) {
    digits = '0' + digits;
  }
  return digits.length === 11 ? digits : raw.trim();
}

function extractPhone(text: string): string {
  const labeled = text.match(RX_LABEL_PHONE);
  if (labeled?.[1]) return normalizePhone(labeled[1].trim());
  const matches = text.match(RX_PHONE);
  return matches?.[0] ? normalizePhone(matches[0]) : '';
}

function extractBuyerName(text: string): string {
  const labeled = text.match(RX_LABEL_NAME);
  if (labeled?.[1]) return labeled[1].trim();

  const segments = text.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    RX_PHONE.lastIndex = 0;
    if (RX_PHONE.test(seg)) {
      RX_PHONE.lastIndex = 0;
      continue;
    }
    if (RX_ADDRESS_KEYWORD.test(seg)) continue;
    if (RX_LANDMARK_INLINE.test(seg)) continue;
    if (/(?:₱|php|piso|peso|cod|bayad|paid|gcash|order|item)/i.test(seg)) continue;
    if (/^\d/.test(seg)) continue;
    if (/^[A-Za-zÀ-ÿ\s.'-]{3,}$/.test(seg) && seg.split(/\s+/).length >= 2) {
      return titleCase(seg);
    }
  }
  return '';
}

function extractAddress(text: string): string {
  const labeledAddr = text.match(RX_LABEL_ADDRESS);
  const labeledBrgy = text.match(RX_LABEL_BARANGAY);
  const labeledPurok = text.match(RX_LABEL_PUROK);

  if (labeledAddr?.[1]) {
    const parts = [labeledAddr[1].trim()];
    if (labeledBrgy?.[1] && !labeledAddr[1].toLowerCase().includes(labeledBrgy[1].toLowerCase())) {
      parts.push(`Brgy. ${labeledBrgy[1].trim()}`);
    }
    return parts.join(', ');
  }

  if (labeledBrgy?.[1] || labeledPurok?.[1]) {
    const parts: string[] = [];
    if (labeledPurok?.[1]) parts.push(labeledPurok[1].trim());
    if (labeledBrgy?.[1]) parts.push(`Brgy. ${labeledBrgy[1].trim()}`);
    return parts.join(', ');
  }

  const segments = text.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  const addressParts: string[] = [];
  for (const seg of segments) {
    RX_PHONE.lastIndex = 0;
    if (RX_PHONE.test(seg)) {
      RX_PHONE.lastIndex = 0;
      continue;
    }
    if (RX_LABEL_LANDMARK.test(seg)) continue;
    if (/(?:₱|php|piso|cod\b|bayad|paid\b)/i.test(seg)) continue;
    if (RX_ADDRESS_KEYWORD.test(seg)) {
      addressParts.push(seg);
    }
  }
  return addressParts.join(', ');
}

function extractLandmark(text: string): string {
  const labeled = text.match(RX_LABEL_LANDMARK);
  if (labeled?.[1]) return labeled[1].trim();
  const inline = text.match(RX_LANDMARK_INLINE);
  if (inline?.[1]) return inline[1].trim();
  return '';
}

function extractCOD(text: string): number {
  const labeled = text.match(RX_LABEL_COD);
  if (labeled?.[1]) return parsePeso(labeled[1]);

  if (RX_PAID.test(text) && !/(?:₱|php|cod|piso)/i.test(text)) {
    return 0;
  }

  RX_COD_INLINE.lastIndex = 0;
  const amounts: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = RX_COD_INLINE.exec(text)) !== null) {
    const raw = match[1] || match[2] || '';
    const val = parsePeso(raw);
    if (val > 0) amounts.push(val);
  }
  return amounts.length > 0 ? Math.max(...amounts) : 0;
}

function extractItemsSummary(text: string, buyerName: string, landmark: string): string {
  const items = new Set<string>();
  const normalizedBuyer = buyerName.trim().toLowerCase();
  const normalizedLandmark = landmark.trim().toLowerCase();

  // Collect labeled item lines and remove them from heuristic scanning to avoid comma-split duplicates
  const unlabeledLines: string[] = [];
  for (const line of text.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const labelMatch = trimmed.match(/^\s*(?:item[s]?|order[s]?|qty|parcel|product[s]?)\s*[:：]\s*(.+)$/i);
    if (labelMatch?.[1]) {
      const val = labelMatch[1].trim();
      if (val) items.add(val);
      continue;
    }
    if (RX_LABEL_NAME.test(trimmed) || RX_LABEL_PHONE.test(trimmed) || RX_LABEL_ADDRESS.test(trimmed)) continue;
    if (RX_LABEL_BARANGAY.test(trimmed) || RX_LABEL_PUROK.test(trimmed) || RX_LABEL_LANDMARK.test(trimmed)) continue;
    if (/^\s*(?:cod|bayad|total|amount|presyo|cash|to\s*collect)\s*[:：]/i.test(trimmed)) continue;
    unlabeledLines.push(trimmed);
  }

  // Heuristic scan over remaining comma/line segments
  const segments = unlabeledLines
    .flatMap((line) => line.split(','))
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const lower = seg.toLowerCase();
    if (items.has(seg)) continue;
    if (normalizedBuyer && lower === normalizedBuyer) continue;
    if (normalizedLandmark && (lower === normalizedLandmark || normalizedLandmark.includes(lower))) continue;
    RX_PHONE.lastIndex = 0;
    if (RX_PHONE.test(seg)) {
      RX_PHONE.lastIndex = 0;
      continue;
    }
    if (RX_ADDRESS_KEYWORD.test(seg)) continue;
    if (/(?:₱|php|piso|peso|cod\b|bayad|paid\b)/i.test(seg)) continue;
    if (RX_ITEM_LINE.test(seg)) {
      items.add(seg);
    }
  }

  return Array.from(items).join(', ');
}

/**
 * Instant, zero-cost regex/heuristic PH order parser.
 */
export function parseOrderHeuristic(rawText: string): ParsedOrder {
  const empty: ParsedOrder = {
    buyer_name: '',
    buyer_phone: '',
    items_summary: '',
    cod_amount: 0,
    raw_address: '',
    landmark_note: '',
  };
  if (!rawText || !rawText.trim()) return empty;

  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const buyer_name = extractBuyerName(text);
  const landmark_note = extractLandmark(text);

  return {
    buyer_name,
    buyer_phone: extractPhone(text),
    items_summary: extractItemsSummary(text, buyer_name, landmark_note),
    cod_amount: extractCOD(text),
    raw_address: extractAddress(text),
    landmark_note,
  };
}

/**
 * Generates a short, unguessable, URL-safe ID for `/d/[id]`.
 */
export function generateDeliveryId(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return suffix;
}

export function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasCents = Math.abs(safe % 1) > 0.001;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function buildBuyerShareMessage(delivery: Delivery, link: string): string {
  const name = delivery.buyer_name ? ` ${delivery.buyer_name}` : '';
  const codLabel = delivery.cod_amount > 0 ? `COD: ${formatPeso(delivery.cod_amount)}` : 'PAID';
  const items = delivery.items_summary ? `\nOrder: ${delivery.items_summary}` : '';
  return `Hi${name}! Please confirm your exact gate pin & photo so the rider finds you fast:${items}\n${codLabel}\n\nTap to lock your gate:\n${link}`;
}

export function buildRiderShareMessage(delivery: Delivery, link: string): string {
  const codLabel = delivery.cod_amount > 0 ? `Collect COD: ${formatPeso(delivery.cod_amount)}` : 'PAID (No COD)';
  const landmark = delivery.landmark_note ? `\nLandmark: ${delivery.landmark_note}` : '';
  return `Delivery Pin Ready — ${delivery.buyer_name || 'Buyer'}\n${codLabel}${landmark}\n\nOpen delivery card (Maps, Waze, Gate Photo):\n${link}`;
}
