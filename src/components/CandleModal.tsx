import React, { useEffect, useState } from 'react';
import { Check, Minus, Plus, Tag, X } from 'lucide-react';
import {
  CANDLE_AROMAS,
  CANDLE_COLORS,
  CANDLE_LABEL_STYLES,
  MAX_ITEM_QUANTITY,
  MIN_ORDER_QUANTITY,
} from '../data/menu';
import {
  CandleAroma,
  CandleColor,
  CandleLabelStyle,
  ProductItem,
} from '../types';
import { formatUSD } from '../utils/tickets';

export interface CandleCustomizationConfig {
  product: ProductItem;
  candleAroma: CandleAroma;
  candleColor: CandleColor;
  customLabelRequested: boolean;
  customLabelText?: string;
  customLabelStyle?: CandleLabelStyle;
  quantity: number;
  notes: string;
}

interface CandleModalProps {
  product: ProductItem | null;
  initialAroma?: CandleAroma;
  initialColor?: CandleColor;
  initialCustomLabelRequested?: boolean;
  initialCustomLabelText?: string;
  initialCustomLabelStyle?: CandleLabelStyle;
  onClose: () => void;
  onConfirmAdd: (config: CandleCustomizationConfig) => void;
}

const PRESET_AROMA_VALUES = new Set<string>(CANDLE_AROMAS.map((a) => a.value));
const PRESET_COLOR_VALUES = new Set<string>(CANDLE_COLORS.map((c) => c.value));

