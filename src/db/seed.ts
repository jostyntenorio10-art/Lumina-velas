import { count, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  admins,
  bankAccounts,
  categories,
  commercialSettings,
  deliverySettings,
  products,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;
let candleColumnsCache: boolean | null = null;

export async function ensureCommercialSettingsRow(): Promise<void> {
  const existing = await db
    .select({
      id: commercialSettings.id,
      storeName: commercialSettings.storeName,
    })
    .from(commercialSettings)
    .limit(1);

  if (existing.length === 0) {
    await db.insert(commercialSettings).values({
      storeName: 'Lumina Velas',
      storeAddress: 'Av. Pedro Vicente Maldonado y puente de Guajalo',
      pickupInstructions:
        'Presenta tu número de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmación por WhatsApp.',
      whatsappBusinessPhone:
        process.env['WHATSAPP_BUSINESS_PHONE']?.trim() || '593989953401',
      taxRatePercent: 0,
      adminClaimed: false,
    });
  } else if (existing[0].storeName.toLowerCase().includes('albacora')) {
    await db
      .update(commercialSettings)
      .set({
        storeName: 'Lumina Velas',
        storeAddress: 'Av. Pedro Vicente Maldonado y puente de Guajalo',
        pickupInstructions:
          'Presenta tu número de pedido al retirar en taller. Para pedidos con etiqueta personalizada coordinamos confirmación por WhatsApp.',
        updatedAt: new Date(),
      })
      .where(eq(commercialSettings.id, existing[0].id));
  }

  const ownerEmail = (
    process.env['ADMIN_EMAIL'] ?? 'jostyn.tenorio10@gmail.com'
  )
    .trim()
    .toLowerCase();
  if (ownerEmail) {
    await db
      .insert(admins)
      .values({ email: ownerEmail, isActive: true })
      .onConflictDoNothing();
  }
}

async function queryCandleColumnsPresent(): Promise<boolean> {
  const res = await db.execute(sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'products' AND column_name = 'requires_candle_customization')
        OR (table_name = 'order_items' AND column_name = 'candle_aroma')
      )
  `);
  const rows = Array.isArray(res.rows) ? res.rows : [];
  const hasProdCol = rows.some(
    (r) =>
      r['table_name'] === 'products' &&
      r['column_name'] === 'requires_candle_customization'
  );
  const hasOrderCol = rows.some(
    (r) => r['table_name'] === 'order_items' && r['column_name'] === 'candle_aroma'
  );
  return hasProdCol && hasOrderCol;
}

export async function hasCandleSchemaColumns(): Promise<boolean> {
  if (candleColumnsCache === true) return true;
  if (candleColumnsCache === false) return false;

  try {
    if (await queryCandleColumnsPresent()) {
      candleColumnsCache = true;
      return true;
    }

    // Attempt lightweight idempotent DDL if DB role permits it
    try {
      await db.execute(sql`
        ALTER TABLE "products"
        ADD COLUMN IF NOT EXISTS "requires_candle_customization" boolean DEFAULT true NOT NULL
      `);
      await db.execute(sql`
        ALTER TABLE "order_items"
        ADD COLUMN IF NOT EXISTS "candle_aroma" text,
        ADD COLUMN IF NOT EXISTS "candle_color" text,
        ADD COLUMN IF NOT EXISTS "custom_label_requested" boolean,
        ADD COLUMN IF NOT EXISTS "custom_label_text" text,
        ADD COLUMN IF NOT EXISTS "custom_label_style" text
      `);
    } catch {
      // Runtime DB user may be read/write-only without DDL permission; fall back gracefully.
    }

    candleColumnsCache = await queryCandleColumnsPresent();
    return candleColumnsCache;
  } catch {
    candleColumnsCache = false;
    return false;
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const CANDLE_CATEGORIES = [
  {
    slug: 'ositos-recuerdos',
    name: 'Ositos, Frascos y Recuerdos',
    description:
      'Velas en frascos con ositos de cera, flores preservadas, cajas burbuja y recuerdos personalizados para eventos.',
    sortOrder: 1,
  },
  {
    slug: 'postres-esculturas',
    name: 'Postres Gourmet y Ediciones',
    description:
      'Cupcakes, parfaits, mini tortas glaseadas y vasos cerveceros esculpidos a mano en cera aromática.',
    sortOrder: 2,
  },
];

const CANDLE_PRODUCTS = [
  {
    slug: 'vela-frasco-osito-flores',
    categorySlug: 'ositos-recuerdos',
    kicker: 'Frasco Tapa Dorada · 180 g',
    name: 'Vela Osito en Frasco con Flores Secas',
    description:
      'Vela artesanal de cera de soya con tierno osito decorativo, corazón en relieve y flores naturales preservadas en frasco hermético.',
    priceCents: 850,
    image: '/assets/aistudio/1797119709888_7415b594.jpg',
    imageAlt:
      'Dos frascos de vidrio con tapa dorada y velas de osito en tonos durazno y menta con flores preservadas',
  },
  {
    slug: 'vela-vaso-prosperidad-osito',
    categorySlug: 'ositos-recuerdos',
    kicker: 'Vaso Cristal Marmolado · 220 g',
    name: 'Vela Vaso Osito & Frase Personalizada',
    description:
      'Vela en vaso de vidrio curvo con base marmolada, osito aromático, flores azules preservadas y vinil con la palabra o nombre que elijas.',
    priceCents: 1100,
    image: '/assets/aistudio/1797119691045_a678692f.jpg',
    imageAlt:
      'Vela en vaso curvo con efecto marmolado, osito de cera, flores azules y frase Prosperidad en vinil',
  },
  {
    slug: 'vela-recuerdo-corcho-evento',
    categorySlug: 'ositos-recuerdos',
    kicker: 'Edición Eventos & Bodas · 160 g',
    name: 'Vela Recuerdo en Frasco Corcho',
    description:
      'Frasco con tapón de corcho, lazo de satín, figuras aromáticas en capas, nombre en vinil y tarjeta impresa personalizada para tu evento.',
    priceCents: 950,
    image: '/assets/aistudio/1797119981074_b962733d.jpg',
    imageAlt:
      'Vela recuerdo en frasco con corcho, cinta roja, nombre en vinil y tarjeta conmemorativa floral',
  },
  {
    slug: 'vela-cubo-burbuja-regalo',
    categorySlug: 'ositos-recuerdos',
    kicker: 'Cubo Escultural & Caja Kraft · 150 g',
    name: 'Vela Cubo Burbuja en Caja de Regalo',
    description:
      'Vela geométrica estilo burbuja elaborada con cera vegetal de quemado limpio, presentada en caja kraft con visor transparente y sello.',
    priceCents: 650,
    image: '/assets/aistudio/1797119968038_1b23815f.jpg',
    imageAlt:
      'Vela cubo burbuja tono amarillo pastel dentro de caja kraft con ventana transparente y etiqueta superior',
  },
  {
    slug: 'vela-bautizo-osito-celeste',
    categorySlug: 'ositos-recuerdos',
    kicker: 'Recuerdo Bautizo & Baby Shower · 170 g',
    name: 'Vela Recuerdo Bautizo Osito Celeste',
    description:
      'Frasco con tapón de corcho, lazo dorado de satín, osito en cera vegetal, nombre en vinil personalizado y tarjeta conmemorativa de evento.',
    priceCents: 1000,
    image: '/assets/aistudio/1797254688918_2f096877.jpg',
    imageAlt:
      'Vela recuerdo de bautizo en frasco con corcho, cinta dorada, osito celeste, nombre Milan en vinil y tarjeta colgante',
  },
  {
    slug: 'vela-cupcake-caramelo',
    categorySlug: 'postres-esculturas',
    kicker: 'Repostería Aromática · 190 g',
    name: 'Vela Cupcake Caramelo & Frambuesa',
    description:
      'Cupcake escultórico con base acanalada de cacao, crema batida en cera, baño de caramelo dorado y frambuesas artesanales.',
    priceCents: 750,
    image: '/assets/aistudio/1797119749282_d2b29752.jpg',
    imageAlt:
      'Vela en forma de cupcake con base chocolate, crema blanca, caramelo y frambuesas en cera',
  },
  {
    slug: 'vela-parfait-crema',
    categorySlug: 'postres-esculturas',
    kicker: 'Vaso Estriado · 240 g',
    name: 'Vela Parfait Crema & Chocolate',
    description:
      'Vaso de cristal acanalado relleno con capas de crema batida aromática, salsa de caramelo y chocolate en cera, barquillo y frutos.',
    priceCents: 1050,
    image: '/assets/aistudio/1797119774013_bfa07c15.jpg',
    imageAlt:
      'Vela parfait en vaso estriado con crema batida, chocolate, caramelo y frambuesas',
  },
  {
    slug: 'vela-copa-berry-crumble',
    categorySlug: 'postres-esculturas',
    kicker: 'Copa Gourmet · 260 g',
    name: 'Vela Copa Berry Crumble & Vainilla',
    description:
      'Copa elegante con textura tipo crumble de galleta, capas cremosas de cera vegetal y topping de arándanos y frambuesas.',
    priceCents: 1200,
    image: '/assets/aistudio/1797119812852_ba57cd3f.jpg',
    imageAlt:
      'Vela artesanal en copa de vidrio simulando parfait de crumble de galleta con crema y frutos rojos',
  },
  {
    slug: 'vela-cerveza-espumosa',
    categorySlug: 'postres-esculturas',
    kicker: 'Cera Gel & Espuma · 250 g',
    name: 'Vela Cerveza Artesanal Espumosa',
    description:
      'Vaso cervecero con cera gel translúcida dorada de burbujas encapsuladas y corona de espuma blanca perfumada. Regalo original.',
    priceCents: 900,
    image: '/assets/aistudio/1797119790230_c6bcb8ca.jpg',
    imageAlt:
      'Vela decorativa en vaso cervecero con cera gel dorada con burbujas y espuma blanca encendida',
  },
  {
    slug: 'vela-minitorta-drip',
    categorySlug: 'postres-esculturas',
    kicker: 'Mini Torta Esculpida · 230 g',
    name: 'Vela Mini Torta Drip Glaseada',
    description:
      'Mini pastel decorativo con efecto drip glaseado en cera, arándanos oscuros y frambuesas en relieve. Ideal para celebrar y regalar.',
    priceCents: 1150,
    image: '/assets/aistudio/1797119856909_538e82f2.jpg',
    imageAlt:
      'Vela mini torta rosa pastel con glaseado blanco drip, frambuesas y arándanos sobre plato cerámico',
  },
  {
    slug: 'vela-pastelito-toppings',
    categorySlug: 'postres-esculturas',
    kicker: 'Con Caja Visor Blanca · 200 g',
    name: 'Vela Pastelito Crema & Toppings',
    description:
      'Pastelito pastel coronado con crema batida en cera y figuritas dulces de colores. Lista para regalar en elegante caja con visor.',
    priceCents: 950,
    image: '/assets/aistudio/1797119922244_aea9270e.jpg',
    imageAlt:
      'Vela pastelito rosa con crema batida y toppings coloridos junto a cajas blancas con visor transparente',
  },
];

async function runSeed(): Promise<void> {
  await ensureCommercialSettingsRow();
  const hasCandleCols = await hasCandleSchemaColumns();

  for (const cat of CANDLE_CATEGORIES) {
    await db.insert(categories).values(cat).onConflictDoNothing();
  }

  const allCats = await db.select().from(categories);
  const catBySlug = new Map(allCats.map((c) => [c.slug, c]));

  for (const p of CANDLE_PRODUCTS) {
    const cat = catBySlug.get(p.categorySlug);
    if (!cat) continue;

    const existing = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, p.slug))
      .limit(1);

    if (existing.length === 0) {
      const baseValues = {
        slug: p.slug,
        categoryId: cat.id,
        kicker: p.kicker,
        name: p.name,
        description: p.description,
        priceCents: p.priceCents,
        image: p.image,
        imageAlt: p.imageAlt,
        requiresEmpanadaFilling: false,
        hasMorochoOptions: false,
        isAvailable: true,
      };
      if (hasCandleCols) {
        await db.insert(products).values({
          ...baseValues,
          requiresCandleCustomization: true,
        });
      } else {
        await db.insert(products).values(baseValues);
      }
    }
  }

  const [{ value: deliveryCount }] = await db
    .select({ value: count() })
    .from(deliverySettings);

  if (deliveryCount === 0) {
    await db
      .insert(deliverySettings)
      .values([
        {
          sectorName: 'Centro / Sur',
          feeCents: 175,
          freeThresholdCents: 2000,
          estimatedMinutes: 35,
          isActive: true,
        },
        {
          sectorName: 'Norte / Valles',
          feeCents: 250,
          freeThresholdCents: 2500,
          estimatedMinutes: 45,
          isActive: true,
        },
      ])
      .onConflictDoNothing();
  }

  const [{ value: bankCount }] = await db
    .select({ value: count() })
    .from(bankAccounts);

  if (bankCount === 0) {
    await db
      .insert(bankAccounts)
      .values([
        {
          code: 'pichincha',
          bankName: 'Banco Pichincha',
          channelLabel: 'Banca Móvil Pichincha / Transferencia Directa',
          accountType: 'Cuenta de Ahorros',
          accountNumber: '2204891753',
          holderName: 'Jostyn Tenorio',
          holderId: '0928475103001',
          accentHex: '#FFDD00',
          badgeText: 'PICHINCHA',
          instructions:
            'Abre tu app Banca Móvil Pichincha, transfiere el monto exacto e incluye el número de pedido en la descripción.',
          isActive: true,
        },
        {
          code: 'guayaquil',
          bankName: 'Banco Guayaquil',
          channelLabel: 'App Banco Guayaquil / Banco del Barrio',
          accountType: 'Cuenta de Ahorros',
          accountNumber: '0045918234',
          holderName: 'Jostyn Tenorio',
          holderId: '0928475103001',
          accentHex: '#D10074',
          badgeText: 'GUAYAQUIL',
          instructions:
            'Ingresa a App Banco Guayaquil o Banco del Barrio, realiza la transferencia por el monto exacto y guarda tu comprobante.',
          isActive: true,
        },
        {
          code: 'deuna',
          bankName: 'Deuna! (Banco Pichincha)',
          channelLabel: 'Pago inmediato por app Deuna! / QR',
          accountType: 'Deuna! / Celular o Cuenta',
          accountNumber: '0989953401',
          holderName: 'Jostyn Tenorio',
          holderId: '0928475103001',
          accentHex: '#5B21B6',
          badgeText: 'DEUNA!',
          instructions:
            'Transfiere por Deuna! al número registrado con el monto exacto y registra tu comprobante.',
          isActive: true,
        },
      ])
      .onConflictDoNothing();
  }
}
