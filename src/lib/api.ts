import type {
  CartDTO,
  ChatMessage,
  ChatSession,
  DishDTO,
  EvalIntent,
  EvalReport,
  GenieIntent,
  GroupCartDTO,
  GroupOrderPreviewDTO,
  MealCombo,
  OrderDTO,
  OrderPreviewDTO,
  RestaurantDTO,
  SavedAddress,
  ToolCallLog,
  UserProfile,
} from '../types';

export class ApiError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  const res = await fetch(path, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error ?? 'API_ERROR',
      data.message ?? `Request failed (${res.status})`,
      res.status,
      data.details
    );
  }
  return data as T;
}

export const api = {
  health: () =>
    request<{
      status: string;
      mcp_endpoint: string;
      dataset: { restaurants: number; dishes: number; intents: number };
      gemini_configured: boolean;
    }>('/api/health'),

  signup: (payload: {
    email: string;
    password: string;
    name?: string;
    city?: string;
    diet?: string | null;
    allergens?: string[];
    avoid_ingredients?: string[];
    address?: string;
    office_address?: string | null;
    budget?: number | null;
    lat?: number;
    lng?: number;
  }) => request<{ user: UserProfile; token: string }>('/api/auth/signup', { method: 'POST', body: payload }),

  login: (email: string, password: string) =>
    request<{ user: UserProfile; token: string }>('/api/auth/login', { method: 'POST', body: { email, password } }),

  guestSession: (payload: {
    city?: string;
    diet?: string | null;
    allergens?: string[];
    avoid_ingredients?: string[];
    address?: string;
    office_address?: string | null;
    budget?: number | null;
    name?: string;
    lat?: number;
    lng?: number;
  }) => request<{ user: UserProfile; token: string }>('/api/auth/guest', { method: 'POST', body: payload }),

  logout: (token: string) => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', token }),

  getProfile: (token: string) => request<{ user: UserProfile }>('/api/profile', { token }),

  updateProfile: (
    token: string,
    patch: {
      name?: string;
      city?: string;
      address?: string;
      office_address?: string | null;
      saved_addresses?: SavedAddress[];
      diet?: string | null;
      allergens?: string[];
      avoid_ingredients?: string[];
      budget?: number | null;
      lat?: number;
      lng?: number;
      location_set?: boolean;
    }
  ) => request<{ user: UserProfile }>('/api/profile', { method: 'PUT', token, body: patch }),

  getRestaurants: (
    params: Record<string, string | number | boolean | undefined>,
    token?: string | null
  ) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== 'All') sp.set(k, String(v));
    }
    return request<{ count: number; restaurants: RestaurantDTO[] }>(`/api/restaurants?${sp.toString()}`, { token });
  },

  getMenu: (
    restaurantId: string,
    params: Record<string, string | number | boolean | undefined>,
    token?: string | null
  ) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return request<{ restaurant: RestaurantDTO; dishes: DishDTO[]; total_dishes: number }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${sp.toString()}`,
      { token }
    );
  },

  getDishes: (params: Record<string, string | number | boolean | undefined>, token?: string | null) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== 'All') sp.set(k, String(v));
    }
    return request<{ count: number; dishes: DishDTO[] }>(`/api/dishes?${sp.toString()}`, { token });
  },

  getDish: (dishId: string, token?: string | null) =>
    request<{ dish: DishDTO; restaurant: RestaurantDTO }>(`/api/dishes/${encodeURIComponent(dishId)}`, { token }),

  getCart: (token: string) => request<{ cart: CartDTO }>('/api/cart', { token }),

  addToCart: (token: string, dish_id: string, quantity = 1, replace_cart = false) =>
    request<{ cart: CartDTO }>('/api/cart/items', {
      method: 'POST',
      token,
      body: { dish_id, quantity, replace_cart },
    }),

  updateCartItem: (token: string, dishId: string, quantity: number) =>
    request<{ cart: CartDTO }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      token,
      body: { quantity },
    }),

  removeCartItem: (token: string, dishId: string) =>
    request<{ cart: CartDTO }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
      token,
    }),

  replaceCartItem: (token: string, old_dish_id: string, new_dish_id: string, quantity?: number) =>
    request<{ cart: CartDTO }>('/api/cart/replace', {
      method: 'POST',
      token,
      body: { old_dish_id, new_dish_id, quantity },
    }),

  removeCartRestaurant: (token: string, restaurantId: string) =>
    request<{ cart: CartDTO }>(`/api/cart/restaurants/${encodeURIComponent(restaurantId)}`, {
      method: 'DELETE',
      token,
    }),

  clearCart: (token: string) => request<{ cart: CartDTO }>('/api/cart', { method: 'DELETE', token }),

  previewOrder: (token: string, delivery_address?: string) =>
    request<{ preview: OrderPreviewDTO }>('/api/orders/preview', {
      method: 'POST',
      token,
      body: { delivery_address },
    }),

  placeOrder: (token: string, confirmation_id: string, confirm_high_value = false) =>
    request<{ order: OrderDTO }>('/api/orders', {
      method: 'POST',
      token,
      body: { confirmation_id, confirm_high_value },
    }),

  getOrders: (token: string) => request<{ orders: OrderDTO[] }>('/api/orders', { token }),

  advanceOrder: (token: string, orderId: string) =>
    request<{ order: OrderDTO }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, { method: 'POST', token }),

  cancelOrder: (token: string, orderId: string, reason?: string) =>
    request<{ order: OrderDTO }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      token,
      body: { reason },
    }),

  composeMeal: (
    token: string,
    payload: {
      people: number;
      budget: number;
      spice_pref: string;
      max_eta_minutes?: number;
      cuisine?: string;
      diet?: string | null;
    }
  ) => request<{ combo: MealCombo | null }>('/api/compose', { method: 'POST', token, body: payload }),

  getGroups: (token: string) => request<{ groups: GroupCartDTO[] }>('/api/groups', { token }),

  createGroup: (
    token: string,
    title: string,
    restaurant_id?: string,
    opts?: { expires_in_minutes?: number; idempotency_key?: string }
  ) =>
    request<{ group: GroupCartDTO }>('/api/groups', {
      method: 'POST',
      token,
      body: { title, restaurant_id, ...opts },
    }),

  getGroup: (code: string, token: string) =>
    request<{ group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}`, { token }),

  joinGroup: (token: string, code: string, invite_token?: string) =>
    request<{ group: GroupCartDTO; newly_joined: boolean }>(`/api/groups/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      token,
      body: invite_token ? { invite_token } : {},
    }),

  leaveGroup: (token: string, code: string) =>
    request<{ ok: boolean; group_code: string }>(`/api/groups/${encodeURIComponent(code)}/leave`, {
      method: 'POST',
      token,
    }),

  regenerateGroupInvite: (token: string, code: string) =>
    request<{ group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}/invite/regenerate`, {
      method: 'POST',
      token,
    }),

  cancelGroup: (token: string, code: string) =>
    request<{ group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}/cancel`, {
      method: 'POST',
      token,
    }),

  addGroupItem: (
    code: string,
    payload: { dish_id: string; quantity: number; expected_version?: number; idempotency_key?: string },
    token: string
  ) =>
    request<{ group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      token,
      body: payload,
    }),

  updateGroupItem: (
    code: string,
    itemId: string,
    payload: { quantity: number; expected_version?: number },
    token: string
  ) =>
    request<{ group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteGroupItem: (code: string, itemId: string, token: string, expected_version?: number) => {
    const qs = expected_version ? `?expected_version=${encodeURIComponent(String(expected_version))}` : '';
    return request<{ group: GroupCartDTO }>(
      `/api/groups/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}${qs}`,
      { method: 'DELETE', token }
    );
  },

  previewGroupOrder: (token: string, code: string, delivery_address?: string) =>
    request<{ preview: GroupOrderPreviewDTO }>(`/api/groups/${encodeURIComponent(code)}/preview`, {
      method: 'POST',
      token,
      body: delivery_address ? { delivery_address } : {},
    }),

  placeGroupOrder: (
    token: string,
    code: string,
    payload: { confirmation_id: string; confirm_high_value?: boolean; idempotency_key?: string }
  ) =>
    request<{ order: OrderDTO; group: GroupCartDTO }>(`/api/groups/${encodeURIComponent(code)}/place`, {
      method: 'POST',
      token,
      body: payload,
    }),

  importGroup: (token: string, code: string) =>
    request<{ cart: CartDTO }>(`/api/groups/${encodeURIComponent(code)}/import`, { method: 'POST', token }),

  subscribeGroupEvents: (
    code: string,
    token: string,
    onEvent: (payload: { event: string; actor_user_id?: string; group: GroupCartDTO }) => void,
    onStatus?: (connected: boolean) => void
  ): (() => void) => {
    let aborted = false;
    let attempt = 0;
    let controller: AbortController | null = null;
    let timer: number | null = null;

    const connect = async () => {
      if (aborted) return;
      controller = new AbortController();
      try {
        const res = await fetch(`/api/groups/${encodeURIComponent(code)}/events`, {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          onStatus?.(false);
          throw new Error(`SSE status ${res.status}`);
        }
        attempt = 0;
        onStatus?.(true);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of frame.split('\n')) {
              if (line.startsWith(':')) continue;
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (dataLines.length === 0) continue;
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as {
                event?: string;
                actor_user_id?: string;
                group?: GroupCartDTO;
              };
              if (parsed.group) {
                onEvent({
                  event: parsed.event || eventName,
                  actor_user_id: parsed.actor_user_id,
                  group: parsed.group,
                });
              }
            } catch {
              // Ignore malformed frame
            }
          }
        }
      } catch {
        // Reconnect below if not aborted
      } finally {
        onStatus?.(false);
      }

      if (!aborted) {
        const delay = Math.min(10000, 1200 * Math.pow(1.6, attempt++));
        timer = window.setTimeout(() => {
          void connect();
        }, delay);
      }
    };

    void connect();

    return () => {
      aborted = true;
      if (timer !== null) window.clearTimeout(timer);
      controller?.abort();
    };
  },

  getIntents: () =>
    request<{ count: number; intents: EvalIntent[]; latest_report: EvalReport | null }>('/api/intents'),

  getChatSessions: (token: string) => request<{ sessions: ChatSession[] }>('/api/genie/sessions', { token }),

  createChatSession: (token: string, title?: string) =>
    request<{ session: ChatSession }>('/api/genie/sessions', { method: 'POST', token, body: { title } }),

  deleteChatSession: (token: string, sessionId: string) =>
    request<{ ok: boolean }>(`/api/genie/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      token,
    }),

  clearChatSessions: (token: string) =>
    request<{ ok: boolean }>('/api/genie/sessions', { method: 'DELETE', token }),

  getChatMessages: (token: string, sessionId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/genie/sessions/${encodeURIComponent(sessionId)}/messages`, { token }),

  sendGenieMessage: (token: string, message: string, session_id?: string | null) =>
    request<{
      session_id: string;
      message_id: string;
      reply: string;
      tool_calls: ToolCallLog[];
      recommended_dishes: DishDTO[];
      recommended_restaurants: RestaurantDTO[];
      cart: CartDTO;
      preview: OrderPreviewDTO | null;
      order: OrderDTO | null;
      user: UserProfile;
      safety_notices: string[];
      intent?: GenieIntent;
      workflow_stages?: string[];
      latency_ms: number;
      model: string;
    }>('/api/genie/chat', { method: 'POST', token, body: { message, session_id } }),
};
