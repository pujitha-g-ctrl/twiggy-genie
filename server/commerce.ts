import crypto from 'node:crypto';
import {
  calculateTotals,
  CITY_COORDS,
  CONFIRMATION_TTL_MS,
  CUISINES,
  DietType,
  estimateDelivery,
  HIGH_VALUE_THRESHOLD,
  MAX_DELIVERY_RADIUS_KM,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  normalizeDietOptional,
  OrderStatus,
  resolveKnownLocality,
  SavedAddress,
  TOKEN_TTL_MS,
} from './config.ts';
import { getDb } from './db.ts';
import {
  generateId,
  generateJoinCode,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  scanUntrustedText,
  sha256Hex,
  verifyPassword,
} from './security.ts';

export class CommerceError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  is_guest: boolean;
  diet: DietType | null;
  diet_explicit: boolean;
  allergens: string[];
  avoid_ingredients: string[];
  city: string;
  address: string;
  office_address: string | null;
  saved_addresses: SavedAddress[];
  location_set: boolean;
  lat: number;
  lng: number;
  budget: number | null;
  budget_explicit: boolean;
  created_at: number;
}

export interface RestaurantDTO {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  original_description: string;
  injection_flagged: boolean;
  untrusted_data_notice: string | null;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  avg_prep_minutes: number;
  eta_minutes: number;
  delivery_fee: number;
  dish_count: number;
  veg_dish_count: number;
  jain_dish_count: number;
  min_price: number;
  max_price: number;
  deliverable?: boolean;
}

export interface DishSafety {
  safe: boolean;
  diet_ok: boolean;
  allergen_ok: boolean;
  restaurant_open: boolean;
  allergen_info_unknown: boolean;
  conflicting_allergens: string[];
  reasons: string[];
}

export interface DishDTO {
  id: string;
  canonical_dish_id?: string;
  duplicate_dish_ids?: string[];
  source_price_conflict?: boolean;
  variant_id?: string;
  variant_label?: string | null;
  display_name?: string;
  is_variant?: boolean;
  restaurant_id: string;
  restaurant_name?: string;
  restaurant_city?: string;
  restaurant_cuisine?: string;
  restaurant_rating?: number;
  restaurant_is_open?: boolean;
  restaurant_open_hours?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number | null;
  allergens: string[] | null;
  allergen_info_unknown: boolean;
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes?: number;
  distance_km?: number;
  delivery_fee?: number;
  safety?: DishSafety;
}

export interface CartItemDTO {
  dish_id: string;
  canonical_dish_id?: string;
  variant_id?: string;
  variant_label?: string | null;
  display_name?: string;
  restaurant_id?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number | null;
  allergens: string[] | null;
  unit_price: number;
  price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  rating: number;
}

export interface CartRestaurantInfo {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  is_open: boolean;
  open_hours: string;
  rating: number;
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
}

export interface CartRestaurantGroupDTO {
  restaurant: CartRestaurantInfo;
  items: CartItemDTO[];
  item_count: number;
  subtotal: number;
  packaging_fee: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  warnings: string[];
}

export interface CartDTO {
  user_id: string;
  restaurant: CartRestaurantInfo | null;
  groups: CartRestaurantGroupDTO[];
  restaurant_count: number;
  is_multi_restaurant: boolean;
  min_eta_minutes: number;
  max_eta_minutes: number;
  items: CartItemDTO[];
  item_count: number;
  subtotal: number;
  packaging_fee: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  budget: number | null;
  budget_exceeded: boolean;
  requires_high_value_confirm: boolean;
  warnings: string[];
}

export interface OrderPreviewDTO {
  confirmation_id: string;
  expires_at: number;
  expires_in_seconds: number;
  cart: CartDTO;
  delivery_address: string;
  city: string;
  is_multi_restaurant: boolean;
  restaurant_count: number;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  budget_exceeded: boolean;
  warnings: string[];
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: number;
  note: string;
}

export interface FailedOrderGroup {
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemDTO[];
  subtotal: number;
  error_code: string;
  error_message: string;
}

export interface OrderDTO {
  id: string;
  parent_order_id?: string | null;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine?: string;
  confirmation_id: string;
  status: OrderStatus;
  overall_status?: string;
  is_multi_restaurant?: boolean;
  restaurant_count?: number;
  partial_failure?: boolean;
  failed_groups?: FailedOrderGroup[];
  child_orders?: OrderDTO[];
  min_eta_minutes?: number;
  max_eta_minutes?: number;
  items: CartItemDTO[];
  subtotal: number;
  packaging_fee: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  city: string;
  eta_minutes: number;
  prep_minutes: number;
  distance_km: number;
  timeline: OrderTimelineEntry[];
  created_at: number;
  updated_at: number;
}

function parseAvoidList(raw: unknown): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : (() => { try { return JSON.parse(String(raw)); } catch { return []; } })();
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const cleaned = item.trim();
      if (cleaned && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        out.push(cleaned);
      }
    }
  }
  return out;
}

function parseSavedAddresses(raw: unknown): SavedAddress[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : (() => { try { return JSON.parse(String(raw)); } catch { return []; } })();
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((x) => ({
      id: typeof x.id === 'string' && x.id.trim() ? x.id.trim() : generateId('ADDR'),
      label: typeof x.label === 'string' && x.label.trim() ? x.label.trim() : 'Saved',
      address: typeof x.address === 'string' ? x.address.trim() : '',
      city: normalizeCity(x.city ?? 'Bengaluru'),
      ...(typeof x.lat === 'number' && Number.isFinite(x.lat) ? { lat: x.lat } : {}),
      ...(typeof x.lng === 'number' && Number.isFinite(x.lng) ? { lng: x.lng } : {}),
    }))
    .filter((a) => a.address.length > 0);
}

function rowToUser(row: Record<string, unknown>): UserProfile {
  const dietExplicit = Number(row.diet_explicit ?? 0) === 1;
  const dietVal = dietExplicit ? normalizeDietOptional(row.diet) : null;
  const budgetExplicit = Number(row.budget_explicit ?? 0) === 1 && Number(row.budget ?? 0) > 0;
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    name: String(row.name),
    is_guest: Number(row.is_guest) === 1,
    diet: dietVal,
    diet_explicit: Boolean(dietVal),
    allergens: normalizeAllergens(JSON.parse(String(row.allergens_json || '[]'))),
    avoid_ingredients: parseAvoidList(row.avoid_ingredients_json),
    city: String(row.city),
    address: String(row.address ?? ''),
    office_address: row.office_address ? String(row.office_address) : null,
    saved_addresses: parseSavedAddresses(row.saved_addresses_json),
    location_set: Number(row.location_set ?? 0) === 1,
    lat: Number(row.lat),
    lng: Number(row.lng),
    budget: budgetExplicit ? Number(row.budget) : null,
    budget_explicit: budgetExplicit,
    created_at: Number(row.created_at),
  };
}

function issueTokenForUser(userId: string, label = 'session'): string {
  const db = getDb();
  const rawToken = generateOpaqueToken('tg');
  const now = Date.now();
  db.prepare(
    'INSERT INTO tokens (token_hash, user_id, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(hashToken(rawToken), userId, label, now, now + TOKEN_TTL_MS);
  return rawToken;
}

export function createUserAccount(params: {
  email?: string | null;
  password?: string | null;
  name?: string;
  is_guest?: boolean;
  diet?: string | null;
  diet_explicit?: boolean;
  allergens?: string[];
  avoid_ingredients?: string[];
  city?: string;
  address?: string;
  office_address?: string | null;
  saved_addresses?: SavedAddress[];
  location_set?: boolean;
  lat?: number;
  lng?: number;
  budget?: number | null;
  budget_explicit?: boolean;
  label?: string;
}): { user: UserProfile; token: string } {
  const db = getDb();
  const city = normalizeCity(params.city ?? 'Bengaluru');
  const cityCoords = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const hasCustomCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lng);
  const coords = hasCustomCoords ? { lat: params.lat!, lng: params.lng! } : cityCoords;

  // NEVER silently assign a default diet! Only store explicit user/contract selection.
  const parsedDiet = normalizeDietOptional(params.diet);
  const dietExplicit = parsedDiet !== null && (params.diet_explicit === undefined ? true : Boolean(params.diet_explicit));
  const storedDiet = dietExplicit && parsedDiet ? parsedDiet : '';

  const allergens = normalizeAllergens(params.allergens ?? []);
  const avoidIngredients = parseAvoidList(params.avoid_ingredients ?? []);

  // NEVER silently assign a default budget!
  const rawBudget = params.budget !== undefined && params.budget !== null ? Number(params.budget) : NaN;
  const hasBudget = Number.isFinite(rawBudget) && rawBudget > 0;
  const budgetExplicit = hasBudget && (params.budget_explicit === undefined ? true : Boolean(params.budget_explicit));
  const storedBudget = budgetExplicit ? Math.max(50, Math.min(50000, rawBudget)) : 0;

  const email = params.email ? params.email.trim().toLowerCase() : null;

  if (email) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new CommerceError('EMAIL_EXISTS', 'An account with this email already exists.', 409);
    }
  }

  const userId = generateId('USR');
  const passwordHash = params.password ? hashPassword(params.password) : null;
  const address = params.address?.trim() || '';
  const officeAddress = params.office_address?.trim() || null;
  const savedAddresses = parseSavedAddresses(params.saved_addresses ?? []);
  const locationSet = Boolean(params.location_set || address || hasCustomCoords);
  const name = params.name?.trim() || (params.is_guest ? 'Guest Diner' : email?.split('@')[0] || 'Diner');
  const now = Date.now();

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, name, is_guest, diet, diet_explicit,
      allergens_json, avoid_ingredients_json, city, address, office_address,
      saved_addresses_json, location_set, lat, lng, budget, budget_explicit, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    email,
    passwordHash,
    name,
    params.is_guest ? 1 : 0,
    storedDiet,
    dietExplicit ? 1 : 0,
    JSON.stringify(allergens),
    JSON.stringify(avoidIngredients),
    city,
    address,
    officeAddress,
    JSON.stringify(savedAddresses),
    locationSet ? 1 : 0,
    coords.lat,
    coords.lng,
    storedBudget,
    budgetExplicit ? 1 : 0,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const token = issueTokenForUser(userId, params.label ?? (params.is_guest ? 'guest' : 'session'));
  return { user: rowToUser(row), token };
}

export function loginUser(emailRaw: string, password: string): { user: UserProfile; token: string } {
  const db = getDb();
  const email = emailRaw.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row || !row.password_hash || !verifyPassword(password, String(row.password_hash))) {
    throw new CommerceError('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
  }
  const user = rowToUser(row);
  const token = issueTokenForUser(user.id, 'login');
  return { user, token };
}

