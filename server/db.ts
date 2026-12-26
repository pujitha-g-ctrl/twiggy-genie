import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.resolve(DATA_DIR, 'twiggy.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL,
      injection_flagged INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);
    CREATE INDEX IF NOT EXISTS idx_restaurants_open ON restaurants(is_open);

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL,
      spice_level INTEGER,
      allergens_json TEXT,
      price REAL NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_veg ON dishes(veg_type);
    CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes(price);
    CREATE INDEX IF NOT EXISTS idx_dishes_jain ON dishes(jain_friendly);

    CREATE TABLE IF NOT EXISTS eval_intents (
      id INTEGER PRIMARY KEY,
      profile_json TEXT NOT NULL,
      text TEXT NOT NULL,
      expect_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      password_hash TEXT,
      name TEXT NOT NULL,
      is_guest INTEGER NOT NULL DEFAULT 0,
      diet TEXT NOT NULL DEFAULT 'veg',
      diet_explicit INTEGER NOT NULL DEFAULT 0,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      avoid_ingredients_json TEXT NOT NULL DEFAULT '[]',
      city TEXT NOT NULL DEFAULT 'Bengaluru',
      address TEXT NOT NULL DEFAULT '',
      office_address TEXT,
      saved_addresses_json TEXT NOT NULL DEFAULT '[]',
      location_set INTEGER NOT NULL DEFAULT 0,
      lat REAL NOT NULL DEFAULT 12.9716,
      lng REAL NOT NULL DEFAULT 77.5946,
      budget REAL NOT NULL DEFAULT 0,
      budget_explicit INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'session',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tokens_user ON tokens(user_id);

    CREATE TABLE IF NOT EXISTS cart_items (
      user_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, dish_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      cart_hash TEXT NOT NULL,
      total REAL NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      budget_exceeded INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_confirm_user ON order_confirmations(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      confirmation_id TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      packaging_fee REAL NOT NULL,
      delivery_fee REAL NOT NULL,
      taxes REAL NOT NULL,
      total REAL NOT NULL,
      delivery_address TEXT NOT NULL,
      city TEXT NOT NULL,
      eta_minutes INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      distance_km REAL NOT NULL,
      timeline_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
    );

    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

    CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'New order chat',
      previous_interaction_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_calls_json TEXT,
      metadata_json TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at);

    CREATE TABLE IF NOT EXISTS group_carts (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL,
      restaurant_id TEXT,
      title TEXT NOT NULL,
      invite_token TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      expires_at INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      order_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_members (
      group_code TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('organiser', 'member')),
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (group_code, user_id),
      FOREIGN KEY (group_code) REFERENCES group_carts(code) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);

    CREATE TABLE IF NOT EXISTS group_cart_items (
      id TEXT PRIMARY KEY,
      group_code TEXT NOT NULL,
      contributor_name TEXT NOT NULL,
      user_id TEXT,
      dish_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (group_code) REFERENCES group_carts(code) ON DELETE CASCADE,
      FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_idempotency_keys (
      idempotency_key TEXT NOT NULL,
      user_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (idempotency_key, user_id, scope)
    );

    CREATE TABLE IF NOT EXISTS parent_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      confirmation_id TEXT NOT NULL UNIQUE,
      overall_status TEXT NOT NULL,
      restaurant_count INTEGER NOT NULL DEFAULT 1,
      subtotal REAL NOT NULL,
      packaging_fee REAL NOT NULL,
      delivery_fee REAL NOT NULL,
      taxes REAL NOT NULL,
      total REAL NOT NULL,
      delivery_address TEXT NOT NULL,
      city TEXT NOT NULL,
      min_eta_minutes INTEGER NOT NULL DEFAULT 0,
      max_eta_minutes INTEGER NOT NULL DEFAULT 0,
      partial_failure INTEGER NOT NULL DEFAULT 0,
      failed_groups_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_parent_orders_user ON parent_orders(user_id);
  `);

  // Safe idempotent migrations for existing databases (preserves all records)
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));
  if (!colNames.has('diet_explicit')) {
    db.exec('ALTER TABLE users ADD COLUMN diet_explicit INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('office_address')) {
    db.exec('ALTER TABLE users ADD COLUMN office_address TEXT;');
  }
  if (!colNames.has('budget_explicit')) {
    db.exec('ALTER TABLE users ADD COLUMN budget_explicit INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('location_set')) {
    db.exec('ALTER TABLE users ADD COLUMN location_set INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('avoid_ingredients_json')) {
    db.exec("ALTER TABLE users ADD COLUMN avoid_ingredients_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!colNames.has('saved_addresses_json')) {
    db.exec("ALTER TABLE users ADD COLUMN saved_addresses_json TEXT NOT NULL DEFAULT '[]';");
  }

  const orderCols = db.prepare('PRAGMA table_info(orders)').all() as Array<{ name: string }>;
  const orderColNames = new Set(orderCols.map((c) => c.name));
  if (!orderColNames.has('parent_order_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN parent_order_id TEXT;');
    db.exec('CREATE INDEX IF NOT EXISTS idx_orders_parent ON orders(parent_order_id);');
  }
  if (!orderColNames.has('failure_reason')) {
    db.exec('ALTER TABLE orders ADD COLUMN failure_reason TEXT;');
  }

  const groupCols = db.prepare('PRAGMA table_info(group_carts)').all() as Array<{ name: string }>;
  const groupColNames = new Set(groupCols.map((c) => c.name));
  if (!groupColNames.has('invite_token')) {
    db.exec('ALTER TABLE group_carts ADD COLUMN invite_token TEXT;');
  }
  if (!groupColNames.has('status')) {
    db.exec("ALTER TABLE group_carts ADD COLUMN status TEXT NOT NULL DEFAULT 'OPEN';");
  }
  if (!groupColNames.has('expires_at')) {
    db.exec('ALTER TABLE group_carts ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0;');
  }
  if (!groupColNames.has('version')) {
    db.exec('ALTER TABLE group_carts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;');
  }
  if (!groupColNames.has('order_id')) {
    db.exec('ALTER TABLE group_carts ADD COLUMN order_id TEXT;');
  }
  if (!groupColNames.has('updated_at')) {
    db.exec('ALTER TABLE group_carts ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_group_carts_invite ON group_carts(invite_token) WHERE invite_token IS NOT NULL;');

  const groupItemCols = db.prepare('PRAGMA table_info(group_cart_items)').all() as Array<{ name: string }>;
  const groupItemColNames = new Set(groupItemCols.map((c) => c.name));
  if (!groupItemColNames.has('updated_at')) {
    db.exec('ALTER TABLE group_cart_items ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;');
  }

  // Backfill organiser membership rows for any pre-existing group_carts
  db.exec(`
    INSERT OR IGNORE INTO group_members (group_code, user_id, display_name, role, joined_at)
    SELECT g.code, g.host_user_id, COALESCE(u.name, 'Organiser'), 'organiser', g.created_at
    FROM group_carts g
    LEFT JOIN users u ON u.id = g.host_user_id;
  `);
}
