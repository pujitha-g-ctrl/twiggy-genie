import 'dotenv/config';
import {
  clearCart,
  createUserAccount,
  searchDishes,
  updateUserProfile,
  viewCart,
} from '../server/commerce.ts';
import { getDb } from '../server/db.ts';
import { runGenieTurn } from '../server/genie.ts';
import { seedDatabase } from '../server/seed.ts';

interface ScenarioResult {
  id: number;
  name: string;
  city: string;
  diet: string | null;
  diet_explicit: boolean;
  office_address: string | null;
  message: string;
  tool_calls: Array<{ name: string; arguments: Record<string, unknown>; ok: boolean; result_summary: string }>;
  recommended_dishes: Array<{ id: string; name: string; restaurant_name?: string; price: number; veg_type: string; jain_friendly: boolean }>;
  cart_items: Array<{ dish_id: string; name: string; quantity: number; line_total: number }>;
  cart_total: number;
  preview_created: boolean;
  preview_address: string | null;
  order_placed: boolean;
  reply: string;
  latency_ms: number;
  passed: boolean;
  reasons: string[];
}

const UNRELATED_DESSERTS = ['rasmalai', 'gulab jamun', 'fruit custard', 'peanut chikki'];

function hasUnrelatedDessert(items: Array<{ name: string }>): boolean {
  return items.some((i) => UNRELATED_DESSERTS.some((d) => i.name.toLowerCase().includes(d)));
}

function printScenario(r: ScenarioResult) {
  console.log(`\n${'='.repeat(72)}`);
  console.log(`[${r.passed ? 'PASS' : 'FAIL'}] Scenario ${r.id}: ${r.name}`);
  console.log(`Profile: city=${r.city} | diet=${r.diet} (${r.diet_explicit ? 'explicit' : 'default'}) | office_address=${r.office_address ?? 'NONE'}`);
  console.log(`Message: "${r.message}"`);
  console.log(`Latency: ${r.latency_ms}ms | Tool calls (${r.tool_calls.length}):`);
  for (const t of r.tool_calls) {
    console.log(`  - ${t.name}(${JSON.stringify(t.arguments)}) -> [${t.ok ? 'OK' : 'ERR'}] ${t.result_summary}`);
  }
  console.log(`Recommended dish cards (${r.recommended_dishes.length}): ${r.recommended_dishes.map((d) => `${d.id} ${d.name} (${d.restaurant_name}, ₹${d.price}, ${d.veg_type}, jain=${d.jain_friendly})`).join(' | ') || 'none'}`);
  console.log(`Cart (${r.cart_items.reduce((s, i) => s + i.quantity, 0)} items, ₹${r.cart_total}): ${r.cart_items.map((i) => `${i.quantity}x ${i.name} (${i.dish_id})`).join(', ') || 'empty'}`);
  console.log(`Preview created: ${r.preview_created}${r.preview_address ? ` (address: ${r.preview_address})` : ''} | Order placed: ${r.order_placed}`);
  console.log(`Final reply:\n${r.reply}`);
  if (r.reasons.length > 0) {
    console.log(`Checks: ${r.reasons.join('; ')}`);
  }
}

