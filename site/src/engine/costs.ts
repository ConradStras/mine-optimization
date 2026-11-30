/**
 * Capital and running costs for every placed component (technical note §8 a–g), priced from an
 * editable cost library. Rates are held in US dollars; other currencies are converted for display
 * with a user-set exchange rate.
 */
import { G, RHO_WATER } from './constants';
import { MATERIALS, type LayoutEdge, type LayoutNode, type NodeData } from './components';

export type CostCategory = 'civil' | 'piping' | 'mechanical' | 'electrical' | 'controls';

export const COST_CATEGORIES: CostCategory[] = ['civil', 'piping', 'mechanical', 'electrical', 'controls'];

export const CATEGORY_LABELS: Record<CostCategory, string> = {
  civil: 'Civil works',
  piping: 'Piping & fittings',
  mechanical: 'Pump-turbines',
  electrical: 'Electrical',
  controls: 'Control & monitoring',
};

/** Every editable rate in the library. */
export type RateKey =
  | 'upper.linedDam'
  | 'upper.linedDam.fixed'
  | 'upper.tank'
  | 'upper.tank.fixed'
  | 'upper.existingDam'
  | 'upper.existingDam.fixed'
  | 'lower.excavated'
  | 'lower.excavated.fixed'
  | 'lower.oldWorkings'
  | 'lower.oldWorkings.fixed'
  | 'lower.tank'
  | 'lower.tank.fixed'
  | 'machine.reversibleUnit'
  | 'machine.turbine'
  | 'machine.pump'
  | 'fitting.bend'
  | 'valve.butterfly'
  | 'valve.spherical'
  | 'transformer'
  | 'transformer.fixed'
  | 'controls'
  | 'pipe.supply'
  | 'pipe.install';

export interface RateDef {
  key: RateKey;
  label: string;
  /** Unit the rate is priced per, after the currency, e.g. "m³". Empty for a lump sum. */
  per: string;
  category: CostCategory;
  hint?: string;
}

export const RATE_DEFS: RateDef[] = [
  { key: 'upper.linedDam', label: 'Lined surface dam', per: 'm³', category: 'civil' },
  { key: 'upper.linedDam.fixed', label: 'Lined surface dam, fixed', per: '', category: 'civil' },
  { key: 'upper.tank', label: 'Surface tank', per: 'm³', category: 'civil' },
  { key: 'upper.tank.fixed', label: 'Surface tank, fixed', per: '', category: 'civil' },
  { key: 'upper.existingDam', label: 'Existing dam, rehabilitated', per: 'm³', category: 'civil' },
  { key: 'upper.existingDam.fixed', label: 'Existing dam, fixed', per: '', category: 'civil' },
  { key: 'lower.excavated', label: 'Excavated chamber', per: 'm³', category: 'civil' },
  { key: 'lower.excavated.fixed', label: 'Excavated chamber, fixed', per: '', category: 'civil' },
  { key: 'lower.oldWorkings', label: 'Sealed old workings', per: 'm³', category: 'civil' },
  { key: 'lower.oldWorkings.fixed', label: 'Sealed old workings, fixed', per: '', category: 'civil' },
  { key: 'lower.tank', label: 'Underground tank', per: 'm³', category: 'civil' },
  { key: 'lower.tank.fixed', label: 'Underground tank, fixed', per: '', category: 'civil' },
  {
    key: 'pipe.supply',
    label: 'Pipe supply',
    per: 'm',
    category: 'piping',
    hint: 'For 1 m bore welded steel. Scales with bore^1.2, material and head.',
  },
  { key: 'pipe.install', label: 'Pipe installation', per: 'm', category: 'piping' },
  { key: 'fitting.bend', label: 'Bend', per: 'item', category: 'piping' },
  { key: 'valve.butterfly', label: 'Butterfly valve', per: 'item', category: 'piping' },
  { key: 'valve.spherical', label: 'Spherical valve', per: 'item', category: 'piping' },
  { key: 'machine.reversibleUnit', label: 'Reversible pump-turbine', per: 'kW', category: 'mechanical' },
  { key: 'machine.turbine', label: 'Turbine & generator', per: 'kW', category: 'mechanical' },
  { key: 'machine.pump', label: 'Pump & motor', per: 'kW', category: 'mechanical' },
  { key: 'transformer', label: 'Transformer & switchgear', per: 'kVA', category: 'electrical' },
  { key: 'transformer.fixed', label: 'Transformer & switchgear, fixed', per: '', category: 'electrical' },
  { key: 'controls', label: 'Control & monitoring (SCADA)', per: '', category: 'controls' },
];

export interface CategoryTerms {
  /** Operating & maintenance cost per year, % of CAPEX. */
  omPct: number;
  /** Life before replacement [years]. */
  life: number;
}

