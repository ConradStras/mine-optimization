import { useState } from 'react';
import { CATEGORY_LABELS, RATE_DEFS, type Analysis, type EconomicInputs, type LedgerRow } from '../engine';
import { Download } from '../components/Icons';
import { NumInput } from '../components/NumInput';
import { toCsv, downloadText } from '../lib/csv';
import { currencySymbol, fromDisplay, money, num, toDisplay, type Money } from '../lib/format';
import { useAnalysis, useMoney } from '../state/context';
import { useStore } from '../state/store';

const COLS: { key: keyof LedgerRow; label: string; hint: string; money?: boolean; digits?: number }[] = [
  { key: 'energyOutMWh', label: 'Delivered MWh', hint: 'Energy delivered that year', digits: 0 },
  { key: 'revenue', label: 'Energy sold', hint: 'Value of the energy delivered', money: true },
  { key: 'ancillary', label: 'Grid support', hint: 'Ancillary services income', money: true },
  { key: 'chargingCost', label: 'Energy bought', hint: 'Electricity bought to pump', money: true },
  { key: 'om', label: 'Upkeep (O&M)', hint: 'Operating and maintenance cost', money: true },
  {
    key: 'ebitda',
    label: 'Operating profit (EBITDA)',
    hint: 'Earnings before interest, tax, depreciation and amortisation',
    money: true,
  },
  {
    key: 'depreciation',
    label: 'Tax write-off',
    hint: 'Depreciation: build cost spread over years for tax',
    money: true,
  },
  { key: 'tax', label: 'Tax', hint: 'Company tax paid', money: true },
  { key: 'capex', label: 'Build & replacements', hint: 'Capital spent that year (CAPEX)', money: true },
  {
    key: 'fcff',
    label: 'Cash left over',
    hint: 'Free cash flow: operating profit less tax and capital spent',
    money: true,
  },
  { key: 'cumulative', label: 'Running total', hint: 'Cash left over, added up year by year', money: true },
  {
    key: 'pv',
    label: 'Worth today',
    hint: 'Present value: that year’s cash discounted to today',
    money: true,
  },
];

