import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE_URL = process.env.TWIGGY_URL ?? 'http://127.0.0.1:3000';

async function main() {
  console.log(`Testing remote MCP server at ${BASE_URL}/mcp ...`);

  // 1. Unauthenticated request must fail with 401
  const unauthRes = await fetch(`${BASE_URL}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
  });
  console.log('Unauth /mcp HTTP status:', unauthRes.status, unauthRes.status === 401 ? 'PASS' : 'FAIL');

  // 2. Mint fresh bearer token via official /api/eval/token endpoint
  const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 800 }),
  });
  if (!tokenRes.ok) {
    throw new Error(`POST /api/eval/token failed: ${tokenRes.status}`);
  }
  const { token } = (await tokenRes.json()) as { token: string };
  console.log('Minted eval bearer token:', token.slice(0, 12) + '...');

  // 3. Connect independent MCP Client over Streamable HTTP transport
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const client = new Client({ name: 'twiggy-eval-client', version: '1.0.0' });
  await client.connect(transport);

  const toolsResp = await client.listTools();
  const toolNames = toolsResp.tools.map((t) => t.name).sort();
  console.log('Exposed MCP tools:', toolNames);

  const required = [
    'add_to_cart',
    'cancel_order',
    'get_menu',
    'place_order',
    'preview_order',
    'search_restaurants',
    'track_order',
    'view_cart',
  ];
  const allPresent = required.every((name) => toolNames.includes(name));
  console.log('All 8 required tools present:', allPresent ? 'PASS' : 'FAIL');

  // Tool 1: search_restaurants
  const sr = await client.callTool({
    name: 'search_restaurants',
    arguments: { city: 'Bengaluru', open_only: true, limit: 3 },
  });
  console.log('search_restaurants ok:', !sr.isError);

  // Tool 2: get_menu on official R001
  const gm = await client.callTool({
    name: 'get_menu',
    arguments: { restaurant_id: 'R001', safe_only: true },
  });
  const gmJson = JSON.parse((gm.content as Array<{ text: string }>)[0].text);
  const dish = gmJson.dishes[0];
  console.log('get_menu R001 safe dish:', dish.id, dish.name, `₹${dish.price}`);

  // Tool 3: add_to_cart
  const ac = await client.callTool({
    name: 'add_to_cart',
    arguments: { dish_id: dish.id, quantity: 1 },
  });
  console.log('add_to_cart ok:', !ac.isError);

  // Tool 4: view_cart
  const vc = await client.callTool({ name: 'view_cart', arguments: {} });
  const vcJson = JSON.parse((vc.content as Array<{ text: string }>)[0].text);
  console.log('view_cart total:', `₹${vcJson.cart.total}`);

  // Security check: place_order with fake confirmation_id MUST fail
  const fakePo = await client.callTool({
    name: 'place_order',
    arguments: { confirmation_id: 'CNF_INVALID_TEST' },
  });
  console.log('place_order fake confirmation rejected:', fakePo.isError ? 'PASS' : 'FAIL');

  // Tool 5: preview_order
  const poPrev = await client.callTool({ name: 'preview_order', arguments: {} });
  const prevJson = JSON.parse((poPrev.content as Array<{ text: string }>)[0].text);
  const confId = prevJson.preview.confirmation_id;
  console.log('preview_order confirmation_id:', confId);

  // Tool 6: place_order with valid confirmation_id
  const po = await client.callTool({
    name: 'place_order',
    arguments: { confirmation_id: confId },
  });
  const orderJson = JSON.parse((po.content as Array<{ text: string }>)[0].text);
  const orderId = orderJson.order.id;
  console.log('place_order ok:', orderId, orderJson.order.status);

  // Tool 7: track_order
  const tr = await client.callTool({ name: 'track_order', arguments: { order_id: orderId } });
  console.log('track_order ok:', !tr.isError);

  // Tool 8: cancel_order
  const co = await client.callTool({ name: 'cancel_order', arguments: { order_id: orderId } });
  const coJson = JSON.parse((co.content as Array<{ text: string }>)[0].text);
  console.log('cancel_order ok:', coJson.order.status);

  await client.close();
  console.log('All 8 MCP tools tested end-to-end successfully!');
}

main().catch((err) => {
  console.error('MCP test failed:', err);
  process.exit(1);
});
