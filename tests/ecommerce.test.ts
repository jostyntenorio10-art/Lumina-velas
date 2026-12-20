import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

// Configure test secrets strictly inside test process memory
process.env['PAYPHONE_TOKEN'] = 'test_payphone_bearer_token_ec';
process.env['PAYPHONE_STORE_ID'] = '00000000-0000-0000-0000-000000000001';
process.env['ADMIN_AUTH_SECRET'] = 'test_admin_secret_lumina_2026';
process.env['APP_URL'] = 'http://127.0.0.1:3000';

import { createApp } from '../server.ts';
import { createPool, db } from '../src/db/index.ts';
import { addresses, customers, orders } from '../src/db/schema.ts';

let server: http.Server;
let baseUrl: string;
let adminToken: string;
let ositoPriceCents = 850;
let cupcakePriceCents = 750;
let activeDeliverySector: {
  sectorName: string;
  feeCents: number;
  freeThresholdCents: number | null;
} = {
  sectorName: 'Centro / Sur',
  feeCents: 175,
  freeThresholdCents: 2000,
};
const createdOrderNumbers: string[] = [];
const originalFetch = globalThis.fetch;

async function createTestOrder(overrides: Record<string, any> = {}) {
  const payload = {
    items: [
      {
        slug: 'vela-frasco-osito-flores',
        quantity: 3,
        candleAroma: 'Vainilla & Canela',
        candleColor: 'Rosa Pastel',
        customLabelRequested: true,
        customLabelText: 'Bautizo Sofía',
        customLabelStyle: 'Vinil en el envase',
      },
      {
        slug: 'vela-cupcake-caramelo',
        quantity: 2,
        candleAroma: 'Café & Caramelo',
        candleColor: 'Original de la Foto',
        customLabelRequested: false,
      },
    ],
    deliveryMode: 'retiro',
    customer: {
      fullName: 'Cliente Prueba Vitest',
      email: 'vitest.cliente@luminavelas.ec',
      phone: '0991234567',
    },
    ...overrides,
  };

  const resp = await originalFetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (resp.ok && data?.order?.orderNumber) {
    createdOrderNumbers.push(data.order.orderNumber);
  }
  return { resp, data };
}