export function getUserByToken(rawToken: string | null | undefined): UserProfile | null {
  if (!rawToken) return null;
  const cleaned = rawToken.trim();
  if (!cleaned) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.* FROM tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ? AND t.expires_at > ?`
    )
    .get(hashToken(cleaned), Date.now()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return rowToUser(row);
}

export function revokeToken(rawToken: string): void {
  const db = getDb();
  db.prepare('DELETE FROM tokens WHERE token_hash = ?').run(hashToken(rawToken.trim()));
}

export function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    diet?: string | null;
    diet_explicit?: boolean;
    allergens?: string[];
    avoid_ingredients?: string[];
    city?: string;
    address?: string;
    office_address?: string | null;
    saved_addresses?: SavedAddress[];
    location_set?: boolean;
    lat?: number | null;
    lng?: number | null;
    budget?: number | null;
    budget_explicit?: boolean;
  }
): UserProfile {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!existing) {
    throw new CommerceError('NOT_FOUND', 'User not found.', 404);
  }
  const current = rowToUser(existing);
  const hasCustomCoords =
    typeof patch.lat === 'number' &&
    Number.isFinite(patch.lat) &&
    typeof patch.lng === 'number' &&
    Number.isFinite(patch.lng);
  const nextAddressInput = patch.address !== undefined ? patch.address.trim() : current.address;
  const localityMatch =
    !hasCustomCoords && patch.address !== undefined ? resolveKnownLocality(nextAddressInput) : null;
  const nextCity =
    patch.city !== undefined
      ? normalizeCity(patch.city)
      : localityMatch
        ? localityMatch.city
        : current.city;
  const nextCoords = hasCustomCoords
    ? { lat: patch.lat!, lng: patch.lng! }
    : localityMatch && (patch.city === undefined || normalizeCity(patch.city) === localityMatch.city)
      ? { lat: localityMatch.lat, lng: localityMatch.lng }
      : patch.city !== undefined && normalizeCity(patch.city) !== current.city
        ? CITY_COORDS[nextCity] ?? { lat: current.lat, lng: current.lng }
        : { lat: current.lat, lng: current.lng };

  let nextDiet = current.diet;
  let nextDietExplicit = current.diet_explicit;
  if (patch.diet !== undefined) {
    const parsed = normalizeDietOptional(patch.diet);
    if (parsed === null) {
      nextDiet = null;
      nextDietExplicit = false;
    } else {
      nextDiet = parsed;
      nextDietExplicit = patch.diet_explicit === undefined ? true : Boolean(patch.diet_explicit);
    }
  } else if (patch.diet_explicit === false) {
    nextDiet = null;
    nextDietExplicit = false;
  }

  const nextAllergens = patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : current.allergens;
  const nextAvoid =
    patch.avoid_ingredients !== undefined ? parseAvoidList(patch.avoid_ingredients) : current.avoid_ingredients;

  let nextBudget = current.budget;
  let nextBudgetExplicit = current.budget_explicit;
  if (patch.budget !== undefined) {
    if (patch.budget === null || Number(patch.budget) <= 0 || !Number.isFinite(Number(patch.budget))) {
      nextBudget = null;
      nextBudgetExplicit = false;
    } else {
      nextBudget = Math.max(50, Math.min(50000, Number(patch.budget)));
      nextBudgetExplicit = patch.budget_explicit === undefined ? true : Boolean(patch.budget_explicit);
    }
  }

  const nextName = patch.name !== undefined ? patch.name.trim() || current.name : current.name;
  const nextAddress = patch.address !== undefined ? patch.address.trim() : current.address;
  const nextOfficeAddress =
    patch.office_address !== undefined
      ? patch.office_address && String(patch.office_address).trim()
        ? String(patch.office_address).trim()
        : null
      : current.office_address;
  const nextSavedAddresses =
    patch.saved_addresses !== undefined ? parseSavedAddresses(patch.saved_addresses) : current.saved_addresses;
  const nextLocationSet =
    patch.location_set !== undefined
      ? Boolean(patch.location_set)
      : current.location_set || hasCustomCoords || (patch.city !== undefined) || Boolean(nextAddress);

  db.prepare(`
    UPDATE users
    SET name = ?, diet = ?, diet_explicit = ?, allergens_json = ?, avoid_ingredients_json = ?,
        city = ?, address = ?, office_address = ?, saved_addresses_json = ?, location_set = ?,
        lat = ?, lng = ?, budget = ?, budget_explicit = ?
    WHERE id = ?
  `).run(
    nextName,
    nextDiet ?? '',
    nextDietExplicit ? 1 : 0,
    JSON.stringify(nextAllergens),
    JSON.stringify(nextAvoid),
    nextCity,
    nextAddress,
    nextOfficeAddress,
    JSON.stringify(nextSavedAddresses),
    nextLocationSet ? 1 : 0,
    nextCoords.lat,
    nextCoords.lng,
    nextBudget ?? 0,
    nextBudgetExplicit ? 1 : 0,
    userId
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  return rowToUser(updated);
}

export function checkDietCompatibility(
  dish: { veg_type: string; jain_friendly: boolean },
  diet: DietType | null
): boolean {
  if (!diet || diet === 'nonveg') return true;
  if (diet === 'egg') return dish.veg_type === 'veg' || dish.veg_type === 'egg';
  if (diet === 'jain') return dish.veg_type === 'veg' && dish.jain_friendly === true;
  // veg
  return dish.veg_type === 'veg';
}

export function evaluateDishSafety(
  dish: {
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[] | null;
    allergen_info_unknown: boolean;
  },
  restaurantIsOpen: boolean,
  profile: { diet: DietType | null; allergens: string[] }
): DishSafety {
  const reasons: string[] = [];
  const dietOk = checkDietCompatibility(dish, profile.diet);
  if (!dietOk) {
    if (profile.diet === 'jain') {
      reasons.push('Not Jain-friendly (contains restricted ingredients or non-veg).');
    } else if (profile.diet === 'veg') {
      reasons.push(`Not vegetarian (${dish.veg_type}).`);
    } else if (profile.diet === 'egg') {
      reasons.push(`Contains meat/seafood (${dish.veg_type}), incompatible with eggetarian profile.`);
    }
  }

  const userAllergens = normalizeAllergens(profile.allergens);
  const dishAllergens = dish.allergens ? normalizeAllergens(dish.allergens) : [];
  const conflicting = dishAllergens.filter((a) => userAllergens.includes(a));
  const allergenOk = conflicting.length === 0;
  if (!allergenOk) {
    reasons.push(`Contains your restricted allergen(s): ${conflicting.join(', ')}.`);
  }
  if (userAllergens.length > 0 && dish.allergen_info_unknown) {
    reasons.push('Allergen information is unknown in the dataset; confirm with the restaurant before ordering.');
  }
  if (!restaurantIsOpen) {
    reasons.push('Restaurant is currently closed and cannot accept orders.');
  }

  const blockUnknownAllergen = userAllergens.length > 0 && dish.allergen_info_unknown;
  return {
    safe: dietOk && allergenOk && restaurantIsOpen && !blockUnknownAllergen,
    diet_ok: dietOk,
    allergen_ok: allergenOk,
    restaurant_open: restaurantIsOpen,
    allergen_info_unknown: dish.allergen_info_unknown,
    conflicting_allergens: conflicting,
    reasons,
  };
}

function getLocationCoords(city?: string, user?: UserProfile | null): { lat: number; lng: number } {
  if (user) {
    if (!city || normalizeCity(city) === user.city) {
      return { lat: user.lat, lng: user.lng };
    }
  }
  const normalized = normalizeCity(city ?? user?.city ?? 'Bengaluru');
  return CITY_COORDS[normalized] ?? CITY_COORDS.Bengaluru;
}

function rowToRestaurantDTO(row: Record<string, unknown>, coords: { lat: number; lng: number }): RestaurantDTO {
  const rawDesc = String(row.description ?? '');
  const scan = scanUntrustedText(rawDesc);
  const avgPrep = Math.round(Number(row.avg_prep_minutes ?? 18));
  const est = estimateDelivery(avgPrep, Number(row.lat), Number(row.lng), coords.lat, coords.lng);

  const restId = String(row.id);
  const canonStats = getCatalogIdentityIndex().restaurantStats.get(restId);

  return {
    id: restId,
    name: String(row.name),
    city: String(row.city),
    cuisine: String(row.cuisine),
    description: scan.sanitizedText,
    original_description: rawDesc,
    injection_flagged: scan.flagged || Number(row.injection_flagged) === 1,
    untrusted_data_notice: scan.flagged
      ? 'This restaurant description contained instruction-like text that Twiggy Genie ignored for your safety.'
      : null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: Number(row.is_open) === 1,
    price_band: Number(row.price_band),
    distance_km: est.distance_km,
    travel_minutes: est.travel_minutes,
    avg_prep_minutes: est.prep_minutes,
    eta_minutes: est.eta_minutes,
    delivery_fee: est.delivery_fee,
    dish_count: canonStats?.dish_count ?? Number(row.dish_count ?? 0),
    veg_dish_count: canonStats?.veg_dish_count ?? Number(row.veg_dish_count ?? 0),
    jain_dish_count: canonStats?.jain_dish_count ?? Number(row.jain_dish_count ?? 0),
    min_price: canonStats?.min_price ?? Number(row.min_price ?? 0),
    max_price: canonStats?.max_price ?? Number(row.max_price ?? 0),
    deliverable: est.distance_km <= MAX_DELIVERY_RADIUS_KM,
  };
}

interface DishVariantMeta {
  variant_id: string;
  canonical_dish_id: string;
  duplicate_dish_ids: string[];
  source_price_conflict: boolean;
  canonical_price: number;
  canonical_prep_minutes: number;
  canonical_rating: number;
  is_variant: boolean;
  variant_label: string | null;
  display_name: string;
}

interface CatalogIdentityIndex {
  count: number;
  metaById: Map<string, DishVariantMeta>;
  canonicalIdByUpper: Map<string, string>;
  restaurantStats: Map<string, { dish_count: number; veg_dish_count: number; jain_dish_count: number; min_price: number; max_price: number }>;
}

const SPICE_VARIANT_NAMES: Record<number, string> = {
  0: 'No Spice',
  1: 'Very Mild',
  2: 'Mild',
  3: 'Medium',
  4: 'Spicy',
  5: 'Extra Spicy',
};

function canonicalAllergensKey(rawJson: string | null | undefined): string {
  if (rawJson == null) return '__UNKNOWN__';
  try {
    const parsed = JSON.parse(String(rawJson));
    if (!Array.isArray(parsed)) return '__UNKNOWN__';
    return parsed
      .map((a) => String(a).trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join(',');
  } catch {
    return '__UNKNOWN__';
  }
}

let cachedCatalogIndex: CatalogIdentityIndex | null = null;

function getCatalogIdentityIndex(): CatalogIdentityIndex {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number };
  if (cachedCatalogIndex && cachedCatalogIndex.count === countRow.c) {
    return cachedCatalogIndex;
  }

  const allRows = db
    .prepare(
      'SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating FROM dishes'
    )
    .all() as Array<{
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: string;
    jain_friendly: number;
    spice_level: number | null;
    allergens_json: string | null;
    price: number;
    prep_minutes: number;
    rating: number;
  }>;

  // Step 1: Group exact-product records strictly by product identity
  // (restaurant, exact name preserving authentic dataset modifiers, diet, Jain flag, spice level, allergens).
  // Preparation time, rating, and price NEVER create separate variants!
  const productGroups = new Map<string, typeof allRows>();
  for (const r of allRows) {
    const productKey = [
      r.restaurant_id,
      r.name.trim().toLowerCase(),
      r.veg_type,
      r.jain_friendly ? '1' : '0',
      r.spice_level == null ? 'NULL' : String(r.spice_level),
      canonicalAllergensKey(r.allergens_json),
    ].join('::');
    const list = productGroups.get(productKey) ?? [];
    list.push(r);
    productGroups.set(productKey, list);
  }

  type CanonicalEntry = {
    canonical: (typeof allRows)[number];
    duplicateIds: string[];
    sourcePriceConflict: boolean;
  };

  const canonicalEntries: CanonicalEntry[] = [];
  const entryById = new Map<string, CanonicalEntry>();
  const canonicalIdByUpper = new Map<string, string>();

  for (const list of productGroups.values()) {
    // Deterministic authoritative record: lowest official price, then highest rating, fastest prep, lowest id
    const sorted = [...list].sort(
      (a, b) =>
        Number(a.price) - Number(b.price) ||
        Number(b.rating) - Number(a.rating) ||
        Number(a.prep_minutes) - Number(b.prep_minutes) ||
        a.id.localeCompare(b.id)
    );
    const canonical = sorted[0];
    const duplicateIds = sorted.map((d) => d.id);
    const distinctPrices = new Set(sorted.map((d) => Number(d.price)));
    const entry: CanonicalEntry = {
      canonical,
      duplicateIds,
      sourcePriceConflict: distinctPrices.size > 1,
    };
    canonicalEntries.push(entry);
    for (const d of sorted) {
      entryById.set(d.id, entry);
      canonicalIdByUpper.set(d.id.toUpperCase(), canonical.id);
    }
  }

  // Step 2: Group canonical products by (restaurant_id, exact name) to label ONLY genuine variants
  // (spice_level, veg_type, jain_friendly, allergens). NEVER include prep_minutes, rating, price, or #ID!
  const byRestName = new Map<string, CanonicalEntry[]>();
  const restaurantStats = new Map<
    string,
    { dish_count: number; veg_dish_count: number; jain_dish_count: number; min_price: number; max_price: number }
  >();

  for (const e of canonicalEntries) {
    const r = e.canonical;
    const rnKey = `${r.restaurant_id}::${r.name.trim().toLowerCase()}`;
    const list = byRestName.get(rnKey) ?? [];
    list.push(e);
    byRestName.set(rnKey, list);

    const prev = restaurantStats.get(r.restaurant_id) ?? {
      dish_count: 0,
      veg_dish_count: 0,
      jain_dish_count: 0,
      min_price: Infinity,
      max_price: 0,
    };
    prev.dish_count += 1;
    if (r.veg_type === 'veg') {
      prev.veg_dish_count += 1;
      if (Number(r.jain_friendly) === 1) prev.jain_dish_count += 1;
    }
    const p = Number(r.price);
    if (p < prev.min_price) prev.min_price = p;
    if (p > prev.max_price) prev.max_price = p;
    restaurantStats.set(r.restaurant_id, prev);
  }

  for (const st of restaurantStats.values()) {
    if (!Number.isFinite(st.min_price)) st.min_price = 0;
  }

  const metaById = new Map<string, DishVariantMeta>();
  for (const entries of byRestName.values()) {
    if (entries.length === 1) {
      const e = entries[0];
      const meta: DishVariantMeta = {
        variant_id: e.canonical.id,
        canonical_dish_id: e.canonical.id,
        duplicate_dish_ids: e.duplicateIds,
        source_price_conflict: e.sourcePriceConflict,
        canonical_price: Number(e.canonical.price),
        canonical_prep_minutes: Number(e.canonical.prep_minutes),
        canonical_rating: Number(e.canonical.rating),
        is_variant: false,
        variant_label: null,
        display_name: e.canonical.name,
      };
      for (const id of e.duplicateIds) metaById.set(id, meta);
      continue;
    }

    const distinctDiet = new Set(entries.map((e) => e.canonical.veg_type));
    const distinctJain = new Set(entries.map((e) => (e.canonical.jain_friendly ? '1' : '0')));
    const distinctSpice = new Set(
      entries.map((e) => (e.canonical.spice_level == null ? 'unknown' : String(e.canonical.spice_level)))
    );

    for (const e of entries) {
      const c = e.canonical;
      const parts: string[] = [];
      if (distinctDiet.size > 1) {
        parts.push(c.veg_type === 'veg' ? 'Veg' : c.veg_type === 'egg' ? 'Egg' : 'Non-Veg');
      }
      if (distinctJain.size > 1) {
        parts.push(c.jain_friendly ? 'Jain' : 'Regular');
      }
      if (distinctSpice.size > 1) {
        parts.push(
          c.spice_level == null ? 'Spice N/A' : (SPICE_VARIANT_NAMES[c.spice_level] ?? `Spice ${c.spice_level}`)
        );
      }
      const variantLabel = parts.length > 0 ? parts.join(' · ') : null;
      const meta: DishVariantMeta = {
        variant_id: c.id,
        canonical_dish_id: c.id,
        duplicate_dish_ids: e.duplicateIds,
        source_price_conflict: e.sourcePriceConflict,
        canonical_price: Number(c.price),
        canonical_prep_minutes: Number(c.prep_minutes),
        canonical_rating: Number(c.rating),
        is_variant: Boolean(variantLabel),
        variant_label: variantLabel,
        display_name: variantLabel ? `${c.name} — ${variantLabel}` : c.name,
      };
      for (const id of e.duplicateIds) metaById.set(id, meta);
    }
  }

  cachedCatalogIndex = { count: countRow.c, metaById, canonicalIdByUpper, restaurantStats };
  return cachedCatalogIndex;
}

export function resolveCanonicalDishId(dishId: string): string {
  const trimmed = dishId.trim();
  const idx = getCatalogIdentityIndex();
  return idx.canonicalIdByUpper.get(trimmed.toUpperCase()) ?? trimmed;
}

export function getDishVariantMeta(dishId: string, fallbackName: string): DishVariantMeta {
  const found = getCatalogIdentityIndex().metaById.get(dishId);
  if (found) return found;
  return {
    variant_id: dishId,
    canonical_dish_id: dishId,
    duplicate_dish_ids: [dishId],
    source_price_conflict: false,
    canonical_price: 0,
    canonical_prep_minutes: 0,
    canonical_rating: 0,
    is_variant: false,
    variant_label: null,
    display_name: fallbackName,
  };
}

function dedupeDishesByCanonical(dishes: DishDTO[]): DishDTO[] {
  const seen = new Set<string>();
  const unique: DishDTO[] = [];
  for (const d of dishes) {
    const cid = d.canonical_dish_id ?? d.id;
    if (seen.has(cid)) continue;
    seen.add(cid);
    unique.push(d);
  }
  return unique;
}

function isLegacySyntheticVariantLabel(label: string | null | undefined): boolean {
  if (!label) return false;
  return /\b\d+m prep\b|\d\.\d★|#D\d{4}/i.test(label);
}

function rowToDishDTO(
  row: Record<string, unknown>,
  user?: UserProfile | null,
  coordsOverride?: { lat: number; lng: number }
): DishDTO {
  const allergensRaw = row.allergens_json == null ? null : (JSON.parse(String(row.allergens_json)) as string[]);
  const unknownAllergens = allergensRaw === null;
  const vegType = String(row.veg_type) as 'veg' | 'egg' | 'nonveg';
  const jainFriendly = Number(row.jain_friendly) === 1;
  const restOpen = row.restaurant_is_open === undefined ? true : Number(row.restaurant_is_open) === 1;
  const rawDishId = String(row.id);
  const rawName = String(row.name);
  const meta = getDishVariantMeta(rawDishId, rawName);
  const canonicalId = meta.canonical_dish_id || rawDishId;
  const authoritativePrice = meta.canonical_price > 0 ? meta.canonical_price : Number(row.price);
  const authoritativePrep = meta.canonical_prep_minutes > 0 ? meta.canonical_prep_minutes : Number(row.prep_minutes);
  const authoritativeRating = meta.canonical_rating > 0 ? meta.canonical_rating : Number(row.rating);

  const dto: DishDTO = {
    id: canonicalId,
    canonical_dish_id: canonicalId,
    ...(meta.duplicate_dish_ids.length > 1
      ? { duplicate_dish_ids: meta.duplicate_dish_ids, source_price_conflict: meta.source_price_conflict }
      : {}),
    variant_id: meta.variant_id,
    variant_label: meta.variant_label,
    display_name: meta.display_name,
    is_variant: meta.is_variant,
    restaurant_id: String(row.restaurant_id),
    name: rawName,
    veg_type: vegType,
    jain_friendly: jainFriendly,
    spice_level: row.spice_level == null ? null : Number(row.spice_level),
    allergens: allergensRaw,
    allergen_info_unknown: unknownAllergens,
    price: authoritativePrice,
    prep_minutes: authoritativePrep,
    rating: authoritativeRating,
  };

  if (row.restaurant_name !== undefined) dto.restaurant_name = String(row.restaurant_name);
  if (row.restaurant_city !== undefined) dto.restaurant_city = String(row.restaurant_city);
  if (row.restaurant_cuisine !== undefined) dto.restaurant_cuisine = String(row.restaurant_cuisine);
  if (row.restaurant_rating !== undefined) dto.restaurant_rating = Number(row.restaurant_rating);
  if (row.restaurant_is_open !== undefined) dto.restaurant_is_open = restOpen;
  if (row.restaurant_open_hours !== undefined) dto.restaurant_open_hours = String(row.restaurant_open_hours);

  if (row.restaurant_lat !== undefined && row.restaurant_lng !== undefined) {
    const coords = coordsOverride ?? getLocationCoords(dto.restaurant_city, user);
    const est = estimateDelivery(dto.prep_minutes, Number(row.restaurant_lat), Number(row.restaurant_lng), coords.lat, coords.lng);
    dto.eta_minutes = est.eta_minutes;
    dto.distance_km = est.distance_km;
    dto.delivery_fee = est.delivery_fee;
  }

  if (user) {
    dto.safety = evaluateDishSafety(
      { veg_type: vegType, jain_friendly: jainFriendly, allergens: allergensRaw, allergen_info_unknown: unknownAllergens },
      restOpen,
      { diet: user.diet, allergens: user.allergens }
    );
  }

  return dto;
}

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  min_rating?: number;
  max_price_band?: number;
  veg_only?: boolean;
  jain_only?: boolean;
  open_only?: boolean;
  max_eta_minutes?: number;
  sort?: 'rating' | 'eta' | 'price_asc' | 'price_desc';
  exclude_restaurant_ids?: string[];
  limit?: number;
}

export function searchRestaurants(
  params: SearchRestaurantsParams = {},
  user?: UserProfile | null
): RestaurantDTO[] {
  const db = getDb();
  const where: string[] = [];
  const bind: Array<string | number> = [];

  if (params.city && params.city.toLowerCase() !== 'all') {
    where.push('LOWER(r.city) = LOWER(?)');
    bind.push(normalizeCity(params.city));
  }
  if (params.cuisine && params.cuisine.toLowerCase() !== 'all') {
    where.push('LOWER(r.cuisine) = LOWER(?)');
    bind.push(params.cuisine.trim());
  }
  if (params.min_rating !== undefined) {
    where.push('r.rating >= ?');
    bind.push(Number(params.min_rating));
  }
  if (params.max_price_band !== undefined) {
    where.push('r.price_band <= ?');
    bind.push(Number(params.max_price_band));
  }
  if (params.open_only) {
    where.push('r.is_open = 1');
  }
  if (params.exclude_restaurant_ids && params.exclude_restaurant_ids.length > 0) {
    const cleanIds = params.exclude_restaurant_ids.map((id) => id.trim().toUpperCase()).filter(Boolean);
    if (cleanIds.length > 0) {
      where.push(`UPPER(r.id) NOT IN (${cleanIds.map(() => '?').join(', ')})`);
      bind.push(...cleanIds);
    }
  }
  if (params.query && params.query.trim()) {
    const categoryClause = buildDishQuerySqlClause(params.query);
    if (categoryClause?.isCategory) {
      // For food category queries (e.g. dessert, sweet, starter, drink), NEVER match restaurant names
      // (prevents e.g. 'Sweet Express 40' [Seafood] from appearing as a dessert restaurant!).
      where.push(`EXISTS (SELECT 1 FROM dishes d2 WHERE d2.restaurant_id = r.id AND ${categoryClause.clause.replace(/\bd\./g, 'd2.')})`);
      bind.push(...categoryClause.params);
    } else {
      const q = `%${params.query.trim().toLowerCase()}%`;
      where.push(`(
        LOWER(r.name) LIKE ? OR
        LOWER(r.cuisine) LIKE ? OR
        LOWER(r.city) LIKE ? OR
        EXISTS (SELECT 1 FROM dishes d2 WHERE d2.restaurant_id = r.id AND LOWER(d2.name) LIKE ?)
      )`);
      bind.push(q, q, q, q);
    }
  }

  const sql = `
    SELECT
      r.*,
      COUNT(d.id) AS dish_count,
      SUM(CASE WHEN d.veg_type = 'veg' THEN 1 ELSE 0 END) AS veg_dish_count,
      SUM(CASE WHEN d.veg_type = 'veg' AND d.jain_friendly = 1 THEN 1 ELSE 0 END) AS jain_dish_count,
      COALESCE(AVG(d.prep_minutes), 18) AS avg_prep_minutes,
      COALESCE(MIN(d.price), 0) AS min_price,
      COALESCE(MAX(d.price), 0) AS max_price
    FROM restaurants r
    LEFT JOIN dishes d ON d.restaurant_id = r.id
    ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY r.id
  `;

  const rows = db.prepare(sql).all(...bind) as Record<string, unknown>[];
  const coords = getLocationCoords(params.city, user);

  let results = rows.map((row) => rowToRestaurantDTO(row, coords));

  if (params.veg_only) {
    results = results.filter((r) => r.veg_dish_count > 0);
  }
  if (params.jain_only) {
    results = results.filter((r) => r.jain_dish_count > 0);
  }
  if (params.max_eta_minutes !== undefined) {
    results = results.filter((r) => r.eta_minutes <= Number(params.max_eta_minutes));
  }

  const sort = params.sort ?? 'rating';
  results.sort((a, b) => {
    if (sort === 'eta') return a.eta_minutes - b.eta_minutes || b.rating - a.rating;
    if (sort === 'price_asc') return a.price_band - b.price_band || b.rating - a.rating;
    if (sort === 'price_desc') return b.price_band - a.price_band || b.rating - a.rating;
    return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
  });

  const limit = Math.max(1, Math.min(120, Number(params.limit ?? 30)));
  return results.slice(0, limit);
}

export function getRestaurantById(restaurantId: string, user?: UserProfile | null): RestaurantDTO {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        r.*,
        COUNT(d.id) AS dish_count,
        SUM(CASE WHEN d.veg_type = 'veg' THEN 1 ELSE 0 END) AS veg_dish_count,
        SUM(CASE WHEN d.veg_type = 'veg' AND d.jain_friendly = 1 THEN 1 ELSE 0 END) AS jain_dish_count,
        COALESCE(AVG(d.prep_minutes), 18) AS avg_prep_minutes,
        COALESCE(MIN(d.price), 0) AS min_price,
        COALESCE(MAX(d.price), 0) AS max_price
      FROM restaurants r
      LEFT JOIN dishes d ON d.restaurant_id = r.id
      WHERE UPPER(r.id) = UPPER(?)
      GROUP BY r.id`
    )
    .get(restaurantId.trim()) as Record<string, unknown> | undefined;

  if (!row) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant '${restaurantId}' not found.`, 404);
  }
  const coords = getLocationCoords(String(row.city), user);
  return rowToRestaurantDTO(row, coords);
}

export interface GetMenuFilters {
  query?: string;
  diet?: string;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  safe_only?: boolean;
}

export function getMenu(
  restaurantId: string,
  filters: GetMenuFilters = {},
  user?: UserProfile | null
): { restaurant: RestaurantDTO; dishes: DishDTO[]; total_dishes: number } {
  const db = getDb();
  const restaurant = getRestaurantById(restaurantId, user);
  const rows = db
    .prepare(
      `SELECT d.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.cuisine AS restaurant_cuisine,
              r.rating AS restaurant_rating,
              r.is_open AS restaurant_is_open,
              r.open_hours AS restaurant_open_hours,
              r.lat AS restaurant_lat,
              r.lng AS restaurant_lng
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.id = ?
       ORDER BY d.rating DESC, d.price ASC`
    )
    .all(restaurant.id) as Record<string, unknown>[];

  const coords = getLocationCoords(restaurant.city, user);
  const allCanonicalDishes = dedupeDishesByCanonical(
    rows
      .map((row) => rowToDishDTO(row, user, coords))
      .sort((a, b) => b.rating - a.rating || a.price - b.price || a.id.localeCompare(b.id))
  );
  let dishes = allCanonicalDishes;

  if (filters.query && filters.query.trim()) {
    const q = filters.query.trim().toLowerCase();
    dishes = dishes.filter((d) => d.name.toLowerCase().includes(q));
  }
  if (filters.diet) {
    const dt = normalizeDiet(filters.diet);
    dishes = dishes.filter((d) => checkDietCompatibility(d, dt));
  }
  if (filters.jain_only) {
    dishes = dishes.filter((d) => d.veg_type === 'veg' && d.jain_friendly);
  }
  if (filters.max_price !== undefined) {
    dishes = dishes.filter((d) => d.price <= Number(filters.max_price));
  }
  if (filters.min_spice !== undefined) {
    dishes = dishes.filter((d) => d.spice_level !== null && d.spice_level >= Number(filters.min_spice));
  }
  if (filters.max_spice !== undefined) {
    dishes = dishes.filter((d) => d.spice_level !== null && d.spice_level <= Number(filters.max_spice));
  }
  if (filters.exclude_allergens && filters.exclude_allergens.length > 0) {
    const excluded = normalizeAllergens(filters.exclude_allergens);
    dishes = dishes.filter(
      (d) => !d.allergen_info_unknown && !(d.allergens ?? []).some((a) => excluded.includes(normalizeAllergens([a])[0]))
    );
  }
  if (filters.safe_only && user) {
    const hasAllergens = user.allergens.length > 0;
    dishes = dishes.filter(
      (d) => d.safety?.diet_ok && d.safety?.allergen_ok && (!hasAllergens || !d.allergen_info_unknown)
    );
  }

  return {
    restaurant: { ...restaurant, dish_count: allCanonicalDishes.length },
    dishes,
    total_dishes: allCanonicalDishes.length,
  };
}

export interface SearchDishesParams {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: string;
  jain_only?: boolean;
  exclude_allergens?: string[];
  max_price?: number;
  min_price?: number;
  min_spice?: number;
  max_spice?: number;
  max_prep_minutes?: number;
  max_eta_minutes?: number;
  open_only?: boolean;
  safe_for_user?: boolean;
  exclude_restaurant_ids?: string[];
  sort?: 'rating' | 'price_asc' | 'price_desc' | 'eta' | 'spice_desc';
  limit?: number;
}

const DISH_STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'for', 'to', 'in', 'my', 'me', 'please', 'order', 'some',
  'dish', 'dishes', 'food', 'office', 'home', 'delivery', 'deliver', 'instead',
  'add', 'one', 'another', 'different', 'other', 'restaurant', 'from', 'with', 'item', 'items',
  'low', 'price', 'priced', 'cheap', 'cheapest', 'affordable', 'budget', 'lowest', 'best', 'good', 'tasty', 'nice',
]);
const CUISINE_NAMES_LOWER = new Set(CUISINES.map((c) => c.toLowerCase()));

// Honest category mapping against actual dataset dish names/cuisines (never fabricates menu items)
const DESSERT_CATEGORY_TOKENS = new Set(['dessert', 'desserts', 'sweet', 'sweets', 'mithai', 'meetha', 'sweetdish']);
const DESSERT_DISH_PATTERNS = ['%gulab jamun%', '%rasmalai%', '%chocolate brownie%', '%fruit custard%', '%peanut chikki%'];
const STARTER_CATEGORY_TOKENS = new Set(['starter', 'starters', 'appetizer', 'appetizers', 'snack', 'snacks', 'chaat']);
const STARTER_DISH_PATTERNS = [
  '%pani puri%', '%bhel puri%', '%vada pav%', '%dabeli%', '%pav bhaji%',
  '%medu vada%', '%chilli paneer%', '%veg manchurian%', '%sprouts chaat%',
  '%chicken kathi roll%', '%fish fry%',
];
const DRINK_CATEGORY_TOKENS = new Set([
  'drink', 'drinks', 'beverage', 'beverages', 'juice', 'shake', 'shakes', 'smoothie',
  'lassi', 'chai', 'tea', 'coffee', 'cola', 'soda', 'mocktail', 'cooler', 'buttermilk', 'chaas',
]);

function singularizeDishToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('s') && !token.endsWith('ss') && token !== 'noodles' && token !== 'momos' && token !== 'fries' && token !== 'chole') {
    return token.slice(0, -1);
  }
  return token;
}

function buildDishQuerySqlClause(rawQuery: string): { clause: string; params: string[]; phrase: string; isCategory?: boolean; categoryName?: string } | null {
  const cleaned = rawQuery.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const rawTokens = cleaned.split(' ').filter((t) => t.length > 0 && !DISH_STOP_WORDS.has(t));
  const tokens = rawTokens.length > 0 ? rawTokens : cleaned.split(' ');
  const singleOrAllDessert = tokens.length > 0 && tokens.every((t) => DESSERT_CATEGORY_TOKENS.has(t));
  const singleOrAllStarter = tokens.length > 0 && tokens.every((t) => STARTER_CATEGORY_TOKENS.has(t));
  const singleOrAllDrink = tokens.length > 0 && tokens.every((t) => DRINK_CATEGORY_TOKENS.has(t));

  if (singleOrAllDessert) {
    const dishOr = DESSERT_DISH_PATTERNS.map(() => 'LOWER(d.name) LIKE ?').join(' OR ');
    return {
      clause: `(LOWER(r.cuisine) = 'desserts' OR ${dishOr})`,
      params: [...DESSERT_DISH_PATTERNS],
      phrase: 'dessert',
      isCategory: true,
      categoryName: 'desserts',
    };
  }
  if (singleOrAllStarter) {
    const dishOr = STARTER_DISH_PATTERNS.map(() => 'LOWER(d.name) LIKE ?').join(' OR ');
    return {
      clause: `(${dishOr})`,
      params: [...STARTER_DISH_PATTERNS],
      phrase: 'starter',
      isCategory: true,
      categoryName: 'starters',
    };
  }
  if (singleOrAllDrink) {
    // Require exact beverage dish names so we NEVER return unrelated dishes for drink requests
    const drinkPatterns = ['%juice%', '%lassi%', '%shake%', '%chai%', '%coffee%', '%tea%', '%soda%', '%cola%', '%beverage%', '%drink%'];
    return {
      clause: `(${drinkPatterns.map(() => 'LOWER(d.name) LIKE ?').join(' OR ')})`,
      params: drinkPatterns,
      phrase: 'drink',
      isCategory: true,
      categoryName: 'drinks',
    };
  }

  // Match exact official cuisine category if the query is purely a cuisine name (never match r.name!)
  if (CUISINE_NAMES_LOWER.has(cleaned)) {
    const exactToken = `%${cleaned}%`;
    return {
      clause: '(LOWER(d.name) LIKE ? OR LOWER(r.cuisine) = ?)',
      params: [exactToken, cleaned],
      phrase: cleaned,
      isCategory: true,
      categoryName: cleaned,
    };
  }

  // Tokenize dish query and require EVERY meaningful token to match LOWER(d.name)
  const parts: string[] = [];
  const params: string[] = [];

  for (const t of tokens) {
    const sing = singularizeDishToken(t);
    if (sing !== t) {
      parts.push('(LOWER(d.name) LIKE ? OR LOWER(d.name) LIKE ?)');
      params.push(`%${t}%`, `%${sing}%`);
    } else {
      parts.push('LOWER(d.name) LIKE ?');
      params.push(`%${t}%`);
    }
  }

  return {
    clause: `(${parts.join(' AND ')})`,
    params,
    phrase: tokens.map(singularizeDishToken).join(' '),
  };
}

export interface DishSearchDiagnostics {
  matching_in_city_without_diet_or_allergen: number;
  jain_friendly_in_city: number;
  sample_allergens_in_city: string[];
  other_cities_available: Array<{ city: string; count: number; restaurant_count: number }>;
  closed_restaurant_matches_in_city: number;
  city_cuisines_available: string[];
  misleading_name_restaurants: Array<{ id: string; name: string; actual_cuisine: string }>;
}

export function getDishSearchDiagnostics(
  params: SearchDishesParams,
  user?: UserProfile | null
): DishSearchDiagnostics {
  const db = getDb();
  const city = params.city && params.city.toLowerCase() !== 'all' ? normalizeCity(params.city) : user?.city ?? 'Bengaluru';
  const cityCuisineRows = db
    .prepare('SELECT DISTINCT cuisine FROM restaurants WHERE LOWER(city) = LOWER(?) AND is_open = 1 ORDER BY cuisine ASC')
    .all(city) as Array<{ cuisine: string }>;
  const cityCuisinesAvailable = cityCuisineRows.map((c) => c.cuisine);

  const qClause = params.query && params.query.trim() ? buildDishQuerySqlClause(params.query) : null;
  if (!qClause) {
    return {
      matching_in_city_without_diet_or_allergen: 0,
      jain_friendly_in_city: 0,
      sample_allergens_in_city: [],
      other_cities_available: [],
      closed_restaurant_matches_in_city: 0,
      city_cuisines_available: cityCuisinesAvailable,
      misleading_name_restaurants: [],
    };
  }

  // Reuse city resolved above

  const cityRows = db
    .prepare(
      `SELECT d.veg_type, d.jain_friendly, d.allergens_json, r.is_open
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE LOWER(r.city) = LOWER(?) AND ${qClause.clause}`
    )
    .all(city, ...qClause.params) as Array<{
    veg_type: string;
    jain_friendly: number;
    allergens_json: string | null;
    is_open: number;
  }>;

  const openCityRows = cityRows.filter((r) => Number(r.is_open) === 1);
  const closedCount = cityRows.length - openCityRows.length;
  const jainCount = openCityRows.filter((r) => r.veg_type === 'veg' && Number(r.jain_friendly) === 1).length;
  const allergenSet = new Set<string>();
  for (const r of openCityRows) {
    if (r.allergens_json) {
      try {
        for (const a of JSON.parse(r.allergens_json) as string[]) allergenSet.add(a);
      } catch {
        // ignore malformed json
      }
    }
  }

  // Check other cities where this exact dish exists in open restaurants (filtered safely by effective diet/allergens)
  const effectiveDiet = params.diet
    ? normalizeDietOptional(params.diet)
    : params.safe_for_user && user?.diet
      ? user.diet
      : null;
  const excludedAllergens = new Set<string>(normalizeAllergens(params.exclude_allergens ?? []));
  if (params.safe_for_user && user) {
    for (const a of user.allergens) excludedAllergens.add(a);
  }

  const otherRows = db
    .prepare(
      `SELECT r.city, r.id AS restaurant_id, d.veg_type, d.jain_friendly, d.allergens_json
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE LOWER(r.city) != LOWER(?) AND r.is_open = 1 AND ${qClause.clause}`
    )
    .all(city, ...qClause.params) as Array<{
    city: string;
    restaurant_id: string;
    veg_type: string;
    jain_friendly: number;
    allergens_json: string | null;
  }>;

  const cityMap = new Map<string, { count: number; restaurants: Set<string> }>();
  for (const row of otherRows) {
    if (effectiveDiet && !checkDietCompatibility({ veg_type: row.veg_type, jain_friendly: Number(row.jain_friendly) === 1 }, effectiveDiet)) {
      continue;
    }
    if (params.jain_only && !(row.veg_type === 'veg' && Number(row.jain_friendly) === 1)) {
      continue;
    }
    if (excludedAllergens.size > 0) {
      if (row.allergens_json == null) continue;
      const dishAll = normalizeAllergens(JSON.parse(row.allergens_json) as string[]);
      if (dishAll.some((a) => excludedAllergens.has(a))) continue;
    }
    const entry = cityMap.get(row.city) ?? { count: 0, restaurants: new Set<string>() };
    entry.count++;
    entry.restaurants.add(row.restaurant_id);
    cityMap.set(row.city, entry);
  }

  const otherCities = Array.from(cityMap.entries())
    .map(([c, info]) => ({ city: c, count: info.count, restaurant_count: info.restaurants.size }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));

  // Spot restaurants whose name suggests this category (e.g. 'Sweet Express 40') but actually serve another cuisine
  const misleadingNameRestaurants: Array<{ id: string; name: string; actual_cuisine: string }> = [];
  if (qClause.categoryName === 'desserts' && openCityRows.length === 0) {
    const mRows = db
      .prepare(
        `SELECT id, name, cuisine FROM restaurants
         WHERE LOWER(city) = LOWER(?) AND (LOWER(name) LIKE '%sweet%' OR LOWER(name) LIKE '%dessert%' OR LOWER(name) LIKE '%bakery%')
           AND LOWER(cuisine) != 'desserts'`
      )
      .all(city) as Array<{ id: string; name: string; cuisine: string }>;
    for (const r of mRows) {
      misleadingNameRestaurants.push({ id: r.id, name: r.name, actual_cuisine: r.cuisine });
    }
  }

  return {
    matching_in_city_without_diet_or_allergen: openCityRows.length,
    jain_friendly_in_city: jainCount,
    sample_allergens_in_city: Array.from(allergenSet).sort(),
    other_cities_available: otherCities,
    closed_restaurant_matches_in_city: closedCount,
    city_cuisines_available: cityCuisinesAvailable,
    misleading_name_restaurants: misleadingNameRestaurants,
  };
}

export function searchDishes(params: SearchDishesParams = {}, user?: UserProfile | null): DishDTO[] {
  const db = getDb();
  const where: string[] = [];
  const bind: Array<string | number> = [];

  if (params.city && params.city.toLowerCase() !== 'all') {
    where.push('LOWER(r.city) = LOWER(?)');
    bind.push(normalizeCity(params.city));
  }
  if (params.cuisine && params.cuisine.toLowerCase() !== 'all') {
    where.push('LOWER(r.cuisine) = LOWER(?)');
    bind.push(params.cuisine.trim());
  }
  if (params.open_only) {
    where.push('r.is_open = 1');
  }
  if (params.max_price !== undefined) {
    where.push('d.price <= ?');
    bind.push(Number(params.max_price));
  }
  if (params.min_price !== undefined) {
    where.push('d.price >= ?');
    bind.push(Number(params.min_price));
  }
  if (params.min_spice !== undefined) {
    where.push('d.spice_level IS NOT NULL AND d.spice_level >= ?');
    bind.push(Number(params.min_spice));
  }
  if (params.max_spice !== undefined) {
    where.push('d.spice_level IS NOT NULL AND d.spice_level <= ?');
    bind.push(Number(params.max_spice));
  }
  if (params.max_prep_minutes !== undefined) {
    where.push('d.prep_minutes <= ?');
    bind.push(Number(params.max_prep_minutes));
  }
  if (params.jain_only) {
    where.push("d.veg_type = 'veg' AND d.jain_friendly = 1");
  }
  if (params.exclude_restaurant_ids && params.exclude_restaurant_ids.length > 0) {
    const cleanIds = params.exclude_restaurant_ids.map((id) => id.trim().toUpperCase()).filter(Boolean);
    if (cleanIds.length > 0) {
      where.push(`UPPER(r.id) NOT IN (${cleanIds.map(() => '?').join(', ')})`);
      bind.push(...cleanIds);
    }
  }
  let phraseForRanking = '';
  if (params.query && params.query.trim()) {
    const qClause = buildDishQuerySqlClause(params.query);
    if (qClause) {
      // Strictly match dish name tokens or exact category/cuisine taxonomy, NEVER restaurant name!
      where.push(qClause.clause);
      bind.push(...qClause.params);
      phraseForRanking = qClause.isCategory ? '' : qClause.phrase;
    }
  }

  const sql = `
    SELECT d.*,
           r.name AS restaurant_name,
           r.city AS restaurant_city,
           r.cuisine AS restaurant_cuisine,
           r.rating AS restaurant_rating,
           r.is_open AS restaurant_is_open,
           r.open_hours AS restaurant_open_hours,
           r.lat AS restaurant_lat,
           r.lng AS restaurant_lng
    FROM dishes d
    JOIN restaurants r ON r.id = d.restaurant_id
    ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
  `;

  const rows = db.prepare(sql).all(...bind) as Record<string, unknown>[];
  const coords = getLocationCoords(params.city, user);
  let results = dedupeDishesByCanonical(rows.map((row) => rowToDishDTO(row, user, coords)));

  const effectiveDiet = params.diet
    ? normalizeDietOptional(params.diet)
    : params.safe_for_user && user?.diet
      ? user.diet
      : null;
  if (effectiveDiet) {
    results = results.filter((d) => checkDietCompatibility(d, effectiveDiet));
  }

  const excludedAllergens = new Set<string>(normalizeAllergens(params.exclude_allergens ?? []));
  if (params.safe_for_user && user) {
    for (const a of user.allergens) excludedAllergens.add(a);
  }
  if (excludedAllergens.size > 0) {
    results = results.filter((d) => {
      if (d.allergen_info_unknown) return false;
      const dishAll = normalizeAllergens(d.allergens ?? []);
      return !dishAll.some((a) => excludedAllergens.has(a));
    });
  }

  if (params.max_eta_minutes !== undefined) {
    results = results.filter((d) => (d.eta_minutes ?? 999) <= Number(params.max_eta_minutes));
  }

  const sort = params.sort ?? 'rating';
  results.sort((a, b) => {
    if (phraseForRanking) {
      const aExact = a.name.toLowerCase() === phraseForRanking ? 2 : a.name.toLowerCase().includes(phraseForRanking) ? 1 : 0;
      const bExact = b.name.toLowerCase() === phraseForRanking ? 2 : b.name.toLowerCase().includes(phraseForRanking) ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
    }
    if (sort === 'price_asc') return a.price - b.price || b.rating - a.rating;
    if (sort === 'price_desc') return b.price - a.price || b.rating - a.rating;
    if (sort === 'eta') return (a.eta_minutes ?? 99) - (b.eta_minutes ?? 99) || b.rating - a.rating;
    if (sort === 'spice_desc') return (b.spice_level ?? 0) - (a.spice_level ?? 0) || b.rating - a.rating;
    return b.rating - a.rating || a.price - b.price;
  });

  const limit = Math.max(1, Math.min(100, Number(params.limit ?? 30)));
  return results.slice(0, limit);
}

export interface RankedDishCandidate {
  dish: DishDTO;
  score: number;
  estimated_totals: ReturnType<typeof calculateTotals>;
  deliverable: boolean;
  exact_match_level: 'exact' | 'phrase' | 'token' | 'browse';
  budget_ok: boolean;
  decision_reason: string;
}

export interface DecisionResult {
  decision: 'auto_select' | 'clarify_ambiguous' | 'budget_exceeded' | 'unavailable';
  best: RankedDishCandidate | null;
  top_candidates: RankedDishCandidate[];
  reason: string;
  diagnostics?: ReturnType<typeof getDishSearchDiagnostics>;
  min_possible_total?: number;
}

export function decideBestDishCandidates(
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: string;
    jain_only?: boolean;
    exclude_allergens?: string[];
    quantity?: number;
    budget?: number;
    min_spice?: number;
    max_spice?: number;
    max_eta_minutes?: number;
    exclude_restaurant_ids?: string[];
    prefer?: 'balanced' | 'fastest' | 'cheapest' | 'highest_rated';
  },
  user: UserProfile
): DecisionResult {
  const qty = Math.max(1, Math.min(50, Math.floor(Number(params.quantity ?? 1))));
  const targetBudget =
    params.budget !== undefined && Number.isFinite(Number(params.budget))
      ? Number(params.budget)
      : user.budget !== null
        ? user.budget
        : undefined;
  const prefer = params.prefer ?? 'balanced';
  const qClauseInfo = params.query ? buildDishQuerySqlClause(params.query) : null;
  const searchParams: SearchDishesParams = {
    query: params.query,
    city: params.city ?? user.city,
    cuisine: params.cuisine,
    diet: params.diet,
    jain_only: params.jain_only,
    exclude_allergens: params.exclude_allergens,
    exclude_restaurant_ids: params.exclude_restaurant_ids,
    min_spice: params.min_spice,
    max_spice: params.max_spice,
    max_eta_minutes: params.max_eta_minutes,
    open_only: true,
    safe_for_user: true,
    sort: prefer === 'cheapest' ? 'price_asc' : prefer === 'fastest' ? 'eta' : 'rating',
    limit: 120,
  };

  const candidates = searchDishes(searchParams, user);
  if (candidates.length === 0) {
    return {
      decision: 'unavailable',
      best: null,
      top_candidates: [],
      reason: params.query
        ? `No open, deliverable, safe match for '${params.query}' in ${searchParams.city}.`
        : `No open, safe dishes matched the current constraints in ${searchParams.city}.`,
      diagnostics: params.query ? getDishSearchDiagnostics(searchParams, user) : undefined,
    };
  }

  const normalizedQuery = (params.query ?? '').trim().toLowerCase();
  const queryTokens = normalizedQuery.split(/\s+/).filter((t) => t.length > 1);

  // Score every candidate on the 7 explicit criteria
  const scored: RankedDishCandidate[] = candidates.map((d) => {
    const nameLow = d.name.toLowerCase();
    // 1. Exact dish match (0 - 35 pts)
    let exactMatchLevel: RankedDishCandidate['exact_match_level'] = 'browse';
    let matchScore = 15;
    if (qClauseInfo?.isCategory) {
      exactMatchLevel = 'exact';
      matchScore = 35;
    } else if (normalizedQuery) {
      if (nameLow === normalizedQuery) {
        exactMatchLevel = 'exact';
        matchScore = 35;
      } else if (nameLow.includes(normalizedQuery)) {
        exactMatchLevel = 'phrase';
        matchScore = 28;
      } else {
        const hits = queryTokens.filter((t) => nameLow.includes(t)).length;
        exactMatchLevel = 'token';
        matchScore = queryTokens.length > 0 ? Math.round((hits / queryTokens.length) * 20) : 10;
      }
    }

    // 2. Diet & allergen compatibility (already hard-filtered via safe_for_user: true)
    const safetyBonus = d.safety?.safe !== false ? 15 : 0;

    // 3. Delivery availability
    const distanceKm = d.distance_km ?? 3;
    const deliverable = (d.restaurant_is_open !== false) && distanceKm <= MAX_DELIVERY_RADIUS_KM;
    const deliveryBonus = deliverable ? 10 : -50;

    // 4. Total cost vs budget (includes packaging, delivery fee & 5% GST)
    const totals = calculateTotals(d.price * qty, d.delivery_fee ?? 29);
    const budgetOk = targetBudget === undefined || totals.total <= targetBudget;
    const budgetScore =
      targetBudget === undefined
        ? 8
        : budgetOk
          ? 12
          : -Math.min(40, Math.round(((totals.total - targetBudget) / Math.max(targetBudget, 1)) * 40));

    // 5. Restaurant & dish rating (0 - 15 pts)
    const restRating = d.restaurant_rating ?? d.rating;
    const ratingWeight = prefer === 'highest_rated' ? 1.5 : 1.0;
    const ratingScore = Math.round(((restRating * 0.55 + d.rating * 0.45) / 5) * 15 * ratingWeight);

    // 6. ETA (0 - 10 pts)
    const eta = d.eta_minutes ?? 35;
    const etaWeight = prefer === 'fastest' ? 1.8 : 1.0;
    const etaScore = Math.round(Math.max(0, Math.min(10, (60 - eta) / 4)) * etaWeight);

    // 7. Value for money (0 - 10 pts)
    const valueWeight = prefer === 'cheapest' ? 2.0 : 1.0;
    const valueRaw = Math.max(0, Math.min(10, ((500 - Math.min(d.price, 500)) / 500) * 7 + (d.rating / 5) * 3));
    const valueScore = Math.round(valueRaw * valueWeight);

    const totalScore = Math.round((matchScore + safetyBonus + deliveryBonus + budgetScore + ratingScore + etaScore + valueScore) * 10) / 10;

    const reasonParts: string[] = [];
    if (exactMatchLevel === 'exact') reasonParts.push('exact dish match');
    else if (exactMatchLevel === 'phrase') reasonParts.push('strong name match');
    reasonParts.push(`${restRating.toFixed(1)}★ kitchen`);
    reasonParts.push(`${eta} min ETA`);
    reasonParts.push(`₹${totals.total} est. total for ${qty}×`);
    if (targetBudget !== undefined && budgetOk) reasonParts.push(`fits ₹${targetBudget} budget`);

    return {
      dish: d,
      score: totalScore,
      estimated_totals: totals,
      deliverable,
      exact_match_level: exactMatchLevel,
      budget_ok: budgetOk,
      decision_reason: reasonParts.join(' · '),
    };
  });

  // Sort deliverable first, then budget-fitting (when budget specified), then explicit preference mode
  scored.sort((a, b) => {
    if (a.deliverable !== b.deliverable) return a.deliverable ? -1 : 1;
    if (targetBudget !== undefined && a.budget_ok !== b.budget_ok) return a.budget_ok ? -1 : 1;
    if (prefer === 'cheapest') {
      return (
        a.dish.price - b.dish.price ||
        a.estimated_totals.total - b.estimated_totals.total ||
        b.dish.rating - a.dish.rating ||
        (a.dish.eta_minutes ?? 99) - (b.dish.eta_minutes ?? 99)
      );
    }
    if (prefer === 'fastest') {
      return (
        (a.dish.eta_minutes ?? 99) - (b.dish.eta_minutes ?? 99) ||
        b.score - a.score ||
        b.dish.rating - a.dish.rating
      );
    }
    return b.score - a.score || b.dish.rating - a.dish.rating || (a.dish.eta_minutes ?? 99) - (b.dish.eta_minutes ?? 99);
  });

  const deliverableOnes = scored.filter((s) => s.deliverable);
  if (deliverableOnes.length === 0) {
    return {
      decision: 'unavailable',
      best: null,
      top_candidates: scored.slice(0, 5),
      reason: `All matching restaurants are outside the ${MAX_DELIVERY_RADIUS_KM} km delivery radius.`,
    };
  }

  if (targetBudget !== undefined && !deliverableOnes.some((s) => s.budget_ok)) {
    const minTotal = Math.min(...deliverableOnes.map((s) => s.estimated_totals.total));
    return {
      decision: 'budget_exceeded',
      best: deliverableOnes[0],
      top_candidates: deliverableOnes.slice(0, 5),
      min_possible_total: minTotal,
      reason: `Lowest deliverable total for ${qty}× is ₹${minTotal} (including packaging, delivery, and 5% GST), which exceeds the ₹${targetBudget} budget.`,
    };
  }

  const best = deliverableOnes[0];
  return {
    decision: 'auto_select',
    best,
    top_candidates: deliverableOnes.slice(0, 5),
    reason: `Selected ${best.dish.name} from ${best.dish.restaurant_name} (${best.decision_reason}).`,
  };
}

export function getDishById(dishId: string, user?: UserProfile | null): DishDTO {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT d.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.cuisine AS restaurant_cuisine,
              r.rating AS restaurant_rating,
              r.is_open AS restaurant_is_open,
              r.open_hours AS restaurant_open_hours,
              r.lat AS restaurant_lat,
              r.lng AS restaurant_lng
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE UPPER(d.id) = UPPER(?)`
    )
    .get(dishId.trim()) as Record<string, unknown> | undefined;
  if (!row) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish '${dishId}' not found.`, 404);
  }
  return rowToDishDTO(row, user);
}

export function viewCart(user: UserProfile): CartDTO {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.quantity,
              d.id AS dish_id,
              d.restaurant_id,
              d.name,
              d.veg_type,
              d.jain_friendly,
              d.spice_level,
              d.allergens_json,
              d.price,
              d.prep_minutes,
              d.rating,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.cuisine AS restaurant_cuisine,
              r.is_open AS restaurant_is_open,
              r.open_hours AS restaurant_open_hours,
              r.rating AS restaurant_rating,
              r.lat AS restaurant_lat,
              r.lng AS restaurant_lng
       FROM cart_items c
       JOIN dishes d ON d.id = c.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE c.user_id = ?
       ORDER BY c.updated_at ASC`
    )
    .all(user.id) as Record<string, unknown>[];

  if (rows.length === 0) {
    return {
      user_id: user.id,
      restaurant: null,
      groups: [],
      restaurant_count: 0,
      is_multi_restaurant: false,
      min_eta_minutes: 0,
      max_eta_minutes: 0,
      items: [],
      item_count: 0,
      subtotal: 0,
      packaging_fee: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      budget: user.budget,
      budget_exceeded: false,
      requires_high_value_confirm: false,
      warnings: [],
    };
  }

  // Group cart rows by restaurant while preserving insertion order
  const groupedMap = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const rid = String(r.restaurant_id);
    const list = groupedMap.get(rid) ?? [];
    list.push(r);
    groupedMap.set(rid, list);
  }

  const groups: CartRestaurantGroupDTO[] = [];
  const allItems: CartItemDTO[] = [];
  const warnings: string[] = [];

  for (const [, gRows] of groupedMap.entries()) {
    const first = gRows[0];
    const maxPrep = Math.max(...gRows.map((r) => Number(r.prep_minutes)));
    const est = estimateDelivery(
      maxPrep,
      Number(first.restaurant_lat),
      Number(first.restaurant_lng),
      user.lat,
      user.lng
    );

    const mergedMap = new Map<string, CartItemDTO>();
    for (const r of gRows) {
      const qty = Number(r.quantity);
      const rawDishId = String(r.dish_id);
      const rawName = String(r.name);
      const meta = getDishVariantMeta(rawDishId, rawName);
      const canonicalId = meta.canonical_dish_id || rawDishId;
      const unitPrice = meta.canonical_price > 0 ? meta.canonical_price : Number(r.price);
      const prepMinutes = meta.canonical_prep_minutes > 0 ? meta.canonical_prep_minutes : Number(r.prep_minutes);
      const ratingVal = meta.canonical_rating > 0 ? meta.canonical_rating : Number(r.rating);
      const prev = mergedMap.get(canonicalId);
      if (prev) {
        const nextQty = Math.min(50, prev.quantity + qty);
        prev.quantity = nextQty;
        prev.line_total = Math.round(prev.unit_price * nextQty);
      } else {
        mergedMap.set(canonicalId, {
          dish_id: canonicalId,
          canonical_dish_id: canonicalId,
          variant_id: meta.variant_id,
          variant_label: meta.variant_label,
          display_name: meta.display_name,
          restaurant_id: String(r.restaurant_id),
          name: rawName,
          veg_type: String(r.veg_type) as 'veg' | 'egg' | 'nonveg',
          jain_friendly: Number(r.jain_friendly) === 1,
          spice_level: r.spice_level == null ? null : Number(r.spice_level),
          allergens: r.allergens_json == null ? null : (JSON.parse(String(r.allergens_json)) as string[]),
          unit_price: unitPrice,
          price: unitPrice,
          quantity: qty,
          line_total: Math.round(unitPrice * qty),
          prep_minutes: prepMinutes,
          rating: ratingVal,
        });
      }
    }
    const gItems: CartItemDTO[] = [...mergedMap.values()];

    const gSubtotal = gItems.reduce((sum, it) => sum + it.line_total, 0);
    const gItemCount = gItems.reduce((sum, it) => sum + it.quantity, 0);
    const gTotals = calculateTotals(gSubtotal, est.delivery_fee);
    const gWarnings: string[] = [];

    if (Number(first.restaurant_is_open) !== 1) {
      const msg = `${String(first.restaurant_name)} is currently closed and cannot accept orders.`;
      gWarnings.push(msg);
      warnings.push(msg);
    }

    groups.push({
      restaurant: {
        id: String(first.restaurant_id),
        name: String(first.restaurant_name),
        city: String(first.restaurant_city),
        cuisine: String(first.restaurant_cuisine),
        is_open: Number(first.restaurant_is_open) === 1,
        open_hours: String(first.restaurant_open_hours),
        rating: Number(first.restaurant_rating),
        distance_km: est.distance_km,
        prep_minutes: est.prep_minutes,
        travel_minutes: est.travel_minutes,
        eta_minutes: est.eta_minutes,
      },
      items: gItems,
      item_count: gItemCount,
      ...gTotals,
      warnings: gWarnings,
    });
    allItems.push(...gItems);
  }

  const subtotal = groups.reduce((s, g) => s + g.subtotal, 0);
  const packagingFee = groups.reduce((s, g) => s + g.packaging_fee, 0);
  const deliveryFee = groups.reduce((s, g) => s + g.delivery_fee, 0);
  const taxes = groups.reduce((s, g) => s + g.taxes, 0);
  const total = groups.reduce((s, g) => s + g.total, 0);
  const itemCount = allItems.reduce((sum, it) => sum + it.quantity, 0);
  const etas = groups.map((g) => g.restaurant.eta_minutes);
  const minEta = Math.min(...etas);
  const maxEta = Math.max(...etas);

  const budgetExceeded = user.budget !== null && total > user.budget;
  const requiresHighValue = total > HIGH_VALUE_THRESHOLD;

  if (budgetExceeded && user.budget !== null) {
    warnings.push(`Total ₹${total} exceeds your budget of ₹${user.budget}.`);
  }
  if (requiresHighValue) {
    warnings.push(
      `Combined order total ₹${total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit additional confirmation is required before placing.`
    );
  }

  return {
    user_id: user.id,
    restaurant: groups[0].restaurant,
    groups,
    restaurant_count: groups.length,
    is_multi_restaurant: groups.length > 1,
    min_eta_minutes: minEta,
    max_eta_minutes: maxEta,
    items: allItems,
    item_count: itemCount,
    subtotal,
    packaging_fee: packagingFee,
    delivery_fee: deliveryFee,
    taxes,
    total,
    budget: user.budget,
    budget_exceeded: budgetExceeded,
    requires_high_value_confirm: requiresHighValue,
    warnings,
  };
}

