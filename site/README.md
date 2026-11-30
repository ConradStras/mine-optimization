# Shaftline site — pumped storage builder (Phases 1–2)

An interactive tool for weighing up pumped storage in a disused mine shaft. The engineer builds the system on a cross-section of the mine; the physics, losses and capital cost update live, and every technical term explains itself on the user's own design.

Scope and roadmap: [../pump-storage-systems/docs/requirements-and-phases.md](../pump-storage-systems/docs/requirements-and-phases.md). Physics follows the technical note in [../pump-storage-systems/](../pump-storage-systems/).

## Run it

Needs Node 20 or later and pnpm.

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm check        # type check, lint, format check, tests, production build
pnpm build        # static site in dist/ (hash routing, relative paths: host anywhere)
```

## What it does

| Area        | What is there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Builder     | Mine cross-section where canvas depth is real depth (1 unit = 1 m). Drag reservoirs, pump-turbines, pumps, turbines, bends and valves. Lay pipes with the Pipe tool (P: click parts in order, Esc to finish), with **Pipe to reservoirs** on a machine, from a part's **Add a pipe to…** list, or by dragging between connection dots; pipes re-route as things move. Transformer and controls sit at the surface with live cables down the shaft.                                                                                                                                                                                                                                                                                                                                                                             |
| Physics     | Darcy–Weisbach friction with Swamee–Jain, fitting losses, net and pumping head, turbine and pump power, stored energy, full-cycle energy chain and round-trip efficiency (technical note §2–4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Playback    | Generate and pump modes: reservoirs drain and fill, runners spin, water flows at a speed that follows velocity, with a simulated clock, power and energy delivered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Results     | KPI tiles, advisory checks (never blocking), energy waterfall from grid in to grid out, trade-off curves (power and efficiency against flow and pipe size), capital cost by category, bill of quantities. Pin a design as a baseline to see every KPI's change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Costs       | Every component and pipe carries an indicative cost card (CAPEX, O&M, life). Rand or US dollar with an editable exchange rate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Learning    | Guided mode unlocks the builder in five steps and plays an on-canvas explainer filled with the user's own numbers at each one. Underlined terms open plain-language cards with a mining analogy, the equation and the live value; "What affects it" and "Trace" light up the parts that drive a number; a nudge explains any sharp change. Glossary page tracks discovered terms.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Dashboard   | `#/pump-storage/dashboard`: the whole business case without the canvas. A verdict in one sentence (with the biggest lever), NPV, IRR, payback, LCOS, capital cost and year-1 margin; cash over the life; a typical day of dispatch per season and day type; a year of operation; WACC × spread table and a tornado of eight drivers; capital and lifetime cost breakdowns; an editable bill of quantities; the year-by-year ledger; CSV export. Pin a baseline to compare designs. Headline numbers lead with plain names ("Value created today") and keep the acronym (NPV) beside them. A seven-step **guide** opens on the first visit (and from **Guide me**): it points at each part of the page, explains it with the design's own numbers, and introduces the terms it uses, which count as discovered in the glossary. |
| Assumptions | Editable rail beside the dashboard: mine load or grid market, export price, dispatch strategy; time-of-use prices by season and band, and a clickable 24-hour band grid; WACC, life, tax, escalation, inflation, availability, degradation, ancillary income, tax depreciation; the cost library (South Africa or international rates, every rate, O&M % and life per category), with per-project overrides marked and resettable.                                                                                                                                                                                                                                                                                                                                                                                             |
| Files       | Save and open layouts as JSON. Work, tariff, finance and cost edits persist in the browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Code map