export function Ledger({ rows }: { rows: LedgerRow[] }) {
  const m = useMoney();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.filter((r) => r.year <= 10 || r.capex > 0 || r.year === rows.length - 1);
  return (
    <div className="ledger">
      <div className="ledger__scroll" tabIndex={0} aria-label="Annual cash flow ledger">
        <table>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {COLS.map((c) => (
                <th key={c.key} scope="col" className="num" title={c.hint}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.year} className={r.capex > 0 ? 'is-capex' : ''}>
                <th scope="row">{r.year === 0 ? 'Build' : r.year}</th>
                {COLS.map((c) => {
                  const v = r[c.key] as number;
                  return (
                    <td key={c.key} className={`num mono${v < 0 ? ' is-neg' : ''}`}>
                      {c.money ? (Math.abs(v) < 0.5 ? '—' : money(v, m)) : num(v, c.digits ?? 0)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown.length || all ? (
        <button className="link" onClick={() => setAll((a) => !a)}>
          {all ? 'Show the first ten years and replacement years' : `Show all ${rows.length - 1} years`}
        </button>
      ) : null}
    </div>
  );
}

export function CostTable() {
  const { analysis, costLibrary } = useAnalysis();
  const m = useMoney();
  const setRate = useStore((s) => s.setRate);
  const overrides = useStore((s) => s.rateOverrides);
  const sym = currencySymbol(m.currency);
  const lines = [...analysis.costs.lines].sort((a, b) => b.capex - a.capex);
  if (lines.length === 0) return <p className="chart-empty">Place components to see their cost.</p>;
  return (
    <div className="boq boq--edit">
      <div className="boq__scroll">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th className="num">Quantity</th>
              <th className="num">Rate</th>
              <th className="num">CAPEX</th>
              <th className="num">Upkeep / yr</th>
              <th className="num">Life</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const def = RATE_DEFS.find((d) => d.key === l.rateKey);
              const editable = l.rateFactor === 1;
              return (
                <tr key={l.id}>
                  <td>
                    {l.label}
                    <span className="boq__cat">{CATEGORY_LABELS[l.category]}</span>
                  </td>
                  <td className="num mono">
                    {num(l.quantity, l.quantity < 10 ? 1 : 0)} {l.unit}
                  </td>
                  <td className="num">
                    {editable ? (
                      <NumInput
                        label={`${l.label} rate`}
                        value={toDisplay(costLibrary.rates[l.rateKey], m)}
                        prefix={sym}
                        unit={def?.per ? `/${def.per}` : ''}
                        digits={0}
                        changed={overrides[l.rateKey] !== undefined}
                        onChange={(v) => setRate(l.rateKey, fromDisplay(v, m))}
                      />
                    ) : (
                      <span
                        className="mono"
                        title="Pipe rates scale with bore, material and head. Edit the base rate in the cost library."
                      >
                        {money(l.rate, m)}/{l.unit}
                      </span>
                    )}
                  </td>
                  <td className="num mono">{money(l.capex, m)}</td>
                  <td className="num mono">{money(l.omPerYear, m)}</td>
                  <td className="num mono">{l.lifeYears} yr</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td />
              <td />
              <td className="num mono">{money(analysis.costs.totalCapex, m)}</td>
              <td className="num mono">{money(analysis.costs.totalOmPerYear, m)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="chart-note">
        Change a rate here and it updates the cost library for this project, and every result with it. Fixed
        amounts (site establishment, lump sums) are in the library.
      </p>
    </div>
  );
}

/** Ledger, assumptions and bill of quantities as one CSV, in the display currency. */
function exportCsv(analysis: Analysis, inputs: EconomicInputs, m: Money, name: string) {
  const e = analysis.economics;
  const cur = m.currency;
  const v = (usd: number) => toDisplay(usd, m);
  const rows: (string | number | undefined)[][] = [
    [`Shaftline pumped storage: ${name}`],
    [`Currency`, cur, m.currency === 'ZAR' ? `R${m.zarPerUsd} per USD` : ''],
    [],
    ['Assumptions'],
    ['WACC', inputs.finance.wacc],
    ['Project life (years)', inputs.finance.lifeYears],
    ['Tax rate', inputs.finance.taxRate],
    ['Tariff escalation', inputs.finance.tariffEscalation],
    ['Cost inflation', inputs.finance.costInflation],
    ['Availability', inputs.finance.availability],
    ['Degradation per year', inputs.finance.degradation],
    [`Ancillary income (${cur}/kW/yr)`, v(inputs.finance.ancillaryPerKW)],
    ['Tax depreciation (years)', inputs.finance.depreciationYears],
    ['Market', inputs.operation.market],
    ['Mine peak load (MW)', inputs.operation.mineLoadMW],
    ['Export price share', inputs.operation.exportShare],
    ['Strategy', inputs.operation.strategy],
    ...(['high', 'low'] as const).flatMap((s) =>
      (['peak', 'standard', 'offPeak'] as const).map((b) => [
        `Tariff ${s} season ${b} (${cur}/MWh)`,
        v(inputs.tariff.prices[s][b]),
      ]),
    ),
    ['High-demand months', inputs.tariff.highSeasonMonths],
    [],
  ];
  if (e) {
    rows.push(
      ['Results'],
      [`NPV (${cur})`, v(e.dcf.npv)],
      ['IRR', e.dcf.irr],
      ['Payback (years)', e.dcf.payback],
      ['Discounted payback (years)', e.dcf.discountedPayback],
      [`LCOS (${cur}/MWh)`, e.dcf.lcos !== undefined ? v(e.dcf.lcos) : undefined],
      ['Energy bought per year (MWh)', e.dispatch.energyInMWh],
      ['Energy delivered per year (MWh)', e.dispatch.energyOutMWh],
      [`Charging cost, year 1 (${cur})`, v(e.dispatch.chargingCost)],
      [`Energy value, year 1 (${cur})`, v(e.dispatch.dischargeValue)],
      [],
      ['Ledger'],
      ['Year', ...COLS.map((c) => (c.money ? `${c.label} (${cur})` : c.label)), 'Discount factor'],
      ...e.dcf.rows.map((r) => [
        r.year,
        ...COLS.map((c) => (c.money ? v(r[c.key] as number) : (r[c.key] as number))),
        r.discountFactor,
      ]),
      [],
    );
  }
  rows.push(
    ['Bill of quantities'],
    [
      'Item',
      'Category',
      'Quantity',
      'Unit',
      `Rate (${cur})`,
      `Fixed (${cur})`,
      `CAPEX (${cur})`,
      `O&M per year (${cur})`,
      'Life (years)',
    ],
    ...analysis.costs.lines.map((l) => [
      l.label,
      CATEGORY_LABELS[l.category],
      l.quantity,
      l.unit,
      v(l.rate),
      v(l.fixed),
      v(l.capex),
      v(l.omPerYear),
      l.lifeYears,
    ]),
    ['Total', '', '', '', '', '', v(analysis.costs.totalCapex), v(analysis.costs.totalOmPerYear)],
  );
  downloadText(`pumped-storage-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, toCsv(rows));
}

export function ExportButton({ name }: { name: string }) {
  const { analysis, economics } = useAnalysis();
  const m = useMoney();
  return (
    <button className="btn btn--ghost btn--sm" onClick={() => exportCsv(analysis, economics, m, name)}>
      <Download size={14} /> Export CSV
    </button>
  );
}
