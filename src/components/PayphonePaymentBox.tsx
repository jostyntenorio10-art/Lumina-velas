import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Lock, RefreshCw } from 'lucide-react';
import { PayphoneBoxConfigResponse } from '../types';

const PAYPHONE_CSS_URL =
  'https://cdn.payphonetodoesposible.com/box/v1.1/payphone-payment-box.css';
const PAYPHONE_JS_URL =
  'https://cdn.payphonetodoesposible.com/box/v1.1/payphone-payment-box.js';

interface PayphoneButtonBoxInstance {
  render: (containerId: string) => void;
}

type PayphoneButtonBoxConstructor = new (
  options: Record<string, unknown>
) => PayphoneButtonBoxInstance;

declare global {
  interface Window {
    PPaymentButtonBox?: PayphoneButtonBoxConstructor;
  }
}

let sdkLoadPromise: Promise<PayphoneButtonBoxConstructor> | null = null;

function ensurePayphoneSdkLoaded(): Promise<PayphoneButtonBoxConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('PayPhone solo está disponible en el navegador.'));
  }

  if (window.PPaymentButtonBox) {
    return Promise.resolve(window.PPaymentButtonBox);
  }

  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise<PayphoneButtonBoxConstructor>((resolve, reject) => {
    // Load official PayPhone Cajita de Pagos stylesheet once
    if (!document.querySelector(`link[href="${PAYPHONE_CSS_URL}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = PAYPHONE_CSS_URL;
      document.head.appendChild(link);
    }

    const waitForConstructor = (attemptsLeft: number) => {
      if (window.PPaymentButtonBox) {
        resolve(window.PPaymentButtonBox);
        return;
      }
      if (attemptsLeft <= 0) {
        sdkLoadPromise = null;
        reject(
          new Error(
            'No se pudo inicializar la Cajita de Pagos de PayPhone. Verifica tu conexión o el dominio autorizado en PayPhone Developers.'
          )
        );
        return;
      }
      window.setTimeout(() => waitForConstructor(attemptsLeft - 1), 150);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYPHONE_JS_URL}"]`
    );

    if (existingScript) {
      waitForConstructor(40);
      return;
    }

    const script = document.createElement('script');
    script.type = 'module';
    script.src = PAYPHONE_JS_URL;
    script.async = true;
    script.addEventListener('load', () => waitForConstructor(40));
    script.addEventListener('error', () => {
      sdkLoadPromise = null;
      reject(
        new Error(
          'No se pudo descargar el SDK oficial de PayPhone. Intenta nuevamente o usa el enlace de pantalla completa.'
        )
      );
    });
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

interface PayphonePaymentBoxProps {
  config: PayphoneBoxConfigResponse;
  onFallbackRedirect?: () => void;
  fallbackLoading?: boolean;
}

const CONTAINER_ID = 'pp-button';

export const PayphonePaymentBox: React.FC<PayphonePaymentBoxProps> = ({
  config,
  onFallbackRedirect,
  fallbackLoading = false,
}) => {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setErrorMsg(null);

    const mountBox = async () => {
      try {
        const PPaymentButtonBox = await ensurePayphoneSdkLoaded();
        if (cancelled) return;

        const container = document.getElementById(CONTAINER_ID);
        if (!container) {
          throw new Error('Contenedor de pago no disponible.');
        }
        container.replaceChildren();

        const box = new PPaymentButtonBox({
          token: config.token,
          storeId: config.storeId,
          clientTransactionId: config.clientTransactionId,
          amount: config.amount,
          amountWithoutTax: config.amountWithoutTax,
          amountWithTax: config.amountWithTax,
          tax: config.tax,
          service: config.service,
          tip: config.tip,
          currency: config.currency,
          reference: config.reference,
          email: config.email,
          phoneNumber: config.phoneNumber,
          documentId: config.documentId,
          identificationType: config.identificationType,
          timeZone: config.timeZone,
          lang: config.lang,
          defaultMethod: config.defaultMethod,
        });

        box.render(CONTAINER_ID);
        if (!cancelled) {
          setStatus('ready');
        }
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la Cajita de Pagos de PayPhone.'
        );
        setStatus('error');
      }
    };

    mountBox();

    return () => {
      cancelled = true;
      const container = document.getElementById(CONTAINER_ID);
      if (container) {
        container.replaceChildren();
      }
    };
  }, [config, attempt]);

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-950">
          <Lock className="h-3.5 w-3.5 text-emerald-700" />
          <span>Cajita de Pagos PayPhone</span>
        </div>
        <span className="font-mono-tabular text-[11px] text-slate-500">
          Ref: {config.clientTransactionId}
        </span>
      </div>

      {status === 'loading' && (
        <div className="flex flex-col items-center justify-center py-8 text-center text-slate-600 gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-slate-800" />
          <p className="text-[12.5px] font-medium">
            Cargando formulario seguro de tarjeta PayPhone...
          </p>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-[12.5px] text-red-900 space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <p>{errorMsg}</p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAttempt((prev) => prev + 1)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-950 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reintentar</span>
            </button>
            {onFallbackRedirect && (
              <button
                type="button"
                disabled={fallbackLoading}
                onClick={onFallbackRedirect}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {fallbackLoading
                  ? 'Abriendo PayPhone...'
                  : 'Abrir en pantalla completa'}
              </button>
            )}
          </div>
        </div>
      )}

      <div
        id={CONTAINER_ID}
        className={status === 'ready' ? 'min-h-[260px]' : 'hidden'}
      />

      <p className="text-[11px] leading-relaxed text-slate-500">
        Los datos de tu tarjeta se procesan directamente en la bóveda cifrada de
        PayPhone Ecuador y nunca se almacenan en nuestro sitio. Al finalizar, el
        servidor confirma tu pago automáticamente.
      </p>
    </div>
  );
};
