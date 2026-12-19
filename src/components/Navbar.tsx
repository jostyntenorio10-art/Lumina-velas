import React, { useEffect, useState } from 'react';
import { ShoppingBag } from 'lucide-react';

interface NavbarProps {
  navInk: string;
  isLightStage: boolean;
  cartCount: number;
  recentOrdersCount: number;
  cartBtnRef: React.RefObject<HTMLButtonElement | null>;
  onOpenCart: () => void;
  onOpenOrders: () => void;
  onOpenAdmin: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  navInk,
  isLightStage,
  cartCount,
  recentOrdersCount,
  cartBtnRef,
  onOpenCart,
  onOpenOrders,
  onOpenAdmin,
}) => {
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const heroThreshold = Math.max(420, window.innerHeight * 0.72);
      setScrolledPastHero(window.scrollY > heroThreshold);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const headerTextColor = scrolledPastHero ? '#161514' : navInk;
  const headerSurface = scrolledPastHero
    ? 'bg-[#faf8f5]/95 backdrop-blur-md border-b border-stone-200/90 shadow-xs'
    : isLightStage
      ? 'bg-transparent'
      : 'bg-gradient-to-b from-black/40 to-transparent';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-300 ${headerSurface}`}
      style={{ color: headerTextColor }}
    >
      <div className="mx-auto flex h-16 md:h-[74px] max-w-[1440px] items-center justify-between gap-8 px-5 sm:px-8 lg:px-14">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#inicio"
          className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#cf9e61]"
        >
          Lumina Velas
        </a>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-6 lg:gap-9 text-[13.5px] font-medium"
        >
          <a
            href="#inicio"
            className="whitespace-nowrap shrink-0 opacity-95 hover:opacity-65 transition-opacity py-1"
          >
            Inicio
          </a>
          <a
            href="#ositos-recuerdos"
            className="whitespace-nowrap shrink-0 opacity-95 hover:opacity-65 transition-opacity py-1"
          >
            Ositos y Recuerdos
          </a>
          <a
            href="#postres-esculturas"
            className="whitespace-nowrap shrink-0 opacity-95 hover:opacity-65 transition-opacity py-1"
          >
            Postres y Esculturas
          </a>
          <button
            type="button"
            onClick={onOpenOrders}
            className="whitespace-nowrap shrink-0 opacity-95 hover:opacity-65 transition-opacity py-1 cursor-pointer"
          >
            {recentOrdersCount > 0
              ? `Mis Pedidos (${recentOrdersCount})`
              : 'Mis Pedidos'}
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="whitespace-nowrap shrink-0 opacity-95 hover:opacity-65 transition-opacity py-1 cursor-pointer"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: 1 primary action (Cart button with flying target ref & badge) */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenOrders}
            className="md:hidden text-[12.5px] font-semibold opacity-90 hover:opacity-70 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pedidos
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="md:hidden text-[12.5px] font-semibold opacity-90 hover:opacity-70 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Admin
          </button>
          <button
            ref={cartBtnRef}
            type="button"
            onClick={onOpenCart}
            aria-label={`Carrito, ${cartCount} ${cartCount === 1 ? 'vela' : 'velas'}`}
            className="relative inline-flex items-center justify-center gap-2 rounded-full bg-[#d4a973] px-4 py-2 text-[13.5px] font-semibold text-[#16100a] shadow-sm hover:bg-[#dfc095] active:scale-95 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61] min-h-[40px]"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Carrito</span>
            {cartCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-[#fbf7f1] px-1.5 text-[11px] font-bold text-[#16100a] shadow-md tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
