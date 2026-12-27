// أنواع شاشة البيع. الأسماء مختصرة لأنها نفس شكل رد السيرفر (أخف في النقل والتخزين).

export type PosChannel = 'takeaway' | 'delivery' | 'dinein';
export type PosPayment = 'cash' | 'card';

export interface PosCategory { id: number; n: string; }
export interface PosVariant { id: string; n: string; p: number; }
export interface PosProduct {
  id: number; c: number; n: string; p: number;
  /** كود سريع للبحث */
  code?: string | null;
  /** بالوزن (سعر الكيلو) */
  w: boolean;
  /** يدعم الطلب بالعدد بجانب الوزن */
  bc?: boolean;
  /** سعر مفتوح: الكاشير بيكتب سعر الوحدة، وp سعر مقترح بس */
  op?: boolean;
  /** متاح */
  a: boolean;
  v: PosVariant[];
  pg: number[];
  /** رقم مجموعة التحضير ← الطرق المتاحة منها للصنف ده (المجموعة اللي مش هنا = كل طرقها) */
  po?: Record<number, number[]>;
  mg: number[];
}
export interface PosPrepOption { id: number; n: string; p: number; f: boolean; }
export interface PosPrepGroup { id: number; n: string; req: boolean; o: PosPrepOption[]; }
export interface PosModOption { id: number; n: string; p: number; }
export interface PosModGroup { id: number; n: string; req: boolean; min: number; max: number; o: PosModOption[]; }

export interface PosMenu {
  categories: PosCategory[];
  products: PosProduct[];
  prepGroups: PosPrepGroup[];
  modGroups: PosModGroup[];
}

export interface PosZone { id: number; n: string; fee: number; pid?: number | null; }
export interface PosDriverRef { id: number; n: string; ph: string; }
export interface PosTable { id: number; n: string; s: number; order?: number | null; hall?: string | null; at?: string | null; total?: number | null; bill?: boolean; }

export interface PosOpenBranchShift {
  id: number;
  displayNo?: number;
  dayDate?: string;
  openedAt: string;
  openedByName: string;
  openingCash: number;
  deviceId: number;
}

export interface PosShift {
  id: number;
  /** رقمها في يوم العمل، بيبدأ من 1 كل يوم */
  displayNo?: number;
  dayDate?: string;
  openedAt: string;
  openingCash: number;
  lastSeq: number;
  lastSeqTakeaway: number;
  lastSeqDelivery: number;
  lastSeqDineIn: number;
  openedByName: string;
}

export interface PosBusinessDay {
  id: number;
  businessDate: string;
  openedAt: string;
  openedByName: string;
  /** اتفتح في الطلب ده نفسه */
  created?: boolean;
}

export interface PosBusinessDaySummary {
  shiftsCount: number;
  openShiftsCount: number;
  ordersCount: number;
  cancelledCount: number;
  totalSales: number;
  cashTotal: number;
  cardTotal: number;
  onlineTotal: number;
  deliveryFees: number;
  driverDues: number;
  totalCashDiff: number;
  pendingOrders: number;
  unsettledDrivers: number;
  channels: { online: number; delivery: number; takeaway: number; dinein: number };
}

export interface PosUser { id: number; fullName: string; role: string; isManager: boolean; permissions?: string[]; }

export interface PosBootstrap {
  store: {
    name: string;
    phone?: string;
    address?: string;
    currency: string;
    currencyCode?: string;
    timeZone?: string;
    taxEnabled?: boolean;
    taxRate?: number;
    pricesIncludeTax?: boolean;
    vatNumber?: string | null;
    siteUrl?: string | null;
    logo?: string;
  };
  branch: { id: number; name: string; phone?: string; address?: string; kitchenPrinterMode: 'device' | 'agent'; kitchenPrinterAddress?: string | null };
  device: { id: number; name: string };
  user: PosUser;
  channels: PosChannel[];
  modules: { drivers: boolean; printing: boolean; offline: boolean };
  settings: {
    serviceChargePercent: number;
    allowCardTakeaway: boolean;
    allowCardDelivery: boolean;
    allowCardDineIn: boolean;
    autoPrint: boolean;
    receiptFooter?: string | null;
    posPageSize: number;
    deliveryPricingMode: 'Zones' | 'Distance';
  };
  shift?: PosShift | null;
  openBranchShifts?: PosOpenBranchShift[];
  businessDay?: PosBusinessDay | null;
  menu: PosMenu;
  zones: PosZone[];
  drivers: PosDriverRef[];
  tables: PosTable[];
  serverTime: string;
}

export interface PosCartMod { id: number; n: string; p: number; }
export interface PosPrepSplit { id: number; n: string; p: number; f: boolean; q: number; }

