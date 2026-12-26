import type { DietType } from '../types';
import { getDishImageById, getRestaurantImageById } from './catalogImages';

export const HERO_IMAGE = '/src/assets/images/hero_twiggy_feast_1798096528062.jpg';

export const CUISINE_IMAGES: Record<string, string> = {
  'South Indian': '/src/assets/images/cuisine_south_indian_1798096526430.jpg',
  Biryani: '/src/assets/images/cuisine_biryani_1798096527123.jpg',
  'North Indian': '/src/assets/images/cuisine_north_indian_1798096528043.jpg',
  Chinese: '/src/assets/images/cuisine_chinese_1798096528757.jpg',
  'Street Food': '/src/assets/images/cuisine_street_food_1798100158649.jpg',
  Healthy: '/src/assets/images/cuisine_healthy_1798100153140.jpg',
  Desserts: '/src/assets/images/cuisine_desserts_1798096529074.jpg',
  Seafood: '/src/assets/images/cuisine_seafood_1798100153285.jpg',
};

// All 46 unique base dishes in the official dataset mapped 1-to-1 to their exact photograph.
export const EXACT_DISH_IMAGES: ReadonlyArray<{ test: (nameLower: string) => boolean; url: string }> = [
  // Biryani (5)
  { test: (n) => n.includes('paneer biryani'), url: '/src/assets/images/dish_paneer_biryani_1798100155022.jpg' },
  { test: (n) => n.includes('egg biryani'), url: '/src/assets/images/dish_egg_biryani_1798105695725.jpg' },
  { test: (n) => n.includes('chicken biryani'), url: '/src/assets/images/dish_chicken_biryani_1798105695665.jpg' },
  { test: (n) => n.includes('mutton biryani'), url: '/src/assets/images/dish_mutton_biryani_1798105694782.jpg' },
  { test: (n) => n.includes('veg dum biryani'), url: '/src/assets/images/dish_veg_dum_biryani_1798105697718.jpg' },
  // Desserts (5)
  { test: (n) => n.includes('gulab jamun'), url: '/src/assets/images/dish_gulab_jamun_1798105713779.jpg' },
  { test: (n) => n.includes('rasmalai'), url: '/src/assets/images/dish_rasmalai_1798105714637.jpg' },
  { test: (n) => n.includes('chocolate brownie'), url: '/src/assets/images/dish_chocolate_brownie_1798105714964.jpg' },
  { test: (n) => n.includes('fruit custard'), url: '/src/assets/images/dish_fruit_custard_1798105722114.jpg' },
  { test: (n) => n.includes('peanut chikki'), url: '/src/assets/images/dish_peanut_chikki_1798105720016.jpg' },
  // South Indian (7) — match mysore masala dosa before masala dosa
  { test: (n) => n.includes('mysore masala dosa'), url: '/src/assets/images/dish_mysore_masala_dosa_1798279675880.jpg' },
  { test: (n) => n.includes('masala dosa'), url: '/src/assets/images/dish_masala_dosa_1798278443986.jpg' },
  { test: (n) => n.includes('idli sambar'), url: '/src/assets/images/dish_idli_sambar_1798100154791.jpg' },
  { test: (n) => n.includes('medu vada'), url: '/src/assets/images/dish_medu_vada_1798279674899.jpg' },
  { test: (n) => n.includes('rava upma'), url: '/src/assets/images/dish_rava_upma_1798279676894.jpg' },
  { test: (n) => n.includes('chettinad chicken'), url: '/src/assets/images/dish_chettinad_chicken_1798279628518.jpg' },
  { test: (n) => n.includes('lemon rice'), url: '/src/assets/images/dish_lemon_rice_1798279630615.jpg' },
  // North Indian (8) — each curry & bread has its own exact dish photo
  { test: (n) => n.includes('aloo paratha'), url: '/src/assets/images/dish_aloo_paratha_1798279629600.jpg' },
  { test: (n) => n.includes('butter chicken'), url: '/src/assets/images/dish_butter_chicken_1798279628666.jpg' },
  { test: (n) => n.includes('chole bhature'), url: '/src/assets/images/dish_chole_bhature_1798279630400.jpg' },
  { test: (n) => n.includes('dal makhani'), url: '/src/assets/images/dish_dal_makhani_1798279630634.jpg' },
  { test: (n) => n.includes('jeera rice'), url: '/src/assets/images/dish_jeera_rice_1798279629730.jpg' },
  { test: (n) => n.includes('kadai paneer'), url: '/src/assets/images/dish_kadai_paneer_1798279631105.jpg' },
  { test: (n) => n.includes('paneer butter masala'), url: '/src/assets/images/dish_paneer_butter_masala_1798279632085.jpg' },
  { test: (n) => n.includes('rogan josh'), url: '/src/assets/images/dish_rogan_josh_1798279631996.jpg' },
  // Chinese (6)
  { test: (n) => n.includes('chilli paneer'), url: '/src/assets/images/dish_chilli_paneer_1798279679442.jpg' },
  { test: (n) => n.includes('egg fried rice'), url: '/src/assets/images/dish_egg_fried_rice_1798279680291.jpg' },
  { test: (n) => n.includes('kung pao chicken'), url: '/src/assets/images/dish_kung_pao_chicken_1798279679164.jpg' },
  { test: (n) => n.includes('schezwan fried rice'), url: '/src/assets/images/dish_schezwan_fried_rice_1798279680402.jpg' },
  { test: (n) => n.includes('veg hakka noodles'), url: '/src/assets/images/dish_veg_hakka_noodles_1798279678657.jpg' },
  { test: (n) => n.includes('veg manchurian'), url: '/src/assets/images/dish_veg_manchurian_1798279680197.jpg' },
  // Street Food (6)
  { test: (n) => n.includes('bhel puri'), url: '/src/assets/images/dish_bhel_puri_1798279676895.jpg' },
  { test: (n) => n.includes('chicken kathi roll'), url: '/src/assets/images/dish_chicken_kathi_roll_1798278443786.jpg' },
  { test: (n) => n.includes('dabeli'), url: '/src/assets/images/dish_dabeli_1798279696453.jpg' },
  { test: (n) => n.includes('pani puri'), url: '/src/assets/images/dish_pani_puri_1798279697749.jpg' },
  { test: (n) => n.includes('pav bhaji'), url: '/src/assets/images/dish_pav_bhaji_1798278445843.jpg' },
  { test: (n) => n.includes('vada pav'), url: '/src/assets/images/dish_vada_pav_1798279699743.jpg' },
  // Healthy (5)
  { test: (n) => n.includes('grilled chicken bowl'), url: '/src/assets/images/dish_grilled_chicken_bowl_1798279699313.jpg' },
  { test: (n) => n.includes('millet khichdi'), url: '/src/assets/images/dish_millet_khichdi_1798279703328.jpg' },
  { test: (n) => n.includes('paneer tikka salad'), url: '/src/assets/images/dish_paneer_tikka_salad_1798279698283.jpg' },
  { test: (n) => n.includes('quinoa salad'), url: '/src/assets/images/dish_quinoa_salad_1798279697153.jpg' },
  { test: (n) => n.includes('sprouts chaat'), url: '/src/assets/images/dish_sprouts_chaat_1798279700111.jpg' },
  // Seafood (4)
  { test: (n) => n.includes('crab masala'), url: '/src/assets/images/dish_crab_masala_1798278445871.jpg' },
  { test: (n) => n.includes('fish fry'), url: '/src/assets/images/dish_fish_fry_1798278447343.jpg' },
  { test: (n) => n.includes('prawn curry'), url: '/src/assets/images/dish_prawn_curry_1798278447552.jpg' },
  { test: (n) => n.includes('veg thali') && n.includes('coastal'), url: '/src/assets/images/dish_veg_thali_coastal_1798279700749.jpg' },
];

