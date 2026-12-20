import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { CandleModal } from './components/CandleModal';
import { CartDrawer } from './components/CartDrawer';
import { HeroSlider } from './components/HeroSlider';
import { MenuSections } from './components/MenuSections';
import { Navbar } from './components/Navbar';
import { TicketsModal } from './components/TicketsModal';
import {
  HERO_SLIDES,
  OSITOS_RECUERDOS_PRODUCTS,
  POSTRES_ESCULTURAS_PRODUCTS,
} from './data/menu';
import {
  CandleAroma,
  CandleColor,
  CandleLabelStyle,
  CartItem,
  CatalogResponse,
  DeliverySectorInfo,
  DynamicBankAccountInfo,
  HeroSlide,
  OrderReceiptResponse,
  PaymentConfigInfo,
  ProductCategory,
  ProductItem,
  StoreInfo,
} from './types';
import {
  loadRecentOrderNumbers,
  loadStoredCart,
  saveRecentOrderNumber,
  saveStoredCart,
} from './utils/tickets';

function buildCartKey(params: {
  productId: string;
  candleAroma: CandleAroma;
  candleColor: CandleColor;
  customLabelRequested: boolean;
  customLabelText?: string;
  customLabelStyle?: CandleLabelStyle;
  notes?: string;
}): string {
  return [
    params.productId,
    params.candleAroma,
    params.candleColor,
    params.customLabelRequested ? 'label' : 'nolabel',
    params.customLabelRequested ? (params.customLabelText ?? '').trim().toLowerCase() : '',
    params.customLabelRequested ? params.customLabelStyle ?? '' : '',
    (params.notes ?? '').trim().toLowerCase(),
  ].join('::');
}

interface ModalInitialState {
  aroma?: CandleAroma;
  color?: CandleColor;
  customLabelRequested?: boolean;
  customLabelText?: string;
  customLabelStyle?: CandleLabelStyle;
}

