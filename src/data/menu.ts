import {
  CandleAroma,
  CandleColor,
  CandleLabelStyle,
  HeroSlide,
  ProductItem,
} from '../types';

export const WHATSAPP_BUSINESS_PHONE = '593989953401';
export const WHATSAPP_BUSINESS_DISPLAY = '+593 98 995 3401';
export const MIN_ORDER_QUANTITY = 5;
export const MAX_ITEM_QUANTITY = 200;

export const CANDLE_AROMAS: {
  value: CandleAroma;
  shortLabel: string;
  detail: string;
}[] = [
  {
    value: 'Vainilla & Canela',
    shortLabel: 'Vainilla',
    detail: 'Notas cálidas y dulces de vainilla cremosa con especia suave de canela',
  },
  {
    value: 'Frutos Rojos',
    shortLabel: 'Frutos Rojos',
    detail: 'Esencia frutal fresca de frambuesa silvestre, mora azul y cereza',
  },
  {
    value: 'Lavanda & Miel',
    shortLabel: 'Lavanda',
    detail: 'Aroma floral relajante equilibrado con un toque dorado de miel pura',
  },
  {
    value: 'Café & Caramelo',
    shortLabel: 'Caramelo',
    detail: 'Acorde gourmand de caramelo tostado, cacao y café recién molido',
  },
  {
    value: 'Coco & Ámbar',
    shortLabel: 'Coco Ámbar',
    detail: 'Crema de coco natural con fondo amaderado limpio y envolvente',
  },
];

export const CANDLE_COLORS: {
  value: CandleColor;
  shortLabel: string;
  swatchHex: string;
  borderHex: string;
}[] = [
  {
    value: 'Original de la Foto',
    shortLabel: 'Original',
    swatchHex: '#e7dfd4',
    borderHex: '#bfa98e',
  },
  {
    value: 'Marfil Crema',
    shortLabel: 'Marfil',
    swatchHex: '#f6f1e7',
    borderHex: '#d5cbb8',
  },
  {
    value: 'Rosa Pastel',
    shortLabel: 'Rosa',
    swatchHex: '#f0b6c2',
    borderHex: '#d48798',
  },
  {
    value: 'Celeste Bebé',
    shortLabel: 'Celeste',
    swatchHex: '#b9dceb',
    borderHex: '#84b8d0',
  },
  {
    value: 'Verde Menta',
    shortLabel: 'Menta',
    swatchHex: '#b7decb',
    borderHex: '#7eb79c',
  },
  {
    value: 'Lavanda Suave',
    shortLabel: 'Lavanda',
    swatchHex: '#d4c4e8',
    borderHex: '#a58ec4',
  },
  {
    value: 'Amarillo Vainilla',
    shortLabel: 'Amarillo',
    swatchHex: '#efe2a5',
    borderHex: '#cbba6d',
  },
];

