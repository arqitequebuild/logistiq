/**
 * Lightweight zero-SDK geo helpers:
 * - Zero-cost Google Maps & Waze deep-link URL schemes
 * - Haversine distance calculation for offline rider profit estimation
 * - Flexible coordinate parser (raw "lat, lng" or pasted Google Maps links)
 */

export function buildGoogleMapsUrl(
  lat: number | null,
  lng: number | null,
  fallbackAddress?: string
): string {
  if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  }
  const q = (fallbackAddress || '').trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || 'Philippines')}`;
}

export function buildWazeUrl(
  lat: number | null,
  lng: number | null,
  fallbackAddress?: string
): string {
  if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://waze.com/ul?ll=${lat.toFixed(6)},${lng.toFixed(6)}&navigate=yes`;
  }
  const q = (fallbackAddress || '').trim();
  return `https://waze.com/ul?q=${encodeURIComponent(q || 'Philippines')}&navigate=yes`;
}

/**
 * Great-circle Haversine distance in kilometers between two WGS-84 points.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371; // Earth radius (km)
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Parses either raw "14.5995, 120.9842" text OR pasted Google Maps / Waze URLs.
 */
export function parseCoordinatesInput(input: string): { lat: number; lng: number } | null {
  const raw = input.trim();
  if (!raw) return null;

  // Pattern 1: Google Maps @lat,lng or query=lat,lng or ll=lat,lng or ?q=lat,lng
  const urlMatch = raw.match(/(?:@|query=|q=|ll=)(-?\d{1,2}\.\d+)[,\s]+(-?\d{1,3}\.\d+)/i);
  if (urlMatch) {
    const lat = Number(urlMatch[1]);
    const lng = Number(urlMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // Pattern 2: Plain "lat, lng" or "lat lng"
  const pairMatch = raw.match(/^\s*(-?\d{1,2}(?:\.\d+)?)[,\s]+(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (pairMatch) {
    const lat = Number(pairMatch[1]);
    const lng = Number(pairMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
