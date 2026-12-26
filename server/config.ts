export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

export type City = (typeof CITIES)[number];

export const CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export const DIET_TYPES = ['veg', 'nonveg', 'jain', 'egg'] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const ALLERGENS = [
  'peanut',
  'tree_nut',
  'gluten',
  'soy',
  'dairy',
  'egg',
  'shellfish',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Representative central coordinates per supported city (used for distance-based delivery ETA)
export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

export const HIGH_VALUE_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const TAX_RATE = 0.05; // 5% GST
export const PACKAGING_FEE = 15; // ₹15 flat packaging fee

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  city: string;
  lat?: number;
  lng?: number;
}

export const MAX_DELIVERY_RADIUS_KM = 20;

export function normalizeDietOptional(input: unknown): DietType | null {
  if (input === null || input === undefined) return null;
  const s = String(input).trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!s || s === 'none' || s === 'unspecified' || s === 'notselected' || s === 'any' || s === 'all') {
    return null;
  }
  if (s === 'jain') return 'jain';
  if (s === 'nonveg' || s === 'nonvegetarian') return 'nonveg';
  if (s === 'egg' || s === 'eggetarian') return 'egg';
  if (s === 'veg' || s === 'vegetarian') return 'veg';
  return null;
}

export function normalizeDiet(input: unknown): DietType {
  return normalizeDietOptional(input) ?? 'veg';
}