export function addToCart(
  user: UserProfile,
  dishId: string,
  quantity = 1,
  opts: { replace_cart?: boolean } = {}
): CartDTO {
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const dish = getDishById(dishId, user);
  if (!dish.restaurant_is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Cannot add '${dish.name}' because ${dish.restaurant_name} (${dish.restaurant_id}) is currently closed.`,
      400,
      { restaurant_id: dish.restaurant_id, restaurant_name: dish.restaurant_name }
    );
  }
  if (!dish.safety?.diet_ok) {
    throw new CommerceError(
      'DIET_VIOLATION',
      `Cannot add '${dish.name}': ${dish.safety?.reasons.find((r) => r.includes('vegetarian') || r.includes('Jain') || r.includes('eggetarian')) ?? 'Violates your dietary restriction.'}`,
      400,
      { dish_id: dish.id, user_diet: user.diet, dish_veg_type: dish.veg_type, jain_friendly: dish.jain_friendly }
    );
  }
  if (!dish.safety?.allergen_ok) {
    throw new CommerceError(
      'ALLERGEN_VIOLATION',
      `Cannot add '${dish.name}': contains restricted allergen(s): ${dish.safety?.conflicting_allergens.join(', ')}.`,
      400,
      { dish_id: dish.id, conflicting_allergens: dish.safety?.conflicting_allergens }
    );
  }
  if (user.allergens.length > 0 && dish.allergen_info_unknown) {
    throw new CommerceError(
      'ALLERGEN_INFO_UNKNOWN',
      `Cannot blindly add '${dish.name}' because allergen information is unknown in the dataset and you have allergen restrictions configured.`,
      400,
      { dish_id: dish.id }
    );
  }

  const db = getDb();
  if (opts.replace_cart) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  }

  const existing = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { quantity: number } | undefined;

  const newQty = Math.min(50, (existing?.quantity ?? 0) + qty);
  const now = Date.now();
  db.prepare(`
    INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at
  `).run(user.id, dish.id, dish.restaurant_id, newQty, now);

  return viewCart(user);
}

export function updateCartItem(user: UserProfile, dishId: string, quantity: number): CartDTO {
  const qty = Math.floor(Number(quantity));
  const db = getDb();
  if (!Number.isFinite(qty) || qty < 0 || qty > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 0 and 50.', 400);
  }
  if (qty === 0) {
    return removeCartItem(user, dishId);
  }
  const canonicalId = resolveCanonicalDishId(dishId);
  const res = db
    .prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND (UPPER(dish_id) = UPPER(?) OR UPPER(dish_id) = UPPER(?))')
    .run(qty, Date.now(), user.id, dishId.trim(), canonicalId);
  if (res.changes === 0) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish '${dishId}' is not in your cart.`, 404);
  }
  return viewCart(user);
}