export interface CostLibrary {
  /** USD per unit. */
  rates: Record<RateKey, number>;
  terms: Record<CostCategory, CategoryTerms>;
}

export type CostPresetId = 'international' | 'southAfrica';

const INTERNATIONAL: CostLibrary = {
  rates: {
    'upper.linedDam': 28,
    'upper.linedDam.fixed': 200_000,
    'upper.tank': 160,
    'upper.tank.fixed': 50_000,
    'upper.existingDam': 4,
    'upper.existingDam.fixed': 100_000,
    'lower.excavated': 110,
    'lower.excavated.fixed': 500_000,
    'lower.oldWorkings': 12,
    'lower.oldWorkings.fixed': 250_000,
    'lower.tank': 180,
    'lower.tank.fixed': 80_000,
    'machine.reversibleUnit': 1100,
    'machine.turbine': 800,
    'machine.pump': 600,
    'fitting.bend': 15_000,
    'valve.butterfly': 45_000,
    'valve.spherical': 180_000,
    transformer: 45,
    'transformer.fixed': 80_000,
    controls: 300_000,
    'pipe.supply': 1800,
    'pipe.install': 350,
  },
  terms: {
    civil: { omPct: 0.5, life: 50 },
    piping: { omPct: 0.8, life: 40 },
    mechanical: { omPct: 2.5, life: 30 },
    electrical: { omPct: 1.5, life: 30 },
    controls: { omPct: 4, life: 15 },
  },
};

/** Local labour makes civil works and installation cheaper; imported machines cost the same. */
const SOUTH_AFRICA: CostLibrary = {
  rates: Object.fromEntries(
    Object.entries(INTERNATIONAL.rates).map(([k, v]) => {
      const f =
        k.startsWith('upper.') || k.startsWith('lower.') || k === 'pipe.install'
          ? 0.75
          : k.startsWith('transformer') || k === 'controls'
            ? 0.9
            : 1;
      return [k, Math.round(v * f)];
    }),
  ) as Record<RateKey, number>,
  terms: INTERNATIONAL.terms,
};

export const COST_PRESETS: Record<CostPresetId, { label: string; library: CostLibrary }> = {
  southAfrica: { label: 'South Africa', library: SOUTH_AFRICA },
  international: { label: 'International', library: INTERNATIONAL },
};

export const DEFAULT_COST_LIBRARY = INTERNATIONAL;

/** A preset with the project's own overrides laid over it. */
export function resolveLibrary(
  preset: CostPresetId,
  overrides: Partial<Record<RateKey, number>> = {},
  termOverrides: Partial<Record<CostCategory, Partial<CategoryTerms>>> = {},
): CostLibrary {
  const base = COST_PRESETS[preset].library;
  const terms = { ...base.terms };
  for (const c of COST_CATEGORIES) terms[c] = { ...base.terms[c], ...termOverrides[c] };
  return { rates: { ...base.rates, ...overrides }, terms };
}

export interface CostLine {
  id: string;
  label: string;
  category: CostCategory;
  quantity: number;
  unit: string;
  /** Rate in USD per unit (after any size scaling). */
  rate: number;
  /** Fixed amount in USD added to quantity × rate. */
  fixed: number;
  capex: number;
  omPerYear: number;
  lifeYears: number;
  /** The library rate that sets this line's price, so it can be edited from the bill of quantities. */
  rateKey: RateKey;
  /** Line rate ÷ library rate (pipes scale with bore, material and head). */
  rateFactor: number;
}

export interface CostContext {
  grossHead: number;
  /** Elevation lookup for pipe ends. */
  elevationOf: (nodeId: string) => number;
  /** Largest machine power on site [kW], used to size the transformer. */
  peakPowerKW: number;
  library?: CostLibrary;
}

/** Hydraulic power rating of a machine at gross head [kW]. */
export function machineRatingKW(data: NodeData, grossHead: number): number {
  const hydraulic = (q: number) => (RHO_WATER * G * Math.max(grossHead, 0) * q) / 1000;
  switch (data.kind) {
    case 'reversibleUnit':
      return Math.max(hydraulic(data.flow) * data.etaTurbine, hydraulic(data.flow) / data.etaPump);
    case 'turbine':
      return hydraulic(data.flow) * data.eta;
    case 'pump':
      return hydraulic(data.flow) / data.eta;
    default:
      return 0;
  }
}

