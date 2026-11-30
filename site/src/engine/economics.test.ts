import { describe, expect, it } from 'vitest';
import { TEMPLATES, toLayout } from '../model/templates';
import {
  COST_PRESETS,
  DEFAULT_FINANCE,
  DEFAULT_OPERATION,
  TARIFF_PRESETS,
  analyse,
  averageSpread,
  dayWeights,
  dispatchDay,
  dispatchYear,
  irrOf,
  npvOf,
  resolveLibrary,
  runDcf,
  scaleSpread,
  sensitivityGrid,
  tornado,
  type CostLine,
  type FinanceInputs,
  type OperationInputs,
  type Storage,
} from '.';

const SA = TARIFF_PRESETS.southAfrica.tariff;
const store: Storage = { capacityKWh: 100_000, chargeKW: 25_000, dischargeKW: 20_000, roundTrip: 0.75 };
const gridOp: OperationInputs = { ...DEFAULT_OPERATION, market: 'grid' };

/** A single cost line, for finance checks against hand calculation. */
const item = (capex: number, lifeYears = 100, omPerYear = 0): CostLine => ({
  id: 'x',
  label: 'x',
  category: 'civil',
  quantity: 1,
  unit: 'item',
  rate: capex,
  fixed: 0,
  capex,
  omPerYear,
  lifeYears,
  rateKey: 'controls',
  rateFactor: 1,
});
const plain: FinanceInputs = {
  ...DEFAULT_FINANCE,
  lifeYears: 10,
  wacc: 0.1,
  taxRate: 0,
  tariffEscalation: 0,
  costInflation: 0,
  availability: 1,
  degradation: 0,
  ancillaryPerKW: 0,
  depreciationYears: 10,
};
const y1 = (value: number, cost = 0) => ({
  energyInMWh: 0,
  energyOutMWh: 100,
  chargingCost: cost,
  dischargeValue: value,
  capacityKW: 1000,
});
/** Present value of 1 a year for n years at rate r. */
const annuity = (r: number, n: number) => (1 - Math.pow(1 + r, -n)) / r;

describe('tariff', () => {
  it('representative days add up to a year', () => {
    const w = dayWeights(SA);
    const days = Object.values(w).flatMap((s) => Object.values(s));
    expect(days.reduce((a, b) => a + b, 0)).toBeCloseTo(365, 9);
  });

  it('stretching the spread scales the average spread and keeps off-peak', () => {
    const t = scaleSpread(SA, 1.5);
    expect(averageSpread(t)).toBeCloseTo(averageSpread(SA) * 1.5, 9);
    expect(t.prices.high.offPeak).toBe(SA.prices.high.offPeak);
  });
});

describe('dispatch', () => {
  const day = (op = gridOp, load = 1e9) => {
    const bands = SA.schedule.weekday;
    return dispatchDay(
      store,
      bands.map((b) => SA.prices.high[b]),
      bands,
      bands.map(() => load),
      op,
    );
  };

  it('closes the energy balance over a steady-state day: out = in × RTE', () => {
    const d = day();
    expect(d.energyOut).toBeGreaterThan(0);
    expect(d.energyOut).toBeCloseTo(d.energyIn * store.roundTrip, 6);
  });

  it('pumps only off-peak, generates only in peak, and stays between empty and full', () => {
    const d = day();
    for (const h of d.hours) {
      if (h.chargeKW > 0) expect(h.band).toBe('offPeak');
      if (h.dischargeKW > 0) expect(h.band).toBe('peak');
      expect(h.soc).toBeGreaterThanOrEqual(-1e-12);
      expect(h.soc).toBeLessThanOrEqual(1 + 1e-12);
      expect(h.chargeKW).toBeLessThanOrEqual(store.chargeKW);
      expect(h.dischargeKW).toBeLessThanOrEqual(store.dischargeKW);
    }
    // 5 peak hours × 20 MW = 100 MWh, exactly the store's capacity.
    expect(d.energyOut).toBeCloseTo(100_000, 6);
  });

  it('does not cycle when the spread cannot cover the losses (an all off-peak Sunday)', () => {
    const bands = SA.schedule.sunday;
    const d = dispatchDay(
      store,
      bands.map((b) => SA.prices.high[b]),
      bands,
      bands.map(() => 1e9),
      gridOp,
    );
    expect(d.energyIn).toBe(0);
    expect(d.energyOut).toBe(0);
  });

  it('behind the meter, never delivers more than the mine uses unless export pays', () => {
    const d = day({ ...DEFAULT_OPERATION, exportShare: 0 }, 8_000);
    for (const h of d.hours) expect(h.dischargeKW).toBeLessThanOrEqual(8_000 + 1e-9);
    expect(d.hours.some((h) => h.loadLimited)).toBe(true);
  });

  it('generating in standard hours keeps enough back for the evening peak', () => {
    const d = day({ ...gridOp, strategy: 'peakStandard' });
    const evening = d.hours.filter((h) => h.hour >= 18 && h.hour < 20);
    expect(evening.every((h) => h.dischargeKW > 0)).toBe(true);
  });

  it('a year multiplies each representative day by its count', () => {
    const y = dispatchYear(store, SA, gridOp);
    let out = 0;
    for (const s of ['high', 'low'] as const)
      for (const t of ['weekday', 'saturday', 'sunday'] as const)
        out += y.days[s][t].energyOut * y.weights[s][t];
    expect(y.energyOutMWh).toBeCloseTo(out / 1000, 6);
    expect(y.margin).toBeCloseTo(y.dischargeValue - y.chargingCost, 6);
  });
});