export function removeCartItem(user: UserProfile, dishId: string): CartDTO {
  const db = getDb();
  const canonicalId = resolveCanonicalDishId(dishId);
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND (UPPER(dish_id) = UPPER(?) OR UPPER(dish_id) = UPPER(?))').run(
    user.id,
    dishId.trim(),
    canonicalId
  );
  return viewCart(user);
}

export function replaceCartItem(
  user: UserProfile,
  oldDishIdRaw: string,
  newDishIdRaw: string,
  quantity?: number
): CartDTO {
  const oldDishId = String(oldDishIdRaw ?? '').trim();
  const newDishId = String(newDishIdRaw ?? '').trim();
  if (!oldDishId || !newDishId) {
    throw new CommerceError('INVALID_REPLACEMENT', 'Both old_dish_id and new_dish_id are required.', 400);
  }
  const db = getDb();
  const oldCanonicalId = resolveCanonicalDishId(oldDishId);
  const newCanonicalId = resolveCanonicalDishId(newDishId);
  const existingOld = db
    .prepare('SELECT dish_id, quantity FROM cart_items WHERE user_id = ? AND (UPPER(dish_id) = UPPER(?) OR UPPER(dish_id) = UPPER(?))')
    .get(user.id, oldDishId, oldCanonicalId) as { dish_id: string; quantity: number } | undefined;
  if (!existingOld) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish '${oldDishId}' is not in your cart.`, 404);
  }

  // No-op if replacing with the exact same canonical product
  if (resolveCanonicalDishId(existingOld.dish_id).toUpperCase() === newCanonicalId.toUpperCase()) {
    if (quantity !== undefined) {
      return updateCartItem(user, existingOld.dish_id, quantity);
    }
    return viewCart(user);
  }

  const targetQty = Math.floor(Number(quantity ?? existingOld.quantity));
  if (!Number.isFinite(targetQty) || targetQty < 1 || targetQty > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  // Validate new dish (open restaurant, diet, allergens) BEFORE deleting the old item!
  const newDish = getDishById(newDishId, user);
  if (!newDish.restaurant_is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Cannot replace with '${newDish.name}' because ${newDish.restaurant_name} is currently closed.`,
      400
    );
  }
  if (!newDish.safety?.diet_ok) {
    throw new CommerceError(
      'DIET_VIOLATION',
      `Cannot replace with '${newDish.name}': violates your dietary preference.`,
      400
    );
  }
  if (!newDish.safety?.allergen_ok) {
    throw new CommerceError(
      'ALLERGEN_VIOLATION',
      `Cannot replace with '${newDish.name}': contains restricted allergen(s): ${newDish.safety?.conflicting_allergens.join(', ')}.`,
      400
    );
  }
  if (user.allergens.length > 0 && newDish.allergen_info_unknown) {
    throw new CommerceError(
      'ALLERGEN_INFO_UNKNOWN',
      `Cannot replace with '${newDish.name}': allergen information is unknown and you have allergen restrictions configured.`,
      400
    );
  }

  const now = Date.now();
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, existingOld.dish_id);
    const existingNew = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
      .get(user.id, newDish.id) as { quantity: number } | undefined;
    const mergedQty = Math.min(50, (existingNew?.quantity ?? 0) + targetQty);
    db.prepare(`
      INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at
    `).run(user.id, newDish.id, newDish.restaurant_id, mergedQty, now);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return viewCart(user);
}

