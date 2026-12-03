import React, { useMemo } from 'react';
import { SeoRouteConfig } from '../types/seoTypes';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SeoFaqSection } from '../components/SeoFaqSection';
import { SeoFoodGrid } from '../components/SeoFoodGrid';
import { FoodCard } from '../components/FoodCard';
import { useStore } from '../context/StoreContext';
import { useRestaurant } from '../context/RestaurantContext';
import { isCategoryMatch, getActiveCategoryTabs } from '../utils/categoryUtils';
import {
  Flame,
  ArrowRight,
  Sparkles,
  ShoppingBag,
  ShieldCheck,
  Clock,
  MapPin,
  Utensils,
} from 'lucide-react';

interface HomePageProps {
  routeConfig: SeoRouteConfig;
  onOpenShapeGuide?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ routeConfig, onOpenShapeGuide }) => {
  const { menu, isLoadingMenu } = useStore();
  const {
    isFlagship,
    restaurantName,
    restaurantSlug,
    tagline,
    menuDescription,
    address,
    selectedBranch,
    isLoadingRestaurant,
  } = useRestaurant();

  // Filter only in-stock items from live database menu
  const activeMenu = useMemo(() => {
    return menu.filter((item) => item.inStock !== false);
  }, [menu]);

  // Dynamic category tabs derived strictly from this restaurant's live menu
  const dynamicCategoryTabs = useMemo(() => {
    return getActiveCategoryTabs(menu, false).filter((tab) => tab.count > 0);
  }, [menu]);

  // Select featured items for flagship MOZZ storefront
  const featuredPocketPizzas = useMemo(() => {
    if (!isFlagship) return [];
    return activeMenu.filter(
      (item) =>
        isCategoryMatch(item.category, 'pocket_pizza_veg') ||
        isCategoryMatch(item.category, 'pocket_pizza_nonveg')
    ).slice(0, 4);
  }, [activeMenu, isFlagship]);

  const featuredChineseStarters = useMemo(() => {
    if (!isFlagship) return [];
    return activeMenu.filter((item) =>
      isCategoryMatch(item.category, 'chinese_starters')
    ).slice(0, 4);
  }, [activeMenu, isFlagship]);

  const featuredMomos = useMemo(() => {
    if (!isFlagship) return [];
    return activeMenu.filter((item) =>
      isCategoryMatch(item.category, 'momos')
    ).slice(0, 4);
  }, [activeMenu, isFlagship]);

  // Dynamic non-flagship storefront (MAATIDUM and all existing/future restaurants)
  if (!isFlagship) {
    const activeSlug = (restaurantSlug || '').toLowerCase();
    const fullMenuHref = activeSlug ? `/r/${activeSlug}/menu` : '/';
    const dynamicDescription =
      menuDescription ||
      tagline ||
      'Explore freshly prepared dishes available for direct online ordering.';
    const watermarkText = (restaurantName || activeSlug || 'MENU')
      .trim()
      .slice(0, 10)
      .toUpperCase();
    const branchAddress = selectedBranch?.address || address;
    const isLoading = isLoadingRestaurant || isLoadingMenu;

    return (
      <div className="min-h-screen bg-stone-50">
        <Breadcrumbs items={routeConfig.breadcrumbs} />

        {/* Dynamic Restaurant Hero Banner */}
        <section className="bg-[#0B1120] text-white py-12 sm:py-16 px-4 sm:px-6 relative overflow-hidden border-b border-slate-800">
          <div className="absolute -top-28 -left-28 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-28 -right-28 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

          {/* Dynamic restaurant watermark */}
          <div className="absolute top-2 right-4 sm:right-10 opacity-[0.04] pointer-events-none text-7xl sm:text-9xl md:text-[10rem] font-black text-white select-none tracking-tight">
            {watermarkText}
          </div>

          <div className="max-w-7xl mx-auto relative z-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-950/40 border border-rose-900/60 text-rose-300 text-xs font-bold uppercase tracking-wider mb-4">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{selectedBranch?.name || 'Official Online Ordering'}</span>
            </div>

            <div className="text-xs sm:text-sm font-medium text-slate-400 tracking-wide mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
              <span>Order Online from {restaurantName} on Starters4U</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-display tracking-tight text-white leading-tight mb-4 max-w-4xl">
              {restaurantName}
            </h1>

            <p className="text-slate-300 text-sm sm:text-base leading-relaxed mb-7 max-w-2xl">
              {dynamicDescription}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 mb-8">
              <a
                href={fullMenuHref}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#E1144B] to-[#EA580C] hover:from-[#D01042] hover:to-[#D94E08] text-white font-bold text-sm shadow-lg shadow-rose-950/40 flex items-center gap-2 transition duration-200"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Explore Full Menu</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-800/80 text-xs sm:text-sm text-slate-400">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Direct Kitchen Ordering</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Freshly Prepared to Order</span>
              </div>
              {branchAddress && (
                <div className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="truncate">{branchAddress}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Dynamic Category Hub (rendered strictly from configured menu categories) */}
        {dynamicCategoryTabs.length > 0 && (
          <section className="py-10 bg-white border-b border-stone-200" aria-label="Explore Categories">
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <div className="mb-6">
                <span className="text-xs font-bold text-primary-700 uppercase tracking-wider">Quick Navigation</span>
                <h2 className="text-xl sm:text-2xl font-bold text-stone-900 font-display mt-0.5">
                  Browse {restaurantName} Categories
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {dynamicCategoryTabs.map((cat) => (
                  <a
                    key={cat.id}
                    href={`${fullMenuHref}?category=${encodeURIComponent(cat.id)}`}
                    className="p-3.5 rounded-xl border border-stone-200 hover:border-primary-400 hover:bg-primary-50/40 transition group bg-white shadow-2xs"
                  >
                    <div className="font-semibold text-stone-900 text-sm group-hover:text-primary-700 transition-colors">
                      {cat.name}
                    </div>
                    <div className="text-stone-500 text-xs mt-0.5">
                      {cat.count} {cat.count === 1 ? 'dish' : 'dishes'}
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Dynamic Menu Sections (strictly from active restaurant DB menu; zero dummy or MOZZ items) */}
        {isLoading ? (
          <section className="py-12 bg-stone-50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center text-stone-500 text-sm">
              Loading menu for {restaurantName}...
            </div>
          </section>
        ) : dynamicCategoryTabs.length === 0 ? (
          <section className="py-12 bg-stone-50">
            <div className="max-w-3xl mx-auto px-4 sm:px-6">
              <div className="bg-white rounded-2xl p-10 text-center border border-stone-200">
                <Utensils className="w-8 h-8 text-stone-400 mx-auto mb-3" />
                <h2 className="text-lg font-bold text-stone-900">
                  Menu Coming Soon
                </h2>
                <p className="text-stone-500 text-sm mt-1">
                  {restaurantName} is currently updating its menu items. Please check back shortly.
                </p>
                <a
                  href={fullMenuHref}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition"
                >
                  <span>Go to Full Menu</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </section>
        ) : (
          dynamicCategoryTabs.map((cat, idx) => {
            const catItems = activeMenu
              .filter((item) => isCategoryMatch(item.category, cat.id))
              .slice(0, 4);
            if (catItems.length === 0) return null;
            const bgClass = idx % 2 === 0 ? 'bg-stone-50' : 'bg-white';

            return (
              <section
                key={cat.id}
                className={`py-8 sm:py-12 ${bgClass} ${idx > 0 ? 'border-t border-stone-200' : ''}`}
                aria-label={cat.name}
              >
                <div className="max-w-7xl mx-auto px-4 sm:px-6">
                  <div className="mb-6 sm:mb-8">
                    <div className="flex items-center gap-2 text-rose-700 font-semibold text-xs tracking-wider uppercase mb-1">
                      <Flame className="w-3.5 h-3.5 text-rose-600" />
                      <span>Available to Order Online</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-stone-900 font-display">
                      {cat.name}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                    {catItems.map((item) => (
                      <FoodCard key={item.id} item={item} />
                    ))}
                  </div>

                  <div className="mt-8 sm:mt-10 flex justify-center px-4">
                    <a
                      href={`${fullMenuHref}?category=${encodeURIComponent(cat.id)}`}
                      className="group inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-8 py-3.5 rounded-full bg-gradient-to-r from-[#FF2B5E] via-[#E1144B] to-[#D81141] hover:from-[#EA580C] hover:via-[#F97316] hover:to-[#FB923C] text-white font-bold text-sm sm:text-base shadow-lg shadow-rose-950/15 hover:shadow-xl transition-all duration-200"
                    >
                      <span>View All {cat.name}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform duration-200 shrink-0" />
                    </a>
                  </div>
                </div>
              </section>
            );
          })
        )}

        <SeoFaqSection faqs={routeConfig.faqs} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <Breadcrumbs items={routeConfig.breadcrumbs} />

      {/* Hero Banner Section */}
      <section className="bg-[#0B1120] text-white py-12 sm:py-16 px-4 sm:px-6 relative overflow-hidden border-b border-slate-800">
        {/* Glowing atmospheric gradient background blurs */}
        <div className="absolute -top-28 -left-28 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-28 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Subtle MOZZ watermark text in the background */}
        <div className="absolute top-2 right-4 sm:right-10 opacity-[0.04] pointer-events-none text-8xl sm:text-9xl md:text-[11rem] font-black text-white select-none tracking-tight">
          MOZZ
        </div>

        <div className="max-w-7xl mx-auto relative z-10">
          {/* Header pill badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-950/40 border border-rose-900/60 text-rose-300 text-xs font-bold uppercase tracking-wider mb-4">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Introducing Korean-Style Pocket Pizzas</span>
          </div>

          {/* Subtle branding & ordering context */}
          <div className="text-xs sm:text-sm font-medium text-slate-400 tracking-wide mb-3 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            <span>Order Online from MOZZ Chinese & Pizzateria on Starters4U</span>
          </div>

          {/* Prominent Hero Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-display tracking-tight text-white leading-tight mb-4 max-w-4xl">
            Freshly Baked.{' '}
            <span className="bg-gradient-to-r from-[#FF4B72] via-[#FF8533] to-[#FACC15] bg-clip-text text-transparent">
              Loaded with Love.
            </span>
          </h1>

          <p className="text-slate-300 text-sm sm:text-base leading-relaxed mb-7 max-w-2xl">
            Enjoy Korean-Style Pocket Pizzas baked inside hand-folded dough with cheese and savory fillings, alongside wok-tossed Chinese starters, fried rice & Himalayan momos.
          </p>

          {/* Vibrant Action Buttons */}
          <div className="flex flex-wrap items-center gap-3.5 mb-8">
            <a
              href="/pizza-gachibowli"
              className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#E1144B] to-[#EA580C] hover:from-[#D01042] hover:to-[#D94E08] text-white font-bold text-sm shadow-lg shadow-rose-950/40 flex items-center gap-2 transition duration-200"
            >
              <span>Order Pocket Pizzas</span>
              <ArrowRight className="w-4 h-4" />
            </a>

            <a
              href="/chinese-specials-gachibowli"
              className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#E1144B] to-[#EA580C] hover:from-[#D01042] hover:to-[#D94E08] text-white font-bold text-sm shadow-lg shadow-rose-950/40 flex items-center gap-2 transition duration-200"
            >
              <span>Order MOZZ Chinese Special</span>
              <ArrowRight className="w-4 h-4" />
            </a>

            <a
              href="/r/mozz/menu"
              className="px-5 py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-200 font-semibold text-sm transition border border-slate-700/80 flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4 text-amber-400" />
              <span>Explore Full Menu</span>
            </a>
          </div>

          {/* Quick trust metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-800/80 text-xs sm:text-sm text-slate-400">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Strict Veg & Non-Veg Kitchen Segregation</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Fresh Cooked to Order in Gachibowli</span>
            </div>
            <div className="flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
              <span>Serving Gachibowli, Hyderabad</span>
            </div>
          </div>
        </div>
      </section>

      {/* Crawlable Category Hub */}
      <section className="py-10 bg-white border-b border-stone-200" aria-label="Explore Categories">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="mb-6">
            <span className="text-xs font-bold text-primary-700 uppercase tracking-wider">Quick Navigation</span>
            <h2 className="text-xl sm:text-2xl font-bold text-stone-900 font-display mt-0.5">
              Popular Ordering Categories in Gachibowli
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                title: 'Chinese Starters',
                path: '/chinese-starters-gachibowli',
                desc: 'Manchurian & 65',
              },
              {
                title: 'Veg Starters',
                path: '/veg-starters-gachibowli',
                desc: 'Paneer & Mushroom',
              },
              {
                title: 'Non-Veg Starters',
                path: '/non-veg-starters-gachibowli',
                desc: 'Chicken Specialties',
              },
              {
                title: 'Pocket Pizzas',
                path: '/pizza-gachibowli',
                desc: 'R, C, S Shapes',
              },
              {
                title: 'Korean Pizzas',
                path: '/korean-pocket-pizza-hyderabad',
                desc: 'Handheld Crusts',
              },
              {
                title: 'Himalayan Momos',
                path: '/momos-gachibowli',
                desc: 'Steamed & Fried',
              },
            ].map((cat) => (
              <a
                key={cat.path}
                href={cat.path}
                className="p-3.5 rounded-xl border border-stone-200 hover:border-primary-400 hover:bg-primary-50/40 transition group bg-white shadow-2xs"
              >
                <div className="font-semibold text-stone-900 text-sm group-hover:text-primary-700 transition-colors">
                  {cat.title}
                </div>
                <div className="text-stone-500 text-xs mt-0.5">{cat.desc}</div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Pocket Pizzas Section */}
      <section className="py-8 sm:py-12 bg-stone-50" aria-label="Featured Pocket Pizzas">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="mb-6 sm:mb-8">
            <div className="flex items-center gap-2 text-rose-700 font-semibold text-xs tracking-wider uppercase mb-1">
              <Flame className="w-3.5 h-3.5 text-rose-600" />
              <span>Available to Order Online</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-stone-900 font-display">
              Featured Pocket Pizzas
            </h2>
            <p className="text-stone-600 text-sm sm:text-base mt-1 max-w-2xl">
              Freshly prepared pocket pizzas ready for online ordering in Gachibowli.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
            {featuredPocketPizzas.map((item) => (
              <FoodCard key={item.id} item={item} />
            ))}
          </div>

          {/* Prominent Centred Button: View All Pocket Pizzas */}
          <div className="mt-8 sm:mt-10 flex justify-center px-4">
            <a
              href="/r/mozz/menu?category=pocket-pizzas"
              className="group inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-8 py-3.5 sm:py-4 rounded-full bg-gradient-to-r from-[#FF2B5E] via-[#E1144B] to-[#D81141] hover:from-[#EA580C] hover:via-[#F97316] hover:to-[#FB923C] text-white font-bold text-base sm:text-lg shadow-lg shadow-rose-950/15 hover:shadow-xl hover:shadow-orange-950/20 hover:-translate-y-0.5 hover:scale-[1.02] active:scale-[0.98] focus:outline-none focus:ring-4 focus:ring-rose-500/40 focus:ring-offset-2 transition-all duration-200"
              aria-label="View All Pocket Pizzas on Menu"
            >
              <span>View All Pocket Pizzas</span>
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 transition-transform duration-200 shrink-0" />
            </a>
          </div>
        </div>
      </section>

      {/* Chinese Starters Showcase */}
      <section className="py-8 sm:py-12 bg-white border-t border-stone-200" aria-label="Indo-Chinese Starters">
        <SeoFoodGrid
          items={featuredChineseStarters}
          title="Indo-Chinese Starters"
          description="Wok-tossed starters seasoned with fresh ginger, garlic, and signature spices."
        />
        <div className="mt-8 sm:mt-10 flex justify-center px-4">
          <a
            href="/r/mozz/menu?category=Chinese%20Starters%20Gachibowli"
            className="group inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-8 py-3.5 sm:py-4 rounded-full bg-gradient-to-r from-[#FF2B5E] via-[#E1144B] to-[#D81141] hover:from-[#EA580C] hover:via-[#F97316] hover:to-[#FB923C] text-white font-bold text-base sm:text-lg shadow-lg shadow-rose-950/15 hover:shadow-xl hover:shadow-orange-950/20 hover:-translate-y-0.5 hover:scale-[1.02] active:scale-[0.98] focus:outline-none focus:ring-4 focus:ring-rose-500/40 focus:ring-offset-2 transition-all duration-200"
            aria-label="View All Veg & Non-Veg Chinese Starters in Gachibowli"
          >
            <span>View All Veg &amp; Non-Veg Chinese Starters in Gachibowli</span>
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 transition-transform duration-200 shrink-0" />
          </a>
        </div>
      </section>

      {/* Momos Showcase */}
      <section className="py-8 sm:py-12 bg-stone-50 border-t border-stone-200" aria-label="Steamed and Fried Momos">
        <SeoFoodGrid
          items={featuredMomos}
          title="Steamed & Fried Momos"
          description="Himalayan-style dumplings served with fiery garlic-chili momo chutney and dipping sauce."
        />
        <div className="mt-8 sm:mt-10 flex justify-center px-4">
          <a
            href="/r/mozz/menu?category=Momos%20Gachibowli"
            className="group inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-8 py-3.5 sm:py-4 rounded-full bg-gradient-to-r from-[#FF2B5E] via-[#E1144B] to-[#D81141] hover:from-[#EA580C] hover:via-[#F97316] hover:to-[#FB923C] text-white font-bold text-base sm:text-lg shadow-lg shadow-rose-950/15 hover:shadow-xl hover:shadow-orange-950/20 hover:-translate-y-0.5 hover:scale-[1.02] active:scale-[0.98] focus:outline-none focus:ring-4 focus:ring-rose-500/40 focus:ring-offset-2 transition-all duration-200"
            aria-label="View All Steamed, Fried & Peri Peri Momos"
          >
            <span>View All Steamed, Fried &amp; Peri Peri Momos</span>
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 transition-transform duration-200 shrink-0" />
          </a>
        </div>
      </section>

      {/* FAQs */}
      <SeoFaqSection faqs={routeConfig.faqs} />
    </div>
  );
};