export function nearestCity(lat: number, lng: number): { city: City; distance_km: number } {
  let best: City = CITIES[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of CITIES) {
    const coord = CITY_COORDS[c];
    const d = haversineKm(lat, lng, coord.lat, coord.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { city: best, distance_km: bestDist };
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  cashew: 'tree_nut',
  almond: 'tree_nut',
  pistachio: 'tree_nut',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(input: string): string {
  const key = input.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ALLERGEN_ALIASES[key]) return ALLERGEN_ALIASES[key];
  const stripped = key.replace(/_/g, '');
  return ALLERGEN_ALIASES[stripped] ?? key;
}

export function normalizeAllergens(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return Array.from(out);
}

export function normalizeCity(input: unknown): string {
  const s = String(input ?? 'Bengaluru').trim().toLowerCase();
  if (s === 'bangalore' || s === 'bengaluru') return 'Bengaluru';
  if (s === 'bombay' || s === 'mumbai') return 'Mumbai';
  if (s === 'new delhi' || s === 'delhi' || s === 'ncr') return 'Delhi';
  if (s === 'hyderabad' || s === 'hyd') return 'Hyderabad';
  if (s === 'pune') return 'Pune';
  if (s === 'chennai' || s === 'madras') return 'Chennai';
  return String(input ?? 'Bengaluru').trim() || 'Bengaluru';
}

// Known neighborhood coordinates strictly for honest distance/ETA & coverage lookup when GPS coords are absent
export const KNOWN_LOCALITIES: Array<{ keyword: string; city: City; lat: number; lng: number }> = [
  // Hyderabad
  { keyword: 'shaikpet', city: 'Hyderabad', lat: 17.4055, lng: 78.3971 },
  { keyword: 'sheikpet', city: 'Hyderabad', lat: 17.4055, lng: 78.3971 },
  { keyword: 'gachibowli', city: 'Hyderabad', lat: 17.4401, lng: 78.3489 },
  { keyword: 'madhapur', city: 'Hyderabad', lat: 17.4483, lng: 78.3915 },
  { keyword: 'hitec city', city: 'Hyderabad', lat: 17.4435, lng: 78.3772 },
  { keyword: 'hitech city', city: 'Hyderabad', lat: 17.4435, lng: 78.3772 },
  { keyword: 'kondapur', city: 'Hyderabad', lat: 17.4622, lng: 78.3568 },
  { keyword: 'banjara hills', city: 'Hyderabad', lat: 17.4156, lng: 78.4347 },
  { keyword: 'jubilee hills', city: 'Hyderabad', lat: 17.4326, lng: 78.4071 },
  { keyword: 'tolichowki', city: 'Hyderabad', lat: 17.3982, lng: 78.4148 },
  { keyword: 'kukatpally', city: 'Hyderabad', lat: 17.4849, lng: 78.4138 },
  { keyword: 'secunderabad', city: 'Hyderabad', lat: 17.4399, lng: 78.4983 },
  // Bengaluru
  { keyword: 'indiranagar', city: 'Bengaluru', lat: 12.9719, lng: 77.6412 },
  { keyword: 'koramangala', city: 'Bengaluru', lat: 12.9352, lng: 77.6245 },
  { keyword: 'whitefield', city: 'Bengaluru', lat: 12.9698, lng: 77.75 },
  { keyword: 'hsr layout', city: 'Bengaluru', lat: 12.9121, lng: 77.6446 },
  { keyword: 'jayanagar', city: 'Bengaluru', lat: 12.925, lng: 77.5938 },
  { keyword: 'mg road', city: 'Bengaluru', lat: 12.9756, lng: 77.6066 },
  // Pune
  { keyword: 'koregaon park', city: 'Pune', lat: 18.5362, lng: 73.894 },
  { keyword: 'hinjewadi', city: 'Pune', lat: 18.5913, lng: 73.7389 },
  { keyword: 'kothrud', city: 'Pune', lat: 18.5074, lng: 73.8077 },
  { keyword: 'viman nagar', city: 'Pune', lat: 18.5679, lng: 73.9143 },
  // Delhi
  { keyword: 'connaught place', city: 'Delhi', lat: 28.6315, lng: 77.2167 },
  { keyword: 'hauz khas', city: 'Delhi', lat: 28.5494, lng: 77.2001 },
  { keyword: 'saket', city: 'Delhi', lat: 28.5245, lng: 77.2066 },
  // Mumbai
  { keyword: 'bandra', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { keyword: 'andheri', city: 'Mumbai', lat: 19.1136, lng: 72.8697 },
  { keyword: 'powai', city: 'Mumbai', lat: 19.1176, lng: 72.906 },
  // Chennai
  { keyword: 'adyar', city: 'Chennai', lat: 13.0012, lng: 80.2565 },
  { keyword: 't nagar', city: 'Chennai', lat: 13.0418, lng: 80.2341 },
  { keyword: 'velachery', city: 'Chennai', lat: 12.9815, lng: 80.218 },
];

export function resolveKnownLocality(addressText?: string | null): { city: City; lat: number; lng: number } | null {
  if (!addressText) return null;
  const low = addressText.toLowerCase();
  for (const loc of KNOWN_LOCALITIES) {
    if (low.includes(loc.keyword)) {
      return { city: loc.city, lat: loc.lat, lng: loc.lng };
    }
  }
  return null;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function estimateDelivery(
  prepMinutes: number,
  restaurantLat: number,
  restaurantLng: number,
  userLat: number,
  userLng: number
): { distance_km: number; travel_minutes: number; prep_minutes: number; eta_minutes: number; delivery_fee: number } {
  const rawKm = haversineKm(restaurantLat, restaurantLng, userLat, userLng);
  const distance_km = Math.max(0.5, Math.min(rawKm, 25));
  // Assume ~3.0 min per km city traffic + 4 min pickup/handoff
  const travel_minutes = Math.max(6, Math.round(distance_km * 3.0 + 4));
  const prep = Math.max(5, Math.round(prepMinutes));
  const eta_minutes = prep + travel_minutes;
  // Base delivery fee ₹25 + ₹4/km beyond 2 km
  const delivery_fee = Math.round(25 + Math.max(0, distance_km - 2) * 4);
  return {
    distance_km,
    travel_minutes,
    prep_minutes: prep,
    eta_minutes,
    delivery_fee,
  };
}

export function calculateTotals(subtotal: number, deliveryFee: number) {
  const roundedSubtotal = Math.round(subtotal);
  const packagingFee = roundedSubtotal > 0 ? PACKAGING_FEE : 0;
  const fee = roundedSubtotal > 0 ? deliveryFee : 0;
  const taxes = roundedSubtotal > 0 ? Math.round(roundedSubtotal * TAX_RATE) : 0;
  const total = roundedSubtotal + packagingFee + fee + taxes;
  return {
    subtotal: roundedSubtotal,
    packaging_fee: packagingFee,
    delivery_fee: fee,
    taxes,
    total,
  };
}
