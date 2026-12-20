import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getFirebaseIdToken, logOut, signInWithGoogle } from '../lib/firebase';
import {
  DeliverySectorInfo,
  DynamicBankAccountInfo,
  OperationalStatus,
  PaymentConfigInfo,
  StoreInfo,
} from '../types';
import {
  formatCentsUSD,
  formatEcuadorDateTime,
  formatOrderItemCustomization,
} from '../utils/tickets';

interface AdminPanelProps {
  isOpen: boolean;
  paymentConfig?: PaymentConfigInfo | null;
  onClose: () => void;
  onCatalogUpdated: () => void;
}

type AdminTab = 'orders' | 'products' | 'settings';

interface AdminOrderRow {
  id: number;
  orderNumber: string;
  deliveryMode: string;
  deliverySector: string | null;
  operationalStatus: OperationalStatus;
  paymentStatus: string;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  orderNotes: string | null;
  createdAt: string;
  customer: {
    fullName: string;
    email: string;
    phone: string;
  };
  address: {
    streetAddress: string;
    sector: string;
    referenceNote: string | null;
  } | null;
  items: {
    id: number;
    productName: string;
    quantity: number;
    lineTotalCents: number;
    candleAroma: string | null;
    candleColor: string | null;
    customLabelRequested: boolean | null;
    customLabelText: string | null;
    customLabelStyle: string | null;
    empanadaFilling: string | null;
    itemNotes: string | null;
  }[];
  latestPayment: {
    id: number;
    provider: string;
    paymentMethod: string;
    status: string;
    bankName: string | null;
    transferReference: string | null;
    providerTicketNumber: string | null;
    cashPin: string | null;
    failureReason: string | null;
  } | null;
  history: {
    id: number;
    previousOperationalStatus: string | null;
    newOperationalStatus: string;
    newPaymentStatus: string;
    changedBy: string;
    reason: string | null;
    createdAt: string;
  }[];
}

interface AdminProductRow {
  id: number;
  slug: string;
  name: string;
  description: string;
  priceCents: number;
  isAvailable: boolean;
}

const OP_STATUSES: OperationalStatus[] = [
  'PENDIENTE DE PAGO',
  'PAGADO',
  'PREPARANDO',
  'LISTO PARA RETIRAR',
  'EN CAMINO',
  'ENTREGADO',
  'CANCELADO',
];

