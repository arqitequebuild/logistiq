import type { RiderProfitSettings, RiderTripLog } from './types';

const SETTINGS_KEY = 'logistiq_rider_settings_v1';
const TRIPS_KEY = 'logistiq_rider_trips_v1';
const MAX_LOGS = 200;

export const DEFAULT_RIDER_SETTINGS: RiderProfitSettings = {
  fuel_per_km: 3.5, // Typical PH motorcycle/underbone fuel cost (₱/km)
  last_fee: 80,
  last_distance_km: 4,
};

export function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadRiderSettings(): RiderProfitSettings {
  if (typeof window === 'undefined') return DEFAULT_RIDER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_RIDER_SETTINGS;
    const p = JSON.parse(raw) as Partial<RiderProfitSettings>;
    return {
      fuel_per_km:
        typeof p.fuel_per_km === 'number' && Number.isFinite(p.fuel_per_km) && p.fuel_per_km >= 0
          ? p.fuel_per_km
          : DEFAULT_RIDER_SETTINGS.fuel_per_km,
      last_fee:
        typeof p.last_fee === 'number' && Number.isFinite(p.last_fee) && p.last_fee >= 0
          ? p.last_fee
          : DEFAULT_RIDER_SETTINGS.last_fee,
      last_distance_km:
        typeof p.last_distance_km === 'number' &&
        Number.isFinite(p.last_distance_km) &&
        p.last_distance_km >= 0
          ? p.last_distance_km
          : DEFAULT_RIDER_SETTINGS.last_distance_km,
    };
  } catch {
    return DEFAULT_RIDER_SETTINGS;
  }
}

export function saveRiderSettings(settings: RiderProfitSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTripLogs(): RiderTripLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TRIPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RiderTripLog[]) : [];
  } catch {
    return [];
  }
}

export function appendTripLog(entry: Omit<RiderTripLog, 'id' | 'logged_at' | 'day_key'>): RiderTripLog[] {
  const newLog: RiderTripLog = {
    ...entry,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    logged_at: new Date().toISOString(),
    day_key: todayKey(),
  };
  const updated = [newLog, ...loadTripLogs()].slice(0, MAX_LOGS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TRIPS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
  }
  return updated;
}

export function clearTodayTripLogs(): RiderTripLog[] {
  const key = todayKey();
  const kept = loadTripLogs().filter((t) => t.day_key !== key);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TRIPS_KEY, JSON.stringify(kept));
    } catch {
      // Ignore
    }
  }
  return kept;
}

export function computeProfit(fee: number, distanceKm: number, fuelPerKm: number) {
  const safeFee = Math.max(0, Number.isFinite(fee) ? fee : 0);
  const safeKm = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  const safeFuel = Math.max(0, Number.isFinite(fuelPerKm) ? fuelPerKm : 0);

  const fuelCost = safeKm * safeFuel;
  const netProfit = safeFee - fuelCost;
  const pesoPerKm = safeKm > 0 ? netProfit / safeKm : 0;

  return {
    fuelCost,
    netProfit,
    pesoPerKm,
  };
}
