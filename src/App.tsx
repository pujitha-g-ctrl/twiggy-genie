import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  LogOut,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  User,
} from 'lucide-react';
import { AuthPrompt } from './components/AuthPrompt';
import { CartDrawer } from './components/CartDrawer';
import { CartQuantityControl, getCartItemQuantity } from './components/CartQuantityControl';
import { CuisineVisual, DishThumbnail } from './components/CuisineVisual';
import { DishModal } from './components/DishModal';
import { GenieView } from './components/GenieView';
import { LocationModal } from './components/LocationModal';
import { OrdersView } from './components/OrdersView';
import { PreferencesView } from './components/PreferencesView';
import { RestaurantView } from './components/RestaurantView';
import { api, ApiError } from './lib/api';
import {
  ALLERGENS,
  CITIES,
  CITY_COORDS,
  CUISINE_LIST,
  CUISINES,
  dietShortLabel,
  getCuisineImage,
  HERO_IMAGE,
  priceBandLabel,
  spiceLabel,
  userDietLabel,
} from './lib/media';
import type {
  CartDTO,
  DeliveryLocation,
  DishDTO,
  OrderDTO,
  RestaurantDTO,
  SavedAddress,
  UserProfile,
} from './types';

type View = 'discover' | 'search' | 'restaurant' | 'genie' | 'orders' | 'preferences';

const RECENT_STORAGE_KEY = 'twiggy_recently_viewed_restaurants';

