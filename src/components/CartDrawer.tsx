import { useEffect, useState } from 'react';
import { AlertTriangle, Briefcase, CheckCircle2, Home, MapPin, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { dietShortLabel } from '../lib/media';
import type { CartDTO, DeliveryLocation, OrderDTO, OrderPreviewDTO, UserProfile } from '../types';
import { DishThumbnail, CuisineVisual } from './CuisineVisual';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  token: string | null;
  location: DeliveryLocation;
  cart: CartDTO | null;
  onCartChange: (cart: CartDTO) => void;
  onOrderPlaced: (order: OrderDTO) => void;
  onRequireAuth: () => void;
}

export function CartDrawer({
  open,
  onClose,
  user,
  token,
  location,
  cart,
  onCartChange,
  onOrderPlaced,
  onRequireAuth,
}: CartDrawerProps) {
  const [address, setAddress] = useState(location.address || user?.address || '');
  const [preview, setPreview] = useState<OrderPreviewDTO | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAddress(location.address || user?.address || '');
  }, [location.address, user?.address]);

  useEffect(() => {
    // Invalidate preview if cart mutates
    setPreview(null);
    setHighValueAck(false);
  }, [cart?.total, cart?.item_count, cart?.restaurant_count]);

  if (!open) return null;

  async function handleQty(dishId: string, qty: number) {
    if (!token) return onRequireAuth();
    setError(null);
    setBusy(true);
    try {
      const res = await api.updateCartItem(token, dishId, qty);
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update cart item.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveGroup(restaurantId: string) {
    if (!token) return onRequireAuth();
    setError(null);
    setBusy(true);
    try {
      const res = await api.removeCartRestaurant(token, restaurantId);
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove restaurant group.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.clearCart(token);
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear cart.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    if (!token) return onRequireAuth();
    setError(null);
    setBusy(true);
    try {
      const res = await api.previewOrder(token, address.trim() || undefined);
      setPreview(res.preview);
      setHighValueAck(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceOrder() {
    if (!token || !preview) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.placeOrder(token, preview.confirmation_id, highValueAck);
      setPreview(null);
      const updatedCart = await api.getCart(token);
      onCartChange(updatedCart.cart);
      onOrderPlaced(res.order);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order could not be placed.');
    } finally {
      setBusy(false);
    }
  }

  const quickAddresses: Array<{ label: string; addr: string; kind: 'home' | 'office' | 'other' }> = [];
  if (user?.address) quickAddresses.push({ label: 'Primary', addr: user.address, kind: 'home' });
  if (user?.office_address) quickAddresses.push({ label: 'Office', addr: user.office_address, kind: 'office' });
  for (const s of user?.saved_addresses ?? []) {
    if (!quickAddresses.some((q) => q.addr === s.address)) {
      quickAddresses.push({
        label: s.label,
        addr: s.address,
        kind: s.label.toLowerCase() === 'office' ? 'office' : s.label.toLowerCase() === 'home' ? 'home' : 'other',
      });
    }
  }

  const groups = cart?.groups && cart.groups.length > 0
    ? cart.groups
    : cart?.restaurant
      ? [
          {
            restaurant: cart.restaurant,
            items: cart.items,
            item_count: cart.item_count,
            subtotal: cart.subtotal,
            packaging_fee: cart.packaging_fee,
            delivery_fee: cart.delivery_fee,
            taxes: cart.taxes,
            total: cart.total,
            warnings: [],
          },
        ]
      : [];
  const allOpen = groups.every((g) => g.restaurant.is_open);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#1F1D1B]/45 backdrop-blur-[2px]">
      <div
        className="flex h-full w-full max-w-md flex-col bg-[#FFFBF7] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Cart and checkout"
      >
        <div className="flex items-center justify-between border-b border-[#EFE3DA] bg-white px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1F1D1B]">Your cart</h2>
            {groups.length > 1 ? (
              <p className="mt-0.5 text-xs font-medium text-[#5C534E]">
                {groups.length} restaurants · ETA {cart?.min_eta_minutes}–{cart?.max_eta_minutes} min
              </p>
            ) : cart?.restaurant ? (
              <p className="mt-0.5 text-xs font-medium text-[#5C534E]">
                {cart.restaurant.name} · {cart.restaurant.eta_minutes} min ETA
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="rounded-xl p-1.5 text-[#5C534E] transition-colors hover:bg-[#FFF0F2] hover:text-[#F04E5C]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto px-6 py-5">
          {!user ? (
            <div className="rounded-2xl border border-[#EFE3DA] bg-white px-6 py-12 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF0F2] text-[#F04E5C]">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#1F1D1B]">Sign in to build your order</p>
              <p className="mt-1 text-xs text-[#5C534E]">
                Your cart syncs automatically between the storefront and Genie assistant.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="mt-5 rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A]"
              >
                Sign in or start as guest
              </button>
            </div>
          ) : !cart || cart.items.length === 0 ? (
            <div className="rounded-2xl border border-[#EFE3DA] bg-white px-6 py-14 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF2E6] text-[#F97316]">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#1F1D1B]">Your cart is empty</p>
              <p className="mt-1 text-xs text-[#5C534E]">
                Add dishes from one or multiple open restaurants, or ask Genie to assemble your order.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Restaurant-grouped cart cards */}
              {groups.map((g) => (
                <div
                  key={g.restaurant.id}
                  className="rounded-2xl border border-[#EFE3DA] bg-white p-3.5 shadow-xs"
                >
                  <div className="flex items-center gap-3 border-b border-[#EFE3DA] pb-2.5">
                    <CuisineVisual
                      cuisine={g.restaurant.cuisine}
                      alt={g.restaurant.name}
                      restaurantId={g.restaurant.id}
                      className="h-11 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#1F1D1B]">{g.restaurant.name}</p>
                      <p className="text-[11px] text-[#5C534E]">
                        <span className="font-medium text-[#C2410C]">{g.restaurant.eta_minutes} min ETA</span> · {g.restaurant.distance_km} km
                        {!g.restaurant.is_open && (
                          <span className="ml-1.5 rounded bg-[#FEF2F2] px-1.5 py-0.5 font-semibold text-[#B42318]">Closed</span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveGroup(g.restaurant.id)}
                      title={`Remove all items from ${g.restaurant.name}`}
                      aria-label={`Remove ${g.restaurant.name}`}
                      className="rounded-lg p-1.5 text-[#7A6F69] transition-colors hover:bg-[#FEF2F2] hover:text-[#B42318]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="divide-y divide-[#EFE3DA]/70">
                    {g.items.map((item) => (
                      <div key={item.dish_id} className="flex items-center gap-2.5 py-2.5">
                        <DishThumbnail
                          dishName={item.name}
                          dishId={item.dish_id}
                          cuisine={g.restaurant.cuisine}
                          className="h-12 w-12 shrink-0 rounded-xl"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#1F1D1B]">{item.name}</p>
                          {item.variant_label && (
                            <p className="truncate text-[10px] font-medium text-[#5C534E]">
                              Variant: {item.variant_label}
                            </p>
                          )}
                          <p className="mt-0.5 text-[11px] text-[#7A6F69] tabular-nums">
                            <span className={item.veg_type === 'veg' ? 'font-medium text-[#15803D]' : ''}>
                              {dietShortLabel(item.veg_type, item.jain_friendly)}
                            </span>{' '}
                            · ₹{item.unit_price ?? item.price} each · {item.prep_minutes} min prep · {item.rating.toFixed(1)}★
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <div className="flex items-center rounded-lg bg-[#F04E5C] text-white shadow-xs">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                              aria-label={`Decrease quantity of ${item.name}`}
                              className="rounded-l-lg p-1.5 transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center text-[11px] font-bold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                              aria-label={`Increase quantity of ${item.name}`}
                              className="rounded-r-lg p-1.5 transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-[11px] font-bold tabular-nums text-[#1F1D1B]">
                            ₹{item.line_total}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F9F2EC] px-2.5 py-1.5 text-[11px] tabular-nums text-[#5C534E]">
                    <span>
                      Subtotal ₹{g.subtotal} · Delivery ₹{g.delivery_fee}
                    </span>
                    <span className="font-semibold text-[#1F1D1B]">Group ₹{g.total}</span>
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between">
                <span className="text-xs text-[#7A6F69]">
                  {groups.length > 1
                    ? `${groups.length} separate deliveries · ETA ${cart.min_eta_minutes}–${cart.max_eta_minutes}m`
                    : `Prep ${cart.restaurant?.prep_minutes}m + Travel ${cart.restaurant?.travel_minutes}m`}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5C534E] transition-colors hover:text-[#DC3C4A]"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear all
                </button>
              </div>

              <div className="rounded-2xl border border-[#EFE3DA] bg-white p-3.5">
                <label className="block text-xs font-semibold text-[#1F1D1B]">
                  Delivery address ({user.city})
                </label>
                {quickAddresses.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {quickAddresses.map((q) => (
                      <button
                        key={`${q.label}-${q.addr}`}
                        type="button"
                        onClick={() => {
                          setAddress(q.addr);
                          setPreview(null);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          address === q.addr
                            ? 'border-[#F04E5C] bg-[#FFF0F2] text-[#DC3C4A]'
                            : 'border-[#EFE3DA] bg-[#FFFBF7] text-[#5C534E] hover:border-[#DFCDC0] hover:text-[#1F1D1B]'
                        }`}
                      >
                        {q.kind === 'office' ? (
                          <Briefcase className="h-3 w-3" />
                        ) : q.kind === 'home' ? (
                          <Home className="h-3 w-3" />
                        ) : (
                          <MapPin className="h-3 w-3" />
                        )}
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setPreview(null);
                  }}
                  placeholder={`Enter delivery address in ${user.city}`}
                  className="mt-2.5 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] placeholder:text-[#7A6F69] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                />
              </div>

              <dl className="space-y-2 rounded-2xl border border-[#EFE3DA] bg-white p-4 text-sm">
                <div className="flex justify-between text-[#5C534E]">
                  <dt>Subtotal</dt>
                  <dd className="font-medium tabular-nums text-[#1F1D1B]">₹{cart.subtotal}</dd>
                </div>
                <div className="flex justify-between text-[#5C534E]">
                  <dt>Packaging fee</dt>
                  <dd className="font-medium tabular-nums text-[#1F1D1B]">₹{cart.packaging_fee}</dd>
                </div>
                <div className="flex justify-between text-[#5C534E]">
                  <dt>Delivery fee</dt>
                  <dd className="font-medium tabular-nums text-[#1F1D1B]">₹{cart.delivery_fee}</dd>
                </div>
                <div className="flex justify-between text-[#5C534E]">
                  <dt>GST (5%)</dt>
                  <dd className="font-medium tabular-nums text-[#1F1D1B]">₹{cart.taxes}</dd>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#FFF0F2] px-3 py-2.5 text-base font-bold text-[#1F1D1B]">
                  <dt>Grand Total</dt>
                  <dd className="tabular-nums text-[#DC3C4A]">₹{cart.total}</dd>
                </div>
                {cart.budget != null && (
                  <div className="flex justify-between pt-0.5 text-xs text-[#7A6F69]">
                    <dt>Your budget limit</dt>
                    <dd className="font-medium tabular-nums">₹{cart.budget}</dd>
                  </div>
                )}
              </dl>

              {cart.warnings.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-3 text-xs text-[#8A4B08]">
                  {cart.warnings.map((w, i) => (
                    <p key={i} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {preview && (
                <div className="space-y-3 rounded-2xl border border-[#BCE2CB] bg-[#ECF9F2] p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Preview verified</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#1E4F33]">
                    Delivering to: <span className="font-semibold">{preview.delivery_address}</span>
                    <br />
                    Confirmation ID: <span className="font-mono font-semibold">{preview.confirmation_id}</span>
                    <br />
                    Valid for {Math.round(preview.expires_in_seconds / 60)} minutes · Single use only
                  </p>
                  {preview.requires_high_value_confirm && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#F3D8A8] bg-white p-2.5 text-xs text-[#8A4B08]">
                      <input
                        type="checkbox"
                        checked={highValueAck}
                        onChange={(e) => setHighValueAck(e.target.checked)}
                        className="mt-0.5 accent-[#F04E5C]"
                      />
                      <span>
                        I explicitly confirm placing this high-value order of{' '}
                        <strong className="tabular-nums">₹{preview.cart.total}</strong> (above ₹
                        {preview.high_value_threshold}).
                      </span>
                    </label>
                  )}
                </div>
              )}

              {error && (
                <p className="rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B42318]" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {user && cart && cart.items.length > 0 && (
          <div className="border-t border-[#EFE3DA] bg-white px-6 py-4">
            {!preview ? (
              <button
                type="button"
                disabled={busy || !allOpen}
                onClick={handlePreview}
                className="w-full rounded-xl bg-[#F04E5C] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
              >
                {busy
                  ? 'Validating safety...'
                  : groups.length > 1
                    ? `Preview ${groups.length} orders · ₹${cart.total}`
                    : `Preview order · ₹${cart.total}`}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || (preview.requires_high_value_confirm && !highValueAck)}
                onClick={handlePlaceOrder}
                className="w-full rounded-xl bg-[#15803D] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#166534] disabled:opacity-45"
              >
                {busy
                  ? 'Placing order...'
                  : preview.is_multi_restaurant
                    ? `Confirm all ${preview.restaurant_count} orders · ₹${preview.cart.total}`
                    : `Confirm Order · ₹${preview.cart.total}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
