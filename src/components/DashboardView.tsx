import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Camera, ShieldCheck } from 'lucide-react';
import { AppData, CATEGORIES, CATEGORY_MAP } from '../types';
import {
  formatMonthLabel,
  getBestStoreOpportunities,
  getCategoryVariations,
  getItemVariations,
  getMonthlySeries,
} from '../lib/analytics';
import { formatBRL, formatPercent, formatSignedBRL, formatUnitPrice } from '../lib/units';

interface DashboardViewProps {
  data: AppData;
  isEncrypted: boolean;
  onNavigate: (tab: 'dashboard' | 'list' | 'cart' | 'purchases' | 'compare') => void;
  onOpenImport: () => void;
  onOpenVault: () => void;
}

type ChartMode = 'total' | 'stacked' | 'trend';

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  isEncrypted,
  onNavigate,
  onOpenImport,
  onOpenVault,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('total');
  const [focusedMonth, setFocusedMonth] = useState<string | null>(null);

  const monthlySeries = useMemo(() => getMonthlySeries(data), [data]);
  const defaultLatest = monthlySeries[monthlySeries.length - 1];
  const selectedPoint = focusedMonth
    ? monthlySeries.find((m) => m.month === focusedMonth) ?? defaultLatest
    : defaultLatest;

  const selectedIdx = selectedPoint
    ? monthlySeries.findIndex((m) => m.month === selectedPoint.month)
    : -1;
  const prevMonth = selectedIdx > 0 ? monthlySeries[selectedIdx - 1] : undefined;

  const stackedChartData = useMemo(() => {
    return monthlySeries.map((pt) => {
      const row: Record<string, string | number> = {
        month: pt.month,
        label: pt.label,
        total: pt.total,
        purchaseCount: pt.purchaseCount,
      };
      for (const cat of CATEGORIES) {
        if (pt.byCategory[cat.id]) {
          row[cat.id] = pt.byCategory[cat.id];
        }
      }
      return row;
    });
  }, [monthlySeries]);

  const activeCategoryKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const pt of monthlySeries) {
      for (const k of Object.keys(pt.byCategory)) {
        if (pt.byCategory[k] > 0) keys.add(k);
      }
    }
    return CATEGORIES.filter((c) => keys.has(c.id)).slice(0, 6);
  }, [monthlySeries]);

  const itemVariations = useMemo(
    () => getItemVariations(data, selectedPoint?.month),
    [data, selectedPoint?.month],
  );
  const topRisers = useMemo(
    () => itemVariations.filter((r) => r.deltaPct > 0).slice(0, 5),
    [itemVariations],
  );
  const topDrops = useMemo(
    () => [...itemVariations].filter((r) => r.deltaPct < 0).sort((a, b) => a.deltaPct - b.deltaPct).slice(0, 3),
    [itemVariations],
  );

  const categoryRows = useMemo(
    () => getCategoryVariations(data, selectedPoint?.month).slice(0, 5),
    [data, selectedPoint?.month],
  );
  const opportunities = useMemo(() => getBestStoreOpportunities(data).slice(0, 5), [data]);

  const monthDeltaBRL = selectedPoint && prevMonth ? selectedPoint.total - prevMonth.total : 0;
  const monthDeltaPct = prevMonth && prevMonth.total > 0 ? (monthDeltaBRL / prevMonth.total) * 100 : 0;
  const budget = data.monthlyBudget || 800;
  const budgetPct = selectedPoint ? Math.min(100, Math.round((selectedPoint.total / budget) * 100)) : 0;
  const pendingListCount = data.shoppingList.filter((i) => !i.checked).length;

  const handleBarSelect = (monthKey?: string) => {
    if (!monthKey) return;
    setFocusedMonth((prev) => (prev === monthKey ? null : monthKey));
  };

  return (
    <div className="space-y-8">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E1E6E2] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#4E5B54]">
              {selectedPoint ? `Resumo de ${formatMonthLabel(selectedPoint.month)}` : 'Sem compras registradas'}
              {focusedMonth && (
                <>
                  <span aria-hidden="true" className="mx-2">·</span>
                  <button
                    type="button"
                    onClick={() => setFocusedMonth(null)}
                    className="text-[#16523A] font-medium underline cursor-pointer"
                  >
                    Voltar ao mês mais recente
                  </button>
                </>
              )}
              {!focusedMonth && (
                <>
                  <span aria-hidden="true" className="mx-2">·</span>
                  {data.isDemoData ? 'Dados de demonstração' : 'Seus registros locais'}
                </>
              )}
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#18211C] [text-wrap:balance]">
              {selectedPoint
                ? `${formatBRL(selectedPoint.total)} gastos em ${formatMonthLabel(selectedPoint.month)}`
                : 'Controle suas compras e preços reais'}
            </h1>
            <p className="mt-2 text-sm text-[#4E5B54] max-w-xl leading-relaxed">
              {selectedPoint && prevMonth
                ? `Comparado a ${formatMonthLabel(prevMonth.month)}, seus gastos variaram ${formatSignedBRL(monthDeltaBRL)} (${formatPercent(monthDeltaPct)}). Clique em qualquer barra do gráfico para explorar outros meses.`
                : 'Importe uma NFC-e (uma ou várias fotos), use o leitor no corredor ou acompanhe variações de preço normalizadas.'}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 rounded-lg bg-[#16523A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              Importar NFC-e
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              Compra ao vivo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('list')}
              className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-medium text-[#4E5B54] hover:text-[#16523A] transition-colors cursor-pointer whitespace-nowrap"
            >
              Lista ({pendingListCount})
            </button>
            <button
              type="button"
              onClick={onOpenVault}
              className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-medium text-[#4E5B54] hover:text-[#16523A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              {isEncrypted ? 'Cofre ativo' : 'Criptografar'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-[#E1E6E2] bg-[#EFF2F0] min-h-[200px]">
          <img
            src="/src/assets/images/market_pantry_hero_1798337889957.jpg"
            alt="Alimentos frescos de supermercado brasileiro sobre bancada clara"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex flex-col justify-end p-5 text-white">
            <p className="text-xs text-white/85">Economia identificada em cestas</p>
            <p className="mt-1 text-lg font-semibold leading-snug">
              {opportunities[0]
                ? `${opportunities[0].productName} até ${opportunities[0].savingsPct.toFixed(0)}% mais barato no ${opportunities[0].bestStore}`
                : 'Compare preços entre supermercados cadastrados'}
            </p>
          </div>
        </div>
      </section>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-5">
          <p className="text-xs text-[#4E5B54]">Orçamento mensal</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-[#18211C]">
            {budgetPct}%
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#EFF2F0] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${budgetPct >= 95 ? 'bg-[#B91C1C]' : 'bg-[#16523A]'}`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
          <p className="mt-2 font-mono tabular-nums text-xs text-[#4E5B54]">
            Meta {formatBRL(budget)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-5">
          <p className="text-xs text-[#4E5B54]">Variação vs. mês anterior</p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-semibold inline-flex items-center gap-1 ${
              monthDeltaBRL > 0 ? 'text-[#B91C1C]' : monthDeltaBRL < 0 ? 'text-[#15803D]' : 'text-[#18211C]'
            }`}
          >
            {monthDeltaBRL > 0 && <ArrowUpRight className="w-5 h-5" />}
            {monthDeltaBRL < 0 && <ArrowDownRight className="w-5 h-5" />}
            {prevMonth ? formatPercent(monthDeltaPct) : '—'}
          </p>
          <p className="mt-2 font-mono tabular-nums text-xs text-[#4E5B54]">
            {prevMonth ? formatSignedBRL(monthDeltaBRL) : 'Sem base anterior'}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-5">
          <p className="text-xs text-[#4E5B54]">Compras no mês</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-[#18211C]">
            {selectedPoint ? selectedPoint.purchaseCount : 0}
          </p>
          <p className="mt-2 font-mono tabular-nums text-xs text-[#4E5B54]">
            Ticket {selectedPoint && selectedPoint.purchaseCount > 0 ? formatBRL(selectedPoint.total / selectedPoint.purchaseCount) : formatBRL(0)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-5">
          <p className="text-xs text-[#4E5B54]">Banco de frequentes</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-[#18211C]">
            {data.products.length}
          </p>
          <p className="mt-2 text-xs text-[#4E5B54]">
            {data.stores.length} mercados monitorados
          </p>
        </div>
      </section>

      {/* Main Interactive Analytics Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Evolução de gastos mensais</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">
                Clique em um mês para filtrar os indicadores acima
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg">
              {([
                ['total', 'Total'],
                ['stacked', 'Categorias'],
                ['trend', 'Tendência'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMode(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap min-h-[30px] ${
                    chartMode === key ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 h-72 w-full">
            {monthlySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'total' ? (
                  <BarChart
                    data={monthlySeries}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    onClick={(state) => {
                      const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                      if (idx >= 0 && monthlySeries[idx]) {
                        handleBarSelect(monthlySeries[idx].month);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E1E6E2" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `R$ ${v}`} tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} width={68} />
                    <Tooltip
                      formatter={(value: unknown, _name: unknown, item: { payload?: { purchaseCount?: number } }) => [
                        `${formatBRL(Number(value))} (${item.payload?.purchaseCount || 0} compras)`,
                        'Total gasto',
                      ]}
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E1E6E2', borderRadius: '12px', fontSize: '12px' }}
                    />
                    <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={64} className="cursor-pointer">
                      {monthlySeries.map((pt) => (
                        <Cell
                          key={pt.month}
                          fill={selectedPoint?.month === pt.month ? '#16523A' : '#94B3A4'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                ) : chartMode === 'stacked' ? (
                  <BarChart
                    data={stackedChartData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    onClick={(state) => {
                      const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                      if (idx >= 0 && stackedChartData[idx]) {
                        handleBarSelect(String(stackedChartData[idx].month));
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E1E6E2" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `R$ ${v}`} tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} width={68} />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => [
                        formatBRL(Number(value)),
                        CATEGORY_MAP[String(name) as keyof typeof CATEGORY_MAP]?.label || String(name),
                      ]}
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E1E6E2', borderRadius: '12px', fontSize: '12px' }}
                    />
                    <Legend
                      formatter={(value) => CATEGORY_MAP[value as keyof typeof CATEGORY_MAP]?.label || value}
                      wrapperStyle={{ fontSize: '11px' }}
                    />
                    {activeCategoryKeys.map((cat) => (
                      <Bar key={cat.id} dataKey={cat.id} stackId="a" fill={cat.color} maxBarSize={56} className="cursor-pointer" />
                    ))}
                  </BarChart>
                ) : (
                  <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#16523A" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#16523A" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E1E6E2" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `R$ ${v}`} tick={{ fill: '#4E5B54', fontSize: 12 }} axisLine={false} tickLine={false} width={68} />
                    <Tooltip
                      formatter={(value: unknown) => [formatBRL(Number(value)), 'Total gasto']}
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E1E6E2', borderRadius: '12px', fontSize: '12px' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      stroke="#16523A"
                      strokeWidth={2.5}
                      fill="url(#spendGradient)"
                      activeDot={{ r: 6, fill: '#16523A' }}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#4E5B54]">
                Registre compras para visualizar o gráfico mensal.
              </div>
            )}
          </div>
        </div>

        {/* Category breakdown for selected month */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Gasto por categoria</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">
                {selectedPoint ? `Distribuição em ${formatMonthLabel(selectedPoint.month)}` : 'Sem dados'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16523A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Histórico <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {categoryRows.length > 0 ? (
              categoryRows.map((cat) => {
                const share = selectedPoint && selectedPoint.total > 0
                  ? Math.round((cat.currentSpend / selectedPoint.total) * 100)
                  : 0;
                return (
                  <div key={cat.categoryId}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-[#18211C]">{cat.categoryLabel}</span>
                      <span className="font-mono tabular-nums text-[#18211C]">
                        {formatBRL(cat.currentSpend)}
                        <span className="text-xs text-[#4E5B54] ml-2">{share}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#EFF2F0] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(4, share)}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-[#4E5B54] py-8 text-center">
                Nenhuma categoria registrada ainda.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Rising Items & Cheapest Stores */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Itens que mais subiram</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">
                {selectedPoint ? `${formatMonthLabel(selectedPoint.month)} vs. mês anterior` : 'Preço normalizado'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="text-xs font-medium text-[#16523A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Comparar todos
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E1E6E2]">
            {topRisers.length > 0 ? (
              topRisers.map((row) => (
                <div key={row.product.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#18211C] truncate">
                      {row.product.canonicalName}
                    </p>
                    <p className="text-xs text-[#4E5B54] mt-0.5">
                      {CATEGORY_MAP[row.product.category]?.label}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-mono tabular-nums">
                        {formatUnitPrice(row.prevAvg, row.baseUnit)} → {formatUnitPrice(row.currentAvg, row.baseUnit)}
                      </span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-sm font-semibold text-[#B91C1C] inline-flex items-center gap-0.5">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      {formatPercent(row.deltaPct)}
                    </p>
                    <p className="font-mono tabular-nums text-xs text-[#4E5B54]">
                      {formatSignedBRL(row.deltaBRL)}/{row.baseUnit}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-sm text-[#4E5B54] text-center">
                Registre compras em pelo menos dois meses para ver altas e quedas.
              </p>
            )}
          </div>

          {topDrops.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#E1E6E2]">
              <p className="text-xs text-[#4E5B54] mb-2">Quedas no mesmo período</p>
              <div className="space-y-2">
                {topDrops.map((row) => (
                  <div key={row.product.id} className="flex items-center justify-between text-xs">
                    <span className="text-[#18211C]">{row.product.canonicalName}</span>
                    <span className="font-mono tabular-nums font-medium text-[#15803D]">
                      {formatPercent(row.deltaPct)} ({formatSignedBRL(row.deltaBRL)}/{row.baseUnit})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Onde comprar mais barato</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">Maiores diferenças de preço entre mercados</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="text-xs font-medium text-[#16523A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ver ranking
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E1E6E2]">
            {opportunities.length > 0 ? (
              opportunities.map((opp) => (
                <div key={opp.productId} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#18211C] truncate">
                      {opp.productName}
                    </p>
                    <p className="text-xs text-[#4E5B54] mt-0.5">
                      Mais barato em <strong className="text-[#18211C] font-medium">{opp.bestStore}</strong>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      vs. {opp.worstStore}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-sm font-semibold text-[#15803D]">
                      {formatUnitPrice(opp.bestPrice, opp.baseUnit)}
                    </p>
                    <p className="font-mono tabular-nums text-xs text-[#4E5B54]">
                      Economia {opp.savingsPct.toFixed(0)}%
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-sm text-[#4E5B54] text-center">
                Compare preços do mesmo produto em 2 ou mais mercados para ver oportunidades.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
