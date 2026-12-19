import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

// Configure test secrets strictly inside test process memory
process.env['KUSHKI_ENVIRONMENT'] = 'sandbox';
process.env['KUSHKI_PUBLIC_KEY'] = 'test_public_key_ecuador';
process.env['KUSHKI_PRIVATE_KEY'] = 'test_private_key_ecuador';
process.env['WEBHOOK_SECRET'] = 'test_kushki_webhook_hmac_secret_2026';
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

function signKushkiWebhook(rawBody: string, eventId: string): Record<string, string> {
  const secret = process.env['WEBHOOK_SECRET']!;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(rawBody + eventId)
    .digest('hex');
  return {
    'Content-Type': 'application/json',
    'X-Kushki-Id': eventId,
    'X-Kushki-Signature': sig,
  };
}

async function createTestOrder(overrides: Record<string, any> = {}) {
  const payload = {
    items: [
      {
        slug: 'vela-frasco-osito-flores',
        quantity: 1,
        candleAroma: 'Vainilla & Canela',
        candleColor: 'Rosa Pastel',
        customLabelRequested: true,
        customLabelText: 'Bautizo Sofía',
        customLabelStyle: 'Vinil en el envase',
      },
      {
        slug: 'vela-cupcake-caramelo',
        quantity: 1,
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

describe('Lumina Velas E-Commerce, Candle Customization & Real Payment Integration (20 Scenarios)', () => {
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

    // Fetch current authoritative prices and active delivery sectors from PostgreSQL
    const catalogResp = await originalFetch(`${baseUrl}/api/catalog`);
    const catalogData = await catalogResp.json();
    expect(catalogResp.status).toBe(200);
    const osito = catalogData.products.find((p: any) => p.slug === 'vela-frasco-osito-flores');
    const cupcake = catalogData.products.find((p: any) => p.slug === 'vela-cupcake-caramelo');
    expect(osito).toBeTruthy();
    expect(cupcake).toBeTruthy();
    ositoPriceCents = Number(osito.priceCents);
    cupcakePriceCents = Number(cupcake.priceCents);

    if (Array.isArray(catalogData.deliverySectors) && catalogData.deliverySectors.length > 0) {
      const sector = catalogData.deliverySectors[0];
      activeDeliverySector = {
        sectorName: sector.sectorName,
        feeCents: Number(sector.feeCents),
        freeThresholdCents:
          sector.freeThresholdCents !== null && sector.freeThresholdCents !== undefined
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
    const expectedSubtotal = ositoPriceCents + cupcakePriceCents;
    expect(data.order.subtotalCents).toBe(expectedSubtotal);
    expect(data.order.totalCents).toBe(expectedSubtotal);
  });

  it('2. Pago aprobado con tarjeta Kushki Sandbox (5451951574925480) vía webhook HMAC cambia pedido a APPROVED / PAGADO', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    // Mock only external Kushki UAT API call; local HTTP uses originalFetch
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_ok_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const sessionResp = await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_ok_${orderNumber}`,
      }),
    });
    const sessionData = await sessionResp.json();
    expect(sessionResp.status).toBe(200);
    expect(sessionData.kushkiSessionId).toBe(`wc_ok_${orderNumber}`);

    const webhookBody = JSON.stringify({
      eventId: `evt_approved_${orderNumber}`,
      webcheckoutId: `wc_ok_${orderNumber}`,
      ticketNumber: 'TKT-5451951574925480',
      status: 'approvedTransaction',
      responseCode: '000',
      responseText: 'Transacción aprobada (Tarjeta prueba 5451951574925480)',
      metadata: { orderNumber },
    });

    const whResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(webhookBody, `evt_approved_${orderNumber}`),
      body: webhookBody,
    });
    expect(whResp.status).toBe(200);

    const receiptResp = await originalFetch(`${baseUrl}/api/orders/${orderNumber}`);
    const receipt = await receiptResp.json();
    expect(receipt.order.paymentStatus).toBe('APPROVED');
    expect(receipt.order.operationalStatus).toBe('PAGADO');
    expect(receipt.order.isPaid).toBe(true);
    expect(receipt.approvedPayment.kushkiTicketNumber).toBe('TKT-5451951574925480');
  });

  it('3. Pago rechazado con tarjeta bloqueada (4349001386781322 / 023) mantiene pedido impago y permite reintentar sin duplicar pedido', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    let sessionCallCount = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        sessionCallCount += 1;
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_rej_${sessionCallCount}_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/retry/${sessionCallCount}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_rej_1_${orderNumber}`,
      }),
    });

    const declinedBody = JSON.stringify({
      eventId: `evt_declined_023_${orderNumber}`,
      webcheckoutId: `wc_rej_1_${orderNumber}`,
      ticketNumber: 'TKT-4349001386781322',
      status: 'declinedTransaction',
      responseCode: '023',
      metadata: { orderNumber },
    });

    const whResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(declinedBody, `evt_declined_023_${orderNumber}`),
      body: declinedBody,
    });
    expect(whResp.status).toBe(200);

    const receiptAfterDecline = await (
      await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)
    ).json();
    expect(receiptAfterDecline.order.paymentStatus).toBe('DECLINED');
    expect(receiptAfterDecline.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(receiptAfterDecline.order.isPaid).toBe(false);
    expect(receiptAfterDecline.latestPayment.failureReason).toContain('bloqueada');

    // Retry payment on the SAME order without duplicating order
    const retryResp = await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_rej_retry_${orderNumber}`,
      }),
    });
    const retryData = await retryResp.json();
    expect(retryResp.status).toBe(200);
    expect(retryData.kushkiSessionId).toBe(`wc_rej_2_${orderNumber}`);
  });

  it('4. Fondos insuficientes (4349001210846432 / código 021): registra rechazo claro y deja orden pendiente', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_021_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_021_${orderNumber}`,
      }),
    });

    const body = JSON.stringify({
      eventId: `evt_021_${orderNumber}`,
      webcheckoutId: `wc_021_${orderNumber}`,
      ticketNumber: 'TKT-4349001210846432',
      status: 'declinedTransaction',
      responseCode: '021',
      metadata: { orderNumber },
    });

    const whResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(body, `evt_021_${orderNumber}`),
      body,
    });
    expect(whResp.status).toBe(200);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.paymentStatus).toBe('DECLINED');
    expect(receipt.order.isPaid).toBe(false);
    expect(receipt.latestPayment.failureReason.toLowerCase()).toContain('fondos insuficientes');
  });

  it('5. Transferencia directa pendiente (Banco Pichincha): queda PENDING y PENDIENTE DE PAGO hasta conciliación real', async () => {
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

  it('6. Transferencia directa confirmada vía conciliación bancaria cambia pedido a APPROVED y PAGADO', async () => {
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

  it('7. Pago pendiente en efectivo (Kushki Cash In): genera PIN y mantiene orden pendiente hasta webhook', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/cash/v1/tokens')) {
        return new Response(JSON.stringify({ token: `cash_tok_${orderNumber}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/cash/v1/init')) {
        return new Response(
          JSON.stringify({
            pin: '8844229911',
            ticketNumber: `CASH-${orderNumber}`,
            approvedUrl: 'https://uat.kushkipagos.com/cash/voucher',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const cashResp = await originalFetch(`${baseUrl}/api/payments/kushki/cash-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_cash_${orderNumber}`,
        identification: '0928475103',
      }),
    });
    const cashData = await cashResp.json();
    expect(cashResp.status).toBe(200);
    expect(cashData.status).toBe('PENDING');
    expect(cashData.cashPin).toBe('8844229911');

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(receipt.order.isPaid).toBe(false);
  });

  it('8. Pago cancelado por webhook marca CANCELLED y mantiene orden impaga', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_can_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_can_${orderNumber}`,
      }),
    });

    const cancelBody = JSON.stringify({
      eventId: `evt_cancel_${orderNumber}`,
      webcheckoutId: `wc_can_${orderNumber}`,
      status: 'cancelled',
      metadata: { orderNumber },
    });

    const whResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(cancelBody, `evt_cancel_${orderNumber}`),
      body: cancelBody,
    });
    expect(whResp.status).toBe(200);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.paymentStatus).toBe('CANCELLED');
    expect(receipt.order.operationalStatus).toBe('PENDIENTE DE PAGO');
    expect(receipt.order.isPaid).toBe(false);
  });

  it('9. Webhook duplicado: segunda entrega del mismo eventId es idempotente y no duplica efectos', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_dup_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_dup_${orderNumber}`,
      }),
    });

    const body = JSON.stringify({
      eventId: `evt_dup_same_${orderNumber}`,
      webcheckoutId: `wc_dup_${orderNumber}`,
      ticketNumber: `TKT-DUP-${orderNumber}`,
      status: 'approvedTransaction',
      metadata: { orderNumber },
    });
    const headers = signKushkiWebhook(body, `evt_dup_same_${orderNumber}`);

    const first = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers,
      body,
    });
    const firstJson = await first.json();
    expect(first.status).toBe(200);
    expect(firstJson.duplicate).toBe(false);

    const second = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers,
      body,
    });
    const secondJson = await second.json();
    expect(second.status).toBe(200);
    expect(secondJson.duplicate).toBe(true);

    // Check DB history only recorded 1 payment approval transition (plus 1 creation row = 2 rows total)
    const adminDetail = await (
      await originalFetch(`${baseUrl}/api/admin/orders/${created.order.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(adminDetail.history.length).toBe(2);
    expect(adminDetail.transactionReferences.length).toBe(1);
  });

  it('10. Webhook con firma HMAC inválida o ausente es rechazado con HTTP 401 sin alterar la BD', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    const forgedBody = JSON.stringify({
      eventId: `evt_forged_${orderNumber}`,
      status: 'approvedTransaction',
      metadata: { orderNumber },
    });

    const badSigResp = await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Kushki-Id': `evt_forged_${orderNumber}`,
        'X-Kushki-Signature': 'deadbeef00001111222233334444555566667777',
      },
      body: forgedBody,
    });
    expect(badSigResp.status).toBe(401);

    const receipt = await (await originalFetch(`${baseUrl}/api/orders/${orderNumber}`)).json();
    expect(receipt.order.paymentStatus).toBe('PENDING');
    expect(receipt.order.isPaid).toBe(false);
  });

  it('11. Intento de manipular precio o estado pagado desde el navegador es ignorado por el servidor', async () => {
    const { resp, data } = await createTestOrder({
      items: [
        {
          slug: 'vela-frasco-osito-flores',
          quantity: 2,
          candleAroma: 'Vainilla & Canela',
          candleColor: 'Marfil Crema',
          customLabelRequested: false,
          unitPrice: 0.01,
          priceCents: 1,
          lineTotalCents: 2,
        },
      ],
      subtotalCents: 2,
      deliveryFeeCents: 0,
      totalCents: 2,
      paymentStatus: 'APPROVED',
      operationalStatus: 'PAGADO',
    });

    expect(resp.status).toBe(201);
    // Real server price: 2 x live catalog priceCents, ignoring forged client prices/status
    const expectedTamperResistantSubtotal = 2 * ositoPriceCents;
    expect(data.order.subtotalCents).toBe(expectedTamperResistantSubtotal);
    expect(data.order.totalCents).toBe(expectedTamperResistantSubtotal);
    expect(data.order.paymentStatus).toBe('PENDING');
    expect(data.order.operationalStatus).toBe('PENDIENTE DE PAGO');
  });

  it('12. Intentar avanzar un pedido sin pago aprobado a PREPARANDO falla con HTTP 409', async () => {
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

  it('13. Intentar modificar estado financiero desde el panel administrativo falla con HTTP 403', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    // 13a. Admin attempts to override paymentStatus via status PATCH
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

    // 13b. Admin attempts to manually reconcile a Kushki card/webcheckout payment
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_adm_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const sessionData = await (
      await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_adm_${orderNumber}`,
        }),
      })
    ).json();

    const manualReconResp = await originalFetch(
      `${baseUrl}/api/admin/payments/${sessionData.paymentId}/reconcile-transfer`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ bankStatementReference: 'FAKE-ADMIN-OVERRIDE' }),
      }
    );
    expect(manualReconResp.status).toBe(403);
  });

  it('14. Retiro en local: costo de envío $0.00 e instrucciones reales de retiro', async () => {
    const { resp, data } = await createTestOrder({ deliveryMode: 'retiro' });
    expect(resp.status).toBe(201);
    expect(data.order.deliveryMode).toBe('retiro');
    expect(data.order.deliveryFeeCents).toBe(0);
    expect(data.address).toBeNull();
    expect(data.storePickup.storeAddress).toBeTruthy();
    expect(data.storePickup.pickupInstructions).toBeTruthy();
  });

  it('15. Entrega a domicilio: calcula costo real del sector y guarda dirección completa', async () => {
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

  it('16. Pago aprobado persiste al recargar la página (consulta directa a PostgreSQL)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_reload_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_reload_${orderNumber}`,
      }),
    });

    const whBody = JSON.stringify({
      eventId: `evt_reload_${orderNumber}`,
      webcheckoutId: `wc_reload_${orderNumber}`,
      ticketNumber: `TKT-RELOAD-${orderNumber}`,
      status: 'approvedTransaction',
      metadata: { orderNumber },
    });

    await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(whBody, `evt_reload_${orderNumber}`),
      body: whBody,
    });

    // Simulate page reload fetching GET /api/orders/:orderNumber
    const reloadResp = await originalFetch(`${baseUrl}/api/orders/${orderNumber}`);
    const reloaded = await reloadResp.json();
    expect(reloadResp.status).toBe(200);
    expect(reloaded.order.isPaid).toBe(true);
    expect(reloaded.order.paymentStatus).toBe('APPROVED');
    expect(reloaded.order.operationalStatus).toBe('PAGADO');
    expect(reloaded.approvedPayment.kushkiTicketNumber).toBe(`TKT-RELOAD-${orderNumber}`);
  });

  it('17. Intentar crear dos cobros simultáneos para el mismo pedido reutiliza sesión activa o bloquea si ya está pagado (409)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    let kushkiCallCount = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api-uat.kushkipagos.com/smartlink/v1/webcheckout')) {
        kushkiCallCount += 1;
        return new Response(
          JSON.stringify({
            webcheckoutId: `wc_sim_${kushkiCallCount}_${orderNumber}`,
            webcheckoutUrl: `https://uat-checkout.kushkipagos.com/pay/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const firstCall = await (
      await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_sim_1_${orderNumber}`,
        }),
      })
    ).json();

    // Second simultaneous attempt with a different idempotencyKey while first is PROCESSING
    const secondCall = await (
      await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          idempotencyKey: `idem_sim_2_${orderNumber}`,
        }),
      })
    ).json();

    expect(kushkiCallCount).toBe(1);
    expect(secondCall.paymentId).toBe(firstCall.paymentId);
    expect(secondCall.kushkiSessionId).toBe(firstCall.kushkiSessionId);

    // Approve order via webhook, then try creating another charge -> HTTP 409 Conflict
    const whBody = JSON.stringify({
      eventId: `evt_sim_${orderNumber}`,
      webcheckoutId: firstCall.kushkiSessionId,
      ticketNumber: `TKT-SIM-${orderNumber}`,
      status: 'approvedTransaction',
      metadata: { orderNumber },
    });
    await originalFetch(`${baseUrl}/api/webhooks/kushki`, {
      method: 'POST',
      headers: signKushkiWebhook(whBody, `evt_sim_${orderNumber}`),
      body: whBody,
    });

    const postPaidAttempt = await originalFetch(`${baseUrl}/api/payments/kushki/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        idempotencyKey: `idem_sim_3_${orderNumber}`,
      }),
    });
    expect(postPaidAttempt.status).toBe(409);
  });

  it('18. PayPhone Ecuador: Prepare y verificación servidor-a-servidor V2/Confirm aprueban pago y bloquean aprobación manual en Admin (403)', async () => {
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;
    const expectedAmountCents = created.order.totalCents;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/button/Prepare')) {
        return new Response(
          JSON.stringify({
            paymentId: 991234,
            payWithCard: `https://pay.payphonetodoesposible.com/pay/card/${orderNumber}`,
            payWithPayPhone: `https://pay.payphonetodoesposible.com/pay/app/${orderNumber}`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/button/V2/Confirm')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({
            statusCode: 3,
            transactionStatus: 'Approved',
            authorizationCode: 'AUTH-PP-7788',
            transactionId: body.id,
            amount: expectedAmountCents,
            clientTransactionId: body.clientTxId,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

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

    // Server-to-server V2/Confirm verification marks order APPROVED / PAGADO
    const confirmResp = await originalFetch(`${baseUrl}/api/payments/payphone/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        id: 991234,
        clientTransactionId: prepData.clientTransactionId,
      }),
    });
    const receipt = await confirmResp.json();
    expect(confirmResp.status).toBe(200);
    expect(receipt.order.paymentStatus).toBe('APPROVED');
    expect(receipt.order.operationalStatus).toBe('PAGADO');
    expect(receipt.approvedPayment.kushkiTicketNumber).toBe('AUTH-PP-7788');
  });

  it('19. Cuentas bancarias editables en Admin, Deuna! con comprobante reportado (sigue PENDING) y efectivo contra entrega', async () => {
    const settingsResp = await originalFetch(`${baseUrl}/api/admin/settings`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const settingsData = await settingsResp.json();
    expect(settingsResp.status).toBe(200);
    expect(settingsData.bankAccounts.length).toBeGreaterThanOrEqual(3);

    const deunaAccount = settingsData.bankAccounts.find((b: any) => b.code === 'deuna');
    expect(deunaAccount).toBeTruthy();

    // Update Deuna account via Admin and verify catalog reflects update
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

    // Restore original if changed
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

    // Deuna transfer with customer voucher stays PENDING until bank reconciliation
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

    // Cash on delivery registers PENDING without marking paid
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

  it('20. Kushki deshabilitado en catálogo público, actualización de banco/comprobante en transferencia directa y cancelación de pedido por el cliente', async () => {
    const catalogData = await (await originalFetch(`${baseUrl}/api/catalog`)).json();
    expect(catalogData.paymentConfig.kushkiConfigured).toBe(false);
    expect(catalogData.paymentConfig.supportedMethods).not.toContain('kushki_webcheckout');

    // Create order, register Pichincha without voucher, then switch to Deuna! with voucher
    const { data: created } = await createTestOrder();
    const orderNumber = created.order.orderNumber;

    const firstTrfResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        bankName: 'Banco Pichincha',
        idempotencyKey: `idem_switch_1_${orderNumber}`,
      }),
    });
    const firstTrf = await firstTrfResp.json();
    expect(firstTrfResp.status).toBe(201);
    expect(firstTrf.bankName).toBe('Banco Pichincha');

    const secondTrfResp = await originalFetch(`${baseUrl}/api/payments/direct-transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        bankName: 'Deuna! (Banco Pichincha)',
        idempotencyKey: `idem_switch_2_${orderNumber}`,
        customerTransferRef: 'COMPROBANTE-998877',
      }),
    });
    const secondTrf = await secondTrfResp.json();
    expect(secondTrfResp.status).toBe(201);
    expect(secondTrf.id).toBe(firstTrf.id);
    expect(secondTrf.bankName).toBe('Deuna! (Banco Pichincha)');
    expect(secondTrf.transferReference).toContain('COMPROBANTE-998877');

    // Customer cancels the pending order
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

    // Cannot register a payment on a cancelled order (409)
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

  it('21. Token administrativo sin ADMIN_AUTH_SECRET es determinístico entre instancias de servidor', async () => {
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
  });

  it('22. Nueva vela Bautizo Osito Celeste en catálogo y personalización libre "Otro" en aroma y color', async () => {
    const catalogResp = await originalFetch(`${baseUrl}/api/catalog`);
    const catalogData = await catalogResp.json();
    expect(catalogResp.status).toBe(200);

    const bautizoCandle = catalogData.products.find(
      (p: any) => p.slug === 'vela-bautizo-osito-celeste'
    );
    expect(bautizoCandle).toBeTruthy();
    expect(bautizoCandle.image).toBe('/assets/aistudio/1797254688918_2f096877.jpg');

    // Custom written aroma & color should persist in PostgreSQL
    const { resp: customResp, data: customOrder } = await createTestOrder({
      items: [
        {
          slug: 'vela-bautizo-osito-celeste',
          quantity: 1,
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

    // Bare "Otro" or 1-char aroma/color must be rejected with HTTP 400
    const { resp: invalidOtroResp } = await createTestOrder({
      items: [
        {
          slug: 'vela-bautizo-osito-celeste',
          quantity: 1,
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
          quantity: 1,
          candleAroma: 'Lavanda',
          candleColor: 'A',
          customLabelRequested: false,
        },
      ],
    });
    expect(shortColorResp.status).toBe(400);
  });
});

