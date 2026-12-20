import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bankAccounts,
  categories,
  commercialSettings,
  deliverySettings,
  products,
} from '../db/schema.ts';
import { ensureSeeded, hasCandleSchemaColumns } from '../db/seed.ts';
import {
  getPublicPaymentConfig,
  registerCashOnDelivery,
  registerPendingDirectTransfer,
} from '../services/paymentService.ts';
import {
  confirmPayphoneTransaction,
  createPayphoneBoxSession,
  createPayphoneSession,
} from '../services/payphoneService.ts';
import {
  calculateOrderQuote,
  cancelCustomerOrder,
  createPendingOrder,
  getOrderReceiptByNumber,
  updateCustomerOrderBeforePayment,
} from '../services/orderService.ts';

export const publicRoutes = Router();

function resolveAppUrl(req: {
  protocol: string;
  get: (name: string) => string | undefined;
}): string {
  const isInternalPreview = (url: string) =>
    /^https?:\/\/ais-(dev|pre)-/i.test(url);

  const configured = process.env['APP_URL']?.trim();
  if (
    configured &&
    /^https?:\/\//i.test(configured) &&
    !isInternalPreview(configured)
  ) {
    return configured.replace(/\/+$/, '');
  }
  const vercelProd = process.env['VERCEL_PROJECT_PRODUCTION_URL']?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }
  const vercelUrl = process.env['VERCEL_URL']?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }
  const host = req.get('host')?.trim();
  if (host) {
    const candidate = `${req.protocol}://${host}`.replace(/\/+$/, '');
    if (!isInternalPreview(candidate)) {
      return candidate;
    }
  }
  return 'https://luminus-velas.vercel.app';
}

function handleError(res: any, err: unknown) {
  const msg = err instanceof Error ? err.message : 'Error interno del servidor';
  if (msg.startsWith('VALIDATION:')) {
    return res.status(400).json({ error: msg.slice('VALIDATION:'.length) });
  }
  if (msg.startsWith('NOT_FOUND:')) {
    return res.status(404).json({ error: msg.slice('NOT_FOUND:'.length) });
  }
  if (msg.startsWith('CONFLICT:')) {
    return res.status(409).json({ error: msg.slice('CONFLICT:'.length) });
  }
  if (msg.startsWith('CONFIG_MISSING:')) {
    return res.status(503).json({
      code: 'PAYMENT_NOT_CONFIGURED',
      error: msg.slice('CONFIG_MISSING:'.length),
    });
  }
  if (msg.startsWith('PROVIDER_ERROR:')) {
    return res.status(502).json({
      code: 'PAYMENT_PROVIDER_ERROR',
      error: msg.slice('PROVIDER_ERROR:'.length),
    });
  }
  console.error('Public API error:', err);
  return res.status(500).json({ error: 'Ocurrió un error al procesar la solicitud.' });
}

