/**
 * Discounted cash flow over the project life (technical note §9, §11): an annual ledger from
 * the dispatch results and the cost lines, then NPV at WACC, IRR, payback and the levelised
 * cost of storage. All money in US dollars, nominal terms.
 *
 * Assumptions:
 * - All capital is spent in year 0; the plant earns from year 1.
 * - Year-1 prices are today's tariff; tariff and costs escalate each year after that.
 * - Each cost line is replaced at the end of its life (if that falls inside the project life)
 *   at today's cost escalated by cost inflation. No residual value at the end.
 * - Straight-line tax depreciation; tax losses carry forward; no tax credit for losses.
 * - LCOS is pre-tax: (PV of CAPEX, replacements, O&M and charging energy) ÷ PV of MWh delivered.
 */
import type { CostLine } from './costs';

export interface FinanceInputs {
  lifeYears: number;
  /** Weighted average cost of capital, nominal [0–1]. */
  wacc: number;
  taxRate: number;
  /** Yearly tariff escalation [0–1]. */
  tariffEscalation: number;
  /** Yearly escalation of O&M and replacement costs [0–1]. */
  costInflation: number;
  /** Share of the year the plant is available to run [0–1]. */
  availability: number;
  /** Yearly loss of delivered energy (machine wear, silting) [0–1]. */
  degradation: number;
  /** Ancillary services income per kW of generating capacity per year [USD]. */
  ancillaryPerKW: number;
  /** Tax depreciation period [years]. */
  depreciationYears: number;
}

export const DEFAULT_FINANCE: FinanceInputs = {
  lifeYears: 30,
  wacc: 0.08,
  taxRate: 0.27,
  tariffEscalation: 0.06,
  costInflation: 0.05,
  availability: 0.97,
  degradation: 0.001,
  ancillaryPerKW: 0,
  depreciationYears: 20,
};

export interface YearOne {
  /** Grid energy used for charging and energy delivered in a full-availability year [MWh]. */
  energyInMWh: number;
  energyOutMWh: number;
  chargingCost: number;
  dischargeValue: number;
  /** Generating capacity [kW], for ancillary income. */
  capacityKW: number;
}

export interface LedgerRow {
  year: number;
  energyInMWh: number;
  energyOutMWh: number;
  revenue: number;
  ancillary: number;
  chargingCost: number;
  om: number;
  ebitda: number;
  depreciation: number;
  tax: number;
  capex: number;
  fcff: number;
  cumulative: number;
  discountFactor: number;
  pv: number;
  cumulativePv: number;
}

export interface DcfResult {
  rows: LedgerRow[];
  npv: number;
  irr?: number;
  /** Years until cumulative cash turns positive (interpolated); undefined if never. */
  payback?: number;
  discountedPayback?: number;
  /** Levelised cost of storage [USD/MWh delivered]. */
  lcos?: number;
  /** Levelised value of each MWh delivered, on the same basis as LCOS [USD/MWh]. */
  levelisedValue?: number;
  initialCapex: number;
  replacementCapex: number;
}

const growth = (rate: number, years: number) => Math.pow(1 + rate, years);

export function npvOf(flows: number[], rate: number): number {
  return flows.reduce((s, f, t) => s + f / growth(rate, t), 0);
}

