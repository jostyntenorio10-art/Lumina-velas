# Lumina Velas — Plataforma E-Commerce & Pagos Ecuador

Plataforma full-stack de pedidos para **Lumina Velas** (velas decorativas aromáticas artesanales) construida con React, TypeScript, Express, PostgreSQL (Drizzle ORM) e integración de **PayPhone Ecuador (Cajita de Pagos + Botón Web)**, **Transferencia Directa / Deuna! (Banco Pichincha & Banco Guayaquil editable desde Admin)** y **Efectivo al Retirar / Contra Entrega**.

---

## Arquitectura

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4.
  - Catálogo por categorías (`Ositos y Recuerdos`, `Postres y Esculturas`), personalización de aroma, color (con opción **"Otro"** de texto libre) y etiqueta opcional, carrito persistente, consulta/cancelación de pedidos y panel administrativo privado.
- **Backend**: Node.js + Express (`server.ts`).
  - Cálculo autoritativo de importes, subtotales y tarifas de envío en servidor (`POST /api/orders/quote` y `POST /api/orders`).
  - **PayPhone Ecuador**:
    - Cajita de Pagos embebida (`POST /api/payments/payphone/box-config` + SDK oficial `PPaymentButtonBox` v1.1).
    - Botón / link de respaldo (`POST /api/button/Prepare`) y confirmación obligatoria servidor-a-servidor (`POST /api/button/V2/Confirm`) validando `statusCode === 3` y monto exacto en centavos.
  - **Transferencia Bancaria Directa / Deuna! y Efectivo Contra Entrega**:
    - Cuentas editables en PostgreSQL (`bank_accounts`) desde **Admin -> Configuración**.
    - El cliente puede ingresar su referencia de comprobante sin auto-aprobar el pedido; solo el administrador puede conciliarlo (`POST /api/admin/payments/:paymentId/reconcile-transfer`).
- **Base de datos PostgreSQL**:
  - Tablas definidas en `src/db/schema.ts` con llaves foráneas y restricciones `CHECK` financieras (`orders_financial_consistency`, `orders_amounts_valid`).

---

## Instalación y Migraciones

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Configurar variables de entorno** (basado en `.env.example`):
   ```env
   APP_URL="https://tu-dominio-publico"
   SQL_HOST="127.0.0.1"
   SQL_DB_NAME="lumina_velas"
   SQL_USER="app_user"
   SQL_PASSWORD="..."
   SQL_ADMIN_USER="postgres"
   SQL_ADMIN_PASSWORD="..."

   # PayPhone Ecuador (Cajita de Pagos y Botón Web)
   PAYPHONE_TOKEN="tu_token_bearer_de_payphone_developer"
   PAYPHONE_BOX_TOKEN="" # opcional si usas un token separado para la Cajita
   PAYPHONE_STORE_ID="tu_store_id_de_payphone"
   PAYPHONE_API_URL="https://pay.payphonetodoesposible.com"

   # Panel Administrativo
   ADMIN_AUTH_SECRET="clave_admin_fuerte"
   ADMIN_EMAIL="admin@tudominio.com"
   ```

3. **Ejecutar pruebas automatizadas**:
   ```bash
   npm test
   ```

4. **Ejecutar servidor de desarrollo o producción**:
   ```bash
   npm run dev
   # o para producción:
   npm run build && npm start
   ```

---

## Configuración en PayPhone Ecuador (Cajita de Pagos)

1. Ingresa a `https://developer.payphonetodoesposible.com` y haz clic en **`+Agregar`** para crear una aplicación de tipo **WEB**.
2. Configura:
   - **Dominio Web**: `https://luminus-velas.vercel.app`
   - **URL de Respuesta**: `https://luminus-velas.vercel.app/?payphone=box`
3. Copia el **Token** (`PAYPHONE_TOKEN`) y **Store ID** (`PAYPHONE_STORE_ID`) y guárdalos en **Vercel → Project Settings → Environment Variables** (junto con `APP_URL="https://luminus-velas.vercel.app"`). Luego haz **Redeploy**.
4. Mientras esas credenciales no estén configuradas, las **Transferencias Directas / Deuna!** y el **Efectivo al Retirar / Contra Entrega** funcionan de inmediato con conciliación manual desde el Panel Administrativo.
