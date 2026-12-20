import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { CANDLE_AROMAS, CANDLE_COLORS, MIN_ORDER_QUANTITY } from '../data/menu';
import {
  CandleAroma,
  CandleColor,
  CartItem,
  DeliveryMode,
  DeliverySectorInfo,
  DynamicBankAccountInfo,
  OrderReceiptResponse,
  PaymentConfigInfo,
  PayphoneBoxConfigResponse,
  StoreInfo,
} from '../types';
import { PayphonePaymentBox } from './PayphonePaymentBox';
import {
  buildWhatsAppOrderSummaryFromReceipt,
  buildWhatsAppUrl,
  formatCentsUSD,
  formatEcuadorDateTime,
  formatOrderItemCustomization,
  formatUSD,
} from '../utils/tickets';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  storeInfo: StoreInfo | null;
  deliverySectors: DeliverySectorInfo[];
  bankAccounts: DynamicBankAccountInfo[];
  paymentConfig: PaymentConfigInfo | null;
  initialReceipt?: OrderReceiptResponse | null;
  onClose: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onUpdateCandleOptions: (
    cartKey: string,
    updates: { candleAroma?: CandleAroma; candleColor?: CandleColor }
  ) => void;
  onRemoveItem: (cartKey: string) => void;
  onOrderCreated: (receipt: OrderReceiptResponse) => void;
  onClearInitialReceipt: () => void;
  onRestoreOrderToCart?: (receipt: OrderReceiptResponse) => void;
}

type DrawerStep = 'cart' | 'checkout' | 'payment' | 'receipt';
type SelectedPayChannel = 'direct_transfer' | 'payphone' | 'cash_on_delivery';

