import {
  AppData,
  BaseUnit,
  CATEGORY_MAP,
  CategoryId,
  Product,
  Store,
} from '../types';
import { normalizeTextKey, round } from './units';

export interface MonthlySpendPoint {
  month: string;       // YYYY-MM
  label: string;       // Out/26
  total: number;
  purchaseCount: number;
  byCategory: Record<string, number>;
}

export interface ItemVariationRow {
  product: Product;
  currentAvg: number;
  prevAvg: number;
  deltaBRL: number;
  deltaPct: number;
  baseUnit: BaseUnit;
  currentMonth: string;
  prevMonth: string;
  cheapestStore: string;
  cheapestPrice: number;
}

export interface CategoryVariationRow {
  categoryId: CategoryId;
  categoryLabel: string;
  color: string;
  currentSpend: number;
  prevSpend: number;
  spendDeltaBRL: number;
  spendDeltaPct: number;
  avgPriceDeltaPct: number;
  itemCount: number;
}

export interface ItemStoreRanking {
  product: Product;
  rows: Array<{
    store: Store;
    latestPrice: number;
    avgPrice: number;
    lastDate: string;
    diffFromBestPct: number;
    diffFromBestBRL: number;
    samples: number;
  }>;
  bestPrice: number;
  worstPrice: number;
  potentialSavingsPct: number;
}

export interface BasketStoreRanking {
  store: Store;
  totalEstimated: number;
  matchedCount: number;
  totalBasketCount: number;
  coveragePct: number;
  missingItems: string[];
  breakdown: Array<{
    name: string;
    qty: number;
    unit: string;
    unitPrice: number;
    subtotal: number;
  }>;
  diffFromBestBRL: number;
}

