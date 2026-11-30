import { useState, type ReactNode } from 'react';
import {
  BANDS,
  BAND_LABELS,
  CATEGORY_LABELS,
  COST_CATEGORIES,
  COST_PRESETS,
  DAY_LABELS,
  DAY_TYPES,
  DEFAULT_FINANCE,
  DEFAULT_OPERATION,
  RATE_DEFS,
  SEASONS,
  SEASON_LABELS,
  TARIFF_PRESETS,
  averageSpread,
  type Band,
  type CostPresetId,
  type FinanceInputs,
  type TariffPresetId,
} from '../engine';
import { NumberField, SelectField } from '../components/Field';
import { Down } from '../components/Icons';
import { NumInput } from '../components/NumInput';
import { Term } from '../learn/Term';
import { currencySymbol, fromDisplay, money, perKWh, toDisplay } from '../lib/format';
import { useAnalysis, useMoney } from '../state/context';
import { useStore } from '../state/store';

function Group({
  id,
  title,
  termId,
  summary,
  changed,
  onReset,
  defaultOpen,
  children,
}: {
  id: string;
  title: string;
  /** Term card that explains the group, shown beside the title. */
  termId?: string;
  summary: ReactNode;
  changed: number;
  onReset?: () => void;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <section className={`agroup${open ? ' is-open' : ''}`} aria-labelledby={`ag-${id}`}>
      <header className="agroup__head">
        <button
          className="agroup__toggle"
          aria-expanded={open}
          aria-controls={`ag-body-${id}`}
          onClick={() => setOpen((o) => !o)}
        >
          <Down size={14} className="agroup__chev" />
          <span id={`ag-${id}`} className="agroup__title">
            {title}
          </span>
          {changed > 0 && (
            <span className="agroup__changed" title={`${changed} changed from the preset`}>
              {changed} edited
            </span>
          )}
        </button>
        {termId && (
          <span className="agroup__term">
            <Term id={termId}>Explain</Term>
          </span>
        )}
        {!open && <p className="agroup__summary">{summary}</p>}
      </header>
      {open && (
        <div className="agroup__body" id={`ag-body-${id}`}>
          {children}
          {onReset && changed > 0 && (
            <button className="link agroup__reset" onClick={onReset}>
              Reset to preset
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const countDiff = <T extends object>(a: T, b: T) =>
  (Object.keys(a) as (keyof T)[]).filter((k) => a[k] !== b[k]).length;

/* ---------- Market & operation ---------- */

function OperationGroup() {
  const op = useStore((s) => s.operation);
  const set = useStore((s) => s.setOperation);
  const reset = useStore((s) => s.resetEconomics);
  return (
    <Group
      id="operation"
      title="Market & operation"
      termId="dispatch"
      defaultOpen
      changed={countDiff(op, DEFAULT_OPERATION)}
      onReset={() => reset('operation')}
      summary={
        <>
          {op.market === 'mineLoad' ? `Behind the meter, ${op.mineLoadMW} MW mine` : 'Trading on the grid'} ·{' '}
          {op.strategy === 'peak' ? 'peak only' : 'peak + standard'}
        </>
      }
    >
      <SelectField
        label={<Term id="mineLoad">Who uses the energy</Term>}
        value={op.market}
        options={[
          { value: 'mineLoad', label: 'The mine' },
          { value: 'grid', label: 'Sold to the grid' },
        ]}
        onChange={(market) => set({ market })}
      />
      {op.market === 'mineLoad' && (
        <>
          <NumberField
            label="Mine peak load"
            value={op.mineLoadMW}
            unit="MW"
            min={1}
            max={500}
            step={1}
            digits={0}
            log
            hint="Two day shifts and a lighter night shift; less at weekends."
            onChange={(mineLoadMW) => set({ mineLoadMW })}
          />
          <NumberField
            label="Export price"
            value={op.exportShare}
            unit="% of tariff"
            scale={100}
            min={0}
            max={100}
            step={5}
            digits={0}
            hint="Paid for energy beyond the mine’s load. Below what pumping cost, the plant holds back instead."
            onChange={(exportShare) => set({ exportShare })}
          />
        </>
      )}
      <SelectField
        label={<Term id="dispatch">Generate during</Term>}
        value={op.strategy}
        options={[
          { value: 'peak', label: 'Peak only' },
          { value: 'peakStandard', label: 'Peak + standard' },
        ]}
        onChange={(strategy) => set({ strategy })}
      />
    </Group>
  );
}

/* ---------- Tariff ---------- */

const NEXT_BAND: Record<Band, Band> = { offPeak: 'standard', standard: 'peak', peak: 'offPeak' };

function TouGrid() {
  const tariff = useStore((s) => s.tariff);
  const setHour = useStore((s) => s.setTariffHour);
  return (
    <div className="tou">
      <div className="tou__legend">
        {BANDS.map((b) => (
          <span key={b}>
            <i className={`band band--${b}`} /> {BAND_LABELS[b]}
          </span>
        ))}
      </div>
      {DAY_TYPES.map((d) => (
        <div key={d} className="tou__row">
          <span className="tou__day">{DAY_LABELS[d].slice(0, 3)}</span>
          <div className="tou__hours" role="group" aria-label={`${DAY_LABELS[d]} hours`}>
            {tariff.schedule[d].map((b, h) => (
              <button
                key={h}
                className={`band band--${b}`}
                title={`${DAY_LABELS[d]} ${String(h).padStart(2, '0')}:00 – ${BAND_LABELS[b]}. Click to change.`}
                aria-label={`${DAY_LABELS[d]} ${h}:00, ${BAND_LABELS[b]}`}
                onClick={() => setHour(d, h, NEXT_BAND[b])}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="tou__axis" aria-hidden="true">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      <p className="field__hint">Click an hour to cycle its band.</p>
    </div>
  );
}

function TariffGroup() {
  const tariff = useStore((s) => s.tariff);
  const preset = useStore((s) => s.tariffPreset);
  const setPreset = useStore((s) => s.setTariffPreset);
  const setPrice = useStore((s) => s.setTariffPrice);
  const setMonths = useStore((s) => s.setHighSeasonMonths);
  const reset = useStore((s) => s.resetEconomics);
  const m = useMoney();
  const sym = currencySymbol(m.currency);
  const base = TARIFF_PRESETS.southAfrica.tariff;
  let changed = 0;
  for (const s of SEASONS) for (const b of BANDS) if (tariff.prices[s][b] !== base.prices[s][b]) changed++;
  for (const d of DAY_TYPES) tariff.schedule[d].forEach((b, h) => b !== base.schedule[d][h] && changed++);
  if (tariff.highSeasonMonths !== base.highSeasonMonths) changed++;
  return (
    <Group
      id="tariff"
      title="Tariff"
      termId="timeOfUse"
      defaultOpen
      changed={changed}
      onReset={() => reset('tariff')}
      summary={
        <>
          Price gap {money(averageSpread(tariff), m)}/MWh · peak {sym}
          {perKWh(tariff.prices.high.peak, m).toFixed(2)}/kWh in winter
        </>
      }
    >
      <div className="field">
        <div className="field__top">
          <label htmlFor="tariff-preset">Start from</label>
        </div>
        <select
          id="tariff-preset"
          className="select-input"
          value={preset ?? 'custom'}
          onChange={(e) => e.target.value !== 'custom' && setPreset(e.target.value as TariffPresetId)}
        >
          {(Object.keys(TARIFF_PRESETS) as TariffPresetId[]).map((id) => (
            <option key={id} value={id}>
              {TARIFF_PRESETS[id].label}
            </option>
          ))}
          {preset === null && <option value="custom">Your own edits</option>}
        </select>
        {preset && <div className="field__hint">{TARIFF_PRESETS[preset].note}</div>}
      </div>
      <table className="ptable">
        <caption className="sr-only">Energy price by season and band, {sym} per kWh</caption>
        <thead>
          <tr>
            <th scope="col">{sym}/kWh</th>
            {SEASONS.map((s) => (
              <th key={s} scope="col">
                {SEASON_LABELS[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {BANDS.map((b) => (
            <tr key={b}>
              <th scope="row">
                <i className={`band band--${b}`} /> {BAND_LABELS[b]}
              </th>
              {SEASONS.map((s) => (
                <td key={s}>
                  <NumInput
                    label={`${SEASON_LABELS[s]} ${BAND_LABELS[b]} price`}
                    value={perKWh(tariff.prices[s][b], m)}
                    digits={m.currency === 'ZAR' ? 2 : 3}
                    changed={tariff.prices[s][b] !== base.prices[s][b]}
                    onChange={(v) => setPrice(s, b, fromDisplay(v * 1000, m))}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="spread-readout">
        <Term id="arbitrageSpread">Average price gap</Term>
        <b className="mono">{money(averageSpread(tariff), m)}/MWh</b>
      </div>
      <NumberField
        label="High-demand season"
        value={tariff.highSeasonMonths}
        unit="months"
        min={0}
        max={12}
        step={1}
        digits={0}
        onChange={setMonths}
      />
      <TouGrid />
    </Group>
  );
}

/* ---------- Finance ---------- */

function FinanceGroup() {
  const f = useStore((s) => s.finance);
  const set = useStore((s) => s.setFinance);
  const reset = useStore((s) => s.resetEconomics);
  const m = useMoney();
  const pctField = (
    key: keyof FinanceInputs,
    label: ReactNode,
    max: number,
    step: number,
    digits = 1,
    hint?: string,
  ) => (
    <NumberField
      label={label}
      value={f[key]}
      unit="%"
      scale={100}
      min={0}
      max={max}
      step={step}
      digits={digits}
      hint={hint}
      onChange={(v) => set({ [key]: v } as Partial<FinanceInputs>)}
    />
  );
  return (
    <Group
      id="finance"
      title="Finance"
      termId="npv"
      defaultOpen
      changed={countDiff(f, DEFAULT_FINANCE)}
      onReset={() => reset('finance')}
      summary={
        <>
          {(f.wacc * 100).toFixed(1)}% return · {f.lifeYears} years · tax {(f.taxRate * 100).toFixed(0)}%
        </>
      }
    >
      {pctField(
        'wacc',
        <Term id="wacc">Return investors expect</Term>,
        20,
        0.25,
        2,
        'The cost of capital (WACC): what lenders and shareholders want back each year.',
      )}
      <NumberField
        label="Project life"
        value={f.lifeYears}
        unit="years"
        min={5}
        max={60}
        step={1}
        digits={0}
        onChange={(lifeYears) => set({ lifeYears })}
      />
      {pctField('taxRate', 'Company tax', 45, 0.5)}
      {pctField('tariffEscalation', 'Electricity price rise', 15, 0.25, 2, 'Each year (tariff escalation).')}
      {pctField(
        'costInflation',
        'Cost rise',
        15,
        0.25,
        2,
        'Each year, for upkeep and replacements (cost inflation).',
      )}
      {pctField(
        'availability',
        <Term id="degradation">Time available to run</Term>,
        100,
        0.5,
        1,
        'Availability: the rest is lost to maintenance and breakdowns.',
      )}
      {pctField('degradation', 'Output lost to wear', 2, 0.05, 2, 'Each year (degradation).')}
      <NumberField
        label="Grid support income"
        value={toDisplay(f.ancillaryPerKW, m)}
        unit={`${currencySymbol(m.currency)}/kW·yr`}
        min={0}
        max={m.currency === 'ZAR' ? 2000 : 120}
        step={m.currency === 'ZAR' ? 10 : 1}
        digits={0}
        hint="Ancillary services: paid per kW for standing by as reserve, black start or demand response."
        onChange={(v) => set({ ancillaryPerKW: fromDisplay(v, m) })}
      />
      <NumberField
        label={<Term id="depreciation">Tax write-off period</Term>}
        value={f.depreciationYears}
        unit="years"
        min={1}
        max={40}
        step={1}
        digits={0}
        onChange={(depreciationYears) => set({ depreciationYears })}
      />
    </Group>
  );
}

/* ---------- Cost library ---------- */

function CostGroup() {
  const preset = useStore((s) => s.costPreset);
  const setPreset = useStore((s) => s.setCostPreset);
  const overrides = useStore((s) => s.rateOverrides);
  const termOverrides = useStore((s) => s.termOverrides);
  const setRate = useStore((s) => s.setRate);
  const setTerms = useStore((s) => s.setTerms);
  const resetCosts = useStore((s) => s.resetCosts);
  const { costLibrary, analysis } = useAnalysis();
  const m = useMoney();
  const sym = currencySymbol(m.currency);
  const base = COST_PRESETS[preset].library;
  const used = new Set(analysis.costs.lines.map((l) => l.rateKey));
  const changed = Object.keys(overrides).length + Object.keys(termOverrides).length;
  return (
    <Group
      id="costs"
      title="Cost library"
      termId="capex"
      changed={changed}
      onReset={resetCosts}
      summary={
        <>
          {COST_PRESETS[preset].label} rates · {money(analysis.costs.totalCapex, m)} for this design
        </>
      }
    >
      <SelectField<CostPresetId>
        label="Rates for"
        value={preset}
        options={(Object.keys(COST_PRESETS) as CostPresetId[]).map((id) => ({
          value: id,
          label: COST_PRESETS[id].label,
        }))}
        onChange={setPreset}
      />
      <p className="field__hint">
        Indicative 2026 rates, excluding owner’s costs, contingency and VAT. Your edits apply to this project
        and sit on top of the preset. Rates in <b>bold</b> are used by the current design.
      </p>
      {COST_CATEGORIES.map((c) => (
        <div key={c} className="lib">
          <div className="lib__head">
            <h4>{CATEGORY_LABELS[c]}</h4>
            <span className="lib__terms">
              <NumInput
                label={`${CATEGORY_LABELS[c]} O&M per year`}
                value={costLibrary.terms[c].omPct}
                unit="% upkeep"
                digits={2}
                changed={termOverrides[c]?.omPct !== undefined}
                onChange={(omPct) => setTerms(c, { omPct })}
              />
              <NumInput
                label={`${CATEGORY_LABELS[c]} life`}
                value={costLibrary.terms[c].life}
                unit="yr"
                digits={0}
                min={1}
                changed={termOverrides[c]?.life !== undefined}
                onChange={(life) => setTerms(c, { life })}
              />
            </span>
          </div>
          <ul>
            {RATE_DEFS.filter((d) => d.category === c).map((d) => {
              const isChanged = overrides[d.key] !== undefined;
              return (
                <li key={d.key} className={used.has(d.key) ? 'is-used' : ''}>
                  <span className="lib__label" title={d.hint}>
                    {d.label}
                  </span>
                  <NumInput
                    label={`${d.label} rate`}
                    value={toDisplay(costLibrary.rates[d.key], m)}
                    prefix={sym}
                    unit={d.per ? `/${d.per}` : ''}
                    digits={0}
                    changed={isChanged}
                    onChange={(v) => {
                      const usd = fromDisplay(v, m);
                      setRate(d.key, Math.abs(usd - base.rates[d.key]) < 1e-9 ? null : usd);
                    }}
                  />
                  {isChanged && (
                    <button
                      className="icon-btn icon-btn--sm lib__undo"
                      aria-label={`Reset ${d.label} to preset`}
                      title={`Preset: ${money(base.rates[d.key], m)}`}
                      onClick={() => setRate(d.key, null)}
                    >
                      ↺
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Group>
  );
}

export function Assumptions() {
  const zarPerUsd = useStore((s) => s.zarPerUsd);
  const setZarPerUsd = useStore((s) => s.setZarPerUsd);
  const currency = useStore((s) => s.currency);
  return (
    <div className="assumptions-rail">
      <div className="rail__intro">
        <h2>Assumptions</h2>
        <p>Every change updates the results at once. Edits are saved with this project.</p>
      </div>
      <OperationGroup />
      <TariffGroup />
      <FinanceGroup />
      <CostGroup />
      {currency === 'ZAR' && (
        <div className="rail__fx">
          <NumberField
            label="Exchange rate"
            value={zarPerUsd}
            unit="R per $"
            min={10}
            max={30}
            step={0.1}
            digits={2}
            hint="The engine works in dollars; prices you type in rand convert at this rate."
            onChange={setZarPerUsd}
          />
        </div>
      )}
    </div>
  );
}