function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  items,
  storeInfo,
  deliverySectors,
  bankAccounts,
  paymentConfig,
  initialReceipt,
  onClose,
  onUpdateQty,
  onUpdateCandleOptions,
  onRemoveItem,
  onOrderCreated,
  onClearInitialReceipt,
  onRestoreOrderToCart,
}) => {
  const [step, setStep] = useState<DrawerStep>('cart');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('retiro');
  const [selectedSector, setSelectedSector] = useState<string>('');

  // Server-calculated quote
  const [quote, setQuote] = useState<{
    subtotalCents: number;
    deliveryFeeCents: number;
    totalCents: number;
    estimatedMinutes: number;
  } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  // Customer checkout details
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [addressReference, setAddressReference] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Active server order & payment selection
  const [activeReceipt, setActiveReceipt] = useState<OrderReceiptResponse | null>(
    null
  );
  const [payChannel, setPayChannel] = useState<SelectedPayChannel>(
    paymentConfig?.payphoneBoxConfigured || paymentConfig?.payphoneConfigured
      ? 'payphone'
      : 'direct_transfer'
  );
  const [selectedBankCode, setSelectedBankCode] = useState<string>('pichincha');
  const [payphoneDocumentId, setPayphoneDocumentId] = useState<string>('');
  const [payphoneBoxConfig, setPayphoneBoxConfig] =
    useState<PayphoneBoxConfigResponse | null>(null);
  const [payphoneRedirectLoading, setPayphoneRedirectLoading] = useState(false);
  const [customerTransferRef, setCustomerTransferRef] = useState<string>('');
  const [receiptVoucherInput, setReceiptVoucherInput] = useState<string>('');
  const [savingVoucher, setSavingVoucher] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [refreshingOrder, setRefreshingOrder] = useState(false);
  const [editingAromaKey, setEditingAromaKey] = useState<string | null>(null);
  const [customCartAroma, setCustomCartAroma] = useState('');
  const [editingColorKey, setEditingColorKey] = useState<string | null>(null);
  const [customCartColor, setCustomCartColor] = useState('');
  const [cartCustomError, setCartCustomError] = useState<{
    key: string;
    field: 'aroma' | 'color';
    msg: string;
  } | null>(null);

  useEffect(() => {
    if (deliverySectors.length > 0 && !selectedSector) {
      setSelectedSector(deliverySectors[0].sectorName);
    }
  }, [deliverySectors, selectedSector]);

  useEffect(() => {
    if (bankAccounts.length > 0 && !bankAccounts.some((b) => b.code === selectedBankCode)) {
      setSelectedBankCode(bankAccounts[0].code);
    }
  }, [bankAccounts, selectedBankCode]);

  useEffect(() => {
    if (initialReceipt) {
      setActiveReceipt(initialReceipt);
      setPayphoneBoxConfig(null);
      setConfirmCancelOpen(false);
      setCancelReason('');
      setFormError(null);
      setStep(
        initialReceipt.order.isPaid ||
          initialReceipt.order.operationalStatus === 'CANCELADO' ||
          initialReceipt.latestPayment
          ? 'receipt'
          : 'payment'
      );
    }
  }, [initialReceipt]);

  // If the customer adds new items to the cart after completing/closing a previous order,
  // automatically return the drawer to 'cart' so they can always place a new order.
  useEffect(() => {
    if (
      isOpen &&
      !initialReceipt &&
      items.length > 0 &&
      (step === 'receipt' || step === 'payment')
    ) {
      setActiveReceipt(null);
      setPayphoneBoxConfig(null);
      setConfirmCancelOpen(false);
      setCancelReason('');
      setFormError(null);
      setStep('cart');
    }
  }, [isOpen, initialReceipt, items.length, step]);

  const handleDrawerClose = () => {
    if (step === 'receipt') {
      onClearInitialReceipt();
      setActiveReceipt(null);
      setPayphoneBoxConfig(null);
      setConfirmCancelOpen(false);
      setCancelReason('');
      setFormError(null);
      setStep('cart');
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDrawerClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  });

  // Recalculate authoritative quote on the backend whenever items or delivery change
  useEffect(() => {
    if (!isOpen || items.length === 0 || step !== 'cart') return;
    let cancelled = false;
    setQuoteLoading(true);
    fetch('/api/orders/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((i) => ({
          slug: i.productId,
          quantity: i.quantity,
          candleAroma: i.candleAroma,
          candleColor: i.candleColor,
          customLabelRequested: i.customLabelRequested,
          customLabelText: i.customLabelText,
          customLabelStyle: i.customLabelStyle,
          itemNotes: i.notes,
        })),
        deliveryMode,
        deliverySector:
          deliveryMode === 'domicilio' ? selectedSector : undefined,
      }),
    })
      .then(async (r) => {
        const data = await r.json();
        if (!cancelled && r.ok) {
          setQuote({
            subtotalCents: data.subtotalCents,
            deliveryFeeCents: data.deliveryFeeCents,
            totalCents: data.totalCents,
            estimatedMinutes: data.estimatedMinutes,
          });
        }
      })
      .catch(() => {
        // Fallback handled in UI
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, items, deliveryMode, selectedSector, step]);

  if (!isOpen) return null;

  const totalCandleQty = items.reduce((sum, item) => sum + item.quantity, 0);
  const meetsMinQty = totalCandleQty >= MIN_ORDER_QUANTITY;
  const remainingToMin = Math.max(0, MIN_ORDER_QUANTITY - totalCandleQty);
  const clientSubtotalCents = Math.round(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100
  );
  const displaySubtotalCents = quote?.subtotalCents ?? clientSubtotalCents;
  const displayDeliveryCents =
    deliveryMode === 'retiro' ? 0 : quote?.deliveryFeeCents ?? 0;
  const displayTotalCents = quote?.totalCents ?? displaySubtotalCents + displayDeliveryCents;

  const fallbackBanks: DynamicBankAccountInfo[] = [
    {
      id: 1,
      code: 'pichincha',
      bankName: 'Banco Pichincha',
      channelLabel: 'Banca Móvil Pichincha / Transferencia Directa',
      accountType: 'Cuenta de Ahorros',
      accountNumber: '2204891753',
      holderName: 'Lumina Velas Ec',
      holderId: '0928475103001',
      accentHex: '#FFDD00',
      badgeText: 'PICHINCHA',
      instructions:
        'Abre tu app Banca Móvil Pichincha, transfiere el monto exacto e incluye el número de pedido en la descripción.',
      isActive: true,
    },
    {
      id: 2,
      code: 'guayaquil',
      bankName: 'Banco Guayaquil',
      channelLabel: 'App Banco Guayaquil / Banco del Barrio',
      accountType: 'Cuenta de Ahorros',
      accountNumber: '0045918234',
      holderName: 'Lumina Velas Ec',
      holderId: '0928475103001',
      accentHex: '#D10074',
      badgeText: 'GUAYAQUIL',
      instructions:
        'Ingresa a App Banco Guayaquil o Banco del Barrio, realiza la transferencia por el monto exacto y guarda tu comprobante.',
      isActive: true,
    },
    {
      id: 3,
      code: 'deuna',
      bankName: 'Deuna! (Banco Pichincha)',
      channelLabel: 'Pago inmediato por app Deuna!',
      accountType: 'Deuna! / Celular o Cuenta',
      accountNumber: '0989953401',
      holderName: 'Lumina Velas Ec',
      holderId: '0928475103001',
      accentHex: '#5B21B6',
      badgeText: 'DEUNA!',
      instructions:
        'Transfiere por Deuna! al número registrado con el monto exacto y registra tu comprobante.',
      isActive: true,
    },
  ];

  const availableBanks =
    bankAccounts && bankAccounts.length > 0 ? bankAccounts : fallbackBanks;

  const activeBank =
    availableBanks.find((b) => b.code === selectedBankCode) ??
    availableBanks[0];

  const handleCopy = async (fieldId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldId);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetsMinQty) {
      setFormError(
        `El pedido mínimo es de ${MIN_ORDER_QUANTITY} velas en total (te faltan ${remainingToMin}).`
      );
      setStep('cart');
      return;
    }
    setFormError(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({
            slug: i.productId,
            quantity: i.quantity,
            candleAroma: i.candleAroma,
            candleColor: i.candleColor,
            customLabelRequested: i.customLabelRequested,
            customLabelText: i.customLabelText,
            customLabelStyle: i.customLabelStyle,
            itemNotes: i.notes,
          })),
          deliveryMode,
          deliverySector:
            deliveryMode === 'domicilio' ? selectedSector : undefined,
          customer: {
            fullName: customerName.trim(),
            email: customerEmail.trim(),
            phone: customerPhone.trim(),
          },
          address:
            deliveryMode === 'domicilio'
              ? {
                  streetAddress: streetAddress.trim(),
                  sector: selectedSector,
                  referenceNote: addressReference.trim() || undefined,
                  city: 'Quito',
                }
              : undefined,
          orderNotes: orderNotes.trim() || undefined,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        setFormError(data.error || 'No se pudo registrar el pedido.');
        return;
      }

      setActiveReceipt(data);
      onOrderCreated(data);
      setStep('payment');
    } catch {
      setFormError('Error de conexión con el servidor. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const refreshActiveOrder = async () => {
    if (!activeReceipt) return;
    setRefreshingOrder(true);
    try {
      const resp = await fetch(
        `/api/orders/${encodeURIComponent(activeReceipt.order.orderNumber)}`
      );
      if (resp.ok) {
        const updated: OrderReceiptResponse = await resp.json();
        setActiveReceipt(updated);
      }
    } finally {
      setRefreshingOrder(false);
    }
  };

  const handleOpenPayphoneRedirectFallback = async () => {
    if (!activeReceipt) return;
    setFormError(null);
    setPayphoneRedirectLoading(true);
    const idempotencyKey = `${activeReceipt.order.orderNumber}_payphone_redir_${generateClientId()}`;
    try {
      const resp = await fetch('/api/payments/payphone/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: activeReceipt.order.orderNumber,
          idempotencyKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFormError(
          data.error || 'No se pudo inicializar el enlace de PayPhone.'
        );
        return;
      }
      await refreshActiveOrder();
      if (data.checkoutUrl) {
        try {
          const parsedUrl = new URL(String(data.checkoutUrl));
          if (parsedUrl.protocol === 'https:') {
            window.location.assign(parsedUrl.toString());
            return;
          }
        } catch {
          // Invalid URL returned by gateway
        }
        setFormError('La URL de pago devuelta por PayPhone no es válida.');
        return;
      }
      setStep('receipt');
    } catch {
      setFormError('No se pudo conectar con el servidor de PayPhone.');
    } finally {
      setPayphoneRedirectLoading(false);
    }
  };

  const handleStartPayment = async () => {
    if (!activeReceipt) return;
    setFormError(null);
    setSubmitting(true);

    const idempotencyKey = `${activeReceipt.order.orderNumber}_${payChannel}_${generateClientId()}`;

    try {
      if (payChannel === 'payphone') {
        const cleanedDoc = payphoneDocumentId.replace(/[\s-]/g, '').trim();
        if (cleanedDoc.length < 5) {
          setFormError(
            'Ingresa tu cédula (10 dígitos), RUC (13 dígitos) o pasaporte para abrir la Cajita de Pagos.'
          );
          return;
        }
        const resp = await fetch('/api/payments/payphone/box-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber: activeReceipt.order.orderNumber,
            idempotencyKey,
            documentId: cleanedDoc,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setFormError(
            data.error || 'No se pudo inicializar la Cajita de Pagos PayPhone.'
          );
          return;
        }
        setPayphoneBoxConfig(data as PayphoneBoxConfigResponse);
        await refreshActiveOrder();
      } else if (payChannel === 'cash_on_delivery') {
        const resp = await fetch('/api/payments/cash-on-delivery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber: activeReceipt.order.orderNumber,
            idempotencyKey,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setFormError(
            data.error || 'No se pudo registrar el pedido en efectivo.'
          );
          return;
        }
        await refreshActiveOrder();
        setStep('receipt');
      } else {
        const resp = await fetch('/api/payments/direct-transfer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber: activeReceipt.order.orderNumber,
            bankName: activeBank.bankName,
            idempotencyKey,
            customerTransferRef: customerTransferRef.trim() || undefined,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setFormError(
            data.error || 'No se pudo registrar la referencia de transferencia.'
          );
          return;
        }
        await refreshActiveOrder();
        setStep('receipt');
      }
    } catch {
      setFormError('No se pudo conectar con el servidor de pagos.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveVoucherOnReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReceipt || !receiptVoucherInput.trim()) return;
    setFormError(null);
    setSavingVoucher(true);
    try {
      const bankNameToUse =
        activeReceipt.latestPayment?.bankName || activeBank.bankName;
      const resp = await fetch('/api/payments/direct-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: activeReceipt.order.orderNumber,
          bankName: bankNameToUse,
          idempotencyKey: `${activeReceipt.order.orderNumber}_ref_${generateClientId()}`,
          customerTransferRef: receiptVoucherInput.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFormError(data.error || 'No se pudo guardar tu comprobante.');
        return;
      }
      setReceiptVoucherInput('');
      await refreshActiveOrder();
    } catch {
      setFormError('No se pudo guardar el número de comprobante.');
    } finally {
      setSavingVoucher(false);
    }
  };

  const handleCancelActiveOrder = async (restoreCartAfter = false) => {
    if (!activeReceipt) return;
    setFormError(null);
    setCancellingOrder(true);
    try {
      const resp = await fetch(
        `/api/orders/${encodeURIComponent(activeReceipt.order.orderNumber)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason:
              cancelReason.trim() ||
              (restoreCartAfter
                ? 'Cliente modificó productos en carrito'
                : 'Cancelado por el cliente'),
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        setFormError(data.error || 'No se pudo cancelar el pedido.');
        return;
      }
      setConfirmCancelOpen(false);
      setCancelReason('');
      setPayphoneBoxConfig(null);
      if (restoreCartAfter && onRestoreOrderToCart) {
        setActiveReceipt(null);
        setStep('cart');
        onRestoreOrderToCart(data);
        return;
      }
      setActiveReceipt(data);
      setStep('receipt');
    } catch {
      setFormError('Error al intentar cancelar el pedido.');
    } finally {
      setCancellingOrder(false);
    }
  };

  const handleDownloadReceipt = (receipt: OrderReceiptResponse) => {
    const text = buildWhatsAppOrderSummaryFromReceipt(receipt);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Comprobante-${receipt.order.orderNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resetDrawerToCart = () => {
    onClearInitialReceipt();
    setActiveReceipt(null);
    setPayphoneBoxConfig(null);
    setConfirmCancelOpen(false);
    setCancelReason('');
    setFormError(null);
    setStep('cart');
  };

  const latestPayment = activeReceipt?.latestPayment ?? null;
  const isCancelledOrder = activeReceipt?.order.operationalStatus === 'CANCELADO';
  const canCustomerCancel =
    activeReceipt?.order.operationalStatus === 'PENDIENTE DE PAGO' ||
    activeReceipt?.order.operationalStatus === 'PAGADO';
  const isDeclinedOrFailed =
    !isCancelledOrder &&
    (activeReceipt?.order.paymentStatus === 'DECLINED' ||
      activeReceipt?.order.paymentStatus === 'CANCELLED' ||
      activeReceipt?.order.paymentStatus === 'EXPIRED');

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Carrito de compras y pasarela de pago"
    >
      <div className="flex-1" onClick={handleDrawerClose} aria-hidden="true" />

      <aside className="relative flex h-full w-full max-w-[520px] flex-col bg-white text-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setStep('cart');
                }}
                aria-label="Volver al carrito"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h2 className="font-display text-lg font-black uppercase tracking-tight text-slate-950">
                {step === 'cart' && 'Tu Pedido'}
                {step === 'checkout' && 'Datos y Entrega'}
                {step === 'payment' && 'Método de Pago'}
                {step === 'receipt' &&
                  (isCancelledOrder
                    ? 'Pedido Cancelado'
                    : activeReceipt?.order.isPaid
                      ? 'Comprobante de Pago'
                      : 'Estado del Pedido')}
              </h2>
              <p className="text-[12px] text-slate-500">
                {step === 'cart' &&
                  `${items.reduce((s, i) => s + i.quantity, 0)} productos seleccionados`}
                {step === 'checkout' && 'Cálculo verificado en servidor'}
                {step === 'payment' &&
                  `Pedido ${activeReceipt?.order.orderNumber ?? ''} · Pago Seguro`}
                {step === 'receipt' &&
                  `Orden ${activeReceipt?.order.orderNumber ?? ''}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDrawerClose}
            aria-label="Cerrar carrito"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {/* STEP 1: CART */}
          {step === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center px-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-100 text-slate-500 mb-4">
                    <ShoppingBag className="h-6 w-6" />
                  </div>
                  <h3 className="text-[16px] font-bold text-slate-900">
                    Tu carrito está vacío
                  </h3>
                  <p className="mt-1.5 text-[14px] text-slate-500 max-w-[290px]">
                    Elige tus velas aromáticas favoritas y personaliza aroma,
                    color y etiqueta para comenzar.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-5 rounded-full bg-slate-950 px-6 py-2.5 text-[13.5px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Ver Colección
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item) => (
                    <div
                      key={item.cartKey}
                      className="flex gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <img
                        src={item.image}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 shrink-0 rounded-lg object-cover bg-slate-100"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14.5px] font-bold text-slate-950 leading-snug">
                            {item.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.cartKey)}
                            aria-label={`Eliminar ${item.name}`}
                            className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-2 space-y-2">
                          <div>
                            <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                              Aroma: <strong className="text-slate-800">{item.candleAroma}</strong>
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {CANDLE_AROMAS.map((a) => (
                                <button
                                  key={a.value}
                                  type="button"
                                  onClick={() => {
                                    if (editingAromaKey === item.cartKey) {
                                      setEditingAromaKey(null);
                                    }
                                    setCartCustomError((prev) =>
                                      prev?.key === item.cartKey && prev.field === 'aroma'
                                        ? null
                                        : prev
                                    );
                                    onUpdateCandleOptions(item.cartKey, {
                                      candleAroma: a.value,
                                    });
                                  }}
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                    item.candleAroma === a.value &&
                                    editingAromaKey !== item.cartKey
                                      ? 'bg-slate-950 text-white'
                                      : 'bg-stone-100 text-slate-600 hover:text-slate-950'
                                  }`}
                                >
                                  {a.shortLabel}
                                </button>
                              ))}
                              {(() => {
                                const isCustomAroma = !CANDLE_AROMAS.some(
                                  (a) => a.value === item.candleAroma
                                );
                                const isEditingAroma = editingAromaKey === item.cartKey;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditingAroma) {
                                        setEditingAromaKey(null);
                                        return;
                                      }
                                      setEditingAromaKey(item.cartKey);
                                      setCustomCartAroma(
                                        isCustomAroma ? String(item.candleAroma) : ''
                                      );
                                      setCartCustomError(null);
                                    }}
                                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                      isCustomAroma || isEditingAroma
                                        ? 'bg-slate-950 text-white'
                                        : 'bg-stone-100 text-slate-600 hover:text-slate-950'
                                    }`}
                                  >
                                    {isCustomAroma ? `Otro: ${item.candleAroma}` : 'Otro...'}
                                  </button>
                                );
                              })()}
                            </div>
                            {editingAromaKey === item.cartKey && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={80}
                                  value={customCartAroma}
                                  onChange={(e) => {
                                    setCustomCartAroma(e.target.value);
                                    if (
                                      cartCustomError?.key === item.cartKey &&
                                      cartCustomError.field === 'aroma'
                                    ) {
                                      setCartCustomError(null);
                                    }
                                  }}
                                  placeholder="Escribe tu aroma (ej. Lavanda, Coco)"
                                  aria-label={`Aroma personalizado para ${item.name}`}
                                  className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11.5px] text-slate-900 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const trimmed = customCartAroma.trim();
                                    if (trimmed.length < 2 || trimmed.toLowerCase() === 'otro') {
                                      setCartCustomError({
                                        key: item.cartKey,
                                        field: 'aroma',
                                        msg: 'Escribe al menos 2 caracteres.',
                                      });
                                      return;
                                    }
                                    setCartCustomError(null);
                                    setEditingAromaKey(null);
                                    onUpdateCandleOptions(item.cartKey, {
                                      candleAroma: trimmed.slice(0, 80),
                                    });
                                  }}
                                  className="shrink-0 rounded-md bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                                >
                                  Aplicar
                                </button>
                              </div>
                            )}
                            {cartCustomError?.key === item.cartKey &&
                              cartCustomError.field === 'aroma' && (
                                <p className="mt-1 text-[11px] font-semibold text-red-600">
                                  {cartCustomError.msg}
                                </p>
                              )}
                          </div>

                          <div>
                            <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                              Color: <strong className="text-slate-800">{item.candleColor}</strong>
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {CANDLE_COLORS.slice(0, 5).map((c) => (
                                <button
                                  key={c.value}
                                  type="button"
                                  onClick={() => {
                                    if (editingColorKey === item.cartKey) {
                                      setEditingColorKey(null);
                                    }
                                    setCartCustomError((prev) =>
                                      prev?.key === item.cartKey && prev.field === 'color'
                                        ? null
                                        : prev
                                    );
                                    onUpdateCandleOptions(item.cartKey, {
                                      candleColor: c.value,
                                    });
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
                                    item.candleColor === c.value &&
                                    editingColorKey !== item.cartKey
                                      ? 'border-slate-950 bg-slate-950 text-white'
                                      : 'border-stone-200 bg-stone-50 text-slate-700 hover:bg-white'
                                  }`}
                                >
                                  <span
                                    className="h-2.5 w-2.5 rounded-sm border"
                                    style={{
                                      backgroundColor: c.swatchHex,
                                      borderColor: c.borderHex,
                                    }}
                                    aria-hidden="true"
                                  />
                                  <span>{c.shortLabel}</span>
                                </button>
                              ))}
                              {(() => {
                                const isCustomColor = !CANDLE_COLORS.some(
                                  (c) => c.value === item.candleColor
                                );
                                const isEditingColor = editingColorKey === item.cartKey;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditingColor) {
                                        setEditingColorKey(null);
                                        return;
                                      }
                                      setEditingColorKey(item.cartKey);
                                      setCustomCartColor(
                                        isCustomColor ? String(item.candleColor) : ''
                                      );
                                      setCartCustomError(null);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
                                      isCustomColor || isEditingColor
                                        ? 'border-slate-950 bg-slate-950 text-white'
                                        : 'border-stone-200 bg-stone-50 text-slate-700 hover:bg-white'
                                    }`}
                                  >
                                    {isCustomColor ? `Otro: ${item.candleColor}` : 'Otro...'}
                                  </button>
                                );
                              })()}
                            </div>
                            {editingColorKey === item.cartKey && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={80}
                                  value={customCartColor}
                                  onChange={(e) => {
                                    setCustomCartColor(e.target.value);
                                    if (
                                      cartCustomError?.key === item.cartKey &&
                                      cartCustomError.field === 'color'
                                    ) {
                                      setCartCustomError(null);
                                    }
                                  }}
                                  placeholder="Escribe tu color (ej. Azul Marino)"
                                  aria-label={`Color personalizado para ${item.name}`}
                                  className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11.5px] text-slate-900 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const trimmed = customCartColor.trim();
                                    if (trimmed.length < 2 || trimmed.toLowerCase() === 'otro') {
                                      setCartCustomError({
                                        key: item.cartKey,
                                        field: 'color',
                                        msg: 'Escribe al menos 2 caracteres.',
                                      });
                                      return;
                                    }
                                    setCartCustomError(null);
                                    setEditingColorKey(null);
                                    onUpdateCandleOptions(item.cartKey, {
                                      candleColor: trimmed.slice(0, 80),
                                    });
                                  }}
                                  className="shrink-0 rounded-md bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                                >
                                  Aplicar
                                </button>
                              </div>
                            )}
                            {cartCustomError?.key === item.cartKey &&
                              cartCustomError.field === 'color' && (
                                <p className="mt-1 text-[11px] font-semibold text-red-600">
                                  {cartCustomError.msg}
                                </p>
                              )}
                          </div>

                          {(item.customLabelRequested || item.notes) && (
                            <p className="text-[12px] text-slate-600">
                              {[
                                item.customLabelRequested && item.customLabelText
                                  ? `Etiqueta (${item.customLabelStyle || 'Vinil'}): "${item.customLabelText}"`
                                  : null,
                                item.notes,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                            <button
                              type="button"
                              aria-label="Disminuir cantidad"
                              onClick={() => onUpdateQty(item.cartKey, -1)}
                              className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-7 text-center text-[13px] font-bold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Aumentar cantidad"
                              onClick={() => onUpdateQty(item.cartKey, 1)}
                              className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <span className="text-[14.5px] font-bold text-slate-950 tabular-nums">
                            {formatUSD(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Delivery Mode Selector */}
                  <div className="pt-2 space-y-3">
                    <span className="block text-[13px] font-bold text-slate-900">
                      Modalidad de entrega
                    </span>
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => setDeliveryMode('retiro')}
                        className={`rounded-lg py-2.5 px-3 text-[13px] font-semibold transition-all cursor-pointer ${
                          deliveryMode === 'retiro'
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        Retiro en Local ($0.00)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryMode('domicilio')}
                        className={`rounded-lg py-2.5 px-3 text-[13px] font-semibold transition-all cursor-pointer ${
                          deliveryMode === 'domicilio'
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        Entrega a Domicilio
                      </button>
                    </div>

                    {deliveryMode === 'retiro' && storeInfo && (
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-[12.5px] text-slate-700 space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-slate-950">
                          <MapPin className="h-3.5 w-3.5 text-[#8a5d28]" />
                          <span>{storeInfo.storeAddress}</span>
                        </div>
                        <p>{storeInfo.pickupInstructions}</p>
                      </div>
                    )}

                    {deliveryMode === 'domicilio' && (
                      <div>
                        <label
                          htmlFor="delivery-sector"
                          className="block text-[12.5px] font-semibold text-slate-700 mb-1"
                        >
                          Sector de entrega (tarifa calculada por el servidor)
                        </label>
                        <select
                          id="delivery-sector"
                          value={selectedSector}
                          onChange={(e) => setSelectedSector(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[13.5px] text-slate-900 focus:border-slate-950 focus:outline-none"
                        >
                          {deliverySectors.map((sec) => (
                            <option key={sec.id} value={sec.sectorName}>
                              {sec.sectorName} — {formatCentsUSD(sec.feeCents)}{' '}
                              {sec.freeThresholdCents
                                ? `(Gratis desde ${formatCentsUSD(sec.freeThresholdCents)})`
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* STEP 2: CUSTOMER DATA */}
          {step === 'checkout' && (
            <form
              id="checkout-customer-form"
              onSubmit={handleCreateOrder}
              className="space-y-4"
            >
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-1.5 text-[13px]">
                <div className="flex justify-between font-bold text-slate-950">
                  <span>Resumen verificado</span>
                  <span className="tabular-nums">
                    {formatCentsUSD(displayTotalCents)}
                  </span>
                </div>
                <p className="text-slate-600">
                  {deliveryMode === 'domicilio'
                    ? `Envío a domicilio · Sector: ${selectedSector}`
                    : `Retiro en local · ${storeInfo?.storeAddress ?? ''}`}
                </p>
              </div>

              <div>
                <label
                  htmlFor="cust-name"
                  className="block text-[13px] font-semibold text-slate-800 mb-1"
                >
                  Nombre y apellido *
                </label>
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ej. Carlos Mendoza"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cust-email"
                  className="block text-[13px] font-semibold text-slate-800 mb-1"
                >
                  Correo electrónico (para comprobante) *
                </label>
                <input
                  id="cust-email"
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="carlos@ejemplo.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cust-phone"
                  className="block text-[13px] font-semibold text-slate-800 mb-1"
                >
                  Número telefónico / WhatsApp *
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0991234567"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] font-mono-tabular focus:border-slate-950 focus:outline-none"
                />
              </div>

              {deliveryMode === 'domicilio' && (
                <>
                  <div>
                    <label
                      htmlFor="cust-street"
                      className="block text-[13px] font-semibold text-slate-800 mb-1"
                    >
                      Dirección exacta *
                    </label>
                    <input
                      id="cust-street"
                      type="text"
                      required
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder="Ej. Av. Pedro Vicente Maldonado y Puente de Guajaló"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cust-ref"
                      className="block text-[13px] font-semibold text-slate-800 mb-1"
                    >
                      Referencia del domicilio
                    </label>
                    <input
                      id="cust-ref"
                      type="text"
                      value={addressReference}
                      onChange={(e) => setAddressReference(e.target.value)}
                      placeholder="Ej. Casa esquinera portón café"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="cust-notes"
                  className="block text-[13px] font-semibold text-slate-800 mb-1"
                >
                  Observaciones del pedido (opcional)
                </label>
                <input
                  id="cust-notes"
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Ej. Empacar para regalo, entregar después de las 15h00..."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                />
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-800"
                >
                  {formError}
                </p>
              )}
            </form>
          )}

          {/* STEP 3: REAL PAYMENT SELECTION FOR CREATED ORDER */}
          {step === 'payment' && activeReceipt && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 block">
                      Pedido pendiente de pago
                    </span>
                    <span className="font-mono-tabular text-[17px] font-bold text-slate-950">
                      {activeReceipt.order.orderNumber}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-[19px] font-black text-slate-950">
                    {formatCentsUSD(activeReceipt.order.totalCents)}
                  </span>
                </div>
                <p className="mt-1.5 text-[12.5px] text-slate-600">
                  El pedido se confirmará como <strong>PAGADO</strong> únicamente
                  cuando la pasarela bancaria autorice la operación.
                </p>
              </div>

              {isDeclinedOrFailed && latestPayment && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-[13px] text-red-900"
                >
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      El intento anterior fue rechazado ({latestPayment.status})
                    </p>
                    <p className="mt-0.5">
                      {latestPayment.failureReason ||
                        'Intenta con otro método o tarjeta sin crear un pedido duplicado.'}
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <span className="block text-[13px] font-bold text-slate-900">
                  Selecciona cómo deseas pagar
                </span>

                {/* Option 1: Direct Bank Transfer + Deuna! (Ready immediately) */}
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setPayphoneBoxConfig(null);
                    setPayChannel('direct_transfer');
                  }}
                  className={`w-full flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    payChannel === 'direct_transfer'
                      ? 'border-slate-950 bg-stone-50 ring-1 ring-slate-950'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Building2 className="h-5 w-5 text-slate-900 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <span className="text-[14.5px] font-bold text-slate-950 block">
                      Transferencia o Deuna! (Pichincha / Guayaquil)
                    </span>
                    <p className="mt-1 text-[12.5px] text-slate-600">
                      Transfiere directo a nuestras cuentas reales o por Deuna!, envía tu
                      ticket por WhatsApp y el comercio concilia el depósito.
                    </p>
                  </div>
                </button>

                {/* Option 2: PayPhone Cajita de Pagos (Direct Card + PayPhone) */}
                <button
                  type="button"
                  disabled={
                    !paymentConfig?.payphoneBoxConfigured &&
                    !paymentConfig?.payphoneConfigured
                  }
                  onClick={() => {
                    setFormError(null);
                    setPayChannel('payphone');
                  }}
                  className={`w-full flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                    !paymentConfig?.payphoneBoxConfigured &&
                    !paymentConfig?.payphoneConfigured
                      ? 'border-slate-200 bg-slate-50/70 opacity-70 cursor-not-allowed'
                      : payChannel === 'payphone'
                        ? 'border-slate-950 bg-stone-50 ring-1 ring-slate-950 cursor-pointer'
                        : 'border-slate-200 hover:border-slate-300 cursor-pointer'
                  }`}
                >
                  <CreditCard className="h-5 w-5 text-slate-900 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <span className="text-[14.5px] font-bold text-slate-950 block">
                      Tarjeta Directa — PayPhone Cajita de Pagos (Visa / Mastercard)
                    </span>
                    <p className="mt-1 text-[12.5px] text-slate-600">
                      {paymentConfig?.payphoneBoxConfigured ||
                      paymentConfig?.payphoneConfigured
                        ? 'Paga con tarjeta de crédito/débito o saldo PayPhone directamente aquí mismo, con verificación automática en servidor.'
                        : 'Se habilitará automáticamente al guardar PAYPHONE_TOKEN y PAYPHONE_STORE_ID en los Secrets del servidor.'}
                    </p>
                  </div>
                </button>

                {/* Option 3: Cash on Pickup / Delivery */}
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setPayphoneBoxConfig(null);
                    setPayChannel('cash_on_delivery');
                  }}
                  className={`w-full flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    payChannel === 'cash_on_delivery'
                      ? 'border-slate-950 bg-stone-50 ring-1 ring-slate-950'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Banknote className="h-5 w-5 text-slate-900 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <span className="text-[14.5px] font-bold text-slate-950 block">
                      Efectivo al Retirar / Contra Entrega
                    </span>
                    <p className="mt-1 text-[12.5px] text-slate-600">
                      Reserva tu ticket en el sistema y paga en efectivo al retirar en
                      caja o recibir tu pedido.
                    </p>
                  </div>
                </button>
              </div>

              {payChannel === 'payphone' &&
                (paymentConfig?.payphoneBoxConfigured ||
                  paymentConfig?.payphoneConfigured) && (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <label
                        htmlFor="payphone-doc-id"
                        className="block text-[12.5px] font-bold text-slate-800 mb-1"
                      >
                        Cédula, RUC o Pasaporte del titular *
                      </label>
                      <input
                        id="payphone-doc-id"
                        type="text"
                        maxLength={20}
                        value={payphoneDocumentId}
                        disabled={Boolean(payphoneBoxConfig)}
                        onChange={(e) => {
                          setPayphoneDocumentId(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="Ej. 1723456789"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13.5px] font-mono-tabular focus:border-slate-950 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600"
                      />
                      <p className="mt-1 text-[11.5px] text-slate-500">
                        Requerido por PayPhone Ecuador para validar el pago con
                        tarjeta.
                      </p>
                    </div>

                    {payphoneBoxConfig ? (
                      <div className="space-y-2.5">
                        <PayphonePaymentBox
                          config={payphoneBoxConfig}
                          onFallbackRedirect={handleOpenPayphoneRedirectFallback}
                          fallbackLoading={payphoneRedirectLoading}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <button
                            type="button"
                            onClick={() => setPayphoneBoxConfig(null)}
                            className="font-semibold text-slate-600 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                          >
                            Cambiar cédula / recargar cajita
                          </button>
                          <button
                            type="button"
                            disabled={payphoneRedirectLoading}
                            onClick={handleOpenPayphoneRedirectFallback}
                            className="font-semibold text-slate-700 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                          >
                            {payphoneRedirectLoading
                              ? 'Abriendo PayPhone...'
                              : 'Abrir en pantalla completa'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-600">
                        <span>
                          Haz clic en el botón inferior para cargar la Cajita de
                          Pagos aquí mismo.
                        </span>
                        <button
                          type="button"
                          disabled={payphoneRedirectLoading}
                          onClick={handleOpenPayphoneRedirectFallback}
                          className="font-semibold text-slate-800 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                        >
                          {payphoneRedirectLoading
                            ? 'Abriendo...'
                            : '¿Prefieres abrir en pantalla completa?'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {payChannel === 'direct_transfer' && activeBank && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {availableBanks.map((bank) => {
                      const active = activeBank.code === bank.code;
                      return (
                        <button
                          key={bank.code}
                          type="button"
                          onClick={() => setSelectedBankCode(bank.code)}
                          className={`rounded-lg border p-2.5 text-left cursor-pointer ${
                            active
                              ? 'border-slate-950 bg-white ring-1 ring-slate-950'
                              : 'border-slate-200 bg-white/70 hover:bg-white'
                          }`}
                        >
                          <span
                            className="inline-block h-2 w-6 rounded-xs mb-1"
                            style={{ backgroundColor: bank.accentHex }}
                          />
                          <span className="block text-[12.5px] font-bold text-slate-950 leading-tight">
                            {bank.bankName}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-[12.5px] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-950">
                          {activeBank.bankName}
                        </p>
                        <p className="text-[11.5px] text-slate-500">
                          {activeBank.accountType} · {activeBank.channelLabel}
                        </p>
                      </div>
                      <span
                        className="rounded px-2 py-0.5 text-[10.5px] font-black tracking-wide text-slate-950"
                        style={{ backgroundColor: `${activeBank.accentHex}33` }}
                      >
                        {activeBank.badgeText}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <div className="rounded-lg bg-slate-50 px-3 py-2 border border-slate-200/80">
                        <span className="block text-[10.5px] uppercase tracking-wider text-slate-500">
                          Cuenta / Celular Deuna!
                        </span>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-[14.5px] font-bold text-slate-950">
                            {activeBank.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy('acc', activeBank.accountNumber)
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {copiedField === 'acc' ? (
                              <Check className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedField === 'acc' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-50 px-3 py-2 border border-slate-200/80">
                        <span className="block text-[10.5px] uppercase tracking-wider text-slate-500">
                          Monto Exacto a Transferir
                        </span>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-[14.5px] font-bold text-slate-950">
                            {formatCentsUSD(activeReceipt.order.totalCents)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                'amt',
                                (activeReceipt.order.totalCents / 100).toFixed(2)
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {copiedField === 'amt' ? (
                              <Check className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedField === 'amt' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-700 pt-0.5">
                      <span>
                        <strong>Titular:</strong> {activeBank.holderName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-tabular">
                          <strong>RUC/CI:</strong> {activeBank.holderId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy('ruc', activeBank.holderId)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                        >
                          {copiedField === 'ruc' ? 'Copiado' : 'Copiar CI'}
                        </button>
                      </div>
                    </div>

                    <p className="text-slate-500 text-[12px] border-t border-slate-100 pt-2">
                      {activeBank.instructions}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="cust-trf-ref"
                      className="block text-[12px] font-semibold text-slate-700 mb-1"
                    >
                      N° de comprobante / documento bancario (opcional si ya transferiste)
                    </label>
                    <input
                      id="cust-trf-ref"
                      type="text"
                      value={customerTransferRef}
                      onChange={(e) => setCustomerTransferRef(e.target.value)}
                      placeholder="Ej. 004819273"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13.5px] font-mono-tabular focus:border-slate-950 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Quick order management on Payment Step */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 text-[12.5px]">
                <button
                  type="button"
                  disabled={cancellingOrder}
                  onClick={() => handleCancelActiveOrder(true)}
                  className="font-semibold text-slate-700 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                >
                  Cambiar productos del carrito
                </button>
                <button
                  type="button"
                  disabled={cancellingOrder}
                  onClick={() => handleCancelActiveOrder(false)}
                  className="font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                >
                  {cancellingOrder ? 'Cancelando...' : 'Cancelar este pedido'}
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-800"
                >
                  {formError}
                </div>
              )}
            </div>
          )}

          {/* STEP 4: AUTHORITATIVE SERVER RECEIPT */}
          {step === 'receipt' && activeReceipt && (
            <div className="space-y-5">
              {/* Honest Status Banner */}
              {isCancelledOrder ? (
                <div className="rounded-2xl border border-slate-300 bg-slate-100 p-4 flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-slate-700 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-[14px] font-bold text-slate-950">
                      Pedido Cancelado
                    </p>
                    <p className="mt-0.5 text-[13px] text-slate-700">
                      La orden{' '}
                      <strong className="font-mono-tabular">
                        {activeReceipt.order.orderNumber}
                      </strong>{' '}
                      fue cancelada. Puedes volver a cargar estos productos al carrito si
                      deseas pedir nuevamente.
                    </p>
                    {onRestoreOrderToCart && (
                      <button
                        type="button"
                        onClick={() => onRestoreOrderToCart(activeReceipt)}
                        className="mt-3 rounded-lg bg-slate-950 px-4 py-2 text-[12.5px] font-bold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Volver a Pedir Estos Productos
                      </button>
                    )}
                  </div>
                </div>
              ) : activeReceipt.order.isPaid ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[14px] font-bold text-emerald-950">
                      Pago Aprobado y Verificado
                    </p>
                    <p className="mt-0.5 text-[13px] text-emerald-900">
                      Pedido{' '}
                      <strong className="font-mono-tabular">
                        {activeReceipt.order.orderNumber}
                      </strong>{' '}
                      confirmado. Estado operativo:{' '}
                      <strong>{activeReceipt.order.operationalStatus}</strong>.
                    </p>
                  </div>
                </div>
              ) : isDeclinedOrFailed ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-[14px] font-bold text-red-950">
                      Pago No Autorizado ({activeReceipt.order.paymentStatus})
                    </p>
                    <p className="mt-0.5 text-[13px] text-red-900">
                      {latestPayment?.failureReason ||
                        'La operación no fue aprobada. El pedido permanece pendiente de pago.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setStep('payment');
                      }}
                      className="mt-3 rounded-lg bg-red-900 px-4 py-2 text-[12.5px] font-bold text-white hover:bg-red-800 cursor-pointer"
                    >
                      Intentar Pago Nuevamente
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
                  <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-3">
                    <div>
                      <p className="text-[14px] font-bold text-amber-950">
                        Pendiente de Confirmación Bancaria (
                        {activeReceipt.order.paymentStatus})
                      </p>
                      <p className="mt-0.5 text-[13px] text-amber-900">
                        Este pedido aún no registra pago aprobado. Completa la
                        transferencia o pago con la referencia indicada y actualiza el
                        estado.
                      </p>
                    </div>

                    {latestPayment?.provider === 'direct_bank_transfer' && (
                      <form
                        onSubmit={handleSaveVoucherOnReceipt}
                        className="rounded-xl border border-amber-200/90 bg-white p-3 space-y-2"
                      >
                        <label
                          htmlFor="receipt-voucher-input"
                          className="block text-[12px] font-bold text-slate-800"
                        >
                          ¿Ya realizaste tu transferencia o Deuna!? Guarda tu N° de comprobante:
                        </label>
                        <div className="flex gap-2">
                          <input
                            id="receipt-voucher-input"
                            type="text"
                            value={receiptVoucherInput}
                            onChange={(e) => setReceiptVoucherInput(e.target.value)}
                            placeholder="Ej. 004819273"
                            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-mono-tabular focus:border-slate-950 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={savingVoucher || !receiptVoucherInput.trim()}
                            className="rounded-lg bg-slate-950 px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            {savingVoucher ? 'Guardando...' : 'Guardar'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={refreshActiveOrder}
                        disabled={refreshingOrder}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${refreshingOrder ? 'animate-spin' : ''}`}
                        />
                        <span>Actualizar Estado</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError(null);
                          setStep('payment');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-[12px] font-semibold text-amber-950 hover:bg-amber-100/60 cursor-pointer"
                      >
                        <span>Cambiar método de pago</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Receipt Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 block">
                      {activeReceipt.order.isPaid
                        ? 'Comprobante Oficial de Compra'
                        : 'Orden Registrada (Sin Pago Aprobado)'}
                    </span>
                    <span className="font-mono-tabular text-[18px] font-bold text-slate-950">
                      {activeReceipt.order.orderNumber}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 block">
                      Fecha
                    </span>
                    <span className="text-[12.5px] font-medium text-slate-800">
                      {formatEcuadorDateTime(activeReceipt.order.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="text-[13px] space-y-1 text-slate-700">
                  <p>
                    <strong className="text-slate-950">Cliente:</strong>{' '}
                    {activeReceipt.customer?.fullName} (
                    {activeReceipt.customer?.phone})
                  </p>
                  <p>
                    <strong className="text-slate-950">Correo:</strong>{' '}
                    {activeReceipt.customer?.email}
                  </p>
                  <p>
                    <strong className="text-slate-950">Entrega:</strong>{' '}
                    {activeReceipt.order.deliveryMode === 'domicilio'
                      ? `Domicilio — ${activeReceipt.address?.streetAddress} (${activeReceipt.address?.sector})`
                      : `Retiro en local — ${activeReceipt.storePickup.storeAddress}`}
                  </p>
                  {latestPayment && (
                    <p>
                      <strong className="text-slate-950">Método / Ref.:</strong>{' '}
                      {latestPayment.bankName || latestPayment.provider} ·{' '}
                      <span className="font-mono-tabular font-semibold">
                        {latestPayment.providerTicketNumber ||
                          latestPayment.transferReference ||
                          latestPayment.cashPin ||
                          latestPayment.providerSessionId ||
                          'Pendiente'}
                      </span>
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-1.5">
                  {activeReceipt.items.map((item) => {
                    const details = formatOrderItemCustomization(item);
                    return (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 text-[13px]"
                      >
                        <div className="text-slate-800">
                          <span>
                            <strong>{item.quantity}x</strong> {item.productName}
                          </span>
                          {details.length > 0 && (
                            <span className="block text-[11.5px] text-slate-500">
                              {details.join(' · ')}
                            </span>
                          )}
                        </div>
                        <span className="font-mono-tabular font-semibold text-slate-950 shrink-0">
                          {formatCentsUSD(item.lineTotalCents)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-slate-200 pt-2.5 space-y-1 text-[13px]">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono-tabular">
                      {formatCentsUSD(activeReceipt.order.subtotalCents)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Envío</span>
                    <span className="font-mono-tabular">
                      {activeReceipt.order.deliveryFeeCents > 0
                        ? formatCentsUSD(activeReceipt.order.deliveryFeeCents)
                        : 'Gratis'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 text-[15px] font-black text-slate-950">
                    <span>
                      {activeReceipt.order.isPaid
                        ? 'Total Pagado'
                        : 'Total del Pedido'}
                    </span>
                    <span className="font-mono-tabular">
                      {formatCentsUSD(activeReceipt.order.totalCents)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2.5">
                <a
                  href={buildWhatsAppUrl(
                    buildWhatsAppOrderSummaryFromReceipt(activeReceipt),
                    activeReceipt.storePickup.whatsappBusinessPhone
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#16a34a] px-5 py-3.5 text-[14px] font-bold text-white hover:bg-[#15803d] transition-colors"
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>Contactar por WhatsApp con N° de Pedido</span>
                  <ExternalLink className="h-4 w-4 opacity-80" />
                </a>

                <button
                  type="button"
                  onClick={() => handleDownloadReceipt(activeReceipt)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {activeReceipt.order.isPaid
                      ? 'Descargar Comprobante de Compra (.txt)'
                      : 'Descargar Resumen de Pedido (.txt)'}
                  </span>
                </button>

                {canCustomerCancel && (
                  <div className="pt-2 border-t border-slate-200">
                    {!confirmCancelOpen ? (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50/70 px-4 py-2.5 text-[13px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                        <span>Cancelar este Pedido</span>
                      </button>
                    ) : (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 space-y-2.5">
                        <p className="text-[12.5px] font-bold text-red-950">
                          ¿Seguro que deseas cancelar el pedido {activeReceipt.order.orderNumber}?
                        </p>
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Motivo opcional (ej. Cambié de opinión)"
                          className="w-full rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[12.5px] focus:border-red-500 focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={cancellingOrder}
                            onClick={() => handleCancelActiveOrder(false)}
                            className="flex-1 rounded-lg bg-red-700 px-3 py-2 text-[12.5px] font-bold text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                          >
                            {cancellingOrder ? 'Cancelando...' : 'Confirmar Cancelación'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelOpen(false)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            No, mantener
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {formError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-[12.5px] font-medium text-red-800"
                  >
                    {formError}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 'cart' && items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 space-y-3">
            <div className="space-y-1 text-[13.5px]">
              <div className="flex justify-between text-slate-600">
                <span>Cantidad total</span>
                <span
                  className={`tabular-nums font-semibold ${
                    meetsMinQty ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {totalCandleQty} / {MIN_ORDER_QUANTITY} mínimas
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium">
                  {formatCentsUSD(displaySubtotalCents)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Entrega</span>
                <span className="tabular-nums font-medium">
                  {quoteLoading
                    ? 'Calculando...'
                    : displayDeliveryCents > 0
                      ? formatCentsUSD(displayDeliveryCents)
                      : 'Gratis'}
                </span>
              </div>
              <div className="flex justify-between text-[16px] font-bold text-slate-950 pt-1.5 border-t border-slate-200">
                <span>Total estimado</span>
                <span className="tabular-nums">
                  {formatCentsUSD(displayTotalCents)}
                </span>
              </div>
            </div>

            {!meetsMinQty && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] font-medium text-amber-900"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Agrega {remainingToMin}{' '}
                  {remainingToMin === 1 ? 'vela más' : 'velas más'} para alcanzar
                  el pedido mínimo de {MIN_ORDER_QUANTITY} velas (puedes combinar
                  modelos, aromas y colores).
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!meetsMinQty}
              onClick={() => {
                if (!meetsMinQty) return;
                setFormError(null);
                setStep('checkout');
              }}
              className="w-full inline-flex h-12 items-center justify-center rounded-xl bg-slate-950 px-5 text-[14px] font-bold text-white hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              Continuar con Datos de Entrega
            </button>
          </div>
        )}

        {step === 'checkout' && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
            <button
              type="submit"
              form="checkout-customer-form"
              disabled={submitting}
              className="w-full inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-[14px] font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Crear Pedido y Elegir Pago</span>
            </button>
          </div>
        )}

        {step === 'payment' && !(payChannel === 'payphone' && payphoneBoxConfig) && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleStartPayment}
              className="w-full inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#cd9f6e] px-5 text-[14px] font-bold text-[#16100a] hover:bg-[#d8ae80] disabled:opacity-60 cursor-pointer tabular-nums"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {payChannel === 'payphone'
                  ? `Abrir Cajita de Pagos (${formatCentsUSD(activeReceipt?.order.totalCents ?? 0)})`
                  : payChannel === 'cash_on_delivery'
                    ? 'Confirmar Pedido (Pago en Efectivo)'
                    : 'Registrar Transferencia y Emitir Ticket'}
              </span>
            </button>
          </div>
        )}

        {step === 'receipt' && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-2.5">
            <button
              type="button"
              onClick={() => {
                resetDrawerToCart();
                onClose();
              }}
              className="flex-1 inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-4 text-[13.5px] font-bold text-white hover:bg-slate-800 cursor-pointer"
            >
              Hacer Nuevo Pedido
            </button>
            <button
              type="button"
              onClick={() => {
                resetDrawerToCart();
                onClose();
              }}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-[13.5px] font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