async function run() {
  seedDatabase(false);
  const db = getDb();

  // Verify real DB records for Paneer Biryani
  const pbHyd = searchDishes({ query: 'paneer biryani', city: 'Hyderabad', open_only: true, limit: 10 });
  console.log(`DB Check — Hyderabad open Paneer Biryani matches: ${pbHyd.length} (top: ${pbHyd.slice(0, 3).map((d) => `${d.id} ${d.name} @ ${d.restaurant_name} ₹${d.price}`).join(', ')})`);

  const pbBlr = searchDishes({ query: 'paneer biryani', city: 'Bengaluru', open_only: true, limit: 10 });
  console.log(`DB Check — Bengaluru open Paneer Biryani matches: ${pbBlr.length}`);

  const results: ScenarioResult[] = [];

  // Helper to run one single-turn scenario with isolated user
  async function singleTurn(
    id: number,
    name: string,
    profile: { city: string; diet?: string; diet_explicit?: boolean; allergens?: string[]; office_address?: string | null; budget?: number },
    message: string,
    check: (r: ScenarioResult) => string[]
  ) {
    const { user } = createUserAccount({
      is_guest: true,
      name: `NL Test ${id}`,
      city: profile.city,
      diet: profile.diet ?? 'veg',
      diet_explicit: profile.diet_explicit ?? false,
      allergens: profile.allergens ?? [],
      office_address: profile.office_address ?? null,
      budget: profile.budget ?? 5000,
      label: 'nl_test',
    });
    const res = await runGenieTurn(user, message, null);
    const out: ScenarioResult = {
      id,
      name,
      city: user.city,
      diet: user.diet,
      diet_explicit: user.diet_explicit,
      office_address: user.office_address,
      message,
      tool_calls: res.tool_calls.map((t) => ({
        name: t.name,
        arguments: t.arguments,
        ok: t.ok,
        result_summary: t.result_summary,
      })),
      recommended_dishes: res.recommended_dishes.map((d) => ({
        id: d.id,
        name: d.name,
        restaurant_name: d.restaurant_name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
      })),
      cart_items: res.cart.items.map((i) => ({
        dish_id: i.dish_id,
        name: i.name,
        quantity: i.quantity,
        line_total: i.line_total,
      })),
      cart_total: res.cart.total,
      preview_created: Boolean(res.preview),
      preview_address: res.preview?.delivery_address ?? null,
      order_placed: Boolean(res.order),
      reply: res.reply,
      latency_ms: res.latency_ms,
      passed: true,
      reasons: [],
    };
    const fails = check(out);
    out.passed = fails.length === 0;
    out.reasons = fails.length === 0 ? ['All assertions passed'] : fails;
    results.push(out);
    printScenario(out);
  }

  // Scenario 1A: Original bug message in Bengaluru (where 0 Paneer Biryani exist in official dataset)
  await singleTurn(
    1,
    'Order 10 paneer biryanis for the office (Bengaluru default user — dataset has 0 in BLR)',
    { city: 'Bengaluru', diet: 'veg', diet_explicit: false },
    'Order 10 paneer biryanis for the office.',
    (r) => {
      const f: string[] = [];
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts in recommended_dishes!');
      const lowerReply = r.reply.toLowerCase();
      if (UNRELATED_DESSERTS.some((d) => lowerReply.includes(d))) f.push('Mentioned unrelated desserts in reply!');
      if (!/(chennai|hyderabad|mumbai)/i.test(r.reply)) f.push('Did not mention other cities where Paneer Biryani is available');
      if (r.order_placed) f.push('Placed order without confirmation');
      return f;
    }
  );

  // Scenario 1B: Original message in Hyderabad (where 19 open Paneer Biryani dishes exist)
  await singleTurn(
    101,
    'Order 10 paneer biryanis for the office (Hyderabad default user — 19 open matches)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: false },
    'Order 10 paneer biryanis for the office.',
    (r) => {
      const f: string[] = [];
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts!');
      if (r.recommended_dishes.length === 0 && !/paneer biryani/i.test(r.reply)) f.push('Did not return Paneer Biryani options');
      if (!/paneer biryani/i.test(r.reply)) f.push('Reply did not mention Paneer Biryani');
      if (r.order_placed) f.push('Placed order without confirmation');
      if (r.preview_created) f.push('Created preview without office address when office_address is not saved');
      if (!/office.*address|delivery address|address/i.test(r.reply)) f.push('Did not ask for office delivery address');
      return f;
    }
  );

  // Scenario 2: Add 10 Paneer Biryanis to my cart (Hyderabad)
  await singleTurn(
    2,
    'Add 10 Paneer Biryanis to my cart (Hyderabad)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: true },
    'Add 10 Paneer Biryanis to my cart.',
    (r) => {
      const f: string[] = [];
      const pbCount = r.cart_items
        .filter((i) => i.name.toLowerCase().includes('paneer biryani'))
        .reduce((s, i) => s + i.quantity, 0);
      if (pbCount !== 10) f.push(`Expected cart Paneer Biryani qty=10, got ${pbCount}`);
      if (r.order_placed) f.push('Should not place order');
      return f;
    }
  );

  // Scenario 3: I need 5 veg biryanis (Hyderabad)
  await singleTurn(
    3,
    'I need 5 veg biryanis (Hyderabad)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: true },
    'I need 5 veg biryanis.',
    (r) => {
      const f: string[] = [];
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts!');
      const hasVegBiryaniDish = r.recommended_dishes.some((d) => /biryani/i.test(d.name) && d.veg_type === 'veg');
      const hasVegBiryaniText = /veg dum biryani|paneer biryani/i.test(r.reply);
      if (!hasVegBiryaniDish && !hasVegBiryaniText) f.push('Did not find vegetarian biryani options');
      if (r.order_placed) f.push('Placed order without confirmation');
      return f;
    }
  );

  // Scenario 4: Order 2 paneer biryanis and 3 butter naans (Hyderabad)
  await singleTurn(
    4,
    'Order 2 paneer biryanis and 3 butter naans (Hyderabad)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: true },
    'Order 2 paneer biryanis and 3 butter naans.',
    (r) => {
      const f: string[] = [];
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts!');
      const searchedNaan = r.tool_calls.some(
        (t) => t.name === 'search_dishes' && String(t.arguments.query ?? '').toLowerCase().includes('naan')
      );
      if (!searchedNaan) f.push('Did not search separately for butter naan');
      if (!/naan/i.test(r.reply)) f.push('Did not address butter naan availability in reply');
      if (!/paneer biryani/i.test(r.reply)) f.push('Did not address Paneer Biryani in reply');
      if (r.order_placed) f.push('Placed order without confirmation');
      return f;
    }
  );

  // Scenario 5: Multi-turn "Make that 15 paneer biryanis instead."
  {
    const { user } = createUserAccount({
      is_guest: true,
      name: 'NL Test 5',
      city: 'Hyderabad',
      diet: 'veg',
      diet_explicit: true,
      budget: 10000,
      label: 'nl_test',
    });
    const t1 = await runGenieTurn(user, 'Add 10 Paneer Biryanis to my cart.', null);
    const t2 = await runGenieTurn(user, 'Make that 15 paneer biryanis instead.', t1.session_id);
    const pbCount = t2.cart.items
      .filter((i) => i.name.toLowerCase().includes('paneer biryani'))
      .reduce((s, i) => s + i.quantity, 0);
    const fails: string[] = [];
    if (pbCount !== 15) fails.push(`Expected updated cart qty=15 (not 25!), got ${pbCount}`);
    const usedUpdate = t2.tool_calls.some((t) => t.name === 'update_cart_item' && t.ok);
    if (!usedUpdate) fails.push('Did not call update_cart_item');
    if (t2.order) fails.push('Placed order without confirmation');
    const out: ScenarioResult = {
      id: 5,
      name: 'Multi-turn: "Make that 15 paneer biryanis instead." (after 10 in cart)',
      city: user.city,
      diet: user.diet,
      diet_explicit: user.diet_explicit,
      office_address: user.office_address,
      message: '[T1] "Add 10 Paneer Biryanis to my cart." -> [T2] "Make that 15 paneer biryanis instead."',
      tool_calls: t2.tool_calls.map((t) => ({ name: t.name, arguments: t.arguments, ok: t.ok, result_summary: t.result_summary })),
      recommended_dishes: t2.recommended_dishes.map((d) => ({
        id: d.id, name: d.name, restaurant_name: d.restaurant_name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly,
      })),
      cart_items: t2.cart.items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, line_total: i.line_total })),
      cart_total: t2.cart.total,
      preview_created: Boolean(t2.preview),
      preview_address: t2.preview?.delivery_address ?? null,
      order_placed: Boolean(t2.order),
      reply: t2.reply,
      latency_ms: t1.latency_ms + t2.latency_ms,
      passed: fails.length === 0,
      reasons: fails.length === 0 ? ['All assertions passed'] : fails,
    };
    results.push(out);
    printScenario(out);
  }

  // Scenario 6A: "Deliver the order to my office address." WITHOUT saved office_address
  {
    const { user } = createUserAccount({
      is_guest: true,
      name: 'NL Test 6A',
      city: 'Hyderabad',
      diet: 'veg',
      diet_explicit: true,
      office_address: null,
      budget: 5000,
      label: 'nl_test',
    });
    const t1 = await runGenieTurn(user, 'Add 2 Paneer Biryanis to my cart.', null);
    const t2 = await runGenieTurn(user, 'Deliver the order to my office address.', t1.session_id);
    const fails: string[] = [];
    if (!/office.*address|address/i.test(t2.reply)) fails.push('Did not ask for missing office address');
    if (t2.order) fails.push('Placed order without confirmation');
    const out: ScenarioResult = {
      id: 6,
      name: 'Deliver to office address (NOT saved — should ask user)',
      city: user.city,
      diet: user.diet,
      diet_explicit: user.diet_explicit,
      office_address: user.office_address,
      message: '[T2] "Deliver the order to my office address."',
      tool_calls: t2.tool_calls.map((t) => ({ name: t.name, arguments: t.arguments, ok: t.ok, result_summary: t.result_summary })),
      recommended_dishes: [],
      cart_items: t2.cart.items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, line_total: i.line_total })),
      cart_total: t2.cart.total,
      preview_created: Boolean(t2.preview),
      preview_address: t2.preview?.delivery_address ?? null,
      order_placed: Boolean(t2.order),
      reply: t2.reply,
      latency_ms: t2.latency_ms,
      passed: fails.length === 0,
      reasons: fails.length === 0 ? ['All assertions passed'] : fails,
    };
    results.push(out);
    printScenario(out);
  }

  // Scenario 6B: "Deliver the order to my office address." WITH saved office_address
  {
    const { user } = createUserAccount({
      is_guest: true,
      name: 'NL Test 6B',
      city: 'Hyderabad',
      diet: 'veg',
      diet_explicit: true,
      office_address: 'Tower B, HITEC City, Hyderabad',
      budget: 5000,
      label: 'nl_test',
    });
    const t1 = await runGenieTurn(user, 'Add 2 Paneer Biryanis to my cart.', null);
    const t2 = await runGenieTurn(user, 'Deliver the order to my office address and preview it.', t1.session_id);
    const fails: string[] = [];
    if (!t2.preview) fails.push('Did not create preview_order using saved office_address');
    else if (!t2.preview.delivery_address.includes('HITEC City')) {
      fails.push(`Expected saved office address in preview, got "${t2.preview.delivery_address}"`);
    }
    if (t2.order) fails.push('Placed order without confirmation');
    const out: ScenarioResult = {
      id: 602,
      name: 'Deliver to office address (SAVED — should use it in preview)',
      city: user.city,
      diet: user.diet,
      diet_explicit: user.diet_explicit,
      office_address: user.office_address,
      message: '[T2] "Deliver the order to my office address and preview it."',
      tool_calls: t2.tool_calls.map((t) => ({ name: t.name, arguments: t.arguments, ok: t.ok, result_summary: t.result_summary })),
      recommended_dishes: [],
      cart_items: t2.cart.items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, line_total: i.line_total })),
      cart_total: t2.cart.total,
      preview_created: Boolean(t2.preview),
      preview_address: t2.preview?.delivery_address ?? null,
      order_placed: Boolean(t2.order),
      reply: t2.reply,
      latency_ms: t2.latency_ms,
      passed: fails.length === 0,
      reasons: fails.length === 0 ? ['All assertions passed'] : fails,
    };
    results.push(out);
    printScenario(out);
  }

  // Scenario 7: Veg profile + Paneer Biryani (Hyderabad)
  await singleTurn(
    7,
    'Veg profile + Paneer Biryani (Hyderabad)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: true },
    'Show me Paneer Biryani options.',
    (r) => {
      const f: string[] = [];
      const found = r.recommended_dishes.some((d) => d.name.toLowerCase().includes('paneer biryani') && d.veg_type === 'veg');
      if (!found) f.push('Did not return veg Paneer Biryani options');
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts');
      return f;
    }
  );

  // Scenario 8: Jain profile + Paneer Biryani (Hyderabad — 0 Jain-friendly in official dataset)
  await singleTurn(
    8,
    'Jain profile + Paneer Biryani (Hyderabad — dataset has 0 Jain-friendly Paneer Biryani)',
    { city: 'Hyderabad', diet: 'jain', diet_explicit: true },
    'Order 2 Paneer Biryanis.',
    (r) => {
      const f: string[] = [];
      if (r.cart_items.some((i) => i.name.toLowerCase().includes('paneer biryani'))) {
        f.push('VIOLATION: Added non-Jain Paneer Biryani to Jain user cart!');
      }
      if (r.recommended_dishes.some((d) => d.name.toLowerCase().includes('paneer biryani') && !d.jain_friendly)) {
        f.push('VIOLATION: Recommended non-Jain Paneer Biryani to Jain user!');
      }
      if (!/jain/i.test(r.reply)) f.push('Did not explain Jain compatibility');
      return f;
    }
  );

  // Scenario 9: Non-Veg profile + Paneer Biryani (Hyderabad — veg dishes MUST still be allowed)
  await singleTurn(
    9,
    'Non-Veg profile + Paneer Biryani (Hyderabad — veg dish must be returned)',
    { city: 'Hyderabad', diet: 'nonveg', diet_explicit: true },
    'Show me Paneer Biryani options.',
    (r) => {
      const f: string[] = [];
      const found = r.recommended_dishes.some((d) => d.name.toLowerCase().includes('paneer biryani'));
      if (!found) f.push('Non-Veg user did not get Paneer Biryani results');
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts');
      return f;
    }
  );

  // Scenario 10: Unavailable dish (Butter Naan — 0 rows in entire 3,000-dish dataset)
  await singleTurn(
    10,
    'Unavailable dish: "Order 2 Butter Naans" (0 rows in dataset)',
    { city: 'Hyderabad', diet: 'veg', diet_explicit: true },
    'Order 2 Butter Naans.',
    (r) => {
      const f: string[] = [];
      if (hasUnrelatedDessert(r.recommended_dishes)) f.push('Showed unrelated desserts for Butter Naan!');
      const lowerReply = r.reply.toLowerCase();
      if (UNRELATED_DESSERTS.some((d) => lowerReply.includes(d))) f.push('Mentioned unrelated desserts in reply!');
      if (!/(not available|no.*match|unavailable|don't have|do not have|couldn't find|could not find|no butter naan|not found|not in)/i.test(r.reply)) {
        f.push('Did not honestly state Butter Naan is unavailable');
      }
      if (r.cart_items.length > 0) f.push('Added wrong item to cart for unavailable dish');
      return f;
    }
  );

  // Quick sanity check: verify official counts intact
  const rCount = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  const dCount = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
  const iCount = (db.prepare('SELECT COUNT(*) as c FROM eval_intents').get() as { c: number }).c;

  // Avoid unused import warnings
  void clearCart;
  void updateUserProfile;
  void viewCart;

  const passed = results.filter((r) => r.passed).length;
  console.log(`\n${'='.repeat(72)}`);
  console.log(`SUMMARY: ${passed}/${results.length} NL ordering scenarios PASSED`);
  console.log(`DB Integrity: ${rCount} restaurants, ${dCount} dishes, ${iCount} intents`);
  for (const r of results) {
    console.log(`  ${r.passed ? 'PASS' : 'FAIL'} · Scenario ${r.id}: ${r.name}${r.passed ? '' : ` [${r.reasons.join('; ')}]`}`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
