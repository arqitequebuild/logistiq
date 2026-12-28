'use client';

import { useEffect, useState } from 'react';
import {
  appendTripLog,
  clearTodayTripLogs,
  computeProfit,
  loadRiderSettings,
  loadTripLogs,
  saveRiderSettings,
  todayKey,
} from '@/lib/rider-profit';
import { haversineKm } from '@/lib/geo';
import { formatPeso } from '@/lib/parser';
import type { RiderTripLog } from '@/lib/types';
import { CheckIcon, ChevronUpIcon, CrosshairIcon } from './Icons';

interface RiderProfitBarProps {
  deliveryId: string;
  buyerName: string;
  destLat: number | null;
  destLng: number | null;
}

const FEE_CHIPS = [60, 80, 100, 120, 150, 200];
const KM_CHIPS = [2, 3, 5, 8, 10, 15];

export function RiderProfitBar({
  deliveryId,
  buyerName,
  destLat,
  destLng,
}: RiderProfitBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [fee, setFee] = useState(80);
  const [distanceKm, setDistanceKm] = useState(4);
  const [fuelPerKm, setFuelPerKm] = useState(3.5);
  const [trips, setTrips] = useState<RiderTripLog[]>([]);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsNote, setGpsNote] = useState('');
  const [loggedToast, setLoggedToast] = useState('');

  useEffect(() => {
    const settings = loadRiderSettings();
    setFee(settings.last_fee);
    setDistanceKm(settings.last_distance_km);
    setFuelPerKm(settings.fuel_per_km);
    setTrips(loadTripLogs());
  }, []);

  function persistSettings(nextFee: number, nextKm: number, nextFuel: number) {
    saveRiderSettings({
      last_fee: nextFee,
      last_distance_km: nextKm,
      fuel_per_km: nextFuel,
    });
  }

  function updateFee(val: number) {
    const clean = Math.max(0, Number.isFinite(val) ? val : 0);
    setFee(clean);
    persistSettings(clean, distanceKm, fuelPerKm);
  }

  function updateKm(val: number) {
    const clean = Math.max(0, Number.isFinite(val) ? val : 0);
    setDistanceKm(clean);
    setGpsNote('');
    persistSettings(fee, clean, fuelPerKm);
  }

  function updateFuel(val: number) {
    const clean = Math.max(0, Number.isFinite(val) ? val : 0);
    setFuelPerKm(clean);
    persistSettings(fee, distanceKm, clean);
  }

  function handleEstimateDistance() {
    if (destLat === null || destLng === null) {
      setGpsNote('No locked buyer GPS yet — tap a distance chip below.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNote('GPS unavailable on this device.');
      return;
    }
    setIsLocating(true);
    setGpsNote('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const straight = haversineKm(
          pos.coords.latitude,
          pos.coords.longitude,
          destLat,
          destLng
        );
        // Apply realistic 1.25x PH street routing factor (minimum 0.5km)
        const roadEst = Math.max(0.5, Math.round(straight * 1.25 * 10) / 10);
        setDistanceKm(roadEst);
        persistSettings(fee, roadEst, fuelPerKm);
        setGpsNote(`Est. ${roadEst.toFixed(1)} km road (${straight.toFixed(1)} km straight-line)`);
        setIsLocating(false);
      },
      () => {
        setGpsNote('GPS blocked or weak signal — enter km manually.');
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  const { fuelCost, netProfit, pesoPerKm } = computeProfit(fee, distanceKm, fuelPerKm);

  const today = todayKey();
  const todayTrips = trips.filter((t) => t.day_key === today);
  const todayNet = todayTrips.reduce((sum, t) => sum + t.net_profit, 0);
  const todayKm = todayTrips.reduce((sum, t) => sum + t.distance_km, 0);

  const profitTone =
    netProfit < 0
      ? 'text-red-400'
      : pesoPerKm >= 15
      ? 'text-emerald-400'
      : pesoPerKm >= 8
      ? 'text-amber-300'
      : 'text-red-300';

  function handleLogTrip() {
    const next = appendTripLog({
      delivery_id: deliveryId,
      buyer_name: buyerName || 'Delivery',
      fee,
      distance_km: distanceKm,
      fuel_per_km: fuelPerKm,
      fuel_cost: fuelCost,
      net_profit: netProfit,
      peso_per_km: pesoPerKm,
    });
    setTrips(next);
    setLoggedToast(`Logged ${formatPeso(netProfit)} net!`);
    window.setTimeout(() => setLoggedToast(''), 2400);
  }

  function handleResetToday() {
    setTrips(clearTodayTripLogs());
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-zinc-800 bg-zinc-950 text-white pb-safe"
      role="region"
      aria-label="Offline Rider Net Profit Calculator"
    >
      <div className="mx-auto max-w-lg">
        {/* Always-visible compact bar */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          aria-expanded={expanded}
        >
          <div className="flex items-baseline gap-2.5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Trip Net Profit (Offline)
              </p>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className={`text-2xl font-black leading-none ${profitTone}`}>
                  {netProfit < 0 ? '-' : ''}
                  {formatPeso(Math.abs(netProfit))}
                </span>
                <span className="text-xs font-bold text-zinc-300">
                  {distanceKm > 0 ? `${formatPeso(pesoPerKm)}/km` : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-right tabular-nums">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                Today · {todayTrips.length} {todayTrips.length === 1 ? 'trip' : 'trips'}
              </p>
              <p className="text-sm font-extrabold text-white">
                {todayNet < 0 ? '-' : ''}
                {formatPeso(Math.abs(todayNet))}
              </p>
            </div>
            <ChevronUpIcon
              className={`h-5 w-5 text-zinc-300 transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {/* Expanded Offline Calculator Drawer */}
        {expanded && (
          <div className="max-h-[70dvh] overflow-y-auto border-t border-zinc-800 px-4 pb-4 pt-3 space-y-3.5">
            {/* Delivery Fee */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="profit-fee" className="text-xs font-bold text-zinc-300">
                  Delivery Fee (₱)
                </label>
                <span className="text-[11px] font-semibold text-zinc-400">Quick tap</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="profit-fee"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={fee === 0 ? '' : fee}
                  onChange={(e) => updateFee(e.target.value === '' ? 0 : Number(e.target.value))}
                  className="h-11 w-28 shrink-0 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-base font-extrabold tabular-nums text-white"
                />
                <div className="flex flex-1 gap-1.5 overflow-x-auto pb-0.5">
                  {FEE_CHIPS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => updateFee(v)}
                      className={`h-10 shrink-0 rounded-lg border px-2.5 text-xs font-bold tabular-nums ${
                        fee === v
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                      }`}
                    >
                      ₱{v}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Distance km */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="profit-km" className="text-xs font-bold text-zinc-300">
                  Distance (km)
                </label>
                <button
                  type="button"
                  onClick={handleEstimateDistance}
                  disabled={isLocating}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-bold text-emerald-300 disabled:opacity-50"
                >
                  <CrosshairIcon className="h-3.5 w-3.5" />
                  {isLocating ? 'Locating…' : 'GPS Estimate'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="profit-km"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  value={distanceKm === 0 ? '' : distanceKm}
                  onChange={(e) => updateKm(e.target.value === '' ? 0 : Number(e.target.value))}
                  className="h-11 w-28 shrink-0 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-base font-extrabold tabular-nums text-white"
                />
                <div className="flex flex-1 gap-1.5 overflow-x-auto pb-0.5">
                  {KM_CHIPS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => updateKm(v)}
                      className={`h-10 shrink-0 rounded-lg border px-2.5 text-xs font-bold tabular-nums ${
                        distanceKm === v
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                      }`}
                    >
                      {v}km
                    </button>
                  ))}
                </div>
              </div>
              {gpsNote && <p className="mt-1 text-[11px] text-zinc-400">{gpsNote}</p>}
            </div>

            {/* Fuel Cost / km */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5">
              <div>
                <label htmlFor="profit-fuel" className="block text-xs font-bold text-zinc-200">
                  Fuel Cost per km (₱/km)
                </label>
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  Est. gas this trip: {formatPeso(fuelCost)}
                </span>
              </div>
              <input
                id="profit-fuel"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={fuelPerKm}
                onChange={(e) => updateFuel(e.target.value === '' ? 0 : Number(e.target.value))}
                className="h-10 w-24 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-right text-sm font-bold tabular-nums text-white"
              />
            </div>

            {/* Log Completed Trip */}
            <button
              type="button"
              onClick={handleLogTrip}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-black text-zinc-950 active:bg-emerald-400"
            >
              <CheckIcon className="h-5 w-5" />
              {loggedToast || `Log Completed Trip (+${formatPeso(netProfit)} net)`}
            </button>

            {/* Daily summary */}
            {todayTrips.length > 0 && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-300">
                    Daily Earnings ({todayTrips.length} trips · {todayKm.toFixed(1)} km)
                  </span>
                  <button
                    type="button"
                    onClick={handleResetToday}
                    className="font-semibold text-zinc-400 underline"
                  >
                    Reset day
                  </button>
                </div>
                <p className="mt-1 text-lg font-black tabular-nums text-emerald-400">
                  {todayNet < 0 ? '-' : ''}
                  {formatPeso(Math.abs(todayNet))} net
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
