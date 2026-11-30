/**
 * Every technical term the tool uses, in plain language. Term chips, the guided path,
 * explainer animations and the glossary page all read from this one list.
 */
import type { Analysis, MetricKey } from '../engine';
import { energy, hours, metres, money, num, pct, power, type Money } from '../lib/format';

export type ExplainerId = 'head' | 'friction' | 'turbine' | 'pump' | 'roundTrip' | 'money';

export interface Symbol {
  sym: string;
  meaning: string;
  unit: string;
}

export interface Term {
  id: string;
  name: string;
  /** Phase that introduces it. Terms from later phases show as previews. */
  phase: 1 | 2 | 3 | 4 | 5;
  /** One-line meaning. */
  short: string;
  /** A few plain sentences. */
  plain: string;
  /** A picture from mining. */
  analogy?: string;
  equation?: string;
  symbols?: Symbol[];
  animation?: ExplainerId;
  /** Headline number this term explains, so it can be highlighted on the canvas. */
  metric?: MetricKey;
  /** What this term is on the user's own system right now. */
  live?: (a: Analysis, m: Money) => string | undefined;
  related?: string[];
}

const mw = (w: number | undefined) => {
  const p = power(w);
  return `${p.value} ${p.unit}`;
};
const mwh = (k: number | undefined) => {
  const e = energy(k);
  return `${e.value} ${e.unit}`;
};

const G_SYM: Symbol = { sym: 'g', meaning: 'gravity', unit: '9.81 m/s²' };
const RHO_SYM: Symbol = { sym: 'ρ', meaning: 'density of water', unit: '1 000 kg/m³' };

