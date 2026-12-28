export type BaseUnit = 'kg' | 'L' | 'un';
export type InputUnit = 'kg' | 'g' | 'L' | 'ml' | 'un' | 'pct' | 'cx' | 'dz';

export type CategoryId =
  | 'mercearia'
  | 'hortifruti'
  | 'acougue'
  | 'laticinios'
  | 'padaria'
  | 'bebidas'
  | 'limpeza'
  | 'higiene'
  | 'congelados'
  | 'outros';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'mercearia', label: 'Mercearia', color: '#16523A' },
  { id: 'hortifruti', label: 'Hortifruti', color: '#2F855A' },
  { id: 'acougue', label: 'Açougue', color: '#9B2C2C' },
  { id: 'laticinios', label: 'Laticínios', color: '#2B6CB0' },
  { id: 'padaria', label: 'Padaria', color: '#B7791F' },
  { id: 'bebidas', label: 'Bebidas', color: '#2C7A7B' },
  { id: 'limpeza', label: 'Limpeza', color: '#4A5568' },
  { id: 'higiene', label: 'Higiene', color: '#5A67D8' },
  { id: 'congelados', label: 'Congelados', color: '#3182CE' },
  { id: 'outros', label: 'Outros', color: '#718096' },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CategoryId, CategoryMeta>,
);

export interface Store {
  id: string;
  name: string;
  cnpj?: string;
  neighborhood?: string;
  city?: string;
  uf?: string;
}

export interface Product {
  id: string;
  canonicalName: string;
  category: CategoryId;
  baseUnit: BaseUnit;
  aliases: string[];
  defaultPackSize: number;
  defaultInputUnit: InputUnit;
  barcode?: string;
  favorite?: boolean;
}

export interface ActiveCartItem {
  id: string;
  productId?: string;
  barcode?: string;
  name: string;
  category: CategoryId;
  quantity: number;
  packSize: number;
  unit: InputUnit;
  unitPricePaid: number; // price per entered quantity (e.g. R$ per pack/un or per kg)
  createdAt: string;
}

export interface ActiveCart {
  storeName: string;
  budget?: number;
  startedAt: string;
  items: ActiveCartItem[];
}

export interface ShoppingListItem {
  id: string;
  productId?: string;
  name: string;
  category: CategoryId;
  quantity: number;
  unit: InputUnit;
  checked: boolean;
  notes?: string;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  productId: string;
  rawDescription: string;
  quantity: number;
  unit: InputUnit;
  packSize: number;
  totalPaid: number;
  discount?: number;
  normalizedQty: number;
  normalizedUnitPrice: number;
  baseUnit: BaseUnit;
}

export type PurchaseSource = 'manual' | 'nfce_photo' | 'nfce_qr' | 'nfce_xml' | 'list' | 'live_cart';

export interface Purchase {
  id: string;
  storeId: string;
  date: string; // YYYY-MM-DD
  totalPaid: number;
  discountTotal?: number;
  source: PurchaseSource;
  accessKey?: string; // 44 dígitos
  nfceUrl?: string;
  notes?: string;
  items: PurchaseItem[];
  createdAt: string;
}

export interface AppData {
  version: number;
  isDemoData: boolean;
  stores: Store[];
  products: Product[];
  shoppingList: ShoppingListItem[];
  purchases: Purchase[];
  activeCart?: ActiveCart;
  monthlyBudget?: number;
  updatedAt: string;
}

export interface ParsedNfceDraft {
  storeName: string;
  cnpj?: string;
  uf?: string;
  date: string;
  totalPaid: number;
  discountTotal?: number;
  accessKey?: string;
  nfceUrl?: string;
  qrVersion?: '2' | '3';
  contingency?: boolean;
  source: 'nfce_photo' | 'nfce_qr' | 'nfce_xml';
  warnings?: string[];
  items: Array<{
    rawDescription: string;
    canonicalName: string;
    category: CategoryId;
    quantity: number;
    unit: InputUnit;
    packSize: number;
    totalPaid: number;
    discount?: number;
    confidence?: 'alta' | 'media' | 'baixa';
  }>;
}

export interface ParsedQrInfo {
  rawUrl: string;
  accessKey: string;
  qrVersion: '2' | '3' | 'desconhecida';
  environment: 'producao' | 'homologacao' | 'desconhecido';
  contingency: boolean;
  uf?: string;
  yearMonth?: string;
  cnpj?: string;
  cnpjFormatted?: string;
  model?: string;
  series?: string;
  number?: string;
  issueDateHint?: string;
  totalHint?: number;
}
