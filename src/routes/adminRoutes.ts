import { Router } from 'express';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  addresses,
  bankAccounts,
  categories,
  commercialSettings,
  customers,
  deliverySettings,
  notificationLogs,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  products,
  transactionReferences,
} from '../db/schema.ts';
import {
  ensureCommercialSettingsRow,
  ensureSeeded,
  hasCandleSchemaColumns,
} from '../db/seed.ts';
import {
  type AuthRequest,
  getAdminAuthStatus,
  hashPasswordScrypt,
  requireAdmin,
  signAdminSessionToken,
  verifyConfiguredAdminSecret,
  verifyPasswordScrypt,
} from '../middleware/auth.ts';
import {
  dispatchOrderNotifications,
  type NotificationEventType,
} from '../services/notificationService.ts';

export const adminRoutes = Router();

const OPERATIONAL_STATUSES = [
  'PENDIENTE DE PAGO',
  'PAGADO',
  'PREPARANDO',
  'LISTO PARA RETIRAR',
  'EN CAMINO',
  'ENTREGADO',
  'CANCELADO',
] as const;

adminRoutes.get('/auth/status', async (_req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const status = await getAdminAuthStatus();
    res.json(status);
  } catch (err) {
    console.error('Admin auth status error:', err);
    res.status(500).json({ error: 'Error al consultar estado administrativo.' });
  }
});

adminRoutes.post('/auth/claim', async (req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const status = await getAdminAuthStatus();
    if (status.hasEnvSecret) {
      res.status(409).json({
        error: 'El acceso administrativo ya está protegido por ADMIN_AUTH_SECRET.',
      });
      return;
    }
    if (status.adminClaimed) {
      res.status(409).json({
        error: 'La contraseña administrativa inicial ya fue configurada.',
      });
      return;
    }

    const password = String(req.body?.password ?? '');
    if (password.length < 8) {
      res.status(400).json({
        error: 'La contraseña administrativa debe tener al menos 8 caracteres.',
      });
      return;
    }

    const passwordHash = hashPasswordScrypt(password);
    const [settings] = await db
      .select({ id: commercialSettings.id })
      .from(commercialSettings)
      .limit(1);
    if (!settings) {
      res.status(500).json({ error: 'Configuración comercial no inicializada.' });
      return;
    }

    await db
      .update(commercialSettings)
      .set({
        adminPasswordHash: passwordHash,
        adminClaimed: true,
        updatedAt: new Date(),
      })
      .where(eq(commercialSettings.id, settings.id));

    const token = signAdminSessionToken('admin@luminavelas.ec', passwordHash);
    res.status(201).json({ token, email: 'admin@luminavelas.ec' });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'No se pudo configurar la clave administrativa.' });
  }
});

adminRoutes.post('/auth/login', async (req, res) => {
  try {
    await ensureCommercialSettingsRow();
    const password = String(req.body?.password ?? '');
    if (!password) {
      res.status(400).json({ error: 'Ingresa tu clave administrativa.' });
      return;
    }

    const status = await getAdminAuthStatus();
    if (status.hasEnvSecret) {
      if (!verifyConfiguredAdminSecret(password)) {
        res.status(401).json({ error: 'Clave administrativa incorrecta.' });
        return;
      }
      const token = signAdminSessionToken('admin@luminavelas.ec');
      res.json({ token, email: 'admin@luminavelas.ec' });
      return;
    }

    if (!status.adminClaimed) {
      res.status(409).json({
        error: 'Primero configura una contraseña inicial de administrador.',
      });
      return;
    }

    const [settings] = await db
      .select({
        adminPasswordHash: commercialSettings.adminPasswordHash,
      })
      .from(commercialSettings)
      .limit(1);
    if (
      !settings?.adminPasswordHash ||
      !verifyPasswordScrypt(password, settings.adminPasswordHash)
    ) {
      res.status(401).json({ error: 'Clave administrativa incorrecta.' });
      return;
    }

    const token = signAdminSessionToken(
      'admin@luminavelas.ec',
      settings.adminPasswordHash
    );
    res.json({ token, email: 'admin@luminavelas.ec' });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Error al iniciar sesión administrativa.' });
  }
});

adminRoutes.get('/auth/me', requireAdmin, (req: AuthRequest, res) => {
  res.json({ admin: req.admin });
});

