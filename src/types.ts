export type PresetCandleAroma =
  | 'Vainilla & Canela'
  | 'Frutos Rojos'
  | 'Lavanda & Miel'
  | 'Café & Caramelo'
  | 'Coco & Ámbar';

export type CandleAroma = PresetCandleAroma | (string & {});

export type PresetCandleColor =
  | 'Original de la Foto'
  | 'Marfil Crema'
  | 'Rosa Pastel'
  | 'Celeste Bebé'
  | 'Verde Menta'
  | 'Lavanda Suave'
  | 'Amarillo Vainilla';

export type CandleColor = PresetCandleColor | (string & {});

export type CandleLabelStyle =
  | 'Vinil en el envase'
  | 'Tarjeta colgante'
  | 'Sello en caja';

export type ProductCategory = 'ositos-recuerdos' | 'postres-esculturas';

export type BankId = 'pichincha' | 'guayaquil' | 'deuna';

export type DeliveryMode = 'retiro' | 'domicilio';

export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'APPROVED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export type OperationalStatus =
  | 'PENDIENTE DE PAGO'
  | 'PAGADO'
  | 'PREPARANDO'
  | 'LISTO PARA RETIRAR'
  | 'EN CAMINO'
  | 'ENTREGADO'
  | 'CANCELADO';

export interface ProductItem {
  id: string;
  dbId?: number;
  category: ProductCategory;
  kicker: string;
  name: string;
  description: string;
  price: number;
  priceCents?: number;
  image: string;
  imageAlt: string;
  requiresCandleCustomization: boolean;
  isAvailable?: boolean;
  defaultNote?: string;
}

export interface HeroSlide {
  id: string;
  productId: string;
  targetSection: string;
  kicker: string;
  headlineLine1: string;
  headlineLine2: string;
  bodyLine1: string;
  bodyLine2: string;
  primaryCta: string;
  secondaryCta: string;
  image: string;
  imageAlt: string;
  stageBg: string;
  inkColor: string;
  mutedColor: string;
  accentColor: string;
  fillBg: string;
  fillInk: string;
  lineBorder: string;
  lineInk: string;
  navInk: string;
  isLightStage: boolean;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  name: string;
  category: ProductCategory;
  unitPrice: number;
  quantity: number;
  image: string;
  candleAroma: CandleAroma;
  candleColor: CandleColor;
  customLabelRequested: boolean;
  customLabelText?: string;
  customLabelStyle?: CandleLabelStyle;
  notes?: string;
}

export interface DeliverySectorInfo {
  id: number;
  sectorName: string;
  feeCents: number;
  freeThresholdCents: number | null;
  estimatedMinutes: number;
  isActive: boolean;
}

export interface StoreInfo {
  storeName: string;
  storeAddress: string;
  pickupInstructions: string;
  whatsappBusinessPhone: string;
  taxRatePercent: number;
}

export interface DynamicBankAccountInfo {
  id: number;
  code: string;
  bankName: string;
  channelLabel: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderId: string;
  accentHex: string;
  badgeText: string;
  instructions: string;
  isActive: boolean;
}

export interface PaymentConfigInfo {
  payphoneConfigured: boolean;
  payphoneBoxConfigured?: boolean;
  supportedMethods: string[];
}

export interface PayphoneBoxConfigResponse {
  paymentId: number;
  orderNumber: string;
  token: string;
  storeId: string;
  clientTransactionId: string;
  amount: number;
  amountWithoutTax: number;
  amountWithTax: number;
  tax: number;
  service: number;
  tip: number;
  currency: 'USD';
  reference: string;
  email: string;
  phoneNumber: string;
  documentId: string;
  identificationType: 1 | 2 | 3;
  timeZone: number;
  lang: 'es';
  defaultMethod: 'card';
  responseUrl: string;
}

export interface CatalogResponse {
  categories: {
    id: number;
    slug: ProductCategory;
    name: string;
    description: string;
  }[];
  products: {
    id: number;
    slug: string;
    categoryId: number;
    kicker: string;
    name: string;
    description: string;
    priceCents: number;
    image: string;
    imageAlt: string;
    requiresEmpanadaFilling: boolean;
    requiresCandleCustomization: boolean;
    hasMorochoOptions: boolean;
    isAvailable: boolean;
  }[];
  store: StoreInfo | null;
  deliverySectors: DeliverySectorInfo[];
  bankAccounts: DynamicBankAccountInfo[];
  paymentConfig: PaymentConfigInfo;
}

export interface PaymentAttemptInfo {
  id: number;
  provider: string;
  paymentMethod: string;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  providerSessionId: string | null;
  providerTicketNumber: string | null;
  providerCheckoutUrl: string | null;
  bankName: string | null;
  transferReference: string | null;
  cashPin: string | null;
  failureCode: string | null;
  failureReason: string | null;
  paidAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface OrderReceiptResponse {
  order: {
    id: number;
    orderNumber: string;
    deliveryMode: DeliveryMode;
    deliverySector: string | null;
    operationalStatus: OperationalStatus;
    paymentStatus: PaymentStatus;
    isPaid: boolean;
    subtotalCents: number;
    deliveryFeeCents: number;
    totalCents: number;
    orderNotes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  customer: {
    fullName: string;
    email: string;
    phone: string;
  } | null;
  address: {
    streetAddress: string;
    sector: string;
    referenceNote: string | null;
    city: string;
  } | null;
  items: {
    id: number;
    productId: number;
    productName: string;
    unitPriceCents: number;
    quantity: number;
    lineTotalCents: number;
    candleAroma: string | null;
    candleColor: string | null;
    customLabelRequested: boolean | null;
    customLabelText: string | null;
    customLabelStyle: string | null;
    empanadaFilling: string | null;
    empanadaFinish: string | null;
    morochoTemp: string | null;
    morochoRaisins: boolean | null;
    itemNotes: string | null;
  }[];
  latestPayment: PaymentAttemptInfo | null;
  approvedPayment: PaymentAttemptInfo | null;
  paymentAttempts: PaymentAttemptInfo[];
  storePickup: StoreInfo;
}
