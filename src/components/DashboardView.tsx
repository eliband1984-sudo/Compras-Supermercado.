import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Camera, ShieldCheck } from 'lucide-react';
import { AppData, CATEGORY_MAP } from '../types';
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
  onNavigate: (tab: 'dashboard' | 'list' | 'purchases' | 'compare') => void;
  onOpenImport: () => void;
  onOpenVault: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  isEncrypted,
  onNavigate,
  onOpenImport,
  onOpenVault,
}) => {
  const monthlySeries = useMemo(() => getMonthlySeries(data), [data]);
  const latestMonth = monthlySeries[monthlySeries.length - 1];
  const prevMonth = monthlySeries.length >= 2 ? monthlySeries[monthlySeries.length - 2] : undefined;

  const itemVariations = useMemo(() => getItemVariations(data), [data]);
  const topRisers = useMemo(
    () => itemVariations.filter((r) => r.deltaPct > 0).slice(0, 5),
    [itemVariations],
  );
  const topDrops = useMemo(
    () => [...itemVariations].filter((r) => r.deltaPct < 0).sort((a, b) => a.deltaPct - b.deltaPct).slice(0, 3),
    [itemVariations],
  );

  const categoryRows = useMemo(() => getCategoryVariations(data).slice(0, 5), [data]);
  const opportunities = useMemo(() => getBestStoreOpportunities(data).slice(0, 5), [data]);

  const monthDeltaBRL = latestMonth && prevMonth ? latestMonth.total - prevMonth.total : 0;
  const monthDeltaPct = prevMonth && prevMonth.total > 0 ? (monthDeltaBRL / prevMonth.total) * 100 : 0;
  const budget = data.monthlyBudget || 800;
  const budgetPct = latestMonth ? Math.min(100, Math.round((latestMonth.total / budget) * 100)) : 0;
  const pendingListCount = data.shoppingList.filter((i) => !i.checked).length;

  return (
    <div className="space-y-8">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E1E6E2] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#4E5B54]">
              {latestMonth ? `Resumo de ${formatMonthLabel(latestMonth.month)}` : 'Sem compras registradas'}
              <span aria-hidden="true" className="mx-2">·</span>
              {data.isDemoData ? 'Dados de demonstração' : 'Seus registros locais'}
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#18211C] [text-wrap:balance]">
              {latestMonth
                ? `${formatBRL(latestMonth.total)} gastos no mês`
                : 'Controle suas compras e preços reais'}
            </h1>
            <p className="mt-2 text-sm text-[#4E5B54] max-w-xl leading-relaxed">
              {latestMonth && prevMonth
                ? `Comparado a ${formatMonthLabel(prevMonth.month)}, seus gastos variaram ${formatSignedBRL(monthDeltaBRL)} (${formatPercent(monthDeltaPct)}). Todos os preços são normalizados por kg, L ou unidade.`
                : 'Importe uma NFC-e por foto, QR Code ou XML para acompanhar variações de preço e descobrir onde comprar mais barato.'}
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
              onClick={() => onNavigate('list')}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-4 py-2.5 text-sm font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              Abrir lista ({pendingListCount} pendentes)
            </button>
            <button
              type="button"
              onClick={onOpenVault}
              className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-medium text-[#4E5B54] hover:text-[#16523A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              {isEncrypted ? 'Cofre criptografado' : 'Ativar criptografia local'}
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
            {latestMonth ? latestMonth.purchaseCount : 0}
          </p>
          <p className="mt-2 font-mono tabular-nums text-xs text-[#4E5B54]">
            Ticket {latestMonth && latestMonth.purchaseCount > 0 ? formatBRL(latestMonth.total / latestMonth.purchaseCount) : formatBRL(0)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-5">
          <p className="text-xs text-[#4E5B54]">Mercados monitorados</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-[#18211C]">
            {data.stores.length}
          </p>
          <p className="mt-2 text-xs text-[#4E5B54]">
            {data.products.length} produtos no catálogo
          </p>
        </div>
      </section>

      {/* Main Analytics Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Spend Chart */}
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Evolução de gastos mensais</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">Total pago em todas as compras registradas</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16523A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ver histórico <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-6 h-64 w-full">
            {monthlySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1E6E2" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#4E5B54', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `R$ ${v}`}
                    tick={{ fill: '#4E5B54', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={68}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatBRL(Number(value)), 'Total gasto']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E1E6E2',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#16523A" radius={[8, 8, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#4E5B54]">
                Registre compras para visualizar o gráfico mensal.
              </div>
            )}
          </div>
        </div>

        {/* Category breakdown */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <h2 className="text-base font-semibold text-[#18211C]">Gasto por categoria</h2>
          <p className="text-xs text-[#4E5B54] mt-0.5">
            {latestMonth ? `Distribuição em ${formatMonthLabel(latestMonth.month)}` : 'Sem dados'}
          </p>

          <div className="mt-5 space-y-4">
            {categoryRows.length > 0 ? (
              categoryRows.map((cat) => {
                const share = latestMonth && latestMonth.total > 0
                  ? Math.round((cat.currentSpend / latestMonth.total) * 100)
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
                        className="h-full rounded-full"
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
        {/* Items that rose the most */}
        <div className="rounded-2xl bg-white border border-[#E1E6E2] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#18211C]">Itens que mais subiram</h2>
              <p className="text-xs text-[#4E5B54] mt-0.5">Preço médio normalizado (mês atual vs. anterior)</p>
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

        {/* Where to buy cheaper */}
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