// Protected order management
adminRoutes.get('/orders', requireAdmin, async (req, res) => {
  try {
    await ensureSeeded().catch((err) => {
      console.error('Non-fatal ensureSeeded error in /admin/orders:', err);
    });
    const hasCandleCols = await hasCandleSchemaColumns();
    const q = String(req.query['q'] ?? '').trim();
    const paymentStatus = String(req.query['paymentStatus'] ?? '').trim();
    const operationalStatus = String(req.query['operationalStatus'] ?? '').trim();
    const paymentMethod = String(req.query['paymentMethod'] ?? '').trim();
    const dateFrom = String(req.query['dateFrom'] ?? '').trim();
    const dateTo = String(req.query['dateTo'] ?? '').trim();

    const conditions = [];
    if (paymentStatus) {
      conditions.push(eq(orders.paymentStatus, paymentStatus));
    }
    if (operationalStatus) {
      conditions.push(eq(orders.operationalStatus, operationalStatus));
    }
    if (dateFrom) {
      const fromDate = new Date(`${dateFrom}T00:00:00.000Z`);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(orders.createdAt, fromDate));
      }
    }
    if (dateTo) {
      const toDate = new Date(`${dateTo}T23:59:59.999Z`);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(orders.createdAt, toDate));
      }
    }

    const orderRows = await db
      .select({
        order: orders,
        customer: customers,
        address: addresses,
      })
      .from(orders)
      .innerJoin(customers, eq(orders.customerId, customers.id))
      .leftJoin(addresses, eq(orders.addressId, addresses.id))
      .where(
        conditions.length > 0
          ? q
            ? and(
                ...conditions,
                or(
                  ilike(orders.orderNumber, `%${q}%`),
                  ilike(customers.fullName, `%${q}%`),
                  ilike(customers.email, `%${q}%`),
                  ilike(customers.phone, `%${q}%`)
                )
              )
            : and(...conditions)
          : q
            ? or(
                ilike(orders.orderNumber, `%${q}%`),
                ilike(customers.fullName, `%${q}%`),
                ilike(customers.email, `%${q}%`),
                ilike(customers.phone, `%${q}%`)
              )
            : undefined
      )
      .orderBy(desc(orders.createdAt))
      .limit(100);

    const enriched = await Promise.all(
      orderRows.map(async (row) => {
        const [rawItems, paymentList, history] = await Promise.all([
          db
            .select({
              id: orderItems.id,
              orderId: orderItems.orderId,
              productId: orderItems.productId,
              productName: orderItems.productName,
              unitPriceCents: orderItems.unitPriceCents,
              quantity: orderItems.quantity,
              lineTotalCents: orderItems.lineTotalCents,
              empanadaFilling: orderItems.empanadaFilling,
              empanadaFinish: orderItems.empanadaFinish,
              morochoTemp: orderItems.morochoTemp,
              morochoRaisins: orderItems.morochoRaisins,
              itemNotes: orderItems.itemNotes,
              ...(hasCandleCols
                ? {
                    candleAroma: orderItems.candleAroma,
                    candleColor: orderItems.candleColor,
                    customLabelRequested: orderItems.customLabelRequested,
                    customLabelText: orderItems.customLabelText,
                    customLabelStyle: orderItems.customLabelStyle,
                  }
                : {}),
            })
            .from(orderItems)
            .where(eq(orderItems.orderId, row.order.id)),
          db
            .select()
            .from(payments)
            .where(eq(payments.orderId, row.order.id))
            .orderBy(desc(payments.createdAt)),
          db
            .select()
            .from(orderStatusHistory)
            .where(eq(orderStatusHistory.orderId, row.order.id))
            .orderBy(desc(orderStatusHistory.createdAt)),
        ]);

        const items = rawItems.map((it) => ({
          ...it,
          candleAroma: (it as { candleAroma?: string | null }).candleAroma ?? null,
          candleColor: (it as { candleColor?: string | null }).candleColor ?? null,
          customLabelRequested:
            (it as { customLabelRequested?: boolean | null })
              .customLabelRequested ?? null,
          customLabelText:
            (it as { customLabelText?: string | null }).customLabelText ?? null,
          customLabelStyle:
            (it as { customLabelStyle?: string | null }).customLabelStyle ?? null,
        }));

        return {
          ...row.order,
          customer: row.customer,
          address: row.address,
          items,
          payments: paymentList,
          latestPayment: paymentList[0] ?? null,
          history,
        };
      })
    );

    const filtered = paymentMethod
      ? enriched.filter(
          (o) =>
            o.latestPayment?.paymentMethod === paymentMethod ||
            o.latestPayment?.provider === paymentMethod
        )
      : enriched;

    res.json({ orders: filtered });
  } catch (err) {
    console.error('Admin orders error:', err);
    res.status(500).json({ error: 'No se pudieron consultar los pedidos.' });
  }
});

