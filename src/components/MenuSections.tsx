import React, { useState } from 'react';
import { Flame, SlidersHorizontal, Tag } from 'lucide-react';
import {
  CANDLE_AROMAS,
  CANDLE_COLORS,
  MIN_ORDER_QUANTITY,
  WHATSAPP_BUSINESS_DISPLAY,
} from '../data/menu';
import {
  CandleAroma,
  CandleColor,
  CandleLabelStyle,
  ProductItem,
  StoreInfo,
} from '../types';
import { formatUSD } from '../utils/tickets';

interface CardCustomizationDraft {
  aroma?: CandleAroma;
  aromaIsCustom?: boolean;
  customAromaText?: string;
  color?: CandleColor;
  colorIsCustom?: boolean;
  customColorText?: string;
  customLabelRequested: boolean;
  customLabelText: string;
  customLabelStyle: CandleLabelStyle;
}

interface MenuSectionsProps {
  ositosRecuerdosProducts: ProductItem[];
  postresEsculturasProducts: ProductItem[];
  storeInfo: StoreInfo | null;
  onAddCustomizedCandle: (
    product: ProductItem,
    sourceEl: HTMLElement | null,
    options: {
      candleAroma: CandleAroma;
      candleColor: CandleColor;
      customLabelRequested: boolean;
      customLabelText?: string;
      customLabelStyle?: CandleLabelStyle;
    }
  ) => void;
  onOpenCandleModal: (
    product: ProductItem,
    draft?: Partial<CardCustomizationDraft>,
    sourceEl?: HTMLElement | null
  ) => void;
  onOpenOrders: () => void;
  onOpenAdmin: () => void;
}

const DEFAULT_AROMA: CandleAroma = 'Vainilla & Canela';
const DEFAULT_COLOR: CandleColor = 'Original de la Foto';
const QUICK_AROMAS = CANDLE_AROMAS.slice(0, 4);
const QUICK_COLORS = CANDLE_COLORS.slice(0, 4);

