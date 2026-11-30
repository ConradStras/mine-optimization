import type { Analysis } from '../engine';

/**
 * Every headline number, keyed by the label its tile shows, so a pinned baseline can be compared
 * from the builder and the dashboard alike.
 */
export function baselineOf(a: Analysis): Record<string, number> {
  const c = a.cycle;
  const e = a.economics;
  const out: Record<string, number | undefined> = {
    'Generating power': c ? c.generate.gridPower / 1e6 : undefined,
    'Pumping power': c && !a.pumpAssumed ? c.pump.gridPower / 1e6 : undefined,
    'Energy per cycle': c ? c.gridEnergyOut / 1000 : undefined,
    Duration: c?.generate.hours,
    'Round-trip efficiency': c && !a.pumpAssumed ? c.roundTripEfficiency * 100 : undefined,
    'Net head': c?.generate.machineHead,
    'Capital cost': a.costs.totalCapex,
    'Cost per kW · per kWh': a.capexPerKW,
    NPV: e?.dcf.npv,
    IRR: e?.dcf.irr !== undefined ? e.dcf.irr * 100 : undefined,
    Payback: e?.dcf.payback,
    LCOS: e?.dcf.lcos,
    'Margin, year 1': e?.dispatch.margin,
    'Energy delivered': e?.dispatch.energyOutMWh,
    'Full cycles': e?.dispatch.cycles,
  };
  return Object.fromEntries(
    Object.entries(out).filter((x): x is [string, number] => x[1] !== undefined && Number.isFinite(x[1])),
  );
}
