import { AppData, InputUnit, Product, Purchase, PurchaseItem, Store } from '../types';
import { computeNormalizedPrice } from './units';

function makeItem(
  id: string,
  product: Product,
  rawDescription: string,
  quantity: number,
  unit: InputUnit,
  packSize: number,
  totalPaid: number,
  discount = 0,
): PurchaseItem {
  const norm = computeNormalizedPrice(quantity, packSize, unit, totalPaid, discount);
  return {
    id,
    productId: product.id,
    rawDescription,
    quantity,
    unit,
    packSize,
    totalPaid,
    discount: discount > 0 ? discount : undefined,
    normalizedQty: norm.normalizedQty,
    normalizedUnitPrice: norm.normalizedUnitPrice,
    baseUnit: norm.baseUnit,
  };
}

export function createSeedData(): AppData {
  const stores: Store[] = [
    { id: 'st_atacadao', name: 'Atacadão', cnpj: '75315333000109', neighborhood: 'Vila Leopoldina', city: 'São Paulo', uf: 'SP' },
    { id: 'st_assai', name: 'Assaí Atacadista', cnpj: '06057223000171', neighborhood: 'Mooca', city: 'São Paulo', uf: 'SP' },
    { id: 'st_pao', name: 'Pão de Açúcar', cnpj: '47508411000156', neighborhood: 'Pinheiros', city: 'São Paulo', uf: 'SP' },
    { id: 'st_horti', name: 'Hortifruti Bom Preço', cnpj: '12345678000195', neighborhood: 'Vila Madalena', city: 'São Paulo', uf: 'SP' },
  ];

  const products: Product[] = [
    { id: 'pr_arroz', canonicalName: 'Arroz Branco Tipo 1', category: 'mercearia', baseUnit: 'kg', aliases: ['ARR T1 5KG', 'ARROZ CAMIL 5KG'], defaultPackSize: 5, defaultInputUnit: 'kg', barcode: '7896006711118', favorite: true },
    { id: 'pr_feijao', canonicalName: 'Feijão Carioca', category: 'mercearia', baseUnit: 'kg', aliases: ['FEIJ CAR 1KG', 'FEIJAO CAMIL'], defaultPackSize: 1, defaultInputUnit: 'kg', barcode: '7896006744116', favorite: true },
    { id: 'pr_cafe', canonicalName: 'Café Torrado e Moído', category: 'mercearia', baseUnit: 'kg', aliases: ['CAFE PILAO 500G', 'CAFE MELITTA 500G'], defaultPackSize: 500, defaultInputUnit: 'g', barcode: '7896089011341', favorite: true },
    { id: 'pr_azeite', canonicalName: 'Azeite Extra Virgem', category: 'mercearia', baseUnit: 'L', aliases: ['AZEITE EXT VIRG 500ML'], defaultPackSize: 500, defaultInputUnit: 'ml', barcode: '5601014002016' },
    { id: 'pr_leite', canonicalName: 'Leite Integral UHT', category: 'laticinios', baseUnit: 'L', aliases: ['LT INT PIRAC 1L', 'LEITE ITALAC 1L'], defaultPackSize: 1, defaultInputUnit: 'L', barcode: '7898215152019', favorite: true },
    { id: 'pr_manteiga', canonicalName: 'Manteiga com Sal', category: 'laticinios', baseUnit: 'kg', aliases: ['MANTEIGA AVIACAO 200G'], defaultPackSize: 200, defaultInputUnit: 'g', barcode: '7896051110118' },
    { id: 'pr_frango', canonicalName: 'Filé de Peito de Frango', category: 'acougue', baseUnit: 'kg', aliases: ['FILE PEITO FGO KG'], defaultPackSize: 1, defaultInputUnit: 'kg', barcode: '7891515982012' },
    { id: 'pr_patinho', canonicalName: 'Patinho Bovino Moído', category: 'acougue', baseUnit: 'kg', aliases: ['PATINHO MOIDO KG'], defaultPackSize: 1, defaultInputUnit: 'kg' },
    { id: 'pr_ovos', canonicalName: 'Ovos Brancos Grandes', category: 'acougue', baseUnit: 'un', aliases: ['OVO BCO DZ', 'OVOS 20UN'], defaultPackSize: 1, defaultInputUnit: 'dz', barcode: '7898912345017' },
    { id: 'pr_tomate', canonicalName: 'Tomate Italiano', category: 'hortifruti', baseUnit: 'kg', aliases: ['TOMATE ITAL KG'], defaultPackSize: 1, defaultInputUnit: 'kg' },
    { id: 'pr_banana', canonicalName: 'Banana Prata', category: 'hortifruti', baseUnit: 'kg', aliases: ['BANANA PRATA KG'], defaultPackSize: 1, defaultInputUnit: 'kg' },
    { id: 'pr_detergente', canonicalName: 'Detergente Líquido', category: 'limpeza', baseUnit: 'L', aliases: ['DETERG YPE 500ML'], defaultPackSize: 500, defaultInputUnit: 'ml', barcode: '7896098900208' },
    { id: 'pr_sabao', canonicalName: 'Sabão em Pó', category: 'limpeza', baseUnit: 'kg', aliases: ['SABAO OMO 1,6KG'], defaultPackSize: 1.6, defaultInputUnit: 'kg', barcode: '7891150064101' },
  ];

  const P = Object.fromEntries(products.map((p) => [p.id, p])) as Record<string, Product>;

  const purchases: Purchase[] = [
    // Outubro 2026
    {
      id: 'pur_oct_1',
      storeId: 'st_atacadao',
      date: '2026-10-08',
      totalPaid: 274.10,
      discountTotal: 6.00,
      source: 'nfce_photo',
      accessKey: '35261075315333000109650010000124151092837461',
      createdAt: '2026-10-08T18:20:00Z',
      items: [
        makeItem('i_o1', P.pr_arroz, 'ARROZ T1 CAMIL 5KG', 1, 'kg', 5, 29.90),
        makeItem('i_o2', P.pr_feijao, 'FEIJAO CARIOCA 1KG', 2, 'kg', 1, 15.80),
        makeItem('i_o3', P.pr_cafe, 'CAFE TORRADO 500G', 2, 'g', 500, 39.80),
        makeItem('i_o4', P.pr_azeite, 'AZEITE EXT VIRG 500ML', 1, 'ml', 500, 36.90),
        makeItem('i_o5', P.pr_leite, 'LEITE INT UHT 1L', 6, 'L', 1, 29.40),
        makeItem('i_o6', P.pr_frango, 'FILE PEITO FRANGO KG', 2.2, 'kg', 1, 41.80),
        makeItem('i_o7', P.pr_ovos, 'OVOS BCO 20UN', 1, 'un', 20, 17.50),
        makeItem('i_o8', P.pr_detergente, 'DETERGENTE YPE 500ML', 4, 'ml', 500, 10.40),
        makeItem('i_o9', P.pr_sabao, 'SABAO PO OMO 1,6KG', 1, 'kg', 1.6, 26.90, 2.00),
        makeItem('i_o10', P.pr_manteiga, 'MANTEIGA COM SAL 200G', 2, 'g', 200, 25.70),
      ],
    },
    {
      id: 'pur_oct_2',
      storeId: 'st_horti',
      date: '2026-10-19',
      totalPaid: 79.35,
      source: 'manual',
      createdAt: '2026-10-19T11:10:00Z',
      items: [
        makeItem('i_o11', P.pr_tomate, 'TOMATE ITALIANO KG', 1.5, 'kg', 1, 13.35),
        makeItem('i_o12', P.pr_banana, 'BANANA PRATA KG', 1.8, 'kg', 1, 12.60),
        makeItem('i_o13', P.pr_patinho, 'PATINHO MOIDO KG', 1.2, 'kg', 1, 53.40),
      ],
    },

    // Novembro 2026
    {
      id: 'pur_nov_1',
      storeId: 'st_assai',
      date: '2026-11-06',
      totalPaid: 295.40,
      discountTotal: 4.50,
      source: 'nfce_xml',
      accessKey: '35261106057223000171650020000451201847362915',
      createdAt: '2026-11-06T19:05:00Z',
      items: [
        makeItem('i_n1', P.pr_arroz, 'ARR BRANCO T1 5KG', 1, 'kg', 5, 31.50),
        makeItem('i_n2', P.pr_feijao, 'FEIJ CARIOCA 1KG', 2, 'kg', 1, 16.40),
        makeItem('i_n3', P.pr_cafe, 'CAFE MELITTA 500G', 2, 'g', 500, 44.60),
        makeItem('i_n4', P.pr_azeite, 'AZEITE PORTUGUES 500ML', 1, 'ml', 500, 41.90),
        makeItem('i_n5', P.pr_leite, 'LEITE INTEGRAL 1L', 6, 'L', 1, 30.60),
        makeItem('i_n6', P.pr_frango, 'FILE PEITO FGO KG', 2.0, 'kg', 1, 39.80),
        makeItem('i_n7', P.pr_patinho, 'PATINHO BOVINO KG', 1.0, 'kg', 1, 43.90),
        makeItem('i_n8', P.pr_ovos, 'OVOS BRANCOS DZ', 2, 'dz', 1, 21.80),
        makeItem('i_n9', P.pr_detergente, 'DETERG LIQ 500ML', 3, 'ml', 500, 8.10),
        makeItem('i_n10', P.pr_manteiga, 'MANTEIGA TABLETE 200G', 1, 'g', 200, 14.30),
      ],
    },
    {
      id: 'pur_nov_2',
      storeId: 'st_pao',
      date: '2026-11-22',
      totalPaid: 109.20,
      source: 'nfce_qr',
      accessKey: '35261147508411000156650030000918231564738291',
      createdAt: '2026-11-22T15:30:00Z',
      items: [
        makeItem('i_n11', P.pr_tomate, 'TOMATE ITALIANO KG', 1.2, 'kg', 1, 13.80),
        makeItem('i_n12', P.pr_banana, 'BANANA PRATA KG', 1.5, 'kg', 1, 13.35),
        makeItem('i_n13', P.pr_leite, 'LEITE INT PIRAC 1L', 4, 'L', 1, 26.80),
        makeItem('i_n14', P.pr_cafe, 'CAFE PILAO 500G', 1, 'g', 500, 26.90),
        makeItem('i_n15', P.pr_sabao, 'SABAO PO 1,6KG', 1, 'kg', 1.6, 28.35),
      ],
    },

    // Dezembro 2026
    {
      id: 'pur_dec_1',
      storeId: 'st_atacadao',
      date: '2026-12-05',
      totalPaid: 318.25,
      discountTotal: 8.20,
      source: 'nfce_photo',
      accessKey: '35261275315333000109650010000188901928374650',
      createdAt: '2026-12-05T17:45:00Z',
      items: [
        makeItem('i_d1', P.pr_arroz, 'ARROZ T1 5KG', 1, 'kg', 5, 32.90),
        makeItem('i_d2', P.pr_feijao, 'FEIJAO CARIOCA 1KG', 2, 'kg', 1, 15.90),
        makeItem('i_d3', P.pr_cafe, 'CAFE TORRADO 500G', 2, 'g', 500, 49.80),
        makeItem('i_d4', P.pr_azeite, 'AZEITE EXT VIRG 500ML', 1, 'ml', 500, 44.50),
        makeItem('i_d5', P.pr_leite, 'LEITE INT UHT 1L', 6, 'L', 1, 31.20),
        makeItem('i_d6', P.pr_frango, 'FILE PEITO FGO KG', 2.0, 'kg', 1, 43.80),
        makeItem('i_d7', P.pr_patinho, 'PATINHO BOVINO KG', 1.0, 'kg', 1, 46.90),
        makeItem('i_d8', P.pr_detergente, 'DETERGENTE YPE 500ML', 4, 'ml', 500, 10.60),
        makeItem('i_d9', P.pr_sabao, 'SABAO PO OMO 1,6KG', 1, 'kg', 1.6, 27.95, 2.20),
        makeItem('i_d10', P.pr_manteiga, 'MANTEIGA COM SAL 200G', 1, 'g', 200, 14.70),
      ],
    },
    {
      id: 'pur_dec_2',
      storeId: 'st_assai',
      date: '2026-12-14',
      totalPaid: 108.80,
      source: 'nfce_qr',
      accessKey: '35261206057223000171650020000511201847362901',
      createdAt: '2026-12-14T10:15:00Z',
      items: [
        makeItem('i_d11', P.pr_arroz, 'ARROZ CAMIL 5KG', 1, 'kg', 5, 31.90),
        makeItem('i_d12', P.pr_ovos, 'OVOS BCO 20UN', 1, 'un', 20, 18.20),
        makeItem('i_d13', P.pr_leite, 'LEITE INTEGRAL 1L', 4, 'L', 1, 21.80),
        makeItem('i_d14', P.pr_frango, 'FILE PEITO FGO KG', 1.0, 'kg', 1, 20.90),
        makeItem('i_d15', P.pr_feijao, 'FEIJAO CARIOCA 1KG', 2, 'kg', 1, 16.00),
      ],
    },
    {
      id: 'pur_dec_3',
      storeId: 'st_horti',
      date: '2026-12-19',
      totalPaid: 42.10,
      source: 'manual',
      createdAt: '2026-12-19T09:40:00Z',
      items: [
        makeItem('i_d16', P.pr_tomate, 'TOMATE ITALIANO KG', 1.8, 'kg', 1, 17.80),
        makeItem('i_d17', P.pr_banana, 'BANANA PRATA KG', 2.0, 'kg', 1, 15.80),
        makeItem('i_d18', P.pr_ovos, 'OVOS BRANCOS DZ', 1, 'dz', 1, 8.50),
      ],
    },
    {
      id: 'pur_dec_4',
      storeId: 'st_pao',
      date: '2026-12-21',
      totalPaid: 147.80,
      source: 'nfce_photo',
      accessKey: '35261247508411000156650030000991231564738222',
      createdAt: '2026-12-21T20:05:00Z',
      items: [
        makeItem('i_d19', P.pr_cafe, 'CAFE MELITTA 500G', 1, 'g', 500, 29.90),
        makeItem('i_d20', P.pr_azeite, 'AZEITE EXT VIRG 500ML', 1, 'ml', 500, 52.90),
        makeItem('i_d21', P.pr_leite, 'LEITE INT UHT 1L', 3, 'L', 1, 20.70),
        makeItem('i_d22', P.pr_manteiga, 'MANTEIGA TABLETE 200G', 1, 'g', 200, 17.90),
        makeItem('i_d23', P.pr_sabao, 'SABAO PO 1,6KG', 1, 'kg', 1.6, 26.40),
      ],
    },
  ];

  const shoppingList = [
    { id: 'sl_1', productId: 'pr_arroz', name: 'Arroz Branco Tipo 1', category: 'mercearia' as const, quantity: 5, unit: 'kg' as const, checked: false, notes: 'Tipo 1, embalagem econômica', createdAt: '2026-12-24T12:00:00Z' },
    { id: 'sl_2', productId: 'pr_feijao', name: 'Feijão Carioca', category: 'mercearia' as const, quantity: 2, unit: 'kg' as const, checked: false, createdAt: '2026-12-24T12:01:00Z' },
    { id: 'sl_3', productId: 'pr_cafe', name: 'Café Torrado e Moído', category: 'mercearia' as const, quantity: 500, unit: 'g' as const, checked: false, createdAt: '2026-12-24T12:02:00Z' },
    { id: 'sl_4', productId: 'pr_leite', name: 'Leite Integral UHT', category: 'laticinios' as const, quantity: 6, unit: 'L' as const, checked: true, notes: 'Preferir caixa fechada', createdAt: '2026-12-24T12:03:00Z' },
    { id: 'sl_5', productId: 'pr_frango', name: 'Filé de Peito de Frango', category: 'acougue' as const, quantity: 2, unit: 'kg' as const, checked: false, createdAt: '2026-12-24T12:04:00Z' },
    { id: 'sl_6', productId: 'pr_tomate', name: 'Tomate Italiano', category: 'hortifruti' as const, quantity: 1.5, unit: 'kg' as const, checked: false, createdAt: '2026-12-24T12:05:00Z' },
    { id: 'sl_7', productId: 'pr_banana', name: 'Banana Prata', category: 'hortifruti' as const, quantity: 1.5, unit: 'kg' as const, checked: true, createdAt: '2026-12-24T12:06:00Z' },
    { id: 'sl_8', productId: 'pr_detergente', name: 'Detergente Líquido', category: 'limpeza' as const, quantity: 4, unit: 'un' as const, checked: false, createdAt: '2026-12-24T12:07:00Z' },
  ];

  return {
    version: 1,
    isDemoData: true,
    stores,
    products,
    shoppingList,
    purchases,
    monthlyBudget: 800,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyData(): AppData {
  return {
    version: 1,
    isDemoData: false,
    stores: [],
    products: [],
    shoppingList: [],
    purchases: [],
    monthlyBudget: 800,
    updatedAt: new Date().toISOString(),
  };
}
