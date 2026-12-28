import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, ShoppingBag, Star, Trash2 } from 'lucide-react';
import {
  AppData,
  CATEGORIES,
  CATEGORY_MAP,
  CategoryId,
  InputUnit,
  Product,
  ShoppingListItem,
} from '../types';
import { getFrequentItems } from '../lib/analytics';
import {
  formatQty,
  formatUnitPrice,
  generateId,
  guessCategory,
  normalizeTextKey,
  unitToBase,
} from '../lib/units';

interface ShoppingListViewProps {
  data: AppData;
  onAddItem: (item: ShoppingListItem) => void;
  onBulkAddItems: (items: ShoppingListItem[]) => void;
  onToggleItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearChecked: () => void;
  onConvertCheckedToPurchase: (items: ShoppingListItem[]) => void;
  onToggleFavorite: (productId: string) => void;
  onUpdateBarcode: (productId: string, barcode: string) => void;
  onAddCatalogProduct: (product: Product) => void;
}

const INPUT_UNITS: InputUnit[] = ['un', 'kg', 'g', 'L', 'ml', 'pct', 'cx', 'dz'];

export const ShoppingListView: React.FC<ShoppingListViewProps> = ({
  data,
  onAddItem,
  onBulkAddItems,
  onToggleItem,
  onDeleteItem,
  onClearChecked,
  onConvertCheckedToPurchase,
  onToggleFavorite,
  onUpdateBarcode,
  onAddCatalogProduct,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'catalog'>('list');

  // List add form
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<InputUnit>('un');
  const [category, setCategory] = useState<CategoryId>('mercearia');
  const [notes, setNotes] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | CategoryId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'checked'>('all');

  // Frequent DB search & barcode edit
  const [catalogSearch, setCatalogSearch] = useState('');
  const [editingBarcodeId, setEditingBarcodeId] = useState<string | null>(null);
  const [barcodeDraft, setBarcodeDraft] = useState('');
  const [newProdName, setNewProdName] = useState('');
  const [newProdBarcode, setNewProdBarcode] = useState('');
  const [newProdPack, setNewProdPack] = useState('1');
  const [newProdUnit, setNewProdUnit] = useState<InputUnit>('un');
  const [newProdCat, setNewProdCat] = useState<CategoryId>('mercearia');

  const frequentItems = useMemo(() => getFrequentItems(data), [data]);

  const filteredCatalog = useMemo(() => {
    const q = normalizeTextKey(catalogSearch);
    return frequentItems.filter((entry) => {
      if (filterCat !== 'all' && entry.product.category !== filterCat) return false;
      if (!q) return true;
      return (
        normalizeTextKey(entry.product.canonicalName).includes(q) ||
        (entry.product.barcode && entry.product.barcode.includes(catalogSearch.trim()))
      );
    });
  }, [frequentItems, catalogSearch, filterCat]);

  const inListProductIds = useMemo(() => {
    const set = new Set<string>();
    for (const item of data.shoppingList) {
      if (item.productId) set.add(item.productId);
    }
    return set;
  }, [data.shoppingList]);

  const dueSoonNotInList = useMemo(
    () => frequentItems.filter((f) => (f.isDueSoon || f.product.favorite) && !inListProductIds.has(f.product.id)),
    [frequentItems, inListProductIds],
  );

  const suggestions = useMemo(() => {
    const q = normalizeTextKey(name);
    if (q.length < 2) return [];
    return data.products
      .filter((p) => normalizeTextKey(p.canonicalName).includes(q))
      .slice(0, 4);
  }, [data.products, name]);

  const filteredItems = useMemo(() => {
    return data.shoppingList.filter((item) => {
      if (filterCat !== 'all' && item.category !== filterCat) return false;
      if (statusFilter === 'pending' && item.checked) return false;
      if (statusFilter === 'checked' && !item.checked) return false;
      return true;
    });
  }, [data.shoppingList, filterCat, statusFilter]);

  const checkedItems = useMemo(
    () => data.shoppingList.filter((i) => i.checked),
    [data.shoppingList],
  );

  const grouped = useMemo(() => {
    const map = new Map<CategoryId, ShoppingListItem[]>();
    for (const item of filteredItems) {
      const arr = map.get(item.category) || [];
      arr.push(item);
      map.set(item.category, arr);
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const qtyNum = Math.max(0.01, parseFloat(quantity.replace(',', '.')) || 1);
    const matchedProd = data.products.find(
      (p) => normalizeTextKey(p.canonicalName) === normalizeTextKey(trimmed),
    );

    onAddItem({
      id: generateId('sl'),
      productId: matchedProd?.id,
      name: trimmed,
      category,
      quantity: qtyNum,
      unit,
      checked: false,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });

    setName('');
    setQuantity('1');
    setNotes('');
  };

  const handleQuickAddFromCatalog = (product: Product) => {
    onAddItem({
      id: generateId('sl'),
      productId: product.id,
      name: product.canonicalName,
      category: product.category,
      quantity: product.defaultPackSize || 1,
      unit: product.defaultInputUnit || 'un',
      checked: false,
      createdAt: new Date().toISOString(),
    });
  };

  const handleAddSuggestedToList = () => {
    if (dueSoonNotInList.length === 0) return;
    const items: ShoppingListItem[] = dueSoonNotInList.slice(0, 8).map((f) => ({
      id: generateId('sl'),
      productId: f.product.id,
      name: f.product.canonicalName,
      category: f.product.category,
      quantity: f.product.defaultPackSize || 1,
      unit: f.product.defaultInputUnit || 'un',
      checked: false,
      createdAt: new Date().toISOString(),
    }));
    onBulkAddItems(items);
  };

  const handleCreateCatalogProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProdName.trim();
    if (!trimmed) return;
    onAddCatalogProduct({
      id: generateId('pr'),
      canonicalName: trimmed,
      category: newProdCat,
      baseUnit: unitToBase(newProdUnit),
      aliases: [trimmed.toUpperCase()],
      defaultPackSize: Math.max(0.01, parseFloat(newProdPack.replace(',', '.')) || 1),
      defaultInputUnit: newProdUnit,
      barcode: newProdBarcode.trim() || undefined,
      favorite: true,
    });
    setNewProdName('');
    setNewProdBarcode('');
    setNewProdPack('1');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18211C]">
            {viewMode === 'list' ? 'Lista de compras' : 'Banco de itens frequentes'}
          </h1>
          <p className="text-sm text-[#4E5B54] mt-1">
            {viewMode === 'list'
              ? `${data.shoppingList.length - checkedItems.length} itens pendentes · ${checkedItems.length} marcados como comprados`
              : `${data.products.length} produtos cadastrados localmente com histórico de preço e código de barras`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap min-h-[36px] ${
                viewMode === 'list' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
              }`}
            >
              Minha lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap min-h-[36px] ${
                viewMode === 'catalog' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
              }`}
            >
              Frequentes ({data.products.length})
            </button>
          </div>

          {viewMode === 'list' && checkedItems.length > 0 && (
            <button
              type="button"
              onClick={() => onConvertCheckedToPurchase(checkedItems)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-[#103F2C] transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              Registrar comprados ({checkedItems.length})
            </button>
          )}
        </div>
      </div>

      {viewMode === 'list' ? (
        <>
          {/* Smart suggestion strip from frequent database */}
          {dueSoonNotInList.length > 0 && (
            <div className="rounded-2xl bg-[#EAF2EE]/70 border border-[#16523A]/15 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#18211C]">
                <strong>{dueSoonNotInList.length} {dueSoonNotInList.length === 1 ? 'item frequente está' : 'itens frequentes estão'} fora da lista:</strong>{' '}
                <span className="text-[#4E5B54]">
                  {dueSoonNotInList.slice(0, 3).map((f) => f.product.canonicalName).join(', ')}
                  {dueSoonNotInList.length > 3 ? '…' : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddSuggestedToList}
                  className="rounded-lg bg-[#16523A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#103F2C] cursor-pointer whitespace-nowrap min-h-[34px]"
                >
                  Adicionar sugeridos
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('catalog')}
                  className="text-xs font-medium text-[#16523A] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Ver banco
                </button>
              </div>
            </div>
          )}

          {/* Add Item Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white border border-[#E1E6E2] p-5 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <label htmlFor="list-name" className="block text-xs font-medium text-[#4E5B54] mb-1">
                  Produto
                </label>
                <input
                  id="list-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    const v = e.target.value;
                    setName(v);
                    if (v.length >= 3) {
                      setCategory(guessCategory(v));
                    }
                  }}
                  placeholder="Ex.: Arroz Branco Tipo 1"
                  className="w-full rounded-lg border border-[#E1E6E2] bg-white px-3 py-2.5 text-sm text-[#18211C] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A] min-h-[44px]"
                />
                {suggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-[#E1E6E2] bg-white shadow-lg overflow-hidden">
                    {suggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setName(s.canonicalName);
                          setCategory(s.category);
                          setUnit(s.defaultInputUnit);
                          setQuantity(String(s.defaultPackSize));
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-[#EFF2F0] flex items-center justify-between cursor-pointer"
                      >
                        <span className="text-[#18211C] font-medium">{s.canonicalName}</span>
                        <span className="text-xs text-[#4E5B54]">
                          {CATEGORY_MAP[s.category]?.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 md:col-span-3 gap-2">
                <div>
                  <label htmlFor="list-qty" className="block text-xs font-medium text-[#4E5B54] mb-1">
                    Quantidade
                  </label>
                  <input
                    id="list-qty"
                    type="text"
                    inputMode="decimal"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-[#E1E6E2] bg-white px-3 py-2.5 font-mono tabular-nums text-sm text-[#18211C] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A] min-h-[44px]"
                  />
                </div>
                <div>
                  <label htmlFor="list-unit" className="block text-xs font-medium text-[#4E5B54] mb-1">
                    Unidade
                  </label>
                  <select
                    id="list-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as InputUnit)}
                    className="w-full rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-2.5 text-sm text-[#18211C] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A] min-h-[44px]"
                  >
                    {INPUT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="list-cat" className="block text-xs font-medium text-[#4E5B54] mb-1">
                  Categoria
                </label>
                <select
                  id="list-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryId)}
                  className="w-full rounded-lg border border-[#E1E6E2] bg-white px-2.5 py-2.5 text-sm text-[#18211C] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A] min-h-[44px]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={!name.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 transition-colors cursor-pointer min-h-[44px]"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar
                </button>
              </div>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observação opcional (marca preferida, embalagem econômica...)"
              className="w-full rounded-lg border border-[#E1E6E2] bg-[#F7F8F7] px-3 py-2 text-xs text-[#18211C] placeholder:text-[#6B7871] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A]"
            />
          </form>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg">
              {([
                ['all', 'Todos'],
                ['pending', 'Pendentes'],
                ['checked', 'Comprados'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[34px] ${
                    statusFilter === key
                      ? 'bg-white text-[#18211C] shadow-xs'
                      : 'text-[#4E5B54] hover:text-[#18211C]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {checkedItems.length > 0 && (
                <button
                  type="button"
                  onClick={onClearChecked}
                  className="text-xs text-[#4E5B54] hover:text-[#B91C1C] cursor-pointer px-2"
                >
                  Limpar marcados
                </button>
              )}
              <select
                aria-label="Filtrar por categoria"
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value as 'all' | CategoryId)}
                className="rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] min-h-[38px]"
              >
                <option value="all">Todas as categorias</option>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Grouped Shopping List */}
          {grouped.length > 0 ? (
            <div className="space-y-4">
              {grouped.map(([catId, items]) => (
                <section
                  key={catId}
                  className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden"
                >
                  <div className="px-5 py-3 border-b border-[#E1E6E2] bg-[#FAFBFB] flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#18211C]">
                      {CATEGORY_MAP[catId]?.label || 'Outros'}
                    </h2>
                    <span className="text-xs text-[#4E5B54] font-mono tabular-nums">
                      {items.length} {items.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>
                  <div className="divide-y divide-[#E1E6E2]">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#FAFBFB] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleItem(item.id)}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer min-h-[44px]"
                        >
                          <span
                            className={`h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              item.checked
                                ? 'bg-[#16523A] border-[#16523A] text-white'
                                : 'border-[#C5CEC8] bg-white'
                            }`}
                          >
                            {item.checked && <Check className="w-4 h-4" strokeWidth={2.5} />}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium truncate ${
                                item.checked ? 'line-through text-[#6B7871]' : 'text-[#18211C]'
                              }`}
                            >
                              {item.name}
                            </p>
                            <p className="text-xs text-[#4E5B54] mt-0.5">
                              <span className="font-mono tabular-nums">
                                {formatQty(item.quantity, item.unit)}
                              </span>
                              {item.notes && (
                                <>
                                  <span aria-hidden="true" className="mx-1.5">·</span>
                                  <span>{item.notes}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={`Remover ${item.name}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#6B7871] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/50 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E1E6E2] p-12 text-center">
              <p className="text-sm font-medium text-[#18211C]">Nenhum item nesta visão</p>
              <p className="text-xs text-[#4E5B54] mt-1">
                Adicione produtos acima ou puxe itens do seu banco de frequentes.
              </p>
            </div>
          )}
        </>
      ) : (
        /* Frequent Items Local Database View */
        <div className="space-y-5">
          {/* Add new product straight to database */}
          <form
            onSubmit={handleCreateCatalogProduct}
            className="rounded-2xl bg-white border border-[#E1E6E2] p-5 space-y-3"
          >
            <p className="text-xs font-semibold text-[#18211C]">
              Cadastrar novo item no banco frequente (com código de barras opcional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                placeholder="Nome do produto"
                value={newProdName}
                onChange={(e) => {
                  setNewProdName(e.target.value);
                  if (e.target.value.length >= 3) setNewProdCat(guessCategory(e.target.value));
                }}
                className="sm:col-span-4 rounded-lg border border-[#E1E6E2] px-3 py-2 text-xs min-h-[40px]"
              />
              <input
                type="text"
                inputMode="numeric"
                placeholder="Código de barras (EAN)"
                value={newProdBarcode}
                onChange={(e) => setNewProdBarcode(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-xs min-h-[40px]"
              />
              <div className="sm:col-span-2 flex gap-1">
                <input
                  type="text"
                  inputMode="decimal"
                  value={newProdPack}
                  onChange={(e) => setNewProdPack(e.target.value)}
                  className="w-full rounded-lg border border-[#E1E6E2] px-2 py-2 font-mono text-xs min-h-[40px]"
                />
                <select
                  value={newProdUnit}
                  onChange={(e) => setNewProdUnit(e.target.value as InputUnit)}
                  className="rounded-lg border border-[#E1E6E2] px-1.5 py-2 text-xs min-h-[40px]"
                >
                  {INPUT_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <select
                value={newProdCat}
                onChange={(e) => setNewProdCat(e.target.value as CategoryId)}
                className="sm:col-span-2 rounded-lg border border-[#E1E6E2] px-2 py-2 text-xs min-h-[40px]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!newProdName.trim()}
                className="sm:col-span-1 rounded-lg bg-[#16523A] px-3 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer min-h-[40px]"
              >
                Salvar
              </button>
            </div>
          </form>

          {/* Search & Category Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#6B7871] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Buscar por nome ou código EAN..."
                className="w-full rounded-lg border border-[#E1E6E2] bg-white pl-9 pr-3 py-2.5 text-sm min-h-[42px]"
              />
            </div>
            <select
              aria-label="Filtrar categoria"
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value as 'all' | CategoryId)}
              className="rounded-lg border border-[#E1E6E2] bg-white px-3 py-2.5 text-xs font-medium text-[#18211C] min-h-[42px]"
            >
              <option value="all">Todas as categorias</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          {/* Catalog Table */}
          <section className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E1E6E2] bg-[#FAFBFB] text-[11px] text-[#4E5B54] font-medium">
                    <th className="px-4 py-3">Produto / Frequência</th>
                    <th className="px-3 py-3 whitespace-nowrap">Código EAN</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">Menor preço</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E6E2]">
                  {filteredCatalog.map((entry) => {
                    const alreadyInList = inListProductIds.has(entry.product.id);
                    const isEditing = editingBarcodeId === entry.product.id;
                    return (
                      <tr key={entry.product.id} className="hover:bg-[#FAFBFB]">
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(entry.product.id)}
                              aria-label={entry.product.favorite ? 'Remover dos favoritos' : 'Marcar como frequente'}
                              className="mt-0.5 cursor-pointer shrink-0"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  entry.product.favorite
                                    ? 'fill-[#B7791F] text-[#B7791F]'
                                    : 'text-[#C5CEC8] hover:text-[#B7791F]'
                                }`}
                              />
                            </button>
                            <div className="min-w-0">
                              <p className="font-medium text-[#18211C]">{entry.product.canonicalName}</p>
                              <p className="text-[11px] text-[#4E5B54] mt-0.5">
                                {CATEGORY_MAP[entry.product.category]?.label}
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                {entry.purchaseCount} {entry.purchaseCount === 1 ? 'compra' : 'compras'}
                                {entry.avgIntervalDays && (
                                  <>
                                    <span aria-hidden="true" className="mx-1.5">·</span>
                                    a cada ~{entry.avgIntervalDays} dias
                                  </>
                                )}
                                {entry.isDueSoon && (
                                  <>
                                    <span aria-hidden="true" className="mx-1.5">·</span>
                                    <span className="font-medium text-[#16523A]">Hora de repor</span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#4E5B54] whitespace-nowrap">
                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={barcodeDraft}
                                onChange={(e) => setBarcodeDraft(e.target.value)}
                                className="w-32 rounded border border-[#E1E6E2] px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateBarcode(entry.product.id, barcodeDraft.trim());
                                  setEditingBarcodeId(null);
                                }}
                                className="text-xs font-medium text-[#16523A] cursor-pointer"
                              >
                                OK
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBarcodeId(entry.product.id);
                                setBarcodeDraft(entry.product.barcode || '');
                              }}
                              className="hover:text-[#16523A] underline-offset-4 hover:underline cursor-pointer"
                            >
                              {entry.product.barcode || 'Vincular EAN'}
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          {entry.bestPrice ? (
                            <div>
                              <p className="font-mono tabular-nums font-medium text-[#15803D]">
                                {formatUnitPrice(entry.bestPrice, entry.product.baseUnit)}
                              </p>
                              <p className="text-[11px] text-[#4E5B54]">{entry.bestStoreName}</p>
                            </div>
                          ) : (
                            <span className="text-xs text-[#6B7871]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={alreadyInList}
                            onClick={() => handleQuickAddFromCatalog(entry.product)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px] ${
                              alreadyInList
                                ? 'bg-[#EFF2F0] text-[#4E5B54] cursor-default'
                                : 'bg-[#16523A] text-white hover:bg-[#103F2C]'
                            }`}
                          >
                            {alreadyInList ? 'Na lista' : '+ Lista'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
