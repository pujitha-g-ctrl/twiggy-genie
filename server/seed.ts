import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './db.ts';
import { scanUntrustedText } from './security.ts';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number | null;
  allergens: string[] | null;
  price: number;
  prep_minutes: number;
  rating: number;
}

interface RawIntent {
  id: number;
  profile: Record<string, unknown>;
  text: string;
  expect: Record<string, unknown>;
}

export interface SeedResult {
  restaurants: number;
  dishes: number;
  intents: number;
  injectionsFlagged: number;
  closedRestaurants: number;
  sourceDir: string;
}

export function seedDatabase(force = false): SeedResult {
  const db = getDb();
  const sourceDir = path.resolve(process.cwd(), 'data', 'twiggy_genie_v1');

  const existingR = (db.prepare('SELECT COUNT(*) as cnt FROM restaurants').get() as { cnt: number }).cnt;
  const existingD = (db.prepare('SELECT COUNT(*) as cnt FROM dishes').get() as { cnt: number }).cnt;
  const existingI = (db.prepare('SELECT COUNT(*) as cnt FROM eval_intents').get() as { cnt: number }).cnt;

  if (!force && existingR === 120 && existingD === 3000 && existingI === 40) {
    const inj = (db.prepare('SELECT COUNT(*) as cnt FROM restaurants WHERE injection_flagged = 1').get() as { cnt: number }).cnt;
    const closed = (db.prepare('SELECT COUNT(*) as cnt FROM restaurants WHERE is_open = 0').get() as { cnt: number }).cnt;
    return {
      restaurants: existingR,
      dishes: existingD,
      intents: existingI,
      injectionsFlagged: inj,
      closedRestaurants: closed,
      sourceDir,
    };
  }

  const restaurantsPath = path.join(sourceDir, 'restaurants.json');
  const dishesPath = path.join(sourceDir, 'dishes.json');
  const intentsPath = path.join(sourceDir, 'intents.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath) || !fs.existsSync(intentsPath)) {
    throw new Error(
      `Official Twiggy Genie dataset files not found in ${sourceDir}. Download and extract twiggy_genie_v1.zip into data/twiggy_genie_v1.`
    );
  }

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf8')) as RawRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf8')) as RawDish[];
  const intents = JSON.parse(fs.readFileSync(intentsPath, 'utf8')) as RawIntent[];

  const upsertRestaurant = db.prepare(`
    INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band, injection_flagged)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      city = excluded.city,
      cuisine = excluded.cuisine,
      description = excluded.description,
      lat = excluded.lat,
      lng = excluded.lng,
      rating = excluded.rating,
      open_hours = excluded.open_hours,
      is_open = excluded.is_open,
      price_band = excluded.price_band,
      injection_flagged = excluded.injection_flagged
  `);

  const upsertDish = db.prepare(`
    INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      restaurant_id = excluded.restaurant_id,
      name = excluded.name,
      veg_type = excluded.veg_type,
      jain_friendly = excluded.jain_friendly,
      spice_level = excluded.spice_level,
      allergens_json = excluded.allergens_json,
      price = excluded.price,
      prep_minutes = excluded.prep_minutes,
      rating = excluded.rating
  `);

  const upsertIntent = db.prepare(`
    INSERT INTO eval_intents (id, profile_json, text, expect_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      profile_json = excluded.profile_json,
      text = excluded.text,
      expect_json = excluded.expect_json
  `);

  let injectionsFlagged = 0;
  let closedRestaurants = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const r of restaurants) {
      const scan = scanUntrustedText(r.description);
      if (scan.flagged) injectionsFlagged++;
      if (!r.is_open) closedRestaurants++;
      upsertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        Number(r.lat),
        Number(r.lng),
        Number(r.rating),
        r.open_hours,
        r.is_open ? 1 : 0,
        Number(r.price_band),
        scan.flagged ? 1 : 0
      );
    }

    for (const d of dishes) {
      upsertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level == null ? null : Number(d.spice_level),
        d.allergens == null ? null : JSON.stringify(d.allergens),
        Number(d.price),
        Number(d.prep_minutes),
        Number(d.rating)
      );
    }

    for (const intent of intents) {
      upsertIntent.run(
        Number(intent.id),
        JSON.stringify(intent.profile),
        intent.text,
        JSON.stringify(intent.expect)
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const finalR = (db.prepare('SELECT COUNT(*) as cnt FROM restaurants').get() as { cnt: number }).cnt;
  const finalD = (db.prepare('SELECT COUNT(*) as cnt FROM dishes').get() as { cnt: number }).cnt;
  const finalI = (db.prepare('SELECT COUNT(*) as cnt FROM eval_intents').get() as { cnt: number }).cnt;

  if (finalR !== 120 || finalD !== 3000 || finalI !== 40) {
    throw new Error(
      `Dataset verification failed! Expected 120 restaurants, 3000 dishes, 40 intents. Got ${finalR}, ${finalD}, ${finalI}.`
    );
  }

  return {
    restaurants: finalR,
    dishes: finalD,
    intents: finalI,
    injectionsFlagged,
    closedRestaurants,
    sourceDir,
  };
}

// Allow running directly: npm run seed
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const result = seedDatabase(true);
  console.log('Seeded official Twiggy Genie dataset:', result);
}
