# Albacora — Plataforma E-Commerce & Pasarelas de Pago Ecuador

Plataforma full-stack de pedidos para **Albacora** (Encebollados, Empanadas de Viento y Morocho) construida con React, TypeScript, Express, PostgreSQL (Drizzle ORM) e integración real de **PayPhone Ecuador**, **Transferencia Directa / Deuna! (Banco Pichincha & Banco Guayaquil editable desde Admin)**, **Efectivo al Retirar / Contra Entrega** y **Kushki Ecuador** (Webcheckout / Transfer In / Cash In).

---

## Arquitectura

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4.
  - Conserva la identidad visual de Albacora, carrusel cinético de 3 diapositivas, catálogo por categorías, selector obligatorio de relleno de empanadas (`Pollo`, `Carne`, `Queso`), animación al carrito, consulta de pedidos y panel administrativo privado.
- **Backend**: Node.js + Express (`server.ts`).
  - Cálculo autoritativo de importes, subtotales y tarifas de envío en servidor (`POST /api/orders/quote` y `POST /api/orders`).
  - **PayPhone Ecuador**:
    - Generación de link/sesión segura (`POST /api/button/Prepare`) y confirmación obligatoria servidor-a-servidor (`POST /api/button/V2/Confirm`) validando `statusCode === 3` y monto exacto en centavos.
  - **Transferencia Bancaria Directa / Deuna! y Efectivo Contra Entrega**:
    - Cuentas editables en PostgreSQL (`bank_accounts`) desde **Admin -> Local y Envíos**.
    - El cliente puede ingresar su referencia de comprobante sin auto-aprobar el pedido; solo el administrador puede conciliarlo (`POST /api/admin/payments/:paymentId/reconcile-transfer`).
  - **Kushki Ecuador**:
    - Webcheckout / Payment Button (`POST /smartlink/v1/webcheckout` + `GET /api/v1/checkout/detail/{id}`), Transfer In, Cash In y Webhooks verificados mediante firma HMAC-SHA256 (`X-Kushki-Signature` / `X-BP-Signature`) con `crypto.timingSafeEqual`.
- **Base de datos PostgreSQL**:
  - 15 tablas definidas en `src/db/schema.ts` (incluyendo `bank_accounts`) con llaves foráneas y restricciones `CHECK` financieras (`orders_financial_consistency`, `orders_amounts_valid`).

---

## Instalación y Migraciones

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Configurar variables de entorno** (basado en `.env.example`):
   ```env
   APP_URL="https://tu-dominio-o-url"
   SQL_HOST="127.0.0.1"
   SQL_DB_NAME="albacora"
   SQL_USER="app_user"
   SQL_PASSWORD="..."
   SQL_ADMIN_USER="postgres"
   SQL_ADMIN_PASSWORD="..."

   # PayPhone Ecuador (recomendado para cobros con tarjeta sin barreras de registro)
   PAYPHONE_TOKEN="tu_token_bearer_de_payphone_developer"
   PAYPHONE_STORE_ID="tu_store_id_de_payphone"
   PAYPHONE_API_URL="https://pay.payphonetodoesposible.com"

   # Kushki Ecuador (opcional / empresarial)
   KUSHKI_ENVIRONMENT="sandbox" # o "production"
   KUSHKI_PUBLIC_KEY="tu_public_merchant_id"
   KUSHKI_PRIVATE_KEY="tu_private_merchant_id"
   KUSHKI_MERCHANT_ID="tu_merchant_id"
   WEBHOOK_SECRET="tu_secreto_hmac_webhooks"

   # Panel Administrativo
   ADMIN_AUTH_SECRET="clave_admin_fuerte"
   ADMIN_EMAIL="admin@albacora.ec"
   ```

3. **Generar o aplicar migraciones PostgreSQL**:
   ```bash
   npx drizzle-kit generate --config=src/db/drizzle.config.ts
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

4. **Ejecutar pruebas automatizadas**:
   ```bash
   npm test
   ```

5. **Ejecutar servidor de desarrollo o producción**:
   ```bash
   npm run dev
   # o para producción:
   npm run build && npm start
   ```

---

## Configuración en PayPhone Ecuador

1. Descarga **PayPhone Business** o ingresa a `https://developer.payphone.app` con tu cuenta comercial ecuatoriana.
2. Crea una aplicación tipo **Botón de Pagos Web** apuntando la URL de respuesta a tu `APP_URL`.
3. Copia tu **Token** (`PAYPHONE_TOKEN`) y **Store Id** (`PAYPHONE_STORE_ID`) en los **Secrets** de tu entorno.
4. Mientras esas credenciales no estén configuradas, las **Transferencias Directas / Deuna!** y el **Efectivo al Retirar / Contra Entrega** funcionan de inmediato con conciliación manual desde el Panel Administrativo.