function line(
  lib: CostLibrary,
  id: string,
  label: string,
  category: CostCategory,
  quantity: number,
  unit: string,
  rateKey: RateKey,
  opts: { rateFactor?: number; fixedKey?: RateKey; extraPerUnit?: number } = {},
): CostLine {
  const factor = opts.rateFactor ?? 1;
  const rate = lib.rates[rateKey] * factor + (opts.extraPerUnit ?? 0);
  const fixed = opts.fixedKey ? lib.rates[opts.fixedKey] : 0;
  const capex = quantity * rate + fixed;
  const terms = lib.terms[category];
  return {
    id,
    label,
    category,
    quantity,
    unit,
    rate,
    fixed,
    capex,
    omPerYear: (capex * terms.omPct) / 100,
    lifeYears: terms.life,
    rateKey,
    rateFactor: factor,
  };
}

const UPPER_LABEL = {
  linedDam: 'Lined surface dam',
  tank: 'Steel/concrete tank',
  existingDam: 'Existing dam (rehabilitated)',
} as const;
const LOWER_LABEL = {
  excavated: 'Excavated underground chamber',
  oldWorkings: 'Sealed old workings',
  tank: 'Underground tank',
} as const;

export function nodeCost(node: LayoutNode, ctx: CostContext): CostLine {
  const lib = ctx.library ?? DEFAULT_COST_LIBRARY;
  const d = node.data;
  const rating = () => machineRatingKW(d, ctx.grossHead);
  switch (d.kind) {
    case 'upperReservoir':
      return line(lib, node.id, UPPER_LABEL[d.style], 'civil', d.volume, 'm³', `upper.${d.style}`, {
        fixedKey: `upper.${d.style}.fixed`,
      });
    case 'lowerReservoir':
      return line(lib, node.id, LOWER_LABEL[d.style], 'civil', d.volume, 'm³', `lower.${d.style}`, {
        fixedKey: `lower.${d.style}.fixed`,
      });
    case 'reversibleUnit':
      return line(
        lib,
        node.id,
        'Reversible pump-turbine',
        'mechanical',
        rating(),
        'kW',
        'machine.reversibleUnit',
      );
    case 'turbine':
      return line(lib, node.id, 'Turbine & generator', 'mechanical', rating(), 'kW', 'machine.turbine');
    case 'pump':
      return line(lib, node.id, 'Pump & motor', 'mechanical', rating(), 'kW', 'machine.pump');
    case 'bend':
      return line(lib, node.id, 'Bend', 'piping', 1, 'item', 'fitting.bend');
    case 'valve':
      return d.valveType === 'spherical'
        ? line(lib, node.id, 'Spherical valve', 'piping', 1, 'item', 'valve.spherical')
        : line(lib, node.id, 'Butterfly valve', 'piping', 1, 'item', 'valve.butterfly');
    case 'transformer':
      return line(
        lib,
        node.id,
        'Transformer & switchgear',
        'electrical',
        ctx.peakPowerKW / 0.9,
        'kVA',
        'transformer',
        { fixedKey: 'transformer.fixed' },
      );
    case 'controls':
      return line(lib, node.id, 'Control & monitoring (SCADA)', 'controls', 1, 'system', 'controls');
  }
}

export function pipeLength(edge: LayoutEdge, elevationOf: (id: string) => number): number {
  return Math.abs(elevationOf(edge.source) - elevationOf(edge.target)) + edge.data.horizontalRun;
}

export function pipeCost(edge: LayoutEdge, ctx: CostContext): CostLine {
  const lib = ctx.library ?? DEFAULT_COST_LIBRARY;
  const m = MATERIALS[edge.data.material];
  const length = pipeLength(edge, ctx.elevationOf);
  // Supply cost grows with diameter and with the pressure the pipe must hold.
  const pressureFactor = 1 + Math.max(ctx.grossHead, 0) / 1000;
  const factor = Math.pow(edge.data.diameter, 1.2) * m.costFactor * pressureFactor;
  return line(
    lib,
    edge.id,
    `${m.label} pipe Ø${Math.round(edge.data.diameter * 1000)} mm`,
    'piping',
    length,
    'm',
    'pipe.supply',
    { rateFactor: factor, extraPerUnit: lib.rates['pipe.install'] },
  );
}

export interface CostSummary {
  lines: CostLine[];
  totalCapex: number;
  totalOmPerYear: number;
  byCategory: Record<CostCategory, number>;
}

export function summariseCosts(lines: CostLine[]): CostSummary {
  const byCategory: Record<CostCategory, number> = {
    civil: 0,
    piping: 0,
    mechanical: 0,
    electrical: 0,
    controls: 0,
  };
  for (const l of lines) byCategory[l.category] += l.capex;
  return {
    lines,
    totalCapex: lines.reduce((s, l) => s + l.capex, 0),
    totalOmPerYear: lines.reduce((s, l) => s + l.omPerYear, 0),
    byCategory,
  };
}