const MONTH_NAMES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-');
  const idx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${MONTH_NAMES_PT[idx]}/${y.slice(2)}`;
}

export function getAvailableMonths(data: AppData): string[] {
  const set = new Set<string>();
  for (const p of data.purchases) {
    if (p.date && p.date.length >= 7) {
      set.add(p.date.slice(0, 7));
    }
  }
  return Array.from(set).sort();
}

export function getMonthlySeries(data: AppData): MonthlySpendPoint[] {
  const map = new Map<string, MonthlySpendPoint>();
  const productMap = new Map(data.products.map((p) => [p.id, p]));

  for (const purchase of data.purchases) {
    const month = purchase.date.slice(0, 7);
    if (!map.has(month)) {
      map.set(month, {
        month,
        label: formatMonthLabel(month),
        total: 0,
        purchaseCount: 0,
        byCategory: {},
      });
    }
    const point = map.get(month)!;
    point.total = round(point.total + purchase.totalPaid, 2);
    point.purchaseCount += 1;

    for (const item of purchase.items) {
      const prod = productMap.get(item.productId);
      const cat = prod?.category || 'outros';
      const net = item.totalPaid - (item.discount || 0);
      point.byCategory[cat] = round((point.byCategory[cat] || 0) + net, 2);
    }
  }

  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function getItemVariations(data: AppData, targetMonth?: string): ItemVariationRow[] {
  const months = getAvailableMonths(data);
  if (months.length < 2) return [];

  const currentMonth = targetMonth && months.includes(targetMonth)
    ? targetMonth
    : months[months.length - 1];
  const currentIdx = months.indexOf(currentMonth);
  if (currentIdx <= 0) return [];
  const prevMonth = months[currentIdx - 1];

  const storeMap = new Map(data.stores.map((s) => [s.id, s]));
  const productMap = new Map(data.products.map((p) => [p.id, p]));

  const curPrices = new Map<string, number[]>();
  const prevPrices = new Map<string, number[]>();
  const cheapest = new Map<string, { price: number; storeName: string }>();

  for (const purchase of data.purchases) {
    const m = purchase.date.slice(0, 7);
    const storeName = storeMap.get(purchase.storeId)?.name || 'Mercado';
    for (const item of purchase.items) {
      if (item.normalizedUnitPrice <= 0) continue;
      if (m === currentMonth) {
        const arr = curPrices.get(item.productId) || [];
        arr.push(item.normalizedUnitPrice);
        curPrices.set(item.productId, arr);

        const existing = cheapest.get(item.productId);
        if (!existing || item.normalizedUnitPrice < existing.price) {
          cheapest.set(item.productId, { price: item.normalizedUnitPrice, storeName });
        }
      } else if (m === prevMonth) {
        const arr = prevPrices.get(item.productId) || [];
        arr.push(item.normalizedUnitPrice);
        prevPrices.set(item.productId, arr);
      }
    }
  }

  const rows: ItemVariationRow[] = [];
  for (const [productId, cArr] of curPrices.entries()) {
    const pArr = prevPrices.get(productId);
    const product = productMap.get(productId);
    if (!pArr || !pArr.length || !product) continue;

    const currentAvg = cArr.reduce((a, b) => a + b, 0) / cArr.length;
    const prevAvg = pArr.reduce((a, b) => a + b, 0) / pArr.length;
    if (prevAvg <= 0) continue;

    const deltaBRL = currentAvg - prevAvg;
    const deltaPct = (deltaBRL / prevAvg) * 100;
    const ch = cheapest.get(productId);

    rows.push({
      product,
      currentAvg: round(currentAvg, 2),
      prevAvg: round(prevAvg, 2),
      deltaBRL: round(deltaBRL, 2),
      deltaPct: round(deltaPct, 1),
      baseUnit: product.baseUnit,
      currentMonth,
      prevMonth,
      cheapestStore: ch?.storeName || '-',
      cheapestPrice: round(ch?.price || currentAvg, 2),
    });
  }

  return rows.sort((a, b) => b.deltaPct - a.deltaPct);
}

export function getCategoryVariations(data: AppData, targetMonth?: string): CategoryVariationRow[] {
  const months = getAvailableMonths(data);
  if (months.length === 0) return [];

  const currentMonth = targetMonth && months.includes(targetMonth)
    ? targetMonth
    : months[months.length - 1];
  const currentIdx = months.indexOf(currentMonth);
  const prevMonth = currentIdx > 0 ? months[currentIdx - 1] : null;

  const productMap = new Map(data.products.map((p) => [p.id, p]));
  const itemVars = getItemVariations(data, currentMonth);

  const curSpend = new Map<CategoryId, number>();
  const prevSpend = new Map<CategoryId, number>();

  for (const p of data.purchases) {
    const m = p.date.slice(0, 7);
    if (m !== currentMonth && m !== prevMonth) continue;
    for (const item of p.items) {
      const cat: CategoryId = productMap.get(item.productId)?.category || 'outros';
      const net = item.totalPaid - (item.discount || 0);
      if (m === currentMonth) {
        curSpend.set(cat, (curSpend.get(cat) || 0) + net);
      } else if (m === prevMonth) {
        prevSpend.set(cat, (prevSpend.get(cat) || 0) + net);
      }
    }
  }

  const allCats = new Set<CategoryId>([
    ...Array.from(curSpend.keys()),
    ...Array.from(prevSpend.keys()),
  ]);

  const rows: CategoryVariationRow[] = [];
  for (const cat of allCats) {
    const cs = curSpend.get(cat) || 0;
    const ps = prevSpend.get(cat) || 0;
    const meta = CATEGORY_MAP[cat] || CATEGORY_MAP.outros;
    const catItems = itemVars.filter((v) => v.product.category === cat);
    const avgPriceDeltaPct = catItems.length
      ? catItems.reduce((s, v) => s + v.deltaPct, 0) / catItems.length
      : 0;

    rows.push({
      categoryId: cat,
      categoryLabel: meta.label,
      color: meta.color,
      currentSpend: round(cs, 2),
      prevSpend: round(ps, 2),
      spendDeltaBRL: round(cs - ps, 2),
      spendDeltaPct: ps > 0 ? round(((cs - ps) / ps) * 100, 1) : 0,
      avgPriceDeltaPct: round(avgPriceDeltaPct, 1),
      itemCount: catItems.length,
    });
  }

  return rows.sort((a, b) => b.currentSpend - a.currentSpend);
}

export function getStoreRankingByItem(data: AppData, productId: string): ItemStoreRanking | null {
  const product = data.products.find((p) => p.id === productId);
  if (!product) return null;

  const storeMap = new Map(data.stores.map((s) => [s.id, s]));
  const byStore = new Map<string, Array<{ price: number; date: string }>>();

  for (const purchase of data.purchases) {
    for (const item of purchase.items) {
      if (item.productId !== productId || item.normalizedUnitPrice <= 0) continue;
      const arr = byStore.get(purchase.storeId) || [];
      arr.push({ price: item.normalizedUnitPrice, date: purchase.date });
      byStore.set(purchase.storeId, arr);
    }
  }

  if (byStore.size === 0) return null;

  const entries = Array.from(byStore.entries()).map(([storeId, records]) => {
    records.sort((a, b) => b.date.localeCompare(a.date));
    const latest = records[0];
    const avg = records.reduce((s, r) => s + r.price, 0) / records.length;
    return {
      store: storeMap.get(storeId) || { id: storeId, name: 'Mercado' },
      latestPrice: round(latest.price, 2),
      avgPrice: round(avg, 2),
      lastDate: latest.date,
      samples: records.length,
      diffFromBestPct: 0,
      diffFromBestBRL: 0,
    };
  });

  entries.sort((a, b) => a.latestPrice - b.latestPrice);
  const bestPrice = entries[0].latestPrice;
  const worstPrice = entries[entries.length - 1].latestPrice;

  for (const e of entries) {
    e.diffFromBestBRL = round(e.latestPrice - bestPrice, 2);
    e.diffFromBestPct = bestPrice > 0 ? round(((e.latestPrice - bestPrice) / bestPrice) * 100, 1) : 0;
  }

  return {
    product,
    rows: entries,
    bestPrice,
    worstPrice,
    potentialSavingsPct: worstPrice > 0 ? round(((worstPrice - bestPrice) / worstPrice) * 100, 1) : 0,
  };
}

export function getStoreRankingByBasket(
  data: AppData,
  mode: 'list' | 'common',
): BasketStoreRanking[] {
  const productMap = new Map(data.products.map((p) => [p.id, p]));

  // Build latest normalized unit price per (storeId, productId)
  const priceIndex = new Map<string, Map<string, { price: number; date: string }>>();
  for (const purchase of data.purchases) {
    if (!priceIndex.has(purchase.storeId)) {
      priceIndex.set(purchase.storeId, new Map());
    }
    const storePrices = priceIndex.get(purchase.storeId)!;
    for (const item of purchase.items) {
      if (item.normalizedUnitPrice <= 0) continue;
      const existing = storePrices.get(item.productId);
      if (!existing || purchase.date >= existing.date) {
        storePrices.set(item.productId, { price: item.normalizedUnitPrice, date: purchase.date });
      }
    }
  }

  // Target basket items
  let basket: Array<{ productId: string; name: string; baseQty: number; baseUnit: BaseUnit }> = [];

  if (mode === 'list' && data.shoppingList.length > 0) {
    for (const li of data.shoppingList) {
      let prod = li.productId ? productMap.get(li.productId) : undefined;
      if (!prod) {
        const key = normalizeTextKey(li.name);
        prod = data.products.find(
          (p) =>
            normalizeTextKey(p.canonicalName).includes(key) ||
            key.includes(normalizeTextKey(p.canonicalName)) ||
            p.aliases.some((a) => normalizeTextKey(a).includes(key) || key.includes(normalizeTextKey(a))),
        );
      }
      if (!prod) continue;
      let baseQty = li.quantity;
      if (li.unit === 'g' && prod.baseUnit === 'kg') baseQty = li.quantity / 1000;
      else if (li.unit === 'ml' && prod.baseUnit === 'L') baseQty = li.quantity / 1000;
      else if (li.unit === 'dz' && prod.baseUnit === 'un') baseQty = li.quantity * 12;

      basket.push({
        productId: prod.id,
        name: prod.canonicalName,
        baseQty: Math.max(0.1, baseQty),
        baseUnit: prod.baseUnit,
      });
    }
  }

  if (basket.length === 0) {
    // Fallback to common basket: products appearing in >= 2 stores
    const storeCoverage = new Map<string, number>();
    for (const sp of priceIndex.values()) {
      for (const pid of sp.keys()) {
        storeCoverage.set(pid, (storeCoverage.get(pid) || 0) + 1);
      }
    }
    basket = Array.from(storeCoverage.entries())
      .filter(([, count]) => count >= 2)
      .slice(0, 10)
      .map(([pid]) => {
        const p = productMap.get(pid)!;
        return {
          productId: pid,
          name: p.canonicalName,
          baseQty: p.defaultPackSize && (p.defaultInputUnit === p.baseUnit) ? p.defaultPackSize : 1,
          baseUnit: p.baseUnit,
        };
      });
  }

  if (basket.length === 0) return [];

  const rankings: BasketStoreRanking[] = [];
  for (const store of data.stores) {
    const storePrices = priceIndex.get(store.id);
    if (!storePrices || storePrices.size === 0) continue;

    let totalEstimated = 0;
    const missingItems: string[] = [];
    const breakdown: BasketStoreRanking['breakdown'] = [];

    for (const b of basket) {
      const rec = storePrices.get(b.productId);
      if (!rec) {
        missingItems.push(b.name);
        continue;
      }
      const subtotal = round(rec.price * b.baseQty, 2);
      totalEstimated += subtotal;
      breakdown.push({
        name: b.name,
        qty: round(b.baseQty, 2),
        unit: b.baseUnit,
        unitPrice: round(rec.price, 2),
        subtotal,
      });
    }

    if (breakdown.length === 0) continue;

    rankings.push({
      store,
      totalEstimated: round(totalEstimated, 2),
      matchedCount: breakdown.length,
      totalBasketCount: basket.length,
      coveragePct: round((breakdown.length / basket.length) * 100, 0),
      missingItems,
      breakdown,
      diffFromBestBRL: 0,
    });
  }

  // Sort primarily by coverage (at least 60% first), then lowest comparable total
  rankings.sort((a, b) => {
    const aComparable = a.matchedCount / a.totalBasketCount >= 0.6;
    const bComparable = b.matchedCount / b.totalBasketCount >= 0.6;
    if (aComparable !== bComparable) return aComparable ? -1 : 1;
    const aAvgPerItem = a.totalEstimated / a.matchedCount;
    const bAvgPerItem = b.totalEstimated / b.matchedCount;
    return aAvgPerItem - bAvgPerItem;
  });

  if (rankings.length > 0) {
    const best = rankings[0].totalEstimated;
    for (const r of rankings) {
      r.diffFromBestBRL = round(r.totalEstimated - best, 2);
    }
  }

  return rankings;
}

export function getBestStoreOpportunities(data: AppData): Array<{
  productName: string;
  productId: string;
  bestStore: string;
  bestPrice: number;
  worstStore: string;
  worstPrice: number;
  savingsPct: number;
  baseUnit: BaseUnit;
}> {
  const opps = [];
  for (const prod of data.products) {
    const ranking = getStoreRankingByItem(data, prod.id);
    if (!ranking || ranking.rows.length < 2) continue;
    if (ranking.potentialSavingsPct < 4) continue;
    opps.push({
      productName: prod.canonicalName,
      productId: prod.id,
      bestStore: ranking.rows[0].store.name,
      bestPrice: ranking.bestPrice,
      worstStore: ranking.rows[ranking.rows.length - 1].store.name,
      worstPrice: ranking.worstPrice,
      savingsPct: ranking.potentialSavingsPct,
      baseUnit: prod.baseUnit,
    });
  }
  return opps.sort((a, b) => b.savingsPct - a.savingsPct);
}

export interface FrequentItemStats {
  product: Product;
  purchaseCount: number;
  lastDate: string | null;
  daysSinceLast: number | null;
  avgIntervalDays: number | null;
  isDueSoon: boolean;
  lastPrice: number | null;
  lastStoreName: string | null;
  bestPrice: number | null;
  bestStoreName: string | null;
}

export function getFrequentItems(data: AppData): FrequentItemStats[] {
  const storeMap = new Map(data.stores.map((s) => [s.id, s.name]));
  const historyMap = new Map<
    string,
    Array<{ date: string; price: number; storeName: string }>
  >();

  for (const purchase of data.purchases) {
    const storeName = storeMap.get(purchase.storeId) || 'Mercado';
    for (const item of purchase.items) {
      const arr = historyMap.get(item.productId) || [];
      arr.push({
        date: purchase.date,
        price: item.normalizedUnitPrice,
        storeName,
      });
      historyMap.set(item.productId, arr);
    }
  }

  const now = Date.now();
  const msPerDay = 86_400_000;

  const stats: FrequentItemStats[] = data.products.map((product) => {
    const records = (historyMap.get(product.id) || []).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const uniqueDates = Array.from(new Set(records.map((r) => r.date))).sort();
    const purchaseCount = uniqueDates.length;

    let avgIntervalDays: number | null = null;
    if (uniqueDates.length >= 2) {
      let totalDays = 0;
      for (let i = 1; i < uniqueDates.length; i++) {
        const diff =
          (new Date(uniqueDates[i]).getTime() -
            new Date(uniqueDates[i - 1]).getTime()) /
          msPerDay;
        totalDays += Math.max(1, diff);
      }
      avgIntervalDays = Math.round(totalDays / (uniqueDates.length - 1));
    }

    const last = records.length > 0 ? records[records.length - 1] : null;
    const daysSinceLast = last
      ? Math.max(0, Math.floor((now - new Date(last.date).getTime()) / msPerDay))
      : null;

    const isDueSoon =
      avgIntervalDays !== null &&
      daysSinceLast !== null &&
      daysSinceLast >= Math.max(5, Math.round(avgIntervalDays * 0.75));

    let best: { price: number; storeName: string } | null = null;
    for (const r of records) {
      if (r.price > 0 && (!best || r.price < best.price)) {
        best = { price: r.price, storeName: r.storeName };
      }
    }

    return {
      product,
      purchaseCount,
      lastDate: last?.date || null,
      daysSinceLast,
      avgIntervalDays,
      isDueSoon,
      lastPrice: last ? round(last.price, 2) : null,
      lastStoreName: last?.storeName || null,
      bestPrice: best ? round(best.price, 2) : null,
      bestStoreName: best?.storeName || null,
    };
  });

  return stats.sort((a, b) => {
    if (Boolean(a.product.favorite) !== Boolean(b.product.favorite)) {
      return a.product.favorite ? -1 : 1;
    }
    if (a.isDueSoon !== b.isDueSoon) return a.isDueSoon ? -1 : 1;
    if (b.purchaseCount !== a.purchaseCount) return b.purchaseCount - a.purchaseCount;
    return a.product.canonicalName.localeCompare(b.product.canonicalName);
  });
}

export interface ProductPricePoint {
  date: string;
  label: string;
  price: number;
  storeName: string;
  storeId: string;
  rawDescription: string;
  normalizedQty: number;
  baseUnit: BaseUnit;
}

export function getProductPriceHistory(
  data: AppData,
  productId: string,
): ProductPricePoint[] {
  const storeMap = new Map(data.stores.map((s) => [s.id, s.name]));
  const points: ProductPricePoint[] = [];

  for (const purchase of data.purchases) {
    for (const item of purchase.items) {
      if (item.productId !== productId || item.normalizedUnitPrice <= 0) continue;
      const [, m, d] = purchase.date.split('-');
      points.push({
        date: purchase.date,
        label: `${d}/${m}`,
        price: round(item.normalizedUnitPrice, 2),
        storeName: storeMap.get(purchase.storeId) || 'Mercado',
        storeId: purchase.storeId,
        rawDescription: item.rawDescription,
        normalizedQty: item.normalizedQty,
        baseUnit: item.baseUnit,
      });
    }
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

