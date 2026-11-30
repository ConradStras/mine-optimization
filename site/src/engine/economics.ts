/**
 * Ties physics to money: the cycle result becomes a `Storage`, the dispatcher runs it against the
 * tariff for a year, and the DCF turns that year and the cost lines into NPV, IRR and LCOS.
 * Also the sensitivity table (WACC × arbitrage spread) and the tornado of key drivers.
 */
import type { CostLine } from './costs';
import { simulateCycle, type CycleResult, type SystemSpec } from './cycle';
import {
  DEFAULT_OPERATION,
  dispatchYear,
  type AnnualDispatch,
  type OperationInputs,
  type Storage,
} from './dispatch';
import { DEFAULT_FINANCE, runDcf, type DcfResult, type FinanceInputs } from './finance';
import { TARIFF_PRESETS, averageSpread, scaleSpread, type Tariff } from './tariff';

export interface EconomicInputs {
  tariff: Tariff;
  operation: OperationInputs;
  finance: FinanceInputs;
}

export const DEFAULT_ECONOMICS: EconomicInputs = {
  tariff: TARIFF_PRESETS.southAfrica.tariff,
  operation: DEFAULT_OPERATION,
  finance: DEFAULT_FINANCE,
};

export interface Economics {
  storage: Storage;
  dispatch: AnnualDispatch;
  dcf: DcfResult;
  /** Average peak − off-peak spread of the tariff [USD/MWh]. */
  spread: number;
}

export function storageFromCycle(c: CycleResult): Storage {
  return {
    capacityKWh: c.gridEnergyOut,
    chargeKW: c.pump.gridPower / 1000,
    dischargeKW: c.generate.gridPower / 1000,
    roundTrip: c.roundTripEfficiency,
  };
}

export function evaluateEconomics(cycle: CycleResult, lines: CostLine[], inputs: EconomicInputs): Economics {
  const storage = storageFromCycle(cycle);
  const dispatch = dispatchYear(storage, inputs.tariff, inputs.operation);
  const dcf = runDcf(
    lines,
    {
      energyInMWh: dispatch.energyInMWh,
      energyOutMWh: dispatch.energyOutMWh,
      chargingCost: dispatch.chargingCost,
      dischargeValue: dispatch.dischargeValue,
      capacityKW: storage.dischargeKW,
    },
    inputs.finance,
  );
  return { storage, dispatch, dcf, spread: averageSpread(inputs.tariff) };
}

/* ---------- Sensitivity: WACC × arbitrage spread ---------- */

export interface SensitivityGrid {
  waccs: number[];
  /** Multipliers on the tariff's spread, and the spreads they give [USD/MWh]. */
  factors: number[];
  spreads: number[];
  /** cells[wacc][factor] */
  cells: { npv: number; irr?: number }[][];
}

export function sensitivityGrid(
  cycle: CycleResult,
  lines: CostLine[],
  inputs: EconomicInputs,
  waccs: number[],
  factors: number[],
): SensitivityGrid {
  const base = averageSpread(inputs.tariff);
  const storage = storageFromCycle(cycle);
  const byFactor = factors.map((k) => {
    const d = dispatchYear(storage, scaleSpread(inputs.tariff, k), inputs.operation);
    return {
      energyInMWh: d.energyInMWh,
      energyOutMWh: d.energyOutMWh,
      chargingCost: d.chargingCost,
      dischargeValue: d.dischargeValue,
      capacityKW: storage.dischargeKW,
    };
  });
  const cells = waccs.map((w) =>
    byFactor.map((y1) => {
      const r = runDcf(lines, y1, { ...inputs.finance, wacc: w });
      return { npv: r.npv, irr: r.irr };
    }),
  );
  return { waccs, factors, spreads: factors.map((k) => base * k), cells };
}

/* ---------- Tornado: NPV swing for each driver ---------- */

export interface TornadoBar {
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  /** NPV with the driver at its low and high value [USD]. */
  low: number;
  high: number;
}