export const DISH_CATEGORY_IMAGES: Record<string, string> = {
  paneer_biryani: '/src/assets/images/dish_paneer_biryani_1798100155022.jpg',
  egg_biryani: '/src/assets/images/dish_egg_biryani_1798105695725.jpg',
  chicken_biryani: '/src/assets/images/dish_chicken_biryani_1798105695665.jpg',
  mutton_biryani: '/src/assets/images/dish_mutton_biryani_1798105694782.jpg',
  veg_dum_biryani: '/src/assets/images/dish_veg_dum_biryani_1798105697718.jpg',
  idli_sambar: '/src/assets/images/dish_idli_sambar_1798100154791.jpg',
  masala_dosa: '/src/assets/images/dish_masala_dosa_1798278443986.jpg',
  mysore_masala_dosa: '/src/assets/images/dish_mysore_masala_dosa_1798279675880.jpg',
  medu_vada: '/src/assets/images/dish_medu_vada_1798279674899.jpg',
  rava_upma: '/src/assets/images/dish_rava_upma_1798279676894.jpg',
  chettinad_chicken: '/src/assets/images/dish_chettinad_chicken_1798279628518.jpg',
  lemon_rice: '/src/assets/images/dish_lemon_rice_1798279630615.jpg',
  aloo_paratha: '/src/assets/images/dish_aloo_paratha_1798279629600.jpg',
  butter_chicken: '/src/assets/images/dish_butter_chicken_1798279628666.jpg',
  chole_bhature: '/src/assets/images/dish_chole_bhature_1798279630400.jpg',
  dal_makhani: '/src/assets/images/dish_dal_makhani_1798279630634.jpg',
  jeera_rice: '/src/assets/images/dish_jeera_rice_1798279629730.jpg',
  kadai_paneer: '/src/assets/images/dish_kadai_paneer_1798279631105.jpg',
  paneer_butter_masala: '/src/assets/images/dish_paneer_butter_masala_1798279632085.jpg',
  rogan_josh: '/src/assets/images/dish_rogan_josh_1798279631996.jpg',
  chilli_paneer: '/src/assets/images/dish_chilli_paneer_1798279679442.jpg',
  egg_fried_rice: '/src/assets/images/dish_egg_fried_rice_1798279680291.jpg',
  kung_pao_chicken: '/src/assets/images/dish_kung_pao_chicken_1798279679164.jpg',
  schezwan_fried_rice: '/src/assets/images/dish_schezwan_fried_rice_1798279680402.jpg',
  veg_hakka_noodles: '/src/assets/images/dish_veg_hakka_noodles_1798279678657.jpg',
  veg_manchurian: '/src/assets/images/dish_veg_manchurian_1798279680197.jpg',
  bhel_puri: '/src/assets/images/dish_bhel_puri_1798279676895.jpg',
  chicken_kathi_roll: '/src/assets/images/dish_chicken_kathi_roll_1798278443786.jpg',
  dabeli: '/src/assets/images/dish_dabeli_1798279696453.jpg',
  pani_puri: '/src/assets/images/dish_pani_puri_1798279697749.jpg',
  pav_bhaji: '/src/assets/images/dish_pav_bhaji_1798278445843.jpg',
  vada_pav: '/src/assets/images/dish_vada_pav_1798279699743.jpg',
  grilled_chicken_bowl: '/src/assets/images/dish_grilled_chicken_bowl_1798279699313.jpg',
  millet_khichdi: '/src/assets/images/dish_millet_khichdi_1798279703328.jpg',
  paneer_tikka_salad: '/src/assets/images/dish_paneer_tikka_salad_1798279698283.jpg',
  quinoa_salad: '/src/assets/images/dish_quinoa_salad_1798279697153.jpg',
  sprouts_chaat: '/src/assets/images/dish_sprouts_chaat_1798279700111.jpg',
  fish_fry: '/src/assets/images/dish_fish_fry_1798278447343.jpg',
  prawn_curry: '/src/assets/images/dish_prawn_curry_1798278447552.jpg',
  crab_masala: '/src/assets/images/dish_crab_masala_1798278445871.jpg',
  veg_thali_coastal: '/src/assets/images/dish_veg_thali_coastal_1798279700749.jpg',
  gulab_jamun: '/src/assets/images/dish_gulab_jamun_1798105713779.jpg',
  rasmalai: '/src/assets/images/dish_rasmalai_1798105714637.jpg',
  chocolate_brownie: '/src/assets/images/dish_chocolate_brownie_1798105714964.jpg',
  fruit_custard: '/src/assets/images/dish_fruit_custard_1798105722114.jpg',
  peanut_chikki: '/src/assets/images/dish_peanut_chikki_1798105720016.jpg',
};

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.startsWith('/src/assets/images/') || url.startsWith('/assets/');
}