describe('discounted cash flow (hand calculations)', () => {
  it('NPV, IRR and payback of a level annuity', () => {
    const r = runDcf([item(1000)], y1(200), plain);
    expect(r.npv).toBeCloseTo(-1000 + 200 * annuity(0.1, 10), 6); // 228.913…
    expect(r.irr!).toBeCloseTo(0.150984, 5);
    expect(r.payback).toBeCloseTo(5, 9);
    expect(
      npvOf(
        r.rows.map((x) => x.fcff),
        r.irr!,
      ),
    ).toBeCloseTo(0, 4);
  });

  it('tax with straight-line depreciation', () => {
    // EBITDA 200, depreciation 100 → tax 30% × 100 = 30, FCFF 170.
    const r = runDcf([item(1000)], y1(200), { ...plain, taxRate: 0.3 });
    expect(r.rows[1]!.tax).toBeCloseTo(30, 9);
    expect(r.npv).toBeCloseTo(-1000 + 170 * annuity(0.1, 10), 6);
  });

  it('carries tax losses forward', () => {
    const r = runDcf([item(1000)], y1(50), { ...plain, taxRate: 0.3, depreciationYears: 2 });
    // Years 1–2: EBITDA 50 − depreciation 500 = −450 each, so 900 of losses absorb 18 years of profit.
    expect(r.rows.slice(1).every((x) => x.tax === 0)).toBe(true);
  });

  it('replaces items at the end of their life with cost inflation', () => {
    const r = runDcf([item(100, 4)], y1(50), { ...plain, costInflation: 0.05 });
    expect(r.rows[4]!.capex).toBeCloseTo(100 * 1.05 ** 4, 9);
    expect(r.rows[8]!.capex).toBeCloseTo(100 * 1.05 ** 8, 9);
    expect(r.rows[10]!.capex).toBe(0);
  });

  it('escalates the tariff and degrades output', () => {
    const r = runDcf([item(1000)], y1(200, 50), {
      ...plain,
      tariffEscalation: 0.06,
      degradation: 0.01,
      availability: 0.9,
    });
    const k = 0.9 * 0.99 ** 2 * 1.06 ** 2; // year 3
    expect(r.rows[3]!.revenue).toBeCloseTo(200 * k, 9);
    expect(r.rows[3]!.chargingCost).toBeCloseTo(50 * k, 9);
  });

  it('LCOS is discounted cost over discounted energy', () => {
    const r = runDcf([item(1000, 100, 20)], y1(0, 30), plain);
    const pvCost = 1000 + (20 + 30) * annuity(0.1, 10);
    expect(r.lcos!).toBeCloseTo(pvCost / (100 * annuity(0.1, 10)), 6);
    expect(r.levelisedValue).toBeCloseTo(0, 9);
  });

  it('IRR is undefined when cash never turns positive', () => {
    expect(irrOf([-100, -1, -1])).toBeUndefined();
  });
});

describe('cost library', () => {
  it('South African rates make civil works cheaper than international ones', () => {
    expect(COST_PRESETS.southAfrica.library.rates['lower.excavated']).toBeLessThan(
      COST_PRESETS.international.library.rates['lower.excavated'],
    );
  });

  it('a project override reprices the matching line and the total still sums', () => {
    const layout = toLayout(TEMPLATES[0]!);
    const before = analyse(layout);
    const lib = resolveLibrary('international', { 'machine.reversibleUnit': 2200 });
    const after = analyse(layout, { costLibrary: lib });
    const unit = (a: typeof before) => a.costs.lines.find((l) => l.rateKey === 'machine.reversibleUnit')!;
    expect(unit(after).capex).toBeCloseTo(unit(before).capex * 2, 6);
    expect(after.costs.totalCapex).toBeCloseTo(
      after.costs.lines.reduce((s, l) => s + l.capex, 0),
      6,
    );
    expect(after.economics!.dcf.npv).toBeLessThan(before.economics!.dcf.npv);
  });
});

describe('economics from a built layout', () => {
  const a = analyse(toLayout(TEMPLATES[0]!));
  const e = a.economics!;

  it('the reversible template cycles once each weekday and pays only for what it delivers', () => {
    expect(e.dispatch.cycles).toBeCloseTo(261, 6);
    expect(e.dispatch.energyOutMWh).toBeCloseTo(e.dispatch.energyInMWh * e.storage.roundTrip, 6);
    expect(e.dcf.initialCapex).toBeCloseTo(a.costs.totalCapex, 6);
  });

  it('the sensitivity grid reproduces the base case in its centre', () => {
    const w = DEFAULT_FINANCE.wacc;
    const g = sensitivityGrid(
      a.cycle!,
      a.costs.lines,
      { tariff: SA, operation: DEFAULT_OPERATION, finance: DEFAULT_FINANCE },
      [w - 0.01, w, w + 0.01],
      [0.8, 1, 1.2],
    );
    expect(g.cells[1]![1]!.npv).toBeCloseTo(e.dcf.npv, 3);
    // More spread is worth more; dearer capital is worth less.
    expect(g.cells[1]![2]!.npv).toBeGreaterThan(g.cells[1]![1]!.npv);
    expect(g.cells[2]![1]!.npv).toBeLessThan(g.cells[1]![1]!.npv);
  });

  it('the tornado ranks drivers by swing, downside below upside', () => {
    const bars = tornado(a.spec!, a.costs.lines, {
      tariff: SA,
      operation: DEFAULT_OPERATION,
      finance: DEFAULT_FINANCE,
    });
    const swings = bars.map((b) => Math.abs(b.high - b.low));
    expect([...swings].sort((x, y) => y - x)).toEqual(swings);
    for (const b of bars) expect(b.low).toBeLessThanOrEqual(b.high);
  });
});