export const CANDLE_LABEL_STYLES: CandleLabelStyle[] = [
  'Vinil en el envase',
  'Tarjeta colgante',
  'Sello en caja',
];

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-ositos-frasco',
    productId: 'vela-frasco-osito-flores',
    targetSection: '#ositos-recuerdos',
    kicker: 'Cera de Soya Artesanal · Ecuador',
    headlineLine1: 'Velas con',
    headlineLine2: 'Aroma Propio',
    bodyLine1: 'Diseños esculpidos a mano en cera vegetal con esencias finas.',
    bodyLine2: 'Elige tu aroma, color de cera y etiqueta personalizada en cada vela.',
    primaryCta: 'Personalizar Vela',
    secondaryCta: 'Ver Colección',
    image: '/assets/aistudio/1797119709888_7415b594.jpg',
    imageAlt:
      'Velas artesanales en frasco con tapa dorada, osito aromático y flores secas preservadas',
    stageBg: '#0e0f12',
    inkColor: '#f4f3ef',
    mutedColor: '#c7c5be',
    accentColor: '#d4a973',
    fillBg: '#d4a973',
    fillInk: '#15100a',
    lineBorder: '#d4a973',
    lineInk: '#ffffff',
    navInk: '#ffffff',
    isLightStage: false,
  },
  {
    id: 'slide-recuerdos-etiqueta',
    productId: 'vela-recuerdo-corcho-evento',
    targetSection: '#ositos-recuerdos',
    kicker: 'Eventos, Bodas & Regalos',
    headlineLine1: 'Detalles con',
    headlineLine2: 'Tu Etiqueta',
    bodyLine1: 'Frascos con corcho, vinil con nombre propio y tarjeta conmemorativa.',
    bodyLine2: 'Personaliza colores, fragancias y dedicatorias para cualquier ocasión.',
    primaryCta: 'Elegir Aroma y Etiqueta',
    secondaryCta: 'Ver Recuerdos',
    image: '/assets/aistudio/1797119981074_b962733d.jpg',
    imageAlt:
      'Vela aromática en frasco con tapón de corcho, lazo rojo, nombre en vinil y tarjeta floral personalizada',
    stageBg: '#e7e7e4',
    inkColor: '#121316',
    mutedColor: '#484a50',
    accentColor: '#8c5f2b',
    fillBg: '#121316',
    fillInk: '#f9f8f6',
    lineBorder: '#121316',
    lineInk: '#121316',
    navInk: '#121316',
    isLightStage: true,
  },
  {
    id: 'slide-postres-gourmet',
    productId: 'vela-cupcake-caramelo',
    targetSection: '#postres-esculturas',
    kicker: 'Colección Repostería Aromática',
    headlineLine1: 'Postres que',
    headlineLine2: 'Perfuman',
    bodyLine1: 'Cupcakes, parfaits, mini tortas y cervezas en cera realista.',
    bodyLine2: 'Combina el aroma dulce o floral que prefieras con tonos a medida.',
    primaryCta: 'Personalizar Postre',
    secondaryCta: 'Explorar Catálogo',
    image: '/assets/aistudio/1797119749282_d2b29752.jpg',
    imageAlt:
      'Vela decorativa artesanal en forma de cupcake con crema batida, caramelo dorado y frambuesas',
    stageBg: '#16110e',
    inkColor: '#f5efe8',
    mutedColor: '#d2c7bc',
    accentColor: '#d9aa73',
    fillBg: '#d9aa73',
    fillInk: '#16100a',
    lineBorder: '#d9aa73',
    lineInk: '#ffffff',
    navInk: '#ffffff',
    isLightStage: false,
  },
];

export const OSITOS_RECUERDOS_PRODUCTS: ProductItem[] = [
  {
    id: 'vela-frasco-osito-flores',
    category: 'ositos-recuerdos',
    kicker: 'Frasco Tapa Dorada · 180 g',
    name: 'Vela Osito en Frasco con Flores Secas',
    description:
      'Vela artesanal de cera de soya con tierno osito decorativo, corazón en relieve y flores naturales preservadas en frasco hermético.',
    price: 8.5,
    image: '/assets/aistudio/1797119709888_7415b594.jpg',
    imageAlt:
      'Dos frascos de vidrio con tapa dorada y velas de osito en tonos durazno y menta con flores preservadas',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-vaso-prosperidad-osito',
    category: 'ositos-recuerdos',
    kicker: 'Vaso Cristal Marmolado · 220 g',
    name: 'Vela Vaso Osito & Frase Personalizada',
    description:
      'Vela en vaso de vidrio curvo con base marmolada, osito aromático, flores azules preservadas y vinil con la palabra o nombre que elijas.',
    price: 11.0,
    image: '/assets/aistudio/1797119691045_a678692f.jpg',
    imageAlt:
      'Vela en vaso curvo con efecto marmolado, osito de cera, flores azules y frase Prosperidad en vinil',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-recuerdo-corcho-evento',
    category: 'ositos-recuerdos',
    kicker: 'Edición Eventos & Bodas · 160 g',
    name: 'Vela Recuerdo en Frasco Corcho',
    description:
      'Frasco con tapón de corcho, lazo de satín, figuras aromáticas en capas, nombre en vinil y tarjeta impresa personalizada para tu evento.',
    price: 9.5,
    image: '/assets/aistudio/1797119981074_b962733d.jpg',
    imageAlt:
      'Vela recuerdo en frasco con corcho, cinta roja, nombre en vinil y tarjeta conmemorativa floral',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-cubo-burbuja-regalo',
    category: 'ositos-recuerdos',
    kicker: 'Cubo Escultural & Caja Kraft · 150 g',
    name: 'Vela Cubo Burbuja en Caja de Regalo',
    description:
      'Vela geométrica estilo burbuja elaborada con cera vegetal de quemado limpio, presentada en caja kraft con visor transparente y sello.',
    price: 6.5,
    image: '/assets/aistudio/1797119968038_1b23815f.jpg',
    imageAlt:
      'Vela cubo burbuja tono amarillo pastel dentro de caja kraft con ventana transparente y etiqueta superior',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-bautizo-osito-celeste',
    category: 'ositos-recuerdos',
    kicker: 'Recuerdo Bautizo & Baby Shower · 170 g',
    name: 'Vela Recuerdo Bautizo Osito Celeste',
    description:
      'Frasco con tapón de corcho, lazo dorado de satín, osito en cera vegetal, nombre en vinil personalizado y tarjeta conmemorativa de evento.',
    price: 10.0,
    image: '/assets/aistudio/1797254688918_2f096877.jpg',
    imageAlt:
      'Vela recuerdo de bautizo en frasco con corcho, cinta dorada, osito celeste, nombre Milan en vinil y tarjeta colgante',
    requiresCandleCustomization: true,
  },
];

