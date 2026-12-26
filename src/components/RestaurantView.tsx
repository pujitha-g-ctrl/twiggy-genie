import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Search, ShieldAlert, Star } from 'lucide-react';
import { api } from '../lib/api';
import { dietShortLabel, getDishCategory, priceBandLabel, spiceLabel, userDietLabel } from '../lib/media';
import type { CartDTO, DishDTO, RestaurantDTO, UserProfile } from '../types';
import { CartQuantityControl, getCartItemQuantity } from './CartQuantityControl';
import { CuisineVisual, DishThumbnail } from './CuisineVisual';

interface RestaurantViewProps {
  restaurantId: string;
  user: UserProfile | null;
  token: string | null;
  cart: CartDTO | null;
  onBack: () => void;
  onSelectDish: (dish: DishDTO) => void;
  onQuickAdd: (dishId: string) => Promise<void>;
  onUpdateQuantity: (dishId: string, nextQuantity: number) => Promise<void>;
  onAskGenie: (prompt: string) => void;
}

export function RestaurantView({
  restaurantId,
  user,
  token,
  cart,
  onBack,
  onSelectDish,
  onQuickAdd,
  onUpdateQuantity,
  onAskGenie,
}: RestaurantViewProps) {
  const [restaurant, setRestaurant] = useState<RestaurantDTO | null>(null);
  const [dishes, setDishes] = useState<DishDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [safeOnly, setSafeOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [spiceFilter, setSpiceFilter] = useState<'all' | 'mild' | 'spicy'>('all');
  const [activeCategory, setActiveCategory] = useState<string>('All');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getMenu(
        restaurantId,
        {
          query: query.trim() || undefined,
          safe_only: safeOnly || undefined,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          max_spice: spiceFilter === 'mild' ? 2 : undefined,
          min_spice: spiceFilter === 'spicy' ? 4 : undefined,
        },
        token
      )
      .then((res) => {
        if (!cancelled) {
          setRestaurant(res.restaurant);
          setDishes(res.dishes);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load restaurant menu.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantId, token, query, safeOnly, maxPrice, spiceFilter]);

  const groupedDishes = useMemo(() => {
    const map = new Map<string, DishDTO[]>();
    for (const d of dishes) {
      const cat = getDishCategory(d.name, restaurant?.cuisine);
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(d);
    }
    return Array.from(map.entries());
  }, [dishes, restaurant?.cuisine]);

  const categories = useMemo(() => ['All', ...groupedDishes.map(([c]) => c)], [groupedDishes]);

  useEffect(() => {
    if (activeCategory !== 'All' && !categories.includes(activeCategory)) {
      setActiveCategory('All');
    }
  }, [categories, activeCategory]);


  const hasExplicitPrefs = Boolean(user && (user.diet || user.allergens.length > 0));
  const visibleGroups =
    activeCategory === 'All'
      ? groupedDishes
      : groupedDishes.filter(([cat]) => cat === activeCategory);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-[#5C534E] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to discovery
      </button>

      {error && (
        <div className="mt-6 rounded-2xl border border-[#F5C2C7] bg-[#FEF2F2] p-4 text-sm font-medium text-[#B42318]">
          {error}
        </div>
      )}

      {restaurant && (
        <>
          <div className="mt-5 grid grid-cols-1 items-stretch gap-6 rounded-3xl border border-[#EFE3DA] bg-gradient-to-br from-[#FFF0F2] via-white to-[#FFF2E6] p-5 shadow-xs sm:p-6 lg:grid-cols-12">
            <div className="overflow-hidden rounded-2xl lg:col-span-5">
              <CuisineVisual
                cuisine={restaurant.cuisine}
                alt={restaurant.name}
                restaurantId={restaurant.id}
                className="h-full min-h-[210px] w-full"
                showCategoryCaption
              />
            </div>
            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <p className="text-xs font-medium text-[#7A6F69]">
                  {restaurant.cuisine} · {restaurant.city} · <span className="font-mono">{restaurant.id}</span>
                </p>
                <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[#1F1D1B] md:text-4xl">
                  {restaurant.name}
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5C534E]">
                  {restaurant.description}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 font-bold tabular-nums text-white">
                    <Star className="h-3.5 w-3.5 fill-white text-white" />
                    {restaurant.rating.toFixed(1)}
                  </span>
                  <span className="rounded-lg bg-[#FFF2E6] px-2.5 py-1 font-semibold tabular-nums text-[#C2410C]">
                    {restaurant.eta_minutes} min ETA
                  </span>
                  <span className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 font-medium tabular-nums text-[#5C534E]">
                    {restaurant.distance_km} km
                  </span>
                  <span className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 font-medium text-[#5C534E]">
                    {priceBandLabel(restaurant.price_band)}
                  </span>
                  <span className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 font-medium tabular-nums text-[#5C534E]">
                    {restaurant.open_hours}
                  </span>
                  <span
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      restaurant.is_open
                        ? 'bg-[#ECF9F2] text-[#15803D]'
                        : 'bg-[#FEF2F2] text-[#B42318]'
                    }`}
                  >
                    {restaurant.is_open ? 'Open now' : 'Closed'}
                  </span>
                </div>

                {restaurant.deliverable === false && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-3 text-xs text-[#8A4B08]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Outside the standard 20 km delivery zone from your selected coordinates ({restaurant.distance_km} km away).
                    </span>
                  </div>
                )}

                {!restaurant.is_open && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] p-3 text-xs text-[#B42318]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      This restaurant is currently closed. Ordering is blocked until it reopens.
                    </span>
                  </div>
                )}

                {restaurant.injection_flagged && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-3 text-xs text-[#8A4B08]">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{restaurant.untrusted_data_notice}</span>
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onAskGenie(
                      `Recommend the best dishes for me from ${restaurant.name} (${restaurant.id}).`
                    )
                  }
                  className="rounded-xl bg-[#F04E5C] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] whitespace-nowrap"
                >
                  Ask Genie for picks
                </button>
                <span className="text-xs font-medium text-[#7A6F69]">
                  {restaurant.dish_count} dishes · {restaurant.veg_dish_count} veg · {restaurant.jain_dish_count} Jain · ₹{restaurant.min_price}–₹{restaurant.max_price}
                </span>
              </div>
            </div>
          </div>

          {/* Menu toolbar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6F69]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes in menu..."
                className="w-full rounded-xl border border-[#EFE3DA] bg-white py-2 pl-9 pr-3 text-sm text-[#1F1D1B] placeholder:text-[#7A6F69] focus:border-[#F04E5C] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-[#EFE3DA] bg-[#F9F2EC] p-1">
                {(['all', 'mild', 'spicy'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpiceFilter(sp)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      spiceFilter === sp ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
                    }`}
                  >
                    {sp === 'all' ? 'All spice' : sp === 'mild' ? 'Mild (1–2)' : 'Spicy (4–5)'}
                  </button>
                ))}
              </div>

              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                aria-label="Maximum dish price"
                className="rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-xs font-semibold text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
              >
                <option value="">Any price</option>
                <option value="200">Under ₹200</option>
                <option value="300">Under ₹300</option>
                <option value="450">Under ₹450</option>
              </select>

              {hasExplicitPrefs && user && (
                <button
                  type="button"
                  onClick={() => setSafeOnly((v) => !v)}
                  title={`Filter to ${userDietLabel(user.diet)}${user.allergens.length > 0 ? `, excluding ${user.allergens.join(', ')}` : ''}`}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    safeOnly
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#15803D] hover:text-[#15803D]'
                  }`}
                >
                  Fits my preferences
                </button>
              )}
            </div>
          </div>

          {/* Menu category jump tabs */}
          {categories.length > 2 && (
            <div className="no-scrollbar mt-4 flex gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeCategory === cat
                      ? 'bg-[#F04E5C] text-white shadow-xs'
                      : 'border border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#DFCDC0] hover:text-[#1F1D1B]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Categorized Menu List */}
          {loading ? (
            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-32 animate-pulse rounded-2xl bg-[#F9F2EC]" />
              ))}
            </div>
          ) : dishes.length === 0 ? (
            <div className="mt-12 rounded-2xl border border-[#EFE3DA] bg-white p-10 text-center text-sm text-[#5C534E]">
              No dishes match your current filters.
            </div>
          ) : (
            <div className="mt-8 space-y-10">
              {visibleGroups.map(([category, items]) => (
                <section key={category}>
                  <h2 className="font-display text-2xl font-semibold text-[#1F1D1B]">
                    {category}{' '}
                    <span className="font-sans text-xs font-medium text-[#7A6F69]">({items.length})</span>
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {items.map((dish) => {
                      const blocked = dish.safety ? !dish.safety.safe : !restaurant.is_open;
                      return (
                        <div
                          key={dish.id}
                          className="group twiggy-card flex items-start gap-4 rounded-2xl p-4"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectDish(dish)}
                            className="shrink-0 overflow-hidden rounded-xl"
                          >
                            <DishThumbnail
                              dishName={dish.name}
                              dishId={dish.id}
                              cuisine={restaurant.cuisine}
                              className="h-24 w-24 rounded-xl"
                            />
                          </button>

                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onSelectDish(dish)}
                              className="block w-full text-left"
                            >
                              <p className="text-[11px] font-medium text-[#7A6F69]">
                                <span
                                  className={
                                    dish.veg_type === 'veg'
                                      ? 'font-semibold text-[#15803D]'
                                      : dish.veg_type === 'egg'
                                        ? 'font-semibold text-[#B45309]'
                                        : 'font-semibold text-[#B42318]'
                                  }
                                >
                                  {dietShortLabel(dish.veg_type, dish.jain_friendly)}
                                </span>
                                {' · '}
                                Spice {dish.spice_level ?? '?'}/5 ({spiceLabel(dish.spice_level)})
                              </p>
                              <h3 className="mt-0.5 truncate text-base font-semibold text-[#1F1D1B] transition-colors group-hover:text-[#F04E5C]">
                                {dish.name}
                              </h3>
                              {dish.variant_label && (
                                <p className="mt-0.5 truncate text-[11px] font-medium text-[#5C534E]">
                                  Variant: {dish.variant_label}
                                </p>
                              )}
                              <p className="mt-1 text-xs text-[#7A6F69]">
                                Allergens:{' '}
                                {dish.allergen_info_unknown
                                  ? 'Unknown'
                                  : dish.allergens && dish.allergens.length > 0
                                    ? dish.allergens.join(', ')
                                    : 'None listed'}
                              </p>
                            </button>

                            {user && dish.safety && !dish.safety.safe && (
                              <p className="mt-1.5 inline-block rounded-md bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                                Restricted: {dish.safety.reasons[0]}
                              </p>
                            )}

                            <div className="mt-3 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-bold tabular-nums text-[#1F1D1B]">
                                  ₹{dish.price}
                                </span>
                                <span className="rounded-md bg-[#ECF9F2] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#15803D]">
                                  {dish.rating.toFixed(1)}★
                                </span>
                                <span className="text-[11px] font-medium tabular-nums text-[#7A6F69]">
                                  {dish.prep_minutes} min prep
                                </span>
                              </div>
                              <CartQuantityControl
                                dishId={dish.id}
                                dishName={dish.name}
                                quantity={getCartItemQuantity(cart, dish.id)}
                                onAdd={onQuickAdd}
                                onUpdateQuantity={onUpdateQuantity}
                                disabled={blocked}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
