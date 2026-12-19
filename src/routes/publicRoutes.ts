import { Router } from 'express';
import { asc, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bankAccounts,
  categories,
  commercialSettings,
  deliverySettings,
  orders,
  payments,
  products,
} from '../db/schema.ts';
import { ensureSeeded, hasCandleSchemaColumns } from '../db/seed.ts';
import {
  applyAuthoritativePaymentTransition,
  createKushkiCashInOrder,
  createKushkiTransferInOrder,
  createKushkiWebcheckoutSession,
  getKushkiTransferBanks,
  getPublicPaymentConfig,
  mapKushkiStatusToInternal,
  registerCashOnDelivery,
  registerPendingDirectTransfer,
  syncOrderWithKushkiCheckout,
  verifyKushkiWebhookSignature,
} from '../services/kushkiService.ts';
import {
  confirmPayphoneTransaction,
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
      code: 'KUSHKI_NOT_CONFIGURED',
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
    if (req.query['sync'] === '1') {
      await syncOrderWithKushkiCheckout(orderNumber);
    }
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

publicRoutes.post('/payments/kushki/session', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    if (!orderNumber || !idempotencyKey) {
      res.status(400).json({
        error: 'Se requiere orderNumber e idempotencyKey.',
      });
      return;
    }

    const appUrl =
      process.env['APP_URL']?.trim() ||
      `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;

    const payment = await createKushkiWebcheckoutSession({
      orderNumber,
      idempotencyKey,
      paymentMethods: Array.isArray(req.body?.paymentMethods)
        ? req.body.paymentMethods
        : undefined,
      appUrl,
    });

    res.json({
      paymentId: payment.id,
      status: payment.status,
      kushkiSessionId: payment.kushkiSessionId,
      kushkiCheckoutUrl: payment.kushkiCheckoutUrl,
    });
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/kushki/cash-in', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    const identification = String(req.body?.identification ?? '').trim();
    if (!orderNumber || !idempotencyKey || identification.length < 10) {
      res.status(400).json({
        error: 'Ingresa tu cédula o RUC ecuatoriano válido (10 o 13 dígitos).',
      });
      return;
    }
    const payment = await createKushkiCashInOrder({
      orderNumber,
      idempotencyKey,
      identification,
    });
    res.json(payment);
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.get('/payments/kushki/transfer-banks', async (_req, res) => {
  try {
    const banks = await getKushkiTransferBanks();
    res.json({ banks });
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/kushki/transfer-in', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    const bankId = String(req.body?.bankId ?? '').trim();
    const identification = String(req.body?.identification ?? '').trim();

    if (!orderNumber || !idempotencyKey || !bankId || identification.length < 10) {
      res.status(400).json({
        error:
          'Se requiere orderNumber, idempotencyKey, banco y cédula/RUC ecuatoriano válido.',
      });
      return;
    }

    const appUrl =
      process.env['APP_URL']?.trim() ||
      `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;

    const payment = await createKushkiTransferInOrder({
      orderNumber,
      idempotencyKey,
      bankId,
      identification,
      appUrl,
    });

    res.json(payment);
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

    const appUrl =
      process.env['APP_URL']?.trim() ||
      `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;

    const payment = await createPayphoneSession({
      orderNumber,
      idempotencyKey,
      appUrl,
    });

    res.json({
      paymentId: payment.id,
      status: payment.status,
      clientTransactionId: payment.kushkiSessionId,
      checkoutUrl: payment.kushkiCheckoutUrl,
    });
  } catch (err) {
    handleError(res, err);
  }
});

publicRoutes.post('/payments/payphone/confirm', async (req, res) => {
  try {
    const orderNumber = String(req.body?.orderNumber ?? '').trim();
    const id = Number(req.body?.id);
    const clientTransactionId = String(
      req.body?.clientTransactionId ?? ''
    ).trim();

    if (!orderNumber || !Number.isInteger(id) || id <= 0 || !clientTransactionId) {
      res.status(400).json({
        error: 'Se requiere orderNumber, id numérico de PayPhone y clientTransactionId.',
      });
      return;
    }

    await confirmPayphoneTransaction({
      orderNumber,
      id,
      clientTransactionId,
    });

    const receipt = await getOrderReceiptByNumber(orderNumber);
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

publicRoutes.post('/webhooks/kushki', async (req, res) => {
  try {
    const rawBody =
      (req as unknown as { rawBody?: string }).rawBody ??
      JSON.stringify(req.body ?? {});

    const sigCheck = verifyKushkiWebhookSignature({
      rawBody,
      headers: req.headers,
    });

    if (!sigCheck.valid) {
      res.status(401).json({ error: sigCheck.reason ?? 'Firma inválida.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, any>;
    const sessionId =
      body['webcheckoutId'] ??
      body['sessionId'] ??
      body['checkoutId'] ??
      body['trazabilityCode'] ??
      undefined;
    const ticketNumber =
      body['ticketNumber'] ?? body['transactionReference'] ?? undefined;
    const cashPin = body['pin'] ?? undefined;
    const orderNumber =
      body['metadata']?.['orderNumber'] ?? body['orderNumber'] ?? undefined;
    const rawStatus = String(
      body['status'] ?? body['transactionStatus'] ?? body['event'] ?? ''
    );
    const eventId = String(
      body['eventId'] ??
        body['id'] ??
        req.headers['x-kushki-id'] ??
        `${sessionId || ticketNumber || cashPin || orderNumber}_${rawStatus}`
    );

    if (!rawStatus) {
      res.status(400).json({ error: 'Estado de transacción ausente.' });
      return;
    }

    // Locate payment in DB
    const conditions = [];
    if (sessionId) conditions.push(eq(payments.kushkiSessionId, String(sessionId)));
    if (ticketNumber)
      conditions.push(eq(payments.kushkiTicketNumber, String(ticketNumber)));
    if (cashPin) conditions.push(eq(payments.cashPin, String(cashPin)));

    let paymentRow =
      conditions.length > 0
        ? (
            await db
              .select()
              .from(payments)
              .where(or(...conditions))
              .limit(1)
          )[0]
        : undefined;

    if (!paymentRow && orderNumber) {
      const [orderRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, String(orderNumber)))
        .limit(1);
      if (orderRow) {
        paymentRow = (
          await db
            .select()
            .from(payments)
            .where(eq(payments.orderId, orderRow.id))
            .limit(1)
        )[0];
      }
    }

    if (!paymentRow) {
      res.status(404).json({ error: 'Transacción no asociada a ningún pedido.' });
      return;
    }

    const mappedStatus = mapKushkiStatusToInternal(rawStatus);
    const outcome = await applyAuthoritativePaymentTransition({
      paymentId: paymentRow.id,
      newStatus: mappedStatus,
      referenceCode: String(ticketNumber || sessionId || paymentRow.id),
      webhookEventId: eventId,
      providerStatus: rawStatus,
      verifiedSignature: true,
      failureCode: body['responseCode'] ? String(body['responseCode']) : null,
      failureReason: body['responseText'] ? String(body['responseText']) : null,
      rawPayload: rawBody,
      changedBy: 'kushki_webhook',
    });

    res.status(200).json({
      received: true,
      duplicate: outcome.duplicate,
    });
  } catch (err) {
    handleError(res, err);
  }
});