adminRoutes.get('/orders/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID de pedido inválido.' });
      return;
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    if (!orderRow) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }

    const hasCandleCols = await hasCandleSchemaColumns();
    const [customer, address, rawItems, paymentList, refs, history, notifications] =
      await Promise.all([
        db
          .select()
          .from(customers)
          .where(eq(customers.id, orderRow.customerId))
          .limit(1),
        orderRow.addressId
          ? db
              .select()
              .from(addresses)
              .where(eq(addresses.id, orderRow.addressId))
              .limit(1)
          : Promise.resolve([]),
        db
          .select({
            id: orderItems.id,
            orderId: orderItems.orderId,
            productId: orderItems.productId,
            productName: orderItems.productName,
            unitPriceCents: orderItems.unitPriceCents,
            quantity: orderItems.quantity,
            lineTotalCents: orderItems.lineTotalCents,
            empanadaFilling: orderItems.empanadaFilling,
            empanadaFinish: orderItems.empanadaFinish,
            morochoTemp: orderItems.morochoTemp,
            morochoRaisins: orderItems.morochoRaisins,
            itemNotes: orderItems.itemNotes,
            ...(hasCandleCols
              ? {
                  candleAroma: orderItems.candleAroma,
                  candleColor: orderItems.candleColor,
                  customLabelRequested: orderItems.customLabelRequested,
                  customLabelText: orderItems.customLabelText,
                  customLabelStyle: orderItems.customLabelStyle,
                }
              : {}),
          })
          .from(orderItems)
          .where(eq(orderItems.orderId, orderRow.id)),
        db
          .select()
          .from(payments)
          .where(eq(payments.orderId, orderRow.id))
          .orderBy(desc(payments.createdAt)),
        db
          .select()
          .from(transactionReferences)
          .where(eq(transactionReferences.orderId, orderRow.id))
          .orderBy(desc(transactionReferences.createdAt)),
        db
          .select()
          .from(orderStatusHistory)
          .where(eq(orderStatusHistory.orderId, orderRow.id))
          .orderBy(desc(orderStatusHistory.createdAt)),
        db
          .select()
          .from(notificationLogs)
          .where(eq(notificationLogs.orderId, orderRow.id))
          .orderBy(desc(notificationLogs.createdAt)),
      ]);

    const items = rawItems.map((it) => ({
      ...it,
      candleAroma: (it as { candleAroma?: string | null }).candleAroma ?? null,
      candleColor: (it as { candleColor?: string | null }).candleColor ?? null,
      customLabelRequested:
        (it as { customLabelRequested?: boolean | null }).customLabelRequested ??
        null,
      customLabelText:
        (it as { customLabelText?: string | null }).customLabelText ?? null,
      customLabelStyle:
        (it as { customLabelStyle?: string | null }).customLabelStyle ?? null,
    }));

    res.json({
      order: orderRow,
      customer: customer[0] ?? null,
      address: address[0] ?? null,
      items,
      payments: paymentList,
      transactionReferences: refs,
      history,
      notifications,
    });
  } catch (err) {
    console.error('Admin order detail error:', err);
    res.status(500).json({ error: 'Error al consultar el detalle del pedido.' });
  }
});

/**
 * Operational order status update ONLY.
 * Strictly forbids approving payments or advancing unpaid orders into fulfillment.
 */