const scaleLines = (lines: CostLine[], capex: number, om: number): CostLine[] =>
  lines.map((l) => ({ ...l, capex: l.capex * capex, omPerYear: l.omPerYear * om }));

export function tornado(spec: SystemSpec, lines: CostLine[], inputs: EconomicInputs): TornadoBar[] {
  const npv = (s: SystemSpec, l: CostLine[], i: EconomicInputs) =>
    evaluateEconomics(simulateCycle(s), l, i).dcf.npv;
  const clampEta = (e: number) => Math.min(Math.max(e, 0.3), 0.99);
  const eta = (d: number): SystemSpec => ({
    ...spec,
    turbine: { ...spec.turbine, efficiency: clampEta(spec.turbine.efficiency + d) },
    pump: { ...spec.pump, efficiency: clampEta(spec.pump.efficiency + d) },
  });
  const w = inputs.finance.wacc;
  const pctPts = (x: number) => `${(x * 100).toFixed(1)}%`;
  const bars: TornadoBar[] = [
    {
      id: 'head',
      label: 'Head',
      lowLabel: '−10%',
      highLabel: '+10%',
      low: npv({ ...spec, grossHead: spec.grossHead * 0.9 }, lines, inputs),
      high: npv({ ...spec, grossHead: spec.grossHead * 1.1 }, lines, inputs),
    },
    {
      id: 'volume',
      label: 'Water stored',
      lowLabel: '−20%',
      highLabel: '+20%',
      low: npv({ ...spec, usableVolume: spec.usableVolume * 0.8 }, lines, inputs),
      high: npv({ ...spec, usableVolume: spec.usableVolume * 1.2 }, lines, inputs),
    },
    {
      id: 'eta',
      label: 'Machine efficiency',
      lowLabel: '−3 pts',
      highLabel: '+3 pts',
      low: npv(eta(-0.03), lines, inputs),
      high: npv(eta(0.03), lines, inputs),
    },
    {
      id: 'capex',
      label: 'Capital cost',
      lowLabel: '+20%',
      highLabel: '−20%',
      low: npv(spec, scaleLines(lines, 1.2, 1.2), inputs),
      high: npv(spec, scaleLines(lines, 0.8, 0.8), inputs),
    },
    {
      id: 'om',
      label: 'Upkeep (O&M) cost',
      lowLabel: '+30%',
      highLabel: '−30%',
      low: npv(spec, scaleLines(lines, 1, 1.3), inputs),
      high: npv(spec, scaleLines(lines, 1, 0.7), inputs),
    },
    {
      id: 'spread',
      label: 'Price gap (spread)',
      lowLabel: '−20%',
      highLabel: '+20%',
      low: npv(spec, lines, { ...inputs, tariff: scaleSpread(inputs.tariff, 0.8) }),
      high: npv(spec, lines, { ...inputs, tariff: scaleSpread(inputs.tariff, 1.2) }),
    },
    {
      id: 'wacc',
      label: 'Return investors expect',
      lowLabel: pctPts(w + 0.01),
      highLabel: pctPts(Math.max(w - 0.01, 0)),
      low: npv(spec, lines, { ...inputs, finance: { ...inputs.finance, wacc: w + 0.01 } }),
      high: npv(spec, lines, { ...inputs, finance: { ...inputs.finance, wacc: Math.max(w - 0.01, 0) } }),
    },
    {
      id: 'escalation',
      label: 'Electricity price rise',
      lowLabel: '−2 pts',
      highLabel: '+2 pts',
      low: npv(spec, lines, {
        ...inputs,
        finance: { ...inputs.finance, tariffEscalation: inputs.finance.tariffEscalation - 0.02 },
      }),
      high: npv(spec, lines, {
        ...inputs,
        finance: { ...inputs.finance, tariffEscalation: inputs.finance.tariffEscalation + 0.02 },
      }),
    },
  ];
  return bars.sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low));
}
