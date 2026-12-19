import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { OrderReceiptResponse } from '../types';
import {
  formatCentsUSD,
  formatEcuadorDateTime,
  formatOrderItemCustomization,
} from '../utils/tickets';

interface TicketsModalProps {
  isOpen: boolean;
  recentOrderNumbers: string[];
  onClose: () => void;
  onOpenOrderInDrawer: (receipt: OrderReceiptResponse) => void;
  onReorderToCart: (receipt: OrderReceiptResponse) => void;
}

export const TicketsModal: React.FC<TicketsModalProps> = ({
  isOpen,
  recentOrderNumbers,
  onClose,
  onOpenOrderInDrawer,
  onReorderToCart,
}) => {
  const [searchCode, setSearchCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderReceiptResponse[]>([]);
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<string | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || recentOrderNumbers.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all(
      recentOrderNumbers.slice(0, 6).map(async (num) => {
        try {
          const r = await fetch(`/api/orders/${encodeURIComponent(num)}`);
          if (!r.ok) return null;
          return (await r.json()) as OrderReceiptResponse;
        } catch {
          return null;
        }
      })
    )
      .then((results) => {
        if (!cancelled) {
          setOrders(results.filter((x): x is OrderReceiptResponse => x !== null));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, recentOrderNumbers]);

  if (!isOpen) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = searchCode.trim();
    if (!code) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(code)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'No se encontró un pedido con ese código.');
        return;
      }
      setOrders((prev) => {
        const filtered = prev.filter(
          (o) => o.order.orderNumber !== data.order.orderNumber
        );
        return [data, ...filtered];
      });
    } catch {
      setError('Error al consultar el pedido en el servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelOrder = async (orderNumber: string) => {
    setCancellingOrder(orderNumber);
    setError(null);
    try {
      const resp = await fetch(
        `/api/orders/${encodeURIComponent(orderNumber)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: cancelReason.trim() || 'Cancelado por el cliente',
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'No se pudo cancelar el pedido.');
        return;
      }
      setConfirmCancelOrder(null);
      setCancelReason('');
      setOrders((prev) =>
        prev.map((o) =>
          o.order.orderNumber === orderNumber ? (data as OrderReceiptResponse) : o
        )
      );
    } catch {
      setError('Error al conectar con el servidor para cancelar el pedido.');
    } finally {
      setCancellingOrder(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tickets-modal-title"
    >
      <div className="w-full max-w-[640px] max-h-[86vh] flex flex-col rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="tickets-modal-title"
              className="font-display text-lg font-black uppercase tracking-tight text-slate-950"
            >
              Gestiona tus Pedidos y Comprobantes
            </h2>
            <p className="text-[12.5px] text-slate-500">
              Consulta el estado, completa pagos, vuelve a pedir o cancela pedidos pendientes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar consulta de pedidos"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleLookup}
          className="border-b border-slate-200 bg-slate-50 px-6 py-3.5 flex gap-2"
        >
          <input
            type="text"
            value={searchCode}
            onChange={(e) => setSearchCode(e.target.value)}
            placeholder="Buscar por N° de pedido (ej. LUM-261213-A1B2C3)"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[13.5px] font-mono-tabular focus:border-slate-950 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-[13px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Search className="h-4 w-4" />
            <span>Consultar</span>
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800"
            >
              {error}
            </p>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-[14px]">Consultando servidor...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="py-12 text-center">
              <Receipt className="mx-auto h-9 w-9 text-slate-300 mb-3" />
              <p className="text-[15px] font-semibold text-slate-900">
                Sin pedidos recientes en esta sesión
              </p>
              <p className="mt-1 text-[13.5px] text-slate-500">
                Ingresa tu número de pedido arriba para consultar, pagar o
                cancelar tu orden.
              </p>
            </div>
          ) : (
            orders.map((rec) => {
              const isCancelled = rec.order.operationalStatus === 'CANCELADO';
              const canCancel =
                rec.order.operationalStatus === 'PENDIENTE DE PAGO' ||
                rec.order.operationalStatus === 'PAGADO';
              const isConfirming = confirmCancelOrder === rec.order.orderNumber;

              return (
                <div
                  key={rec.order.orderNumber}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
                    <div>
                      <span className="font-mono-tabular text-[15px] font-bold text-slate-950 block">
                        {rec.order.orderNumber}
                      </span>
                      <span className="text-[12px] text-slate-500">
                        {formatEcuadorDateTime(rec.order.createdAt)} ·{' '}
                        {rec.order.deliveryMode === 'domicilio'
                          ? `Domicilio (${rec.address?.sector ?? rec.order.deliverySector ?? ''})`
                          : 'Retiro en local'}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[16px] font-bold text-slate-950">
                      {formatCentsUSD(rec.order.totalCents)}
                    </span>
                  </div>

                  <p className="text-[12.5px] text-slate-600">
                    {rec.items
                      .map((it) => {
                        const details = formatOrderItemCustomization(it);
                        return `${it.quantity}x ${it.productName}${details.length > 0 ? ` (${details.join(' · ')})` : ''}`;
                      })
                      .join(', ')}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      {isCancelled ? (
                        <>
                          <AlertCircle className="h-4 w-4 text-slate-500" />
                          <span className="text-slate-700">Pedido Cancelado</span>
                        </>
                      ) : rec.order.isPaid ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                          <span className="text-emerald-800">
                            Pago aprobado · {rec.order.operationalStatus}
                          </span>
                        </>
                      ) : rec.order.paymentStatus === 'DECLINED' ? (
                        <>
                          <AlertCircle className="h-4 w-4 text-red-600" />
                          <span className="text-red-800">
                            Pago rechazado · {rec.order.operationalStatus}
                          </span>
                        </>
                      ) : (
                        <>
                          <Clock className="h-4 w-4 text-amber-700" />
                          <span className="text-amber-800">
                            {rec.order.paymentStatus} ·{' '}
                            {rec.order.operationalStatus}
                          </span>
                        </>
                      )}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {canCancel && !isConfirming && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCancelOrder(rec.order.orderNumber);
                            setCancelReason('');
                          }}
                          className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onReorderToCart(rec)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Pedir de nuevo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenOrderInDrawer(rec);
                        }}
                        className="rounded-lg bg-slate-950 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        {isCancelled
                          ? 'Ver Detalle'
                          : rec.order.isPaid
                            ? 'Ver Comprobante'
                            : 'Ver / Pagar'}
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
                      <p className="text-[12px] font-bold text-red-950">
                        ¿Confirmas cancelar el pedido {rec.order.orderNumber}?
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Motivo (opcional)"
                          className="flex-1 min-w-[160px] rounded border border-red-200 bg-white px-2.5 py-1 text-[12px]"
                        />
                        <button
                          type="button"
                          disabled={cancellingOrder === rec.order.orderNumber}
                          onClick={() => handleCancelOrder(rec.order.orderNumber)}
                          className="rounded bg-red-700 px-3 py-1 text-[12px] font-bold text-white hover:bg-red-800 cursor-pointer"
                        >
                          {cancellingOrder === rec.order.orderNumber
                            ? 'Cancelando...'
                            : 'Confirmar Cancelación'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelOrder(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-700 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

