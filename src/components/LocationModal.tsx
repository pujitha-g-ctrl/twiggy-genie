import { FormEvent, useEffect, useState } from 'react';
import { Briefcase, Home, LocateFixed, MapPin, Plus, Trash2, X } from 'lucide-react';
import { CITIES, CITY_COORDS, findNearestCity } from '../lib/media';
import type { DeliveryLocation, SavedAddress, UserProfile } from '../types';

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
  location: DeliveryLocation;
  user: UserProfile | null;
  onApplyLocation: (next: DeliveryLocation, persistToProfile?: boolean) => Promise<void> | void;
  onSaveAddresses?: (nextSaved: SavedAddress[], officeAddress?: string | null) => Promise<void> | void;
}

export function LocationModal({
  open,
  onClose,
  location,
  user,
  onApplyLocation,
  onSaveAddresses,
}: LocationModalProps) {
  const [city, setCity] = useState(location.city);
  const [address, setAddress] = useState(location.address);
  const [lat, setLat] = useState(location.lat);
  const [lng, setLng] = useState(location.lng);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsWarning, setGpsWarning] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  // Add new saved address
  const [newLabel, setNewLabel] = useState('Home');
  const [newAddress, setNewAddress] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setCity(location.city);
      setAddress(location.address);
      setLat(location.lat);
      setLng(location.lng);
      setGpsStatus(null);
      setGpsWarning(null);
    }
  }, [open, location.city, location.address, location.lat, location.lng]);

  if (!open) return null;

  function handleCitySelect(nextCity: string) {
    setCity(nextCity);
    const coord = CITY_COORDS[nextCity] ?? CITY_COORDS.Bengaluru;
    setLat(coord.lat);
    setLng(coord.lng);
    setGpsStatus(null);
    setGpsWarning(null);
  }

  function handleUseGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsWarning('Browser geolocation is unavailable. Select a city and address manually.');
      return;
    }
    setLocating(true);
    setGpsStatus('Requesting location permission...');
    setGpsWarning(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Math.round(pos.coords.latitude * 10000) / 10000;
        const nextLng = Math.round(pos.coords.longitude * 10000) / 10000;
        const nearest = findNearestCity(nextLat, nextLng);
        setLat(nextLat);
        setLng(nextLng);
        setCity(nearest.city);
        if (!address.trim()) {
          setAddress(`GPS (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
        }
        if (nearest.distance_km > 20) {
          setGpsWarning(
            `Your GPS pin is ${Math.round(nearest.distance_km)} km from ${nearest.city}. Restaurants outside 20 km will be marked undeliverable unless you pick a supported city hub.`
          );
          setGpsStatus(`Detected coordinates near ${nearest.city}`);
        } else {
          setGpsStatus(`Location detected in ${nearest.city} (${nearest.distance_km.toFixed(1)} km from city center).`);
        }
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGpsStatus(null);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsWarning('Location permission was denied. Choose your city and enter an address below.');
        } else {
          setGpsWarning('Could not detect GPS location right now. Choose your city manually.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onApplyLocation(
        {
          city,
          address: address.trim(),
          lat,
          lng,
        },
        Boolean(user)
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handlePickSaved(item: { city: string; address: string; lat?: number; lng?: number; label?: string }) {
    const coord = CITY_COORDS[item.city] ?? CITY_COORDS.Bengaluru;
    setSaving(true);
    try {
      await onApplyLocation(
        {
          city: item.city,
          address: item.address,
          lat: item.lat ?? coord.lat,
          lng: item.lng ?? coord.lng,
          label: item.label,
        },
        Boolean(user)
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSavedAddress() {
    if (!user || !onSaveAddresses || !newAddress.trim()) return;
    const entry: SavedAddress = {
      id: `addr_${Date.now()}`,
      label: newLabel.trim() || 'Saved',
      address: newAddress.trim(),
      city,
      lat,
      lng,
    };
    const next = [...(user.saved_addresses ?? []), entry];
    const officeUpdate = newLabel.toLowerCase() === 'office' ? newAddress.trim() : user.office_address;
    await onSaveAddresses(next, officeUpdate);
    setNewAddress('');
  }

  async function handleDeleteSaved(id: string) {
    if (!user || !onSaveAddresses) return;
    const next = (user.saved_addresses ?? []).filter((a) => a.id !== id);
    await onSaveAddresses(next, user.office_address);
  }

  const savedList = user?.saved_addresses ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1B]/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose delivery location"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#EFE3DA] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1F1D1B]">Delivery location</h2>
            <p className="mt-1 text-xs text-[#5C534E]">
              ETAs, delivery fees, and restaurant availability are calculated live from this location.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location picker"
            className="rounded-xl p-1.5 text-[#5C534E] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* GPS detection */}
        <div className="mt-5">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F04E5C] bg-[#FFF0F2] px-4 py-2.5 text-sm font-semibold text-[#DC3C4A] transition-colors hover:bg-[#F04E5C] hover:text-white disabled:opacity-50"
          >
            <LocateFixed className="h-4 w-4" />
            {locating ? 'Detecting GPS location...' : 'Use current GPS location'}
          </button>
          {gpsStatus && <p className="mt-2 text-xs font-medium text-[#15803D]">{gpsStatus}</p>}
          {gpsWarning && <p className="mt-2 text-xs font-medium text-[#B45309]">{gpsWarning}</p>}
        </div>

        {/* Manual selector */}
        <form onSubmit={handleConfirm} className="mt-5 space-y-4 border-t border-[#EFE3DA] pt-5">
          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">City</label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {CITIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => handleCitySelect(c)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    city === c
                      ? 'border-[#F04E5C] bg-[#F04E5C] text-white shadow-xs'
                      : 'border-[#EFE3DA] bg-[#FFFBF7] text-[#5C534E] hover:border-[#DFCDC0] hover:text-[#1F1D1B]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">
              Street address or landmark (optional while browsing)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={`e.g. 12th Main, Indiranagar, ${city}`}
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#F04E5C] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-50"
          >
            {saving ? 'Updating...' : `Deliver to ${city}`}
          </button>
        </form>

        {/* Saved addresses for signed-in users */}
        {user && (
          <div className="mt-6 space-y-3 border-t border-[#EFE3DA] pt-5">
            <p className="text-xs font-semibold text-[#1F1D1B]">Saved addresses</p>
            <div className="space-y-2">
              {user.office_address && (
                <button
                  type="button"
                  onClick={() =>
                    void handlePickSaved({
                      city: user.city,
                      address: user.office_address ?? '',
                      label: 'Office',
                    })
                  }
                  className="flex w-full items-center gap-3 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2.5 text-left text-xs transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2]/50"
                >
                  <Briefcase className="h-4 w-4 shrink-0 text-[#F04E5C]" />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-[#1F1D1B]">Office</span>
                    <span className="block truncate text-[#5C534E]">{user.office_address}</span>
                  </span>
                </button>
              )}

              {savedList.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2.5 text-xs transition-colors hover:border-[#DFCDC0]"
                >
                  <button
                    type="button"
                    onClick={() => void handlePickSaved(s)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {s.label.toLowerCase() === 'office' ? (
                      <Briefcase className="h-4 w-4 shrink-0 text-[#F04E5C]" />
                    ) : s.label.toLowerCase() === 'home' ? (
                      <Home className="h-4 w-4 shrink-0 text-[#F97316]" />
                    ) : (
                      <MapPin className="h-4 w-4 shrink-0 text-[#5C534E]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-[#1F1D1B]">
                        {s.label} · {s.city}
                      </span>
                      <span className="block truncate text-[#5C534E]">{s.address}</span>
                    </span>
                  </button>
                  {onSaveAddresses && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(s.id)}
                      aria-label={`Remove ${s.label} address`}
                      className="rounded-lg p-1 text-[#7A6F69] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {onSaveAddresses && (
              <div className="mt-3 flex flex-wrap gap-2 pt-1">
                <select
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="Home">Home</option>
                  <option value="Office">Office</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Save a new address in selected city"
                  className="min-w-[160px] flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-1.5 text-xs focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newAddress.trim()}
                  onClick={() => void handleAddSavedAddress()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DFCDC0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F1D1B] hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Save
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