export const POSTRES_ESCULTURAS_PRODUCTS: ProductItem[] = [
  {
    id: 'vela-cupcake-caramelo',
    category: 'postres-esculturas',
    kicker: 'Repostería Aromática · 190 g',
    name: 'Vela Cupcake Caramelo & Frambuesa',
    description:
      'Cupcake escultórico con base acanalada de cacao, crema batida en cera, baño de caramelo dorado y frambuesas artesanales.',
    price: 7.5,
    image: '/assets/aistudio/1797119749282_d2b29752.jpg',
    imageAlt:
      'Vela en forma de cupcake con base chocolate, crema blanca, caramelo y frambuesas en cera',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-parfait-crema',
    category: 'postres-esculturas',
    kicker: 'Vaso Estriado · 240 g',
    name: 'Vela Parfait Crema & Chocolate',
    description:
      'Vaso de cristal acanalado relleno con capas de crema batida aromática, salsa de caramelo y chocolate en cera, barquillo y frutos.',
    price: 10.5,
    image: '/assets/aistudio/1797119774013_bfa07c15.jpg',
    imageAlt:
      'Vela parfait en vaso estriado con crema batida, chocolate, caramelo y frambuesas',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-copa-berry-crumble',
    category: 'postres-esculturas',
    kicker: 'Copa Gourmet · 260 g',
    name: 'Vela Copa Berry Crumble & Vainilla',
    description:
      'Copa elegante con textura tipo crumble de galleta, capas cremosas de cera vegetal y topping de arándanos y frambuesas.',
    price: 12.0,
    image: '/assets/aistudio/1797119812852_ba57cd3f.jpg',
    imageAlt:
      'Vela artesanal en copa de vidrio simulando parfait de crumble de galleta con crema y frutos rojos',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-cerveza-espumosa',
    category: 'postres-esculturas',
    kicker: 'Cera Gel & Espuma · 250 g',
    name: 'Vela Cerveza Artesanal Espumosa',
    description:
      'Vaso cervecero con cera gel translúcida dorada de burbujas encapsuladas y corona de espuma blanca perfumada. Regalo original.',
    price: 9.0,
    image: '/assets/aistudio/1797119790230_c6bcb8ca.jpg',
    imageAlt:
      'Vela decorativa en vaso cervecero con cera gel dorada con burbujas y espuma blanca encendida',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-minitorta-drip',
    category: 'postres-esculturas',
    kicker: 'Mini Torta Esculpida · 230 g',
    name: 'Vela Mini Torta Drip Glaseada',
    description:
      'Mini pastel decorativo con efecto drip glaseado en cera, arándanos oscuros y frambuesas en relieve. Ideal para celebrar y regalar.',
    price: 11.5,
    image: '/assets/aistudio/1797119856909_538e82f2.jpg',
    imageAlt:
      'Vela mini torta rosa pastel con glaseado blanco drip, frambuesas y arándanos sobre plato cerámico',
    requiresCandleCustomization: true,
  },
  {
    id: 'vela-pastelito-toppings',
    category: 'postres-esculturas',
    kicker: 'Con Caja Visor Blanca · 200 g',
    name: 'Vela Pastelito Crema & Toppings',
    description:
      'Pastelito pastel coronado con crema batida en cera y figuritas dulces de colores. Lista para regalar en elegante caja con visor.',
    price: 9.5,
    image: '/assets/aistudio/1797119922244_aea9270e.jpg',
    imageAlt:
      'Vela pastelito rosa con crema batida y toppings coloridos junto a cajas blancas con visor transparente',
    requiresCandleCustomization: true,
  },
];

export const ALL_PRODUCTS: ProductItem[] = [
  ...OSITOS_RECUERDOS_PRODUCTS,
  ...POSTRES_ESCULTURAS_PRODUCTS,
];