export const CandleModal: React.FC<CandleModalProps> = ({
  product,
  initialAroma,
  initialColor,
  initialCustomLabelRequested,
  initialCustomLabelText,
  initialCustomLabelStyle,
  onClose,
  onConfirmAdd,
}) => {
  const initIsCustomAroma = Boolean(
    initialAroma && !PRESET_AROMA_VALUES.has(initialAroma)
  );
  const initIsCustomColor = Boolean(
    initialColor && !PRESET_COLOR_VALUES.has(initialColor)
  );

  const [candleAroma, setCandleAroma] = useState<CandleAroma>(
    initIsCustomAroma ? 'Vainilla & Canela' : initialAroma ?? 'Vainilla & Canela'
  );
  const [aromaIsCustom, setAromaIsCustom] = useState<boolean>(initIsCustomAroma);
  const [customAromaText, setCustomAromaText] = useState<string>(
    initIsCustomAroma && initialAroma ? initialAroma : ''
  );

  const [candleColor, setCandleColor] = useState<CandleColor>(
    initIsCustomColor ? 'Original de la Foto' : initialColor ?? 'Original de la Foto'
  );
  const [colorIsCustom, setColorIsCustom] = useState<boolean>(initIsCustomColor);
  const [customColorText, setCustomColorText] = useState<string>(
    initIsCustomColor && initialColor ? initialColor : ''
  );

  const [customLabelRequested, setCustomLabelRequested] = useState<boolean>(
    Boolean(initialCustomLabelRequested)
  );
  const [customLabelText, setCustomLabelText] = useState<string>(
    initialCustomLabelText ?? ''
  );
  const [customLabelStyle, setCustomLabelStyle] = useState<CandleLabelStyle>(
    initialCustomLabelStyle ?? 'Vinil en el envase'
  );
  const [quantity, setQuantity] = useState(MIN_ORDER_QUANTITY);
  const [notes, setNotes] = useState('');
  const [aromaError, setAromaError] = useState<string | null>(null);
  const [colorError, setColorError] = useState<string | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      const customAroma = Boolean(
        initialAroma && !PRESET_AROMA_VALUES.has(initialAroma)
      );
      const customColor = Boolean(
        initialColor && !PRESET_COLOR_VALUES.has(initialColor)
      );
      setAromaIsCustom(customAroma);
      setCustomAromaText(customAroma && initialAroma ? initialAroma : '');
      setCandleAroma(
        customAroma ? 'Vainilla & Canela' : initialAroma ?? 'Vainilla & Canela'
      );

      setColorIsCustom(customColor);
      setCustomColorText(customColor && initialColor ? initialColor : '');
      setCandleColor(
        customColor ? 'Original de la Foto' : initialColor ?? 'Original de la Foto'
      );

      setCustomLabelRequested(Boolean(initialCustomLabelRequested));
      setCustomLabelText(initialCustomLabelText ?? '');
      setCustomLabelStyle(initialCustomLabelStyle ?? 'Vinil en el envase');
      setQuantity(MIN_ORDER_QUANTITY);
      setNotes('');
      setAromaError(null);
      setColorError(null);
      setLabelError(null);
    }
  }, [
    product,
    initialAroma,
    initialColor,
    initialCustomLabelRequested,
    initialCustomLabelText,
    initialCustomLabelStyle,
  ]);

  useEffect(() => {
    if (!product) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [product, onClose]);

  if (!product) return null;

  const resolvedAroma = aromaIsCustom
    ? customAromaText.trim() || 'Otro'
    : candleAroma;
  const resolvedColor = colorIsCustom
    ? customColorText.trim() || 'Otro'
    : candleColor;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let hasErr = false;

    const trimmedAroma = customAromaText.trim();
    if (aromaIsCustom && trimmedAroma.length < 2) {
      setAromaError('Escribe el aroma que deseas (mínimo 2 caracteres).');
      hasErr = true;
    }

    const trimmedColor = customColorText.trim();
    if (colorIsCustom && trimmedColor.length < 2) {
      setColorError('Escribe el color que deseas (mínimo 2 caracteres).');
      hasErr = true;
    }

    const trimmedLabel = customLabelText.trim();
    if (customLabelRequested && trimmedLabel.length < 2) {
      setLabelError(
        'Escribe el nombre, fecha o frase que deseas en tu etiqueta (mínimo 2 caracteres).'
      );
      hasErr = true;
    }

    if (hasErr) return;

    onConfirmAdd({
      product,
      candleAroma: aromaIsCustom ? trimmedAroma : candleAroma,
      candleColor: colorIsCustom ? trimmedColor : candleColor,
      customLabelRequested,
      customLabelText: customLabelRequested ? trimmedLabel : undefined,
      customLabelStyle: customLabelRequested ? customLabelStyle : undefined,
      quantity,
      notes,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="candle-modal-title"
    >
      <div className="relative w-full max-w-[580px] max-h-[90vh] overflow-y-auto rounded-2xl bg-[#faf8f5] text-stone-900 shadow-2xl border border-stone-200">
        {/* Header image strip */}
        <div className="relative h-48 w-full overflow-hidden bg-stone-900">
          <img
            src={product.image}
            alt={product.imageAlt}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar personalizador de vela"
            className="absolute right-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-stone-900 shadow-md hover:bg-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <p className="text-[11.5px] font-semibold uppercase tracking-widest text-[#e5be8d]">
              {product.kicker}
            </p>
            <h3
              id="candle-modal-title"
              className="font-display text-2xl sm:text-[26px] font-bold tracking-tight leading-tight"
            >
              {product.name}
            </h3>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">
          {/* Step 1: Aroma Selection */}
          <div>
            <div className="flex items-baseline justify-between mb-2.5">
              <label className="text-[14px] font-bold text-stone-950">
                1. Elige el aroma de la vela
              </label>
              <span className="text-[12px] font-medium text-[#8c5f2b]">
                Incluido
              </span>
            </div>

            <div className="space-y-2">
              {CANDLE_AROMAS.map((opt) => {
                const selected = !aromaIsCustom && candleAroma === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setAromaIsCustom(false);
                      setCandleAroma(opt.value);
                      setAromaError(null);
                    }}
                    className={`w-full flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-stone-900 bg-white ring-1 ring-stone-900 shadow-xs'
                        : 'border-stone-200 hover:border-stone-300 bg-white/75'
                    }`}
                  >
                    <div>
                      <span className="block text-[14.5px] font-bold text-stone-950">
                        {opt.value}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] text-stone-600">
                        {opt.detail}
                      </span>
                    </div>
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 bg-white'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}

              {/* Custom Aroma Option ("Otro") */}
              <div
                className={`rounded-xl border transition-all ${
                  aromaIsCustom
                    ? 'border-stone-900 bg-white ring-1 ring-stone-900 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white/75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setAromaIsCustom(true)}
                  className="w-full flex items-start justify-between gap-3 p-3.5 text-left cursor-pointer"
                >
                  <div>
                    <span className="block text-[14.5px] font-bold text-stone-950">
                      Otro (escribe tu aroma)
                    </span>
                    <span className="mt-0.5 block text-[12.5px] text-stone-600">
                      ¿Buscas otra fragancia? Escribe el aroma o mezcla que prefieras
                    </span>
                  </div>
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      aromaIsCustom
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-300 bg-white'
                    }`}
                  >
                    {aromaIsCustom && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
                {aromaIsCustom && (
                  <div className="px-3.5 pb-3.5">
                    <input
                      id="modal-custom-aroma"
                      type="text"
                      maxLength={80}
                      value={customAromaText}
                      onChange={(e) => {
                        setCustomAromaText(e.target.value);
                        if (aromaError) setAromaError(null);
                      }}
                      placeholder="Ej. Rosas frescas, Eucalipto & Menta, Jazmín..."
                      aria-label="Escribe el aroma personalizado"
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-[13.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                    />
                    {aromaError && (
                      <p
                        role="alert"
                        className="mt-1.5 text-[12px] font-medium text-red-700"
                      >
                        {aromaError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Step 2: Color Selection */}
          <div>
            <div className="flex items-baseline justify-between mb-2.5">
              <span className="text-[14px] font-bold text-stone-950">
                2. Elige el color de la cera / detalle
              </span>
              <span className="text-[12px] font-medium text-[#8c5f2b]">
                Tono: {resolvedColor}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CANDLE_COLORS.map((col) => {
                const selected = !colorIsCustom && candleColor === col.value;
                return (
                  <button
                    key={col.value}
                    type="button"
                    onClick={() => {
                      setColorIsCustom(false);
                      setCandleColor(col.value);
                      setColorError(null);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-stone-900 bg-white ring-1 ring-stone-900 shadow-xs'
                        : 'border-stone-200 bg-white/75 hover:border-stone-300'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-sm shrink-0 border"
                      style={{
                        backgroundColor: col.swatchHex,
                        borderColor: col.borderHex,
                      }}
                      aria-hidden="true"
                    />
                    <span className="text-[12.5px] font-semibold text-stone-900 truncate">
                      {col.value}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setColorIsCustom(true)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                  colorIsCustom
                    ? 'border-stone-900 bg-white ring-1 ring-stone-900 shadow-xs'
                    : 'border-stone-200 bg-white/75 hover:border-stone-300'
                }`}
              >
                <span
                  className="h-4 w-4 rounded-sm shrink-0 border border-stone-300"
                  style={{
                    background:
                      'conic-gradient(#f0b6c2, #efe2a5, #b7decb, #b9dceb, #d4c4e8, #f0b6c2)',
                  }}
                  aria-hidden="true"
                />
                <span className="text-[12.5px] font-semibold text-stone-900 truncate">
                  Otro (escribir)
                </span>
              </button>
            </div>

            {colorIsCustom && (
              <div className="mt-2.5">
                <input
                  id="modal-custom-color"
                  type="text"
                  maxLength={80}
                  value={customColorText}
                  onChange={(e) => {
                    setCustomColorText(e.target.value);
                    if (colorError) setColorError(null);
                  }}
                  placeholder="Escribe el color deseado (ej. Dorado metálico, Terracota, Azul rey)..."
                  aria-label="Escribe el color personalizado"
                  className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-[13.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                />
                {colorError && (
                  <p
                    role="alert"
                    className="mt-1.5 text-[12px] font-medium text-red-700"
                  >
                    {colorError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Step 3: Optional Custom Label ("Etiqueta si el cliente lo pide") */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-stone-950">
                  <Tag className="h-4 w-4 text-[#8c5f2b]" />
                  <span>3. Etiqueta personalizada (opcional)</span>
                </span>
                <p className="mt-0.5 text-[12.5px] text-stone-600">
                  Agrega nombre, frase, palabra especial o dedicatoria si la deseas para regalo o evento.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-stone-900 cursor-pointer shrink-0 pt-0.5">
                <input
                  type="checkbox"
                  checked={customLabelRequested}
                  onChange={(e) => {
                    setCustomLabelRequested(e.target.checked);
                    if (!e.target.checked) setLabelError(null);
                  }}
                  className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                />
                <span>Sí, incluir</span>
              </label>
            </div>

            {customLabelRequested && (
              <div className="space-y-3 pt-2 border-t border-stone-100">
                <div>
                  <label
                    htmlFor="modal-custom-label-text"
                    className="block text-[12.5px] font-semibold text-stone-800 mb-1"
                  >
                    Texto de la etiqueta *
                  </label>
                  <input
                    id="modal-custom-label-text"
                    type="text"
                    maxLength={80}
                    value={customLabelText}
                    onChange={(e) => {
                      setCustomLabelText(e.target.value);
                      if (labelError) setLabelError(null);
                    }}
                    placeholder="Ej. Felicidades Mamá, Bautizo Mateo, Prosperidad..."
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-[13.5px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                  />
                  {labelError && (
                    <p
                      role="alert"
                      className="mt-1.5 text-[12px] font-medium text-red-700"
                    >
                      {labelError}
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-[12.5px] font-semibold text-stone-800 mb-1.5">
                    Acabado de la etiqueta
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 rounded-lg bg-stone-100 p-1">
                    {CANDLE_LABEL_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => setCustomLabelStyle(style)}
                        className={`rounded-md py-2 px-2 text-[12px] font-semibold transition-all cursor-pointer ${
                          customLabelStyle === style
                            ? 'bg-stone-900 text-white shadow-xs'
                            : 'text-stone-700 hover:bg-white/70'
                        }`}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Optional workshop notes */}
          <div>
            <label
              htmlFor="candle-notes"
              className="block text-[13px] font-semibold text-stone-800 mb-1.5"
            >
              Indicaciones adicionales de decoración (opcional)
            </label>
            <input
              id="candle-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Cinta dorada en el frasco, combinar dos colores pastel..."
              className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-[14px] text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
            />
          </div>

          {/* Quantity + Confirm CTA */}
          <div className="space-y-2.5 pt-2 border-t border-stone-200">
            <p className="text-[12px] font-medium text-[#8c5f2b]">
              Pedido mínimo: {MIN_ORDER_QUANTITY} velas en total (puedes combinar
              modelos, aromas y colores).
            </p>
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-lg border border-stone-300 bg-white">
                <button
                  type="button"
                  aria-label="Reducir cantidad"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-11 w-10 items-center justify-center text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-10 text-center text-[14.5px] font-bold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar cantidad"
                  onClick={() =>
                    setQuantity((q) => Math.min(MAX_ITEM_QUANTITY, q + 1))
                  }
                  className="flex h-11 w-10 items-center justify-center text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="submit"
                className="flex-1 inline-flex h-11 items-center justify-center rounded-lg bg-[#d4a973] px-5 text-[14px] font-bold text-[#16100a] hover:bg-[#dfc095] active:scale-[0.99] transition-colors cursor-pointer tabular-nums"
              >
                Agregar ({resolvedAroma.split(' ')[0]}) · {formatUSD(product.price * quantity)}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