adminRoutes.patch('/orders/:id/status', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.operationalStatus ?? '').trim();
    const reason = String(req.body?.reason ?? '').trim();

    if (req.body?.paymentStatus !== undefined) {
      res.status(403).json({
        error:
          'El administrador no puede modificar el estado financiero del pago manualmente. Solo la confirmación bancaria oficial autoriza un pago.',
      });
      return;
    }

    if (
      !Number.isInteger(id) ||
      !OPERATIONAL_STATUSES.includes(
        nextStatus as (typeof OPERATIONAL_STATUSES)[number]
      )
    ) {
      res.status(400).json({ error: 'Estado operativo inválido.' });
      return;
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }

    const requiresPaid =
      nextStatus !== 'PENDIENTE DE PAGO' && nextStatus !== 'CANCELADO';
    if (requiresPaid && order.paymentStatus !== 'APPROVED') {
      res.status(409).json({
        error:
          'No se puede avanzar un pedido a preparación o entrega sin confirmación bancaria aprobada (paymentStatus = APPROVED).',
      });
      return;
    }

    const [updated] = await db
      .update(orders)
      .set({ operationalStatus: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, id))
      .returning();

    await db.insert(orderStatusHistory).values({
      orderId: id,
      previousOperationalStatus: order.operationalStatus,
      newOperationalStatus: nextStatus,
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: order.paymentStatus,
      changedBy: `admin:${req.admin?.email ?? 'staff'}`,
      reason: reason || `Actualización operativa a ${nextStatus}`,
    });

    const eventMap: Partial<Record<string, NotificationEventType>> = {
      PREPARANDO: 'ORDER_PREPARING',
      'LISTO PARA RETIRAR': 'ORDER_READY_FOR_PICKUP',
      'EN CAMINO': 'ORDER_ON_THE_WAY',
      ENTREGADO: 'ORDER_DELIVERED',
    };
    const eventType = eventMap[nextStatus];
    if (eventType) {
      const hasCandleCols = await hasCandleSchemaColumns();
      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, order.customerId))
        .limit(1);
      const items = await db
        .select({
          quantity: orderItems.quantity,
          productName: orderItems.productName,
          empanadaFilling: orderItems.empanadaFilling,
          ...(hasCandleCols
            ? {
                candleAroma: orderItems.candleAroma,
                candleColor: orderItems.candleColor,
                customLabelRequested: orderItems.customLabelRequested,
                customLabelText: orderItems.customLabelText,
              }
            : {}),
        })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));
      const [settings] = await db.select().from(commercialSettings).limit(1);
      await dispatchOrderNotifications({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType,
        customerName: customer?.fullName ?? 'Cliente',
        customerEmail: customer?.email ?? '',
        customerPhone: customer?.phone ?? '',
        businessWhatsapp: settings?.whatsappBusinessPhone ?? '593989953401',
        totalCents: order.totalCents,
        paymentStatus: order.paymentStatus,
        operationalStatus: nextStatus,
        deliveryMode: order.deliveryMode,
        itemsSummary: items
          .map((i) => {
            const c = i as {
              candleAroma?: string | null;
              candleColor?: string | null;
              customLabelRequested?: boolean | null;
              customLabelText?: string | null;
            };
            const parts = [
              c.candleAroma,
              c.candleColor,
              c.customLabelRequested && c.customLabelText
                ? `Etiqueta: "${c.customLabelText}"`
                : null,
              i.empanadaFilling,
            ].filter(Boolean);
            return `${i.quantity}x ${i.productName}${parts.length ? ` (${parts.join(' · ')})` : ''}`;
          })
          .join(', '),
      });
    }

    res.json({ order: updated });
  } catch (err) {
    console.error('Admin update status error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el estado operativo.' });
  }
});

/**
 * Bank statement reconciliation endpoint ONLY for direct_bank_transfer (Pichincha/Guayaquil).
 * Strictly rejects card or Kushki gateway payments (HTTP 403).
 */
