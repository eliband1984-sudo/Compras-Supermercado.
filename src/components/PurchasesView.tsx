import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import {
  AppData,
  CATEGORIES,
  CategoryId,
  InputUnit,
  Purchase,
  PurchaseItem,
  ShoppingListItem,
} from '../types';
import {
  computeNormalizedPrice,
  formatBRL,
  formatQty,
  formatUnitPrice,
  generateId,
  guessCategory,
  normalizeTextKey,
  unitToBase,
} from '../lib/units';

interface PurchasesViewProps {
  data: AppData;
  prefillItems?: ShoppingListItem[] | null;
  onClearPrefill: () => void;
  onAddPurchase: (
    storeName: string,
    storeCnpj: string | undefined,
    date: string,
    source: Purchase['source'],
    items: Array<{
      canonicalName: string;
      rawDescription: string;
      category: CategoryId;
      quantity: number;
      unit: InputUnit;
      packSize: number;
      totalPaid: number;
      discount?: number;
    }>,
    notes?: string,
  ) => void;
  onDeletePurchase: (id: string) => void;
  onOpenImport: () => void;
}

const SOURCE_LABELS: Record<Purchase['source'], string> = {
  manual: 'Manual',
  nfce_photo: 'Foto NFC-e',
  nfce_qr: 'QR Code NFC-e',
  nfce_xml: 'XML NFC-e',
  list: 'Da lista',
  live_cart: 'Compra ao vivo',
};

const INPUT_UNITS: InputUnit[] = ['kg', 'g', 'L', 'ml', 'un', 'pct', 'cx', 'dz'];

