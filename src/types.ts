export type DietType = 'veg' | 'nonveg' | 'jain' | 'egg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  city: string;
  lat?: number;
  lng?: number;
}

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  is_guest: boolean;
  diet: DietType | null;
  diet_explicit?: boolean;
  allergens: string[];
  avoid_ingredients?: string[];
  city: string;
  address: string;
  office_address?: string | null;
  saved_addresses?: SavedAddress[];
  location_set?: boolean;
  lat: number;
  lng: number;
  budget: number | null;
  budget_explicit?: boolean;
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
  deliverable?: boolean;
  dish_count: number;
  veg_dish_count: number;
  jain_dish_count: number;
  min_price: number;
  max_price: number;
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
  unit_price?: number;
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

export interface ToolCallLog {
  name: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  result_summary: string;
  duration_ms: number;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
}

export type GenieIntent =
  | 'ORDER_ITEM'
  | 'DISCOVER_ITEMS'
  | 'COMPARE_ITEMS'
  | 'MODIFY_CART'
  | 'VIEW_CART'
  | 'CONFIRM_ORDER'
  | 'TRACK_ORDER'
  | 'CANCEL_ORDER'
  | 'CLARIFY';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ToolCallLog[];
  metadata: {
    intent?: GenieIntent;
    recommended_dishes?: DishDTO[];
    recommended_restaurants?: RestaurantDTO[];
    preview?: OrderPreviewDTO | null;
    preview_status?: 'active' | 'placed' | 'superseded' | 'expired';
    placed_order_id?: string | null;
    placed_order_status?: string | null;
    order?: OrderDTO | null;
    safety_notices?: string[];
    workflow_stages?: string[];
  } | null;
  created_at: number;
}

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
  jain_friendly?: boolean;
  spice_level?: number | null;
  unit_price?: number;
  price: number;
  quantity: number;
  line_total: number;
  created_at?: number;
  updated_at?: number;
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
  status: 'OPEN' | 'ORDERED' | 'EXPIRED' | 'CANCELLED';
  expires_at: number;
  is_expired: boolean;
  version: number;
  order_id: string | null;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_cuisine?: string | null;
  restaurant_is_open?: boolean | null;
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

export interface EvalIntent {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: Record<string, unknown>;
}

export interface EvalReport {
  timestamp: string;
  mode: string;
  total_intents: number;
  passed: number;
  failed: number;
  success_rate: number;
  constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  results: Array<{
    id: number;
    text: string;
    passed: boolean;
    violations: string[];
    tool_calls: number;
    latency_ms: number;
    note: string;
  }>;
}

export interface MealCombo {
  restaurant: RestaurantDTO;
  items: Array<{ dish: DishDTO; quantity: number }>;
  totals: {
    subtotal: number;
    packaging_fee: number;
    delivery_fee: number;
    taxes: number;
    total: number;
  };
  explanation: string;
}

export interface DeliveryLocation {
  city: string;
  address: string;
  lat: number;
  lng: number;
  label?: string;
}
