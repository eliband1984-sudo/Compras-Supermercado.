import React, { useMemo, useState } from 'react';
import { Check, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import {
  AppData,
  CATEGORIES,
  CATEGORY_MAP,
  CategoryId,
  InputUnit,
  ShoppingListItem,
} from '../types';
import { formatQty, generateId, guessCategory, normalizeTextKey } from '../lib/units';

interface ShoppingListViewProps {
  data: AppData;
  onAddItem: (item: ShoppingListItem) => void;
  onToggleItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearChecked: () => void;
  onConvertCheckedToPurchase: (items: ShoppingListItem[]) => void;
}

const INPUT_UNITS: InputUnit[] = ['un', 'kg', 'g', 'L', 'ml', 'pct', 'cx', 'dz'];

export const ShoppingListView: React.FC<ShoppingListViewProps> = ({
  data,
  onAddItem,
  onToggleItem,
  onDeleteItem,
  onClearChecked,
  onConvertCheckedToPurchase,
}) => {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<InputUnit>('un');
  const [category, setCategory] = useState<CategoryId>('mercearia');
  const [notes, setNotes] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | CategoryId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'checked'>('all');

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18211C]">Lista de compras</h1>
          <p className="text-sm text-[#4E5B54] mt-1">
            {data.shoppingList.length - checkedItems.length} itens pendentes
            <span aria-hidden="true" className="mx-2">·</span>
            {checkedItems.length} marcados como comprados
          </p>
        </div>

        {checkedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onConvertCheckedToPurchase(checkedItems)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              Registrar comprados ({checkedItems.length})
            </button>
            <button
              type="button"
              onClick={onClearChecked}
              className="rounded-lg border border-[#E1E6E2] bg-white px-3.5 py-2.5 text-sm font-medium text-[#4E5B54] hover:bg-[#EFF2F0] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              Limpar marcados
            </button>
          </div>
        )}
      </div>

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

        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observação opcional (marca preferida, embalagem econômica...)"
            className="w-full rounded-lg border border-[#E1E6E2] bg-[#F7F8F7] px-3 py-2 text-xs text-[#18211C] placeholder:text-[#6B7871] focus:outline-none focus:ring-2 focus:ring-[#16523A]/20 focus:border-[#16523A]"
          />
        </div>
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
            Adicione produtos acima ou ajuste o filtro para visualizar sua lista.
          </p>
        </div>
      )}
    </div>
  );
};
