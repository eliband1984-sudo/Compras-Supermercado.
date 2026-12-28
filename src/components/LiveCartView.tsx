import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import {
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ActiveCart,
  ActiveCartItem,
  AppData,
  CATEGORIES,
  CATEGORY_MAP,
  CategoryId,
  InputUnit,
  Product,
} from '../types';
import { getFrequentItems } from '../lib/analytics';
import {
  computeNormalizedPrice,
  formatBRL,
  formatUnitPrice,
  generateId,
  guessCategory,
  normalizeTextKey,
} from '../lib/units';

interface LiveCartViewProps {
  data: AppData;
  onUpdateCart: (cart: ActiveCart | undefined) => void;
  onFinishCart: (cart: ActiveCart) => void;
  onSaveBarcodeToProduct: (productId: string, barcode: string) => void;
}

const INPUT_UNITS: InputUnit[] = ['un', 'kg', 'g', 'L', 'ml', 'pct', 'cx', 'dz'];

export const LiveCartView: React.FC<LiveCartViewProps> = ({
  data,
  onUpdateCart,
  onFinishCart,
  onSaveBarcodeToProduct,
}) => {
  const cart: ActiveCart = data.activeCart ?? {
    storeName: data.stores[0]?.name || '',
    budget: undefined,
    startedAt: new Date().toISOString(),
    items: [],
  };

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  // Quick-add form state
  const [barcode, setBarcode] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CategoryId>('mercearia');
  const [packSize, setPackSize] = useState('1');
  const [unit, setUnit] = useState<InputUnit>('un');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [budgetDraft, setBudgetDraft] = useState(cart.budget ? String(cart.budget) : '');

  const frequentMap = useMemo(() => {
    const list = getFrequentItems(data);
    return new Map(list.map((f) => [f.product.id, f]));
  }, [data]);

  const stopScanner = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    controlsRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    return () => stopScanner();
  }, []);

  const applyProductMatch = (product: Product, code?: string) => {
    setMatchedProduct(product);
    setBarcode(code || product.barcode || '');
    setName(product.canonicalName);
    setCategory(product.category);
    setPackSize(String(product.defaultPackSize));
    setUnit(product.defaultInputUnit);
    setQuantity('1');
    setTimeout(() => {
      priceInputRef.current?.focus();
    }, 60);
  };

  const lookupBarcode = (rawCode: string) => {
    const clean = rawCode.trim();
    setBarcode(clean);
    if (!clean) {
      setMatchedProduct(null);
      return;
    }
    const found = data.products.find(
      (p) => p.barcode && p.barcode.trim() === clean,
    );
    if (found) {
      applyProductMatch(found, clean);
      setScanError('');
    } else {
      setMatchedProduct(null);
      setScanError('Código novo! Informe o nome uma vez — ele ficará salvo no seu banco de frequentes.');
    }
  };

  const startBarcodeScanner = async () => {
    setScanError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Câmera indisponível neste navegador. Envie uma foto do código ou digite manualmente.');
      return;
    }
    setScanning(true);
    try {
      const reader = new BrowserMultiFormatReader();
      setTimeout(async () => {
        if (!videoRef.current) return;
        try {
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: { ideal: 'environment' } } },
            videoRef.current,
            (result) => {
              if (result) {
                const text = result.getText();
                if (text) {
                  if (navigator.vibrate) navigator.vibrate(60);
                  lookupBarcode(text);
                  stopScanner();
                }
              }
            },
          );
          controlsRef.current = controls;
        } catch {
          setScanError('Não foi possível abrir a câmera. Permita o acesso ou use o envio de foto.');
          setScanning(false);
        }
      }, 100);
    } catch {
      setScanError('Falha ao iniciar o leitor de código de barras.');
      setScanning(false);
    }
  };

  const handleDecodeFromImage = async (file: File) => {
    setScanError('');
    const url = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      if (result?.getText()) {
        lookupBarcode(result.getText());
      } else {
        setScanError('Código de barras não encontrado na imagem.');
      }
    } catch {
      setScanError('Não foi possível ler o código nessa imagem. Tente uma foto mais próxima e nítida.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleAddItemToCart = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const qtyNum = Math.max(0.001, parseFloat(quantity.replace(',', '.')) || 1);
    const packNum = Math.max(0.001, parseFloat(packSize.replace(',', '.')) || 1);
    const priceNum = parseFloat(unitPrice.replace(',', '.'));
    if (!cleanName || !Number.isFinite(priceNum) || priceNum <= 0) return;

    const cleanCode = barcode.trim() || undefined;
    if (matchedProduct && cleanCode && !matchedProduct.barcode) {
      onSaveBarcodeToProduct(matchedProduct.id, cleanCode);
    }

    const newItem: ActiveCartItem = {
      id: generateId('ci'),
      productId: matchedProduct?.id,
      barcode: cleanCode,
      name: cleanName,
      category,
      quantity: qtyNum,
      packSize: packNum,
      unit,
      unitPricePaid: priceNum,
      createdAt: new Date().toISOString(),
    };

    onUpdateCart({
      ...cart,
      items: [newItem, ...cart.items],
    });

    // Clear for next fast scan
    setBarcode('');
    setMatchedProduct(null);
    setName('');
    setQuantity('1');
    setPackSize('1');
    setUnit('un');
    setUnitPrice('');
    setScanError('');
    qtyInputRef.current?.blur();
  };

  const updateCartItemQty = (id: string, delta: number) => {
    onUpdateCart({
      ...cart,
      items: cart.items.map((it) =>
        it.id === id ? { ...it, quantity: Math.max(1, Math.round((it.quantity + delta) * 100) / 100) } : it,
      ),
    });
  };

  const removeCartItem = (id: string) => {
    onUpdateCart({
      ...cart,
      items: cart.items.filter((it) => it.id !== id),
    });
  };

  const totalCart = useMemo(
    () => cart.items.reduce((sum, it) => sum + it.quantity * it.unitPricePaid, 0),
    [cart.items],
  );

  const totalUnits = useMemo(
    () => cart.items.reduce((sum, it) => sum + it.quantity, 0),
    [cart.items],
  );

  const nameSuggestions = useMemo(() => {
    const q = normalizeTextKey(name);
    if (q.length < 2 || matchedProduct) return [];
    return data.products
      .filter((p) => normalizeTextKey(p.canonicalName).includes(q))
      .slice(0, 4);
  }, [data.products, name, matchedProduct]);

  const matchedStats = matchedProduct ? frequentMap.get(matchedProduct.id) : undefined;
  const enteredNorm = useMemo(() => {
    const p = parseFloat(unitPrice.replace(',', '.')) || 0;
    const q = parseFloat(quantity.replace(',', '.')) || 1;
    const pk = parseFloat(packSize.replace(',', '.')) || 1;
    if (p <= 0) return null;
    return computeNormalizedPrice(q, pk, unit, p * q);
  }, [unitPrice, quantity, packSize, unit]);

  const budgetValue = cart.budget && cart.budget > 0 ? cart.budget : undefined;
  const budgetPct = budgetValue ? Math.min(100, Math.round((totalCart / budgetValue) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18211C]">Compra ao vivo</h1>
          <p className="text-sm text-[#4E5B54] mt-1">
            Compre sem lista prévia: leia o código de barras e informe apenas quantidade e preço.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {cart.items.length > 0 && (
            <button
              type="button"
              onClick={() => onFinishCart(cart)}
              disabled={!cart.storeName.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              Finalizar ({formatBRL(totalCart)})
            </button>
          )}
        </div>
      </div>

      {/* Store & Optional Trip Budget */}
      <section className="rounded-2xl bg-white border border-[#E1E6E2] p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-6">
          <label htmlFor="live-store" className="block text-xs font-medium text-[#4E5B54] mb-1">
            Estabelecimento atual
          </label>
          <input
            id="live-store"
            type="text"
            list="live-stores-list"
            value={cart.storeName}
            onChange={(e) => onUpdateCart({ ...cart, storeName: e.target.value })}
            placeholder="Ex.: Atacadão, Assaí, Carrefour..."
            className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2.5 text-sm min-h-[44px]"
          />
          <datalist id="live-stores-list">
            {data.stores.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="live-budget" className="block text-xs font-medium text-[#4E5B54] mb-1">
            Limite desta compra (opcional)
          </label>
          <input
            id="live-budget"
            type="text"
            inputMode="decimal"
            value={budgetDraft}
            onChange={(e) => {
              setBudgetDraft(e.target.value);
              const val = parseFloat(e.target.value.replace(',', '.'));
              onUpdateCart({
                ...cart,
                budget: Number.isFinite(val) && val > 0 ? val : undefined,
              });
            }}
            placeholder="R$ 300,00"
            className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2.5 font-mono text-sm min-h-[44px]"
          />
        </div>

        <div className="sm:col-span-3 text-left sm:text-right">
          <p className="text-xs text-[#4E5B54]">Subtotal no carrinho</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#18211C]">
            {formatBRL(totalCart)}
          </p>
          <p className="text-[11px] text-[#4E5B54]">
            {cart.items.length} {cart.items.length === 1 ? 'produto' : 'produtos'} · {totalUnits} un/kg
          </p>
        </div>

        {budgetValue && (
          <div className="sm:col-span-12 pt-1">
            <div className="h-1.5 w-full rounded-full bg-[#EFF2F0] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${totalCart > budgetValue ? 'bg-[#B91C1C]' : 'bg-[#16523A]'}`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] font-mono tabular-nums text-[#4E5B54]">
              {totalCart > budgetValue
                ? `Acima do limite em ${formatBRL(totalCart - budgetValue)}`
                : `Restam ${formatBRL(budgetValue - totalCart)} do limite de ${formatBRL(budgetValue)}`}
            </p>
          </div>
        )}
      </section>

      {/* Scanner & Fast Input Card */}
      <section className="rounded-2xl bg-white border border-[#E1E6E2] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#18211C]">
            Ler código e lançar no carrinho
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!scanning ? (
              <button
                type="button"
                onClick={startBarcodeScanner}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16523A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#103F2C] cursor-pointer min-h-[40px]"
              >
                <Camera className="w-3.5 h-3.5" />
                Abrir leitor de código
              </button>
            ) : (
              <button
                type="button"
                onClick={stopScanner}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E1E6E2] px-3.5 py-2 text-xs font-medium text-[#18211C] cursor-pointer min-h-[40px]"
              >
                <X className="w-3.5 h-3.5" />
                Fechar câmera
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] hover:bg-[#EFF2F0] cursor-pointer min-h-[40px]">
              <Upload className="w-3.5 h-3.5" />
              Foto do código
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleDecodeFromImage(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {scanning && (
          <div className="rounded-xl overflow-hidden border border-[#E1E6E2] bg-black aspect-video max-h-64 relative">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-16 border-2 border-white/80 rounded-lg" />
          </div>
        )}

        {scanError && (
          <p className="text-xs text-[#92400E] bg-[#FEF3C7]/60 border border-[#F59E0B]/30 rounded-lg px-3 py-2">
            {scanError}
          </p>
        )}

        <form onSubmit={handleAddItemToCart} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label htmlFor="bc-input" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Código de barras (EAN)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="bc-input"
                  type="text"
                  inputMode="numeric"
                  value={barcode}
                  onChange={(e) => lookupBarcode(e.target.value)}
                  placeholder="Ex.: 7896006711118"
                  className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-xs min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => lookupBarcode(barcode)}
                  aria-label="Buscar código"
                  className="px-3 rounded-lg border border-[#E1E6E2] hover:bg-[#EFF2F0] cursor-pointer min-h-[44px]"
                >
                  <ScanBarcode className="w-4 h-4 text-[#16523A]" />
                </button>
              </div>
            </div>

            <div className="sm:col-span-5 relative">
              <label htmlFor="lc-name" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Produto
              </label>
              <input
                id="lc-name"
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setMatchedProduct(null);
                  if (e.target.value.length >= 3) {
                    setCategory(guessCategory(e.target.value));
                  }
                }}
                placeholder="Reconhecido pelo código ou digite..."
                className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 text-sm min-h-[44px]"
              />
              {nameSuggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-[#E1E6E2] bg-white shadow-lg overflow-hidden">
                  {nameSuggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyProductMatch(p, barcode || p.barcode)}
                      className="w-full px-3 py-2.5 text-left text-xs hover:bg-[#EFF2F0] flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-medium text-[#18211C]">{p.canonicalName}</span>
                      <span className="text-[#4E5B54]">{p.barcode || CATEGORY_MAP[p.category]?.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="lc-cat" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Categoria
              </label>
              <select
                id="lc-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full rounded-lg border border-[#E1E6E2] px-2.5 py-2 text-sm min-h-[44px]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fast Price / Qty row */}
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label htmlFor="lc-qty" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Quantidade
              </label>
              <input
                ref={qtyInputRef}
                id="lc-qty"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-sm min-h-[44px]"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="lc-pack" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Embalagem
              </label>
              <div className="flex gap-1">
                <input
                  id="lc-pack"
                  type="text"
                  inputMode="decimal"
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  className="w-full rounded-lg border border-[#E1E6E2] px-2.5 py-2 font-mono text-sm min-h-[44px]"
                />
                <select
                  aria-label="Unidade"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as InputUnit)}
                  className="rounded-lg border border-[#E1E6E2] px-2 py-2 text-xs min-h-[44px]"
                >
                  {INPUT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="col-span-2 sm:col-span-4">
              <label htmlFor="lc-price" className="block text-xs font-medium text-[#4E5B54] mb-1">
                Preço unitário na prateleira (R$)
              </label>
              <input
                ref={priceInputRef}
                id="lc-price"
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full rounded-lg border border-[#E1E6E2] px-3 py-2 font-mono text-base font-semibold min-h-[44px]"
              />
            </div>

            <div className="col-span-2 sm:col-span-3">
              <button
                type="submit"
                disabled={!name.trim() || !unitPrice.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 cursor-pointer min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                Colocar no carrinho
              </button>
            </div>
          </div>

          {/* Real-time price comparison hint when matched! */}
          {(matchedStats?.lastPrice || enteredNorm) && (
            <div className="rounded-xl bg-[#FAFBFB] border border-[#E1E6E2] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#4E5B54]">
                {matchedStats?.lastPrice ? (
                  <>
                    Último preço: <strong className="font-mono text-[#18211C]">{formatUnitPrice(matchedStats.lastPrice, matchedProduct!.baseUnit)}</strong> ({matchedStats.lastStoreName})
                    {matchedStats.bestPrice && matchedStats.bestStoreName !== matchedStats.lastStoreName && (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        Menor: <strong className="font-mono text-[#15803D]">{formatUnitPrice(matchedStats.bestPrice, matchedProduct!.baseUnit)}</strong> ({matchedStats.bestStoreName})
                      </>
                    )}
                  </>
                ) : (
                  <span>Preço normalizado calculado em tempo real</span>
                )}
              </div>
              {enteredNorm && (
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    matchedStats?.bestPrice && enteredNorm.normalizedUnitPrice > matchedStats.bestPrice * 1.05
                      ? 'text-[#B91C1C]'
                      : matchedStats?.bestPrice && enteredNorm.normalizedUnitPrice <= matchedStats.bestPrice
                      ? 'text-[#15803D]'
                      : 'text-[#16523A]'
                  }`}
                >
                  Agora: {formatUnitPrice(enteredNorm.normalizedUnitPrice, enteredNorm.baseUnit)}
                </span>
              )}
            </div>
          )}
        </form>

        {/* Quick test chips from catalog with barcodes */}
        {data.products.some((p) => p.barcode) && (
          <div className="pt-2 border-t border-[#E1E6E2]">
            <p className="text-[11px] text-[#4E5B54] mb-2">
              Atalhos rápidos do banco de frequentes (clique para simular leitura do código):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {data.products
                .filter((p) => p.barcode)
                .slice(0, 6)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyProductMatch(p, p.barcode)}
                    className="rounded-lg border border-[#E1E6E2] bg-[#FAFBFB] hover:bg-[#EAF2EE] px-2.5 py-1.5 text-xs text-[#18211C] cursor-pointer whitespace-nowrap"
                  >
                    {p.canonicalName}
                  </button>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* Running Cart List */}
      <section className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E1E6E2] bg-[#FAFBFB] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#18211C] inline-flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-[#16523A]" />
            Itens no carrinho ({cart.items.length})
          </h2>
          {cart.items.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateCart({ ...cart, items: [] })}
              className="text-xs text-[#4E5B54] hover:text-[#B91C1C] cursor-pointer"
            >
              Esvaziar
            </button>
          )}
        </div>

        {cart.items.length > 0 ? (
          <div className="divide-y divide-[#E1E6E2]">
            {cart.items.map((item) => {
              const subtotal = item.quantity * item.unitPricePaid;
              const norm = computeNormalizedPrice(item.quantity, item.packSize, item.unit, subtotal);
              return (
                <div
                  key={item.id}
                  className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[#18211C] truncate">{item.name}</p>
                    <p className="text-xs text-[#4E5B54] mt-0.5">
                      {CATEGORY_MAP[item.category]?.label}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-mono tabular-nums">
                        {formatBRL(item.unitPricePaid)} un ({formatUnitPrice(norm.normalizedUnitPrice, norm.baseUnit)})
                      </span>
                      {item.barcode && (
                        <>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span className="font-mono text-[11px]">{item.barcode}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="inline-flex items-center border border-[#E1E6E2] rounded-lg">
                      <button
                        type="button"
                        onClick={() => updateCartItemQty(item.id, -1)}
                        aria-label="Diminuir quantidade"
                        className="p-2 text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 font-mono tabular-nums text-xs font-medium text-[#18211C]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartItemQty(item.id, 1)}
                        aria-label="Aumentar quantidade"
                        className="p-2 text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#18211C] w-20 text-right">
                      {formatBRL(subtotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCartItem(item.id)}
                      aria-label={`Remover ${item.name}`}
                      className="p-2 text-[#6B7871] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#18211C]">Carrinho pronto para começar</p>
            <p className="text-xs text-[#4E5B54] mt-1">
              Informe o estabelecimento acima e escaneie o primeiro produto no corredor.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
