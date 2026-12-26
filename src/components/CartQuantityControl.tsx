import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { CartDTO } from '../types';

export function getCartItemQuantity(cart: CartDTO | null | undefined, dishId: string): number {
  if (!cart || !dishId) return 0;
  const target = dishId.toUpperCase();
  const match = cart.items.find((it) => it.dish_id.toUpperCase() === target);
  if (match) return match.quantity;
  for (const g of cart.groups ?? []) {
    const gm = g.items.find((it) => it.dish_id.toUpperCase() === target);
    if (gm) return gm.quantity;
  }
  return 0;
}

interface CartQuantityControlProps {
  dishId: string;
  dishName: string;
  quantity: number;
  onAdd: (dishId: string) => Promise<void>;
  onUpdateQuantity: (dishId: string, nextQuantity: number) => Promise<void>;
  disabled?: boolean;
  disabledLabel?: string;
  size?: 'sm' | 'md';
  maxQuantity?: number;
}

export function CartQuantityControl({
  dishId,
  dishName,
  quantity,
  onAdd,
  onUpdateQuantity,
  disabled = false,
  disabledLabel = 'Blocked',
  size = 'md',
  maxQuantity = 50,
}: CartQuantityControlProps) {
  const [busy, setBusy] = useState(false);

  const isSmall = size === 'sm';

  async function runAdd() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onAdd(dishId);
    } catch {
      // Error surfaced via toast/alert in parent
    } finally {
      setBusy(false);
    }
  }

  async function runUpdate(nextQty: number) {
    if (busy || disabled) return;
    const clamped = Math.max(0, Math.min(maxQuantity, nextQty));
    setBusy(true);
    try {
      await onUpdateQuantity(dishId, clamped);
    } catch {
      // Error surfaced via toast/alert in parent
    } finally {
      setBusy(false);
    }
  }

  if (quantity <= 0) {
    return (
      <button
        type="button"
        disabled={disabled || busy}
        aria-label={disabled ? `${dishName} unavailable` : `Add ${dishName} to cart`}
        onClick={(e) => {
          e.stopPropagation();
          void runAdd();
        }}
        className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border font-bold whitespace-nowrap transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
          isSmall ? 'h-8 px-3 text-[11px]' : 'h-9 px-3.5 text-xs'
        } ${
          disabled
            ? 'border-[#EFE3DA] bg-[#F9F2EC] text-[#7A6F69]'
            : 'border-[#F04E5C]/30 bg-[#FFF0F2] text-[#D93848] shadow-xs hover:border-[#F04E5C] hover:bg-[#F04E5C] hover:text-white'
        }`}
      >
        {!disabled && <Plus className={isSmall ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.5} />}
        <span>{disabled ? disabledLabel : busy ? 'Adding' : 'Add'}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={`Quantity controls for ${dishName}`}
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex shrink-0 items-center overflow-hidden rounded-xl border border-[#F04E5C] bg-[#F04E5C] text-white shadow-sm transition-all duration-150 ${
        isSmall ? 'h-8' : 'h-9'
      } ${busy ? 'opacity-80' : ''}`}
    >
      <button
        type="button"
        disabled={busy}
        aria-label={quantity === 1 ? `Remove ${dishName} from cart` : `Decrease quantity of ${dishName}`}
        onClick={() => void runUpdate(quantity - 1)}
        className={`flex h-full items-center justify-center transition-colors hover:bg-white/20 active:scale-90 disabled:cursor-wait ${
          isSmall ? 'w-7' : 'w-8'
        }`}
      >
        <Minus className={isSmall ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.5} />
      </button>
      <span
        key={quantity}
        aria-live="polite"
        className={`qty-pop select-none text-center font-bold tabular-nums ${
          isSmall ? 'min-w-[20px] px-0.5 text-[11px]' : 'min-w-[24px] px-1 text-xs'
        }`}
      >
        {quantity}
      </span>
      <button
        type="button"
        disabled={busy || quantity >= maxQuantity}
        aria-label={`Increase quantity of ${dishName}`}
        onClick={() => void runUpdate(quantity + 1)}
        className={`flex h-full items-center justify-center transition-colors hover:bg-white/20 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${
          isSmall ? 'w-7' : 'w-8'
        }`}
      >
        <Plus className={isSmall ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.5} />
      </button>
    </div>
  );
}
