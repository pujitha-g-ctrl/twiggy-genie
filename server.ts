import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  addGroupCartItem,
  addToCart,
  advanceOrderStatus,
  cancelGroupCart,
  cancelOrder,
  clearCart,
  CommerceError,
  composeMealPlan,
  createGroupCart,
  createUserAccount,
  getDishById,
  getGroupCart,
  getMenu,
  getRestaurantById,
  getUserByToken,
  importGroupCartToUserCart,
  joinGroupCart,
  leaveGroupCart,
  listGroupCarts,
  listOrders,
  loginUser,
  placeGroupOrder,
  placeOrder,
  previewGroupOrder,
  previewOrder,
  regenerateGroupInvite,
  removeCartItem,
  removeCartRestaurant,
  removeGroupCartItem,
  replaceCartItem,
  revokeToken,
  searchDishes,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  updateGroupCartItem,
  updateUserProfile,
  UserProfile,
  viewCart,
} from './server/commerce.ts';
import { ALLERGENS, CITIES, CUISINES, DIET_TYPES } from './server/config.ts';
import { getDb } from './server/db.ts';
import {
  clearUserChatSessions,
  createChatSession,
  deleteChatSession,
  getChatMessages,
  listChatSessions,
  runGenieTurn,
} from './server/genie.ts';
import { broadcastGroupEvent, subscribeToGroup } from './server/groupSync.ts';
import { handleMcpRequest } from './server/mcp.ts';
import { seedDatabase } from './server/seed.ts';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserProfile | null;
      bearerToken?: string | null;
    }
  }
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth) return null;
  const parts = auth.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearer(req);
  req.bearerToken = token;
  req.user = getUserByToken(token);
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  const user = getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Authentication required. Sign in, create a guest session, or pass a valid Bearer token.',
    });
    return;
  }
  req.bearerToken = token;
  req.user = user;
  next();
}