```
src/engine/     Pure TypeScript model: no React, DOM or storage (enforced by ESLint)
  hydraulics.ts   friction factor, velocity, head loss
  power.ts        turbine and pump power (§2)
  energy.ts       stored energy (§3)
  cycle.ts        full cycle, loss breakdown, trade-off sweeps (§4)
  components.ts   component kinds, materials, defaults
  costs.ts        cost library (presets + overrides) and cost lines (§8)
  tariff.ts       time-of-use tariff, representative days, mine load shape
  dispatch.ts     hourly rule-based dispatch of any Storage over the year
  finance.ts      annual ledger, NPV, IRR, payback, LCOS (§9, §11)
  economics.ts    cycle → storage → dispatch → DCF; sensitivity grid; tornado
  layout.ts       canvas graph → routes, system spec, issues, costs, economics, dependencies
src/model/      Catalogue (labels, sizes), templates, metric names
src/state/      Zustand store (canvas, playback, guidance, settings) and the shared analysis
src/builder/    Canvas, component art, pipes, mine background, palette, inspector, overlays
src/learn/      Terms, guided steps, term cards, explainers
src/components/ Results panels, charts, form fields, icons
src/dashboard/  Assumptions rail, dashboard charts, ledger, editable bill of quantities
src/pages/      Home, builder, dashboard, glossary
```

The engine is the single source of numbers: the canvas, KPIs, explainers and term cards all read the same `analyse()` result, so they can never disagree.

## Model assumptions

- Gross head is constant: the difference between the two water levels. Level change inside each reservoir is ignored.
- Machines run at rated flow with constant efficiency (no part-load curve).
- Intake K = 0.5 and outlet K = 1.0 on each route; each fitting's K applies to the pipe leaving it.
- Pipe length = vertical drop between its ends + the horizontal run set by the user.
- Seepage and evaporation are a share of stored volume per cycle; transformer loss applies each way.
- Cost rates are indicative 2026 placeholders for comparison, excluding owner's costs, contingency and VAT. The South African preset prices civil works and installation 25% below the international one.
- Tariff: two seasons × weekday/Saturday/Sunday = six representative days. The default is shaped like Eskom Megaflex at indicative prices; edit the prices and hours for a real tariff.
- Dispatch: pump in off-peak hours, generate in peak (optionally standard) hours, only when the price gap beats the round-trip losses. Each day runs to a steady state. Behind the meter, output is capped at the mine's load unless exporting pays more than pumping cost.
- Cash flow: nominal terms; all capital in year 0; year-1 prices are today's; replacements at the end of each category's life with cost inflation; straight-line tax depreciation with losses carried forward; no residual value. LCOS is pre-tax and includes the energy bought to pump; the dashboard sets it beside the levelised value of the energy delivered.
- Tornado: head and machine efficiency change the physics at today's capital cost.
- Not yet modelled: solar and batteries (Phase 3), water hammer (Phase 4), heavy fluids (Phase 5).

## Tests

`pnpm test` runs 83 tests:

- **Physics**: Swamee–Jain against an independent Colebrook–White solver, hand-calculated power and energy, energy conservation through the full cycle (grid in = losses + grid out), net and pump head, and the friction trade-off.
- **Templates**: each template analyses without errors and lands in the note's 70–85% efficiency band, the 200 MW reference gives about 200 MW for about 8 hours, and capital cost equals the sum of its cost lines.
- **Layout checks**: warnings for missing reservoirs, an inverted head, a missing pump route, narrow pipes and a missing transformer.
- **Store**: guided-mode stash and restore, undo of clear, pipe de-duplication, the pipe tool's click chain and auto-piping.
- **Economics**: DCF against hand calculations (level annuity NPV, IRR and payback; tax with depreciation; loss carry-forward; replacements; escalation and degradation; LCOS), dispatch energy balance (out = in × RTE over a day), band and power limits, the mine-load cap, the evening-peak reserve, year totals, the cost library overrides, the sensitivity grid centre and tornado ordering.
- **UI**: the dashboard guide (opens once, every step, Escape, “Guide me”, every step's target and term exists), plain-first labels, the dashboard verdict and sections, a WACC change moving the answer, the empty state, KPI tiles, the energy waterfall, term cards with live values, baseline deltas, and a check that every term used in the UI has a card.
