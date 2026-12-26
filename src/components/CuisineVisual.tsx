import { useState } from 'react';
import {
  CakeSlice,
  Fish,
  Flame,
  Salad,
  Sandwich,
  Soup,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react';
import { getDishCategory, getDishImage, getRestaurantImage, isSafeImageUrl } from '../lib/media';

interface CuisineVisualProps {
  cuisine: string;
  alt: string;
  className?: string;
  restaurantId?: string;
  showCategoryCaption?: boolean;
}

const KITCHEN_PALETTES = [
  { bg: 'from-[#FFF0F2] via-[#FFE5E8] to-[#FFD8DE]', ink: 'text-[#8F1D2B]', badge: 'bg-white/85 text-[#D93848]', accent: 'text-[#D93848]' },
  { bg: 'from-[#FFF4E8] via-[#FFE8D1] to-[#FFDCC0]', ink: 'text-[#7C3409]', badge: 'bg-white/85 text-[#C2410C]', accent: 'text-[#EA580C]' },
  { bg: 'from-[#ECF9F2] via-[#DCF2E6] to-[#C8EAD8]', ink: 'text-[#14532D]', badge: 'bg-white/85 text-[#15803D]', accent: 'text-[#16A34A]' },
  { bg: 'from-[#FFF9E6] via-[#FFF1C4] to-[#FFE7A3]', ink: 'text-[#784A0A]', badge: 'bg-white/85 text-[#B45309]', accent: 'text-[#D97706]' },
  { bg: 'from-[#F3F0FA] via-[#E9E2F8] to-[#DDD2F4]', ink: 'text-[#432B78]', badge: 'bg-white/85 text-[#6D28D9]', accent: 'text-[#7C3AED]' },
  { bg: 'from-[#EBF5FA] via-[#DAEBF4] to-[#C8E1EE]', ink: 'text-[#184863]', badge: 'bg-white/85 text-[#0369A1]', accent: 'text-[#0284C7]' },
];

function getInitials(label: string): string {
  const words = (label || '')
    .replace(/\d+/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'TG';
}

function paletteIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % KITCHEN_PALETTES.length;
}

function CuisineMark({ cuisine, className = 'h-4 w-4' }: { cuisine: string; className?: string }) {
  const c = (cuisine || '').toLowerCase();
  if (c.includes('seafood')) return <Fish className={className} aria-hidden="true" />;
  if (c.includes('dessert')) return <CakeSlice className={className} aria-hidden="true" />;
  if (c.includes('healthy')) return <Salad className={className} aria-hidden="true" />;
  if (c.includes('biryani')) return <Flame className={className} aria-hidden="true" />;
  if (c.includes('street')) return <Sandwich className={className} aria-hidden="true" />;
  if (c.includes('chinese')) return <Soup className={className} aria-hidden="true" />;
  if (c.includes('south')) return <Wheat className={className} aria-hidden="true" />;
  return <UtensilsCrossed className={className} aria-hidden="true" />;
}

/**
 * Displays a verified, cuisine-appropriate food photograph mapped by restaurant ID
 * (R001-R120) with a warm branded fallback if an image fails to load.
 */
export function CuisineVisual({
  cuisine,
  alt,
  className = 'aspect-[4/3]',
  restaurantId,
}: CuisineVisualProps) {
  const src = getRestaurantImage(restaurantId, cuisine);
  const [failed, setFailed] = useState(false);
  const p = KITCHEN_PALETTES[paletteIndex(restaurantId || alt || cuisine)];
  const initials = getInitials(alt || cuisine);
  const compact =
    className.includes('h-12') ||
    className.includes('h-14') ||
    className.includes('h-16') ||
    className.includes('h-10');

  if (src && isSafeImageUrl(src) && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#F9F2EC] ${className}`}>
        <img
          src={src}
          alt={`${alt} — ${cuisine}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        {!compact && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1F1D1B]/35 to-transparent" />
        )}
        {!compact && (
          <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-white/92 px-2 py-0.5 text-[10px] font-semibold text-[#1F1D1B] shadow-xs backdrop-blur-xs">
            <CuisineMark cuisine={cuisine} className="h-3 w-3 shrink-0 text-[#F04E5C]" />
            <span className="truncate">{cuisine}</span>
          </span>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br ${p.bg} ${p.ink} ${className}`}
        aria-label={`${alt} — ${cuisine} kitchen`}
      >
        <span className="font-display text-sm font-bold leading-none tracking-tight">{initials}</span>
        <CuisineMark cuisine={cuisine} className={`mt-1 h-3 w-3 ${p.accent}`} />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${p.bg} p-4 ${p.ink} ${className}`}
      aria-label={`${alt} — ${cuisine} kitchen`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/45 blur-md"
      />
      <div className="relative flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${p.badge}`}>
          <CuisineMark cuisine={cuisine} className="h-3 w-3 shrink-0" />
          <span className="truncate">{cuisine}</span>
        </span>
      </div>
      <div className="relative min-w-0">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/80 font-display text-xs font-bold tracking-tight shadow-xs">
          {initials}
        </span>
        <p className="mt-2 truncate font-display text-base font-semibold leading-tight tracking-tight">
          {alt}
        </p>
      </div>
    </div>
  );
}