/** Internal rate of return by bisection. Undefined when the cash flows never change sign. */
export function irrOf(flows: number[]): number | undefined {
  let lo = -0.99;
  let hi = 1;
  let fLo = npvOf(flows, lo);
  let fHi = npvOf(flows, hi);
  // Widen upward for very profitable projects.
  for (let i = 0; i < 8 && fLo * fHi > 0; i++) {
    hi = hi * 2 + 1;
    fHi = npvOf(flows, hi);
  }
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return undefined;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npvOf(flows, mid);
    if (Math.abs(fMid) < 1e-6 || hi - lo < 1e-10) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/** First (interpolated) year at which a running total turns non-negative after year 0. */
function crossing(cumulative: number[]): number | undefined {
  for (let t = 1; t < cumulative.length; t++) {
    const prev = cumulative[t - 1]!;
    const now = cumulative[t]!;
    if (prev < 0 && now >= 0) return t - 1 + -prev / (now - prev);
  }
  return cumulative[0]! >= 0 ? 0 : undefined;
}

export function runDcf(lines: CostLine[], y1: YearOne, f: FinanceInputs): DcfResult {
  const N = Math.max(1, Math.round(f.lifeYears));
  const initialCapex = lines.reduce((s, l) => s + l.capex, 0);
  const om1 = lines.reduce((s, l) => s + l.omPerYear, 0);

  // Capital spend by year, and the depreciation it creates.
  const capex = new Array<number>(N + 1).fill(0);
  const depreciation = new Array<number>(N + 1).fill(0);
  const depreciate = (amount: number, from: number, years: number) => {
    const n = Math.max(1, Math.round(years));
    for (let t = from + 1; t <= Math.min(N, from + n); t++) depreciation[t]! += amount / n;
  };
  capex[0] = initialCapex;
  depreciate(initialCapex, 0, f.depreciationYears);
  let replacementCapex = 0;
  for (const l of lines) {
    if (l.lifeYears <= 0 || l.capex <= 0) continue;
    for (let t = l.lifeYears; t < N; t += l.lifeYears) {
      const amount = l.capex * growth(f.costInflation, t);
      capex[t]! += amount;
      replacementCapex += amount;
      depreciate(amount, t, Math.min(l.lifeYears, f.depreciationYears));
    }
  }

  const rows: LedgerRow[] = [];
  let cumulative = 0;
  let cumulativePv = 0;
  let lossCarried = 0;
  const pvCost = { capex: 0, om: 0, charging: 0 };
  let pvEnergy = 0;
  let pvRevenue = 0;
  for (let t = 0; t <= N; t++) {
    const running = t >= 1;
    const volume = running ? f.availability * growth(-f.degradation, t - 1) : 0;
    const price = growth(f.tariffEscalation, Math.max(t - 1, 0));
    const energyOutMWh = y1.energyOutMWh * volume;
    const energyInMWh = y1.energyInMWh * volume;
    const revenue = y1.dischargeValue * volume * price;
    const chargingCost = y1.chargingCost * volume * price;
    const ancillary = running ? f.ancillaryPerKW * y1.capacityKW * price : 0;
    const om = running ? om1 * growth(f.costInflation, t - 1) : 0;
    const ebitda = revenue + ancillary - chargingCost - om;
    const dep = depreciation[t]!;
    let taxable = ebitda - dep;
    if (taxable > 0 && lossCarried > 0) {
      const used = Math.min(lossCarried, taxable);
      lossCarried -= used;
      taxable -= used;
    } else if (taxable < 0) {
      lossCarried += -taxable;
      taxable = 0;
    }
    const tax = taxable * f.taxRate;
    const fcff = ebitda - tax - capex[t]!;
    const discountFactor = 1 / growth(f.wacc, t);
    const pv = fcff * discountFactor;
    cumulative += fcff;
    cumulativePv += pv;
    pvCost.capex += capex[t]! * discountFactor;
    pvCost.om += om * discountFactor;
    pvCost.charging += chargingCost * discountFactor;
    pvEnergy += energyOutMWh * discountFactor;
    pvRevenue += (revenue + ancillary) * discountFactor;
    rows.push({
      year: t,
      energyInMWh,
      energyOutMWh,
      revenue,
      ancillary,
      chargingCost,
      om,
      ebitda,
      depreciation: dep,
      tax,
      capex: capex[t]!,
      fcff,
      cumulative,
      discountFactor,
      pv,
      cumulativePv,
    });
  }

  const flows = rows.map((r) => r.fcff);
  return {
    rows,
    npv: cumulativePv,
    irr: irrOf(flows),
    payback: crossing(rows.map((r) => r.cumulative)),
    discountedPayback: crossing(rows.map((r) => r.cumulativePv)),
    lcos: pvEnergy > 0 ? (pvCost.capex + pvCost.om + pvCost.charging) / pvEnergy : undefined,
    levelisedValue: pvEnergy > 0 ? pvRevenue / pvEnergy : undefined,
    initialCapex,
    replacementCapex,
  };
}
