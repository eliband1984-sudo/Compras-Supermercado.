import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Camera,
  ClipboardList,
  LayoutDashboard,
  Receipt,
  ScanBarcode,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  ActiveCart,
  AppData,
  CategoryId,
  InputUnit,
  ParsedNfceDraft,
  Product,
  Purchase,
  PurchaseItem,
  ShoppingListItem,
} from './types';
import {
  clearVaultStorage,
  decryptAppData,
  EncryptedEnvelope,
  readEnvelope,
  saveAppData,
} from './lib/cryptoStorage';
import { createEmptyData, createSeedData } from './lib/seedData';
import { computeNormalizedPrice, generateId, normalizeTextKey, unitToBase } from './lib/units';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { DashboardView } from './components/DashboardView';
import { ShoppingListView } from './components/ShoppingListView';
import { LiveCartView } from './components/LiveCartView';
import { PurchasesView } from './components/PurchasesView';
import { CompareView } from './components/CompareView';
import { ImportNfceModal } from './components/ImportNfceModal';
import { VaultSettingsModal } from './components/VaultSettingsModal';
import { LockScreen } from './components/LockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';

type ActiveTab = 'dashboard' | 'list' | 'cart' | 'purchases' | 'compare';

export default function App() {
  const isOnline = useOnlineStatus();

  const [booting, setBooting] = useState(true);
  const [data, setData] = useState<AppData | null>(null);
  const [lockedEnvelope, setLockedEnvelope] = useState<EncryptedEnvelope | null>(null);
  const [sessionPassphrase, setSessionPassphrase] = useState<string | null>(null);
  const [isEncrypted, setIsEncrypted] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [showImport, setShowImport] = useState(false);
  const [showVault, setShowVault] = useState(false);
  const [prefillPurchaseItems, setPrefillPurchaseItems] = useState<ShoppingListItem[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const env = await readEnvelope();
        if (!active) return;
        if (!env) {
          const seed = createSeedData();
          await saveAppData(seed, null);
          setData(seed);
          setIsEncrypted(false);
        } else if (env.encrypted) {
          setLockedEnvelope(env);
          setIsEncrypted(true);
        } else {
          setData(env.payload);
          setIsEncrypted(false);
        }
      } catch {
        if (!active) return;
        setData(createSeedData());
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const persist = (next: AppData, passOverride?: string | null) => {
    const updated: AppData = { ...next, updatedAt: new Date().toISOString() };
    setData(updated);
    const activePass = passOverride !== undefined ? passOverride : sessionPassphrase;
    saveAppData(updated, activePass).catch(() => {});
  };

  const existingAccessKeys = useMemo(() => {
    const s = new Set<string>();
    if (!data) return s;
    for (const p of data.purchases) {
      if (p.accessKey) s.add(p.accessKey.replace(/\D/g, ''));
    }
    return s;
  }, [data]);

  const handleUnlock = async (passphrase: string) => {
    if (!lockedEnvelope) return;
    const decrypted = await decryptAppData(lockedEnvelope, passphrase);
    setSessionPassphrase(passphrase);
    setLockedEnvelope(null);
    setData(decrypted);
    setIsEncrypted(true);
  };

  const handleResetVault = async () => {
    await clearVaultStorage();
    const fresh = createSeedData();
    await saveAppData(fresh, null);
    setSessionPassphrase(null);
    setLockedEnvelope(null);
    setIsEncrypted(false);
    setData(fresh);
  };

  const handleAddListItem = (item: ShoppingListItem) => {
    if (!data) return;
    persist({ ...data, shoppingList: [item, ...data.shoppingList] });
    showToast(`${item.name} adicionado à lista.`);
  };

  const handleBulkAddListItems = (items: ShoppingListItem[]) => {
    if (!data || items.length === 0) return;
    persist({ ...data, shoppingList: [...items, ...data.shoppingList] });
    showToast(`${items.length} itens frequentes adicionados à lista.`);
  };

  const handleToggleListItem = (id: string) => {
    if (!data) return;
    persist({
      ...data,
      shoppingList: data.shoppingList.map((it) =>
        it.id === id ? { ...it, checked: !it.checked } : it,
      ),
    });
  };

  const handleDeleteListItem = (id: string) => {
    if (!data) return;
    persist({
      ...data,
      shoppingList: data.shoppingList.filter((it) => it.id !== id),
    });
  };

  const handleClearChecked = () => {
    if (!data) return;
    persist({
      ...data,
      shoppingList: data.shoppingList.filter((it) => !it.checked),
    });
    showToast('Itens marcados removidos.');
  };

  const handleConvertCheckedToPurchase = (items: ShoppingListItem[]) => {
    setPrefillPurchaseItems(items);
    setActiveTab('purchases');
  };

  // Frequent Items Database handlers
  const handleToggleFavorite = (productId: string) => {
    if (!data) return;
    persist({
      ...data,
      products: data.products.map((p) =>
        p.id === productId ? { ...p, favorite: !p.favorite } : p,
      ),
    });
  };

  const handleUpdateBarcode = (productId: string, barcode: string) => {
    if (!data) return;
    persist({
      ...data,
      products: data.products.map((p) =>
        p.id === productId ? { ...p, barcode: barcode || undefined } : p,
      ),
    });
    showToast('Código de barras salvo no banco local.');
  };

  const handleAddCatalogProduct = (product: Product) => {
    if (!data) return;
    persist({
      ...data,
      products: [product, ...data.products],
    });
    showToast(`${product.canonicalName} salvo no banco de frequentes.`);
  };

  const handleUpdateCart = (cart: ActiveCart | undefined) => {
    if (!data) return;
    persist({ ...data, activeCart: cart });
  };

  const handleAddPurchase = (
    storeName: string,
    storeCnpj: string | undefined,
    date: string,
    source: Purchase['source'],
    rawItems: Array<{
      canonicalName: string;
      rawDescription: string;
      category: CategoryId;
      quantity: number;
      unit: InputUnit;
      packSize: number;
      totalPaid: number;
      discount?: number;
      barcode?: string;
    }>,
    notes?: string,
    accessKey?: string,
    uf?: string,
    discountTotal?: number,
    clearCart = false,
  ) => {
    if (!data) return;
    const nextStores = [...data.stores];
    const nextProducts = [...data.products];

    const cleanCnpj = storeCnpj?.replace(/\D/g, '');
    let store = nextStores.find(
      (s) =>
        (cleanCnpj && s.cnpj && s.cnpj.replace(/\D/g, '') === cleanCnpj) ||
        normalizeTextKey(s.name) === normalizeTextKey(storeName),
    );
    if (!store) {
      store = {
        id: generateId('st'),
        name: storeName.trim(),
        cnpj: cleanCnpj || undefined,
        uf,
      };
      nextStores.push(store);
    }

    const purchaseItems: PurchaseItem[] = rawItems.map((it) => {
      const key = normalizeTextKey(it.canonicalName);
      let prod = nextProducts.find(
        (p) =>
          (it.barcode && p.barcode && p.barcode === it.barcode) ||
          normalizeTextKey(p.canonicalName) === key ||
          p.aliases.some((a) => normalizeTextKey(a) === normalizeTextKey(it.rawDescription)),
      );
      if (!prod) {
        prod = {
          id: generateId('pr'),
          canonicalName: it.canonicalName.trim(),
          category: it.category,
          baseUnit: unitToBase(it.unit),
          aliases: [it.rawDescription],
          defaultPackSize: it.packSize,
          defaultInputUnit: it.unit,
          barcode: it.barcode || undefined,
        };
        nextProducts.push(prod);
      } else {
        if (!prod.aliases.includes(it.rawDescription)) {
          prod.aliases = [...prod.aliases, it.rawDescription];
        }
        if (it.barcode && !prod.barcode) {
          prod.barcode = it.barcode;
        }
      }

      const norm = computeNormalizedPrice(
        it.quantity,
        it.packSize,
        it.unit,
        it.totalPaid,
        it.discount || 0,
      );

      return {
        id: generateId('pi'),
        productId: prod.id,
        rawDescription: it.rawDescription,
        quantity: it.quantity,
        unit: it.unit,
        packSize: it.packSize,
        totalPaid: it.totalPaid,
        discount: it.discount,
        normalizedQty: norm.normalizedQty,
        normalizedUnitPrice: norm.normalizedUnitPrice,
        baseUnit: norm.baseUnit,
      };
    });

    const totalPaid = purchaseItems.reduce(
      (sum, i) => sum + i.totalPaid - (i.discount || 0),
      0,
    );

    const newPurchase: Purchase = {
      id: generateId('pur'),
      storeId: store.id,
      date,
      totalPaid: Math.round(totalPaid * 100) / 100,
      discountTotal,
      source,
      accessKey: accessKey?.replace(/\D/g, '') || undefined,
      notes,
      items: purchaseItems,
      createdAt: new Date().toISOString(),
    };

    const nextList =
      source === 'list'
        ? data.shoppingList.filter((it) => !it.checked)
        : data.shoppingList;

    persist({
      ...data,
      isDemoData: false,
      stores: nextStores,
      products: nextProducts,
      purchases: [newPurchase, ...data.purchases],
      shoppingList: nextList,
      activeCart: clearCart ? undefined : data.activeCart,
    });

    setActiveTab('purchases');
    showToast(`Compra em ${store.name} registrada com ${purchaseItems.length} itens.`);
  };

  const handleFinishCart = (cart: ActiveCart) => {
    if (!cart.storeName.trim() || cart.items.length === 0) return;
    handleAddPurchase(
      cart.storeName,
      undefined,
      new Date().toISOString().slice(0, 10),
      'live_cart',
      cart.items.map((it) => ({
        canonicalName: it.name,
        rawDescription: it.name.toUpperCase(),
        category: it.category,
        quantity: it.quantity,
        unit: it.unit,
        packSize: it.packSize,
        totalPaid: Math.round(it.quantity * it.unitPricePaid * 100) / 100,
        barcode: it.barcode,
      })),
      'Registrada pelo modo Compra ao vivo',
      undefined,
      undefined,
      undefined,
      true,
    );
  };

  const handleConfirmNfceImport = (draft: ParsedNfceDraft) => {
    handleAddPurchase(
      draft.storeName,
      draft.cnpj,
      draft.date,
      draft.source,
      draft.items.map((it) => ({
        canonicalName: it.canonicalName,
        rawDescription: it.rawDescription,
        category: it.category,
        quantity: it.quantity,
        unit: it.unit,
        packSize: it.packSize,
        totalPaid: it.totalPaid,
        discount: it.discount,
      })),
      undefined,
      draft.accessKey,
      draft.uf,
      draft.discountTotal,
    );
  };

  const handleDeletePurchase = (id: string) => {
    if (!data) return;
    persist({
      ...data,
      purchases: data.purchases.filter((p) => p.id !== id),
    });
    showToast('Compra removida.');
  };

  const handleEnableEncryption = async (passphrase: string) => {
    if (!data) return;
    await saveAppData(data, passphrase);
    setSessionPassphrase(passphrase);
    setIsEncrypted(true);
  };

  const handleDisableEncryption = async () => {
    if (!data) return;
    await saveAppData(data, null);
    setSessionPassphrase(null);
    setIsEncrypted(false);
  };

  const handleLockNow = async () => {
    if (!data || !sessionPassphrase) return;
    const env = await saveAppData(data, sessionPassphrase);
    if (env.encrypted) {
      setLockedEnvelope(env);
      setData(null);
      setSessionPassphrase(null);
      setShowVault(false);
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-6">
        <p className="text-sm text-[#4E5B54]">Carregando Despensa Clara...</p>
      </div>
    );
  }

  if (lockedEnvelope) {
    return <LockScreen onUnlock={handleUnlock} onResetVault={handleResetVault} />;
  }

  if (!data) return null;

  const navItems: Array<{ key: ActiveTab; label: string }> = [
    { key: 'dashboard', label: 'Painel' },
    { key: 'list', label: 'Lista' },
    { key: 'cart', label: 'Carrinho' },
    { key: 'purchases', label: 'Compras' },
    { key: 'compare', label: 'Comparar' },
  ];

  const cartCount = data.activeCart?.items.length || 0;

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#18211C] flex flex-col">
      {/* Top Navigation — strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[#E1E6E2] pt-safe">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-base sm:text-lg font-bold tracking-tight text-[#18211C] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Despensa Clara
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Navegação principal">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`text-sm font-medium py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.key
                    ? 'border-[#16523A] text-[#16523A]'
                    : 'border-transparent text-[#4E5B54] hover:text-[#18211C]'
                }`}
              >
                {item.key === 'cart' && cartCount > 0 ? `Carrinho (${cartCount})` : item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16523A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#103F2C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Importar NFC-e
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {/* Quiet utility bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#4E5B54]">
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 text-[#92400E] font-medium">
                <WifiOff className="w-3.5 h-3.5" />
                Modo offline — dados locais ativos
              </span>
            )}
            {isOnline && data.isDemoData && (
              <span>
                Exibindo exemplo brasileiro de 3 meses
                <span aria-hidden="true" className="mx-1.5">·</span>
                <button
                  type="button"
                  onClick={() => setShowVault(true)}
                  className="underline hover:text-[#18211C] cursor-pointer"
                >
                  limpar ou configurar
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowVault(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#16523A]" aria-hidden="true" />
              {isEncrypted ? 'Cofre ativo' : 'Privacidade e Fase 1'}
            </button>
          </div>
        </div>

        {activeTab === 'dashboard' && (
          <DashboardView
            data={data}
            isEncrypted={isEncrypted}
            onNavigate={setActiveTab}
            onOpenImport={() => setShowImport(true)}
            onOpenVault={() => setShowVault(true)}
          />
        )}

        {activeTab === 'list' && (
          <ShoppingListView
            data={data}
            onAddItem={handleAddListItem}
            onBulkAddItems={handleBulkAddListItems}
            onToggleItem={handleToggleListItem}
            onDeleteItem={handleDeleteListItem}
            onClearChecked={handleClearChecked}
            onConvertCheckedToPurchase={handleConvertCheckedToPurchase}
            onToggleFavorite={handleToggleFavorite}
            onUpdateBarcode={handleUpdateBarcode}
            onAddCatalogProduct={handleAddCatalogProduct}
          />
        )}

        {activeTab === 'cart' && (
          <LiveCartView
            data={data}
            onUpdateCart={handleUpdateCart}
            onFinishCart={handleFinishCart}
            onSaveBarcodeToProduct={handleUpdateBarcode}
          />
        )}

        {activeTab === 'purchases' && (
          <PurchasesView
            data={data}
            prefillItems={prefillPurchaseItems}
            onClearPrefill={() => setPrefillPurchaseItems(null)}
            onAddPurchase={handleAddPurchase}
            onDeletePurchase={handleDeletePurchase}
            onOpenImport={() => setShowImport(true)}
          />
        )}

        {activeTab === 'compare' && <CompareView data={data} />}
      </main>

      {/* Desktop Footer */}
      <footer className="hidden md:block border-t border-[#E1E6E2] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-[#4E5B54]">
          <span>Despensa Clara — seus dados financeiros permanecem neste dispositivo.</span>
          <button
            type="button"
            onClick={() => setShowVault(true)}
            className="hover:text-[#18211C] underline underline-offset-4 cursor-pointer"
          >
            Cofre local e relatório de licenças
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (<= 15% viewport height) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E1E6E2] pb-safe"
        aria-label="Navegação móvel"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center min-h-[48px] cursor-pointer ${
              activeTab === 'dashboard' ? 'text-[#16523A]' : 'text-[#4E5B54]'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Painel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`flex flex-col items-center justify-center min-h-[48px] cursor-pointer ${
              activeTab === 'list' ? 'text-[#16523A]' : 'text-[#4E5B54]'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Lista</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cart')}
            className={`flex flex-col items-center justify-center min-h-[48px] cursor-pointer ${
              activeTab === 'cart' ? 'text-[#16523A]' : 'text-[#4E5B54]'
            }`}
          >
            <span className={`h-9 w-9 rounded-full flex items-center justify-center ${
              activeTab === 'cart' ? 'bg-[#103F2C] text-white' : 'bg-[#16523A] text-white'
            }`}>
              <ScanBarcode className="w-4 h-4" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('purchases')}
            className={`flex flex-col items-center justify-center min-h-[48px] cursor-pointer ${
              activeTab === 'purchases' ? 'text-[#16523A]' : 'text-[#4E5B54]'
            }`}
          >
            <Receipt className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Compras</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compare')}
            className={`flex flex-col items-center justify-center min-h-[48px] cursor-pointer ${
              activeTab === 'compare' ? 'text-[#16523A]' : 'text-[#4E5B54]'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Comparar</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      {showImport && (
        <ImportNfceModal
          stores={data.stores}
          existingAccessKeys={existingAccessKeys}
          onClose={() => setShowImport(false)}
          onConfirmImport={handleConfirmNfceImport}
        />
      )}

      {showVault && (
        <VaultSettingsModal
          data={data}
          isEncrypted={isEncrypted}
          onClose={() => setShowVault(false)}
          onEnableEncryption={handleEnableEncryption}
          onDisableEncryption={handleDisableEncryption}
          onLockNow={handleLockNow}
          onUpdateBudget={(budget) => persist({ ...data, monthlyBudget: budget })}
          onImportData={(imported) => {
            persist(imported);
            showToast('Dados importados com sucesso.');
          }}
          onClearAll={() => {
            persist(createEmptyData());
            showToast('Dados limpos.');
          }}
          onRestoreDemo={() => {
            persist(createSeedData());
            showToast('Exemplo brasileiro restaurado.');
          }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#18211C] text-white px-4 py-2.5 text-xs font-medium shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