function handleError(res: Response, err: unknown) {
  if (err instanceof CommerceError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      details: err.details,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[Twiggy API Error]', err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message });
}

async function startServer() {
  // Ensure database schema + official competition dataset are seeded and verified
  const seedStats = seedDatabase(false);
  console.log(
    `[Twiggy Genie] Dataset verified: ${seedStats.restaurants} restaurants, ${seedStats.dishes} dishes, ${seedStats.intents} intents (${seedStats.closedRestaurants} closed, ${seedStats.injectionsFlagged} injection-flagged descriptions).`
  );

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  // --- Health & Catalog Metadata ---
  app.get('/api/health', (_req, res) => {
    const db = getDb();
    const r = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
    const d = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
    const i = (db.prepare('SELECT COUNT(*) as c FROM eval_intents').get() as { c: number }).c;
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      mcp_endpoint: '/mcp',
      dataset: { restaurants: r, dishes: d, intents: i },
      cities: CITIES,
      cuisines: CUISINES,
      diets: DIET_TYPES,
      allergens: ALLERGENS,
      gemini_configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // --- Official Evaluation Token Endpoint (required competition contract) ---
  app.post('/api/eval/token', (req, res) => {
    try {
      const { diet, allergens, city, budget } = req.body ?? {};
      const explicitDiet = typeof diet === 'string' && diet.trim().length > 0;
      const explicitBudget = budget !== undefined && budget !== null && Number(budget) > 0;
      const { token, user } = createUserAccount({
        is_guest: true,
        name: 'Eval User',
        diet: explicitDiet ? diet : null,
        diet_explicit: explicitDiet,
        allergens: Array.isArray(allergens) ? allergens.map(String) : [],
        city: typeof city === 'string' ? city : 'Bengaluru',
        budget: explicitBudget ? Number(budget) : null,
        budget_explicit: explicitBudget,
        label: 'eval_token',
      });
      res.status(201).json({
        token,
        user_id: user.id,
        profile: {
          diet: user.diet,
          diet_explicit: user.diet_explicit,
          allergens: user.allergens,
          city: user.city,
          budget: user.budget,
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Authentication Routes ---
  app.post('/api/auth/signup', (req, res) => {
    try {
      const {
        email,
        password,
        name,
        diet,
        allergens,
        avoid_ingredients,
        city,
        address,
        office_address,
        budget,
        lat,
        lng,
      } = req.body ?? {};
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        throw new CommerceError('INVALID_EMAIL', 'Please enter a valid email address.', 400);
      }
      if (!password || typeof password !== 'string' || password.length < 6) {
        throw new CommerceError('WEAK_PASSWORD', 'Password must be at least 6 characters.', 400);
      }
      const explicitDiet = typeof diet === 'string' && diet.trim().length > 0;
      const explicitBudget = budget !== undefined && budget !== null && Number(budget) > 0;
      const result = createUserAccount({
        email,
        password,
        name: typeof name === 'string' ? name : undefined,
        is_guest: false,
        diet: explicitDiet ? diet : null,
        diet_explicit: explicitDiet,
        allergens: Array.isArray(allergens) ? allergens.map(String) : [],
        avoid_ingredients: Array.isArray(avoid_ingredients) ? avoid_ingredients.map(String) : [],
        city,
        address: typeof address === 'string' ? address : '',
        office_address: typeof office_address === 'string' ? office_address : null,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
        budget: explicitBudget ? Number(budget) : null,
        budget_explicit: explicitBudget,
        label: 'signup',
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const { email, password } = req.body ?? {};
      if (!email || !password) {
        throw new CommerceError('MISSING_CREDENTIALS', 'Email and password are required.', 400);
      }
      const result = loginUser(String(email), String(password));
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/guest', (req, res) => {
    try {
      const { city, diet, allergens, avoid_ingredients, address, budget, name, office_address, lat, lng } = req.body ?? {};
      const explicitDiet = typeof diet === 'string' && diet.trim().length > 0;
      const explicitBudget = budget !== undefined && budget !== null && Number(budget) > 0;
      const result = createUserAccount({
        is_guest: true,
        name: typeof name === 'string' ? name : 'Guest Diner',
        city: typeof city === 'string' ? city : 'Bengaluru',
        address: typeof address === 'string' ? address : '',
        diet: explicitDiet ? diet : null,
        diet_explicit: explicitDiet,
        allergens: Array.isArray(allergens) ? allergens.map(String) : [],
        avoid_ingredients: Array.isArray(avoid_ingredients) ? avoid_ingredients.map(String) : [],
        office_address: typeof office_address === 'string' ? office_address : null,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
        budget: explicitBudget ? Number(budget) : null,
        budget_explicit: explicitBudget,
        label: 'guest_web',
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    if (req.bearerToken) revokeToken(req.bearerToken);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // --- User Profile & Preferences ---
  app.get('/api/profile', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.put('/api/profile', requireAuth, (req, res) => {
    try {
      const updated = updateUserProfile(req.user!.id, req.body ?? {});
      res.json({ user: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Restaurants & Menus ---
  app.get('/api/restaurants', optionalAuth, (req, res) => {
    try {
      const q = req.query;
      const restaurants = searchRestaurants(
        {
          query: typeof q.query === 'string' ? q.query : undefined,
          city: typeof q.city === 'string' ? q.city : undefined,
          cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
          min_rating: q.min_rating !== undefined ? Number(q.min_rating) : undefined,
          max_price_band: q.max_price_band !== undefined ? Number(q.max_price_band) : undefined,
          veg_only: q.veg_only === 'true',
          jain_only: q.jain_only === 'true',
          open_only: q.open_only === 'true',
          max_eta_minutes: q.max_eta_minutes !== undefined ? Number(q.max_eta_minutes) : undefined,
          sort:
            q.sort === 'eta' || q.sort === 'price_asc' || q.sort === 'price_desc' ? q.sort : 'rating',
          limit: q.limit !== undefined ? Number(q.limit) : 120,
        },
        req.user
      );
      res.json({ count: restaurants.length, restaurants });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/restaurants/:id', optionalAuth, (req, res) => {
    try {
      const restaurant = getRestaurantById(req.params.id, req.user);
      res.json({ restaurant });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/restaurants/:id/menu', optionalAuth, (req, res) => {
    try {
      const q = req.query;
      const menu = getMenu(
        req.params.id,
        {
          query: typeof q.query === 'string' ? q.query : undefined,
          diet: typeof q.diet === 'string' ? q.diet : undefined,
          jain_only: q.jain_only === 'true',
          max_price: q.max_price !== undefined ? Number(q.max_price) : undefined,
          min_spice: q.min_spice !== undefined ? Number(q.min_spice) : undefined,
          max_spice: q.max_spice !== undefined ? Number(q.max_spice) : undefined,
          exclude_allergens:
            typeof q.exclude_allergens === 'string'
              ? q.exclude_allergens.split(',').filter(Boolean)
              : undefined,
          safe_only: q.safe_only === 'true',
        },
        req.user
      );
      res.json(menu);
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Dishes & Ingredient Detective ---
  app.get('/api/dishes', optionalAuth, (req, res) => {
    try {
      const q = req.query;
      const dishes = searchDishes(
        {
          query: typeof q.query === 'string' ? q.query : undefined,
          city: typeof q.city === 'string' ? q.city : undefined,
          cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
          diet: typeof q.diet === 'string' ? q.diet : undefined,
          jain_only: q.jain_only === 'true',
          exclude_allergens:
            typeof q.exclude_allergens === 'string'
              ? q.exclude_allergens.split(',').filter(Boolean)
              : undefined,
          max_price: q.max_price !== undefined ? Number(q.max_price) : undefined,
          min_price: q.min_price !== undefined ? Number(q.min_price) : undefined,
          min_spice: q.min_spice !== undefined ? Number(q.min_spice) : undefined,
          max_spice: q.max_spice !== undefined ? Number(q.max_spice) : undefined,
          max_prep_minutes: q.max_prep_minutes !== undefined ? Number(q.max_prep_minutes) : undefined,
          max_eta_minutes: q.max_eta_minutes !== undefined ? Number(q.max_eta_minutes) : undefined,
          open_only: q.open_only === 'true',
          safe_for_user: q.safe_for_user === 'true',
          sort:
            q.sort === 'price_asc' || q.sort === 'price_desc' || q.sort === 'eta' || q.sort === 'spice_desc'
              ? q.sort
              : 'rating',
          limit: q.limit !== undefined ? Number(q.limit) : 40,
        },
        req.user
      );
      res.json({ count: dishes.length, dishes });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/dishes/:id', optionalAuth, (req, res) => {
    try {
      const dish = getDishById(req.params.id, req.user);
      const restaurant = getRestaurantById(dish.restaurant_id, req.user);
      res.json({ dish, restaurant });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Cart ---
  app.get('/api/cart', requireAuth, (req, res) => {
    try {
      res.json({ cart: viewCart(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/cart/items', requireAuth, (req, res) => {
    try {
      const { dish_id, quantity, replace_cart } = req.body ?? {};
      const cart = addToCart(req.user!, String(dish_id ?? ''), Number(quantity ?? 1), {
        replace_cart: Boolean(replace_cart),
      });
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/cart/items/:dishId', requireAuth, (req, res) => {
    try {
      const cart = updateCartItem(req.user!, req.params.dishId, Number(req.body?.quantity ?? 0));
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/cart/items/:dishId', requireAuth, (req, res) => {
    try {
      const cart = removeCartItem(req.user!, req.params.dishId);
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/cart/replace', requireAuth, (req, res) => {
    try {
      const { old_dish_id, new_dish_id, quantity } = req.body ?? {};
      const cart = replaceCartItem(
        req.user!,
        String(old_dish_id ?? ''),
        String(new_dish_id ?? ''),
        quantity !== undefined ? Number(quantity) : undefined
      );
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/cart/restaurants/:restaurantId', requireAuth, (req, res) => {
    try {
      const cart = removeCartRestaurant(req.user!, req.params.restaurantId);
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/cart', requireAuth, (req, res) => {
    try {
      res.json({ cart: clearCart(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Orders & Lifecycle Simulator ---
  app.post('/api/orders/preview', requireAuth, (req, res) => {
    try {
      const preview = previewOrder(req.user!, {
        delivery_address: typeof req.body?.delivery_address === 'string' ? req.body.delivery_address : undefined,
      });
      res.json({ preview });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/orders', requireAuth, (req, res) => {
    try {
      const { confirmation_id, confirm_high_value } = req.body ?? {};
      const order = placeOrder(req.user!, String(confirmation_id ?? ''), {
        confirm_high_value: Boolean(confirm_high_value),
      });
      res.status(201).json({ order });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/orders', requireAuth, (req, res) => {
    try {
      res.json({ orders: listOrders(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/orders/:id', requireAuth, (req, res) => {
    try {
      res.json({ order: trackOrder(req.user!, req.params.id) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, (req, res) => {
    try {
      const order = cancelOrder(
        req.user!,
        req.params.id,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined
      );
      res.json({ order });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/orders/:id/advance', requireAuth, (req, res) => {
    try {
      const order = advanceOrderStatus(req.user!, req.params.id);
      res.json({ order });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Intelligent Meal Composer ---
  app.post('/api/compose', requireAuth, (req, res) => {
    try {
      const combo = composeMealPlan(req.user!, req.body ?? {});
      res.json({ combo });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Group Ordering (strict auth, membership RBAC, live SSE sync, idempotency, organiser confirmation) ---
  app.get('/api/groups', requireAuth, (req, res) => {
    try {
      res.json({ groups: listGroupCarts(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups', requireAuth, (req, res) => {
    try {
      const idempotencyKey =
        typeof req.headers['x-idempotency-key'] === 'string'
          ? req.headers['x-idempotency-key']
          : typeof req.body?.idempotency_key === 'string'
            ? req.body.idempotency_key
            : undefined;
      const group = createGroupCart(
        req.user!,
        typeof req.body?.title === 'string' ? req.body.title : 'Team Lunch',
        typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined,
        {
          expires_in_minutes: req.body?.expires_in_minutes !== undefined ? Number(req.body.expires_in_minutes) : undefined,
          idempotency_key: idempotencyKey,
        }
      );
      res.status(201).json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/groups/:code', requireAuth, (req, res) => {
    try {
      res.json({ group: getGroupCart(req.params.code, req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/groups/:code/events', requireAuth, (req, res) => {
    try {
      const group = getGroupCart(req.params.code, req.user!);
      const cleanup = subscribeToGroup(req.params.code, req.user!.id, res, group);
      req.on('close', cleanup);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/join', requireAuth, (req, res) => {
    try {
      const inviteToken = typeof req.body?.invite_token === 'string' ? req.body.invite_token : undefined;
      const result = joinGroupCart(req.user!, req.params.code, inviteToken);
      if (result.newly_joined) {
        broadcastGroupEvent(req.params.code, 'user:joined', req.user!.id, result.group);
      }
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/leave', requireAuth, (req, res) => {
    try {
      const out = leaveGroupCart(req.user!, req.params.code);
      try {
        const db = getDb();
        const hostRow = db.prepare('SELECT host_user_id FROM group_carts WHERE code = ?').get(out.group_code) as { host_user_id: string } | undefined;
        if (hostRow) {
          const hostUser = db.prepare('SELECT * FROM users WHERE id = ?').get(hostRow.host_user_id) as Record<string, unknown> | undefined;
          if (hostUser) {
            const refreshed = getGroupCart(out.group_code, {
              ...req.user!,
              id: String(hostUser.id),
              name: String(hostUser.name),
            });
            broadcastGroupEvent(out.group_code, 'user:left', req.user!.id, refreshed);
          }
        }
      } catch {
        // Non-fatal broadcast refresh
      }
      res.json({ ok: out.ok, group_code: out.group_code });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/invite/regenerate', requireAuth, (req, res) => {
    try {
      const group = regenerateGroupInvite(req.user!, req.params.code);
      broadcastGroupEvent(req.params.code, 'invite:regenerated', req.user!.id, group);
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/cancel', requireAuth, (req, res) => {
    try {
      const group = cancelGroupCart(req.user!, req.params.code);
      broadcastGroupEvent(req.params.code, 'group:cancelled', req.user!.id, group);
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/items', requireAuth, (req, res) => {
    try {
      const { dish_id, quantity, expected_version, idempotency_key } = req.body ?? {};
      const headerKey = typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined;
      const group = addGroupCartItem(
        req.params.code,
        undefined,
        String(dish_id ?? ''),
        Number(quantity),
        req.user!,
        {
          expected_version: expected_version !== undefined ? Number(expected_version) : undefined,
          idempotency_key: headerKey ?? (typeof idempotency_key === 'string' ? idempotency_key : undefined),
        }
      );
      broadcastGroupEvent(req.params.code, 'item:added', req.user!.id, group);
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/groups/:code/items/:itemId', requireAuth, (req, res) => {
    try {
      const { quantity, expected_version } = req.body ?? {};
      const group = updateGroupCartItem(
        req.params.code,
        req.params.itemId,
        Number(quantity),
        req.user!,
        { expected_version: expected_version !== undefined ? Number(expected_version) : undefined }
      );
      broadcastGroupEvent(
        req.params.code,
        Number(quantity) === 0 ? 'item:removed' : 'item:updated',
        req.user!.id,
        group
      );
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/groups/:code/items/:itemId', requireAuth, (req, res) => {
    try {
      const expectedVersion =
        req.query.expected_version !== undefined ? Number(req.query.expected_version) : req.body?.expected_version;
      const group = removeGroupCartItem(req.params.code, req.params.itemId, req.user!, {
        expected_version: expectedVersion !== undefined ? Number(expectedVersion) : undefined,
      });
      broadcastGroupEvent(req.params.code, 'item:removed', req.user!.id, group);
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/preview', requireAuth, (req, res) => {
    try {
      const preview = previewGroupOrder(req.user!, req.params.code, {
        delivery_address: typeof req.body?.delivery_address === 'string' ? req.body.delivery_address : undefined,
      });
      res.json({ preview });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/place', requireAuth, (req, res) => {
    try {
      const { confirmation_id, confirm_high_value, idempotency_key } = req.body ?? {};
      const headerKey = typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined;
      const result = placeGroupOrder(req.user!, req.params.code, String(confirmation_id ?? ''), {
        confirm_high_value: Boolean(confirm_high_value),
        idempotency_key: headerKey ?? (typeof idempotency_key === 'string' ? idempotency_key : undefined),
      });
      broadcastGroupEvent(req.params.code, 'group:ordered', req.user!.id, result.group);
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/groups/:code/import', requireAuth, (req, res) => {
    try {
      const cart = importGroupCartToUserCart(req.user!, req.params.code);
      res.json({ cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Official Evaluation Intents & Latest Report ---
  app.get('/api/intents', (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM eval_intents ORDER BY id ASC').all() as Record<string, unknown>[];
    const intents = rows.map((r) => ({
      id: Number(r.id),
      profile: JSON.parse(String(r.profile_json)),
      text: String(r.text),
      expect: JSON.parse(String(r.expect_json)),
    }));
    let latestReport: unknown = null;
    const reportPath = path.resolve(process.cwd(), 'data', 'eval_results.json');
    if (fs.existsSync(reportPath)) {
      try {
        latestReport = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      } catch {
        latestReport = null;
      }
    }
    res.json({ count: intents.length, intents, latest_report: latestReport });
  });

  // --- Genie AI Chat Routes ---
  app.get('/api/genie/sessions', requireAuth, (req, res) => {
    try {
      res.json({ sessions: listChatSessions(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/genie/sessions', requireAuth, (req, res) => {
    try {
      const session = createChatSession(
        req.user!,
        typeof req.body?.title === 'string' ? req.body.title : 'New order chat'
      );
      res.status(201).json({ session });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/genie/sessions/:id/messages', requireAuth, (req, res) => {
    try {
      res.json({ messages: getChatMessages(req.user!, req.params.id) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/genie/sessions/:id', requireAuth, (req, res) => {
    try {
      res.json(deleteChatSession(req.user!, req.params.id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/genie/sessions', requireAuth, (req, res) => {
    try {
      res.json(clearUserChatSessions(req.user!));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/genie/chat', requireAuth, async (req, res) => {
    try {
      const { message, session_id } = req.body ?? {};
      const result = await runGenieTurn(req.user!, String(message ?? ''), session_id);
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Remote Streamable HTTP MCP Server ---
  app.all('/mcp', async (req, res) => {
    await handleMcpRequest(req, res);
  });

  // --- Frontend Serving (Vite Dev Middleware or Static Prod Build) ---
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Twiggy Genie] Server listening on http://0.0.0.0:${PORT}`);
    console.log(`[Twiggy Genie] Remote Streamable HTTP MCP endpoint: http://0.0.0.0:${PORT}/mcp`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
