import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageSquare, Minus, Plus, ShieldAlert, X } from 'lucide-react';
import { dietShortLabel, spiceLabel, userDietLabel } from '../lib/media';
import type { DishDTO, UserProfile } from '../types';
import { DishThumbnail } from './CuisineVisual';

interface DishModalProps {
  dish: DishDTO | null;
  user: UserProfile | null;
  cartQuantity: number;
  onClose: () => void;
  onAdd: (dishId: string, quantity: number) => Promise<void>;
  onUpdateQuantity: (dishId: string, quantity: number) => Promise<void>;
  onAskGenie: (question: string) => void;
}

export function DishModal({ dish, user, cartQuantity, onClose, onAdd, onUpdateQuantity, onAskGenie }: DishModalProps) {
  const [qty, setQty] = useState(cartQuantity > 0 ? cartQuantity : 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dish) {
      setQty(cartQuantity > 0 ? cartQuantity : 1);
      setError(null);
    }
  }, [dish?.id, cartQuantity]);

  if (!dish) return null;

  const isBlocked = dish.safety ? !dish.safety.safe : dish.restaurant_is_open === false;
  const avoidedMatches = (user?.avoid_ingredients ?? []).filter((term) =>
    dish.name.toLowerCase().includes(term.toLowerCase())
  );

  async function handleSubmitCart() {
    if (!dish) return;
    setError(null);
    setBusy(true);
    try {
      if (cartQuantity > 0) {
        await onUpdateQuantity(dish.id, qty);
      } else {
        await onAdd(dish.id, Math.max(1, qty));
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update cart.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1B]/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={dish.name}
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#EFE3DA] bg-white shadow-2xl"
      >
        {/* Dish photograph header */}
        <div className="relative h-52 w-full bg-[#F9F2EC]">
          <DishThumbnail
            dishName={dish.name}
            dishId={dish.id}
            cuisine={dish.restaurant_cuisine}
            alt={dish.name}
            className="h-full w-full"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish details"
            className="absolute right-3 top-3 rounded-full bg-white/95 p-2 text-[#1F1D1B] shadow-sm backdrop-blur-sm transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
          >
            <X className="h-4 w-4" />
          </button>
          <span className="absolute bottom-2.5 left-3 rounded-lg bg-[#1F1D1B]/65 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-[2px]">
            {dish.restaurant_cuisine ?? 'Dish'} · {dish.name}
          </span>
        </div>

        <div className="p-6">
          <div>
            <p className="text-xs font-medium text-[#7A6F69]">
              {dish.restaurant_name ?? dish.restaurant_id} · <span className="font-mono">{dish.id}</span>
              {cartQuantity > 0 && (
                <span className="ml-2 font-semibold text-[#15803D]">· {cartQuantity} in cart</span>
              )}
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#1F1D1B]">{dish.name}</h2>
            {dish.variant_label && (
              <p className="mt-1 text-xs font-medium text-[#5C534E]">Variant: {dish.variant_label}</p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#5C534E]">
            <span className="rounded-lg bg-[#FFF0F2] px-2 py-1 text-sm font-bold tabular-nums text-[#DC3C4A]">
              ₹{dish.price}
            </span>
            <span
              className={`rounded-lg px-2 py-1 font-semibold ${
                dish.veg_type === 'veg'
                  ? 'bg-[#ECF9F2] text-[#15803D]'
                  : dish.veg_type === 'egg'
                    ? 'bg-[#FFF9E5] text-[#B45309]'
                    : 'bg-[#FEF2F2] text-[#B42318]'
              }`}
            >
              {dietShortLabel(dish.veg_type, dish.jain_friendly)}
            </span>
            <span className="rounded-lg bg-[#F9F2EC] px-2 py-1 font-medium">
              Spice {dish.spice_level ?? 'Unknown'}/5 ({spiceLabel(dish.spice_level)})
            </span>
            <span className="rounded-lg bg-[#FFF2E6] px-2 py-1 font-medium tabular-nums text-[#C2410C]">
              {dish.prep_minutes} min prep
            </span>
            <span className="rounded-lg bg-[#ECF9F2] px-2 py-1 font-semibold tabular-nums text-[#15803D]">
              {dish.rating.toFixed(1)}★
            </span>
          </div>

          {/* Ingredient Detective */}
          <div className="mt-5 border-t border-[#EFE3DA] pt-5">
            <h3 className="text-sm font-semibold text-[#1F1D1B]">Ingredient Detective</h3>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] p-3">
                <dt className="text-[#7A6F69]">Allergens listed</dt>
                <dd className="mt-1 font-semibold text-[#1F1D1B]">
                  {dish.allergen_info_unknown
                    ? 'Unknown in dataset'
                    : dish.allergens && dish.allergens.length > 0
                      ? dish.allergens.join(', ')
                      : 'None reported'}
                </dd>
              </div>
              <div className="rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] p-3">
                <dt className="text-[#7A6F69]">Jain suitability</dt>
                <dd className="mt-1 font-semibold text-[#1F1D1B]">
                  {dish.jain_friendly && dish.veg_type === 'veg' ? 'Jain-friendly' : 'Not Jain-friendly'}
                </dd>
              </div>
            </dl>

            {avoidedMatches.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-3 text-xs text-[#8A4B08]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Dish name mentions ingredient(s) you prefer to avoid: <strong>{avoidedMatches.join(', ')}</strong>.
                </span>
              </div>
            )}

            {user && dish.safety ? (
              <div
                className={`mt-3 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm ${
                  dish.safety.safe
                    ? 'border-[#BCE2CB] bg-[#ECF9F2] text-[#15803D]'
                    : 'border-[#F5C2C7] bg-[#FEF2F2] text-[#B42318]'
                }`}
              >
                {dish.safety.safe ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <p className="font-semibold">
                    {dish.safety.safe
                      ? user.diet
                        ? `Matches your ${userDietLabel(user.diet)} preference`
                        : 'Available (no dietary restriction selected)'
                      : 'Blocked by your active guardrails'}
                  </p>
                  {dish.safety.reasons.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                      {dish.safety.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-0.5 text-xs">
                      {user.allergens.length > 0
                        ? `No conflicting allergens (${user.allergens.join(', ')}) and restaurant is open.`
                        : 'No allergen exclusions selected and restaurant is open.'}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-xs text-[#5C534E]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />
                Sign in or set optional preferences to verify this dish against your allergens and diet.
              </p>
            )}
          </div>

          {error && (
            <p className="mt-4 rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B42318]" role="alert">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE3DA] pt-5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskGenie(
                  `Tell me about ${dish.name} (${dish.id}): ingredients, allergens, spice level, and whether it fits my preferences.`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#5C534E] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
            >
              <MessageSquare className="h-4 w-4" />
              Ask Genie
            </button>

            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-xl border border-[#EFE3DA] bg-[#FFFBF7]">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(cartQuantity > 0 ? 0 : 1, q - 1))}
                  aria-label="Decrease quantity"
                  className="rounded-l-xl p-2 text-[#5C534E] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span key={qty} className="qty-pop w-7 text-center text-sm font-bold tabular-nums text-[#1F1D1B]">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(50, q + 1))}
                  aria-label="Increase quantity"
                  className="rounded-r-xl p-2 text-[#5C534E] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                disabled={busy || (isBlocked && qty > 0)}
                onClick={handleSubmitCart}
                className="rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                {isBlocked && qty > 0
                  ? 'Unavailable'
                  : busy
                    ? 'Saving...'
                    : cartQuantity > 0
                      ? qty === 0
                        ? 'Remove from cart'
                        : `Update · ₹${dish.price * qty}`
                      : `Add · ₹${dish.price * qty}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