adminRoutes.post(
  '/payments/:paymentId/reconcile-transfer',
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const paymentId = Number(req.params.paymentId);
      const bankStatementRef = String(req.body?.bankStatementReference ?? '').trim();

      if (!Number.isInteger(paymentId)) {
        res.status(400).json({ error: 'ID de pago inválido.' });
        return;
      }

      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      if (!payment) {
        res.status(404).json({ error: 'Pago no encontrado.' });
        return;
      }

      if (
        payment.provider !== 'direct_bank_transfer' &&
        payment.provider !== 'cash_on_delivery'
      ) {
        res.status(403).json({
          error:
            'No se puede aprobar manualmente un pago con tarjeta o pasarela (Kushki / PayPhone). La confirmación debe llegar verificada desde la pasarela.',
        });
        return;
      }

      if (bankStatementRef.length < 5) {
        res.status(400).json({
          error:
            'Ingresa el número de movimiento o comprobante verificado en el estado de cuenta bancario (mínimo 5 caracteres).',
        });
        return;
      }

      if (payment.status === 'APPROVED') {
        res.status(409).json({ error: 'Esta transferencia ya fue conciliada.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [updatedPayment] = await tx
          .update(payments)
          .set({
            status: 'APPROVED',
            transferReference: bankStatementRef,
            paidAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
          .returning();

        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, payment.orderId))
          .limit(1);

        const [updatedOrder] = await tx
          .update(orders)
          .set({
            paymentStatus: 'APPROVED',
            operationalStatus: 'PAGADO',
            updatedAt: new Date(),
          })
          .where(eq(orders.id, payment.orderId))
          .returning();

        await tx.insert(transactionReferences).values({
          paymentId: payment.id,
          orderId: payment.orderId,
          referenceCode: bankStatementRef,
          webhookEventId: `bank_recon_${payment.id}_${bankStatementRef}`,
          providerStatus: 'RECONCILED_BANK_STATEMENT',
          verifiedSignature: true,
          rawPayload: JSON.stringify({
            reconciledBy: req.admin?.email,
            bankStatementReference: bankStatementRef,
          }),
        });

        await tx.insert(orderStatusHistory).values({
          orderId: payment.orderId,
          previousOperationalStatus: order.operationalStatus,
          newOperationalStatus: 'PAGADO',
          previousPaymentStatus: order.paymentStatus,
          newPaymentStatus: 'APPROVED',
          changedBy: `admin_bank_reconciliation:${req.admin?.email ?? 'staff'}`,
          reason: `Conciliación bancaria verificada (${payment.bankName}) Ref: ${bankStatementRef}`,
        });

        return { updatedPayment, updatedOrder };
      });

      res.json(result);
    } catch (err) {
      console.error('Bank reconciliation error:', err);
      res.status(500).json({ error: 'Error al conciliar transferencia.' });
    }
  }
);

// Product & Price management
adminRoutes.get('/products', requireAdmin, async (_req, res) => {
  try {
    await ensureSeeded().catch((err) => {
      console.error('Non-fatal ensureSeeded error in /admin/products:', err);
    });
    const candleCats = await db
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.slug, ['ositos-recuerdos', 'postres-esculturas']));
    const catIds = candleCats.map((c) => c.id);
    const productColumns = {
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      priceCents: products.priceCents,
      isAvailable: products.isAvailable,
    };
    const list =
      catIds.length > 0
        ? await db
            .select(productColumns)
            .from(products)
            .where(inArray(products.categoryId, catIds))
            .orderBy(asc(products.id))
        : await db.select(productColumns).from(products).orderBy(asc(products.id));
    res.json({ products: list });
  } catch (err) {
    console.error('Admin products error:', err);
    res.status(500).json({ error: 'Error al cargar productos.' });
  }
});

adminRoutes.patch('/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID de producto inválido.' });
      return;
    }

    const updates: Partial<typeof products.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (req.body?.priceCents !== undefined) {
      const priceCents = Number(req.body.priceCents);
      if (!Number.isInteger(priceCents) || priceCents <= 0) {
        res.status(400).json({ error: 'Precio inválido.' });
        return;
      }
      updates.priceCents = priceCents;
    }
    if (typeof req.body?.isAvailable === 'boolean') {
      updates.isAvailable = req.body.isAvailable;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.description === 'string' && req.body.description.trim().length >= 5) {
      updates.description = req.body.description.trim();
    }

    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    res.json({ product: updated });
  } catch (err) {
    console.error('Admin update product error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el producto.' });
  }
});

// Commercial & Delivery Settings
adminRoutes.get('/settings', requireAdmin, async (_req, res) => {
  try {
    await ensureCommercialSettingsRow();
    await ensureSeeded().catch((err) => {
      console.error('Non-fatal ensureSeeded error in /admin/settings:', err);
    });
    const [store] = await db
      .select({
        id: commercialSettings.id,
        storeName: commercialSettings.storeName,
        storeAddress: commercialSettings.storeAddress,
        pickupInstructions: commercialSettings.pickupInstructions,
        whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
        taxRatePercent: commercialSettings.taxRatePercent,
      })
      .from(commercialSettings)
      .limit(1);
    const sectors = await db
      .select()
      .from(deliverySettings)
      .orderBy(asc(deliverySettings.id));
    const banks = await db
      .select()
      .from(bankAccounts)
      .orderBy(asc(bankAccounts.id));
    res.json({ store, sectors, bankAccounts: banks });
  } catch (err) {
    console.error('Admin settings error:', err);
    res.status(500).json({ error: 'Error al consultar configuración.' });
  }
});