function mockPayphonePrepareAndConfirm(options: {
  orderNumber: string;
  expectedAmountCents: number;
  paymentId?: number;
  confirmResponse?: (body: Record<string, any>) => Record<string, any>;
  onPrepare?: () => void;
}) {
  const paymentId = options.paymentId ?? 991234;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/button/Prepare')) {
      options.onPrepare?.();
      return new Response(
        JSON.stringify({
          paymentId,
          payWithCard: `https://pay.payphonetodoesposible.com/pay/card/${options.orderNumber}`,
          payWithPayPhone: `https://pay.payphonetodoesposible.com/pay/app/${options.orderNumber}`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/api/button/V2/Confirm')) {
      const body = JSON.parse(String(init?.body ?? '{}'));
      const payload = options.confirmResponse
        ? options.confirmResponse(body)
        : {
            statusCode: 3,
            transactionStatus: 'Approved',
            authorizationCode: `AUTH-${options.orderNumber}`,
            transactionId: body.id,
            amount: options.expectedAmountCents,
            clientTransactionId: body.clientTxId,
          };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;
}

describe('Lumina Velas E-Commerce, Personalización & PayPhone Cajita de Pagos (19 Scenarios)', () => {
  beforeAll(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Obtain server-verified Admin Bearer token
    const loginResp = await originalFetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: process.env['ADMIN_AUTH_SECRET'] }),
    });
    const loginData = await loginResp.json();
    expect(loginResp.status).toBe(200);
    adminToken = loginData.token;

    // Fetch authoritative prices and active delivery sectors from PostgreSQL
    const catalogResp = await originalFetch(`${baseUrl}/api/catalog`);
    const catalogData = await catalogResp.json();
    expect(catalogResp.status).toBe(200);
    const osito = catalogData.products.find(
      (p: any) => p.slug === 'vela-frasco-osito-flores'
    );
    const cupcake = catalogData.products.find(
      (p: any) => p.slug === 'vela-cupcake-caramelo'
    );
    expect(osito).toBeTruthy();
    expect(cupcake).toBeTruthy();
    ositoPriceCents = Number(osito.priceCents);
    cupcakePriceCents = Number(cupcake.priceCents);

    if (
      Array.isArray(catalogData.deliverySectors) &&
      catalogData.deliverySectors.length > 0
    ) {
      const sector = catalogData.deliverySectors[0];
      activeDeliverySector = {
        sectorName: sector.sectorName,
        feeCents: Number(sector.feeCents),
        freeThresholdCents:
          sector.freeThresholdCents !== null &&
          sector.freeThresholdCents !== undefined
            ? Number(sector.freeThresholdCents)
            : null,
      };
    }
  });

  beforeEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    if (createdOrderNumbers.length > 0) {
      await db
        .delete(orders)
        .where(inArray(orders.orderNumber, createdOrderNumbers));
    }
    const testCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.email, 'vitest.cliente@luminavelas.ec'));
    const testCustIds = testCustomers.map((c) => c.id);
    if (testCustIds.length > 0) {
      await db
        .delete(addresses)
        .where(inArray(addresses.customerId, testCustIds));
      await db.delete(customers).where(inArray(customers.id, testCustIds));
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await createPool().end();
  });

  it('1. Crear pedido normal: persiste en PostgreSQL con aroma, color y etiqueta personalizada en PENDIENTE DE PAGO / PENDING', async () => {
    const { resp, data } = await createTestOrder();
    expect(resp.status).toBe(201);
    expect(data.order.orderNumber).toMatch(/^LUM-/);
    expect(data.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(data.order.paymentStatus).toBe('PENDING');
    expect(data.order.isPaid).toBe(false);
    expect(data.items[0].candleAroma).toBe('Vainilla & Canela');
    expect(data.items[0].candleColor).toBe('Rosa Pastel');
    expect(data.items[0].customLabelRequested).toBe(true);
    expect(data.items[0].customLabelText).toBe('Bautizo Sofía');
    const expectedSubtotal = 3 * ositoPriceCents + 2 * cupcakePriceCents;
    expect(data.order.subtotalCents).toBe(expectedSubtotal);
    expect(data.order.totalCents).toBe(expectedSubtotal);
  });

  it('2. PayPhone Prepare + V2/Confirm aprobado: marca pedido APPROVED / PAGADO y bloquea conciliación manual en Admin (403)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 3,
        transactionStatus: 'Approved',
        authorizationCode: 'AUTH-PP-7788',
        transactionId: body.id,
        amount: expectedAmountCents,
        clientTransactionId: body.clientTxId,
      }),
    });

    const prepResp = await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_pp_${orderNumber}`,
      }),
    });
    const prepData = await prepResp.json();
    expect(prepResp.status).toBe(200);
    expect(prepData.checkoutUrl).toContain('payphonetodoesposible.com');

    // Admin cannot manually approve a PayPhone payment -> 403
    const manualResp = await originalFetch(
      `${baseUrl}/api/admin/payments/${prepData.paymentId}/reconcile-transfer`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ bankStatementReference: 'FAKE-PP-OVERRIDE' }),
      }
    );
    expect(manualResp.status).toBe(403);

    const txId = Math.floor(Date.now() % 100000000) + 2;
    // Server-to-server V2/Confirm verification marks order APPROVED / PAGADO
    const confirmResp = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: txId,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });
    const receipt = await confirmResp.json();
    expect(confirmResp.status).toBe(200);
    expect(receipt.order.paymentStatus).toBe('APPROVED');
    expect(receipt.order.operationalStatus).toBe('PAGADO');
    expect(receipt.order.isPaid).toBe(true);
    expect(receipt.approvedPayment.providerTicketNumber).toBe('AUTH-PP-7788');
  });

  it('3. PayPhone V2/Confirm rechazado o cancelado mantiene pedido impago y permite reintentar sin duplicar pedido', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 2,
        transactionStatus: 'Canceled',
        message: 'Transacción cancelada por el usuario',
        transactionId: body.id,
        amount: expectedAmountCents,
        clientTransactionId: body.clientTxId,
      }),
    });

    const firstPrep = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_pp_cancel_1_${orderNumber}`,
        }),
      })
    ).json();

    const cancelConfirmResp = await originalFetch(
      `${baseUrl}/api/payments/payphone/confirm`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          id: Math.floor(Date.now() % 100000000) + 3,
          clientTransactionId: firstPrep.clientTransactionId,
        }),
      }
    );
    expect(cancelConfirmResp.status).toBe(200);
    const afterCancel = await cancelConfirmResp.json();
    expect(afterCancel.order.paymentStatus).toBe('CANCELLED');
    expect(afterCancel.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(afterCancel.order.isPaid).toBe(false);

    // Retry payment on the SAME order without duplicating order
    const retryResp = await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_pp_retry_2_${orderNumber}`,
      }),
    });
    const retryData = await retryResp.json();
    expect(retryResp.status).toBe(200);
    expect(retryData.clientTransactionId).not.toBe(firstPrep.clientTransactionId);
  });

  it('4. PayPhone V2/Confirm con monto alterado es rechazado con HTTP 400 sin aprobar el pedido', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 3,
        transactionStatus: 'Approved',
        authorizationCode: 'AUTH-MISMATCH',
        transactionId: body.id,
        amount: expectedAmountCents - 100, // tampered mismatch
        clientTransactionId: body.clientTxId,
      }),
    });

    const prepData = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_pp_mismatch_${orderNumber}`,
        }),
      })
    ).json();

    const confirmResp = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: Math.floor(Date.now() % 100000000) + 4,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });
    expect(confirmResp.status).toBe(400);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.paymentStatus).toBe('PROCESSING');
    expect(receipt.order.isPaid).toBe(false);
  });

  it('5. PayPhone V2/Confirm duplicado es idempotente y no duplica el historial de pagos', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 3,
        transactionStatus: 'Approved',
        authorizationCode: `AUTH-DUP-${orderNumber}`,
        transactionId: body.id,
        amount: expectedAmountCents,
        clientTransactionId: body.clientTxId,
      }),
    });

    const prepData = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_pp_dup_${orderNumber}`,
        }),
      })
    ).json();

    const dupTxId = Math.floor(Date.now() % 100000000) + 5;
    const first = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: dupTxId,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });
    expect(first.status).toBe(200);

    const second = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: dupTxId,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });
    expect(second.status).toBe(200);

    const adminDetail = await (
      await originalFetch(`${baseUrl}/api/admin/orders/${created.order.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(adminDetail.history.length).toBe(2);
    expect(adminDetail.transactionReferences.length).toBe(1);
  });

  it('6. PayPhone sesiones simultáneas reutilizan intento activo y bloquean cobro adicional si ya está pagado (409)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    let prepareCalls = 0;
    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      onPrepare: () => {
        prepareCalls += 1;
      },
    });

    const firstCall = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_sim_1_${orderNumber}`,
        }),
      })
    ).json();

    const secondCall = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_sim_2_${orderNumber}`,
        }),
      })
    ).json();

    expect(prepareCalls).toBe(1);
    expect(secondCall.paymentId).toBe(firstCall.paymentId);
    expect(secondCall.clientTransactionId).toBe(firstCall.clientTransactionId);

    const confirmResp = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: Math.floor(Date.now() % 100000000) + 6,
        clientTransactionId: firstCall.clientTransactionId,
      }),
    });
    const confirmData = await confirmResp.json();
    expect(confirmResp.status).toBe(200);
    expect(confirmData.order.isPaid).toBe(true);

    const postPaidAttempt = await originalFetch(
      `${baseUrl}/api/payments/payphone/session`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_sim_3_${orderNumber}`,
        }),
      }
    );
    expect(postPaidAttempt.status).toBe(409);
  });

  it('7. PayPhone Cajita de Pagos: genera configuración segura (box-config) y confirma por V2/Confirm sin requerir orderNumber', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    // Invalid documentId rejected with 400
    const badDocResp = await originalFetch(
      `${baseUrl}/api/payments/payphone/box-config`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_box_bad_${orderNumber}`,
          documentId: '12',
        }),
      }
    );
    expect(badDocResp.status).toBe(400);

    // Valid cédula returns server-authoritative widget config with no-store
    const boxResp = await originalFetch(
      `${baseUrl}/api/payments/payphone/box-config`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_box_${orderNumber}`,
          documentId: '1723456789',
        }),
      }
    );
    expect(boxResp.status).toBe(200);
    expect(boxResp.headers.get('cache-control')).toContain('no-store');
    const boxConfig = await boxResp.json();
    expect(boxConfig.amount).toBe(expectedAmountCents);
    expect(boxConfig.amountWithoutTax + boxConfig.amountWithTax + boxConfig.tax).toBe(
      expectedAmountCents
    );
    expect(boxConfig.phoneNumber).toBe('+593991234567');
    expect(boxConfig.identificationType).toBe(1);
    expect(boxConfig.defaultMethod).toBe('card');
    expect(boxConfig.lang).toBe('es');
    expect(boxConfig.clientTransactionId).toMatch(/^PP/);

    // Static redirect from Cajita de Pagos sends only ?id=...&clientTransactionId=... (no orderNumber)
    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 3,
        transactionStatus: 'Approved',
        authorizationCode: 'AUTH-BOX-4455',
        transactionId: body.id,
        amount: expectedAmountCents,
        clientTransactionId: body.clientTxId,
      }),
    });

    const confirmResp = await originalFetch(
      `${baseUrl}/api/payments/payphone/confirm`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: Math.floor(Date.now() % 100000000) + 7,
          clientTransactionId: boxConfig.clientTransactionId,
        }),
      }
    );
    expect(confirmResp.status).toBe(200);
    const receipt = await confirmResp.json();
    expect(receipt.order.orderNumber).toBe(orderNumber);
    expect(receipt.order.paymentStatus).toBe('APPROVED');
    expect(receipt.order.operationalStatus).toBe('PAGADO');
    expect(receipt.approvedPayment.providerTicketNumber).toBe('AUTH-BOX-4455');
  });

  it('8. Transferencia directa pendiente (Banco Pichincha): queda PENDING y PENDIENTE DE PAGO hasta conciliación real', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    const trfResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        bankName: 'Banco Pichincha',
        idempotencyKey: `idem_trf_pending_${orderNumber}`,
      }),
    });
    const trfData = await trfResp.json();
    expect(trfResp.status).toBe(201);
    expect(trfData.status).toBe('PENDING');
    expect(trfData.transferReference).toMatch(/^TRF-/);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(receipt.order.isPaid).toBe(false);
  });

  it('9. Transferencia directa confirmada vía conciliación bancaria cambia pedido a APPROVED y PAGADO', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    const trfResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        bankName: 'Banco Guayaquil',
        idempotencyKey: `idem_trf_confirm_${orderNumber}`,
      }),
    });
    const trfData = await trfResp.json();
    expect(trfResp.status).toBe(201);

    const reconResp = await originalFetch(
      `${baseUrl}/api/admin/payments/${trfData.id}/reconcile-transfer`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ bankStatementReference: 'MOV-GYE-982341' }),
      }
    );
    expect(reconResp.status).toBe(200);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.paymentStatus).toBe('APPROVED');
    expect(receipt.order.operationalStatus).toBe('PAGADO');
    expect(receipt.order.isPaid).toBe(true);
    expect(receipt.approvedPayment.transferReference).toBe('MOV-GYE-982341');
  });

  it('10. Intento de manipular precio o estado pagado desde el navegador es ignorado por el servidor', async () => {
    const { resp, data } = await createTestOrder({
      items: [
        {
          slug: 'vela-frasco-osito-flores',
          quantity: 5,
          candleAroma: 'Vainilla & Canela',
          candleColor: 'Marfil Crema',
          customLabelRequested: false,
          unitPrice: 0.01,
          priceCents: 1,
          lineTotalCents: 5,
        },
      ],
      subtotalCents: 5,
      deliveryFeeCents: 0,
      totalCents: 5,
      paymentStatus: 'APPROVED',
      operationalStatus: 'PAGADO',
    });

    expect(resp.status).toBe(201);
    const expectedSubtotal = 5 * ositoPriceCents;
    expect(data.order.subtotalCents).toBe(expectedSubtotal);
    expect(data.order.totalCents).toBe(expectedSubtotal);
    expect(data.order.paymentStatus).toBe('PENDING');
    expect(data.order.operationalStatus).toBe('PENDIENTE DE PAGO');
  });

  it('11. Intentar avanzar un pedido sin pago aprobado a PREPARANDO falla con HTTP 409', async () => {
    const { data: created } = await createTestOrder();
    const orderId = created.order.id;

    const patchResp = await originalFetch(`${baseUrl}/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ operationalStatus: 'PREPARANDO' }),
    });
    expect(patchResp.status).toBe(409);

    const receipt = await (
      await originalFetch(`${baseUrl}/api/orders/${created.order.orderNumber}`)
    ).json();
    expect(receipt.order.operationalStatus).toBe('PENDIENTE DE PAGO');
  });

  it('12. Intentar modificar estado financiero desde el panel administrativo falla con HTTP 403', async () => {
    const { data: created } = await createTestOrder();

    const overrideResp = await originalFetch(
      `${baseUrl}/api/admin/orders/${created.order.id}/status`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          operationalStatus: 'PAGADO',
          paymentStatus: 'APPROVED',
        }),
      }
    );
    expect(overrideResp.status).toBe(403);
  });

  it('13. Retiro en local: costo de envío $0.00 e instrucciones reales de retiro', async () => {
    const { resp, data } = await createTestOrder({ deliveryMode: 'retiro' });
    expect(resp.status).toBe(201);
    expect(data.order.deliveryMode).toBe('retiro');
    expect(data.order.deliveryFeeCents).toBe(0);
    expect(data.address).toBeNull();
    expect(data.storePickup.storeAddress).toBeTruthy();
    expect(data.storePickup.pickupInstructions).toBeTruthy();
  });

  it('14. Entrega a domicilio: calcula costo real del sector y guarda dirección completa', async () => {
    const { resp, data } = await createTestOrder({
      deliveryMode: 'domicilio',
      deliverySector: activeDeliverySector.sectorName,
      address: {
        streetAddress: 'Urdesa Central, Calle 4ta #214 y Las Monjas',
        sector: activeDeliverySector.sectorName,
        referenceNote: 'Portón café junto a farmacia',
        city: 'Guayaquil',
      },
    });
    expect(resp.status).toBe(201);
    expect(data.order.deliveryMode).toBe('domicilio');
    const expectedFee =
      activeDeliverySector.freeThresholdCents !== null &&
      data.order.subtotalCents >= activeDeliverySector.freeThresholdCents
        ? 0
        : activeDeliverySector.feeCents;
    expect(data.order.deliveryFeeCents).toBe(expectedFee);
    expect(data.order.totalCents).toBe(data.order.subtotalCents + expectedFee);
    expect(data.address.streetAddress).toContain('Urdesa Central');
    expect(data.address.sector).toBe(activeDeliverySector.sectorName);
  });

  it('15. Pago aprobado persiste al recargar la página (consulta directa a PostgreSQL)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    mockPayphonePrepareAndConfirm({
      orderNumber,
      expectedAmountCents,
      confirmResponse: (body) => ({
        statusCode: 3,
        transactionStatus: 'Approved',
        authorizationCode: `AUTH-RELOAD-${orderNumber}`,
        transactionId: body.id,
        amount: expectedAmountCents,
        clientTransactionId: body.clientTxId,
      }),
    });

    const prepData = await (
      await originalFetch(`${baseUrl}/api/payments/payphone/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_reload_${orderNumber}`,
        }),
      })
    ).json();

    await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: Math.floor(Date.now() % 100000000) + 15,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });

    const reloadResp = await originalFetch(`${baseUrl}/api/orders/${orderNumber}`);
    const reloaded = await reloadResp.json();
    expect(reloadResp.status).toBe(200);
    expect(reloaded.order.isPaid).toBe(true);
    expect(reloaded.order.paymentStatus).toBe('APPROVED');
    expect(reloaded.order.operationalStatus).toBe('PAGADO');
    expect(reloaded.approvedPayment.providerTicketNumber).toBe(
      `AUTH-RELOAD-${orderNumber}`
    );
  });

  it('16. Cuentas bancarias editables en Admin, Deuna! con comprobante reportado y efectivo contra entrega', async () => {
    const settingsResp = await originalFetch(`${baseUrl}/api/admin/settings`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const settingsData = await settingsResp.json();
    expect(settingsResp.status).toBe(200);
    expect(settingsData.bankAccounts.length).toBeGreaterThanOrEqual(3);

    const deunaAccount = settingsData.bankAccounts.find((b: any) => b.code === 'deuna');
    expect(deunaAccount).toBeTruthy();

    const origNumber = deunaAccount.accountNumber;
    const putResp = await originalFetch(
      `${baseUrl}/api/admin/bank-accounts/${deunaAccount.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ accountNumber: '0989953401' }),
      }
    );
    expect(putResp.status).toBe(200);

    const catalogData = await (await originalFetch(`${baseUrl}/api/catalog`)).json();
    expect(catalogData.paymentConfig.payphoneConfigured).toBe(true);
    expect(
      catalogData.bankAccounts.some(
        (b: any) => b.code === 'deuna' && b.accountNumber === '0989953401'
      )
    ).toBe(true);

    if (origNumber !== '0989953401') {
      await originalFetch(`${baseUrl}/api/admin/bank-accounts/${deunaAccount.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ accountNumber: origNumber }),
      });
    }

    const { data: deunaOrder } = await createTestOrder();
    const trfResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: deunaOrder.order.orderNumber,
        bankName: 'Deuna! (Banco Pichincha)',
        idempotencyKey: `idem_deuna_${deunaOrder.order.orderNumber}`,
        customerTransferRef: 'DEUNA-554433',
      }),
    });
    const trfData = await trfResp.json();
    expect(trfResp.status).toBe(201);
    expect(trfData.status).toBe('PENDING');
    expect(trfData.transferReference).toContain('DEUNA-554433');

    const { data: cashOrder } = await createTestOrder();
    const codResp = await originalFetch(`${baseUrl}/api/payments/cash-on-delivery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: cashOrder.order.orderNumber,
        idempotencyKey: `idem_cod_${cashOrder.order.orderNumber}`,
      }),
    });
    const codData = await codResp.json();
    expect(codResp.status).toBe(201);
    expect(codData.status).toBe('PENDING');
    expect(codData.provider).toBe('cash_on_delivery');
  });

  it('17. Kushki eliminado por completo: catálogo sin campos kushki y rutas antiguas devuelven 404; cancelación de pedido bloquea pagos', async () => {
    const catalogData = await (await originalFetch(`${baseUrl}/api/catalog`)).json();
    expect('kushkiConfigured' in catalogData.paymentConfig).toBe(false);
    expect(catalogData.paymentConfig.supportedMethods).toEqual([
      'payphone',
      'direct_bank_transfer',
      'cash_on_delivery',
    ]);

    const legacySessionResp = await originalFetch(
      `${baseUrl}/api/payments/kushki/session`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: 'LUM-0', idempotencyKey: 'x' }),
      }
    );
    expect(legacySessionResp.status).toBe(404);

    const legacyWebhookResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved' }),
    });
    expect(legacyWebhookResp.status).toBe(404);

    // Switch bank & voucher on direct transfer, then cancel order
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    const firstTrf = await (
      await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          bankName: 'Banco Pichincha',
          idempotencyKey: `idem_switch_1_${orderNumber}`,
        }),
      })
    ).json();

    const secondTrf = await (
      await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          bankName: 'Deuna! (Banco Pichincha)',
          idempotencyKey: `idem_switch_2_${orderNumber}`,
          customerTransferRef: 'COMPROBANTE-998877',
        }),
      })
    ).json();
    expect(secondTrf.id).toBe(firstTrf.id);
    expect(secondTrf.bankName).toBe('Deuna! (Banco Pichincha)');
    expect(secondTrf.transferReference).toContain('COMPROBANTE-998877');

    const cancelResp = await originalFetch(
      `${baseUrl}/api/orders/${orderNumber}/cancel`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Ya no deseo el pedido' }),
      }
    );
    const cancelledReceipt = await cancelResp.json();
    expect(cancelResp.status).toBe(200);
    expect(cancelledReceipt.order.operationalStatus).toBe('CANCELADO');
    expect(cancelledReceipt.order.paymentStatus).toBe('CANCELLED');

    const blockedPayResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        bankName: 'Banco Guayaquil',
        idempotencyKey: `idem_blocked_${orderNumber}`,
      }),
    });
    expect(blockedPayResp.status).toBe(409);
  });

  it('18. Token administrativo determinístico, nueva vela Bautizo Osito Celeste y personalización libre "Otro"', async () => {
    const { signAdminSessionToken, verifyAdminSessionToken } = await import(
      '../src/middleware/auth.ts'
    );
    const prevSecret = process.env['ADMIN_AUTH_SECRET'];
    delete process.env['ADMIN_AUTH_SECRET'];
    try {
      const { commercialSettings } = await import('../src/db/schema.ts');
      const [settings] = await db
        .select({ adminPasswordHash: commercialSettings.adminPasswordHash })
        .from(commercialSettings)
        .limit(1);

      if (settings?.adminPasswordHash) {
        const token = signAdminSessionToken(
          'admin@luminavelas.ec',
          settings.adminPasswordHash
        );
        const verified = await verifyAdminSessionToken(token);
        expect(verified).toEqual({ email: 'admin@luminavelas.ec' });
      }
    } finally {
      if (prevSecret !== undefined) {
        process.env['ADMIN_AUTH_SECRET'] = prevSecret;
      }
    }

    const catalogData = await (await originalFetch(`${baseUrl}/api/catalog`)).json();
    const bautizoCandle = catalogData.products.find(
      (p: any) => p.slug === 'vela-bautizo-osito-celeste'
    );
    expect(bautizoCandle).toBeTruthy();
    expect(bautizoCandle.image).toBe('/assets/aistudio/1797254688918_2f096877.jpg');

    const { resp: customResp, data: customOrder } = await createTestOrder({
      items: [
        {
          slug: 'vela-bautizo-osito-celeste',
          quantity: 5,
          candleAroma: 'Eucalipto & Limón',
          candleColor: 'Azul Marino Perlado',
          customLabelRequested: true,
          customLabelText: 'Milan Herrera Obando',
          customLabelStyle: 'Etiqueta colgante + Vinil',
        },
      ],
    });
    expect(customResp.status).toBe(201);
    expect(customOrder.items[0].candleAroma).toBe('Eucalipto & Limón');
    expect(customOrder.items[0].candleColor).toBe('Azul Marino Perlado');

    const { resp: invalidOtroResp } = await createTestOrder({
      items: [
        {
          slug: 'vela-bautizo-osito-celeste',
          quantity: 5,
          candleAroma: 'Otro',
          candleColor: 'Azul Marino Perlado',
          customLabelRequested: false,
        },
      ],
    });
    expect(invalidOtroResp.status).toBe(400);

    const { resp: shortColorResp } = await createTestOrder({
      items: [
        {
          slug: 'vela-bautizo-osito-celeste',
          quantity: 5,
          candleAroma: 'Lavanda',
          candleColor: 'A',
          customLabelRequested: false,
        },
      ],
    });
    expect(shortColorResp.status).toBe(400);
  });

  it('19. Pedido mínimo de 5 velas y propagación inmediata de cambio de precio Admin a catálogo, cotización, pedido y PayPhone box-config', async () => {
    // Quote works for < 5 candles so customer sees live preview while assembling cart
    const underQuoteResp = await originalFetch(`${baseUrl}/api/orders/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            slug: 'vela-frasco-osito-flores',
            quantity: 3,
            candleAroma: 'Vainilla & Canela',
            candleColor: 'Original de la Foto',
            customLabelRequested: false,
          },
        ],
        deliveryMode: 'retiro',
      }),
    });
    expect(underQuoteResp.status).toBe(200);
    const underQuote = await underQuoteResp.json();
    expect(underQuote.totalQuantity).toBe(3);
    expect(underQuote.minOrderQuantity).toBe(5);
    expect(underQuote.meetsMinimumQuantity).toBe(false);

    // Order creation rejects < 5 candles with 400
    const { resp: underOrderResp, data: underOrderData } = await createTestOrder({
      items: [
        {
          slug: 'vela-frasco-osito-flores',
          quantity: 3,
          candleAroma: 'Vainilla & Canela',
          candleColor: 'Original de la Foto',
          customLabelRequested: false,
        },
      ],
    });
    expect(underOrderResp.status).toBe(400);
    expect(String(underOrderData.error || '').toLowerCase()).toContain('pedido mínimo');

    // Verify admin price edit propagates with no-store catalog header to quote, order, and PayPhone box-config
    const productsResp = await originalFetch(`${baseUrl}/api/admin/products`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(productsResp.status).toBe(200);
    const productsData = await productsResp.json();
    const targetProduct = productsData.products.find(
      (p: any) => p.slug === 'vela-frasco-osito-flores'
    );
    expect(targetProduct).toBeTruthy();
    const originalPriceCents = Number(targetProduct.priceCents);

    try {
      const patchResp = await originalFetch(
        `${baseUrl}/api/admin/products/${targetProduct.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ priceCents: 100 }),
        }
      );
      expect(patchResp.status).toBe(200);

      const catResp = await originalFetch(`${baseUrl}/api/catalog`);
      expect(catResp.status).toBe(200);
      expect(catResp.headers.get('cache-control')).toContain('no-store');
      const catJson = await catResp.json();
      const updatedInCatalog = catJson.products.find(
        (p: any) => p.slug === 'vela-frasco-osito-flores'
      );
      expect(Number(updatedInCatalog.priceCents)).toBe(100);

      const quoteResp = await originalFetch(`${baseUrl}/api/orders/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              slug: 'vela-frasco-osito-flores',
              quantity: 5,
              candleAroma: 'Vainilla & Canela',
              candleColor: 'Original de la Foto',
              customLabelRequested: false,
            },
          ],
          deliveryMode: 'retiro',
        }),
      });
      expect(quoteResp.status).toBe(200);
      const quoteJson = await quoteResp.json();
      expect(quoteJson.subtotalCents).toBe(500);
      expect(quoteJson.totalQuantity).toBe(5);
      expect(quoteJson.meetsMinimumQuantity).toBe(true);

      const { resp: newOrderResp, data: newOrder } = await createTestOrder({
        items: [
          {
            slug: 'vela-frasco-osito-flores',
            quantity: 5,
            candleAroma: 'Vainilla & Canela',
            candleColor: 'Original de la Foto',
            customLabelRequested: false,
          },
        ],
      });
      expect(newOrderResp.status).toBe(201);
      expect(newOrder.order.totalCents).toBe(500);

      const boxResp = await originalFetch(
        `${baseUrl}/api/payments/payphone/box-config`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber: newOrder.order.orderNumber,
            idempotencyKey: `idem_price_sync_${newOrder.order.orderNumber}`,
            documentId: '1723456789',
          }),
        }
      );
      expect(boxResp.status).toBe(200);
      const boxJson = await boxResp.json();
      expect(boxJson.amount).toBe(500);
    } finally {
      await originalFetch(`${baseUrl}/api/admin/products/${targetProduct.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ priceCents: originalPriceCents }),
      });
    }
  });
});
