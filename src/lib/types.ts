export type DeliveryStatus = 'awaiting_pin' | 'ready' | 'delivered' | 'rts';

export interface Delivery {
  id: string;
  buyer_name: string;
  buyer_phone: string;
  items_summary: string;
  cod_amount: number;
  raw_address: string;
  landmark_note: string;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;
  gate_photo_url: string;
  status: DeliveryStatus;
  raw_message: string;
  pin_confirmed_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParsedOrder {
  buyer_name: string;
  buyer_phone: string;
  items_summary: string;
  cod_amount: number;
  raw_address: string;
  landmark_note: string;
}

export interface RiderTripLog {
  id: string;
  delivery_id: string | null;
  buyer_name: string;
  fee: number;
  distance_km: number;
  fuel_per_km: number;
  fuel_cost: number;
  net_profit: number;
  peso_per_km: number;
  logged_at: string;
  day_key: string;
}

export interface RiderProfitSettings {
  fuel_per_km: number;
  last_fee: number;
  last_distance_km: number;
}

export function isPinConfigured(delivery: Delivery): boolean {
  const hasGps = delivery.gps_lat !== null && delivery.gps_lng !== null;
  const hasLandmark = delivery.landmark_note.trim().length > 0;
  const hasPhoto = delivery.gate_photo_url.trim().length > 0;
  return hasGps || hasLandmark || hasPhoto || delivery.status === 'ready' || delivery.status === 'delivered';
}