export default function App() {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [recentOrderNumbers, setRecentOrderNumbers] = useState<string[]>(() =>
    loadRecentOrderNumbers()
  );

  // Live PostgreSQL catalog state
  const [ositosRecuerdosProducts, setOsitosRecuerdosProducts] = useState<
    ProductItem[]
  >(OSITOS_RECUERDOS_PRODUCTS);
  const [postresEsculturasProducts, setPostresEsculturasProducts] = useState<
    ProductItem[]
  >(POSTRES_ESCULTURAS_PRODUCTS);
  const [storeInfo, setStoreInfo] = useState<StoreInfo | null>(null);
  const [deliverySectors, setDeliverySectors] = useState<DeliverySectorInfo[]>(
    []
  );
  const [bankAccounts, setBankAccounts] = useState<DynamicBankAccountInfo[]>(
    []
  );
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigInfo | null>(
    null
  );

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [initialReceipt, setInitialReceipt] =
    useState<OrderReceiptResponse | null>(null);

  const [modalProduct, setModalProduct] = useState<ProductItem | null>(null);
  const [modalInitialState, setModalInitialState] = useState<ModalInitialState>(
    {}
  );
  const [modalSourceEl, setModalSourceEl] = useState<HTMLElement | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const cartBtnRef = useRef<HTMLButtonElement | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const resp = await fetch('/api/catalog', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = (await resp.json()) as CatalogResponse;
      const catById = new Map<number, ProductCategory>(
        data.categories.map((c) => [c.id, c.slug])
      );

      const mapped: ProductItem[] = data.products.map((p) => ({
        id: p.slug,
        dbId: p.id,
        category: catById.get(p.categoryId) ?? 'ositos-recuerdos',
        kicker: p.kicker,
        name: p.name,
        description: p.description,
        price: p.priceCents / 100,
        priceCents: p.priceCents,
        image: p.image,
        imageAlt: p.imageAlt,
        requiresCandleCustomization: p.requiresCandleCustomization ?? true,
        isAvailable: p.isAvailable,
      }));

      const priceBySlug = new Map(mapped.map((p) => [p.id, p.price]));
      setCart((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const latestPrice = priceBySlug.get(item.productId);
          if (latestPrice !== undefined && latestPrice !== item.unitPrice) {
            changed = true;
            return { ...item, unitPrice: latestPrice };
          }
          return item;
        });
        return changed ? next : prev;
      });

      const ositos = mapped.filter((p) => p.category === 'ositos-recuerdos');
      const postres = mapped.filter((p) => p.category === 'postres-esculturas');
      if (ositos.length > 0) setOsitosRecuerdosProducts(ositos);
      if (postres.length > 0) setPostresEsculturasProducts(postres);
      setStoreInfo(data.store);
      setDeliverySectors(data.deliverySectors);
      setBankAccounts(data.bankAccounts ?? []);
      setPaymentConfig(data.paymentConfig);
    } catch {
      // Fallback already populated
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Handle return from PayPhone Cajita de Pagos (?id=...&clientTransactionId=...) or link (?orden=LUM-...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orden = params.get('orden')?.trim() || '';
    const payphoneId = params.get('id')?.trim();
    const clientTxId = params.get('clientTransactionId')?.trim();

    if (payphoneId && clientTxId) {
      setToastMessage('Verificando pago con PayPhone...');
      fetch('/api/payments/payphone/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(orden ? { orderNumber: orden } : {}),
          id: Number(payphoneId),
          clientTransactionId: clientTxId,
        }),
      })
        .then(async (r) => {
          const data = await r.json();
          if (!r.ok) {
            setToastMessage(
              data?.error || 'No se pudo confirmar el pago de PayPhone.'
            );
            return;
          }
          const receipt = data as OrderReceiptResponse;
          setInitialReceipt(receipt);
          setIsCartOpen(true);
          setRecentOrderNumbers(
            saveRecentOrderNumber(receipt.order.orderNumber)
          );
          setToastMessage(
            receipt.order.isPaid
              ? `Pago aprobado para pedido ${receipt.order.orderNumber}`
              : `Estado actualizado: ${receipt.order.paymentStatus}`
          );
        })
        .catch(() => {
          setToastMessage(
            'Error de conexión al verificar el pago con PayPhone.'
          );
        })
        .finally(() => {
          window.history.replaceState({}, '', window.location.pathname);
        });
      return;
    }

    if (!orden) return;

    fetch(`/api/orders/${encodeURIComponent(orden)}?sync=1`)
      .then(async (r) => {
        if (!r.ok) return;
        const receipt = (await r.json()) as OrderReceiptResponse;
        setInitialReceipt(receipt);
        setIsCartOpen(true);
        setRecentOrderNumbers(saveRecentOrderNumber(receipt.order.orderNumber));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    saveStoredCart(cart);
  }, [cart]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  const squishCartButton = useCallback(() => {
    const btn = cartBtnRef.current;
    if (!btn) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    btn.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.14, 0.84)', offset: 0.28 },
        { transform: 'scale(0.95, 1.08)', offset: 0.58 },
        { transform: 'scale(1.02, 0.98)', offset: 0.8 },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 540, easing: 'ease-out' }
    );
  }, []);

  const flyImageToCart = useCallback(
    (imageSrc: string, sourceEl: HTMLElement | null) => {
      const cartBtn = cartBtnRef.current;
      if (
        !sourceEl ||
        !cartBtn ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        squishCartButton();
        return;
      }

      const srcRect = sourceEl.getBoundingClientRect();
      const cartRect = cartBtn.getBoundingClientRect();
      if (srcRect.width === 0 || cartRect.width === 0) {
        squishCartButton();
        return;
      }

      const startW = Math.min(180, Math.max(96, srcRect.width * 0.42));
      const startH = startW * 0.72;
      const sx = srcRect.left + srcRect.width / 2;
      const sy = srcRect.top + srcRect.height / 2;
      const ex = cartRect.left + cartRect.width / 2;
      const ey = cartRect.top + cartRect.height * 0.55;

      const cx = sx + 0.78 * (ex - sx);
      const cy = Math.max(10, Math.min(sy, ey) - 85);

      const flyer = document.createElement('div');
      flyer.style.position = 'fixed';
      flyer.style.left = `${sx - startW / 2}px`;
      flyer.style.top = `${sy - startH / 2}px`;
      flyer.style.width = `${startW}px`;
      flyer.style.height = `${startH}px`;
      flyer.style.borderRadius = '16px';
      flyer.style.backgroundImage = `url("${imageSrc}")`;
      flyer.style.backgroundSize = 'cover';
      flyer.style.backgroundPosition = 'center';
      flyer.style.boxShadow = '0 14px 24px rgba(0, 0, 0, 0.28)';
      flyer.style.pointerEvents = 'none';
      flyer.style.zIndex = '60';
      flyer.style.willChange = 'transform, opacity';
      document.body.appendChild(flyer);

      const duration = 880;
      const startTime = performance.now();
      const endScale = Math.max(0.2, (cartRect.height * 0.9) / startH);

      const step = (now: number) => {
        const raw = Math.min(1, (now - startTime) / duration);
        const t =
          raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;

        const inv = 1 - t;
        const x = inv * inv * sx + 2 * inv * t * cx + t * t * ex;
        const y = inv * inv * sy + 2 * inv * t * cy + t * t * ey;

        const lift =
          raw < 0.14
            ? 1 + 0.06 * Math.sin((raw / 0.14) * (Math.PI / 2))
            : 1.06;
        const scale = lift * (1 + (endScale - 1) * Math.pow(t, 0.65));
        const rot = 14 * Math.sin(Math.PI * t) * (ex >= sx ? 1 : -1);
        const opacity = raw > 0.88 ? Math.max(0, 1 - (raw - 0.88) / 0.12) : 1;

        flyer.style.transform = `translate3d(${x - sx}px, ${y - sy}px, 0) scale(${scale}) rotate(${rot}deg)`;
        flyer.style.opacity = String(opacity);

        if (raw < 1) {
          requestAnimationFrame(step);
        } else {
          flyer.remove();
          squishCartButton();
        }
      };

      requestAnimationFrame(step);
    },
    [squishCartButton]
  );

  const addItemToCart = useCallback(
    (
      newItem: Omit<CartItem, 'cartKey'>,
      sourceEl: HTMLElement | null = null
    ) => {
      const cartKey = buildCartKey({
        productId: newItem.productId,
        candleAroma: newItem.candleAroma,
        candleColor: newItem.candleColor,
        customLabelRequested: newItem.customLabelRequested,
        customLabelText: newItem.customLabelText,
        customLabelStyle: newItem.customLabelStyle,
        notes: newItem.notes,
      });

      setCart((prev) => {
        const existingIdx = prev.findIndex((i) => i.cartKey === cartKey);
        if (existingIdx >= 0) {
          const copy = [...prev];
          copy[existingIdx] = {
            ...copy[existingIdx],
            quantity: copy[existingIdx].quantity + newItem.quantity,
          };
          return copy;
        }
        return [...prev, { ...newItem, cartKey }];
      });

      setInitialReceipt(null);
      flyImageToCart(newItem.image, sourceEl);
      showToast(`Agregado: ${newItem.name} (${newItem.candleAroma})`);
    },
    [flyImageToCart, showToast]
  );

  const allCatalogProducts = [
    ...ositosRecuerdosProducts,
    ...postresEsculturasProducts,
  ];

  const handleHeroPrimaryAction = useCallback(
    (slide: HeroSlide, sourceEl: HTMLElement | null) => {
      const product = allCatalogProducts.find((p) => p.id === slide.productId);
      if (!product || product.isAvailable === false) return;

      setModalProduct(product);
      setModalInitialState({});
      setModalSourceEl(sourceEl);
    },
    [allCatalogProducts]
  );

  const handleAddCustomizedCandle = useCallback(
    (
      product: ProductItem,
      sourceEl: HTMLElement | null,
      options: {
        candleAroma: CandleAroma;
        candleColor: CandleColor;
        customLabelRequested: boolean;
        customLabelText?: string;
        customLabelStyle?: CandleLabelStyle;
      }
    ) => {
      addItemToCart(
        {
          productId: product.id,
          name: product.name,
          category: product.category,
          unitPrice: product.price,
          quantity: 1,
          image: product.image,
          candleAroma: options.candleAroma,
          candleColor: options.candleColor,
          customLabelRequested: options.customLabelRequested,
          customLabelText: options.customLabelText,
          customLabelStyle: options.customLabelStyle,
        },
        sourceEl
      );
    },
    [addItemToCart]
  );

  const handleOpenCandleModal = useCallback(
    (
      product: ProductItem,
      draft?: {
        aroma?: CandleAroma;
        color?: CandleColor;
        customLabelRequested?: boolean;
        customLabelText?: string;
        customLabelStyle?: CandleLabelStyle;
      },
      sourceEl?: HTMLElement | null
    ) => {
      setModalProduct(product);
      setModalInitialState({
        aroma: draft?.aroma,
        color: draft?.color,
        customLabelRequested: draft?.customLabelRequested,
        customLabelText: draft?.customLabelText,
        customLabelStyle: draft?.customLabelStyle,
      });
      setModalSourceEl(sourceEl ?? null);
    },
    []
  );

  const handleUpdateQty = useCallback((cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const handleUpdateCandleOptions = useCallback(
    (
      cartKey: string,
      updates: { candleAroma?: CandleAroma; candleColor?: CandleColor }
    ) => {
      setCart((prev) => {
        const target = prev.find((i) => i.cartKey === cartKey);
        if (!target) return prev;

        const nextAroma = updates.candleAroma ?? target.candleAroma;
        const nextColor = updates.candleColor ?? target.candleColor;

        const updatedKey = buildCartKey({
          productId: target.productId,
          candleAroma: nextAroma,
          candleColor: nextColor,
          customLabelRequested: target.customLabelRequested,
          customLabelText: target.customLabelText,
          customLabelStyle: target.customLabelStyle,
          notes: target.notes,
        });

        const withoutOld = prev.filter((i) => i.cartKey !== cartKey);
        const existingMatch = withoutOld.find((i) => i.cartKey === updatedKey);
        if (existingMatch) {
          return withoutOld.map((i) =>
            i.cartKey === updatedKey
              ? { ...i, quantity: i.quantity + target.quantity }
              : i
          );
        }

        return prev.map((i) =>
          i.cartKey === cartKey
            ? {
                ...i,
                candleAroma: nextAroma,
                candleColor: nextColor,
                cartKey: updatedKey,
              }
            : i
        );
      });
    },
    []
  );

  const handleRemoveItem = useCallback((cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  }, []);

  const handleOrderCreated = useCallback((receipt: OrderReceiptResponse) => {
    const updatedNums = saveRecentOrderNumber(receipt.order.orderNumber);
    setRecentOrderNumbers(updatedNums);
    setCart([]);
  }, []);

  const handleRestoreOrderToCart = useCallback(
    (receipt: OrderReceiptResponse) => {
      const restoredItems: CartItem[] = [];
      for (const item of receipt.items) {
        const matched =
          allCatalogProducts.find((p) => p.dbId === item.productId) ??
          allCatalogProducts.find((p) => p.name === item.productName);
        if (!matched) continue;

        const candleAroma =
          (item.candleAroma as CandleAroma | null) ?? 'Vainilla & Canela';
        const candleColor =
          (item.candleColor as CandleColor | null) ?? 'Original de la Foto';
        const customLabelRequested = Boolean(item.customLabelRequested);
        const customLabelText = item.customLabelText ?? undefined;
        const customLabelStyle =
          (item.customLabelStyle as CandleLabelStyle | null) ??
          (customLabelRequested ? 'Vinil en el envase' : undefined);

        const cartKey = buildCartKey({
          productId: matched.id,
          candleAroma,
          candleColor,
          customLabelRequested,
          customLabelText,
          customLabelStyle,
          notes: item.itemNotes ?? undefined,
        });

        restoredItems.push({
          cartKey,
          productId: matched.id,
          name: matched.name,
          category: matched.category,
          unitPrice: matched.price,
          quantity: item.quantity,
          image: matched.image,
          candleAroma,
          candleColor,
          customLabelRequested,
          customLabelText,
          customLabelStyle,
          notes: item.itemNotes ?? undefined,
        });
      }

      if (restoredItems.length > 0) {
        setCart(restoredItems);
      }
      setInitialReceipt(null);
      setIsOrdersOpen(false);
      setIsCartOpen(true);
    },
    [allCatalogProducts]
  );

  const activeSlide = HERO_SLIDES[activeSlideIndex];
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <Navbar
        navInk={activeSlide.navInk}
        isLightStage={activeSlide.isLightStage}
        cartCount={cartCount}
        recentOrdersCount={recentOrderNumbers.length}
        cartBtnRef={cartBtnRef}
        onOpenCart={() => {
          setInitialReceipt(null);
          setIsCartOpen(true);
        }}
        onOpenOrders={() => setIsOrdersOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
      />

      <main>
        <HeroSlider
          activeIndex={activeSlideIndex}
          onSlideChange={setActiveSlideIndex}
          onPrimaryAction={handleHeroPrimaryAction}
        />

        <MenuSections
          ositosRecuerdosProducts={ositosRecuerdosProducts}
          postresEsculturasProducts={postresEsculturasProducts}
          storeInfo={storeInfo}
          onAddCustomizedCandle={handleAddCustomizedCandle}
          onOpenCandleModal={handleOpenCandleModal}
          onOpenOrders={() => setIsOrdersOpen(true)}
          onOpenAdmin={() => setIsAdminOpen(true)}
        />
      </main>

      <CandleModal
        product={modalProduct}
        initialAroma={modalInitialState.aroma}
        initialColor={modalInitialState.color}
        initialCustomLabelRequested={modalInitialState.customLabelRequested}
        initialCustomLabelText={modalInitialState.customLabelText}
        initialCustomLabelStyle={modalInitialState.customLabelStyle}
        onClose={() => setModalProduct(null)}
        onConfirmAdd={(config) => {
          addItemToCart(
            {
              productId: config.product.id,
              name: config.product.name,
              category: config.product.category,
              unitPrice: config.product.price,
              quantity: config.quantity,
              image: config.product.image,
              candleAroma: config.candleAroma,
              candleColor: config.candleColor,
              customLabelRequested: config.customLabelRequested,
              customLabelText: config.customLabelText,
              customLabelStyle: config.customLabelStyle,
              notes: config.notes.trim() || undefined,
            },
            modalSourceEl
          );
          setModalProduct(null);
        }}
      />

      <CartDrawer
        isOpen={isCartOpen}
        items={cart}
        storeInfo={storeInfo}
        deliverySectors={deliverySectors}
        bankAccounts={bankAccounts}
        paymentConfig={paymentConfig}
        initialReceipt={initialReceipt}
        onClose={() => setIsCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onUpdateCandleOptions={handleUpdateCandleOptions}
        onRemoveItem={handleRemoveItem}
        onOrderCreated={handleOrderCreated}
        onClearInitialReceipt={() => setInitialReceipt(null)}
        onRestoreOrderToCart={handleRestoreOrderToCart}
      />

      <TicketsModal
        isOpen={isOrdersOpen}
        recentOrderNumbers={recentOrderNumbers}
        onClose={() => setIsOrdersOpen(false)}
        onOpenOrderInDrawer={(receipt) => {
          setInitialReceipt(receipt);
          setIsCartOpen(true);
        }}
        onReorderToCart={handleRestoreOrderToCart}
      />

      <AdminPanel
        isOpen={isAdminOpen}
        paymentConfig={paymentConfig}
        onClose={() => setIsAdminOpen(false)}
        onCatalogUpdated={loadCatalog}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-xl bg-stone-950 px-4 py-3 text-[13.5px] font-medium text-white shadow-xl border border-stone-800"
        >
          <Check className="h-4 w-4 text-[#d4a973] shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => {
              setToastMessage(null);
              setInitialReceipt(null);
              setIsCartOpen(true);
            }}
            className="ml-1 inline-flex items-center gap-1 rounded-md bg-[#d4a973] px-2.5 py-1 text-[12px] font-bold text-[#16100a] hover:bg-[#dfc095] cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Ver Carrito
          </button>
        </div>
      )}
    </div>
  );
}