export function getCuisineImage(cuisine?: string | null): string {
  if (!cuisine) return HERO_IMAGE;
  return CUISINE_IMAGES[cuisine] ?? HERO_IMAGE;
}

/**
 * Returns the restaurant's mapped local food photograph by restaurant ID
 * (R001-R120), falling back to its cuisine cover photo if ID is absent.
 */
export function getRestaurantImage(restaurantId?: string | null, cuisine?: string | null): string {
  const byId = getRestaurantImageById(restaurantId);
  if (byId && isSafeImageUrl(byId)) return byId;
  return getCuisineImage(cuisine);
}

/**
 * Returns the exact matching photograph URL for a dish using its unique dish ID
 * (D0001-D3000) first, then exact dish name matching across all 46 base dishes.
 * Returns null only if no verified dish-specific photograph exists.
 */
export function getDishImage(
  dishName: string,
  _cuisine?: string | null,
  dishId?: string | null
): string | null {
  const byId = getDishImageById(dishId);
  if (byId && isSafeImageUrl(byId)) return byId;
  const n = (dishName || '').toLowerCase();
  if (!n) return null;
  for (const entry of EXACT_DISH_IMAGES) {
    if (entry.test(n)) return entry.url;
  }
  return null;
}

export function getDishCategory(dishName: string, cuisine?: string | null): string {
  const n = (dishName || '').toLowerCase();
  if (n.includes('biryani') || n.includes('pulao')) return 'Biryani & Rice';
  if (n.includes('dosa') || n.includes('idli') || n.includes('vada') || n.includes('upma')) {
    return 'South Indian Classics';
  }
  if (n.includes('noodles') || n.includes('fried rice') || n.includes('manchurian') || n.includes('chilli') || n.includes('kung pao')) {
    return 'Wok & Noodles';
  }
  if (n.includes('pav bhaji') || n.includes('vada pav') || n.includes('pani puri') || n.includes('dabeli') || n.includes('bhel') || n.includes('chaat')) {
    return 'Street Snacks & Chaat';
  }
  if (n.includes('salad') || n.includes('quinoa') || n.includes('sprouts') || n.includes('khichdi') || n.includes('bowl')) {
    return 'Healthy Bowls & Salads';
  }
  if (n.includes('rasmalai') || n.includes('gulab jamun') || n.includes('brownie') || n.includes('custard') || n.includes('chikki')) {
    return 'Desserts & Sweets';
  }
  if (n.includes('fish') || n.includes('crab') || n.includes('prawn') || n.includes('coastal')) {
    return 'Coastal & Seafood';
  }
  if (n.includes('paratha') || n.includes('rice') || n.includes('bhature') || n.includes('thali')) {
    return 'Breads, Rice & Plates';
  }
  if (n.includes('butter') || n.includes('masala') || n.includes('makhani') || n.includes('josh') || n.includes('curry') || n.includes('chole')) {
    return 'Curries & Gravies';
  }
  return cuisine ? `${cuisine} Specials` : 'Chef Specials';
}