interface ManualLine {
  id: string;
  name: string;
  category: CategoryId;
  quantity: string;
  packSize: string;
  unit: InputUnit;
  totalPaid: string;
}

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!d) return iso;
  return `${d}/${m}/${y}`;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  data,
  prefillItems,
  onClearPrefill,
  onAddPurchase,
  onDeletePurchase,
  onOpenImport,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(
    data.purchases[0]?.id ?? null,
  );
  const [showManual, setShowManual] = useState(Boolean(prefillItems && prefillItems.length > 0));
  const [filterStore, setFilterStore] = useState<string>('all');

  const [storeName, setStoreName] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<ManualLine[]>(() => {
    if (prefillItems && prefillItems.length > 0) {
      return prefillItems.map((it) => ({
        id: generateId('ln'),
        name: it.name,
        category: it.category,
        quantity: '1',
        packSize: String(it.quantity),
        unit: it.unit,
        totalPaid: '',
      }));
    }
    return [
      { id: generateId('ln'), name: '', category: 'mercearia', quantity: '1', packSize: '1', unit: 'kg', totalPaid: '' },
    ];
  });

  // Sync if prefill arrives after mount
  React.useEffect(() => {
    if (prefillItems && prefillItems.length > 0) {
      setLines(
        prefillItems.map((it) => ({
          id: generateId('ln'),
          name: it.name,
          category: it.category,
          quantity: '1',
          packSize: String(it.quantity),
          unit: it.unit,
          totalPaid: '',
        })),
      );
      setShowManual(true);
    }
  }, [prefillItems]);

  const storeMap = useMemo(() => new Map(data.stores.map((s) => [s.id, s])), [data.stores]);
  const productMap = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);

  const sortedPurchases = useMemo(() => {
    return [...data.purchases]
      .filter((p) => (filterStore === 'all' ? true : p.storeId === filterStore))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.purchases, filterStore]);

  const manualTotal = useMemo(() => {
    return lines.reduce((sum, ln) => {
      const val = parseFloat(ln.totalPaid.replace(',', '.'));
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);
  }, [lines]);

  const handleCloseManual = () => {
    setShowManual(false);
    onClearPrefill();
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) return;
    const validLines = lines
      .map((ln) => {
        const total = parseFloat(ln.totalPaid.replace(',', '.'));
        const qty = parseFloat(ln.quantity.replace(',', '.')) || 1;
        const pack = parseFloat(ln.packSize.replace(',', '.')) || 1;
        return {
          canonicalName: ln.name.trim(),
          rawDescription: ln.name.trim().toUpperCase(),
          category: ln.category,
          quantity: qty,
          unit: ln.unit,
          packSize: pack,
          totalPaid: Number.isFinite(total) ? total : 0,
        };
      })
      .filter((ln) => ln.canonicalName.length > 0 && ln.totalPaid > 0);

    if (validLines.length === 0) return;

    const existingStore = data.stores.find(
      (s) => normalizeTextKey(s.name) === normalizeTextKey(storeName),
    );

    onAddPurchase(
      existingStore ? existingStore.name : storeName.trim(),
      existingStore?.cnpj,
      date,
      prefillItems && prefillItems.length > 0 ? 'list' : 'manual',
      validLines,
      notes.trim() || undefined,
    );

    setStoreName('');
    setNotes('');
    setLines([{ id: generateId('ln'), name: '', category: 'mercearia', quantity: '1', packSize: '1', unit: 'kg', totalPaid: '' }]);
    handleCloseManual();
  };

  const updateLine = (id: string, patch: Partial<ManualLine>) => {
    setLines((prev) => prev.map((ln) => (ln.id === id ? { ...ln, ...patch } : ln)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18211C]">Histórico de compras</h1>
          <p className="text-sm text-[#4E5B54] mt-1">
            {data.purchases.length} {data.purchases.length === 1 ? 'compra registrada' : 'compras registradas'}
            <span aria-hidden="true" className="mx-2">·</span>
            {data.stores.length} estabelecimentos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            Importar NFC-e
          </button>
          <button
            type="button"
            onClick={() => setShowManual(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Registrar compra
          </button>
        </div>
      </div>

      {/* Store Filter */}
      {data.stores.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterStore('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer min-h-[36px] ${
              filterStore === 'all'
                ? 'bg-[#16523A] text-white'
                : 'bg-white border border-[#E1E6E2] text-[#4E5B54] hover:text-[#18211C]'
            }`}
          >
            Todos os mercados
          </button>
          {data.stores.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setFilterStore(st.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer min-h-[36px] ${
                filterStore === st.id
                  ? 'bg-[#16523A] text-white'
                  : 'bg-white border border-[#E1E6E2] text-[#4E5B54] hover:text-[#18211C]'
              }`}
            >
              {st.name}
            </button>
          ))}
        </div>
      )}

      {/* Purchases List */}
      {sortedPurchases.length > 0 ? (
        <div className="space-y-3">
          {sortedPurchases.map((purchase) => {
            const store = storeMap.get(purchase.storeId);
            const isExpanded = expandedId === purchase.id;
            return (
              <article
                key={purchase.id}
                className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-4 px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : purchase.id)}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-4 cursor-pointer min-h-[44px]"
                  >
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-semibold text-[#18211C] truncate">
                        {store?.name || 'Estabelecimento'}
                      </h2>
                      <p className="text-xs text-[#4E5B54] mt-0.5">
                        <span className="font-mono tabular-nums">{formatDatePt(purchase.date)}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{purchase.items.length} {purchase.items.length === 1 ? 'item' : 'itens'}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{SOURCE_LABELS[purchase.source]}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-mono tabular-nums text-sm sm:text-base font-semibold text-[#18211C]">
                          {formatBRL(purchase.totalPaid)}
                        </p>
                        {purchase.discountTotal && purchase.discountTotal > 0 && (
                          <p className="font-mono tabular-nums text-[11px] text-[#15803D]">
                            Desc. {formatBRL(purchase.discountTotal)}
                          </p>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[#4E5B54]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#4E5B54]" />
                      )}
                    </div>
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-[#E1E6E2] bg-[#FAFBFB]">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-[#E1E6E2] text-[11px] text-[#4E5B54] font-medium">
                            <th className="px-5 py-2.5">Item</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Qtd.</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Pago</th>
                            <th className="px-5 py-2.5 text-right whitespace-nowrap">Preço normalizado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E1E6E2]">
                          {purchase.items.map((item: PurchaseItem) => {
                            const prod = productMap.get(item.productId);
                            return (
                              <tr key={item.id}>
                                <td className="px-5 py-2.5">
                                  <p className="font-medium text-[#18211C]">
                                    {prod?.canonicalName || item.rawDescription}
                                  </p>
                                  {prod && prod.canonicalName.toUpperCase() !== item.rawDescription.toUpperCase() && (
                                    <p className="text-[11px] text-[#6B7871]">{item.rawDescription}</p>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#4E5B54] whitespace-nowrap">
                                  {formatQty(item.normalizedQty, item.baseUnit)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#18211C] whitespace-nowrap">
                                  {formatBRL(item.totalPaid - (item.discount || 0))}
                                </td>
                                <td className="px-5 py-2.5 text-right font-mono tabular-nums font-medium text-[#16523A] whitespace-nowrap">
                                  {formatUnitPrice(item.normalizedUnitPrice, item.baseUnit)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="px-5 py-3 border-t border-[#E1E6E2] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4E5B54]">
                      <span className="font-mono truncate max-w-full">
                        {purchase.accessKey ? `Chave: ${purchase.accessKey}` : 'Registro sem chave fiscal'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeletePurchase(purchase.id)}
                        className="inline-flex items-center gap-1 text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir compra
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-12 text-center">
          <p className="text-sm font-medium text-[#18211C]">Nenhuma compra registrada</p>
          <p className="text-xs text-[#4E5B54] mt-1">
            Registre manualmente ou importe uma NFC-e por foto, QR Code ou XML.
          </p>
        </div>
      )}

      {/* Manual Purchase Modal */}
      {showManual && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-purchase-title"
        >
          <div className="w-full max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white border border-[#E1E6E2] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E1E6E2] flex items-center justify-between">
              <h2 id="manual-purchase-title" className="text-base font-semibold text-[#18211C]">
                Registrar compra manual
              </h2>
              <button
                type="button"
                onClick={handleCloseManual}
                aria-label="Fechar"
                className="p-2 rounded-lg text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="man-store" className="block text-xs font-medium text-[#4E5B54] mb-1">
                    Estabelecimento
                  </label>
                  <input
                    id="man-store"
                    type="text"
                    required
                    list="existing-stores"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Ex.: Atacadão, Assaí, Carrefour..."
                    className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2.5 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A]"
                  />
                  <datalist id="existing-stores">
                    {data.stores.map((st) => (
                      <option key={st.id} value={st.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="man-date" className="block text-xs font-medium text-[#4E5B54] mb-1">
                    Data da compra
                  </label>
                  <input
                    id="man-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2.5 font-mono text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A]"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#4E5B54]">Itens comprados</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        { id: generateId('ln'), name: '', category: 'mercearia', quantity: '1', packSize: '1', unit: 'kg', totalPaid: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#16523A] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar linha
                  </button>
                </div>

                {lines.map((ln) => {
                  const qty = parseFloat(ln.quantity.replace(',', '.')) || 1;
                  const pack = parseFloat(ln.packSize.replace(',', '.')) || 1;
                  const paid = parseFloat(ln.totalPaid.replace(',', '.')) || 0;
                  const norm = computeNormalizedPrice(qty, pack, ln.unit, paid);

                  return (
                    <div
                      key={ln.id}
                      className="rounded-xl border border-[#E1E6E2] p-3 bg-[#FAFBFB] space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          placeholder="Produto (ex.: Arroz Branco Tipo 1)"
                          value={ln.name}
                          onChange={(e) =>
                            updateLine(ln.id, {
                              name: e.target.value,
                              category: e.target.value.length >= 3 ? guessCategory(e.target.value) : ln.category,
                            })
                          }
                          className="sm:col-span-6 rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-sm min-h-[40px]"
                        />
                        <select
                          value={ln.category}
                          onChange={(e) => updateLine(ln.id, { category: e.target.value as CategoryId })}
                          className="sm:col-span-4 rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-2 text-sm min-h-[40px]"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={lines.length === 1}
                          onClick={() => setLines((prev) => prev.filter((item) => item.id !== ln.id))}
                          aria-label="Remover item"
                          className="sm:col-span-2 inline-flex items-center justify-center rounded-lg border border-[#E1E6E2] bg-white text-[#6B7871] hover:text-[#B91C1C] disabled:opacity-40 min-h-[40px] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                        <div>
                          <label className="block text-[11px] text-[#4E5B54] mb-0.5">Qtd. unid.</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={ln.quantity}
                            onChange={(e) => updateLine(ln.id, { quantity: e.target.value })}
                            className="w-full rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-1.5 font-mono text-xs min-h-[36px]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#4E5B54] mb-0.5">Embalagem</label>
                          <div className="flex gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={ln.packSize}
                              onChange={(e) => updateLine(ln.id, { packSize: e.target.value })}
                              className="w-full rounded-lg border border-[#E1E6E2] bg-white px-2 py-1.5 font-mono text-xs min-h-[36px]"
                            />
                            <select
                              value={ln.unit}
                              onChange={(e) => updateLine(ln.id, { unit: e.target.value as InputUnit })}
                              className="rounded-lg border border-[#E1E6E2] bg-white px-1.5 py-1.5 text-xs min-h-[36px]"
                            >
                              {INPUT_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#4E5B54] mb-0.5">Total pago (R$)</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="0,00"
                            value={ln.totalPaid}
                            onChange={(e) => updateLine(ln.id, { totalPaid: e.target.value })}
                            className="w-full rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-1.5 font-mono text-xs min-h-[36px]"
                          />
                        </div>
                        <div className="text-right py-1.5">
                          <span className="block text-[11px] text-[#4E5B54]">Normalizado</span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-[#16523A]">
                            {paid > 0 ? formatUnitPrice(norm.normalizedUnitPrice, unitToBase(ln.unit)) : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="man-notes" className="block text-xs font-medium text-[#4E5B54] mb-1">
                  Observações (opcional)
                </label>
                <input
                  id="man-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Promoção clube de fidelidade"
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-4 border-t border-[#E1E6E2] flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#4E5B54]">Total da compra</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-[#18211C]">
                    {formatBRL(manualTotal)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCloseManual}
                    className="rounded-lg border border-[#E1E6E2] px-4 py-2.5 text-sm font-medium text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer min-h-[44px]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#16523A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] cursor-pointer min-h-[44px]"
                  >
                    Salvar compra
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
