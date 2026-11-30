/**
 * Hourly dispatch of a storage asset against a time-of-use tariff and the mine's load, over the
 * six representative days of the year. Rule-based: charge in off-peak hours, discharge in peak
 * hours (and, if chosen, in standard hours when the store holds more than the coming peak needs).
 *
 * Every store implements the same `Storage` description, so Phase 3 adds a battery without
 * changing the dispatcher.
 *
 * Assumptions:
 * - Each representative day is run to a steady state: it ends as full as it started.
 * - A charge hour is used only if its price is below round-trip efficiency × the best price the
 *   day offers for discharge; a discharge hour only if it beats the cheapest charge price ÷ RTE.
 * - Partial hours are allowed: power is constant within an hour.
 */
import {
  DAY_TYPES,
  LOAD_SHAPE,
  SEASONS,
  dayWeights,
  type Band,
  type DayType,
  type Season,
  type Tariff,
} from './tariff';

export interface Storage {
  /** Energy delivered to the grid from full to empty [kWh]. */
  capacityKWh: number;
  /** Power drawn from the grid while charging [kW]. */
  chargeKW: number;
  /** Power delivered to the grid while discharging [kW]. */
  dischargeKW: number;
  /** Grid-to-grid round-trip efficiency [0–1]. */
  roundTrip: number;
}

export type Strategy = 'peak' | 'peakStandard';
/** `mineLoad`: behind the mine's meter, discharge offsets its load. `grid`: trade at the tariff. */
export type Market = 'mineLoad' | 'grid';

export interface OperationInputs {
  strategy: Strategy;
  market: Market;
  /** Peak mine load [MW] (mineLoad market). */
  mineLoadMW: number;
  /** Price paid for energy exported beyond the mine's load, as a share of the tariff [0–1]. */
  exportShare: number;
}

export const DEFAULT_OPERATION: OperationInputs = {
  strategy: 'peak',
  market: 'mineLoad',
  mineLoadMW: 60,
  exportShare: 0.4,
};

export interface HourResult {
  hour: number;
  band: Band;
  /** [USD/MWh] */
  price: number;
  loadKW: number;
  chargeKW: number;
  dischargeKW: number;
  /** Part of the discharge sent past the mine's meter [kW]. */
  exportKW: number;
  /** State of charge at the end of the hour [0–1]. */
  soc: number;
  /** True when the mine's load held discharge back this hour. */
  loadLimited: boolean;
}

export interface DayResult {
  hours: HourResult[];
  /** Grid energy used for charging [kWh]. */
  energyIn: number;
  /** Energy delivered [kWh]. */
  energyOut: number;
  /** Cost of charging [USD]. */
  cost: number;
  /** Value of the energy delivered: grid purchases avoided plus exports [USD]. */
  value: number;
  hoursCharging: number;
  hoursDischarging: number;
}

export interface AnnualDispatch {
  days: Record<Season, Record<DayType, DayResult>>;
  weights: Record<Season, Record<DayType, number>>;
  energyInMWh: number;
  energyOutMWh: number;
  exportedMWh: number;
  chargingCost: number;
  dischargeValue: number;
  /** Value − cost [USD/yr]. */
  margin: number;
  hoursCharging: number;
  hoursDischarging: number;
  /** Full-cycle equivalents per year. */
  cycles: number;
  /** Mean price paid to charge and earned on discharge [USD/MWh]. */
  avgBuyPrice: number;
  avgSellPrice: number;
  /** Hours a year in which the mine's load held discharge back. */
  loadLimitedHours: number;
}

const PASSES = 3;