function loadRecentlyViewed(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [view, setView] = useState<View>('discover');
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [selectedDish, setSelectedDish] = useState<DishDTO | null>(null);

  // Auth held strictly in memory (never localStorage)
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  function openAuth(mode: 'login' | 'signup' = 'login') {
    setAuthMode(mode);
    setProfileMenuOpen(false);
    setAuthOpen(true);
  }

  useEffect(() => {
    if (!profileMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  // Shared Delivery Location synced across Discover, Search, Genie, Cart, Orders
  const [location, setLocation] = useState<DeliveryLocation>({
    city: 'Bengaluru',
    address: '',
    lat: CITY_COORDS.Bengaluru.lat,
    lng: CITY_COORDS.Bengaluru.lng,
  });
  const [locationOpen, setLocationOpen] = useState(false);

  // Cart & orders
  const [cart, setCart] = useState<CartDTO | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [pendingGroupInvite, setPendingGroupInvite] = useState<{ code: string; inviteToken?: string } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('group')?.trim().toUpperCase();
      if (!code) return null;
      const inviteToken = params.get('invite')?.trim() || undefined;
      return { code, inviteToken };
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (pendingGroupInvite) {
      setView('orders');
    }
  }, [pendingGroupInvite]);

  // Discovery state
  const [activeCuisine, setActiveCuisine] = useState<string>('All');
  const [heroInput, setHeroInput] = useState('');
  const [genieInitialPrompt, setGenieInitialPrompt] = useState<string | null>(null);
  const [cityRestaurants, setCityRestaurants] = useState<RestaurantDTO[]>([]);
  const [recommendedDishes, setRecommendedDishes] = useState<DishDTO[]>([]);
  const [valueDishes, setValueDishes] = useState<DishDTO[]>([]);
  const [loadingHome, setLoadingHome] = useState(true);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => loadRecentlyViewed());

  // Search view state
  const [searchMode, setSearchMode] = useState<'restaurants' | 'dishes'>('restaurants');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCuisine, setSearchCuisine] = useState('All');
  const [searchCity, setSearchCity] = useState<string>('Bengaluru');
  const [searchOpenOnly, setSearchOpenOnly] = useState(true);
  const [searchDiet, setSearchDiet] = useState('');
  const [searchMaxPrice, setSearchMaxPrice] = useState('');
  const [searchMaxEta, setSearchMaxEta] = useState('');
  const [searchMinRating, setSearchMinRating] = useState('');
  const [searchPriceBand, setSearchPriceBand] = useState('');
  const [searchSpice, setSearchSpice] = useState('');
  const [searchExcludeAllergens, setSearchExcludeAllergens] = useState<string[]>([]);
  const [searchSort, setSearchSort] = useState<'rating' | 'eta' | 'price_asc'>('rating');
  const [searchRestaurantsList, setSearchRestaurantsList] = useState<RestaurantDTO[]>([]);
  const [searchDishesList, setSearchDishesList] = useState<DishDTO[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [datasetStats, setDatasetStats] = useState<{ restaurants: number; dishes: number; intents: number } | null>(null);

  function showToast(kind: 'ok' | 'error', text: string) {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }

  useEffect(() => {
    api
      .health()
      .then((res) => setDatasetStats(res.dataset))
      .catch(() => {});
  }, []);

  // Load home discovery data — ONLY apply safe_for_user when user explicitly chose a diet or allergen!
  const hasExplicitPrefs = Boolean(user && (user.diet || user.allergens.length > 0));

  useEffect(() => {
    let cancelled = false;
    setLoadingHome(true);
    Promise.all([
      api.getRestaurants(
        {
          city: location.city,
          cuisine: activeCuisine,
          open_only: false,
          sort: 'rating',
          limit: 20,
        },
        token
      ),
      api.getDishes(
        {
          city: location.city,
          cuisine: activeCuisine,
          open_only: true,
          safe_for_user: hasExplicitPrefs,
          sort: 'rating',
          limit: 6,
        },
        token
      ),
      api.getDishes(
        {
          city: location.city,
          cuisine: activeCuisine,
          open_only: true,
          max_price: 250,
          safe_for_user: hasExplicitPrefs,
          sort: 'price_asc',
          limit: 6,
        },
        token
      ),
    ])
      .then(([rRes, dRes, vRes]) => {
        if (!cancelled) {
          setCityRestaurants(rRes.restaurants);
          setRecommendedDishes(dRes.dishes);
          setValueDishes(vRes.dishes);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingHome(false);
      });
    return () => {
      cancelled = true;
    };
  }, [location.city, location.lat, location.lng, activeCuisine, token, user?.diet, user?.allergens.join(','), hasExplicitPrefs]);

  // Load search results
  useEffect(() => {
    if (view !== 'search') return;
    let cancelled = false;
    setLoadingSearch(true);
    if (searchMode === 'restaurants') {
      api
        .getRestaurants(
          {
            query: searchQuery.trim() || undefined,
            city: searchCity === 'All' ? undefined : searchCity,
            cuisine: searchCuisine,
            open_only: searchOpenOnly,
            min_rating: searchMinRating ? Number(searchMinRating) : undefined,
            price_band: searchPriceBand ? Number(searchPriceBand) : undefined,
            max_eta_minutes: searchMaxEta ? Number(searchMaxEta) : undefined,
            veg_only: searchDiet === 'veg' ? true : undefined,
            jain_only: searchDiet === 'jain' ? true : undefined,
            sort: searchSort,
            limit: 60,
          },
          token
        )
        .then((res) => {
          if (!cancelled) setSearchRestaurantsList(res.restaurants);
        })
        .finally(() => {
          if (!cancelled) setLoadingSearch(false);
        });
    } else {
      api
        .getDishes(
          {
            query: searchQuery.trim() || undefined,
            city: searchCity === 'All' ? undefined : searchCity,
            cuisine: searchCuisine,
            open_only: searchOpenOnly,
            diet: searchDiet || undefined,
            max_price: searchMaxPrice ? Number(searchMaxPrice) : undefined,
            max_eta_minutes: searchMaxEta ? Number(searchMaxEta) : undefined,
            min_spice: searchSpice === 'spicy' ? 4 : undefined,
            max_spice: searchSpice === 'mild' ? 2 : undefined,
            exclude_allergens:
              searchExcludeAllergens.length > 0 ? searchExcludeAllergens.join(',') : undefined,
            sort: searchSort,
            limit: 60,
          },
          token
        )
        .then((res) => {
          if (!cancelled) setSearchDishesList(res.dishes);
        })
        .finally(() => {
          if (!cancelled) setLoadingSearch(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [
    view,
    searchMode,
    searchQuery,
    searchCity,
    searchCuisine,
    searchOpenOnly,
    searchDiet,
    searchMaxPrice,
    searchMaxEta,
    searchMinRating,
    searchPriceBand,
    searchSpice,
    searchExcludeAllergens,
    searchSort,
    token,
  ]);

  const topRatedRestaurants = useMemo(() => cityRestaurants.slice(0, 6), [cityRestaurants]);

  const trendingRestaurants = useMemo(() => {
    const openOnes = cityRestaurants.filter((r) => r.is_open);
    return [...openOnes]
      .sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating)
      .slice(0, 3);
  }, [cityRestaurants]);

  const recentlyViewedRestaurants = useMemo(() => {
    if (recentlyViewedIds.length === 0) return [];
    const map = new Map(cityRestaurants.map((r) => [r.id, r]));
    return recentlyViewedIds.map((id) => map.get(id)).filter((r): r is RestaurantDTO => Boolean(r));
  }, [recentlyViewedIds, cityRestaurants]);

  function syncUserLocation(u: UserProfile) {
    setUser(u);
    const coord = CITY_COORDS[u.city] ?? CITY_COORDS.Bengaluru;
    setLocation({
      city: u.city,
      address: u.address || '',
      lat: u.lat ?? coord.lat,
      lng: u.lng ?? coord.lng,
    });
    setSearchCity(u.city);
  }

  async function hydrateSession(nextUser: UserProfile, nextToken: string) {
    syncUserLocation(nextUser);
    setToken(nextToken);
    try {
      const [cRes, oRes] = await Promise.all([api.getCart(nextToken), api.getOrders(nextToken)]);
      setCart(cRes.cart);
      setOrders(oRes.orders);
    } catch {
      // Ignore transient hydration error
    }
  }

  async function handleApplyLocation(next: DeliveryLocation, persistToProfile = false) {
    setLocation(next);
    setSearchCity(next.city);
    if (persistToProfile && token) {
      try {
        const res = await api.updateProfile(token, {
          city: next.city,
          address: next.address,
          lat: next.lat,
          lng: next.lng,
          location_set: true,
        });
        setUser(res.user);
        showToast('ok', `Delivery location updated to ${next.city}.`);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Could not save location.');
      }
    } else {
      showToast('ok', `Browsing ${next.city}.`);
    }
  }

  async function handleSaveAddresses(nextSaved: SavedAddress[], officeAddress?: string | null) {
    if (!token) return;
    try {
      const res = await api.updateProfile(token, {
        saved_addresses: nextSaved,
        office_address: officeAddress,
      });
      setUser(res.user);
      showToast('ok', 'Saved addresses updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not save address.');
    }
  }

  async function handleLogout() {
    if (token) {
      await api.logout(token).catch(() => {});
    }
    setUser(null);
    setToken(null);
    setCart(null);
    setOrders([]);
    showToast('ok', 'Signed out. Session token revoked.');
  }

  async function handleAddDish(dishId: string, quantity = 1) {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.addToCart(token, dishId, quantity, false);
      setCart(res.cart);
      showToast(
        'ok',
        res.cart.is_multi_restaurant
          ? `Added to cart (${res.cart.restaurant_count} restaurants) · ₹${res.cart.total}`
          : `Added to cart · ₹${res.cart.total} total`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not add dish to cart.';
      showToast('error', message);
      throw err;
    }
  }

  async function handleUpdateDishQuantity(dishId: string, nextQuantity: number) {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    try {
      const res =
        nextQuantity <= 0
          ? await api.removeCartItem(token, dishId)
          : await api.updateCartItem(token, dishId, nextQuantity);
      setCart(res.cart);
      if (nextQuantity <= 0) {
        showToast(
          'ok',
          res.cart.item_count > 0
            ? `Removed from cart · ₹${res.cart.total} total`
            : 'Removed from cart.'
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not update cart quantity.';
      showToast('error', message);
      throw err;
    }
  }

  function handleHeroSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = heroInput.trim();
    if (!q) {
      setView('search');
      return;
    }
    setSearchQuery(q);
    setSearchMode('dishes');
    setSearchCity(location.city);
    setView('search');
  }

  function handleHeroAskGenie() {
    const q = heroInput.trim();
    if (q) {
      setGenieInitialPrompt(q);
      setHeroInput('');
    }
    setView('genie');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openRestaurant(id: string) {
    setSelectedRestaurantId(id);
    setRecentlyViewedIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setView('restaurant');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openGenieWithPrompt(prompt: string) {
    setGenieInitialPrompt(prompt);
    setView('genie');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function restaurantHighlight(r: RestaurantDTO): string | null {
    if (!r.is_open) return null;
    if (r.min_price <= 180) return `Dishes from ₹${r.min_price}`;
    if (r.eta_minutes <= 28) return `Fast ${r.eta_minutes}m delivery`;
    if (r.rating >= 4.6) return 'Top rated';
    return null;
  }

  const navItems: Array<{ id: View; label: string }> = [
    { id: 'discover', label: 'Discover' },
    { id: 'search', label: 'Search' },
    { id: 'genie', label: 'Genie' },
    { id: 'orders', label: 'Orders' },
    { id: 'preferences', label: 'Preferences' },
  ];

  const locationDisplay = location.address
    ? `${location.city} · ${location.address}`
    : `${location.city}`;

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFBF7] text-[#1F1D1B]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#EFE3DA] bg-[#FFFBF7]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:gap-8">
          <button
            type="button"
            onClick={() => setView('discover')}
            className="font-display text-xl font-bold tracking-tight text-[#F04E5C] whitespace-nowrap shrink-0 transition-opacity hover:opacity-85"
          >
            Twiggy Genie
          </button>

          <nav className="hidden items-center gap-7 text-sm font-medium md:flex" aria-label="Primary">
            {navItems.map((item) => {
              const active = view === item.id || (view === 'restaurant' && item.id === 'discover');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'font-semibold text-[#1F1D1B]' : 'text-[#5C534E] hover:text-[#F04E5C]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[21px] h-[2.5px] rounded-full bg-[#F04E5C]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {user ? (
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F1D1B] shadow-xs transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2]/50 whitespace-nowrap shrink-0"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#F04E5C] to-[#F97316] text-[10px] font-bold text-white shrink-0">
                    {(user.name || 'U')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join('') || 'U'}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">{user.name}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#7A6F69] transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="animate-fade-up absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl border border-[#EFE3DA] bg-white py-1.5 shadow-xl z-50"
                  >
                    <div className="border-b border-[#EFE3DA] px-3.5 py-2.5">
                      <p className="truncate text-xs font-semibold text-[#1F1D1B]">{user.name}</p>
                      <p className="truncate text-[11px] text-[#7A6F69]">{user.email}</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setView('preferences');
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#1F1D1B] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                    >
                      <User className="h-3.5 w-3.5 text-[#7A6F69]" />
                      My Profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setLocationOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#1F1D1B] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#7A6F69]" />
                      My Addresses
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setView('preferences');
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#1F1D1B] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#7A6F69]" />
                      My Preferences
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setView('orders');
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#1F1D1B] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
                    >
                      <Package className="h-3.5 w-3.5 text-[#7A6F69]" />
                      My Orders
                    </button>
                    <div className="my-1 border-t border-[#EFE3DA]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void handleLogout();
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-[#DC3C4A] transition-colors hover:bg-[#FEF2F2]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="rounded-xl border border-[#F04E5C]/40 bg-white px-3 py-2 text-xs font-semibold text-[#DC3C4A] transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2] whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="hidden rounded-xl bg-gradient-to-r from-[#F04E5C] to-[#F97316] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:opacity-95 active:scale-95 sm:inline-flex whitespace-nowrap shrink-0"
                >
                  Sign Up
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F04E5C] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all duration-150 hover:bg-[#DC3C4A] active:scale-95 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">Cart ({cart?.item_count ?? 0})</span>
            </button>
          </div>
        </div>

        {/* Compact mobile nav */}
        <div className="no-scrollbar flex items-center justify-between gap-2 overflow-x-auto border-t border-[#EFE3DA] bg-[#FFFBF7] px-4 py-2 md:hidden">
          {navItems.map((item) => {
            const active = view === item.id || (view === 'restaurant' && item.id === 'discover');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'bg-[#FFF0F2] text-[#DC3C4A]' : 'text-[#5C534E]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1">
        {/* === DISCOVER / HOMEPAGE === */}
        {view === 'discover' && (
          <div className="mx-auto max-w-6xl space-y-12 px-4 py-6 sm:px-6 md:space-y-14 md:py-8">
            {/* Editorial Split Hero in soft blush-peach-cream */}
            <section className="animate-fade-up overflow-hidden rounded-3xl border border-[#EFE3DA] bg-gradient-to-br from-[#FFF0F2] via-[#FFF6EE] to-[#FFF9E6] p-5 shadow-sm sm:p-8 lg:p-10">
              <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
                <div className="flex flex-col justify-center lg:col-span-6">
                  <p className="text-xs font-semibold text-[#D93848]">
                    {location.city} · {user ? `Diet: ${userDietLabel(user.diet)}` : 'Open to all cuisines & cravings'}
                  </p>
                  <h1 className="mt-2.5 font-display text-[clamp(2.1rem,3.8vw,3.25rem)] font-semibold leading-[1.08] tracking-tight text-[#1F1D1B]">
                    What are we eating tonight?
                  </h1>
                  <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-[#5C534E]">
                    Browse top kitchens across {CITIES.length} cities or let Twiggy Genie pick dishes, build multi-restaurant carts, and preview every rupee before you confirm.
                  </p>

                  {/* Colorful Prominent Unified Search & Genie Bar */}
                  <form
                    onSubmit={handleHeroSearchSubmit}
                    className="mt-6 flex flex-col gap-2 rounded-2xl border border-[#F04E5C]/25 bg-white p-2 shadow-sm sm:flex-row sm:items-center"
                  >
                    <button
                      type="button"
                      onClick={() => setLocationOpen(true)}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FFF2E6] px-3 py-2.5 text-left text-xs font-semibold text-[#9A3412] transition-colors hover:bg-[#FFE6D0] sm:max-w-[165px]"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                      <span className="min-w-0 flex-1 truncate">{locationDisplay}</span>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    </button>

                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6F69]" />
                      <input
                        type="text"
                        value={heroInput}
                        onChange={(e) => setHeroInput(e.target.value)}
                        placeholder="Search biryani, dosa, or ask Genie..."
                        className="w-full rounded-xl bg-transparent py-2.5 pl-8 pr-2 text-sm text-[#1F1D1B] placeholder:text-[#7A6F69] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        className="flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3.5 py-2.5 text-xs font-semibold text-[#1F1D1B] transition-colors hover:border-[#F04E5C]/40 hover:bg-[#FFF0F2] sm:flex-none whitespace-nowrap"
                      >
                        Search
                      </button>
                      <button
                        type="button"
                        onClick={handleHeroAskGenie}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F04E5C] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#DC3C4A] active:scale-95 sm:flex-none whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Ask Genie
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => openGenieWithPrompt('I want something spicy under ₹300 in 30 minutes')}
                      className="rounded-xl bg-white/80 px-3 py-1.5 font-medium text-[#5C534E] transition-colors hover:bg-white hover:text-[#D93848]"
                    >
                      Spicy under ₹300
                    </button>
                    <button
                      type="button"
                      onClick={() => openGenieWithPrompt('Plan a meal for 4 people under ₹1000')}
                      className="rounded-xl bg-white/80 px-3 py-1.5 font-medium text-[#5C534E] transition-colors hover:bg-white hover:text-[#D93848]"
                    >
                      Meal for 4 under ₹1,000
                    </button>
                    <button
                      type="button"
                      onClick={() => openGenieWithPrompt('Show me the best biryani near me')}
                      className="rounded-xl bg-white/80 px-3 py-1.5 font-medium text-[#5C534E] transition-colors hover:bg-white hover:text-[#D93848]"
                    >
                      Top biryani picks
                    </button>
                    {!user && (
                      <button
                        type="button"
                        onClick={() => setAuthOpen(true)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 font-semibold text-[#D93848] underline decoration-[#F04E5C]/40 underline-offset-4 hover:decoration-[#F04E5C]"
                      >
                        Sign in <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-white/70 bg-[#F9F2EC] shadow-md lg:col-span-6">
                  <img
                    src={HERO_IMAGE}
                    alt="Indian dining table spread with saffron biryani, dosa, paneer butter masala, and warm breads"
                    referrerPolicy="no-referrer"
                    className="h-full min-h-[260px] w-full object-cover lg:min-h-[340px]"
                  />
                </div>
              </div>
            </section>

            {/* Popular Cuisines Visual Row */}
            <section>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B] md:text-[26px]">
                    Craving something?
                  </h2>
                  <p className="mt-0.5 text-sm text-[#5C534E]">
                    Tap a cuisine to jump right into matching kitchens near you.
                  </p>
                </div>
                {activeCuisine !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setActiveCuisine('All')}
                    className="text-xs font-semibold text-[#F04E5C] hover:underline whitespace-nowrap"
                  >
                    Show all cuisines
                  </button>
                )}
              </div>
              <div className="mt-5 grid grid-cols-4 gap-3 sm:gap-4 lg:grid-cols-8">
                {CUISINE_LIST.map((c) => {
                  const selected = activeCuisine === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setActiveCuisine(selected ? 'All' : c)}
                      className="group flex flex-col items-center text-center"
                    >
                      <div
                        className={`h-[68px] w-[68px] overflow-hidden rounded-2xl border-2 p-0.5 transition-all duration-200 sm:h-20 sm:w-20 ${
                          selected
                            ? 'scale-105 border-[#F04E5C] bg-[#FFF0F2] shadow-md'
                            : 'border-[#EFE3DA] bg-white group-hover:-translate-y-0.5 group-hover:border-[#F97316]/50 group-hover:shadow-sm'
                        }`}
                      >
                        <img
                          src={getCuisineImage(c)}
                          alt={c}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full rounded-[13px] object-cover"
                        />
                      </div>
                      <span
                        className={`mt-2 text-xs font-semibold leading-tight ${
                          selected ? 'text-[#DC3C4A]' : 'text-[#1F1D1B] group-hover:text-[#F04E5C]'
                        }`}
                      >
                        {c}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Recently Viewed Restaurants (only when present) */}
            {recentlyViewedRestaurants.length > 0 && (
              <section>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B]">
                  Recently viewed
                </h2>
                <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {recentlyViewedRestaurants.slice(0, 3).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openRestaurant(r.id)}
                      className="twiggy-card group flex items-center gap-3.5 rounded-2xl p-3 text-left"
                    >
                      <CuisineVisual
                        cuisine={r.cuisine}
                        alt={r.name}
                        restaurantId={r.id}
                        className="h-16 w-20 shrink-0 rounded-xl"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C] transition-colors">
                          {r.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#7A6F69]">
                          {r.cuisine} · {r.eta_minutes} min ETA
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#ECF9F2] px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#15803D]">
                          <Star className="h-3 w-3 fill-[#15803D] text-[#15803D]" />
                          {r.rating.toFixed(1)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Popular Near You / Fastest Open Kitchens */}
            {trendingRestaurants.length > 0 && (
              <section>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B] md:text-[26px]">
                      Popular near you
                    </h2>
                    <p className="mt-1 text-sm text-[#5C534E]">
                      Open kitchens delivering fastest to {location.city}.
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-3">
                  {trendingRestaurants.map((r) => {
                    const highlight = restaurantHighlight(r);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => openRestaurant(r.id)}
                        className="twiggy-card group flex flex-col overflow-hidden rounded-2xl text-left"
                      >
                        <CuisineVisual
                          cuisine={r.cuisine}
                          alt={r.name}
                          restaurantId={r.id}
                          className="aspect-[16/10] w-full"
                        />
                        <div className="flex flex-1 flex-col p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="truncate text-base font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                              {r.name}
                            </h3>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#ECF9F2] px-2 py-0.5 text-xs font-bold tabular-nums text-[#15803D]">
                              <Star className="h-3 w-3 fill-[#15803D] text-[#15803D]" />
                              {r.rating.toFixed(1)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-[#5C534E]">
                            {r.cuisine} · {priceBandLabel(r.price_band)} · {r.distance_km} km
                          </p>
                          <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] font-semibold tabular-nums">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF2E6] px-2 py-0.5 text-[#C2410C]">
                              <Clock className="h-3 w-3" /> {r.eta_minutes} min
                            </span>
                            {highlight && (
                              <span className="rounded-lg bg-[#FFF9E5] px-2 py-0.5 text-[#92400E]">
                                {highlight}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Top-Rated Restaurants */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B] md:text-[28px]">
                    {activeCuisine === 'All'
                      ? `Top-rated in ${location.city}`
                      : `${activeCuisine} in ${location.city}`}
                  </h2>
                  <p className="mt-1 text-sm text-[#5C534E]">
                    Sorted by rating with live open status, delivery times, and starting prices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('restaurants');
                    setSearchCity(location.city);
                    setView('search');
                  }}
                  className="text-sm font-semibold text-[#F04E5C] underline decoration-[#F04E5C]/35 underline-offset-4 hover:decoration-[#F04E5C]"
                >
                  Explore all {datasetStats?.restaurants ?? 120} restaurants
                </button>
              </div>

              {loadingHome ? (
                <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-72 animate-pulse rounded-2xl bg-[#F4EAE2]" />
                  ))}
                </div>
              ) : (
                <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {topRatedRestaurants.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openRestaurant(r.id)}
                      className="twiggy-card group flex flex-col overflow-hidden rounded-2xl text-left"
                    >
                      <CuisineVisual
                        cuisine={r.cuisine}
                        alt={r.name}
                        restaurantId={r.id}
                        className="aspect-[16/10] w-full"
                      />
                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-base font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                            {r.name}
                          </h3>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#ECF9F2] px-2 py-0.5 text-xs font-bold tabular-nums text-[#15803D]">
                            <Star className="h-3 w-3 fill-[#15803D] text-[#15803D]" />
                            {r.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-[#5C534E]">
                          {r.cuisine} · {priceBandLabel(r.price_band)} ·{' '}
                          <span className={r.is_open ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#DC3C4A]'}>
                            {r.is_open ? 'Open now' : 'Closed'}
                          </span>
                        </p>
                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] font-semibold tabular-nums">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF2E6] px-2 py-0.5 text-[#C2410C]">
                            <Clock className="h-3 w-3" /> {r.eta_minutes} min
                          </span>
                          <span className="rounded-lg bg-[#F9F2EC] px-2 py-0.5 text-[#5C534E]">
                            From ₹{r.min_price}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Your Next Food Obsession (Recommended Dishes) */}
            <section className="border-t border-[#EFE3DA] pt-10">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B] md:text-[28px]">
                    Your next food obsession
                  </h2>
                  <p className="mt-1 text-sm text-[#5C534E]">
                    {hasExplicitPrefs && user
                      ? `Filtered for your selected preferences (${[
                          user.diet ? userDietLabel(user.diet) : null,
                          user.allergens.length > 0 ? `excluding ${user.allergens.join(', ')}` : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}).`
                      : 'Top-rated veg, egg, and non-veg dishes from open kitchens near you.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('dishes');
                    setSearchCity(location.city);
                    setView('search');
                  }}
                  className="text-sm font-semibold text-[#F04E5C] underline decoration-[#F04E5C]/35 underline-offset-4 hover:decoration-[#F04E5C]"
                >
                  Search all {datasetStats?.dishes.toLocaleString() ?? '3,000'} dishes
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {recommendedDishes.map((d) => (
                  <div
                    key={d.id}
                    className="twiggy-card group flex items-start gap-3.5 rounded-2xl p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDish(d)}
                      className="shrink-0 overflow-hidden rounded-xl"
                    >
                      <DishThumbnail
                        dishName={d.name}
                        dishId={d.id}
                        cuisine={d.restaurant_cuisine}
                        className="h-24 w-24 rounded-xl"
                      />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col self-stretch">
                      <button type="button" onClick={() => setSelectedDish(d)} className="text-left">
                        <p className="truncate text-[11px] font-medium text-[#7A6F69]">
                          {d.restaurant_name} ·{' '}
                          <span
                            className={
                              d.veg_type === 'veg'
                                ? 'font-semibold text-[#15803D]'
                                : d.veg_type === 'egg'
                                  ? 'font-semibold text-[#B45309]'
                                  : 'font-semibold text-[#DC3C4A]'
                            }
                          >
                            {dietShortLabel(d.veg_type, d.jain_friendly)}
                          </span>
                        </p>
                        <h3 className="mt-0.5 truncate text-sm font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                          {d.name}
                        </h3>
                        {d.variant_label && (
                          <p className="truncate text-[10px] font-medium text-[#5C534E]">
                            Variant: {d.variant_label}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums text-[#5C534E]">
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-[#ECF9F2] px-1.5 py-0.5 font-semibold text-[#15803D]">
                            <Star className="h-2.5 w-2.5 fill-[#15803D]" /> {d.rating.toFixed(1)}
                          </span>
                          <span>{d.prep_minutes} min prep</span>
                          <span>·</span>
                          <span>{spiceLabel(d.spice_level)}</span>
                        </div>
                      </button>

                      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                        <span className="text-[15px] font-bold tabular-nums text-[#1F1D1B]">₹{d.price}</span>
                        <CartQuantityControl
                          dishId={d.id}
                          dishName={d.name}
                          quantity={getCartItemQuantity(cart, d.id)}
                          onAdd={(id) => handleAddDish(id, 1)}
                          onUpdateQuantity={handleUpdateDishQuantity}
                          disabled={d.safety ? !d.safety.safe : d.restaurant_is_open === false}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Real Data-Backed Value Picks */}
            {valueDishes.length > 0 && (
              <section className="rounded-3xl border border-[#F2DFB6] bg-[#FFF9E6]/75 p-5 sm:p-7">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1F1D1B]">
                      Pocket-friendly picks under ₹250
                    </h2>
                    <p className="mt-1 text-sm text-[#5C534E]">
                      Lowest actual menu prices from open kitchens in {location.city}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode('dishes');
                      setSearchMaxPrice('250');
                      setSearchCity(location.city);
                      setView('search');
                    }}
                    className="text-sm font-semibold text-[#C2410C] underline decoration-[#F97316]/40 underline-offset-4 hover:decoration-[#C2410C]"
                  >
                    See all value dishes
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {valueDishes.slice(0, 3).map((d) => (
                    <div
                      key={d.id}
                      className="twiggy-card group flex items-center gap-3 rounded-2xl p-3"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDish(d)}
                        className="shrink-0 overflow-hidden rounded-xl"
                      >
                        <DishThumbnail
                          dishName={d.name}
                          dishId={d.id}
                          cuisine={d.restaurant_cuisine}
                          className="h-18 w-18 rounded-xl"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => setSelectedDish(d)} className="block w-full text-left">
                          <h3 className="truncate text-sm font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                            {d.name}
                          </h3>
                          {d.variant_label && (
                            <p className="truncate text-[10px] font-medium text-[#5C534E]">
                              Variant: {d.variant_label}
                            </p>
                          )}
                          <p className="truncate text-xs text-[#7A6F69] tabular-nums">
                            {d.restaurant_name} · {d.prep_minutes} min prep · {d.rating.toFixed(1)}★
                          </p>
                        </button>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-sm font-bold tabular-nums text-[#C2410C]">₹{d.price}</span>
                          <CartQuantityControl
                            dishId={d.id}
                            dishName={d.name}
                            quantity={getCartItemQuantity(cart, d.id)}
                            onAdd={(id) => handleAddDish(id, 1)}
                            onUpdateQuantity={handleUpdateDishQuantity}
                            disabled={d.safety ? !d.safety.safe : d.restaurant_is_open === false}
                            size="sm"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* === SEARCH === */}
        {view === 'search' && (
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE3DA] pb-6">
              <div>
                <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1F1D1B]">
                  Search food & restaurants
                </h1>
                <p className="mt-1 text-sm text-[#5C534E]">
                  Filter by cuisine, rating, price range, diet, spice level, delivery time, and allergen exclusions.
                </p>
              </div>
              <div className="flex rounded-xl border border-[#EFE3DA] bg-[#F9F2EC] p-1">
                <button
                  type="button"
                  onClick={() => setSearchMode('restaurants')}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                    searchMode === 'restaurants' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
                  }`}
                >
                  Restaurants ({searchRestaurantsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode('dishes')}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                    searchMode === 'dishes' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
                  }`}
                >
                  Dishes ({searchDishesList.length})
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6F69]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search biryani, dosa, paneer, restaurant..."
                  className="w-full rounded-xl border border-[#EFE3DA] bg-white py-2.5 pl-9 pr-3 text-sm focus:border-[#F04E5C] focus:outline-none focus:ring-2 focus:ring-[#F04E5C]/15"
                />
              </div>

              <select
                value={searchCity}
                onChange={(e) => setSearchCity(e.target.value)}
                aria-label="City filter"
                className="rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none focus:ring-2 focus:ring-[#F04E5C]/15"
              >
                <option value="All">All cities</option>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={searchCuisine}
                onChange={(e) => setSearchCuisine(e.target.value)}
                aria-label="Cuisine filter"
                className="rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none focus:ring-2 focus:ring-[#F04E5C]/15"
              >
                {CUISINES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All cuisines' : c}
                  </option>
                ))}
              </select>

              <select
                value={searchDiet}
                onChange={(e) => setSearchDiet(e.target.value)}
                aria-label="Diet filter"
                className="rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none focus:ring-2 focus:ring-[#F04E5C]/15"
              >
                <option value="">Any diet</option>
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain-friendly</option>
                <option value="egg">Eggetarian</option>
                <option value="nonveg">Non-vegetarian</option>
              </select>

              <select
                value={searchSort}
                onChange={(e) => setSearchSort(e.target.value as 'rating' | 'eta' | 'price_asc')}
                aria-label="Sort order"
                className="rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none focus:ring-2 focus:ring-[#F04E5C]/15"
              >
                <option value="rating">Sort: Rating</option>
                <option value="eta">Sort: Fastest ETA</option>
                <option value="price_asc">Sort: Price low–high</option>
              </select>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C534E]">
                <input
                  type="checkbox"
                  checked={searchOpenOnly}
                  onChange={(e) => setSearchOpenOnly(e.target.checked)}
                  className="accent-[#F04E5C]"
                />
                Open now only
              </label>

              <select
                value={searchMaxEta}
                onChange={(e) => setSearchMaxEta(e.target.value)}
                className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
              >
                <option value="">Any delivery time</option>
                <option value="25">Under 25 min</option>
                <option value="35">Under 35 min</option>
                <option value="45">Under 45 min</option>
              </select>

              {searchMode === 'restaurants' ? (
                <>
                  <select
                    value={searchMinRating}
                    onChange={(e) => setSearchMinRating(e.target.value)}
                    className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
                  >
                    <option value="">Any rating</option>
                    <option value="4">4.0+ rating</option>
                    <option value="4.5">4.5+ rating</option>
                  </select>
                  <select
                    value={searchPriceBand}
                    onChange={(e) => setSearchPriceBand(e.target.value)}
                    className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
                  >
                    <option value="">Any price range</option>
                    <option value="1">₹ Budget</option>
                    <option value="2">₹₹ Mid-range</option>
                    <option value="3">₹₹₹ Premium</option>
                  </select>
                </>
              ) : (
                <>
                  <select
                    value={searchMaxPrice}
                    onChange={(e) => setSearchMaxPrice(e.target.value)}
                    className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
                  >
                    <option value="">Any price</option>
                    <option value="200">Under ₹200</option>
                    <option value="250">Under ₹250</option>
                    <option value="300">Under ₹300</option>
                    <option value="500">Under ₹500</option>
                  </select>
                  <select
                    value={searchSpice}
                    onChange={(e) => setSearchSpice(e.target.value)}
                    className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:outline-none"
                  >
                    <option value="">Any spice</option>
                    <option value="mild">Mild (1–2)</option>
                    <option value="spicy">Spicy (4–5)</option>
                  </select>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-[#7A6F69]">Exclude:</span>
                    {ALLERGENS.map((a) => {
                      const active = searchExcludeAllergens.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() =>
                            setSearchExcludeAllergens((prev) =>
                              prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-[#F04E5C] bg-[#F04E5C] text-white'
                              : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#F04E5C]/40'
                          }`}
                        >
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {loadingSearch ? (
              <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-56 animate-pulse rounded-2xl bg-[#F4EAE2]" />
                ))}
              </div>
            ) : searchMode === 'restaurants' ? (
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {searchRestaurantsList.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => openRestaurant(r.id)}
                    className="twiggy-card group flex flex-col overflow-hidden rounded-2xl text-left"
                  >
                    <CuisineVisual
                      cuisine={r.cuisine}
                      alt={r.name}
                      restaurantId={r.id}
                      className="aspect-[16/10] w-full"
                    />
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-base font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                          {r.name}
                        </h3>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#ECF9F2] px-2 py-0.5 text-xs font-bold tabular-nums text-[#15803D]">
                          <Star className="h-3 w-3 fill-[#15803D]" /> {r.rating.toFixed(1)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#5C534E]">
                        {r.city} · {r.cuisine} ·{' '}
                        <span className={r.is_open ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#DC3C4A]'}>
                          {r.is_open ? 'Open now' : 'Closed'}
                        </span>
                      </p>
                      <div className="mt-2.5 flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                        <span className="rounded-lg bg-[#FFF2E6] px-2 py-0.5 text-[#C2410C]">
                          {r.eta_minutes} min ETA
                        </span>
                        <span className="rounded-lg bg-[#F9F2EC] px-2 py-0.5 text-[#5C534E]">
                          {priceBandLabel(r.price_band)}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {searchDishesList.map((d) => (
                  <div
                    key={d.id}
                    className="twiggy-card group flex items-start gap-3 rounded-2xl p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDish(d)}
                      className="shrink-0 overflow-hidden rounded-xl"
                    >
                      <DishThumbnail
                        dishName={d.name}
                        dishId={d.id}
                        cuisine={d.restaurant_cuisine}
                        className="h-20 w-20 rounded-xl"
                      />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col self-stretch">
                      <button type="button" onClick={() => setSelectedDish(d)} className="block w-full text-left">
                        <p className="truncate text-[11px] text-[#7A6F69]">
                          {d.restaurant_name} · {d.restaurant_city}
                        </p>
                        <h3 className="mt-0.5 truncate text-sm font-semibold text-[#1F1D1B] group-hover:text-[#F04E5C]">
                          {d.name}
                        </h3>
                        {d.variant_label && (
                          <p className="truncate text-[10px] font-medium text-[#5C534E]">
                            Variant: {d.variant_label}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C534E] tabular-nums">
                          <span className={d.veg_type === 'veg' ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#DC3C4A]'}>
                            {dietShortLabel(d.veg_type, d.jain_friendly)}
                          </span>
                          <span>·</span>
                          <span>{d.prep_minutes} min prep</span>
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-[#ECF9F2] px-1.5 py-0.5 font-semibold text-[#15803D]">
                            <Star className="h-2.5 w-2.5 fill-[#15803D]" /> {d.rating.toFixed(1)}
                          </span>
                        </div>
                      </button>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
                        <span className="text-[15px] font-bold tabular-nums text-[#1F1D1B]">₹{d.price}</span>
                        <CartQuantityControl
                          dishId={d.id}
                          dishName={d.name}
                          quantity={getCartItemQuantity(cart, d.id)}
                          onAdd={(id) => handleAddDish(id, 1)}
                          onUpdateQuantity={handleUpdateDishQuantity}
                          disabled={d.safety ? !d.safety.safe : d.restaurant_is_open === false}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === RESTAURANT DETAILS & MENU === */}
        {view === 'restaurant' && selectedRestaurantId && (
          <RestaurantView
            restaurantId={selectedRestaurantId}
            user={user}
            token={token}
            cart={cart}
            onBack={() => setView('discover')}
            onSelectDish={setSelectedDish}
            onQuickAdd={(id) => handleAddDish(id, 1)}
            onUpdateQuantity={handleUpdateDishQuantity}
            onAskGenie={openGenieWithPrompt}
          />
        )}

        {/* === GENIE AI ASSISTANT === */}
        {view === 'genie' && (
          <GenieView
            user={user}
            token={token}
            location={location}
            cart={cart}
            initialPrompt={genieInitialPrompt}
            onConsumeInitialPrompt={() => setGenieInitialPrompt(null)}
            onUserChange={syncUserLocation}
            onCartChange={setCart}
            onOrderPlaced={(order) => {
              setOrders((prev) => [order, ...prev]);
              showToast('ok', `Order ${order.id} placed · ₹${order.total}`);
            }}
            onSelectDish={setSelectedDish}
            onSelectRestaurant={openRestaurant}
            onOpenCart={() => setCartOpen(true)}
            onOpenLocation={() => setLocationOpen(true)}
            onRequireAuth={() => setAuthOpen(true)}
          />
        )}

        {/* === ORDERS & GROUP ORDERING === */}
        {view === 'orders' && (
          <OrdersView
            user={user}
            token={token}
            city={location.city}
            orders={orders}
            pendingGroupInvite={pendingGroupInvite}
            onClearPendingGroupInvite={() => {
              setPendingGroupInvite(null);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('group');
                url.searchParams.delete('invite');
                window.history.replaceState({}, '', url.toString());
              } catch {
                // Ignore history API errors
              }
            }}
            onOrdersChange={setOrders}
            onCartChange={setCart}
            onOpenCart={() => setCartOpen(true)}
            onRequireAuth={() => setAuthOpen(true)}
          />
        )}

        {/* === PREFERENCES, AUTH & MCP === */}
        {view === 'preferences' && (
          <PreferencesView
            user={user}
            token={token}
            onUserChange={syncUserLocation}
            onLogout={handleLogout}
            onRequireAuth={() => setAuthOpen(true)}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="mt-16 border-t border-[#EFE3DA] bg-[#FFF2E6]/45">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-[#5C534E] sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-sm font-bold text-[#F04E5C]">Twiggy Genie</span>
            <span aria-hidden="true">·</span>
            <span>
              {datasetStats
                ? `${datasetStats.restaurants} restaurants · ${datasetStats.dishes.toLocaleString()} dishes`
                : 'Official Twiggy Genie catalog'}
            </span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setView('preferences')}
              className="font-semibold text-[#1F1D1B] hover:text-[#F04E5C]"
            >
              Preferences & MCP
            </button>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <LocationModal
        open={locationOpen}
        onClose={() => setLocationOpen(false)}
        location={location}
        user={user}
        onApplyLocation={handleApplyLocation}
        onSaveAddresses={user ? handleSaveAddresses : undefined}
      />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        user={user}
        token={token}
        location={location}
        cart={cart}
        onCartChange={setCart}
        onOrderPlaced={(order) => {
          setOrders((prev) => [order, ...prev]);
          setView('orders');
          showToast('ok', `Order ${order.id} placed with ${order.restaurant_name}`);
        }}
        onRequireAuth={() => {
          setCartOpen(false);
          setAuthOpen(true);
        }}
      />

      <DishModal
        dish={selectedDish}
        user={user}
        cartQuantity={selectedDish ? getCartItemQuantity(cart, selectedDish.id) : 0}
        onClose={() => setSelectedDish(null)}
        onAdd={handleAddDish}
        onUpdateQuantity={handleUpdateDishQuantity}
        onAskGenie={openGenieWithPrompt}
      />

      <AuthPrompt
        open={authOpen}
        initialMode={authMode}
        defaultCity={location.city}
        onClose={() => setAuthOpen(false)}
        onSuccess={(u, t) => void hydrateSession(u, t)}
      />

      {toast && (
        <div
          role="status"
          className={`animate-fade-up fixed bottom-5 right-5 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
            toast.kind === 'ok' ? 'bg-[#15803D] text-white' : 'bg-[#DC3C4A] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