publicRoutes.get('/catalog', async (_req, res) => {
  try {
    await ensureSeeded();
    const hasCandleCols = await hasCandleSchemaColumns();
    const [allCats, allProds, settingsRows, sectors, banks] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.sortOrder)),
      db
        .select({
          id: products.id,
          slug: products.slug,
          categoryId: products.categoryId,
          kicker: products.kicker,
          name: products.name,
          description: products.description,
          priceCents: products.priceCents,
          image: products.image,
          imageAlt: products.imageAlt,
          requiresEmpanadaFilling: products.requiresEmpanadaFilling,
          hasMorochoOptions: products.hasMorochoOptions,
          isAvailable: products.isAvailable,
          updatedAt: products.updatedAt,
          ...(hasCandleCols
            ? { requiresCandleCustomization: products.requiresCandleCustomization }
            : {}),
        })
        .from(products)
        .orderBy(asc(products.id)),
      db
        .select({
          storeName: commercialSettings.storeName,
          storeAddress: commercialSettings.storeAddress,
          pickupInstructions: commercialSettings.pickupInstructions,
          whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
          taxRatePercent: commercialSettings.taxRatePercent,
        })
        .from(commercialSettings)
        .limit(1),
      db
        .select()
        .from(deliverySettings)
        .where(eq(deliverySettings.isActive, true))
        .orderBy(asc(deliverySettings.id)),
      db
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.isActive, true))
        .orderBy(asc(bankAccounts.id)),
    ]);

    const candleCategorySlugs = new Set(['ositos-recuerdos', 'postres-esculturas']);
    const cats = allCats.filter((c) => candleCategorySlugs.has(c.slug));
    const candleCatIds = new Set(cats.map((c) => c.id));
    const prods = allProds
      .filter((p) => candleCatIds.has(p.categoryId))
      .map((p) => ({
        ...p,
        requiresCandleCustomization:
          (p as { requiresCandleCustomization?: boolean })
            .requiresCandleCustomization ?? true,
      }));

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      categories: cats,
      products: prods,
      store: settingsRows[0] ?? null,
      deliverySectors: sectors,
      bankAccounts: banks,
      paymentConfig: getPublicPaymentConfig(),
    });
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/orders/quote', async (req, res) => {
  try {
    const quote = await calculateOrderQuote({
      items: req.body?.items ?? [],
      deliveryMode: req.body?.deliveryMode,
      deliverySector: req.body?.deliverySector,
    });
    res.json(quote);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/orders', async (req, res) => {
  try {
    const receipt = await createPendingOrder(req.body);
    res.status(201).json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.get('/orders/:orderNumber', async (req, res) => {
  try {
    const orderNumber = req.params.orderNumber;
    const receipt = await getOrderReceiptByNumber(orderNumber);
    if (!receipt) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/orders/:orderNumber/cancel', async (req, res) => {
  try {
    const receipt = await cancelCustomerOrder({
      orderNumber: req.params.orderNumber,
      reason:
        typeof req.body?.reason === 'string' ? req.body.reason : undefined,
    });
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.patch('/orders/:orderNumber', async (req, res) => {
  try {
    const receipt = await updateCustomerOrderBeforePayment({
      orderNumber: req.params.orderNumber,
      orderNotes:
        typeof req.body?.orderNotes === 'string'
          ? req.body.orderNotes
          : undefined,
      customerPhone:
        typeof req.body?.customerPhone === 'string'
          ? req.body.customerPhone
          : undefined,
      deliveryMode: req.body?.deliveryMode,
      deliverySector: req.body?.deliverySector,
      address: req.body?.address,
    });
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/payphone/box-config', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    const documentId = String(req.body?.documentId ?? '').trim();

    if (!orderNumber || !idempotencyKey || !documentId) {
      res.status(400).json({
        error:
          'Se requiere orderNumber, idempotencyKey y cédula/RUC/pasaporte del titular.',
      });
      return;
    }

    const appUrl = resolveAppUrl(req);

    const config = await createPayphoneBoxSession({
      orderNumber,
      idempotencyKey,
      documentId,
      appUrl,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json(config);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/payphone/session', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    if (!orderNumber || !idempotencyKey) {
      res.status(400).json({
        error: 'Se requiere orderNumber e idempotencyKey.',
      });
      return;
    }

    const appUrl = resolveAppUrl(req);

    const payment = await createPayphoneSession({
      orderNumber,
      idempotencyKey,
      appUrl,
    });

    res.json({
      paymentId: payment.id,
      status: payment.status,
      clientTransactionId: payment.providerSessionId,
      checkoutUrl: payment.providerCheckoutUrl,
    });
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/payphone/confirm', async (req, res) => {
  try {
    const rawOrderNumber =
      typeof req.body?.orderNumber === 'string'
        ? req.body.orderNumber.trim()
        : '';
    const id = Number(req.body?.id);
    const clientTransactionId = String(
      req.body?.clientTransactionId ?? ''
    ).trim();

    if (!Number.isInteger(id) || id <= 0 || !clientTransactionId) {
      res.status(400).json({
        error: 'Se requiere id numérico de PayPhone y clientTransactionId.',
      });
      return;
    }

    const outcome = await confirmPayphoneTransaction({
      orderNumber: rawOrderNumber || undefined,
      id,
      clientTransactionId,
    });

    const receipt = await getOrderReceiptByNumber(
      outcome.orderNumber || rawOrderNumber
    );
    res.json(receipt);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/direct-transfer', async (req, res) => {
  try {
    await ensureSeeded();
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const bankName = String(req.body?.bankName ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    const customerTransferRef =
      typeof req.body?.customerTransferRef === 'string'
        ? req.body.customerTransferRef.trim().slice(0, 64)
        : undefined;

    const activeBanks = await db
      .select({ bankName: bankAccounts.bankName, code: bankAccounts.code })
      .from(bankAccounts)
      .where(eq(bankAccounts.isActive, true));
    const allowedBankNames = new Set([
      'Banco Pichincha',
      'Banco Guayaquil',
      'Deuna! (Banco Pichincha)',
      ...activeBanks.map((b) => b.bankName.trim()),
    ]);

    if (!orderNumber || !idempotencyKey || !allowedBankNames.has(bankName)) {
      res.status(400).json({
        error:
          'Selecciona una cuenta bancaria habilitada (Pichincha, Guayaquil o Deuna!) e incluye idempotencyKey.',
      });
      return;
    }

    const payment = await registerPendingDirectTransfer({
      orderNumber,
      bankName,
      idempotencyKey,
      customerTransferRef,
    });

    res.status(201).json(payment);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/cash-on-delivery', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    if (!orderNumber || !idempotencyKey) {
      res.status(400).json({ error: 'Se requiere orderNumber e idempotencyKey.' });
      return;
    }

    const payment = await registerCashOnDelivery({
      orderNumber,
      idempotencyKey,
    });
    res.status(201).json(payment);
  } catch (err) {
    handleError(res, err);
  }
});