adminRoutes.put('/bank-accounts/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID de cuenta bancaria inválido.' });
      return;
    }

    const updates: Partial<typeof bankAccounts.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof req.body?.accountNumber === 'string' && req.body.accountNumber.trim()) {
      updates.accountNumber = req.body.accountNumber.trim();
    }
    if (typeof req.body?.accountType === 'string' && req.body.accountType.trim()) {
      updates.accountType = req.body.accountType.trim();
    }
    if (typeof req.body?.holderName === 'string' && req.body.holderName.trim()) {
      updates.holderName = req.body.holderName.trim();
    }
    if (typeof req.body?.holderId === 'string' && req.body.holderId.trim()) {
      updates.holderId = req.body.holderId.trim();
    }
    if (typeof req.body?.channelLabel === 'string' && req.body.channelLabel.trim()) {
      updates.channelLabel = req.body.channelLabel.trim();
    }
    if (typeof req.body?.instructions === 'string' && req.body.instructions.trim()) {
      updates.instructions = req.body.instructions.trim();
    }
    if (typeof req.body?.isActive === 'boolean') {
      updates.isActive = req.body.isActive;
    }

    const [updated] = await db
      .update(bankAccounts)
      .set(updates)
      .where(eq(bankAccounts.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Cuenta bancaria no encontrada.' });
      return;
    }
    res.json({ bankAccount: updated });
  } catch (err) {
    console.error('Admin update bank account error:', err);
    res.status(500).json({ error: 'No se pudo actualizar la cuenta bancaria.' });
  }
});

adminRoutes.put('/settings', requireAdmin, async (req, res) => {
  try {
    const [current] = await db.select().from(commercialSettings).limit(1);
    if (!current) {
      res.status(500).json({ error: 'Configuración comercial no encontrada.' });
      return;
    }

    const [updated] = await db
      .update(commercialSettings)
      .set({
        storeName:
          typeof req.body?.storeName === 'string' && req.body.storeName.trim()
            ? req.body.storeName.trim()
            : current.storeName,
        storeAddress:
          typeof req.body?.storeAddress === 'string' &&
          req.body.storeAddress.trim()
            ? req.body.storeAddress.trim()
            : current.storeAddress,
        pickupInstructions:
          typeof req.body?.pickupInstructions === 'string' &&
          req.body.pickupInstructions.trim()
            ? req.body.pickupInstructions.trim()
            : current.pickupInstructions,
        whatsappBusinessPhone:
          typeof req.body?.whatsappBusinessPhone === 'string' &&
          req.body.whatsappBusinessPhone.trim()
            ? req.body.whatsappBusinessPhone.trim()
            : current.whatsappBusinessPhone,
        updatedAt: new Date(),
      })
      .where(eq(commercialSettings.id, current.id))
      .returning({
        id: commercialSettings.id,
        storeName: commercialSettings.storeName,
        storeAddress: commercialSettings.storeAddress,
        pickupInstructions: commercialSettings.pickupInstructions,
        whatsappBusinessPhone: commercialSettings.whatsappBusinessPhone,
        taxRatePercent: commercialSettings.taxRatePercent,
      });

    res.json({ store: updated });
  } catch (err) {
    console.error('Admin save settings error:', err);
    res.status(500).json({ error: 'No se pudo guardar la configuración.' });
  }
});

adminRoutes.put('/delivery/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID de sector inválido.' });
      return;
    }

    const updates: Partial<typeof deliverySettings.$inferInsert> = {};
    if (req.body?.feeCents !== undefined) {
      const fee = Number(req.body.feeCents);
      if (!Number.isInteger(fee) || fee < 0) {
        res.status(400).json({ error: 'Costo de envío inválido.' });
        return;
      }
      updates.feeCents = fee;
    }
    if (req.body?.freeThresholdCents !== undefined) {
      const t =
        req.body.freeThresholdCents === null
          ? null
          : Number(req.body.freeThresholdCents);
      if (t !== null && (!Number.isInteger(t) || t < 0)) {
        res.status(400).json({ error: 'Umbral de envío gratis inválido.' });
        return;
      }
      updates.freeThresholdCents = t;
    }
    if (typeof req.body?.isActive === 'boolean') {
      updates.isActive = req.body.isActive;
    }

    const [updated] = await db
      .update(deliverySettings)
      .set(updates)
      .where(eq(deliverySettings.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Sector no encontrado.' });
      return;
    }
    res.json({ sector: updated });
  } catch (err) {
    console.error('Admin update delivery error:', err);
    res.status(500).json({ error: 'No se pudo actualizar la tarifa de entrega.' });
  }
});