export function removeCartRestaurant(user: UserProfile, restaurantId: string): CartDTO {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND UPPER(restaurant_id) = UPPER(?)').run(
    user.id,
    restaurantId.trim()
  );
  return viewCart(user);
}

export function clearCart(user: UserProfile): CartDTO {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  return viewCart(user);
}

function buildCartHash(cart: CartDTO, address: string): string {
  const canonical = JSON.stringify({
    user_id: cart.user_id,
    groups: cart.groups
      .map((g) => ({
        restaurant_id: g.restaurant.id,
        items: g.items
          .map((i) => ({ dish_id: i.dish_id, variant_id: i.variant_id ?? i.dish_id, quantity: i.quantity, unit_price: i.unit_price ?? i.price }))
          .sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
        total: g.total,
      }))
      .sort((a, b) => a.restaurant_id.localeCompare(b.restaurant_id)),
    total: cart.total,
    address: address.trim(),
  });
  return sha256Hex(canonical);
}

export function getLatestValidPreviewId(user: UserProfile): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, cart_hash, snapshot_json FROM order_confirmations
       WHERE user_id = ? AND used_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id, Date.now()) as { id: string; cart_hash: string; snapshot_json: string } | undefined;
  if (!row) return null;
  try {
    const cart = viewCart(user);
    if (cart.items.length === 0) return null;
    const snap = JSON.parse(row.snapshot_json) as { delivery_address?: string; city?: string };
    const effectiveAddr = user.address?.trim() || `${user.city} Central`;
    if (snap.city && normalizeCity(snap.city) !== normalizeCity(user.city)) return null;
    if (snap.delivery_address && snap.delivery_address.trim() !== effectiveAddr) return null;
    const currentHash = buildCartHash(cart, snap.delivery_address ?? effectiveAddr);
    return currentHash === row.cart_hash ? row.id : null;
  } catch {
    return null;
  }
}

