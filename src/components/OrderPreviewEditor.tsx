import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Minus, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { dietShortLabel, spiceLabel } from '../lib/media';
import type { CartItemDTO, DishDTO, OrderPreviewDTO } from '../types';

type EditTab = 'items' | 'same_menu' | 'other_spot';

interface OrderPreviewEditorProps {
  preview: OrderPreviewDTO;
  token: string;
  city: string;
  busy: boolean;
  onUpdateQuantity: (dishId: string, quantity: number) => Promise<void>;
  onRemoveItem: (dishId: string) => Promise<void>;
  onAddDish: (dishId: string, quantity?: number) => Promise<void>;
  onReplaceDish: (oldDishId: string, newDishId: string, quantity?: number) => Promise<void>;
  onDone: () => void;
}

export function OrderPreviewEditor({
  preview,
  token,
  city,
  busy,
  onUpdateQuantity,
  onRemoveItem,
  onAddDish,
  onReplaceDish,
  onDone,
}: OrderPreviewEditorProps) {
  const groups = useMemo(() => {
    if (preview.cart.groups && preview.cart.groups.length > 0) return preview.cart.groups;
    if (preview.cart.restaurant) {
      return [
        {
          restaurant: preview.cart.restaurant,
          items: preview.cart.items,
          item_count: preview.cart.item_count,
          subtotal: preview.cart.subtotal,
          packaging_fee: preview.cart.packaging_fee,
          delivery_fee: preview.cart.delivery_fee,
          taxes: preview.cart.taxes,
          total: preview.cart.total,
          warnings: [],
        },
      ];
    }
    return [];
  }, [preview]);

  const [tab, setTab] = useState<EditTab>('items');
  const [selectedRestId, setSelectedRestId] = useState<string>(groups[0]?.restaurant.id ?? '');
  const [menuDishes, setMenuDishes] = useState<DishDTO[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');

  const [globalQuery, setGlobalQuery] = useState('');
  const [globalDishes, setGlobalDishes] = useState<DishDTO[]>([]);
  const [globalLoading, setGlobalLoading] = useState(false);

  const [variantFor, setVariantFor] = useState<{ item: CartItemDTO; restaurantId: string } | null>(null);
  const [variantOptions, setVariantOptions] = useState<DishDTO[]>([]);
  const [variantLoading, setVariantLoading] = useState(false);

  const [replaceFor, setReplaceFor] = useState<CartItemDTO | null>(null);
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceOptions, setReplaceOptions] = useState<DishDTO[]>([]);
  const [replaceLoading, setReplaceLoading] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!groups.some((g) => g.restaurant.id === selectedRestId)) {
      setSelectedRestId(groups[0]?.restaurant.id ?? '');
    }
  }, [groups, selectedRestId]);

  useEffect(() => {
    if (tab !== 'same_menu' || !selectedRestId) return;
    let cancelled = false;
    setMenuLoading(true);
    setLocalError(null);
    api
      .getMenu(selectedRestId, { query: menuQuery.trim() || undefined }, token)
      .then((res) => {
        if (!cancelled) setMenuDishes(res.dishes.slice(0, 12));
      })
      .catch((err) => {
        if (!cancelled) setLocalError(err instanceof Error ? err.message : 'Could not load restaurant menu.');
      })
      .finally(() => {
        if (!cancelled) setMenuLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, selectedRestId, menuQuery, token]);

  useEffect(() => {
    if (tab !== 'other_spot') return;
    let cancelled = false;
    setGlobalLoading(true);
    setLocalError(null);
    const timer = setTimeout(() => {
      api
        .getDishes(
          {
            city,
            query: globalQuery.trim() || undefined,
            open_only: true,
            safe_for_user: true,
            limit: 12,
          },
          token
        )
        .then((res) => {
          if (!cancelled) setGlobalDishes(res.dishes);
        })
        .catch((err) => {
          if (!cancelled) setLocalError(err instanceof Error ? err.message : 'Could not search dishes.');
        })
        .finally(() => {
          if (!cancelled) setGlobalLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, city, globalQuery, token]);

  useEffect(() => {
    if (!replaceFor) return;
    let cancelled = false;
    setReplaceLoading(true);
    setLocalError(null);
    const timer = setTimeout(() => {
      api
        .getDishes(
          {
            city,
            query: replaceQuery.trim() || undefined,
            open_only: true,
            safe_for_user: true,
            limit: 10,
          },
          token
        )
        .then((res) => {
          if (!cancelled) {
            setReplaceOptions(res.dishes.filter((d) => d.id !== replaceFor.dish_id));
          }
        })
        .catch((err) => {
          if (!cancelled) setLocalError(err instanceof Error ? err.message : 'Could not search replacements.');
        })
        .finally(() => {
          if (!cancelled) setReplaceLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [replaceFor, replaceQuery, city, token]);

  async function openVariants(item: CartItemDTO, restaurantId: string) {
    if (variantFor?.item.dish_id === item.dish_id) {
      setVariantFor(null);
      return;
    }
    setReplaceFor(null);
    setVariantFor({ item, restaurantId });
    setVariantLoading(true);
    setLocalError(null);
    try {
      // Base dish name strips trailing parenthetical modifier like "(Large)" so users can switch size, combo, or spice variant
      const baseName = item.name.replace(/\s*\([^)]*\)\s*$/g, '').trim();
      const res = await api.getMenu(restaurantId, { query: baseName || item.name }, token);
      const filtered = res.dishes.filter((d) => d.id !== item.dish_id);
      setVariantOptions(filtered.length > 0 ? filtered : res.dishes.slice(0, 8));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not load variants.');
    } finally {
      setVariantLoading(false);
    }
  }

  function openReplace(item: CartItemDTO) {
    if (replaceFor?.dish_id === item.dish_id) {
      setReplaceFor(null);
      return;
    }
    setVariantFor(null);
    setReplaceFor(item);
    setReplaceQuery('');
  }

  return (
    <div className="mt-3 rounded-2xl border border-[#EFE3DA] bg-white p-3.5 text-xs shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3DA] pb-2.5">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F9F2EC] p-0.5">
          {[
            { id: 'items' as const, label: 'Edit items' },
            { id: 'same_menu' as const, label: 'Add from menu' },
            { id: 'other_spot' as const, label: 'Another restaurant' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setLocalError(null);
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onDone}
          aria-label="Close Edit Order"
          className="rounded-lg p-1 text-[#7A6F69] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {localError && (
        <p className="mt-2.5 rounded-lg border border-[#F5C2C7] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] font-medium text-[#B42318]">
          {localError}
        </p>
      )}

      {/* TAB 1: Edit current items (qty, remove, switch variant/spice, replace dish) */}
      {tab === 'items' && (
        <div className="mt-3 space-y-3">
          {groups.map((g) => (
            <div key={g.restaurant.id} className="space-y-2">
              <p className="text-[11px] font-semibold text-[#5C534E]">
                {g.restaurant.name} · <span className="font-medium text-[#C2410C]">{g.restaurant.eta_minutes}m ETA</span>
              </p>
              {g.items.map((it) => {
                const unit = it.unit_price ?? it.price;
                const showVars = variantFor?.item.dish_id === it.dish_id;
                const showRep = replaceFor?.dish_id === it.dish_id;
                return (
                  <div
                    key={it.dish_id}
                    className="rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#1F1D1B]">
                          {it.name}
                          {it.variant_label && !/\b\d+m prep\b|\d\.\d★|#D\d{4}/i.test(it.variant_label) && (
                            <span className="ml-1 font-normal text-[#5C534E]">({it.variant_label})</span>
                          )}
                        </p>
                        <p className="text-[10px] text-[#7A6F69] tabular-nums">
                          ₹{unit} each · {it.prep_minutes} min prep · {it.rating.toFixed(1)}★ · Line ₹{it.line_total}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex items-center rounded-lg bg-[#F04E5C] text-white shadow-xs">
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Decrease quantity of ${it.name}`}
                            onClick={() => void onUpdateQuantity(it.dish_id, it.quantity - 1)}
                            className="flex h-6 w-6 items-center justify-center rounded-l-lg hover:bg-[#DC3C4A] disabled:opacity-45"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-[20px] text-center text-[11px] font-bold tabular-nums">
                            {it.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={busy || it.quantity >= 50}
                            aria-label={`Increase quantity of ${it.name}`}
                            onClick={() => void onUpdateQuantity(it.dish_id, it.quantity + 1)}
                            className="flex h-6 w-6 items-center justify-center rounded-r-lg hover:bg-[#DC3C4A] disabled:opacity-45"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${it.name}`}
                          onClick={() => void onRemoveItem(it.dish_id)}
                          className="rounded-lg border border-[#EFE3DA] bg-white p-1.5 text-[#7A6F69] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318] disabled:opacity-45"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void openVariants(it, g.restaurant.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                          showVars
                            ? 'border-[#1F1D1B] bg-[#1F1D1B] text-white'
                            : 'border-[#DFCDC0] bg-white text-[#1F1D1B] hover:border-[#F04E5C] hover:text-[#DC3C4A]'
                        }`}
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        Variant / Spice
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openReplace(it)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                          showRep
                            ? 'border-[#1F1D1B] bg-[#1F1D1B] text-white'
                            : 'border-[#DFCDC0] bg-white text-[#1F1D1B] hover:border-[#F04E5C] hover:text-[#DC3C4A]'
                        }`}
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        Replace dish
                      </button>
                    </div>

                    {/* Variant / spice picker */}
                    {showVars && (
                      <div className="mt-2 space-y-1.5 border-t border-[#EFE3DA] pt-2">
                        {variantLoading ? (
                          <p className="text-[11px] text-[#7A6F69]">Checking variants &amp; spice levels...</p>
                        ) : variantOptions.length === 0 ? (
                          <p className="text-[11px] text-[#7A6F69]">No other variants found at {g.restaurant.name}.</p>
                        ) : (
                          variantOptions.slice(0, 6).map((opt) => {
                            const blocked = opt.safety ? !opt.safety.safe : opt.restaurant_is_open === false;
                            return (
                              <div
                                key={opt.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-[#1F1D1B]">
                                    {opt.name}
                                    {opt.variant_label && (
                                      <span className="ml-1 font-normal text-[#5C534E]">({opt.variant_label})</span>
                                    )}
                                  </p>
                                  <p className="text-[10px] text-[#7A6F69] tabular-nums">
                                    ₹{opt.price} · {spiceLabel(opt.spice_level)} · {opt.prep_minutes} min prep · {opt.rating.toFixed(1)}★
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy || blocked}
                                  onClick={async () => {
                                    setLocalError(null);
                                    try {
                                      await onReplaceDish(it.dish_id, opt.id, it.quantity);
                                      setVariantFor(null);
                                    } catch (err) {
                                      setLocalError(err instanceof Error ? err.message : 'Could not switch variant.');
                                    }
                                  }}
                                  className="shrink-0 rounded-lg border border-[#F04E5C] bg-[#FFF0F2] px-2.5 py-1 text-[10px] font-semibold text-[#DC3C4A] hover:bg-[#F04E5C] hover:text-white disabled:opacity-40"
                                >
                                  {blocked ? 'Blocked' : 'Switch'}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Replace dish search */}
                    {showRep && (
                      <div className="mt-2 space-y-2 border-t border-[#EFE3DA] pt-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#7A6F69]" />
                          <input
                            type="text"
                            value={replaceQuery}
                            onChange={(e) => setReplaceQuery(e.target.value)}
                            placeholder={`Search replacement in ${city}...`}
                            className="w-full rounded-lg border border-[#EFE3DA] bg-white py-1.5 pl-7 pr-2.5 text-[11px] focus:border-[#F04E5C] focus:outline-none"
                          />
                        </div>
                        {replaceLoading ? (
                          <p className="text-[11px] text-[#7A6F69]">Searching open kitchens...</p>
                        ) : replaceOptions.length === 0 ? (
                          <p className="text-[11px] text-[#7A6F69]">No matching dishes found.</p>
                        ) : (
                          <div className="max-h-48 space-y-1.5 overflow-y-auto thin-scroll">
                            {replaceOptions.map((opt) => (
                              <div
                                key={opt.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-[#1F1D1B]">
                                    {opt.name}
                                    {opt.variant_label && (
                                      <span className="ml-1 font-normal text-[#5C534E]">({opt.variant_label})</span>
                                    )}
                                  </p>
                                  <p className="truncate text-[10px] text-[#7A6F69] tabular-nums">
                                    {opt.restaurant_name} · ₹{opt.price} · {opt.prep_minutes} min prep · {opt.rating.toFixed(1)}★
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setLocalError(null);
                                    try {
                                      await onReplaceDish(it.dish_id, opt.id, it.quantity);
                                      setReplaceFor(null);
                                    } catch (err) {
                                      setLocalError(err instanceof Error ? err.message : 'Could not replace dish.');
                                    }
                                  }}
                                  className="shrink-0 rounded-lg border border-[#F04E5C] bg-[#FFF0F2] px-2.5 py-1 text-[10px] font-semibold text-[#DC3C4A] hover:bg-[#F04E5C] hover:text-white disabled:opacity-40"
                                >
                                  Swap
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: Add more dishes from restaurant(s) already in the order */}
      {tab === 'same_menu' && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {groups.length > 1 && (
              <select
                value={selectedRestId}
                onChange={(e) => setSelectedRestId(e.target.value)}
                aria-label="Choose restaurant menu"
                className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1F1D1B]"
              >
                {groups.map((g) => (
                  <option key={g.restaurant.id} value={g.restaurant.id}>
                    {g.restaurant.name}
                  </option>
                ))}
              </select>
            )}
            <div className="relative flex-1 min-w-[160px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#7A6F69]" />
              <input
                type="text"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                placeholder="Search dishes on this menu..."
                className="w-full rounded-lg border border-[#EFE3DA] bg-white py-1.5 pl-7 pr-2.5 text-[11px] focus:border-[#F04E5C] focus:outline-none"
              />
            </div>
          </div>

          {menuLoading ? (
            <p className="py-2 text-[11px] text-[#7A6F69]">Loading menu...</p>
          ) : menuDishes.length === 0 ? (
            <p className="py-2 text-[11px] text-[#7A6F69]">No dishes matched that search.</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto thin-scroll">
              {menuDishes.map((d) => {
                const blocked = d.safety ? !d.safety.safe : d.restaurant_is_open === false;
                return (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[#1F1D1B]">
                        {d.name}
                        {d.variant_label && (
                          <span className="ml-1 font-normal text-[#5C534E]">({d.variant_label})</span>
                        )}
                      </p>
                      <p className="text-[10px] text-[#7A6F69] tabular-nums">
                        ₹{d.price} · {dietShortLabel(d.veg_type, d.jain_friendly)} · {d.prep_minutes} min prep · {d.rating.toFixed(1)}★
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || blocked}
                      onClick={async () => {
                        setLocalError(null);
                        try {
                          await onAddDish(d.id, 1);
                        } catch (err) {
                          setLocalError(err instanceof Error ? err.message : 'Could not add dish.');
                        }
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F04E5C] bg-[#FFF0F2] px-2.5 py-1 text-[10px] font-semibold text-[#DC3C4A] hover:bg-[#F04E5C] hover:text-white disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" /> {blocked ? 'Blocked' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Add from another open restaurant (multi-restaurant order) */}
      {tab === 'other_spot' && (
        <div className="mt-3 space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#7A6F69]" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder={`Search dishes from any open spot in ${city}...`}
              className="w-full rounded-lg border border-[#EFE3DA] bg-white py-1.5 pl-7 pr-2.5 text-[11px] focus:border-[#F04E5C] focus:outline-none"
            />
          </div>

          {globalLoading ? (
            <p className="py-2 text-[11px] text-[#7A6F69]">Searching {city} kitchens...</p>
          ) : globalDishes.length === 0 ? (
            <p className="py-2 text-[11px] text-[#7A6F69]">No matching safe dishes available in {city}.</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto thin-scroll">
              {globalDishes.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[#1F1D1B]">
                      {d.name}
                      {d.variant_label && (
                        <span className="ml-1 font-normal text-[#5C534E]">({d.variant_label})</span>
                      )}
                    </p>
                    <p className="truncate text-[10px] text-[#7A6F69] tabular-nums">
                      {d.restaurant_name} · ₹{d.price} · {d.prep_minutes} min prep · {d.rating.toFixed(1)}★
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setLocalError(null);
                      try {
                        await onAddDish(d.id, 1);
                      } catch (err) {
                        setLocalError(err instanceof Error ? err.message : 'Could not add dish.');
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F04E5C] bg-[#FFF0F2] px-2.5 py-1 text-[10px] font-semibold text-[#DC3C4A] hover:bg-[#F04E5C] hover:text-white disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE3DA] pt-2.5">
        <span className="text-[10px] text-[#7A6F69]">
          Every change recalculates totals &amp; creates a fresh preview ID.
        </span>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-[#1F1D1B] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3A3532]"
        >
          Done editing
        </button>
      </div>
    </div>
  );
}
