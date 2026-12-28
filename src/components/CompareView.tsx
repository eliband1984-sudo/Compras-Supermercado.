import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { AppData, CATEGORY_MAP } from '../types';
import {
  formatMonthLabel,
  getAvailableMonths,
  getCategoryVariations,
  getItemVariations,
  getStoreRankingByBasket,
  getStoreRankingByItem,
} from '../lib/analytics';
import { formatBRL, formatPercent, formatSignedBRL, formatUnitPrice } from '../lib/units';

interface CompareViewProps {
  data: AppData;
}

export const CompareView: React.FC<CompareViewProps> = ({ data }) => {
  const [section, setSection] = useState<'variation' | 'ranking'>('variation');
  const [varScope, setVarScope] = useState<'item' | 'category'>('item');
  const [rankScope, setRankScope] = useState<'basket' | 'item'>('basket');
  const [basketMode, setBasketMode] = useState<'list' | 'common'>('list');

  const months = useMemo(() => getAvailableMonths(data), [data]);
  const [selectedMonth, setSelectedMonth] = useState<string>(months[months.length - 1] || '');
  const activeMonth = months.includes(selectedMonth) ? selectedMonth : months[months.length - 1] || '';

  const [selectedProductId, setSelectedProductId] = useState<string>(data.products[0]?.id || '');
  const activeProductId = data.products.some((p) => p.id === selectedProductId)
    ? selectedProductId
    : data.products[0]?.id || '';

  const itemVars = useMemo(() => getItemVariations(data, activeMonth), [data, activeMonth]);
  const catVars = useMemo(() => getCategoryVariations(data, activeMonth), [data, activeMonth]);
  const basketRanking = useMemo(() => getStoreRankingByBasket(data, basketMode), [data, basketMode]);
  const itemRanking = useMemo(
    () => (activeProductId ? getStoreRankingByItem(data, activeProductId) : null),
    [data, activeProductId],
  );

  const variationChartData = useMemo(() => {
    if (varScope === 'item') {
      return itemVars.slice(0, 8).map((r) => ({
        name: r.product.canonicalName.length > 16 ? `${r.product.canonicalName.slice(0, 15)}…` : r.product.canonicalName,
        fullName: r.product.canonicalName,
        deltaPct: r.deltaPct,
      }));
    }
    return catVars.map((r) => ({
      name: r.categoryLabel,
      fullName: r.categoryLabel,
      deltaPct: r.avgPriceDeltaPct,
    }));
  }, [varScope, itemVars, catVars]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18211C]">
            Variação e ranking de preços
          </h1>
          <p className="text-sm text-[#4E5B54] mt-1">
            Todos os comparativos usam preços normalizados por kg, L ou unidade.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('variation')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px] ${
              section === 'variation'
                ? 'bg-white text-[#18211C] shadow-xs'
                : 'text-[#4E5B54] hover:text-[#18211C]'
            }`}
          >
            Variação mês a mês
          </button>
          <button
            type="button"
            onClick={() => setSection('ranking')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px] ${
              section === 'ranking'
                ? 'bg-white text-[#18211C] shadow-xs'
                : 'text-[#4E5B54] hover:text-[#18211C]'
            }`}
          >
            Ranking de mercados
          </button>
        </div>
      </div>

      {section === 'variation' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg">
              <button
                type="button"
                onClick={() => setVarScope('item')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer min-h-[34px] ${
                  varScope === 'item' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                Por item
              </button>
              <button
                type="button"
                onClick={() => setVarScope('category')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer min-h-[34px] ${
                  varScope === 'category' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                Por categoria
              </button>
            </div>

            {months.length >= 2 && (
              <div className="flex items-center gap-2 text-xs text-[#4E5B54]">
                <label htmlFor="month-select">Mês de referência:</label>
                <select
                  id="month-select"
                  value={activeMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] min-h-[38px]"
                >
                  {months.slice(1).map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)} vs. anterior
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {variationChartData.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#E1E6E2] p-6">
              <h2 className="text-base font-semibold text-[#18211C]">
                Variação percentual ({varScope === 'item' ? 'itens normalizados' : 'média por categoria'})
              </h2>
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={variationChartData} margin={{ top: 8, right: 8, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E1E6E2" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#4E5B54', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                    />
                    <YAxis
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fill: '#4E5B54', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      formatter={(v: unknown) => [formatPercent(Number(v)), 'Variação']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E1E6E2',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="deltaPct" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {variationChartData.map((entry, idx) => (
                        <Cell
                          key={`cell-${idx}`}
                          fill={entry.deltaPct > 0 ? '#B91C1C' : entry.deltaPct < 0 ? '#15803D' : '#6B7871'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Variation Table */}
          <section className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden">
            {varScope === 'item' ? (
              itemVars.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E1E6E2] bg-[#FAFBFB] text-[11px] text-[#4E5B54] font-medium">
                        <th className="px-5 py-3">Produto</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Mês anterior</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Mês atual</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Variação (R$)</th>
                        <th className="px-5 py-3 text-right whitespace-nowrap">Variação (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1E6E2]">
                      {itemVars.map((row) => (
                        <tr key={row.product.id} className="hover:bg-[#FAFBFB]">
                          <td className="px-5 py-3">
                            <p className="font-medium text-[#18211C]">{row.product.canonicalName}</p>
                            <p className="text-[11px] text-[#4E5B54]">
                              {CATEGORY_MAP[row.product.category]?.label}
                              <span aria-hidden="true" className="mx-1.5">·</span>
                              Menor agora: {row.cheapestStore} ({formatUnitPrice(row.cheapestPrice, row.baseUnit)})
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-[#4E5B54] whitespace-nowrap">
                            {formatUnitPrice(row.prevAvg, row.baseUnit)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#18211C] whitespace-nowrap">
                            {formatUnitPrice(row.currentAvg, row.baseUnit)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                              row.deltaBRL > 0 ? 'text-[#B91C1C]' : row.deltaBRL < 0 ? 'text-[#15803D]' : 'text-[#4E5B54]'
                            }`}
                          >
                            {formatSignedBRL(row.deltaBRL)}/{row.baseUnit}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <span
                              className={`font-mono tabular-nums font-semibold inline-flex items-center gap-0.5 ${
                                row.deltaPct > 0 ? 'text-[#B91C1C]' : row.deltaPct < 0 ? 'text-[#15803D]' : 'text-[#4E5B54]'
                              }`}
                            >
                              {row.deltaPct > 0 && <ArrowUpRight className="w-3.5 h-3.5" />}
                              {row.deltaPct < 0 && <ArrowDownRight className="w-3.5 h-3.5" />}
                              {formatPercent(row.deltaPct)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-12 text-center text-sm text-[#4E5B54]">
                  Registre compras em pelo menos dois meses diferentes para calcular a variação mês a mês.
                </div>
              )
            ) : (
              catVars.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E1E6E2] bg-[#FAFBFB] text-[11px] text-[#4E5B54] font-medium">
                        <th className="px-5 py-3">Categoria</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Gasto anterior</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Gasto atual</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Dif. gasto (R$)</th>
                        <th className="px-5 py-3 text-right whitespace-nowrap">Inflação média</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1E6E2]">
                      {catVars.map((row) => (
                        <tr key={row.categoryId} className="hover:bg-[#FAFBFB]">
                          <td className="px-5 py-3 font-medium text-[#18211C]">
                            {row.categoryLabel}
                            <span className="text-[11px] text-[#4E5B54] font-normal ml-2">
                              {row.itemCount} {row.itemCount === 1 ? 'item comparável' : 'itens comparáveis'}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-[#4E5B54] whitespace-nowrap">
                            {formatBRL(row.prevSpend)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#18211C] whitespace-nowrap">
                            {formatBRL(row.currentSpend)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#18211C]">
                            {formatSignedBRL(row.spendDeltaBRL)}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                row.avgPriceDeltaPct > 0 ? 'text-[#B91C1C]' : row.avgPriceDeltaPct < 0 ? 'text-[#15803D]' : 'text-[#4E5B54]'
                              }`}
                            >
                              {formatPercent(row.avgPriceDeltaPct)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-12 text-center text-sm text-[#4E5B54]">
                  Sem categorias registradas ainda.
                </div>
              )
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EFF2F0] rounded-lg">
              <button
                type="button"
                onClick={() => setRankScope('basket')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer min-h-[34px] ${
                  rankScope === 'basket' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                Por cesta de compras
              </button>
              <button
                type="button"
                onClick={() => setRankScope('item')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer min-h-[34px] ${
                  rankScope === 'item' ? 'bg-white text-[#18211C] shadow-xs' : 'text-[#4E5B54]'
                }`}
              >
                Por item
              </button>
            </div>

            {rankScope === 'basket' ? (
              <select
                aria-label="Origem da cesta"
                value={basketMode}
                onChange={(e) => setBasketMode(e.target.value as 'list' | 'common')}
                className="rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] min-h-[38px]"
              >
                <option value="list">Usar minha lista de compras</option>
                <option value="common">Usar cesta de itens frequentes</option>
              </select>
            ) : (
              <select
                aria-label="Selecionar produto"
                value={activeProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] min-h-[38px] max-w-xs"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.canonicalName} (R$/{p.baseUnit})
                  </option>
                ))}
              </select>
            )}
          </div>

          {rankScope === 'basket' ? (
            basketRanking.length > 0 ? (
              <div className="space-y-3">
                {basketRanking.map((row, idx) => (
                  <article
                    key={row.store.id}
                    className="rounded-2xl bg-white border border-[#E1E6E2] p-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#4E5B54]">
                          {idx === 0 ? 'Melhor opção estimada' : `${idx + 1}º no ranking`}
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span>
                            {row.matchedCount} de {row.totalBasketCount} itens encontrados ({row.coveragePct}%)
                          </span>
                        </p>
                        <h2 className="text-lg font-semibold text-[#18211C] mt-0.5">
                          {row.store.name}
                        </h2>
                        {row.store.neighborhood && (
                          <p className="text-xs text-[#4E5B54]">
                            {row.store.neighborhood}
                            {row.store.city ? `, ${row.store.city}` : ''}
                          </p>
                        )}
                      </div>
                      <div className="sm:text-right">
                        <p className="font-mono tabular-nums text-2xl font-bold text-[#18211C]">
                          {formatBRL(row.totalEstimated)}
                        </p>
                        <p
                          className={`font-mono tabular-nums text-xs mt-0.5 ${
                            idx === 0 ? 'text-[#15803D]' : 'text-[#4E5B54]'
                          }`}
                        >
                          {idx === 0
                            ? 'Menor total comparável'
                            : row.diffFromBestBRL > 0
                            ? `+${formatBRL(row.diffFromBestBRL)} vs. 1º`
                            : `${formatBRL(row.diffFromBestBRL)} (cobertura parcial)`}
                        </p>
                      </div>
                    </div>

                    {row.missingItems.length > 0 && (
                      <p className="mt-3 pt-3 border-t border-[#E1E6E2] text-xs text-[#4E5B54]">
                        Sem histórico recente neste mercado: {row.missingItems.join(', ')}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#E1E6E2] p-12 text-center text-sm text-[#4E5B54]">
                Adicione itens à lista e registre compras em mercados para comparar o custo da cesta.
              </div>
            )
          ) : itemRanking ? (
            <section className="rounded-2xl bg-white border border-[#E1E6E2] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E1E6E2] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#18211C]">
                    {itemRanking.product.canonicalName}
                  </h2>
                  <p className="text-xs text-[#4E5B54] mt-0.5">
                    Diferença entre o menor e o maior preço:{' '}
                    <span className="font-mono tabular-nums font-medium text-[#15803D]">
                      {itemRanking.potentialSavingsPct.toFixed(1)}%
                    </span>
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-[#4E5B54]">
                  Base: R$/{itemRanking.product.baseUnit}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#E1E6E2] bg-[#FAFBFB] text-[11px] text-[#4E5B54] font-medium">
                      <th className="px-5 py-3">Posição / Mercado</th>
                      <th className="px-3 py-3 text-right whitespace-nowrap">Último preço</th>
                      <th className="px-3 py-3 text-right whitespace-nowrap">Média histórica</th>
                      <th className="px-5 py-3 text-right whitespace-nowrap">Diferença</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E6E2]">
                    {itemRanking.rows.map((row, idx) => (
                      <tr key={row.store.id} className="hover:bg-[#FAFBFB]">
                        <td className="px-5 py-3">
                          <p className="font-medium text-[#18211C]">
                            {idx + 1}. {row.store.name}
                          </p>
                          <p className="text-[11px] text-[#4E5B54]">
                            {row.samples} {row.samples === 1 ? 'compra' : 'compras'}
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            Última em {row.lastDate.split('-').reverse().join('/')}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#18211C] whitespace-nowrap">
                          {formatUnitPrice(row.latestPrice, itemRanking.product.baseUnit)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#4E5B54] whitespace-nowrap">
                          {formatUnitPrice(row.avgPrice, itemRanking.product.baseUnit)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {idx === 0 ? (
                            <span className="text-[#15803D] font-medium">Mais barato</span>
                          ) : (
                            <span className="text-[#B91C1C]">
                              +{formatPercent(row.diffFromBestPct).replace('+', '')} (+{formatBRL(row.diffFromBestBRL)})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E1E6E2] p-12 text-center text-sm text-[#4E5B54]">
              Selecione um produto com compras registradas para ver o ranking.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