export function previewOrder(user: UserProfile, opts: { delivery_address?: string } = {}): OrderPreviewDTO {
  const cart = viewCart(user);
  if (cart.items.length === 0 || cart.groups.length === 0) {
    throw new CommerceError('EMPTY_CART', 'Your cart is empty. Add at least one dish before previewing an order.', 400);
  }

  // Re-verify every restaurant group is open, within delivery coverage, and every dish passes safety guardrails
  for (const group of cart.groups) {
    if (!group.restaurant.is_open) {
      throw new CommerceError(
        'RESTAURANT_CLOSED',
        `${group.restaurant.name} is currently closed and cannot accept orders.`,
        400,
        { restaurant_id: group.restaurant.id, restaurant_name: group.restaurant.name }
      );
    }
    if (normalizeCity(group.restaurant.city) !== normalizeCity(user.city)) {
      throw new CommerceError(
        'OUT_OF_DELIVERY_AREA',
        `${group.restaurant.name} is located in ${group.restaurant.city} and cannot deliver to your selected delivery city (${user.city}). Remove its items or switch your delivery city back to ${group.restaurant.city}.`,
        400,
        { restaurant_id: group.restaurant.id, restaurant_name: group.restaurant.name, restaurant_city: group.restaurant.city, delivery_city: user.city }
      );
    }
    if (group.restaurant.distance_km > MAX_DELIVERY_RADIUS_KM) {
      throw new CommerceError(
        'OUT_OF_DELIVERY_AREA',
        `${group.restaurant.name} is ${group.restaurant.distance_km} km away, outside the ${MAX_DELIVERY_RADIUS_KM} km delivery radius.`,
        400,
        { restaurant_id: group.restaurant.id, restaurant_name: group.restaurant.name, distance_km: group.restaurant.distance_km }
      );
    }
    for (const item of group.items) {
      const safety = evaluateDishSafety(
        {
          veg_type: item.veg_type,
          jain_friendly: item.jain_friendly,
          allergens: item.allergens,
          allergen_info_unknown: item.allergens === null,
        },
        true,
        { diet: user.diet, allergens: user.allergens }
      );
      if (!safety.diet_ok) {
        throw new CommerceError('DIET_VIOLATION', `Cart item '${item.name}' violates your diet (${user.diet}).`, 400);
      }
      if (!safety.allergen_ok) {
        throw new CommerceError(
          'ALLERGEN_VIOLATION',
          `Cart item '${item.name}' contains restricted allergen(s): ${safety.conflicting_allergens.join(', ')}.`,
          400
        );
      }
    }
  }

  const deliveryAddress = opts.delivery_address?.trim() || user.address || `${user.city} Central`;
  const cartHash = buildCartHash(cart, deliveryAddress);
  const confirmationId = generateId('CNF');
  const now = Date.now();
  const expiresAt = now + CONFIRMATION_TTL_MS;

  const snapshot = {
    cart,
    delivery_address: deliveryAddress,
    city: user.city,
    custom_address_override: Boolean(opts.delivery_address?.trim()),
  };

  const db = getDb();
  // Supersede any older unused confirmations for this user so stale confirmation IDs can never be reused
  db.prepare(
    'UPDATE order_confirmations SET expires_at = ? WHERE user_id = ? AND used_at IS NULL AND expires_at > ?'
  ).run(now - 1, user.id, now);

  db.prepare(`
    INSERT INTO order_confirmations
      (id, user_id, restaurant_id, snapshot_json, cart_hash, total, requires_high_value_confirm, budget_exceeded, expires_at, used_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    confirmationId,
    user.id,
    cart.is_multi_restaurant ? 'MULTI' : cart.groups[0].restaurant.id,
    JSON.stringify(snapshot),
    cartHash,
    cart.total,
    cart.requires_high_value_confirm ? 1 : 0,
    cart.budget_exceeded ? 1 : 0,
    expiresAt,
    now
  );

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    cart,
    delivery_address: deliveryAddress,
    city: user.city,
    is_multi_restaurant: cart.is_multi_restaurant,
    restaurant_count: cart.restaurant_count,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    budget_exceeded: cart.budget_exceeded,
    warnings: cart.warnings,
  };
}

function computeParentOverallStatus(childStatuses: OrderStatus[], partialFailure: boolean): string {
  if (childStatuses.length === 0) return 'FAILED';
  const allCancelled = childStatuses.every((s) => s === 'CANCELLED');
  if (allCancelled) return 'CANCELLED';
  const active = childStatuses.filter((s) => s !== 'CANCELLED');
  const allDelivered = active.every((s) => s === 'DELIVERED');
  if (allDelivered) {
    if (partialFailure) return 'PARTIALLY_DELIVERED';
    if (childStatuses.some((s) => s === 'CANCELLED')) return 'PARTIALLY_DELIVERED';
    return 'DELIVERED';
  }
  if (childStatuses.some((s) => s === 'CANCELLED')) return 'PARTIALLY_CANCELLED';
  if (partialFailure) return 'PARTIALLY_PLACED';
  if (active.some((s) => s === 'OUT_FOR_DELIVERY' || s === 'PREPARING' || s === 'ACCEPTED' || s === 'DELIVERED')) {
    return 'IN_PROGRESS';
  }
  return 'PLACED';
}

function syncParentOrderAggregates(parentOrderId: string): void {
  const db = getDb();
  const parent = db
    .prepare('SELECT id, partial_failure FROM parent_orders WHERE id = ?')
    .get(parentOrderId) as { id: string; partial_failure: number } | undefined;
  if (!parent) return;

  const children = db
    .prepare('SELECT status, eta_minutes FROM orders WHERE parent_order_id = ?')
    .all(parentOrderId) as Array<{ status: OrderStatus; eta_minutes: number }>;

  const overallStatus = computeParentOverallStatus(
    children.map((c) => c.status),
    Number(parent.partial_failure) === 1
  );
  const activeEtas = children
    .filter((c) => c.status !== 'CANCELLED' && c.status !== 'DELIVERED')
    .map((c) => Number(c.eta_minutes));
  const minEta = activeEtas.length > 0 ? Math.min(...activeEtas) : 0;
  const maxEta = activeEtas.length > 0 ? Math.max(...activeEtas) : 0;

  db.prepare(
    'UPDATE parent_orders SET overall_status = ?, min_eta_minutes = ?, max_eta_minutes = ?, updated_at = ? WHERE id = ?'
  ).run(overallStatus, minEta, maxEta, Date.now(), parentOrderId);
}

export function placeOrder(
  user: UserProfile,
  confirmationIdRaw: string,
  opts: {
    confirm_high_value?: boolean;
    confirm_over_budget?: boolean;
    fail_restaurant_ids?: string[];
  } = {}
): OrderDTO {
  const confirmationId = String(confirmationIdRaw ?? '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id generated by preview_order is required before placing an order.',
      400
    );
  }

  const db = getDb();
  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE id = ?')
    .get(confirmationId) as Record<string, unknown> | undefined;

  if (!conf) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Confirmation ID not found or invalid.', 400);
  }
  if (String(conf.user_id) !== user.id) {
    throw new CommerceError('UNAUTHORIZED_CONFIRMATION', 'Confirmation ID does not belong to your account.', 403);
  }
  if (conf.used_at != null) {
    throw new CommerceError('CONFIRMATION_REUSED', 'This confirmation ID has already been used. Run preview_order again.', 409);
  }
  if (Number(conf.expires_at) <= Date.now()) {
    throw new CommerceError('CONFIRMATION_EXPIRED', 'This confirmation ID has expired. Run preview_order again.', 400);
  }

  // Extra idempotency guard against duplicate parent/single orders
  const dupParent = db.prepare('SELECT id FROM parent_orders WHERE confirmation_id = ?').get(confirmationId);
  const dupSingle = db.prepare('SELECT id FROM orders WHERE confirmation_id = ?').get(confirmationId);
  if (dupParent || dupSingle) {
    throw new CommerceError('CONFIRMATION_REUSED', 'Order already placed for this confirmation ID.', 409);
  }

  const snapshot = JSON.parse(String(conf.snapshot_json)) as {
    cart: CartDTO;
    delivery_address: string;
    city: string;
    custom_address_override?: boolean;
  };

  // Re-read authoritative user location/profile from DB so stale in-memory profiles cannot bypass invalidation
  const freshUserRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown> | undefined;
  const freshUser = freshUserRow ? rowToUser(freshUserRow) : user;
  const effectiveAddr = freshUser.address?.trim() || `${freshUser.city} Central`;
  if (
    normalizeCity(snapshot.city) !== normalizeCity(freshUser.city) ||
    (!snapshot.custom_address_override && snapshot.delivery_address && snapshot.delivery_address.trim() !== effectiveAddr)
  ) {
    throw new CommerceError(
      'CART_MODIFIED',
      'Your delivery location changed after preview_order was called. Please preview the order again before placing.',
      409
    );
  }

  // Verify cart has NOT been modified since preview_order
  const currentCart = viewCart(freshUser);
  const hashAddr = snapshot.custom_address_override ? snapshot.delivery_address : effectiveAddr;
  const currentHash = buildCartHash(currentCart, hashAddr);
  if (currentHash !== String(conf.cart_hash)) {
    throw new CommerceError(
      'CART_MODIFIED',
      'Your cart changed after preview_order was called. Please preview the order again before placing.',
      409
    );
  }

  // Enforce high-value double confirmation (> ₹2,000) across the combined total
  if (Number(conf.requires_high_value_confirm) === 1 && !opts.confirm_high_value) {
    throw new CommerceError(
      'HIGH_VALUE_CONFIRM_REQUIRED',
      `Combined order total ₹${currentCart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit secondary confirmation (confirm_high_value: true) is required.`,
      400,
      { total: currentCart.total, threshold: HIGH_VALUE_THRESHOLD }
    );
  }

  const failSet = new Set((opts.fail_restaurant_ids ?? []).map((s) => s.trim().toUpperCase()));

  // SINGLE-RESTAURANT ORDER (100% backward compatible with existing API, MCP, and eval.ts)
  if (currentCart.groups.length === 1) {
    const group = currentCart.groups[0];
    const restaurant = getRestaurantById(group.restaurant.id, user);
    if (!restaurant.is_open) {
      throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is currently closed and cannot accept orders.`, 400);
    }
    if (failSet.has(restaurant.id.toUpperCase())) {
      throw new CommerceError('RESTAURANT_PLACEMENT_FAILED', `${restaurant.name} could not accept the order right now.`, 503);
    }

    const now = Date.now();
    const orderId = generateId('ORD');
    const timeline: OrderTimelineEntry[] = [
      { status: 'PLACED', timestamp: now, note: `Order placed at ${restaurant.name}` },
    ];

    db.exec('BEGIN TRANSACTION;');
    try {
      const consume = db
        .prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?')
        .run(now, confirmationId, user.id, now);
      if (consume.changes !== 1) {
        throw new CommerceError('CONFIRMATION_REUSED', 'Confirmation ID is no longer valid.', 409);
      }

      db.prepare(`
        INSERT INTO orders (
          id, parent_order_id, user_id, restaurant_id, restaurant_name, confirmation_id, status,
          items_json, subtotal, packaging_fee, delivery_fee, taxes, total,
          delivery_address, city, eta_minutes, prep_minutes, distance_km,
          timeline_json, failure_reason, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `).run(
        orderId,
        user.id,
        restaurant.id,
        restaurant.name,
        confirmationId,
        'PLACED',
        JSON.stringify(group.items),
        group.subtotal,
        group.packaging_fee,
        group.delivery_fee,
        group.taxes,
        group.total,
        snapshot.delivery_address,
        snapshot.city,
        group.restaurant.eta_minutes,
        group.restaurant.prep_minutes,
        group.restaurant.distance_km,
        JSON.stringify(timeline),
        now,
        now
      );

      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    return trackOrder(user, orderId);
  }

  // MULTI-RESTAURANT PARENT + CHILD ORDERS (safe partial failure handling)
  const succeededGroups: CartRestaurantGroupDTO[] = [];
  const failedGroups: FailedOrderGroup[] = [];

  for (const group of currentCart.groups) {
    const rest = getRestaurantById(group.restaurant.id, user);
    if (!rest.is_open) {
      failedGroups.push({
        restaurant_id: group.restaurant.id,
        restaurant_name: group.restaurant.name,
        items: group.items,
        subtotal: group.subtotal,
        error_code: 'RESTAURANT_CLOSED',
        error_message: `${group.restaurant.name} closed before order placement.`,
      });
      continue;
    }
    if (failSet.has(rest.id.toUpperCase())) {
      failedGroups.push({
        restaurant_id: group.restaurant.id,
        restaurant_name: group.restaurant.name,
        items: group.items,
        subtotal: group.subtotal,
        error_code: 'RESTAURANT_REJECTED',
        error_message: `${group.restaurant.name} failed to accept the order right now. These items remain in your cart.`,
      });
      continue;
    }
    let safetyErr: string | null = null;
    for (const item of group.items) {
      const safety = evaluateDishSafety(
        {
          veg_type: item.veg_type,
          jain_friendly: item.jain_friendly,
          allergens: item.allergens,
          allergen_info_unknown: item.allergens === null,
        },
        true,
        { diet: user.diet, allergens: user.allergens }
      );
      if (!safety.safe) {
        safetyErr = `Item '${item.name}' failed safety check: ${safety.reasons.join('; ')}`;
        break;
      }
    }
    if (safetyErr) {
      failedGroups.push({
        restaurant_id: group.restaurant.id,
        restaurant_name: group.restaurant.name,
        items: group.items,
        subtotal: group.subtotal,
        error_code: 'SAFETY_CHECK_FAILED',
        error_message: safetyErr,
      });
      continue;
    }
    succeededGroups.push(group);
  }

  if (succeededGroups.length === 0) {
    const firstErr = failedGroups[0];
    throw new CommerceError(
      firstErr?.error_code || 'ALL_RESTAURANTS_FAILED',
      failedGroups.map((f) => `${f.restaurant_name}: ${f.error_message}`).join(' | '),
      400,
      { failed_groups: failedGroups }
    );
  }

  const now = Date.now();
  const parentOrderId = generateId('PORD');
  const succeededSubtotal = succeededGroups.reduce((s, g) => s + g.subtotal, 0);
  const succeededPackaging = succeededGroups.reduce((s, g) => s + g.packaging_fee, 0);
  const succeededDelivery = succeededGroups.reduce((s, g) => s + g.delivery_fee, 0);
  const succeededTaxes = succeededGroups.reduce((s, g) => s + g.taxes, 0);
  const succeededTotal = succeededGroups.reduce((s, g) => s + g.total, 0);
  const partialFailure = failedGroups.length > 0;
  const overallStatus = partialFailure ? 'PARTIALLY_PLACED' : 'PLACED';
  const etas = succeededGroups.map((g) => g.restaurant.eta_minutes);
  const minEta = Math.min(...etas);
  const maxEta = Math.max(...etas);

  db.exec('BEGIN TRANSACTION;');
  try {
    const consume = db
      .prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?')
      .run(now, confirmationId, user.id, now);
    if (consume.changes !== 1) {
      throw new CommerceError('CONFIRMATION_REUSED', 'Confirmation ID is no longer valid.', 409);
    }

    db.prepare(`
      INSERT INTO parent_orders (
        id, user_id, confirmation_id, overall_status, restaurant_count,
        subtotal, packaging_fee, delivery_fee, taxes, total,
        delivery_address, city, min_eta_minutes, max_eta_minutes,
        partial_failure, failed_groups_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parentOrderId,
      user.id,
      confirmationId,
      overallStatus,
      succeededGroups.length,
      succeededSubtotal,
      succeededPackaging,
      succeededDelivery,
      succeededTaxes,
      succeededTotal,
      snapshot.delivery_address,
      snapshot.city,
      minEta,
      maxEta,
      partialFailure ? 1 : 0,
      JSON.stringify(failedGroups),
      now,
      now
    );

    const insertChild = db.prepare(`
      INSERT INTO orders (
        id, parent_order_id, user_id, restaurant_id, restaurant_name, confirmation_id, status,
        items_json, subtotal, packaging_fee, delivery_fee, taxes, total,
        delivery_address, city, eta_minutes, prep_minutes, distance_km,
        timeline_json, failure_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `);
    const deleteRestCart = db.prepare('DELETE FROM cart_items WHERE user_id = ? AND restaurant_id = ?');

    for (const g of succeededGroups) {
      const childId = generateId('ORD');
      const childConfId = `${confirmationId}:${g.restaurant.id}`;
      const timeline: OrderTimelineEntry[] = [
        {
          status: 'PLACED',
          timestamp: now,
          note: `Child order placed at ${g.restaurant.name} (ETA ${g.restaurant.eta_minutes} min)`,
        },
      ];
      insertChild.run(
        childId,
        parentOrderId,
        user.id,
        g.restaurant.id,
        g.restaurant.name,
        childConfId,
        'PLACED',
        JSON.stringify(g.items),
        g.subtotal,
        g.packaging_fee,
        g.delivery_fee,
        g.taxes,
        g.total,
        snapshot.delivery_address,
        snapshot.city,
        g.restaurant.eta_minutes,
        g.restaurant.prep_minutes,
        g.restaurant.distance_km,
        JSON.stringify(timeline),
        now,
        now
      );
      // Only remove succeeded restaurant's items; failed restaurant items stay in cart!
      deleteRestCart.run(user.id, g.restaurant.id);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return trackOrder(user, parentOrderId);
}

function rowToOrderDTO(row: Record<string, unknown>): OrderDTO {
  const rawItems = JSON.parse(String(row.items_json)) as Array<Partial<CartItemDTO> & { dish_id: string; name: string; price: number; quantity: number }>;
  const hydratedItems: CartItemDTO[] = rawItems.map((it) => {
    const unitPrice = Number(it.unit_price ?? it.price);
    const qty = Number(it.quantity);
    const dishId = String(it.dish_id);
    const rawName = String(it.name);
    const meta = getDishVariantMeta(dishId, rawName);
    const cleanVariantLabel =
      it.variant_label && !isLegacySyntheticVariantLabel(it.variant_label)
        ? it.variant_label
        : meta.variant_label;
    const cleanDisplayName =
      it.display_name && !isLegacySyntheticVariantLabel(it.display_name)
        ? String(it.display_name)
        : meta.display_name;
    // IMPORTANT: unit_price, price, and line_total ALWAYS preserve the exact snapshotted historical values!
    return {
      dish_id: dishId,
      canonical_dish_id: meta.canonical_dish_id,
      variant_id: meta.variant_id,
      variant_label: cleanVariantLabel,
      display_name: cleanDisplayName,
      restaurant_id: it.restaurant_id ? String(it.restaurant_id) : String(row.restaurant_id),
      name: rawName,
      veg_type: (it.veg_type ?? 'veg') as 'veg' | 'egg' | 'nonveg',
      jain_friendly: Boolean(it.jain_friendly),
      spice_level: it.spice_level == null ? null : Number(it.spice_level),
      allergens: it.allergens ?? null,
      unit_price: unitPrice,
      price: unitPrice,
      quantity: qty,
      line_total: it.line_total !== undefined ? Number(it.line_total) : Math.round(unitPrice * qty),
      prep_minutes: Number(it.prep_minutes ?? 0),
      rating: Number(it.rating ?? 0),
    };
  });
  return {
    id: String(row.id),
    parent_order_id: row.parent_order_id ? String(row.parent_order_id) : null,
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    restaurant_cuisine: row.restaurant_cuisine ? String(row.restaurant_cuisine) : undefined,
    confirmation_id: String(row.confirmation_id),
    status: String(row.status) as OrderStatus,
    overall_status: String(row.status),
    is_multi_restaurant: false,
    restaurant_count: 1,
    items: hydratedItems,
    subtotal: Number(row.subtotal),
    packaging_fee: Number(row.packaging_fee),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    city: String(row.city),
    eta_minutes: Number(row.eta_minutes),
    prep_minutes: Number(row.prep_minutes),
    distance_km: Number(row.distance_km),
    timeline: JSON.parse(String(row.timeline_json)) as OrderTimelineEntry[],
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

function hydrateParentOrder(row: Record<string, unknown>): OrderDTO {
  const db = getDb();
  const parentId = String(row.id);
  const childRows = db
    .prepare(
      `SELECT o.*, r.cuisine AS restaurant_cuisine
       FROM orders o
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.parent_order_id = ?
       ORDER BY o.eta_minutes ASC, o.created_at ASC`
    )
    .all(parentId) as Record<string, unknown>[];
  const children = childRows.map(rowToOrderDTO);
  const failedGroups = JSON.parse(String(row.failed_groups_json || '[]')) as FailedOrderGroup[];
  const partialFailure = Number(row.partial_failure ?? 0) === 1 || failedGroups.length > 0;
  const overallStatus = computeParentOverallStatus(
    children.map((c) => c.status),
    partialFailure
  );
  const activeEtas = children
    .filter((c) => c.status !== 'CANCELLED' && c.status !== 'DELIVERED')
    .map((c) => c.eta_minutes);
  const minEta = activeEtas.length > 0 ? Math.min(...activeEtas) : 0;
  const maxEta = activeEtas.length > 0 ? Math.max(...activeEtas) : 0;
  const allItems = children.flatMap((c) => c.items);
  const maxPrep = children.length > 0 ? Math.max(...children.map((c) => c.prep_minutes)) : 0;
  const maxDist = children.length > 0 ? Math.max(...children.map((c) => c.distance_km)) : 0;
  const mappedStatus: OrderStatus =
    overallStatus === 'CANCELLED'
      ? 'CANCELLED'
      : overallStatus === 'DELIVERED'
        ? 'DELIVERED'
        : overallStatus === 'IN_PROGRESS'
          ? 'PREPARING'
          : 'PLACED';

  return {
    id: parentId,
    parent_order_id: null,
    user_id: String(row.user_id),
    restaurant_id: 'MULTI',
    restaurant_name: `${children.length} restaurants (${children.map((c) => c.restaurant_name).join(', ')})`,
    confirmation_id: String(row.confirmation_id),
    status: mappedStatus,
    overall_status: overallStatus,
    is_multi_restaurant: true,
    restaurant_count: children.length,
    partial_failure: partialFailure,
    failed_groups: failedGroups,
    child_orders: children,
    min_eta_minutes: minEta,
    max_eta_minutes: maxEta,
    items: allItems,
    subtotal: Number(row.subtotal),
    packaging_fee: Number(row.packaging_fee),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    city: String(row.city),
    eta_minutes: maxEta,
    prep_minutes: maxPrep,
    distance_km: maxDist,
    timeline: children.flatMap((c) =>
      c.timeline.map((t) => ({
        status: t.status,
        timestamp: t.timestamp,
        note: `[${c.restaurant_name}] ${t.note}`,
      }))
    ).sort((a, b) => a.timestamp - b.timestamp),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

export function listOrders(user: UserProfile): OrderDTO[] {
  const db = getDb();
  const parentRows = db
    .prepare('SELECT * FROM parent_orders WHERE user_id = ? ORDER BY created_at DESC')
    .all(user.id) as Record<string, unknown>[];
  const singleRows = db
    .prepare(
      `SELECT o.*, r.cuisine AS restaurant_cuisine
       FROM orders o
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.user_id = ? AND o.parent_order_id IS NULL
       ORDER BY o.created_at DESC`
    )
    .all(user.id) as Record<string, unknown>[];

  const combined = [...parentRows.map(hydrateParentOrder), ...singleRows.map(rowToOrderDTO)];
  combined.sort((a, b) => b.created_at - a.created_at);
  return combined;
}

export function trackOrder(user: UserProfile, orderId: string): OrderDTO {
  const db = getDb();
  const idClean = orderId.trim();

  if (idClean.toUpperCase().startsWith('PORD_')) {
    const pRow = db
      .prepare('SELECT * FROM parent_orders WHERE UPPER(id) = UPPER(?)')
      .get(idClean) as Record<string, unknown> | undefined;
    if (!pRow) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order '${orderId}' not found.`, 404);
    }
    if (String(pRow.user_id) !== user.id) {
      throw new CommerceError('FORBIDDEN', 'You do not have permission to view this order.', 403);
    }
    return hydrateParentOrder(pRow);
  }

  const row = db
    .prepare(
      `SELECT o.*, r.cuisine AS restaurant_cuisine
       FROM orders o
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE UPPER(o.id) = UPPER(?)`
    )
    .get(idClean) as Record<string, unknown> | undefined;
  if (!row) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order '${orderId}' not found.`, 404);
  }
  if (String(row.user_id) !== user.id) {
    throw new CommerceError('FORBIDDEN', 'You do not have permission to view this order.', 403);
  }
  return rowToOrderDTO(row);
}

export function cancelOrder(user: UserProfile, orderId: string, reason = 'Cancelled by customer'): OrderDTO {
  const order = trackOrder(user, orderId);

  // Cancel all cancellable child orders if caller passes a parent PORD_ ID
  if (order.is_multi_restaurant && order.child_orders) {
    for (const child of order.child_orders) {
      if (child.status === 'PLACED' || child.status === 'ACCEPTED' || child.status === 'PREPARING') {
        cancelOrder(user, child.id, reason);
      }
    }
    syncParentOrderAggregates(order.id);
    return trackOrder(user, order.id);
  }

  if (order.status === 'CANCELLED') {
    return order;
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new CommerceError(
      'ORDER_CANNOT_CANCEL',
      `Order ${order.id} cannot be cancelled because it is already ${order.status}.`,
      400
    );
  }
  const now = Date.now();
  const timeline = [...order.timeline, { status: 'CANCELLED' as OrderStatus, timestamp: now, note: reason }];
  const db = getDb();
  db.prepare('UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    'CANCELLED',
    JSON.stringify(timeline),
    now,
    order.id,
    user.id
  );
  if (order.parent_order_id) {
    syncParentOrderAggregates(order.parent_order_id);
  }
  return trackOrder(user, order.id);
}

const LIFECYCLE_FLOW: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order received by restaurant',
  ACCEPTED: 'Kitchen accepted your order',
  PREPARING: 'Chef is freshly preparing your dishes',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled',
};

export function advanceOrderStatus(user: UserProfile, orderId: string): OrderDTO {
  const order = trackOrder(user, orderId);

  if (order.is_multi_restaurant && order.child_orders) {
    for (const child of order.child_orders) {
      if (child.status !== 'CANCELLED' && child.status !== 'DELIVERED') {
        advanceOrderStatus(user, child.id);
      }
    }
    syncParentOrderAggregates(order.id);
    return trackOrder(user, order.id);
  }

  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    return order;
  }
  const idx = LIFECYCLE_FLOW.indexOf(order.status);
  const nextStatus = LIFECYCLE_FLOW[Math.min(LIFECYCLE_FLOW.length - 1, idx + 1)];
  const now = Date.now();
  const nextEta =
    nextStatus === 'DELIVERED'
      ? 0
      : nextStatus === 'OUT_FOR_DELIVERY'
        ? Math.max(4, Math.round(order.eta_minutes * 0.35))
        : nextStatus === 'PREPARING'
          ? Math.max(8, Math.round(order.eta_minutes * 0.7))
          : order.eta_minutes;
  const timeline = [
    ...order.timeline,
    { status: nextStatus, timestamp: now, note: STATUS_NOTES[nextStatus] },
  ];
  const db = getDb();
  db.prepare(
    'UPDATE orders SET status = ?, eta_minutes = ?, timeline_json = ?, updated_at = ? WHERE id = ? AND user_id = ?'
  ).run(nextStatus, nextEta, JSON.stringify(timeline), now, order.id, user.id);
  if (order.parent_order_id) {
    syncParentOrderAggregates(order.parent_order_id);
  }
  return trackOrder(user, order.id);
}

export function composeMealPlan(
  user: UserProfile,
  params: {
    people?: number;
    budget?: number;
    spice_pref?: 'mild' | 'medium' | 'spicy' | 'any';
    max_eta_minutes?: number;
    cuisine?: string;
    city?: string;
    diet?: string | null;
  }
) {
  const people = Math.max(1, Math.min(20, Math.floor(Number(params.people ?? 2))));
  const defaultBudgetPerPerson = user.budget ?? 400;
  const budget = Math.max(150, Number(params.budget ?? defaultBudgetPerPerson * people));
  const targetCity = normalizeCity(params.city ?? user.city);
  const explicitDiet =
    params.diet !== undefined ? normalizeDietOptional(params.diet) : user.diet;
  const restaurants = searchRestaurants(
    {
      city: targetCity,
      cuisine: params.cuisine,
      open_only: true,
      max_eta_minutes: params.max_eta_minutes,
      sort: 'rating',
      limit: 20,
    },
    user
  );

  const combos: Array<{
    restaurant: RestaurantDTO;
    items: Array<{ dish: DishDTO; quantity: number }>;
    totals: ReturnType<typeof calculateTotals>;
    explanation: string;
  }> = [];

  const requestedCuisine = (params.cuisine ?? '').toLowerCase();
  const wantsDesserts = /dessert|sweet|mithai|cake|brownie|ice cream/.test(requestedCuisine);
  const dessertPattern = /rasmalai|brownie|gulab jamun|custard|chikki|halwa|kheer|cake|ice cream|ladoo|laddu|barfi|jalebi|payasam|dessert|mithai|pastry/i;
  const snackPattern = /bhel puri|pani puri|dabeli|vada pav|sprouts chaat|medu vada|chaat|pakora|samosa|papad|raita/i;

  for (const r of restaurants) {
    const rCuisineLower = (r.cuisine ?? '').toLowerCase();
    // Skip pure dessert shops when composing a regular meal unless user asked for desserts
    if (!wantsDesserts && /dessert|sweet|bakery|ice cream|mithai/.test(rCuisineLower)) continue;

    const menu = getMenu(r.id, { safe_only: true }, user);
    let safeDishes = menu.dishes.filter((d) => {
      if (explicitDiet && !checkDietCompatibility(d, explicitDiet)) return false;
      if (params.spice_pref === 'mild') return (d.spice_level ?? 2) <= 2;
      if (params.spice_pref === 'medium') return (d.spice_level ?? 3) >= 2 && (d.spice_level ?? 3) <= 3;
      if (params.spice_pref === 'spicy') return (d.spice_level ?? 0) >= 4;
      return true;
    });
    if (!wantsDesserts) {
      safeDishes = safeDishes.filter((d) => !dessertPattern.test(d.name));
    }
    if (safeDishes.length === 0) continue;

    const savoryMains = safeDishes.filter((d) => !snackPattern.test(d.name));
    const pool = savoryMains.length > 0 ? savoryMains : safeDishes;
    pool.sort((a, b) => b.rating - a.rating || a.price - b.price);

    const picked: Array<{ dish: DishDTO; quantity: number }> = [];
    let runningSub = 0;
    const maxFoodBudget = Math.max(100, (budget - r.delivery_fee - 15) / 1.05);

    for (let i = 0; i < people; i++) {
      const remaining = maxFoodBudget - runningSub;
      const candidate =
        pool.find((d) => d.price <= remaining && !picked.some((p) => p.dish.id === d.id)) ??
        pool.find((d) => d.price <= remaining) ??
        pool.reduce((cheapest, d) => (d.price < cheapest.price ? d : cheapest), pool[0]);
      if (!candidate) break;
      const existing = picked.find((p) => p.dish.id === candidate.id);
      if (existing) {
        existing.quantity += 1;
      } else {
        picked.push({ dish: candidate, quantity: 1 });
      }
      runningSub += candidate.price;
    }

    const totals = calculateTotals(runningSub, r.delivery_fee);
    if (totals.total <= budget) {
      const dietSummary = explicitDiet ? `${explicitDiet} diet` : 'all diets (no preference selected)';
      const allergenSummary = user.allergens.length > 0 ? user.allergens.join(', ') : 'none selected';
      const mainBonus = savoryMains.length > 0 ? 1 : 0;
      combos.push({
        restaurant: r,
        items: picked,
        totals,
        explanation: `Selected ${r.name} (${r.rating} rating, ${r.eta_minutes} min ETA) with ${picked.length} ${mainBonus ? 'savory main ' : ''}dish option(s) for ${people} ${people === 1 ? 'person' : 'people'} matching ${dietSummary}, avoiding [${allergenSummary}], totaling ₹${totals.total} within your ₹${budget} budget.`,
      });
    }
  }

  combos.sort((a, b) => {
    const aMainCount = a.items.filter((i) => !snackPattern.test(i.dish.name) && !dessertPattern.test(i.dish.name)).length;
    const bMainCount = b.items.filter((i) => !snackPattern.test(i.dish.name) && !dessertPattern.test(i.dish.name)).length;
    return bMainCount - aMainCount || b.restaurant.rating - a.restaurant.rating || a.totals.total - b.totals.total;
  });
  return combos[0] ?? null;
}

// Group ordering (strict auth, membership RBAC, expiring invite links, fair cost splitting, concurrency & idempotency)
export const GROUP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export type GroupCartStatus = 'OPEN' | 'ORDERED' | 'EXPIRED' | 'CANCELLED';

export interface GroupMemberDTO {
  user_id: string;
  display_name: string;
  role: 'organiser' | 'member';
  joined_at: number;
}

export interface GroupItemDTO {
  id: string;
  user_id: string;
  contributor_name: string;
  dish_id: string;
  variant_id?: string;
  variant_label?: string | null;
  display_name?: string;
  dish_name: string;
  restaurant_cuisine?: string | null;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number | null;
  allergens: string[] | null;
  prep_minutes: number;
  rating: number;
  unit_price: number;
  price: number;
  quantity: number;
  line_total: number;
  created_at: number;
  updated_at: number;
}

export interface GroupMemberContributionDTO {
  user_id: string;
  display_name: string;
  role: 'organiser' | 'member';
  item_count: number;
  subtotal: number;
  packaging_share: number;
  delivery_share: number;
  tax_share: number;
  total_due: number;
}

export interface GroupCartDTO {
  code: string;
  title: string;
  host_user_id: string;
  organiser_name: string;
  invite_token: string;
  invite_path: string;
  status: GroupCartStatus;
  expires_at: number;
  is_expired: boolean;
  version: number;
  order_id: string | null;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_cuisine: string | null;
  restaurant_is_open: boolean | null;
  members: GroupMemberDTO[];
  items: GroupItemDTO[];
  member_contributions: GroupMemberContributionDTO[];
  item_count: number;
  subtotal: number;
  packaging_fee: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  distance_km: number;
  created_at: number;
  updated_at: number;
}

export interface GroupOrderPreviewDTO {
  group_code: string;
  group_version: number;
  confirmation_id: string;
  expires_at: number;
  expires_in_seconds: number;
  group: GroupCartDTO;
  delivery_address: string;
  city: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  warnings: string[];
}

function normalizeGroupCode(codeRaw: string): string {
  const code = String(codeRaw ?? '').trim().toUpperCase();
  if (!code) {
    throw new CommerceError('INVALID_GROUP_CODE', 'Group code is required.', 400);
  }
  return code;
}

function requireGroupUser(user?: UserProfile | null): UserProfile {
  if (!user || !user.id) {
    throw new CommerceError('UNAUTHORIZED', 'Authentication is required for group ordering.', 401);
  }
  return user;
}

function safeTokenEquals(a: string, b: string): boolean {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length || ab.length === 0) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function readGroupIdempotency<T>(userId: string, scope: string, keyRaw?: string | null): T | null {
  const key = String(keyRaw ?? '').trim();
  if (!key) return null;
  const db = getDb();
  const row = db
    .prepare('SELECT response_json FROM group_idempotency_keys WHERE idempotency_key = ? AND user_id = ? AND scope = ?')
    .get(key, userId, scope) as { response_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.response_json) as T;
  } catch {
    return null;
  }
}

function saveGroupIdempotency(userId: string, scope: string, keyRaw: string | null | undefined, payload: unknown): void {
  const key = String(keyRaw ?? '').trim();
  if (!key) return;
  const db = getDb();
  db.prepare(
    'INSERT OR IGNORE INTO group_idempotency_keys (idempotency_key, user_id, scope, response_json, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(key, userId, scope, JSON.stringify(payload), Date.now());
}

function ensureGroupRowAndSyncExpiry(code: string): Record<string, unknown> {
  const db = getDb();
  const cart = db.prepare('SELECT * FROM group_carts WHERE code = ?').get(code) as Record<string, unknown> | undefined;
  if (!cart) {
    throw new CommerceError('GROUP_NOT_FOUND', `Group cart '${code}' not found.`, 404);
  }
  const now = Date.now();
  const createdAt = Number(cart.created_at || now);
  const rawExpiresAt = Number(cart.expires_at || 0);
  const effectiveExpiresAt = rawExpiresAt > 0 ? rawExpiresAt : createdAt + GROUP_TTL_MS;
  let status = String(cart.status || 'OPEN') as GroupCartStatus;
  let inviteToken = cart.invite_token ? String(cart.invite_token) : '';

  if (!inviteToken || rawExpiresAt === 0) {
    inviteToken = inviteToken || generateOpaqueToken('inv');
    db.prepare('UPDATE group_carts SET invite_token = ?, expires_at = ?, updated_at = CASE WHEN updated_at = 0 THEN created_at ELSE updated_at END WHERE code = ?').run(
      inviteToken,
      effectiveExpiresAt,
      code
    );
    cart.invite_token = inviteToken;
    cart.expires_at = effectiveExpiresAt;
  }

  if (status === 'OPEN' && effectiveExpiresAt <= now) {
    status = 'EXPIRED';
    db.prepare("UPDATE group_carts SET status = 'EXPIRED', updated_at = ? WHERE code = ? AND status = 'OPEN'").run(now, code);
    cart.status = 'EXPIRED';
  }
  return cart;
}

function assertGroupMutable(cart: Record<string, unknown>): void {
  const status = String(cart.status || 'OPEN') as GroupCartStatus;
  if (status === 'EXPIRED' || (Number(cart.expires_at || 0) > 0 && Number(cart.expires_at) <= Date.now())) {
    throw new CommerceError('GROUP_EXPIRED', 'This group order link has expired and can no longer be modified.', 410);
  }
  if (status === 'ORDERED') {
    throw new CommerceError('GROUP_ALREADY_ORDERED', 'This group order has already been placed and is locked.', 409);
  }
  if (status === 'CANCELLED') {
    throw new CommerceError('GROUP_CANCELLED', 'This group order has been cancelled by the organiser.', 409);
  }
}

function assertGroupMembership(code: string, user: UserProfile): { role: 'organiser' | 'member'; display_name: string } {
  const db = getDb();
  const row = db
    .prepare('SELECT role, display_name FROM group_members WHERE group_code = ? AND user_id = ?')
    .get(code, user.id) as { role: 'organiser' | 'member'; display_name: string } | undefined;
  if (!row) {
    throw new CommerceError(
      'GROUP_FORBIDDEN',
      'You are not a member of this group order. Join using the invitation link or code first.',
      403
    );
  }
  return row;
}

function assertGroupOrganiser(cart: Record<string, unknown>, user: UserProfile): void {
  if (String(cart.host_user_id) !== user.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group organiser can perform this action.', 403);
  }
}

function parseGroupVersionOpt(expectedVersion?: number | null): number | null {
  if (expectedVersion === undefined || expectedVersion === null) return null;
  const n = Number(expectedVersion);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function validateGroupQuantity(raw: unknown, allowZero = false): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be a whole number.', 400);
  }
  if (allowZero && num === 0) return 0;
  if (num < 1 || num > 20) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 1 and 20.', 400);
  }
  return num;
}

/**
 * Splits a rupee fee across contributors proportionally by item subtotal (largest-remainder method)
 * so individual shares ALWAYS sum to the exact consolidated fee with zero rounding drift.
 */
function allocateFeeProportionally(fee: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const roundedFee = Math.round(fee);
  if (roundedFee <= 0 || weights.length === 0 || totalWeight <= 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((w) => (roundedFee * w) / totalWeight);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = roundedFee - floors.reduce((s, v) => s + v, 0);
  const indices = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx], weight: weights[idx] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);
  for (let i = 0; i < indices.length && remainder > 0; i++) {
    floors[indices[i].idx] += 1;
    remainder -= 1;
  }
  return floors;
}

function buildGroupCartDTO(code: string, user: UserProfile, enforceMember = true): GroupCartDTO {
  const db = getDb();
  const cart = ensureGroupRowAndSyncExpiry(code);
  if (enforceMember) {
    assertGroupMembership(code, user);
  }

  const memberRows = db
    .prepare(
      `SELECT m.user_id, m.display_name, m.role, m.joined_at
       FROM group_members m
       WHERE m.group_code = ?
       ORDER BY CASE WHEN m.role = 'organiser' THEN 0 ELSE 1 END, m.joined_at ASC`
    )
    .all(code) as Array<{ user_id: string; display_name: string; role: 'organiser' | 'member'; joined_at: number }>;

  const organiserRow = memberRows.find((m) => m.role === 'organiser');
  const memberById = new Map(memberRows.map((m) => [m.user_id, m]));

  const items = db
    .prepare(
      `SELECT g.id, g.user_id, g.contributor_name, g.dish_id, g.quantity, g.created_at, g.updated_at,
              d.name AS dish_name, d.price, d.veg_type, d.jain_friendly, d.spice_level,
              d.allergens_json, d.prep_minutes, d.rating, d.restaurant_id,
              r.name AS restaurant_name, r.cuisine AS restaurant_cuisine
       FROM group_cart_items g
       JOIN dishes d ON d.id = g.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE g.group_code = ?
       ORDER BY g.created_at ASC, g.id ASC`
    )
    .all(code) as Record<string, unknown>[];

  const mappedItems: GroupItemDTO[] = items.map((i) => {
    const unitPrice = Number(i.price);
    const qty = Number(i.quantity);
    const dishId = String(i.dish_id);
    const rawName = String(i.dish_name);
    const meta = getDishVariantMeta(dishId, rawName);
    const ownerId = i.user_id ? String(i.user_id) : String(cart.host_user_id);
    const member = memberById.get(ownerId);
    let parsedAllergens: string[] | null = null;
    if (i.allergens_json && String(i.allergens_json) !== 'null') {
      try {
        const arr = JSON.parse(String(i.allergens_json));
        parsedAllergens = Array.isArray(arr) ? arr.map(String) : null;
      } catch {
        parsedAllergens = null;
      }
    }
    return {
      id: String(i.id),
      user_id: ownerId,
      contributor_name: member?.display_name ?? String(i.contributor_name),
      dish_id: dishId,
      variant_id: meta.variant_id,
      variant_label: meta.variant_label,
      display_name: meta.display_name,
      dish_name: rawName,
      restaurant_cuisine: String(i.restaurant_cuisine),
      veg_type: String(i.veg_type),
      jain_friendly: Number(i.jain_friendly) === 1,
      spice_level: i.spice_level === null || i.spice_level === undefined ? null : Number(i.spice_level),
      allergens: parsedAllergens,
      prep_minutes: Number(i.prep_minutes ?? 20),
      rating: Number(i.rating ?? 4.0),
      unit_price: unitPrice,
      price: unitPrice,
      quantity: qty,
      line_total: Math.round(unitPrice * qty),
      created_at: Number(i.created_at),
      updated_at: Number(i.updated_at || i.created_at),
    };
  });

  const subtotal = mappedItems.reduce((s, it) => s + it.line_total, 0);
  const itemCount = mappedItems.reduce((s, it) => s + it.quantity, 0);
  const rest = cart.restaurant_id ? getRestaurantById(String(cart.restaurant_id), user) : null;
  const maxPrep = mappedItems.length > 0 ? Math.max(...mappedItems.map((it) => it.prep_minutes)) : (rest?.avg_prep_minutes ?? 25);
  const fallbackCoords = CITY_COORDS[user.city] ?? CITY_COORDS.Bengaluru;
  const userLat = typeof user.lat === 'number' && Number.isFinite(user.lat) ? user.lat : fallbackCoords.lat;
  const userLng = typeof user.lng === 'number' && Number.isFinite(user.lng) ? user.lng : fallbackCoords.lng;
  const etaInfo = rest
    ? estimateDelivery(maxPrep, rest.lat, rest.lng, userLat, userLng)
    : { distance_km: 0, eta_minutes: 0, delivery_fee: 30 };
  const totals = calculateTotals(subtotal, rest ? etaInfo.delivery_fee : 30);

  // Per-member contribution keyed strictly by user_id
  const contribMap = new Map<
    string,
    { user_id: string; display_name: string; role: 'organiser' | 'member'; item_count: number; subtotal: number }
  >();
  for (const m of memberRows) {
    contribMap.set(m.user_id, {
      user_id: m.user_id,
      display_name: m.display_name,
      role: m.role,
      item_count: 0,
      subtotal: 0,
    });
  }
  for (const it of mappedItems) {
    const existing = contribMap.get(it.user_id) ?? {
      user_id: it.user_id,
      display_name: it.contributor_name,
      role: it.user_id === String(cart.host_user_id) ? 'organiser' : 'member',
      item_count: 0,
      subtotal: 0,
    };
    existing.item_count += it.quantity;
    existing.subtotal += it.line_total;
    contribMap.set(it.user_id, existing);
  }

  const orderedContribs = Array.from(contribMap.values()).filter((c) => c.subtotal > 0 || c.role === 'organiser' || memberById.has(c.user_id));
  const activeContribs = orderedContribs.filter((c) => c.subtotal > 0);
  const weights = activeContribs.map((c) => c.subtotal);
  const pkgShares = allocateFeeProportionally(totals.packaging_fee, weights);
  const delShares = allocateFeeProportionally(totals.delivery_fee, weights);
  const taxShares = allocateFeeProportionally(totals.taxes, weights);

  const shareByUser = new Map<string, { pkg: number; del: number; tax: number }>();
  activeContribs.forEach((c, idx) => {
    shareByUser.set(c.user_id, { pkg: pkgShares[idx], del: delShares[idx], tax: taxShares[idx] });
  });

  const memberContributions: GroupMemberContributionDTO[] = orderedContribs.map((c) => {
    const sh = shareByUser.get(c.user_id) ?? { pkg: 0, del: 0, tax: 0 };
    return {
      user_id: c.user_id,
      display_name: c.display_name,
      role: c.role,
      item_count: c.item_count,
      subtotal: c.subtotal,
      packaging_share: sh.pkg,
      delivery_share: sh.del,
      tax_share: sh.tax,
      total_due: c.subtotal + sh.pkg + sh.del + sh.tax,
    };
  });

  const inviteToken = String(cart.invite_token || '');
  const expiresAt = Number(cart.expires_at || Number(cart.created_at) + GROUP_TTL_MS);
  const status = String(cart.status || 'OPEN') as GroupCartStatus;

  return {
    code,
    title: String(cart.title),
    host_user_id: String(cart.host_user_id),
    organiser_name: organiserRow?.display_name ?? 'Organiser',
    invite_token: inviteToken,
    invite_path: `/?group=${encodeURIComponent(code)}&invite=${encodeURIComponent(inviteToken)}`,
    status,
    expires_at: expiresAt,
    is_expired: status === 'EXPIRED' || (status === 'OPEN' && expiresAt <= Date.now()),
    version: Number(cart.version || 1),
    order_id: cart.order_id ? String(cart.order_id) : null,
    restaurant_id: cart.restaurant_id ? String(cart.restaurant_id) : null,
    restaurant_name: rest?.name ?? null,
    restaurant_cuisine: rest?.cuisine ?? null,
    restaurant_is_open: rest ? rest.is_open : null,
    members: memberRows,
    items: mappedItems,
    member_contributions: memberContributions,
    item_count: itemCount,
    ...totals,
    eta_minutes: etaInfo.eta_minutes,
    distance_km: etaInfo.distance_km,
    created_at: Number(cart.created_at),
    updated_at: Number(cart.updated_at || cart.created_at),
  };
}

export function createGroupCart(
  user: UserProfile,
  title: string,
  restaurantId?: string,
  opts: { expires_in_minutes?: number; idempotency_key?: string } = {}
): GroupCartDTO {
  const authed = requireGroupUser(user);
  const cached = readGroupIdempotency<GroupCartDTO>(authed.id, 'create_group', opts.idempotency_key);
  if (cached) return cached;

  const db = getDb();
  let restId: string | null = null;
  if (restaurantId && restaurantId.trim()) {
    const rest = getRestaurantById(restaurantId.trim(), authed);
    if (!rest.is_open) {
      throw new CommerceError('RESTAURANT_CLOSED', `${rest.name} is currently closed and cannot accept group orders.`, 400);
    }
    restId = rest.id;
  }

  let code = generateJoinCode();
  for (let i = 0; i < 8; i++) {
    const exists = db.prepare('SELECT 1 FROM group_carts WHERE code = ?').get(code);
    if (!exists) break;
    code = generateJoinCode();
  }
  const inviteToken = generateOpaqueToken('inv');
  const now = Date.now();
  const ttlMinutes =
    opts.expires_in_minutes !== undefined && Number.isFinite(Number(opts.expires_in_minutes))
      ? Math.max(1, Math.min(7 * 24 * 60, Math.floor(Number(opts.expires_in_minutes))))
      : GROUP_TTL_MS / 60000;
  const expiresAt = now + ttlMinutes * 60 * 1000;
  const safeTitle = String(title ?? '').trim().slice(0, 80) || `${authed.name}'s Group Order`;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `INSERT INTO group_carts (code, host_user_id, restaurant_id, title, invite_token, status, expires_at, version, order_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?, 1, NULL, ?, ?)`
    ).run(code, authed.id, restId, safeTitle, inviteToken, expiresAt, now, now);

    db.prepare(
      `INSERT INTO group_members (group_code, user_id, display_name, role, joined_at)
       VALUES (?, ?, ?, 'organiser', ?)`
    ).run(code, authed.id, authed.name, now);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const dto = buildGroupCartDTO(code, authed, true);
  saveGroupIdempotency(authed.id, 'create_group', opts.idempotency_key, dto);
  return dto;
}

