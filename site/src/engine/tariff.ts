/**
 * Time-of-use tariff and mine load over representative days. Prices are in US dollars per MWh,
 * like every other money figure in the engine.
 *
 * The year is modelled as two seasons (high and low demand) × three day types (weekday,
 * Saturday, Sunday) = six representative days, each weighted by how often it occurs.
 */

export type Band = 'peak' | 'standard' | 'offPeak';
export type Season = 'high' | 'low';
export type DayType = 'weekday' | 'saturday' | 'sunday';

export const BANDS: Band[] = ['peak', 'standard', 'offPeak'];
export const SEASONS: Season[] = ['high', 'low'];
export const DAY_TYPES: DayType[] = ['weekday', 'saturday', 'sunday'];

export const BAND_LABELS: Record<Band, string> = { peak: 'Peak', standard: 'Standard', offPeak: 'Off-peak' };
export const SEASON_LABELS: Record<Season, string> = { high: 'High demand', low: 'Low demand' };
export const DAY_LABELS: Record<DayType, string> = {
  weekday: 'Weekday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

export interface Tariff {
  /** Energy price per band and season [USD/MWh]. */
  prices: Record<Season, Record<Band, number>>;
  /** Band for each hour 0–23 of each day type. */
  schedule: Record<DayType, Band[]>;
  /** Months of the year in the high-demand season (0–12). */
  highSeasonMonths: number;
}

export type TariffPresetId = 'southAfrica' | 'international';

const hours = (spec: [Band, number, number][], rest: Band): Band[] => {
  const day: Band[] = Array.from({ length: 24 }, () => rest);
  for (const [band, from, to] of spec) for (let h = from; h < to; h++) day[h] = band;
  return day;
};

/** The shape of Eskom's Megaflex time-of-use periods. */
const SA_SCHEDULE: Record<DayType, Band[]> = {
  weekday: hours(
    [
      ['standard', 6, 7],
      ['peak', 7, 10],
      ['standard', 10, 18],
      ['peak', 18, 20],
      ['standard', 20, 22],
    ],
    'offPeak',
  ),
  saturday: hours(
    [
      ['standard', 7, 12],
      ['standard', 18, 20],
    ],
    'offPeak',
  ),
  sunday: hours([], 'offPeak'),
};

export const TARIFF_PRESETS: Record<TariffPresetId, { label: string; note: string; tariff: Tariff }> = {
  southAfrica: {
    label: 'South Africa (Megaflex-style)',
    note: 'Indicative active-energy rates shaped like Eskom Megaflex at R18/$: about R5.47/kWh peak in winter.',
    tariff: {
      prices: {
        high: { peak: 304, standard: 92, offPeak: 50 },
        low: { peak: 99, standard: 68, offPeak: 43 },
      },
      schedule: SA_SCHEDULE,
      highSeasonMonths: 3,
    },
  },
  international: {
    label: 'Generic time-of-use',
    note: 'A flatter, generic time-of-use tariff for comparison.',
    tariff: {
      prices: {
        high: { peak: 180, standard: 95, offPeak: 55 },
        low: { peak: 130, standard: 85, offPeak: 55 },
      },
      schedule: SA_SCHEDULE,
      highSeasonMonths: 4,
    },
  },
};

/** Days per year of each representative day, by season. */
export function dayWeights(t: Tariff): Record<Season, Record<DayType, number>> {
  const hi = Math.min(Math.max(t.highSeasonMonths, 0), 12) / 12;
  const per = { weekday: 261, saturday: 52, sunday: 52 };
  const split = (f: number) => ({
    weekday: per.weekday * f,
    saturday: per.saturday * f,
    sunday: per.sunday * f,
  });
  return { high: split(hi), low: split(1 - hi) };
}

/** Mean peak − off-peak price over the year, weighted by days of each season [USD/MWh]. */
export function averageSpread(t: Tariff): number {
  const hi = Math.min(Math.max(t.highSeasonMonths, 0), 12) / 12;
  const s = (x: Season) => t.prices[x].peak - t.prices[x].offPeak;
  return s('high') * hi + s('low') * (1 - hi);
}

/** Stretch every price away from off-peak so the average spread is multiplied by k. */
export function scaleSpread(t: Tariff, k: number): Tariff {
  const scale = (p: Record<Band, number>) => ({
    peak: p.offPeak + (p.peak - p.offPeak) * k,
    standard: p.offPeak + (p.standard - p.offPeak) * k,
    offPeak: p.offPeak,
  });
  return { ...t, prices: { high: scale(t.prices.high), low: scale(t.prices.low) } };
}

/** Share of the peak mine load drawn in each hour: two day shifts, a lighter night shift. */
export const LOAD_SHAPE: Record<DayType, number[]> = {
  weekday: [
    0.72, 0.7, 0.7, 0.7, 0.72, 0.8, 0.92, 1, 1, 1, 0.98, 0.97, 0.94, 0.97, 1, 1, 0.98, 0.95, 0.95, 0.92, 0.86,
    0.8, 0.76, 0.74,
  ],
  saturday: [
    0.7, 0.68, 0.68, 0.68, 0.68, 0.72, 0.8, 0.86, 0.88, 0.88, 0.86, 0.84, 0.8, 0.74, 0.7, 0.7, 0.7, 0.7, 0.7,
    0.7, 0.7, 0.7, 0.7, 0.7,
  ],
  sunday: Array.from({ length: 24 }, () => 0.62),
};