async function safeReadJson(resp: Response): Promise<any> {
  const text = await resp.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Respuesta inesperada del servidor (HTTP ${resp.status}).` };
  }
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  isOpen,
  paymentConfig,
  onClose,
  onCatalogUpdated,
}) => {
  // Token kept strictly in React memory (never localStorage)
  const [bearerToken, setBearerToken] = useState<string | null>(null);
  const [authType, setAuthType] = useState<'passcode' | 'firebase' | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    hasEnvSecret: boolean;
    adminClaimed: boolean;
  } | null>(null);
  const [authStatusLoading, setAuthStatusLoading] = useState(false);
  const [authStatusError, setAuthStatusError] = useState<string | null>(null);

  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [store, setStore] = useState<StoreInfo | null>(null);
  const [sectors, setSectors] = useState<DeliverySectorInfo[]>([]);
  const [bankAccounts, setBankAccounts] = useState<DynamicBankAccountInfo[]>(
    []
  );

  // Order filters
  const [searchQ, setSearchQ] = useState('');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('');
  const [filterMethod, setFilterMethod] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  const [dataLoading, setDataLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Bank reconciliation input per payment id
  const [reconRefs, setReconRefs] = useState<Record<number, string>>({});
  // Editable price input strings per product id (avoids .toFixed(2) fighting mobile typing)
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const loadAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    setAuthStatusError(null);
    try {
      const resp = await fetch('/api/admin/auth/status', { cache: 'no-store' });
      const data = await safeReadJson(resp);
      if (!resp.ok || typeof data?.adminClaimed !== 'boolean') {
        setAuthStatus(null);
        setAuthStatusError(
          data?.error ||
            `No se pudo verificar el estado administrativo (HTTP ${resp.status}).`
        );
        return;
      }
      setAuthStatus({
        hasEnvSecret: Boolean(data.hasEnvSecret),
        adminClaimed: Boolean(data.adminClaimed),
      });
    } catch {
      setAuthStatus(null);
      setAuthStatusError(
        'No se pudo conectar con el servidor para validar el acceso administrativo.'
      );
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    loadAuthStatus();
  }, [isOpen, loadAuthStatus]);

  const adminFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      let tokenToUse = bearerToken;
      if (authType === 'firebase') {
        const freshToken = await getFirebaseIdToken();
        if (freshToken) {
          tokenToUse = freshToken;
        }
      }
      if (!tokenToUse) throw new Error('Sin sesión administrativa.');

      const doFetch = async (tok: string) => {
        const headers = new Headers(init.headers);
        headers.set('Authorization', `Bearer ${tok}`);
        if (typeof init.body === 'string' && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json');
        }
        return fetch(url, { ...init, headers, cache: 'no-store' });
      };

      let resp = await doFetch(tokenToUse);
      if (resp.status === 401 && authType === 'firebase') {
        const refreshed = await getFirebaseIdToken(true);
        if (refreshed) {
          setBearerToken(refreshed);
          resp = await doFetch(refreshed);
        }
      }

      if (resp.status === 401) {
        setBearerToken(null);
        setAuthType(null);
        setAdminEmail(null);
        setAuthError(
          'Tu sesión administrativa expiró o no pudo validarse. Vuelve a iniciar sesión.'
        );
      }

      return resp;
    },
    [bearerToken, authType]
  );

  const loadOrders = useCallback(async () => {
    if (!bearerToken) return;
    setDataLoading(true);
    setActionErr(null);
    try {
      const qs = new URLSearchParams();
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      if (filterPaymentStatus) qs.set('paymentStatus', filterPaymentStatus);
      if (filterMethod) qs.set('paymentMethod', filterMethod);
      if (filterDateFrom) qs.set('dateFrom', filterDateFrom);
      if (filterDateTo) qs.set('dateTo', filterDateTo);

      const resp = await adminFetch(`/api/admin/orders?${qs.toString()}`);
      const data = await safeReadJson(resp);
      if (!resp.ok) {
        setActionErr(data.error || `Error cargando pedidos (HTTP ${resp.status}).`);
        return;
      }
      setOrders(data.orders ?? []);
    } catch {
      setActionErr('No se pudo conectar con el servidor para cargar pedidos.');
    } finally {
      setDataLoading(false);
    }
  }, [
    adminFetch,
    bearerToken,
    searchQ,
    filterPaymentStatus,
    filterMethod,
    filterDateFrom,
    filterDateTo,
  ]);

  const loadProducts = useCallback(async () => {
    if (!bearerToken) return;
    setDataLoading(true);
    setActionErr(null);
    try {
      const resp = await adminFetch('/api/admin/products');
      const data = await safeReadJson(resp);
      if (!resp.ok) {
        setActionErr(data.error || `Error cargando productos (HTTP ${resp.status}).`);
        return;
      }
      const loaded: AdminProductRow[] = data.products ?? [];
      setProducts(loaded);
      const nextDrafts: Record<number, string> = {};
      for (const p of loaded) {
        nextDrafts[p.id] = (p.priceCents / 100).toFixed(2);
      }
      setPriceDrafts(nextDrafts);
    } catch {
      setActionErr('No se pudo conectar con el servidor para cargar productos.');
    } finally {
      setDataLoading(false);
    }
  }, [adminFetch, bearerToken]);

  const loadSettings = useCallback(async () => {
    if (!bearerToken) return;
    setDataLoading(true);
    setActionErr(null);
    try {
      const resp = await adminFetch('/api/admin/settings');
      const data = await safeReadJson(resp);
      if (!resp.ok) {
        setActionErr(
          data.error || `Error cargando configuración (HTTP ${resp.status}).`
        );
        return;
      }
      setStore(data.store ?? null);
      setSectors(data.sectors ?? []);
      setBankAccounts(data.bankAccounts ?? []);
    } catch {
      setActionErr(
        'No se pudo conectar con el servidor para cargar la configuración.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [adminFetch, bearerToken]);

  useEffect(() => {
    if (!isOpen || !bearerToken) return;
    if (activeTab === 'orders') loadOrders();
    if (activeTab === 'products') loadProducts();
    if (activeTab === 'settings') loadSettings();
  }, [isOpen, bearerToken, activeTab, loadOrders, loadProducts, loadSettings]);

  if (!isOpen) return null;

  const handlePasscodeAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authStatus) {
      await loadAuthStatus();
      setAuthError(
        'Verificando estado del servidor. Intenta presionar el botón nuevamente.'
      );
      return;
    }

    const needsClaim = !authStatus.hasEnvSecret && !authStatus.adminClaimed;
    if (needsClaim && passwordInput.length < 8) {
      setAuthError(
        'La clave inicial debe tener al menos 8 caracteres para poder guardarla.'
      );
      return;
    }

    setAuthLoading(true);
    try {
      const endpoint = needsClaim
        ? '/api/admin/auth/claim'
        : '/api/admin/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await safeReadJson(resp);
      if (!resp.ok || !data?.token) {
        if (resp.status === 409) {
          await loadAuthStatus();
        }
        setAuthError(data?.error || `No se pudo iniciar sesión (HTTP ${resp.status}).`);
        return;
      }
      setBearerToken(data.token);
      setAuthType('passcode');
      setAdminEmail(data.email || 'admin@luminavelas.ec');
      setPasswordInput('');
      setAuthStatus((prev) =>
        prev ? { ...prev, adminClaimed: true } : { hasEnvSecret: false, adminClaimed: true }
      );
    } catch {
      setAuthError('Error de conexión con el servidor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      const idToken = await getFirebaseIdToken(true);
      if (!idToken) {
        setAuthError('No se obtuvo el token de Google.');
        return;
      }
      const verifyResp = await fetch('/api/admin/auth/me', {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      });
      const verifyData = await safeReadJson(verifyResp);
      if (!verifyResp.ok) {
        await logOut().catch(() => {});
        setAuthError(
          verifyData?.error ||
            `Tu cuenta no está autorizada como administrador (HTTP ${verifyResp.status}).`
        );
        return;
      }
      setBearerToken(idToken);
      setAuthType('firebase');
      setAdminEmail(verifyData.admin?.email ?? 'Google Admin');
    } catch (err: any) {
      const code = String(err?.code ?? '');
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `El dominio "${window.location.hostname}" no está autorizado en Firebase Auth. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains o ingresa con tu clave administrativa.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'El navegador bloqueó la ventana emergente de Google. Permite los pop-ups para este sitio e inténtalo de nuevo.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Cerraste la ventana de Google antes de completar el acceso.');
      } else {
        setAuthError(
          err?.message
            ? `No se pudo completar el inicio de sesión con Google (${code || err.message}).`
            : 'No se pudo completar el inicio de sesión con Google.'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: number,
    nextStatus: OperationalStatus
  ) => {
    setActionErr(null);
    setActionMsg(null);
    const resp = await adminFetch(`/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ operationalStatus: nextStatus }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setActionErr(data.error || 'No se pudo cambiar el estado.');
      return;
    }
    setActionMsg(`Pedido actualizado a ${nextStatus}.`);
    loadOrders();
  };

  const handleReconcileTransfer = async (paymentId: number) => {
    setActionErr(null);
    setActionMsg(null);
    const ref = (reconRefs[paymentId] ?? '').trim();
    const resp = await adminFetch(
      `/api/admin/payments/${paymentId}/reconcile-transfer`,
      {
        method: 'POST',
        body: JSON.stringify({ bankStatementReference: ref }),
      }
    );
    const data = await resp.json();
    if (!resp.ok) {
      setActionErr(data.error || 'Error al conciliar transferencia.');
      return;
    }
    setActionMsg('Transferencia bancaria conciliada y pedido marcado como PAGADO.');
    loadOrders();
  };

  const handleSaveProduct = async (prod: AdminProductRow) => {
    setActionErr(null);
    setActionMsg(null);
    const rawDraft = priceDrafts[prod.id] ?? (prod.priceCents / 100).toFixed(2);
    const parsedPrice = Number(rawDraft.trim().replace(',', '.'));
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0.25) {
      setActionErr('Ingresa un precio válido mayor o igual a $0.25.');
      return;
    }
    const priceCents = Math.round(parsedPrice * 100);
    const resp = await adminFetch(`/api/admin/products/${prod.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: prod.name,
        description: prod.description,
        priceCents,
        isAvailable: prod.isAvailable,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setActionErr(data.error || 'Error actualizando producto.');
      return;
    }
    setActionMsg(
      `Producto "${prod.name}" actualizado a $${(priceCents / 100).toFixed(2)}. Los nuevos pedidos usarán este precio.`
    );
    onCatalogUpdated();
    loadProducts();
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store) return;
    setActionErr(null);
    setActionMsg(null);
    const resp = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(store),
    });
    if (!resp.ok) {
      setActionErr('No se pudo guardar la configuración comercial.');
      return;
    }
    setActionMsg('Configuración del local guardada.');
    onCatalogUpdated();
  };

  const handleSaveSector = async (sector: DeliverySectorInfo) => {
    setActionErr(null);
    setActionMsg(null);
    const resp = await adminFetch(`/api/admin/delivery/${sector.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        feeCents: sector.feeCents,
        freeThresholdCents: sector.freeThresholdCents,
        isActive: sector.isActive,
      }),
    });
    if (!resp.ok) {
      setActionErr('No se pudo guardar el sector de envío.');
      return;
    }
    setActionMsg(`Tarifa de "${sector.sectorName}" actualizada.`);
    onCatalogUpdated();
  };

  const handleSaveBankAccount = async (bank: DynamicBankAccountInfo) => {
    setActionErr(null);
    setActionMsg(null);
    const resp = await adminFetch(`/api/admin/bank-accounts/${bank.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        accountNumber: bank.accountNumber,
        accountType: bank.accountType,
        holderName: bank.holderName,
        holderId: bank.holderId,
        channelLabel: bank.channelLabel,
        instructions: bank.instructions,
        isActive: bank.isActive,
      }),
    });
    if (!resp.ok) {
      setActionErr('No se pudo actualizar la cuenta bancaria.');
      return;
    }
    setActionMsg(`Cuenta "${bank.bankName}" actualizada y visible en tienda.`);
    onCatalogUpdated();
  };

  const needsInitialClaim =
    authStatus && !authStatus.hasEnvSecret && !authStatus.adminClaimed;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Panel administrativo privado de Lumina Velas"
    >
      <div className="flex h-full max-h-[92vh] w-full max-w-[1160px] flex-col rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-950 text-white">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-[#cf9e61]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">
                Panel Administrativo · Lumina Velas
              </h2>
              <p className="text-[12px] text-slate-400">
                {bearerToken
                  ? `Sesión verificada: ${adminEmail}`
                  : 'Acceso protegido desde el servidor'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {bearerToken && (
              <button
                type="button"
                onClick={async () => {
                  setBearerToken(null);
                  setAuthType(null);
                  setAdminEmail(null);
                  await logOut().catch(() => {});
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-[12.5px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Salir</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel administrativo"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!bearerToken ? (
          <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center bg-slate-50">
            <div className="w-full max-w-[440px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div>
                <h3 className="text-[18px] font-bold text-slate-950">
                  {authStatusLoading
                    ? 'Verificando acceso administrativo...'
                    : needsInitialClaim
                      ? 'Configura tu clave de administrador'
                      : 'Iniciar sesión administrativa'}
                </h3>
                <p className="mt-1 text-[13.5px] text-slate-600">
                  {authStatusLoading
                    ? 'Conectando con la base de datos de Lumina Velas...'
                    : needsInitialClaim
                      ? 'Crea tu contraseña inicial de administrador (mínimo 8 caracteres) que quedará cifrada de forma segura en PostgreSQL.'
                      : 'Ingresa con tu clave administrativa o con tu cuenta de Google autorizada.'}
                </p>
              </div>

              {authStatusError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900 space-y-2">
                  <p>{authStatusError}</p>
                  <button
                    type="button"
                    onClick={loadAuthStatus}
                    className="inline-flex items-center gap-1.5 font-semibold underline cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reintentar conexión
                  </button>
                </div>
              )}

              <form onSubmit={handlePasscodeAuth} className="space-y-3">
                <label className="block text-[13px] font-semibold text-slate-800">
                  {needsInitialClaim
                    ? 'Nueva contraseña de administrador (mín. 8 caracteres)'
                    : 'Clave administrativa'}
                </label>
                <input
                  type="password"
                  required
                  minLength={needsInitialClaim ? 8 : 1}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={
                    needsInitialClaim
                      ? 'Mínimo 8 caracteres...'
                      : '••••••••'
                  }
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[14px] focus:border-slate-950 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={authLoading || authStatusLoading}
                  className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-slate-950 px-5 text-[14px] font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {(authLoading || authStatusLoading) && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>
                    {needsInitialClaim
                      ? 'Guardar clave y entrar'
                      : 'Ingresar al panel'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-[11.5px] uppercase text-slate-400">
                  o acceso Google
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleAdminLogin}
                className="w-full inline-flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-[13.5px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                Iniciar sesión con Google (Firebase Auth)
              </button>

              {authError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800">
                  {authError}
                </p>
              )}
            </div>
          </div>
        ) : (
          /* Authenticated Admin Workspace */
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-6 py-2.5 overflow-x-auto">
              {(
                [
                  { id: 'orders', label: 'Pedidos y Transacciones' },
                  { id: 'products', label: 'Productos y Precios' },
                  { id: 'settings', label: 'Local y Envíos' },
                ] as { id: AdminTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActionErr(null);
                    setActionMsg(null);
                    setActiveTab(tab.id);
                  }}
                  className={`rounded-lg px-4 py-2 text-[13px] font-semibold whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-slate-950 text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(actionMsg || actionErr) && (
              <div className="px-6 pt-3">
                {actionMsg && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[13px] text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{actionMsg}</span>
                  </div>
                )}
                {actionErr && (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-[13px] text-red-900">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{actionErr}</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6">
              {/* TAB 1: ORDERS & TRANSACTIONS */}
              {activeTab === 'orders' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <input
                      type="text"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      placeholder="Buscar N°, cliente o tel..."
                      className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px]"
                    />
                    <select
                      value={filterPaymentStatus}
                      onChange={(e) => setFilterPaymentStatus(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[13px]"
                    >
                      <option value="">Todos los pagos</option>
                      <option value="PENDING">PENDING</option>
                      <option value="PROCESSING">PROCESSING</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="DECLINED">DECLINED</option>
                      <option value="CANCELLED">CANCELLED</option>
                      <option value="EXPIRED">EXPIRED</option>
                    </select>
                    <select
                      value={filterMethod}
                      onChange={(e) => setFilterMethod(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[13px]"
                    >
                      <option value="">Todos los métodos</option>
                      <option value="direct_bank_transfer">
                        Transferencia / Deuna!
                      </option>
                      <option value="payphone">PayPhone Ecuador</option>
                      <option value="cash_on_delivery">
                        Efectivo al Recibir
                      </option>
                    </select>
                    <input
                      type="date"
                      value={filterDateFrom}
                      onChange={(e) => setFilterDateFrom(e.target.value)}
                      aria-label="Fecha desde"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[13px]"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="date"
                        value={filterDateTo}
                        onChange={(e) => setFilterDateTo(e.target.value)}
                        aria-label="Fecha hasta"
                        className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-[13px]"
                      />
                      <button
                        type="button"
                        onClick={loadOrders}
                        className="inline-flex items-center justify-center rounded-lg bg-slate-950 px-3 text-white hover:bg-slate-800 cursor-pointer"
                        aria-label="Filtrar pedidos"
                      >
                        <Search className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={loadOrders}
                        className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label="Actualizar pedidos"
                        title="Actualizar pedidos"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {dataLoading ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Cargando pedidos...</span>
                    </div>
                  ) : orders.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <p className="text-[14px] font-medium text-slate-700">
                        {searchQ ||
                        filterPaymentStatus ||
                        filterMethod ||
                        filterDateFrom ||
                        filterDateTo
                          ? 'No hay pedidos que coincidan con los filtros seleccionados.'
                          : 'Aún no hay pedidos registrados en esta tienda.'}
                      </p>
                      {!searchQ &&
                        !filterPaymentStatus &&
                        !filterMethod &&
                        !filterDateFrom &&
                        !filterDateTo && (
                          <p className="text-[12.5px] text-slate-500">
                            Los pedidos realizados en la versión publicada se guardan en su propia base de datos separada del modo preview.
                          </p>
                        )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-mono-tabular text-[15px] font-bold text-slate-950">
                                  {ord.orderNumber}
                                </span>
                                <span className="text-[12px] text-slate-500">
                                  {formatEcuadorDateTime(ord.createdAt)}
                                </span>
                                <span
                                  className={`text-[12px] font-bold ${
                                    ord.paymentStatus === 'APPROVED'
                                      ? 'text-emerald-700'
                                      : ord.paymentStatus === 'DECLINED'
                                        ? 'text-red-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  Pago: {ord.paymentStatus}
                                </span>
                              </div>
                              <p className="mt-1 text-[13px] text-slate-700">
                                <strong>{ord.customer.fullName}</strong> ·{' '}
                                {ord.customer.phone} · {ord.customer.email}
                              </p>
                              <p className="text-[12.5px] text-slate-600">
                                {ord.deliveryMode === 'domicilio'
                                  ? `Domicilio: ${ord.address?.streetAddress} (${ord.address?.sector})`
                                  : 'Retiro en local'}
                                {ord.orderNotes ? ` · Nota: ${ord.orderNotes}` : ''}
                              </p>
                            </div>

                            <div className="text-right">
                              <span className="font-mono-tabular text-[17px] font-black text-slate-950 block">
                                {formatCentsUSD(ord.totalCents)}
                              </span>
                              <div className="mt-1.5 flex items-center gap-2 justify-end">
                                <select
                                  value={ord.operationalStatus}
                                  onChange={(e) =>
                                    handleUpdateOrderStatus(
                                      ord.id,
                                      e.target.value as OperationalStatus
                                    )
                                  }
                                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[12px] font-semibold"
                                >
                                  {OP_STATUSES.map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12.5px]">
                            <div>
                              <p className="font-semibold text-slate-700 mb-1">
                                Productos:
                              </p>
                              <ul className="space-y-1 text-slate-600">
                                {ord.items.map((it) => {
                                  const details = formatOrderItemCustomization(it);
                                  return (
                                    <li key={it.id}>
                                      <span className="font-medium text-slate-800">
                                        {it.quantity}x {it.productName}
                                      </span>
                                      {details.length > 0
                                        ? ` (${details.join(' · ')})`
                                        : ''}{' '}
                                      — {formatCentsUSD(it.lineTotalCents)}
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>

                            <div>
                              <p className="font-semibold text-slate-700 mb-1">
                                Transacción e historial:
                              </p>
                              {ord.latestPayment ? (
                                <p className="text-slate-600">
                                  {ord.latestPayment.provider} · Ref:{' '}
                                  <span className="font-mono-tabular font-semibold">
                                    {ord.latestPayment.providerTicketNumber ||
                                      ord.latestPayment.transferReference ||
                                      ord.latestPayment.cashPin ||
                                      'Sin ref'}
                                  </span>
                                  {ord.latestPayment.bankName
                                    ? ` (${ord.latestPayment.bankName})`
                                    : ''}
                                </p>
                              ) : (
                                <p className="text-slate-500">
                                  Sin intento de pago registrado.
                                </p>
                              )}

                              {ord.history[0] && (
                                <p className="mt-1 text-[11.5px] text-slate-500">
                                  Último cambio: {ord.history[0].changedBy} —{' '}
                                  {ord.history[0].reason}
                                </p>
                              )}

                              {/* Bank reconciliation ONLY for pending direct_bank_transfer or cash_on_delivery */}
                              {ord.latestPayment &&
                                (ord.latestPayment.provider ===
                                  'direct_bank_transfer' ||
                                  ord.latestPayment.provider ===
                                    'cash_on_delivery') &&
                                ord.latestPayment.status === 'PENDING' && (
                                  <div className="mt-2 flex gap-2">
                                    <input
                                      type="text"
                                      value={
                                        reconRefs[ord.latestPayment.id] ?? ''
                                      }
                                      onChange={(e) =>
                                        setReconRefs((prev) => ({
                                          ...prev,
                                          [ord.latestPayment!.id]:
                                            e.target.value,
                                        }))
                                      }
                                      placeholder={
                                        ord.latestPayment.provider ===
                                        'cash_on_delivery'
                                          ? 'Recibo / Nota de cobro efectivo'
                                          : 'N° movimiento bancario real'
                                      }
                                      className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-[12px] font-mono-tabular"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleReconcileTransfer(
                                          ord.latestPayment!.id
                                        )
                                      }
                                      className="rounded bg-emerald-700 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                                    >
                                      {ord.latestPayment.provider ===
                                      'cash_on_delivery'
                                        ? 'Confirmar Efectivo'
                                        : 'Conciliar'}
                                    </button>
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: PRODUCTS & PRICES */}
              {activeTab === 'products' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[15px] font-bold text-slate-950">
                      Gestión de Catálogo y Disponibilidad
                    </h3>
                    <button
                      type="button"
                      onClick={loadProducts}
                      className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-600 hover:text-slate-950 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Actualizar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {products.map((prod) => (
                      <div
                        key={prod.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14.5px] font-bold text-slate-950">
                            {prod.name}
                          </span>
                          <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={prod.isAvailable}
                              onChange={(e) => {
                                const val = e.target.checked;
                                setProducts((prev) =>
                                  prev.map((p) =>
                                    p.id === prod.id
                                      ? { ...p, isAvailable: val }
                                      : p
                                  )
                                );
                              }}
                            />
                            <span>
                              {prod.isAvailable ? 'Disponible' : 'Agotado'}
                            </span>
                          </label>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex-1">
                            <label className="text-[11.5px] text-slate-500 block mb-1">
                              Precio (USD)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={
                                priceDrafts[prod.id] ??
                                (prod.priceCents / 100).toFixed(2)
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (/^\d*[.,]?\d{0,2}$/.test(val)) {
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [prod.id]: val,
                                  }));
                                }
                              }}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-[13.5px] font-mono-tabular"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveProduct(prod)}
                            className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Guardar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: STORE & DELIVERY FEES */}
              {activeTab === 'settings' && !store && !dataLoading && (
                <div className="py-12 text-center space-y-3">
                  <p className="text-[14px] text-slate-600">
                    No se pudo cargar la configuración del local.
                  </p>
                  <button
                    type="button"
                    onClick={loadSettings}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-[13px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reintentar
                  </button>
                </div>
              )}
              {activeTab === 'settings' && store && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <form
                    onSubmit={handleSaveStore}
                    className="rounded-xl border border-slate-200 p-5 space-y-4"
                  >
                    <h3 className="text-[15px] font-bold text-slate-950">
                      Datos del Local para Retiro y WhatsApp
                    </h3>
                    <div>
                      <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                        Dirección del establecimiento
                      </label>
                      <input
                        type="text"
                        value={store.storeAddress}
                        onChange={(e) =>
                          setStore({ ...store, storeAddress: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[13.5px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                        Instrucciones de retiro en local
                      </label>
                      <textarea
                        rows={3}
                        value={store.pickupInstructions}
                        onChange={(e) =>
                          setStore({
                            ...store,
                            pickupInstructions: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[13.5px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                        WhatsApp del negocio
                      </label>
                      <input
                        type="text"
                        value={store.whatsappBusinessPhone}
                        onChange={(e) =>
                          setStore({
                            ...store,
                            whatsappBusinessPhone: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[13.5px] font-mono-tabular"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-950 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Guardar Datos del Local
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 p-5 space-y-4">
                    <h3 className="text-[15px] font-bold text-slate-950">
                      Costos de Envío por Sector
                    </h3>
                    <div className="space-y-3">
                      {sectors.map((sec) => (
                        <div
                          key={sec.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[13.5px] font-bold text-slate-900">
                              {sec.sectorName}
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-[12px]">
                              <input
                                type="checkbox"
                                checked={sec.isActive}
                                onChange={(e) => {
                                  const val = e.target.checked;
                                  setSectors((prev) =>
                                    prev.map((s) =>
                                      s.id === sec.id
                                        ? { ...s, isActive: val }
                                        : s
                                    )
                                  );
                                }}
                              />
                              <span>Activo</span>
                            </label>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1">
                              <label className="text-[11px] text-slate-500 block">
                                Tarifa (USD)
                              </label>
                              <input
                                type="number"
                                step="0.25"
                                min="0"
                                value={(sec.feeCents / 100).toFixed(2)}
                                onChange={(e) => {
                                  const fee = Math.round(
                                    Number(e.target.value) * 100
                                  );
                                  if (!Number.isNaN(fee)) {
                                    setSectors((prev) =>
                                      prev.map((s) =>
                                        s.id === sec.id
                                          ? { ...s, feeCents: fee }
                                          : s
                                      )
                                    );
                                  }
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-[13px] font-mono-tabular"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveSector(sec)}
                              className="mt-4 rounded bg-slate-950 px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-5 space-y-4 lg:col-span-2">
                    <h3 className="text-[15px] font-bold text-slate-950">
                      Cuentas Bancarias y Deuna! para Transferencias Directas
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {bankAccounts.map((bank) => (
                        <div
                          key={bank.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[13.5px] font-bold text-slate-950">
                              {bank.bankName}
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-[12px]">
                              <input
                                type="checkbox"
                                checked={bank.isActive}
                                onChange={(e) => {
                                  const val = e.target.checked;
                                  setBankAccounts((prev) =>
                                    prev.map((b) =>
                                      b.id === bank.id
                                        ? { ...b, isActive: val }
                                        : b
                                    )
                                  );
                                }}
                              />
                              <span>Activa</span>
                            </label>
                          </div>

                          <div>
                            <label className="text-[11px] text-slate-500 block">
                              N° de Cuenta o Celular Deuna!
                            </label>
                            <input
                              type="text"
                              value={bank.accountNumber}
                              onChange={(e) => {
                                const v = e.target.value;
                                setBankAccounts((prev) =>
                                  prev.map((b) =>
                                    b.id === bank.id
                                      ? { ...b, accountNumber: v }
                                      : b
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] font-mono-tabular"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] text-slate-500 block">
                              Tipo de cuenta
                            </label>
                            <input
                              type="text"
                              value={bank.accountType}
                              onChange={(e) => {
                                const v = e.target.value;
                                setBankAccounts((prev) =>
                                  prev.map((b) =>
                                    b.id === bank.id
                                      ? { ...b, accountType: v }
                                      : b
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px]"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] text-slate-500 block">
                              Titular
                            </label>
                            <input
                              type="text"
                              value={bank.holderName}
                              onChange={(e) => {
                                const v = e.target.value;
                                setBankAccounts((prev) =>
                                  prev.map((b) =>
                                    b.id === bank.id
                                      ? { ...b, holderName: v }
                                      : b
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px]"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] text-slate-500 block">
                              Cédula / RUC del titular
                            </label>
                            <input
                              type="text"
                              value={bank.holderId}
                              onChange={(e) => {
                                const v = e.target.value;
                                setBankAccounts((prev) =>
                                  prev.map((b) =>
                                    b.id === bank.id ? { ...b, holderId: v } : b
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-mono-tabular"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSaveBankAccount(bank)}
                            className="w-full rounded-lg bg-slate-950 px-3 py-2 text-[12px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Guardar Cuenta
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* PayPhone Cajita de Pagos — Read-only setup helper (no API key UI) */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-3 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-[15px] font-bold text-slate-950">
                          PayPhone Ecuador — Cajita de Pagos (Tarjeta Directa)
                        </h3>
                        <p className="text-[12.5px] text-slate-600">
                          Registra estos datos exactos en tu aplicación WEB dentro de PayPhone Developers y agrega los Secrets{' '}
                          <span className="font-mono-tabular font-semibold">PAYPHONE_TOKEN</span> y{' '}
                          <span className="font-mono-tabular font-semibold">PAYPHONE_STORE_ID</span> en la configuración del servidor.
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2.5 py-1 text-[12px] font-bold ${
                          paymentConfig?.payphoneBoxConfigured ||
                          paymentConfig?.payphoneConfigured
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {paymentConfig?.payphoneBoxConfigured ||
                        paymentConfig?.payphoneConfigured
                          ? 'Credenciales configuradas'
                          : 'Pendiente de configurar Secrets'}
                      </span>
                    </div>

                    {(() => {
                      const rawOrigin =
                        typeof window !== 'undefined' ? window.location.origin : '';
                      const isInternalPreview =
                        /^https?:\/\/ais-(dev|pre)-/i.test(rawOrigin);
                      const publicOrigin = isInternalPreview
                        ? 'https://luminus-velas.vercel.app'
                        : rawOrigin;
                      const callbackUrl = publicOrigin
                        ? `${publicOrigin}/?payphone=box`
                        : '';
                      return (
                        <div className="space-y-3">
                          {isInternalPreview && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
                              Estás viendo una vista previa interna. Los valores de abajo usan tu dominio público real en Vercel para que los registres en PayPhone Developers.
                            </p>
                          )}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
                            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Dominio Web permitido
                              </span>
                              <div className="flex items-center justify-between gap-2">
                                <code className="font-mono-tabular text-[12px] text-slate-900 break-all">
                                  {publicOrigin}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (publicOrigin) {
                                      navigator.clipboard
                                        ?.writeText(publicOrigin)
                                        .then(() =>
                                          setActionMsg('Dominio web copiado al portapapeles.')
                                        )
                                        .catch(() => {});
                                    }
                                  }}
                                  className="shrink-0 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  Copiar
                                </button>
                              </div>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
                              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                URL de Respuesta (Callback)
                              </span>
                              <div className="flex items-center justify-between gap-2">
                                <code className="font-mono-tabular text-[12px] text-slate-900 break-all">
                                  {callbackUrl}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (callbackUrl) {
                                      navigator.clipboard
                                        ?.writeText(callbackUrl)
                                        .then(() =>
                                          setActionMsg('URL de respuesta copiada al portapapeles.')
                                        )
                                        .catch(() => {});
                                    }
                                  }}
                                  className="shrink-0 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  Copiar
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