export function dispatchDay(
  storage: Storage,
  prices: number[],
  bands: Band[],
  loadKW: number[],
  op: OperationInputs,
): DayResult {
  const { capacityKWh: cap, chargeKW, dischargeKW, roundTrip: eta } = storage;
  const empty: DayResult = {
    hours: prices.map((price, hour) => ({
      hour,
      band: bands[hour]!,
      price,
      loadKW: loadKW[hour]!,
      chargeKW: 0,
      dischargeKW: 0,
      exportKW: 0,
      soc: 0,
      loadLimited: false,
    })),
    energyIn: 0,
    energyOut: 0,
    cost: 0,
    value: 0,
    hoursCharging: 0,
    hoursDischarging: 0,
  };
  if (cap <= 0 || chargeKW <= 0 || dischargeKW <= 0 || eta <= 0) return empty;

  const dischargeBands: Band[] = op.strategy === 'peak' ? ['peak'] : ['peak', 'standard'];
  const chargePrices = prices.filter((_, h) => bands[h] === 'offPeak');
  const minCharge = chargePrices.length ? Math.min(...chargePrices) : Infinity;
  const dischargePrices = prices.filter((_, h) => dischargeBands.includes(bands[h]!));
  const maxDischarge = dischargePrices.length ? Math.max(...dischargePrices) : 0;

  const canCharge = (h: number) => bands[h] === 'offPeak' && prices[h]! < eta * maxDischarge;
  const canDischarge = (h: number) => dischargeBands.includes(bands[h]!) && prices[h]! * eta > minCharge;
  const exportPays = (h: number) => op.market === 'grid' || op.exportShare * prices[h]! * eta > minCharge;
  /** Most the store may deliver in hour h. */
  const dischargeCap = (h: number) =>
    op.market === 'grid' || exportPays(h) ? dischargeKW : Math.min(dischargeKW, loadKW[h]!);

  // Energy to keep for the peak hours still to come before the next chance to charge.
  const reserveAfter = (h: number): number => {
    let r = 0;
    for (let k = h + 1; k < 24; k++) {
      if (canCharge(k)) break;
      if (bands[k] === 'peak' && canDischarge(k)) r += dischargeCap(k);
    }
    return r;
  };

  let soc = 0;
  let out: DayResult = empty;
  for (let pass = 0; pass < PASSES; pass++) {
    const hours: HourResult[] = [];
    let energyIn = 0;
    let energyOut = 0;
    let cost = 0;
    let value = 0;
    let hoursCharging = 0;
    let hoursDischarging = 0;
    for (let h = 0; h < 24; h++) {
      const price = prices[h]!;
      const load = loadKW[h]!;
      let c = 0;
      let d = 0;
      let exp = 0;
      let loadLimited = false;
      if (canCharge(h) && soc < cap) {
        c = Math.min(chargeKW, (cap - soc) / eta);
        soc += c * eta;
        energyIn += c;
        cost += (c / 1000) * price;
        hoursCharging += c / chargeKW;
      } else if (canDischarge(h) && soc > 0) {
        const limit = dischargeCap(h);
        const keep = bands[h] === 'peak' ? 0 : reserveAfter(h);
        d = Math.max(0, Math.min(limit, soc - keep));
        loadLimited = op.market === 'mineLoad' && limit < dischargeKW && soc - keep > limit;
        soc -= d;
        energyOut += d;
        exp = op.market === 'mineLoad' ? Math.max(0, d - load) : 0;
        const toLoad = d - exp;
        value += (toLoad / 1000) * price + (exp / 1000) * price * op.exportShare;
        hoursDischarging += d / dischargeKW;
      }
      hours.push({
        hour: h,
        band: bands[h]!,
        price,
        loadKW: load,
        chargeKW: c,
        dischargeKW: d,
        exportKW: exp,
        soc: soc / cap,
        loadLimited,
      });
    }
    out = { hours, energyIn, energyOut, cost, value, hoursCharging, hoursDischarging };
  }
  return out;
}

export function dispatchYear(storage: Storage, tariff: Tariff, op: OperationInputs): AnnualDispatch {
  const weights = dayWeights(tariff);
  const days = {} as Record<Season, Record<DayType, DayResult>>;
  let energyIn = 0;
  let energyOut = 0;
  let exported = 0;
  let cost = 0;
  let value = 0;
  let hoursCharging = 0;
  let hoursDischarging = 0;
  let loadLimitedHours = 0;
  for (const season of SEASONS) {
    days[season] = {} as Record<DayType, DayResult>;
    for (const type of DAY_TYPES) {
      const bands = tariff.schedule[type];
      const prices = bands.map((b) => tariff.prices[season][b]);
      const load = LOAD_SHAPE[type].map((f) => f * op.mineLoadMW * 1000);
      const r = dispatchDay(storage, prices, bands, load, op);
      days[season][type] = r;
      const w = weights[season][type];
      energyIn += r.energyIn * w;
      energyOut += r.energyOut * w;
      exported += r.hours.reduce((s, x) => s + x.exportKW, 0) * w;
      cost += r.cost * w;
      value += r.value * w;
      hoursCharging += r.hoursCharging * w;
      hoursDischarging += r.hoursDischarging * w;
      loadLimitedHours += r.hours.filter((x) => x.loadLimited).length * w;
    }
  }
  return {
    days,
    weights,
    energyInMWh: energyIn / 1000,
    energyOutMWh: energyOut / 1000,
    exportedMWh: exported / 1000,
    chargingCost: cost,
    dischargeValue: value,
    margin: value - cost,
    hoursCharging,
    hoursDischarging,
    cycles: storage.capacityKWh > 0 ? energyOut / storage.capacityKWh : 0,
    avgBuyPrice: energyIn > 0 ? cost / (energyIn / 1000) : 0,
    avgSellPrice: energyOut > 0 ? value / (energyOut / 1000) : 0,
    loadLimitedHours,
  };
}