interface DishThumbnailProps {
  dishName: string;
  dishId?: string | null;
  cuisine?: string | null;
  alt?: string;
  className?: string;
}

const CATEGORY_PLACEHOLDER_STYLES: Record<
  string,
  { bg: string; ink: string; label: string; iconBg: string }
> = {
  'Biryani & Rice': { bg: 'bg-[#FFF4E6]', ink: 'text-[#9A4209]', iconBg: 'bg-white/80', label: 'Biryani' },
  'South Indian Classics': { bg: 'bg-[#FFF8E1]', ink: 'text-[#8C5B06]', iconBg: 'bg-white/80', label: 'South Indian' },
  'Wok & Noodles': { bg: 'bg-[#FFF0EE]', ink: 'text-[#B43326]', iconBg: 'bg-white/80', label: 'Wok' },
  'Street Snacks & Chaat': { bg: 'bg-[#FFF2E6]', ink: 'text-[#A24414]', iconBg: 'bg-white/80', label: 'Chaat' },
  'Healthy Bowls & Salads': { bg: 'bg-[#ECF9F2]', ink: 'text-[#166534]', iconBg: 'bg-white/80', label: 'Healthy' },
  'Desserts & Sweets': { bg: 'bg-[#FFF0F4]', ink: 'text-[#A62853]', iconBg: 'bg-white/80', label: 'Dessert' },
  'Coastal & Seafood': { bg: 'bg-[#ECF5FB]', ink: 'text-[#155E75]', iconBg: 'bg-white/80', label: 'Seafood' },
  'Breads, Rice & Plates': { bg: 'bg-[#F8F1E7]', ink: 'text-[#6D4C2F]', iconBg: 'bg-white/80', label: 'Plate' },
  'Curries & Gravies': { bg: 'bg-[#FFF1EA]', ink: 'text-[#9D3B1D]', iconBg: 'bg-white/80', label: 'Curry' },
};

export function DishThumbnail({
  dishName,
  dishId,
  cuisine,
  alt,
  className = 'h-20 w-20 rounded-xl',
}: DishThumbnailProps) {
  const src = getDishImage(dishName, cuisine, dishId);
  const [failed, setFailed] = useState(false);

  if (src && isSafeImageUrl(src) && !failed) {
    return (
      <div className={`relative shrink-0 overflow-hidden bg-[#F9F2EC] ${className}`}>
        <img
          src={src}
          alt={alt ?? dishName}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  const category = getDishCategory(dishName, cuisine);
  const style = CATEGORY_PLACEHOLDER_STYLES[category] ?? {
    bg: 'bg-[#FFF2E8]',
    ink: 'text-[#9A4209]',
    iconBg: 'bg-white/80',
    label: cuisine || 'Dish',
  };

  return (
    <div
      className={`flex shrink-0 flex-col items-center justify-center gap-1 px-1.5 text-center ${style.bg} ${style.ink} ${className}`}
      aria-label={`${alt ?? dishName} (${category})`}
    >
      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${style.iconBg}`}>
        <CuisineMark cuisine={cuisine || category} className="h-4 w-4" />
      </span>
      <span className="max-w-full truncate text-[9px] font-semibold leading-tight opacity-90">
        {style.label}
      </span>
    </div>
  );
}