export interface PosCartLine {
  key: string;
  productId: number;
  name: string;
  qty: number;
  /** سعر الوحدة (أو الكيلو) */
  unit: number;
  grams?: number;
  allowPieces?: boolean;
  /** السعر كتبه الكاشير */
  openPrice?: boolean;
  variantId?: string;
  variantName?: string;
  prepId?: number;
  prepName?: string;
  prepPrice?: number;
  prepFinal?: boolean;
  prepSplits?: PosPrepSplit[];
  mods: PosCartMod[];
  note?: string;
  total: number;
}

export interface PosCustomerSuggestion {
  phone: string;
  name: string;
  address?: string | null;
  zoneId?: number | null;
  zoneName?: string | null;
  deliveryFee?: number;
}

export interface PosOrderLine {
  id?: number;
  pid?: number;
  vid?: string | null;
  prepId?: number | null;
  modIds?: number[];
  n: string;
  q: number;
  w?: number | null;
  bc?: boolean;
  p: number;
  t: number;
  prep?: string | null;
  mods: string[];
  note?: string | null;
}

export interface PosOrder {
  billRequested?: boolean;
  id: number;
  seq?: number | null;
  no: string;
  clientRef?: string | null;
  ch: PosChannel;
  src: 'pos' | 'online';
  st: number;
  isHold?: boolean;
  scheduledFor?: string | null;
  pay: 'cash' | 'card' | 'online';
  paid: boolean;
  cashPaid?: number;
  cardPaid?: number;
  sub: number;
  disc: number;
  fee: number;
  svc: number;
  total: number;
  cust: string;
  phone?: string | null;
  addr?: string | null;
  zoneId?: number | null;
  zone?: string | null;
  tableId?: number | null;
  table?: string | null;
  driverId?: number | null;
  driver?: string | null;
  driverPhone?: string | null;
  confirmedAt?: string | null;
  outForDeliveryAt?: string | null;
  settled?: boolean;
  cashier?: string | null;
  notes?: string | null;
  at: string;
  offline?: boolean;
  lines?: PosOrderLine[] | null;
  /** طلب لسه في طابور المزامنة (لسه ماوصلش السيرفر) */
  pending?: boolean;
}

export interface PosOrderRequest {
  clientRef: string;
  channel: PosChannel;
  shiftId?: number;
  seq?: number;
  offline?: boolean;
  createdAtClient?: string;
  clientTotal?: number;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  zoneId?: number | null;
  deliveryFee?: number | null;
  tableId?: number | null;
  payment: PosPayment;
  cardAmount?: number;
  isHold?: boolean;
  scheduledFor?: string | null;
  notes?: string;
  items: {
    productId: number;
    quantityUnits: number;
    variantId?: string;
    customWeightGrams?: number;
    /** السيرفر بياخد بيه للصنف المفتوح السعر بس */
    unitPrice?: number;
    preparationOptionId?: number;
    preparationSplits?: { preparationOptionId: number; quantity: number }[];
    modifierSelections?: { modifierOptionId: number; quantity: number }[];
    specialInstructions?: string;
  }[];
}

export interface PosShiftSummary {
  shiftId: number;
  ordersCount: number;
  sales: number;
  takeawaySales: number;
  deliverySales: number;
  dineInSales: number;
  onlineSales: number;
  cashSales: number;
  cardSales: number;
  openingCash: number;
  driverSettlementsNet: number;
  driverCommissionsPaid: number;
  expectedCash: number;
  withDrivers: number;
  openTabs: number;
  unsettledDrivers: number;
  cancelledCount: number;
  cancelledAmount: number;
  missingNumbers: string[];
  takeawayCount?: number;
  deliveryCount?: number;
  dineInCount?: number;
  onlineCount?: number;
  newOrders?: number;
  preparingOrders?: number;
  outForDeliveryOrders?: number;
}

export interface PosDriverRow {
  id: number; n: string; ph: string;
  orders: number; outNow: number; outSince?: string | null; cash: number; commission: number; net: number;
}

export interface PosStaff { id: number; fullName: string; role: string; approve?: string[]; }

export const CHANNEL_LABELS: Record<PosChannel, string> = {
  takeaway: 'تيكاواي',
  delivery: 'دليفري',
  dinein: 'صالة'
};

export const STATUS_LABELS: Record<number, string> = {
  1: 'جديد',
  2: 'مستني تأكيد',
  3: 'متأكد',
  4: 'بيتجهز',
  5: 'جاهز',
  6: 'مع الطيار',
  7: 'خلص',
  8: 'ملغي',
  9: 'مرفوض'
};