export interface IllustrativeCuisineStyle {
  bg: string;
  ink: string;
  accent: string;
  subtitle: string;
  monogram: string;
}

export const ILLUSTRATIVE_CUISINES: Record<string, IllustrativeCuisineStyle> = {
  Seafood: {
    bg: 'from-[#172836] via-[#213B4F] to-[#12202B]',
    ink: '#F4F7FA',
    accent: '#9EC5DE',
    subtitle: 'Coastal plates & masala catch',
    monogram: 'SF',
  },
  'Street Food': {
    bg: 'from-[#3B261B] via-[#543423] to-[#2B1B13]',
    ink: '#FAF5F0',
    accent: '#EBB68A',
    subtitle: 'Chaat, rolls & evening snacks',
    monogram: 'ST',
  },
  Healthy: {
    bg: 'from-[#1D352B] via-[#284A3B] to-[#162920]',
    ink: '#F2F7F4',
    accent: '#A9D6BE',
    subtitle: 'Fresh bowls & light plates',
    monogram: 'HL',
  },
};

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

export function haversineKmClient(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

export function findNearestCity(lat: number, lng: number): { city: string; distance_km: number } {
  let best = CITIES[0] as string;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of CITIES) {
    const coord = CITY_COORDS[c];
    const d = haversineKmClient(lat, lng, coord.lat, coord.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { city: best, distance_km: bestDist };
}

export const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export const CUISINE_LIST = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export const ALLERGENS = [
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree nuts' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'soy', label: 'Soy' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'egg', label: 'Egg' },
  { id: 'shellfish', label: 'Shellfish' },
] as const;

export const DIETS = [
  { id: 'veg', label: 'Veg' },
  { id: 'nonveg', label: 'Non-Veg' },
  { id: 'jain', label: 'Jain' },
  { id: 'egg', label: 'Eggetarian' },
] as const;

export function spiceLabel(level: number | null): string {
  if (level == null) return 'Unknown spice';
  if (level <= 1) return 'Mild';
  if (level === 2) return 'Gentle';
  if (level === 3) return 'Medium';
  if (level === 4) return 'Spicy';
  return 'Fiery';
}

export function priceBandLabel(band: number): string {
  return '₹'.repeat(Math.max(1, Math.min(4, band)));
}

export function dietShortLabel(vegType: string, jain?: boolean): string {
  if (vegType === 'veg' && jain) return 'Jain Veg';
  if (vegType === 'veg') return 'Veg';
  if (vegType === 'egg') return 'Egg';
  return 'Non-veg';
}

export function userDietLabel(diet: DietType | null | undefined): string {
  if (!diet) return 'Not selected';
  return DIETS.find((d) => d.id === diet)?.label ?? diet;
}