export const MenuSections: React.FC<MenuSectionsProps> = ({
  ositosRecuerdosProducts,
  postresEsculturasProducts,
  storeInfo,
  onAddCustomizedCandle,
  onOpenCandleModal,
  onOpenOrders,
  onOpenAdmin,
}) => {
  const [drafts, setDrafts] = useState<Record<string, CardCustomizationDraft>>(
    {}
  );
  const [labelErrors, setLabelErrors] = useState<Record<string, string>>({});
  const [aromaErrors, setAromaErrors] = useState<Record<string, string>>({});
  const [colorErrors, setColorErrors] = useState<Record<string, string>>({});
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const getDraft = (productId: string): CardCustomizationDraft =>
    drafts[productId] ?? {
      aroma: DEFAULT_AROMA,
      aromaIsCustom: false,
      customAromaText: '',
      color: DEFAULT_COLOR,
      colorIsCustom: false,
      customColorText: '',
      customLabelRequested: false,
      customLabelText: '',
      customLabelStyle: 'Vinil en el envase',
    };

  const updateDraft = (
    productId: string,
    patch: Partial<CardCustomizationDraft>
  ) => {
    setDrafts((prev) => {
      const current = prev[productId] ?? {
        aroma: DEFAULT_AROMA,
        aromaIsCustom: false,
        customAromaText: '',
        color: DEFAULT_COLOR,
        colorIsCustom: false,
        customColorText: '',
        customLabelRequested: false,
        customLabelText: '',
        customLabelStyle: 'Vinil en el envase',
      };
      return { ...prev, [productId]: { ...current, ...patch } };
    });
  };

  const markImgError = (id: string) => {
    setImgErrors((prev) => ({ ...prev, [id]: true }));
  };

  const waPhone = storeInfo?.whatsappBusinessPhone || '593989953401';

  const renderCandleCard = (product: ProductItem, bgTone: 'ivory' | 'warm') => {
    const hasError = imgErrors[product.id];
    const available = product.isAvailable !== false;
    const draft = getDraft(product.id);
    const activeAroma = draft.aromaIsCustom
      ? draft.customAromaText?.trim() || 'Otro'
      : draft.aroma ?? DEFAULT_AROMA;
    const activeColor = draft.colorIsCustom
      ? draft.customColorText?.trim() || 'Otro'
      : draft.color ?? DEFAULT_COLOR;
    const labelErr = labelErrors[product.id];
    const aromaErr = aromaErrors[product.id];
    const colorErr = colorErrors[product.id];

    const handleCardAdd = (e: React.MouseEvent<HTMLButtonElement>) => {
      const cardImg =
        e.currentTarget.closest('article')?.querySelector('img') ??
        e.currentTarget;

      let hasValidationError = false;

      if (draft.aromaIsCustom && (draft.customAromaText ?? '').trim().length < 2) {
        setAromaErrors((prev) => ({
          ...prev,
          [product.id]: 'Escribe el aroma que deseas (mín. 2 caracteres).',
        }));
        hasValidationError = true;
      }

      if (draft.colorIsCustom && (draft.customColorText ?? '').trim().length < 2) {
        setColorErrors((prev) => ({
          ...prev,
          [product.id]: 'Escribe el color que deseas (mín. 2 caracteres).',
        }));
        hasValidationError = true;
      }

      if (draft.customLabelRequested && draft.customLabelText.trim().length < 2) {
        setLabelErrors((prev) => ({
          ...prev,
          [product.id]: 'Escribe el texto de tu etiqueta (mín. 2 caracteres).',
        }));
        hasValidationError = true;
      }

      if (hasValidationError) return;

      onAddCustomizedCandle(product, cardImg, {
        candleAroma: activeAroma,
        candleColor: activeColor,
        customLabelRequested: draft.customLabelRequested,
        customLabelText: draft.customLabelRequested
          ? draft.customLabelText.trim()
          : undefined,
        customLabelStyle: draft.customLabelRequested
          ? draft.customLabelStyle
          : undefined,
      });
    };

    return (
      <article
        key={product.id}
        className={`group flex flex-col bg-white rounded-xl border ${
          bgTone === 'ivory' ? 'border-stone-200/90' : 'border-stone-300/70'
        } overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg`}
      >
        <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
          {!hasError ? (
            <img
              src={product.image}
              alt={product.imageAlt}
              referrerPolicy="no-referrer"
              onError={() => markImgError(product.id)}
              className={`h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03] ${
                available ? '' : 'opacity-60 grayscale'
              }`}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-stone-200 p-6 text-center text-stone-700">
              <Flame className="h-8 w-8 mb-2 text-[#8c5f2b]" />
              <span className="text-sm font-medium">{product.name}</span>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col p-6">
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-stone-500">
            <span>{product.kicker}</span>
            {!available && (
              <span className="text-red-700 font-semibold">Agotado</span>
            )}
          </div>

          <div className="mt-1.5 flex items-baseline justify-between gap-4">
            <h3 className="text-[18px] font-bold text-stone-950 leading-snug">
              {product.name}
            </h3>
            <span className="text-[18px] font-bold text-stone-950 tabular-nums shrink-0">
              {formatUSD(product.price)}
            </span>
          </div>

          <p className="mt-2 text-[14px] leading-relaxed text-stone-600">
            {product.description}
          </p>

          {/* Adapted Candle Personalization Block (Aroma, Color, Optional Label) */}
          <div className="mt-5 pt-4 border-t border-stone-100 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-stone-900">
                Personaliza tu vela (aroma, color y etiqueta):
              </span>
              <button
                type="button"
                disabled={!available}
                onClick={(e) => {
                  const cardImg =
                    e.currentTarget.closest('article')?.querySelector('img') ??
                    e.currentTarget;
                  onOpenCandleModal(
                    product,
                    {
                      ...draft,
                      aroma: draft.aromaIsCustom
                        ? (draft.customAromaText ?? '').trim() || undefined
                        : draft.aroma,
                      color: draft.colorIsCustom
                        ? (draft.customColorText ?? '').trim() || undefined
                        : draft.color,
                    },
                    cardImg
                  );
                }}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#8c5f2b] hover:underline cursor-pointer disabled:opacity-45 shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Más opciones</span>
              </button>
            </div>

            {/* Aroma Selector */}
            <div className="space-y-1.5">
              <span className="block text-[11.5px] font-semibold text-stone-500">
                Aroma:{' '}
                <strong className="text-stone-800">{activeAroma}</strong>
              </span>
              <div
                role="group"
                aria-label={`Elegir aroma para ${product.name}`}
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-lg bg-stone-100 p-1"
              >
                {QUICK_AROMAS.map((opt) => {
                  const active = !draft.aromaIsCustom && activeAroma === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!available}
                      onClick={() => {
                        updateDraft(product.id, {
                          aroma: opt.value,
                          aromaIsCustom: false,
                        });
                        if (aromaErr) {
                          setAromaErrors((prev) => {
                            const copy = { ...prev };
                            delete copy[product.id];
                            return copy;
                          });
                        }
                      }}
                      className={`rounded-md py-1.5 px-2 text-[12px] font-semibold transition-all cursor-pointer whitespace-nowrap truncate min-h-[34px] ${
                        active
                          ? 'bg-stone-900 text-white shadow-xs'
                          : 'text-stone-700 hover:bg-white/75 hover:text-stone-950'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={!available}
                  onClick={() =>
                    updateDraft(product.id, { aromaIsCustom: true })
                  }
                  className={`col-span-2 sm:col-span-2 rounded-md py-1.5 px-2 text-[12px] font-semibold transition-all cursor-pointer whitespace-nowrap truncate min-h-[34px] ${
                    draft.aromaIsCustom
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-700 hover:bg-white/75 hover:text-stone-950'
                  }`}
                >
                  Otro (escribir aroma)
                </button>
              </div>
              {draft.aromaIsCustom && (
                <div>
                  <input
                    type="text"
                    maxLength={80}
                    disabled={!available}
                    value={draft.customAromaText ?? ''}
                    onChange={(e) => {
                      updateDraft(product.id, {
                        customAromaText: e.target.value,
                      });
                      if (aromaErr) {
                        setAromaErrors((prev) => {
                          const copy = { ...prev };
                          delete copy[product.id];
                          return copy;
                        });
                      }
                    }}
                    placeholder="Escribe tu aroma (ej. Rosas, Eucalipto, Canela)..."
                    aria-label={`Aroma personalizado para ${product.name}`}
                    className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[12.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                  />
                  {aromaErr && (
                    <p
                      role="alert"
                      className="mt-1 text-[11.5px] font-medium text-red-700"
                    >
                      {aromaErr}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Color Selector */}
            <div className="space-y-1.5">
              <span className="block text-[11.5px] font-semibold text-stone-500">
                Color de cera:{' '}
                <strong className="text-stone-800">{activeColor}</strong>
              </span>
              <div
                role="group"
                aria-label={`Elegir color para ${product.name}`}
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
              >
                {QUICK_COLORS.map((col) => {
                  const active = !draft.colorIsCustom && activeColor === col.value;
                  return (
                    <button
                      key={col.value}
                      type="button"
                      disabled={!available}
                      onClick={() => {
                        updateDraft(product.id, {
                          color: col.value,
                          colorIsCustom: false,
                        });
                        if (colorErr) {
                          setColorErrors((prev) => {
                            const copy = { ...prev };
                            delete copy[product.id];
                            return copy;
                          });
                        }
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11.5px] font-semibold transition-all cursor-pointer min-h-[34px] ${
                        active
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300 hover:bg-white'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-sm shrink-0 border"
                        style={{
                          backgroundColor: col.swatchHex,
                          borderColor: col.borderHex,
                        }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{col.shortLabel}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={!available}
                  onClick={() =>
                    updateDraft(product.id, { colorIsCustom: true })
                  }
                  className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11.5px] font-semibold transition-all cursor-pointer min-h-[34px] ${
                    draft.colorIsCustom
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300 hover:bg-white'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-sm shrink-0 border border-stone-300"
                    style={{
                      background:
                        'conic-gradient(#f0b6c2, #efe2a5, #b7decb, #b9dceb, #d4c4e8, #f0b6c2)',
                    }}
                    aria-hidden="true"
                  />
                  <span className="truncate">Otro (escribir color)</span>
                </button>
              </div>
              {draft.colorIsCustom && (
                <div>
                  <input
                    type="text"
                    maxLength={80}
                    disabled={!available}
                    value={draft.customColorText ?? ''}
                    onChange={(e) => {
                      updateDraft(product.id, {
                        customColorText: e.target.value,
                      });
                      if (colorErr) {
                        setColorErrors((prev) => {
                          const copy = { ...prev };
                          delete copy[product.id];
                          return copy;
                        });
                      }
                    }}
                    placeholder="Escribe tu color (ej. Dorado, Azul Marino, Coral)..."
                    aria-label={`Color personalizado para ${product.name}`}
                    className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[12.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                  />
                  {colorErr && (
                    <p
                      role="alert"
                      className="mt-1 text-[11.5px] font-medium text-red-700"
                    >
                      {colorErr}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Optional Custom Label ("Etiqueta si el cliente lo pide") */}
            <div className="rounded-lg border border-stone-200/80 bg-stone-50/70 p-2.5 space-y-2">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-stone-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={!available}
                  checked={draft.customLabelRequested}
                  onChange={(e) => {
                    updateDraft(product.id, {
                      customLabelRequested: e.target.checked,
                    });
                    if (!e.target.checked) {
                      setLabelErrors((prev) => {
                        const copy = { ...prev };
                        delete copy[product.id];
                        return copy;
                      });
                    }
                  }}
                  className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                />
                <Tag className="h-3.5 w-3.5 text-[#8c5f2b]" />
                <span>Agregar etiqueta personalizada</span>
              </label>

              {draft.customLabelRequested && (
                <div>
                  <input
                    type="text"
                    maxLength={80}
                    disabled={!available}
                    value={draft.customLabelText}
                    onChange={(e) => {
                      updateDraft(product.id, {
                        customLabelText: e.target.value,
                      });
                      if (labelErr) {
                        setLabelErrors((prev) => {
                          const copy = { ...prev };
                          delete copy[product.id];
                          return copy;
                        });
                      }
                    }}
                    placeholder="Nombre, fecha o frase en etiqueta..."
                    aria-label={`Texto de etiqueta para ${product.name}`}
                    className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[12.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                  />
                  {labelErr && (
                    <p
                      role="alert"
                      className="mt-1 text-[11.5px] font-medium text-red-700"
                    >
                      {labelErr}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-auto pt-4">
            <button
              type="button"
              disabled={!available}
              onClick={handleCardAdd}
              className="w-full inline-flex items-center justify-center rounded-lg bg-[#d4a973] px-5 py-3 text-[13.5px] font-bold text-[#16100a] transition-colors hover:bg-[#dfc095] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap min-h-[44px]"
            >
              {!available
                ? 'No disponible'
                : `Agregar (${activeAroma.split(' ')[0]}) · ${formatUSD(product.price)}`}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="bg-[#faf8f5] text-stone-900">
      {/* SECTION 1: OSITOS, FRASCOS & RECUERDOS */}
      <section
        id="ositos-recuerdos"
        className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-16 sm:py-24"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-stone-200 pb-8">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8c5f2b]">
              Colección 01 · Regalos & Eventos
            </p>
            <h2 className="font-display mt-2 text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-stone-950 text-balance">
              Velas de Ositos, Frascos y Recuerdos
            </h2>
          </div>
          <div className="max-w-[460px] space-y-2">
            <p className="text-[15px] leading-relaxed text-stone-600">
              Frascos aromáticos con flores preservadas, ositos en cera de soya y
              cubos burbuja. En cada modelo eliges el{' '}
              <strong className="font-semibold text-stone-950">
                aroma, color y etiqueta personalizada
              </strong>{' '}
              si deseas dedicatoria.
            </p>
            <p className="text-[13px] font-semibold text-[#8c5f2b]">
              Pedido mínimo: {MIN_ORDER_QUANTITY} velas en total (puedes combinar
              diseños, aromas y colores).
            </p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 lg:gap-8">
          {ositosRecuerdosProducts.map((product) =>
            renderCandleCard(product, 'ivory')
          )}
        </div>
      </section>

      {/* SECTION 2: POSTRES & ESCULTURAS AROMÁTICAS */}
      <section
        id="postres-esculturas"
        className="border-t border-stone-200/80 bg-[#f2ede4] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-stone-300/80 pb-8">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8c5f2b]">
                Colección 02 · Repostería en Cera
              </p>
              <h2 className="font-display mt-2 text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-stone-950 text-balance">
                Postres y Esculturas Aromáticas
              </h2>
            </div>
            <div className="max-w-[460px] space-y-2">
              <p className="text-[15px] leading-relaxed text-stone-700">
                Cupcakes, parfaits en copa, mini tortas drip y vasos cerveceros
                esculpidos en cera vegetal con mechas de algodón y{' '}
                <strong className="font-semibold text-stone-950">
                  fragancia, tono y etiqueta a tu elección
                </strong>
                .
              </p>
              <p className="text-[13px] font-semibold text-[#8c5f2b]">
                Pedido mínimo: {MIN_ORDER_QUANTITY} velas en total (puedes combinar
                diseños, aromas y colores).
              </p>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 lg:gap-8">
            {postresEsculturasProducts.map((product) =>
              renderCandleCard(product, 'warm')
            )}
          </div>
        </div>
      </section>

      {/* STORY & REAL PAYMENT INFRASTRUCTURE BAND */}
      <section className="bg-[#141312] text-stone-100 py-14 sm:py-18">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#d4a973]">
              Pedidos a Medida · Ecuador
            </p>
            <h2 className="font-display mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
              Personaliza Aroma, Color y Etiqueta con Pago Seguro en Ecuador
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-stone-300 max-w-[540px]">
              Elaboramos cada vela bajo pedido con cera vegetal y esencias
              duraderas. Paga mediante{' '}
              <strong className="text-white font-semibold">
                Deuna!, Transferencia Pichincha / Guayaquil, PayPhone o efectivo
              </strong>{' '}
              al recibir o retirar en nuestro taller.
            </p>
            {storeInfo && (
              <p className="mt-3 text-[13.5px] text-stone-400">
                Taller de retiro:{' '}
                <strong className="text-stone-200">
                  {storeInfo.storeAddress}
                </strong>
              </p>
            )}
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t lg:border-t-0 lg:border-l border-stone-800 pt-8 lg:pt-0 lg:pl-10">
            <div>
              <p className="text-[12px] uppercase tracking-wider text-stone-400">
                1. Diseña tu vela
              </p>
              <p className="mt-1.5 text-[15px] font-semibold text-white">
                Aroma, Color y Etiqueta
              </p>
              <p className="mt-1 text-[13.5px] text-stone-400">
                Escoge tu fragancia favorita, tono de cera y nombre en etiqueta.
              </p>
            </div>
            <div>
              <p className="text-[12px] uppercase tracking-wider text-stone-400">
                2. Paga fácil
              </p>
              <p className="mt-1.5 text-[15px] font-semibold text-white">
                Deuna!, Bancos y PayPhone
              </p>
              <p className="mt-1 text-[13.5px] text-stone-400">
                Registra tu comprobante bancario o paga al retirar tu pedido.
              </p>
            </div>
            <div>
              <p className="text-[12px] uppercase tracking-wider text-stone-400">
                3. Gestiona tu orden
              </p>
              <p className="mt-1.5 text-[15px] font-semibold text-white">
                Ticket & Seguimiento
              </p>
              <p className="mt-1 text-[13.5px] text-stone-400">
                Revisa estados, edita o cancela pedidos pendientes en Mis Pedidos.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CLEAN FOOTER */}
      <footer className="bg-[#0e0f12] text-stone-400 border-t border-stone-800/80 py-8">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px]">
          <div className="flex items-center gap-3">
            <span className="font-display text-[17px] font-bold text-white">
              {storeInfo?.storeName || 'Lumina Velas'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Velas Decorativas Aromáticas</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="#ositos-recuerdos"
              className="hover:text-white transition-colors"
            >
              Ositos y Recuerdos
            </a>
            <a
              href="#postres-esculturas"
              className="hover:text-white transition-colors"
            >
              Postres y Esculturas
            </a>
            <button
              type="button"
              onClick={onOpenOrders}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Mis Pedidos
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Administración
            </button>
            <a
              href={`https://wa.me/${waPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#d4a973] hover:underline"
            >
              WhatsApp {WHATSAPP_BUSINESS_DISPLAY}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