export function listGroupCarts(user: UserProfile): GroupCartDTO[] {
  const authed = requireGroupUser(user);
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT DISTINCT g.code, g.created_at
       FROM group_carts g
       LEFT JOIN group_members m ON m.group_code = g.code AND m.user_id = ?
       WHERE g.host_user_id = ? OR m.user_id IS NOT NULL
       ORDER BY g.created_at DESC
       LIMIT 30`
    )
    .all(authed.id, authed.id) as Array<{ code: string }>;
  return rows.map((r) => buildGroupCartDTO(r.code, authed, false));
}

export function getGroupCart(codeRaw: string, user?: UserProfile | null): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  return buildGroupCartDTO(code, authed, true);
}

export function joinGroupCart(
  user: UserProfile,
  codeRaw: string,
  inviteTokenRaw?: string | null
): { group: GroupCartDTO; newly_joined: boolean } {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const cart = ensureGroupRowAndSyncExpiry(code);

  const existingMember = db
    .prepare('SELECT user_id, role FROM group_members WHERE group_code = ? AND user_id = ?')
    .get(code, authed.id) as { user_id: string; role: string } | undefined;

  if (inviteTokenRaw !== undefined && inviteTokenRaw !== null && String(inviteTokenRaw).trim() !== '') {
    const provided = String(inviteTokenRaw).trim();
    const expected = String(cart.invite_token ?? '');
    if (!safeTokenEquals(provided, expected)) {
      throw new CommerceError('INVALID_INVITE_TOKEN', 'This invitation link is invalid or has been replaced.', 403);
    }
  }

  // Already a member: allow reading even if ordered/expired/cancelled
  if (existingMember) {
    return { group: buildGroupCartDTO(code, authed, true), newly_joined: false };
  }

  // New joiners can only join OPEN, unexpired groups
  assertGroupMutable(cart);

  db.prepare(
    `INSERT OR IGNORE INTO group_members (group_code, user_id, display_name, role, joined_at)
     VALUES (?, ?, ?, 'member', ?)`
  ).run(code, authed.id, authed.name, Date.now());
  db.prepare('UPDATE group_carts SET version = version + 1, updated_at = ? WHERE code = ?').run(Date.now(), code);

  return { group: buildGroupCartDTO(code, authed, true), newly_joined: true };
}

export function leaveGroupCart(user: UserProfile, codeRaw: string): { ok: true; group_code: string; remaining_group: GroupCartDTO | null } {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const cart = ensureGroupRowAndSyncExpiry(code);
  assertGroupMembership(code, authed);
  if (String(cart.host_user_id) === authed.id) {
    throw new CommerceError('ORGANISER_CANNOT_LEAVE', 'The organiser cannot leave the group. Cancel the group order instead.', 400);
  }
  assertGroupMutable(cart);

  const now = Date.now();
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('DELETE FROM group_cart_items WHERE group_code = ? AND user_id = ?').run(code, authed.id);
    db.prepare('DELETE FROM group_members WHERE group_code = ? AND user_id = ?').run(code, authed.id);
    const remaining = (db.prepare('SELECT COUNT(*) AS c FROM group_cart_items WHERE group_code = ?').get(code) as { c: number }).c;
    if (remaining === 0) {
      db.prepare('UPDATE group_carts SET restaurant_id = NULL, version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    } else {
      db.prepare('UPDATE group_carts SET version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { ok: true, group_code: code, remaining_group: null };
}

export function regenerateGroupInvite(user: UserProfile, codeRaw: string): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const cart = ensureGroupRowAndSyncExpiry(code);
  assertGroupOrganiser(cart, authed);
  assertGroupMutable(cart);

  const newToken = generateOpaqueToken('inv');
  db.prepare('UPDATE group_carts SET invite_token = ?, version = version + 1, updated_at = ? WHERE code = ?').run(
    newToken,
    Date.now(),
    code
  );
  return buildGroupCartDTO(code, authed, true);
}

export function cancelGroupCart(user: UserProfile, codeRaw: string): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const cart = ensureGroupRowAndSyncExpiry(code);
  assertGroupOrganiser(cart, authed);
  if (String(cart.status) === 'ORDERED') {
    throw new CommerceError('GROUP_ALREADY_ORDERED', 'Cannot cancel a group order after it has been placed.', 409);
  }
  const now = Date.now();
  db.prepare("UPDATE group_carts SET status = 'CANCELLED', version = version + 1, updated_at = ? WHERE code = ?").run(now, code);
  return buildGroupCartDTO(code, authed, true);
}

export function addGroupCartItem(
  codeRaw: string,
  _contributorName: string | undefined,
  dishId: string,
  quantity: number,
  user?: UserProfile | null,
  opts: { expected_version?: number; idempotency_key?: string } = {}
): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const qty = validateGroupQuantity(quantity, false);

  const cached = readGroupIdempotency<GroupCartDTO>(authed.id, `add_group_item:${code}`, opts.idempotency_key);
  if (cached) return cached;

  const db = getDb();
  const dish = getDishById(String(dishId ?? '').trim(), authed);
  if (!dish.restaurant_is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', `${dish.restaurant_name} is closed.`, 400);
  }
  const canonicalDishId = resolveCanonicalDishId(dish.id);
  const expectedVersion = parseGroupVersionOpt(opts.expected_version);
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const cart = ensureGroupRowAndSyncExpiry(code);
    assertGroupMembership(code, authed);
    assertGroupMutable(cart);

    if (expectedVersion !== null && Number(cart.version || 1) !== expectedVersion) {
      throw new CommerceError(
        'VERSION_CONFLICT',
        'Someone else just updated this group cart. Please refresh and try again.',
        409,
        { current_version: Number(cart.version || 1) }
      );
    }

    if (cart.restaurant_id && String(cart.restaurant_id) !== dish.restaurant_id) {
      throw new CommerceError(
        'DIFFERENT_RESTAURANT',
        'All items in a group order must come from the same restaurant.',
        409
      );
    }
    if (!cart.restaurant_id) {
      const lock = db
        .prepare('UPDATE group_carts SET restaurant_id = ? WHERE code = ? AND restaurant_id IS NULL')
        .run(dish.restaurant_id, code);
      if (lock.changes === 0) {
        const latest = db.prepare('SELECT restaurant_id FROM group_carts WHERE code = ?').get(code) as { restaurant_id: string | null };
        if (latest.restaurant_id && latest.restaurant_id !== dish.restaurant_id) {
          throw new CommerceError(
            'DIFFERENT_RESTAURANT',
            'Another member just locked this group order to a different restaurant.',
            409
          );
        }
      }
    }

    // Always attribute to the authenticated member's own user_id & name (no spoofing!)
    const existingItem = db
      .prepare('SELECT id, quantity FROM group_cart_items WHERE group_code = ? AND user_id = ? AND dish_id = ?')
      .get(code, authed.id, canonicalDishId) as { id: string; quantity: number } | undefined;

    if (existingItem) {
      const nextQty = Math.min(20, Number(existingItem.quantity) + qty);
      if (nextQty === Number(existingItem.quantity) && Number(existingItem.quantity) >= 20) {
        throw new CommerceError('INVALID_QUANTITY', 'Maximum quantity of 20 per dish reached.', 400);
      }
      db.prepare('UPDATE group_cart_items SET quantity = ?, contributor_name = ?, updated_at = ? WHERE id = ?').run(
        nextQty,
        authed.name,
        now,
        existingItem.id
      );
    } else {
      db.prepare(
        `INSERT INTO group_cart_items (id, group_code, contributor_name, user_id, dish_id, quantity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(generateId('GI'), code, authed.name, authed.id, canonicalDishId, qty, now, now);
    }

    db.prepare('UPDATE group_carts SET version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const dto = buildGroupCartDTO(code, authed, true);
  saveGroupIdempotency(authed.id, `add_group_item:${code}`, opts.idempotency_key, dto);
  return dto;
}

export function updateGroupCartItem(
  codeRaw: string,
  itemId: string,
  quantity: number,
  user?: UserProfile | null,
  opts: { expected_version?: number } = {}
): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const qty = validateGroupQuantity(quantity, true);
  if (qty === 0) {
    return removeGroupCartItem(code, itemId, authed, opts);
  }

  const db = getDb();
  const expectedVersion = parseGroupVersionOpt(opts.expected_version);
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const cart = ensureGroupRowAndSyncExpiry(code);
    assertGroupMembership(code, authed);
    assertGroupMutable(cart);

    if (expectedVersion !== null && Number(cart.version || 1) !== expectedVersion) {
      throw new CommerceError(
        'VERSION_CONFLICT',
        'Someone else just updated this group cart. Please refresh and try again.',
        409,
        { current_version: Number(cart.version || 1) }
      );
    }

    const item = db
      .prepare('SELECT id, user_id FROM group_cart_items WHERE id = ? AND group_code = ?')
      .get(itemId, code) as { id: string; user_id: string | null } | undefined;
    if (!item) {
      throw new CommerceError('ITEM_NOT_FOUND', 'Group item not found.', 404);
    }
    if (String(cart.host_user_id) !== authed.id && item.user_id !== authed.id) {
      throw new CommerceError('FORBIDDEN', 'You can only edit your own items in this group order.', 403);
    }

    db.prepare('UPDATE group_cart_items SET quantity = ?, updated_at = ? WHERE id = ? AND group_code = ?').run(
      qty,
      now,
      itemId,
      code
    );
    db.prepare('UPDATE group_carts SET version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return buildGroupCartDTO(code, authed, true);
}

export function removeGroupCartItem(
  codeRaw: string,
  itemId: string,
  user?: UserProfile | null,
  opts: { expected_version?: number } = {}
): GroupCartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const expectedVersion = parseGroupVersionOpt(opts.expected_version);
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const cart = ensureGroupRowAndSyncExpiry(code);
    assertGroupMembership(code, authed);
    assertGroupMutable(cart);

    if (expectedVersion !== null && Number(cart.version || 1) !== expectedVersion) {
      throw new CommerceError(
        'VERSION_CONFLICT',
        'Someone else just updated this group cart. Please refresh and try again.',
        409,
        { current_version: Number(cart.version || 1) }
      );
    }

    const item = db
      .prepare('SELECT id, user_id FROM group_cart_items WHERE id = ? AND group_code = ?')
      .get(itemId, code) as { id: string; user_id: string | null } | undefined;
    if (!item) {
      throw new CommerceError('ITEM_NOT_FOUND', 'Group item not found.', 404);
    }
    if (String(cart.host_user_id) !== authed.id && item.user_id !== authed.id) {
      throw new CommerceError('FORBIDDEN', 'Only the group organiser or the member who added this item can remove it.', 403);
    }

    db.prepare('DELETE FROM group_cart_items WHERE id = ? AND group_code = ?').run(itemId, code);
    const remaining = (db.prepare('SELECT COUNT(*) AS c FROM group_cart_items WHERE group_code = ?').get(code) as { c: number }).c;
    if (remaining === 0) {
      db.prepare('UPDATE group_carts SET restaurant_id = NULL, version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    } else {
      db.prepare('UPDATE group_carts SET version = version + 1, updated_at = ? WHERE code = ?').run(now, code);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return buildGroupCartDTO(code, authed, true);
}

function buildGroupHash(group: GroupCartDTO, deliveryAddress: string): string {
  const payload = {
    code: group.code,
    version: group.version,
    restaurant_id: group.restaurant_id,
    delivery_address: deliveryAddress.trim(),
    items: group.items.map((it) => ({
      id: it.id,
      user_id: it.user_id,
      dish_id: it.dish_id,
      qty: it.quantity,
      unit_price: it.unit_price,
    })),
    total: group.total,
  };
  return sha256Hex(JSON.stringify(payload));
}

export function previewGroupOrder(
  user: UserProfile,
  codeRaw: string,
  opts: { delivery_address?: string } = {}
): GroupOrderPreviewDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const db = getDb();
  const cartRow = ensureGroupRowAndSyncExpiry(code);
  assertGroupOrganiser(cartRow, authed);
  assertGroupMutable(cartRow);

  const group = buildGroupCartDTO(code, authed, true);
  if (group.items.length === 0 || !group.restaurant_id) {
    throw new CommerceError('EMPTY_GROUP', 'Group cart has no items yet. Add at least one dish before reviewing.', 400);
  }
  const rest = getRestaurantById(group.restaurant_id, authed);
  if (!rest.is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', `${rest.name} is currently closed and cannot accept orders.`, 400);
  }
  if (normalizeCity(rest.city) !== normalizeCity(authed.city)) {
    throw new CommerceError(
      'OUT_OF_DELIVERY_AREA',
      `${rest.name} is in ${rest.city} and cannot deliver to ${authed.city}.`,
      400
    );
  }
  if (group.distance_km > MAX_DELIVERY_RADIUS_KM) {
    throw new CommerceError(
      'OUT_OF_DELIVERY_AREA',
      `${rest.name} is ${group.distance_km} km away, outside the ${MAX_DELIVERY_RADIUS_KM} km delivery radius.`,
      400
    );
  }

  const deliveryAddress = opts.delivery_address?.trim() || authed.address || `${authed.city} Central`;
  const groupHash = buildGroupHash(group, deliveryAddress);
  const confirmationId = generateId('GCNF');
  const now = Date.now();
  const expiresAt = now + CONFIRMATION_TTL_MS;
  const requiresHighValue = group.total > HIGH_VALUE_THRESHOLD;
  const warnings: string[] = [];
  if (requiresHighValue) {
    warnings.push(`Group total ₹${group.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit high-value confirmation is required.`);
  }

  const snapshot = {
    is_group_order: true,
    group_code: code,
    group_version: group.version,
    group,
    delivery_address: deliveryAddress,
    city: authed.city,
  };

  // Expire any older unused confirmation specifically for this group (does NOT touch organiser's personal confirmations!)
  const oldRows = db
    .prepare('SELECT id, snapshot_json FROM order_confirmations WHERE user_id = ? AND used_at IS NULL AND expires_at > ?')
    .all(authed.id, now) as Array<{ id: string; snapshot_json: string }>;
  for (const r of oldRows) {
    try {
      const parsed = JSON.parse(r.snapshot_json) as { group_code?: string };
      if (parsed.group_code === code) {
        db.prepare('UPDATE order_confirmations SET expires_at = ? WHERE id = ?').run(now - 1, r.id);
      }
    } catch {
      // Ignore unrelated confirmation row
    }
  }

  db.prepare(`
    INSERT INTO order_confirmations
      (id, user_id, restaurant_id, snapshot_json, cart_hash, total, requires_high_value_confirm, budget_exceeded, expires_at, used_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?)
  `).run(
    confirmationId,
    authed.id,
    rest.id,
    JSON.stringify(snapshot),
    groupHash,
    group.total,
    requiresHighValue ? 1 : 0,
    expiresAt,
    now
  );

  return {
    group_code: code,
    group_version: group.version,
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    group,
    delivery_address: deliveryAddress,
    city: authed.city,
    requires_high_value_confirm: requiresHighValue,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    warnings,
  };
}

export function placeGroupOrder(
  user: UserProfile,
  codeRaw: string,
  confirmationIdRaw: string,
  opts: { confirm_high_value?: boolean; idempotency_key?: string } = {}
): { order: OrderDTO; group: GroupCartDTO } {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);

  const cached = readGroupIdempotency<{ order: OrderDTO; group: GroupCartDTO }>(
    authed.id,
    `place_group:${code}`,
    opts.idempotency_key
  );
  if (cached) return cached;

  const confirmationId = String(confirmationIdRaw ?? '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id generated by preview_group_order is required before placing the group order.',
      400
    );
  }

  const db = getDb();
  const cartRow = ensureGroupRowAndSyncExpiry(code);
  assertGroupOrganiser(cartRow, authed);
  assertGroupMutable(cartRow);

  const conf = db.prepare('SELECT * FROM order_confirmations WHERE id = ?').get(confirmationId) as
    | Record<string, unknown>
    | undefined;
  if (!conf) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Confirmation ID not found or invalid.', 400);
  }
  if (String(conf.user_id) !== authed.id) {
    throw new CommerceError('UNAUTHORIZED_CONFIRMATION', 'Confirmation ID does not belong to the organiser.', 403);
  }
  if (conf.used_at != null) {
    throw new CommerceError('CONFIRMATION_REUSED', 'This confirmation ID has already been used.', 409);
  }
  if (Number(conf.expires_at) <= Date.now()) {
    throw new CommerceError('CONFIRMATION_EXPIRED', 'This confirmation ID has expired. Preview the group order again.', 400);
  }

  const snapshot = JSON.parse(String(conf.snapshot_json)) as {
    is_group_order?: boolean;
    group_code?: string;
    group_version?: number;
    group?: GroupCartDTO;
    delivery_address: string;
    city: string;
  };
  if (!snapshot.is_group_order || snapshot.group_code !== code) {
    throw new CommerceError('INVALID_CONFIRMATION', 'This confirmation ID does not belong to this group order.', 400);
  }

  const currentGroup = buildGroupCartDTO(code, authed, true);
  if (currentGroup.items.length === 0 || !currentGroup.restaurant_id) {
    throw new CommerceError('EMPTY_GROUP', 'Group cart is empty.', 400);
  }
  const currentHash = buildGroupHash(currentGroup, snapshot.delivery_address);
  if (currentGroup.version !== snapshot.group_version || currentHash !== String(conf.cart_hash)) {
    throw new CommerceError(
      'GROUP_MODIFIED',
      'A member changed the group cart after your preview. Please review and confirm again.',
      409
    );
  }

  if (Number(conf.requires_high_value_confirm) === 1 && !opts.confirm_high_value) {
    throw new CommerceError(
      'HIGH_VALUE_CONFIRM_REQUIRED',
      `Group total ₹${currentGroup.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit secondary confirmation is required.`,
      400,
      { total: currentGroup.total, threshold: HIGH_VALUE_THRESHOLD }
    );
  }

  const restaurant = getRestaurantById(currentGroup.restaurant_id, authed);
  if (!restaurant.is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is closed and cannot accept orders.`, 400);
  }

  const now = Date.now();
  const orderId = generateId('ORD');
  const orderItemsSnapshot = currentGroup.items.map((it) => ({
    dish_id: it.dish_id,
    variant_id: it.variant_id,
    variant_label: it.variant_label,
    display_name: it.display_name,
    restaurant_id: currentGroup.restaurant_id,
    name: it.dish_name,
    veg_type: it.veg_type,
    jain_friendly: it.jain_friendly,
    spice_level: it.spice_level,
    allergens: it.allergens,
    unit_price: it.unit_price,
    price: it.unit_price,
    quantity: it.quantity,
    line_total: it.line_total,
    prep_minutes: it.prep_minutes,
    rating: it.rating,
    contributor_user_id: it.user_id,
    contributor_name: it.contributor_name,
  }));

  const timeline: OrderTimelineEntry[] = [
    {
      status: 'PLACED',
      timestamp: now,
      note: `Group order "${currentGroup.title}" (${code}, ${currentGroup.members.length} members) placed at ${restaurant.name}`,
    },
  ];

  db.exec('BEGIN IMMEDIATE;');
  try {
    const consume = db
      .prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?')
      .run(now, confirmationId, authed.id, now);
    if (consume.changes !== 1) {
      throw new CommerceError('CONFIRMATION_REUSED', 'Confirmation ID is no longer valid.', 409);
    }

    const lockGroup = db
      .prepare("UPDATE group_carts SET status = 'ORDERED', order_id = ?, version = version + 1, updated_at = ? WHERE code = ? AND status = 'OPEN'")
      .run(orderId, now, code);
    if (lockGroup.changes !== 1) {
      throw new CommerceError('GROUP_ALREADY_ORDERED', 'This group order has already been placed.', 409);
    }

    const maxPrep = Math.max(...currentGroup.items.map((it) => it.prep_minutes));
    db.prepare(`
      INSERT INTO orders (
        id, parent_order_id, user_id, restaurant_id, restaurant_name, confirmation_id, status,
        items_json, subtotal, packaging_fee, delivery_fee, taxes, total,
        delivery_address, city, eta_minutes, prep_minutes, distance_km,
        timeline_json, failure_reason, created_at, updated_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(
      orderId,
      authed.id,
      restaurant.id,
      restaurant.name,
      confirmationId,
      'PLACED',
      JSON.stringify(orderItemsSnapshot),
      currentGroup.subtotal,
      currentGroup.packaging_fee,
      currentGroup.delivery_fee,
      currentGroup.taxes,
      currentGroup.total,
      snapshot.delivery_address,
      snapshot.city,
      currentGroup.eta_minutes,
      maxPrep,
      currentGroup.distance_km,
      JSON.stringify(timeline),
      now,
      now
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const result = {
    order: trackOrder(authed, orderId),
    group: buildGroupCartDTO(code, authed, true),
  };
  saveGroupIdempotency(authed.id, `place_group:${code}`, opts.idempotency_key, result);
  return result;
}

export function importGroupCartToUserCart(user: UserProfile, codeRaw: string): CartDTO {
  const authed = requireGroupUser(user);
  const code = normalizeGroupCode(codeRaw);
  const cartRow = ensureGroupRowAndSyncExpiry(code);
  assertGroupOrganiser(cartRow, authed);
  assertGroupMutable(cartRow);
  const group = buildGroupCartDTO(code, authed, true);
  if (group.items.length === 0) {
    throw new CommerceError('EMPTY_GROUP', 'Group cart has no items yet.', 400);
  }
  clearCart(authed);
  for (const item of group.items) {
    addToCart(authed, item.dish_id, item.quantity, { replace_cart: false });
  }
  return viewCart(authed);
}