export const TERMS: Term[] = [
  {
    id: 'grossHead',
    name: 'Head (gross head)',
    phase: 1,
    short: 'The height the water falls, from one water surface to the other.',
    plain:
      'Head is simply height. In pumped storage it is the vertical drop between the water level in the upper reservoir and the level in the lower one. More head means more energy from every cubic metre, which is why deep mine shafts are attractive.',
    analogy:
      'Like the depth of the shaft from the collar to the station: the deeper the level, the bigger the drop.',
    equation: 'H = z_upper − z_lower',
    symbols: [
      { sym: 'H', meaning: 'gross head', unit: 'm' },
      { sym: 'z', meaning: 'elevation of a water surface', unit: 'm' },
    ],
    animation: 'head',
    metric: 'grossHead',
    live: (a) => (a.grossHead > 0 ? `The water drops ${metres(a.grossHead)}.` : undefined),
    related: ['potentialEnergy', 'netHead'],
  },
  {
    id: 'potentialEnergy',
    name: 'Stored (potential) energy',
    phase: 1,
    short: 'Energy held by water because it sits high up.',
    plain:
      'Water lifted to the upper reservoir holds energy, the way a raised skip holds energy. Let it fall and the energy comes back out. The amount grows with both the volume of water and the head.',
    analogy: 'A loaded skip at the top of the shaft: lift it with power, get power back as it comes down.',
    equation: 'E = ρ · V · g · H',
    symbols: [
      RHO_SYM,
      { sym: 'V', meaning: 'volume of water cycled', unit: 'm³' },
      G_SYM,
      { sym: 'H', meaning: 'gross head', unit: 'm' },
    ],
    animation: 'head',
    metric: 'storedEnergy',
    live: (a) =>
      a.grossHead > 0
        ? `Each m³ falling ${metres(a.grossHead)} holds ${num((9.81 * a.grossHead) / 3600, 2)} kWh.${a.cycle ? ` The full reservoir holds ${mwh(a.cycle.storedEnergy)}.` : ''}`
        : undefined,
    related: ['grossHead', 'usableVolume', 'powerEnergy'],
  },
  {
    id: 'powerEnergy',
    name: 'Power vs energy (MW vs MWh)',
    phase: 1,
    short: 'Power is how fast; energy is how much.',
    plain:
      'Power (kW, MW) is the rate at which energy flows, like the speed of a conveyor. Energy (kWh, MWh) is the total delivered, like the tonnes on the stockpile. A store is described by both: how hard it can push (MW) and for how long (MWh ÷ MW = hours).',
    analogy:
      'A conveyor’s tonnes per hour is power; the tonnes in the stockpile at the end of the shift is energy.',
    equation: 'Energy = Power × time',
    related: ['duration', 'potentialEnergy'],
  },
  {
    id: 'usableVolume',
    name: 'Usable volume',
    phase: 1,
    short: 'The water that actually moves each cycle.',
    plain:
      'Only the smaller of the two reservoirs can be cycled, and a margin is kept at the bottom of each (to keep intakes covered and sediment out). Here 90% of the smaller reservoir is cycled.',
    equation: 'V = 0.9 × min(V_upper, V_lower)',
    live: (a) => (a.usableVolume > 0 ? `You cycle ${num(a.usableVolume)} m³.` : undefined),
    related: ['potentialEnergy'],
  },
  {
    id: 'flowRate',
    name: 'Flow rate (Q)',
    phase: 1,
    short: 'How many cubic metres of water pass each second.',
    plain:
      'Flow rate sets how much power the machine handles. Double the flow and you roughly double the power, but you also empty the reservoir in half the time and friction in the pipes goes up four times.',
    analogy: 'Like the pumping rate of the mine’s dewatering pumps, in m³/s instead of litres per second.',
    equation: 'Q = v · A',
    symbols: [
      { sym: 'Q', meaning: 'flow rate', unit: 'm³/s' },
      { sym: 'v', meaning: 'water velocity', unit: 'm/s' },
      { sym: 'A', meaning: 'pipe cross-section, πD²/4', unit: 'm²' },
    ],
    live: (a) => (a.cycle ? `The turbine passes ${num(a.cycle.generate.flow, 1)} m³/s.` : undefined),
    related: ['velocity', 'headLoss'],
  },
  {
    id: 'velocity',
    name: 'Velocity',
    phase: 1,
    short: 'How fast the water moves along the pipe.',
    plain:
      'The same flow squeezed through a narrower pipe has to move faster. Friction grows with the square of velocity, and so does the shock when a valve shuts. Designers usually keep penstocks between about 2 and 6 m/s.',
    equation: 'v = Q / (π D² / 4)',
    symbols: [
      { sym: 'v', meaning: 'velocity', unit: 'm/s' },
      { sym: 'Q', meaning: 'flow rate', unit: 'm³/s' },
      { sym: 'D', meaning: 'inside diameter of the pipe', unit: 'm' },
    ],
    animation: 'friction',
    live: (a) =>
      a.cycle
        ? `Fastest water on your generating route: ${num(a.cycle.generate.hydraulics.maxVelocity, 1)} m/s.`
        : undefined,
    related: ['headLoss', 'flowRate'],
  },
  {
    id: 'headLoss',
    name: 'Head loss (friction)',
    phase: 1,
    short: 'Height “lost” to friction as water rubs along the pipe.',
    plain:
      'Moving water rubs against the pipe wall and churns at every bend. That costs energy, which engineers express as metres of head lost. It is given back as heat, never as electricity. Longer, narrower and rougher pipes lose more.',
    analogy:
      'Like a long, sagging conveyor: the longer and more cluttered it is, the more of the motor’s effort is lost to friction.',
    equation: 'h_L = (f · L / D + ΣK) · v² / 2g',
    symbols: [
      { sym: 'f', meaning: 'friction factor (from pipe roughness and flow)', unit: '–' },
      { sym: 'L', meaning: 'pipe length', unit: 'm' },
      { sym: 'D', meaning: 'pipe diameter', unit: 'm' },
      { sym: 'ΣK', meaning: 'sum of fitting losses', unit: '–' },
      { sym: 'v', meaning: 'velocity', unit: 'm/s' },
      G_SYM,
    ],
    animation: 'friction',
    metric: 'headLoss',
    live: (a) =>
      a.cycle
        ? `Friction costs ${num(a.cycle.generate.hydraulics.totalLoss, 1)} m of your ${metres(a.grossHead)} drop while generating.`
        : undefined,
    related: ['netHead', 'velocity', 'minorLoss', 'frictionFactor'],
  },
  {
    id: 'frictionFactor',
    name: 'Friction factor (f)',
    phase: 1,
    short: 'A number for how “grippy” the pipe is to the flow.',
    plain:
      'It depends on how rough the pipe wall is compared with its diameter, and on how turbulent the flow is (the Reynolds number). Smooth plastic pipe has a lower factor than old steel. The tool works it out with the Swamee–Jain formula.',
    equation: 'f = 0.25 / [log₁₀(ε / 3.7D + 5.74 / Re⁰·⁹)]²',
    symbols: [
      { sym: 'ε', meaning: 'wall roughness', unit: 'm' },
      { sym: 'Re', meaning: 'Reynolds number, ρvD/μ', unit: '–' },
    ],
    related: ['headLoss'],
  },
  {
    id: 'minorLoss',
    name: 'Fitting (minor) losses',
    phase: 1,
    short: 'Extra friction at bends, valves, inlets and outlets.',
    plain:
      'Each fitting disturbs the flow and costs a little head, written as a coefficient K times the velocity head. A gentle bend is about 0.2–0.4, an open butterfly valve about 0.2, the intake 0.5 and the outlet into a reservoir 1.0.',
    equation: 'h_m = K · v² / 2g',
    related: ['headLoss'],
  },
  {
    id: 'netHead',
    name: 'Net head',
    phase: 1,
    short: 'The head left for the turbine after friction.',
    plain:
      'When generating, the turbine only “sees” the gross head minus the friction losses on the way down. The ratio of net to gross head is a quick check on the pipe design: well-designed systems keep it above about 95%.',
    equation: 'H_net = H − h_L',
    metric: 'netHead',
    live: (a) =>
      a.cycle
        ? `The turbine sees ${metres(a.cycle.generate.machineHead, 1)}: ${pct(a.cycle.hydraulicEfficiencyGenerate)} of the drop.`
        : undefined,
    related: ['headLoss', 'grossHead'],
  },
  {
    id: 'turbine',
    name: 'Turbine & generator',
    phase: 1,
    short: 'Turns falling water into electricity.',
    plain:
      'Water spins the turbine’s runner, which turns a generator. Its efficiency, typically 85–92% for turbine and generator together, is the share of the water’s power that comes out as electricity.',
    equation: 'P_out = η_t · ρ · g · H_net · Q',
    symbols: [
      { sym: 'η_t', meaning: 'turbine × generator efficiency', unit: '0–1' },
      RHO_SYM,
      G_SYM,
      { sym: 'H_net', meaning: 'net head', unit: 'm' },
      { sym: 'Q', meaning: 'flow rate', unit: 'm³/s' },
    ],
    animation: 'turbine',
    metric: 'power',
    live: (a) => (a.cycle ? `The plant delivers ${mw(a.cycle.generate.gridPower)} to the grid.` : undefined),
    related: ['netHead', 'reversibleUnit'],
  },
  {
    id: 'pump',
    name: 'Pump & motor',
    phase: 1,
    short: 'Lifts water back up using cheap or surplus power.',
    plain:
      'The pump must lift the water the full head and also push it through the pipe friction, and it is not perfectly efficient, so pumping always takes more power than generating gives back.',
    equation: 'P_in = ρ · g · H_pump · Q / η_p',
    symbols: [
      RHO_SYM,
      G_SYM,
      { sym: 'H_pump', meaning: 'head plus friction', unit: 'm' },
      { sym: 'Q', meaning: 'flow rate', unit: 'm³/s' },
      { sym: 'η_p', meaning: 'pump × motor efficiency', unit: '0–1' },
    ],
    animation: 'pump',
    metric: 'pumpPower',
    related: ['pumpMode', 'reversibleUnit'],
  },
  {
    id: 'pumpMode',
    name: 'Pumping head',
    phase: 1,
    short: 'The head plus friction that the pump must overcome.',
    plain:
      'Going up, friction works against you instead of with you: the pump must supply the full drop plus every metre of friction loss.',
    equation: 'H_pump = H + h_L',
    animation: 'pump',
    metric: 'pumpPower',
    live: (a) =>
      a.cycle && !a.pumpAssumed
        ? `The pump works against ${metres(a.cycle.pump.machineHead, 1)} and draws ${mw(a.cycle.pump.gridPower)}.`
        : undefined,
    related: ['pump', 'headLoss'],
  },
  {
    id: 'reversibleUnit',
    name: 'Reversible pump-turbine',
    phase: 1,
    short: 'One machine that pumps one way and generates the other.',
    plain:
      'Spun one way it is a turbine; driven the other way it is a pump. One machine and one set of pipes saves cost and space underground, at the price of being a little less efficient than two machines each built for one job.',
    analogy: 'Like a winder motor that also regenerates power when the loaded conveyance comes down.',
    animation: 'turbine',
    related: ['turbine', 'pump'],
  },
  {
    id: 'roundTripEfficiency',
    name: 'Round-trip efficiency',
    phase: 1,
    short: 'Electricity out ÷ electricity in, over a full cycle.',
    plain:
      'Every step loses a little: transformer, pump, pipe friction going up, seepage, friction coming down, turbine, transformer again. What is left is the round-trip efficiency. Small and medium pumped storage plants usually achieve 70–80%; large ones up to 85%.',
    analogy: 'Put 10 kWh in, get about 7.5 kWh back. The 2.5 kWh is the price of time-shifting energy.',
    equation: 'RTE = E_out / E_in',
    animation: 'roundTrip',
    metric: 'roundTripEfficiency',
    live: (a) =>
      a.cycle && !a.pumpAssumed
        ? `It returns ${pct(a.cycle.roundTripEfficiency)} of what it takes in.`
        : undefined,
    related: ['headLoss', 'turbine', 'pump', 'seepage'],
  },
  {
    id: 'duration',
    name: 'Storage duration',
    phase: 1,
    short: 'How many hours the plant can run at full power.',
    plain:
      'Duration is the energy stored divided by the power: the time to empty the upper reservoir at full flow. Pumped storage suits several hours (evening peaks, overnight); batteries suit shorter, sharper bursts.',
    equation: 't = V / Q',
    metric: 'duration',
    live: (a) => (a.cycle ? `The plant runs ${hours(a.cycle.generate.hours)} at full power.` : undefined),
    related: ['powerEnergy'],
  },
  {
    id: 'seepage',
    name: 'Seepage & evaporation',
    phase: 1,
    short: 'Water that leaks or evaporates before it can be used.',
    plain:
      'Some stored water seeps into the ground or evaporates from an open dam. It is set as a share of the stored volume per cycle on the upper reservoir. Covered tanks and lined dams keep it low.',
    related: ['roundTripEfficiency'],
  },
  {
    id: 'upperReservoir',
    name: 'Upper reservoir',
    phase: 1,
    short: 'The surface store: full means charged.',
    plain:
      'A lined dam, tank or rehabilitated existing dam near the shaft collar. Its volume and the head together set how much energy the system holds.',
    related: ['potentialEnergy', 'usableVolume'],
  },
  {
    id: 'lowerReservoir',
    name: 'Lower reservoir',
    phase: 1,
    short: 'The underground store that receives the water.',
    plain:
      'An excavated chamber, sealed old workings or a tank deep in the mine. Using existing voids can make this much cheaper, if the rock is sound and water-tight.',
    related: ['grossHead'],
  },
  {
    id: 'penstock',
    name: 'Penstock',
    phase: 1,
    short: 'The pressure pipe that carries water down to the machine.',
    plain:
      'In a mine the penstock runs down the shaft. At the bottom it holds the full pressure of the water column (about 1 bar every 10 m), so deep sections are usually welded steel. Its diameter is the main lever on friction loss and cost.',
    related: ['headLoss', 'velocity'],
  },
  {
    id: 'valve',
    name: 'Valve',
    phase: 1,
    short: 'Shuts off the flow for safety or maintenance.',
    plain:
      'Butterfly valves are compact and cheap; spherical valves seal tighter and lose almost nothing when open but cost more. Closing a valve fast causes water hammer (Phase 4).',
    related: ['minorLoss', 'waterHammer'],
  },
  {
    id: 'transformer',
    name: 'Transformer & switchgear',
    phase: 1,
    short: 'Connects the machines to the mine’s electricity network.',
    plain:
      'Steps voltage between the machine and the grid and protects both. About 0.5–1.5% of the power is lost each way.',
    related: ['roundTripEfficiency'],
  },
  {
    id: 'controls',
    name: 'Control & monitoring',
    phase: 1,
    short: 'The SCADA system that runs the plant.',
    plain:
      'Sensors, programmable controllers and protection relays that start, stop and switch the machines between pumping and generating, and trip them safely when something goes wrong.',
  },
  {
    id: 'capex',
    name: 'Capital cost (CAPEX)',
    phase: 1,
    short: 'What it costs to build.',
    plain:
      'The up-front cost of every component: civil works, pipes, machines, electrical and controls. Each component on the canvas carries its own cost card, priced from the cost library you can edit on the dashboard. The rates are indicative placeholders: replace them with quotes.',
    metric: 'capex',
    related: ['omCost', 'costPerKW'],
  },
  {
    id: 'omCost',
    name: 'Operating & maintenance cost (O&M)',
    phase: 1,
    short: 'What it costs each year to keep running.',
    plain:
      'Usually written as a percentage of the capital cost per year: low for dams and tunnels, higher for machines and controls.',
    related: ['capex'],
  },
  {
    id: 'costPerKW',
    name: 'Cost per kW and per kWh',
    phase: 1,
    short: 'Capital cost divided by power, or by energy stored.',
    plain:
      'Two quick ways to compare storage options. Cost per kW suits plants judged on peak power; cost per kWh suits plants judged on how long they can deliver. Pumped storage usually looks dear per kW and cheap per kWh compared with batteries.',
    related: ['capex', 'powerEnergy'],
  },
  {
    id: 'arbitrage',
    name: 'Energy arbitrage',
    phase: 2,
    short: 'Buying power cheap, selling (or avoiding) it when dear.',
    plain:
      'Pump when electricity is cheap (off-peak), generate when it is expensive (peak). The gap between the two prices is the arbitrage spread. It must cover the round-trip losses before it earns anything: at 75% efficiency, every 100 kWh bought returns 75.',
    analogy: 'Stockpiling ore when the price is low and selling it into a high market.',
    equation: 'margin = E_out · p_peak − E_in · p_off-peak',
    live: (a, m) => {
      const e = a.economics;
      if (!e || e.dispatch.energyOutMWh <= 0) return undefined;
      return `You buy at ${money(e.dispatch.avgBuyPrice, m)}/MWh on average and earn ${money(e.dispatch.avgSellPrice, m)}/MWh: ${money(e.dispatch.margin, m)} a year after charging costs.`;
    },
    related: ['arbitrageSpread', 'timeOfUse', 'roundTripEfficiency'],
  },
  {
    id: 'arbitrageSpread',
    name: 'Arbitrage spread',
    phase: 2,
    short: 'The gap between the peak and off-peak price.',
    plain:
      'The difference between what electricity costs in the peak and what it costs off-peak, averaged over the year. A wider spread means more money from every cycle. It is the single biggest uncertainty in a storage business case, so the sensitivity table tests it.',
    equation: 'spread = p_peak − p_off-peak',
    live: (a, m) => (a.economics ? `Your tariff averages ${money(a.economics.spread, m)}/MWh.` : undefined),
    related: ['arbitrage', 'timeOfUse'],
  },
  {
    id: 'timeOfUse',
    name: 'Time-of-use tariff',
    phase: 2,
    short: 'Electricity priced by the hour: peak, standard and off-peak.',
    plain:
      'Large users such as mines pay a different price for each hour band, and more in the high-demand (winter) season. In South Africa the Eskom Megaflex tariff is the usual example. Storage earns by moving energy from cheap bands to dear ones.',
    analogy: 'Like hoisting rock on the night shift when the winder has spare capacity.',
    related: ['arbitrage', 'dispatch'],
  },
  {
    id: 'dispatch',
    name: 'Dispatch',
    phase: 2,
    short: 'When the plant pumps, generates or waits, hour by hour.',
    plain:
      'The operating plan. Here it follows simple rules on representative days for each season: pump in off-peak hours, generate in peak hours (and optionally in standard hours), never emptier than empty or fuller than full, and only when the price gap beats the losses.',
    live: (a) =>
      a.economics
        ? `Your plant pumps ${num(a.economics.dispatch.hoursCharging)} h and generates ${num(a.economics.dispatch.hoursDischarging)} h a year: ${num(a.economics.dispatch.cycles)} full cycles.`
        : undefined,
    related: ['stateOfCharge', 'timeOfUse'],
  },
  {
    id: 'stateOfCharge',
    name: 'State of charge',
    phase: 2,
    short: 'How full the store is, from 0% to 100%.',
    plain:
      'For pumped storage it is how full the upper reservoir is; for a battery, how much charge it holds. Dispatch keeps it between empty and full.',
    related: ['dispatch'],
  },
  {
    id: 'mineLoad',
    name: 'Behind the meter',
    phase: 2,
    short: 'Storage that serves the mine’s own load instead of selling to the grid.',
    plain:
      'Energy the plant delivers replaces electricity the mine would otherwise buy, so it is worth the full tariff. It cannot usefully deliver more than the mine is using at that moment; any surplus is exported, usually at a much lower price, or held back.',
    live: (a) =>
      a.economics && a.economics.dispatch.loadLimitedHours > 0
        ? `The mine’s load held your plant back for ${num(a.economics.dispatch.loadLimitedHours)} hours a year.`
        : undefined,
    related: ['dispatch'],
  },
  {
    id: 'wacc',
    name: 'Cost of capital (WACC)',
    phase: 2,
    short: 'The return investors and lenders expect: the discount rate.',
    plain:
      'The weighted average cost of capital blends the interest on debt and the return shareholders expect. A project must earn more than this to create value, so future cash is discounted at this rate.',
    equation: 'WACC = E/V · r_e + D/V · r_d · (1 − t)',
    related: ['npv', 'irr'],
  },
  {
    id: 'npv',
    name: 'Net present value (NPV)',
    phase: 2,
    short: 'All future cash flows, discounted to today, minus the build cost.',
    plain:
      'Money later is worth less than money now. NPV adds every year’s free cash flow, each discounted at the cost of capital. Positive means the plant earns more than its capital costs; negative means it does not.',
    equation: 'NPV = Σ FCF_t / (1 + WACC)^t',
    symbols: [
      { sym: 'FCF_t', meaning: 'free cash flow in year t', unit: 'currency' },
      { sym: 'WACC', meaning: 'cost of capital', unit: '%/yr' },
    ],
    live: (a, m) => (a.economics ? `Your design’s NPV is ${money(a.economics.dcf.npv, m)}.` : undefined),
    related: ['wacc', 'irr', 'fcff'],
  },
  {
    id: 'presentValue',
    name: 'Present value (worth today)',
    phase: 2,
    short: 'What money in a future year is worth in today’s money.',
    plain:
      'A rand next year is worth less than a rand today, because today’s rand could be earning a return in the meantime. So money expected in the future is shrunk ("discounted") by the return investors expect, once for every year you wait. Adding up every year’s cash in today’s money gives the value created (NPV).',
    analogy:
      'Like ore that will only be hoisted in ten years: you would pay less for it today than for ore on the stockpile now.',
    equation: 'worth today = cash in year t ÷ (1 + r)^t',
    symbols: [
      { sym: 'r', meaning: 'return investors expect (WACC)', unit: '%/yr' },
      { sym: 't', meaning: 'years from now', unit: 'years' },
    ],
    live: (a) => {
      const f = a.economics?.dcf.rows[10]?.discountFactor;
      if (f === undefined) return undefined;
      const r = Math.pow(f, -1 / 10) - 1;
      return `At your ${pct(r)} rate, money arriving in year 10 is worth ${num(f * 100, 0)}% of its face value today.`;
    },
    related: ['npv', 'wacc'],
  },
  {
    id: 'depreciation',
    name: 'Depreciation (tax write-off)',
    phase: 2,
    short: 'Spreading the build cost over several years to reduce tax.',
    plain:
      'The taxman does not let you deduct the whole build cost in the year you spend it. Instead it is written off in equal parts over a number of years, and each part reduces taxable profit. It is not cash leaving the business: it only changes how much tax is paid, and when.',
    related: ['fcff', 'capex'],
  },
  {
    id: 'irr',
    name: 'Internal rate of return (IRR)',
    phase: 2,
    short: 'The yearly return the project earns on its capital.',
    plain:
      'The discount rate at which NPV is exactly zero. Compare it with the WACC: above it, the project creates value; below it, it destroys value.',
    equation: 'Σ FCF_t / (1 + IRR)^t = 0',
    live: (a) =>
      a.economics?.dcf.irr !== undefined ? `Your design returns ${pct(a.economics.dcf.irr)}.` : undefined,
    related: ['npv', 'wacc'],
  },
  {
    id: 'payback',
    name: 'Payback period',
    phase: 2,
    short: 'Years until the cash earned repays the build cost.',
    plain:
      'The year the running total of cash flows turns positive. Simple payback ignores the time value of money; discounted payback uses discounted cash flows and is always longer.',
    live: (a) =>
      a.economics?.dcf.payback !== undefined
        ? `Your design pays back in ${num(a.economics.dcf.payback, 1)} years.`
        : undefined,
    related: ['npv'],
  },
  {
    id: 'lcos',
    name: 'Levelised cost of storage (LCOS)',
    phase: 2,
    short: 'The all-in cost of each MWh the plant delivers.',
    plain:
      'Every cost over the life (build, replacements, O&M and the electricity bought to pump) discounted to today, divided by the discounted MWh delivered. If you can sell stored energy for more than this, the plant pays. It is the fairest way to compare pumped storage with batteries.',
    equation: 'LCOS = Σ (CAPEX + O&M + charging)_t/(1+r)^t ÷ Σ E_out,t/(1+r)^t',
    live: (a, m) =>
      a.economics?.dcf.lcos !== undefined
        ? `Your plant’s LCOS is ${money(a.economics.dcf.lcos, m)}/MWh.`
        : undefined,
    related: ['npv', 'capex', 'omCost'],
  },
  {
    id: 'fcff',
    name: 'Free cash flow (FCFF)',
    phase: 2,
    short: 'Cash left each year after running costs, tax and capital spend.',
    plain:
      'Free cash flow to the firm: earnings before interest, tax, depreciation and amortisation (EBITDA), less tax, less capital spent that year (the build in year 0, replacements later). It is what the discounting in NPV works on.',
    equation: 'FCFF = EBITDA − tax − CAPEX',
    related: ['npv', 'ebitda'],
  },
  {
    id: 'ebitda',
    name: 'EBITDA',
    phase: 2,
    short: 'Operating profit: revenue less charging and O&M costs.',
    plain:
      'Earnings before interest, tax, depreciation and amortisation. For storage: the value of energy delivered, plus any ancillary income, less the cost of energy bought to pump and the O&M.',
    related: ['fcff'],
  },
  {
    id: 'degradation',
    name: 'Availability and degradation',
    phase: 2,
    short: 'Time lost to maintenance, and output slowly lost to wear.',
    plain:
      'Availability is the share of the year the plant can run; planned and forced outages take the rest. Degradation is the slow yearly loss of output. Pumped storage degrades very little (runner wear, silting), unlike batteries.',
    related: ['dispatch'],
  },
  {
    id: 'sensitivity',
    name: 'Sensitivity analysis',
    phase: 2,
    short: 'How much the answer moves when an input moves.',
    plain:
      'The table changes two uncertain inputs together (cost of capital and arbitrage spread). The tornado changes one driver at a time, up and down, and ranks them by how far NPV swings. The longest bars are where to spend effort firming up the numbers.',
    related: ['npv', 'arbitrageSpread', 'wacc'],
  },
  {
    id: 'waterHammer',
    name: 'Water hammer',
    phase: 4,
    short: 'The pressure spike when moving water is stopped suddenly.',
    plain:
      'Stop a long column of water fast (a valve slams, a pump trips) and its momentum turns into a pressure wave that races up and down the pipe. It can triple the static pressure, so pipes, valves and surge protection are sized for it.',
    equation: 'ΔH = a · Δv / g',
  },
];

export const TERM_BY_ID: Record<string, Term> = Object.fromEntries(TERMS.map((t) => [t.id, t]));
