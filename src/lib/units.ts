import { BaseUnit, CategoryId, InputUnit } from '../types';

export function unitToBase(unit: InputUnit): BaseUnit {
  if (unit === 'kg' || unit === 'g') return 'kg';
  if (unit === 'L' || unit === 'ml') return 'L';
  return 'un';
}

export function normalizeQuantity(quantity: number, packSize: number, unit: InputUnit): {
  normalizedQty: number;
  baseUnit: BaseUnit;
} {
  const safeQty = Math.max(0.0001, Number.isFinite(quantity) ? quantity : 1);
  const safePack = Math.max(0.0001, Number.isFinite(packSize) ? packSize : 1);
  const total = safeQty * safePack;

  switch (unit) {
    case 'g':
      return { normalizedQty: total / 1000, baseUnit: 'kg' };
    case 'kg':
      return { normalizedQty: total, baseUnit: 'kg' };
    case 'ml':
      return { normalizedQty: total / 1000, baseUnit: 'L' };
    case 'L':
      return { normalizedQty: total, baseUnit: 'L' };
    case 'dz':
      return { normalizedQty: total * 12, baseUnit: 'un' };
    case 'un':
    case 'pct':
    case 'cx':
    default:
      return { normalizedQty: total, baseUnit: 'un' };
  }
}

export function computeNormalizedPrice(
  quantity: number,
  packSize: number,
  unit: InputUnit,
  totalPaid: number,
  discount = 0,
): {
  normalizedQty: number;
  normalizedUnitPrice: number;
  baseUnit: BaseUnit;
} {
  const { normalizedQty, baseUnit } = normalizeQuantity(quantity, packSize, unit);
  const net = Math.max(0, (Number.isFinite(totalPaid) ? totalPaid : 0) - (Number.isFinite(discount) ? discount : 0));
  return {
    normalizedQty: round(normalizedQty, 4),
    normalizedUnitPrice: normalizedQty > 0 ? round(net / normalizedQty, 4) : 0,
    baseUnit,
  };
}

export function round(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatUnitPrice(value: number, baseUnit: BaseUnit): string {
  return `${formatBRL(value)}/${baseUnit}`;
}

export function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1).replace('.', ',')}%`;
}

export function formatSignedBRL(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatBRL(Math.abs(value))}`;
}

export function formatQty(qty: number, unit: string): string {
  const formatted = Number.isInteger(qty)
    ? String(qty)
    : qty.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return `${formatted} ${unit}`;
}

export function normalizeTextKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectPackFromDescription(desc: string): { packSize: number; unit: InputUnit } | null {
  const upper = desc.toUpperCase().replace(',', '.');
  const kgMatch = upper.match(/(\d+(?:\.\d+)?)\s*KG\b/);
  if (kgMatch) return { packSize: parseFloat(kgMatch[1]), unit: 'kg' };

  const gMatch = upper.match(/(\d+(?:\.\d+)?)\s*G(?:R|RS)?\b/);
  if (gMatch) return { packSize: parseFloat(gMatch[1]), unit: 'g' };

  const lMatch = upper.match(/(\d+(?:\.\d+)?)\s*(?:LT|L)\b/);
  if (lMatch) return { packSize: parseFloat(lMatch[1]), unit: 'L' };

  const mlMatch = upper.match(/(\d+(?:\.\d+)?)\s*ML\b/);
  if (mlMatch) return { packSize: parseFloat(mlMatch[1]), unit: 'ml' };

  const dzMatch = upper.match(/(\d+)\s*DZ\b/);
  if (dzMatch) return { packSize: parseFloat(dzMatch[1]), unit: 'dz' };

  return null;
}

export function guessCategory(name: string): CategoryId {
  const k = normalizeTextKey(name);
  if (/arroz|feijao|macarrao|massa|oleo|azeite|acucar|sal\b|farinha|cafe|molho|extrato|aveia|biscoito|bolacha|enlatado|milho|ervilha/.test(k)) return 'mercearia';
  if (/banana|maca|laranja|limao|tomate|cebola|alho|batata|cenoura|alface|couve|brocolis|mamao|abacate|morango|fruta|verdura|legume/.test(k)) return 'hortifruti';
  if (/frango|peito|carne|alcatra|patinho|acem|contrafile|picanha|linguica|porco|suino|bovina|peixe|tilapia|salmao|ovo/.test(k)) return 'acougue';
  if (/leite|queijo|mussarela|prato|requeijao|manteiga|margarina|iogurte|creme de leite|leite condensado/.test(k)) return 'laticinios';
  if (/pao|bolo|torrada|croissant|bisnaguinha|brioche|sonho/.test(k)) return 'padaria';
  if (/agua|suco|refrigerante|cerveja|vinho|energetico|cha|isotonic/.test(k)) return 'bebidas';
  if (/sabao|detergente|amaciante|agua sanitaria|desinfetante|esponja|papel toalha|saco de lixo|multiuso|alvejante/.test(k)) return 'limpeza';
  if (/shampoo|condicionador|sabonete|creme dental|pasta de dente|escova|desodorante|papel higienico|algodao/.test(k)) return 'higiene';
  if (/congelad|sorvete|pizza|lasanha|hamburguer|nugget|polpa|batata frita/.test(k)) return 'congelados';
  return 'outros';
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
