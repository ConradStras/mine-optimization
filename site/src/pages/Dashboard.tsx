import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { sensitivityGrid, tornado, type Analysis } from '../engine';
import { Assumptions } from '../dashboard/Assumptions';
import { Tour } from '../dashboard/Tour';
import { CashFlowChart, DispatchChart, SensitivityTable, Tornado, type DayPick } from '../dashboard/charts';
import { CostTable, ExportButton, Ledger } from '../dashboard/Tables';
import { Alert, Arrow, Book, Check, Info } from '../components/Icons';
import { CapexBar, Delta, Issues, LossWaterfall, TradeOffs, type Tile } from '../components/Results';
import { Term } from '../learn/Term';
import { energy, hours, money, num, pct, power, years, type Money } from '../lib/format';
import { baselineOf } from '../model/headline';
import { TEMPLATES } from '../model/templates';
import { useAnalysis, useMoney } from '../state/context';
import { useStore } from '../state/store';

type DashTile = Pick<Tile, 'label' | 'raw' | 'better' | 'fmtDelta'> & {
  /** Plain-language name shown first; `label` (often the acronym) is the baseline key and shown small. */
  name?: string;
  /** The acronym practitioners use, shown small beside the plain name. */
  abbr?: string;
  termId?: string;
  value: string;
  unit?: string;
  sub?: ReactNode;
  tone?: 'good' | 'bad' | 'gen';
};

function Stat({ t, size = 'lg' }: { t: DashTile; size?: 'lg' | 'sm' }) {
  return (
    <div className={`stat stat--${size}${t.tone ? ` stat--${t.tone}` : ''}`}>
      <div className="stat__label">
        {t.termId ? <Term id={t.termId}>{t.name ?? t.label}</Term> : (t.name ?? t.label)}
        {t.abbr && <abbr className="stat__abbr">{t.abbr}</abbr>}
      </div>
      <div className="stat__value">
        <span className="mono">{t.value}</span>
        {t.unit && <span className="stat__unit">{t.unit}</span>}
      </div>
      {t.sub && <div className="stat__sub">{t.sub}</div>}
      <Delta t={t} />
    </div>
  );
}

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'operation', label: 'Operation' },
  { id: 'sensitivity', label: 'What if' },
  { id: 'costs', label: 'Costs' },
  { id: 'engineering', label: 'Engineering' },
  { id: 'ledger', label: 'Cash flow table' },
] as const;

function Card({
  id,
  title,
  aside,
  wide,
  children,
}: {
  id?: string;
  title: ReactNode;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`dcard${wide ? ' dcard--wide' : ''}`} id={id}>
      <header className="dcard__head">
        <h3>{title}</h3>
        {aside && <div className="dcard__aside">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** One sentence that answers "should we build it?", and the most useful next move. */
function Verdict({ analysis, m, lever }: { analysis: Analysis; m: Money; lever?: string }) {
  const e = analysis.economics!;
  const wacc = useStore((s) => s.finance.wacc);
  const { npv, irr, payback } = e.dcf;
  const good = npv >= 0;
  const notes: ReactNode[] = [];
  if (analysis.pumpAssumed)
    notes.push(
      <>
        No pumping route yet, so pumping is estimated from the generating route. Add a pump or a reversible
        unit in the builder.
      </>,
    );
  if (e.dispatch.loadLimitedHours > 0)
    notes.push(
      <>
        The mine’s load holds the plant back for <b>{num(e.dispatch.loadLimitedHours)} h</b> a year. Raise the
        export price, size the plant to the mine, or sell to the grid.
      </>,
    );
  if (e.dispatch.energyOutMWh <= 0)
    notes.push(
      <>
        The price gap never pays for a cycle: after the losses, energy sold in the peak is worth less than the
        off-peak energy bought to pump it.
      </>,
    );
  return (
    <div className={`verdict ${good ? 'verdict--good' : 'verdict--bad'}`} data-testid="verdict">
      <span className="verdict__icon">{good ? <Check size={18} /> : <Alert size={18} />}</span>
      <div>
        <p className="verdict__head">
          {good ? 'Worth building on these numbers.' : 'Not paying its way yet.'}{' '}
          <span>
            {irr !== undefined ? (
              <>
                It returns <b>{pct(irr)}</b> a year, against the {pct(wacc)} its investors expect
              </>
            ) : (
              <>It never earns back its capital</>
            )}
            {payback !== undefined ? (
              <>
                {' '}
                and pays back in <b>{num(payback, 1)} years</b>
              </>
            ) : null}
            {good ? (
              <>
                , creating <b>{money(npv, m)}</b> of value in today’s money.
              </>
            ) : (
              <>
                , falling <b>{money(-npv, m)}</b> short in today’s money.
              </>
            )}
          </span>
        </p>
        {lever && (
          <p className="verdict__lever">
            What would change it most: <b>{lever}</b>. See “What if” below.
          </p>
        )}
        {notes.map((n, i) => (
          <p key={i} className="verdict__note">
            <Info size={14} /> {n}
          </p>
        ))}
      </div>
    </div>
  );
}

function YearOne({ analysis, m, availability }: { analysis: Analysis; m: Money; availability: number }) {
  const e = analysis.economics!;
  const d = e.dispatch;
  const y1 = e.dcf.rows[1];
  const rows: { label: ReactNode; value: number; kind: 'in' | 'out' | 'total' }[] = y1
    ? [
        { label: 'Energy sold', value: y1.revenue + y1.ancillary, kind: 'in' },
        { label: 'Energy bought', value: -y1.chargingCost, kind: 'out' },
        { label: <Term id="omCost">Upkeep</Term>, value: -y1.om, kind: 'out' },
        { label: <Term id="ebitda">Operating profit</Term>, value: y1.ebitda, kind: 'total' },
        { label: 'Tax', value: -y1.tax, kind: 'out' },
        { label: <Term id="fcff">Cash left over</Term>, value: y1.fcff, kind: 'total' },
      ]
    : [];
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  const inE = energy(d.energyInMWh * 1000);
  const outE = energy(d.energyOutMWh * 1000);
  return (
    <div className="yearone">
      <dl className="facts">
        <div>
          <dt>Bought to pump</dt>
          <dd>
            <b className="mono">{inE.value}</b> {inE.unit} at {money(d.avgBuyPrice, m)}/MWh
          </dd>
        </div>
        <div>
          <dt>Delivered</dt>
          <dd>
            <b className="mono">{outE.value}</b> {outE.unit} worth {money(d.avgSellPrice, m)}/MWh
          </dd>
        </div>
        <div>
          <dt>Running hours</dt>
          <dd>
            <b className="mono">{num(d.hoursCharging)}</b> h pumping ·{' '}
            <b className="mono">{num(d.hoursDischarging)}</b> h generating
          </dd>
        </div>
        <div>
          <dt>Full cycles</dt>
          <dd>
            <b className="mono">{num(d.cycles)}</b> a year
          </dd>
        </div>
        {d.exportedMWh > 0 && (
          <div>
            <dt>Exported</dt>
            <dd>
              <b className="mono">{num(d.exportedMWh)}</b> MWh past the mine’s meter
            </dd>
          </div>
        )}
      </dl>
      <div className="flowbars" role="list" aria-label="Year 1 cash">
        {rows.map((r, i) => (
          <div key={i} role="listitem" className={`flowbar flowbar--${r.kind}`}>
            <span className="flowbar__label">{r.label}</span>
            <span className="flowbar__track">
              <span
                className={`flowbar__fill ${r.value >= 0 ? 'dv-pos' : 'dv-neg'}`}
                style={{ width: `${(Math.abs(r.value) / max) * 100}%` }}
              />
            </span>
            <span className="flowbar__value mono">{money(r.value, m)}</span>
          </div>
        ))}
      </div>
      <p className="chart-note">Year 1, at {pct(availability, 0)} availability.</p>
    </div>
  );
}

function SectionNav({ scroller }: { scroller: RefObject<HTMLElement | null> }) {
  const [active, setActive] = useState<string>('overview');
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { root: window.innerWidth > 1024 ? root : null, rootMargin: '-15% 0px -70% 0px' },
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, [scroller]);
  return (
    <nav className="secnav" aria-label="Dashboard sections">
      {SECTIONS.map((s) => (
        <a
          key={s.id}
          href={`#/pump-storage/dashboard`}
          aria-current={active === s.id ? 'true' : undefined}
          onClick={(e) => {
            e.preventDefault();
            document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}

function Empty({ analysis }: { analysis: Analysis }) {
  return (
    <div className="dash-empty">
      <h2>Nothing to evaluate yet</h2>
      <p>
        The business case needs a plant that can generate: two reservoirs and a route through a turbine or a
        reversible pump-turbine. These checks say what is missing:
      </p>
      <Issues />
      <a className="btn btn--primary" href="#/pump-storage">
        Open the builder <Arrow size={14} />
      </a>
      {analysis.costs.totalCapex > 0 && (
        <p className="chart-note">Placed so far: {analysis.costs.lines.length} items.</p>
      )}
    </div>
  );
}

export function Dashboard() {
  const { analysis: live, economics: inputs } = useAnalysis();
  const m = useMoney();
  const baseline = useStore((s) => s.baseline);
  const setBaseline = useStore((s) => s.setBaseline);
  const templateId = useStore((s) => s.templateId);
  const markSeen = useStore((s) => s.markDashboardSeen);
  const scroller = useRef<HTMLElement>(null);
  const [pick, setPick] = useState<DayPick>({ season: 'high', day: 'weekday' });
  // On narrow screens the assumptions start folded away so the answer comes first.
  const [railOpen] = useState(
    () => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 1024px)').matches,
  );
  useEffect(() => markSeen(), [markSeen]);
  const tourStep = useStore((s) => s.tourStep);
  const setTourStep = useStore((s) => s.setTourStep);
  const dashTourDone = useStore((s) => s.dashTourDone);
  const canTour = live.economics !== undefined;
  // First visit: open the guide by itself. Closing or finishing it means it waits to be asked next time.
  useEffect(() => {
    if (canTour && !dashTourDone && tourStep === null) setTourStep(0);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canTour]);
  // Leaving the dashboard closes the guide without counting it as finished.
  useEffect(() => () => setTourStep(null), [setTourStep]);

  // The heavy what-ifs follow the inputs a beat behind, so typing stays smooth.
  const analysis = useDeferredValue(live);
  const deferredInputs = useDeferredValue(inputs);
  const what = useMemo(() => {
    if (!analysis.cycle || !analysis.spec || !analysis.economics) return null;
    const w = deferredInputs.finance.wacc;
    const waccs = [-0.02, -0.01, 0, 0.01, 0.02]
      .map((d) => Math.round((w + d) * 10000) / 10000)
      .filter((x) => x > 0);
    return {
      grid: sensitivityGrid(
        analysis.cycle,
        analysis.costs.lines,
        deferredInputs,
        waccs,
        [0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6],
      ),
      bars: tornado(analysis.spec, analysis.costs.lines, deferredInputs),
    };
  }, [analysis, deferredInputs]);

  const name = TEMPLATES.find((t) => t.id === templateId)?.name ?? 'Your design';
  const e = live.economics;
  const c = live.cycle;

  const lever = what?.bars[0]
    ? `${what.bars[0].label.toLowerCase()} (changes the value by up to ${money(Math.abs(what.bars[0].high - what.bars[0].low), m)})`
    : undefined;

  const econ: DashTile[] = e
    ? [
        {
          label: 'NPV',
          name: 'Value created today',
          abbr: 'NPV',
          termId: 'npv',
          value: money(e.dcf.npv, m),
          sub: `over ${inputs.finance.lifeYears} years, after a ${pct(inputs.finance.wacc)} return to investors`,
          tone: e.dcf.npv >= 0 ? 'good' : 'bad',
          raw: e.dcf.npv,
          better: 'up',
          fmtDelta: (d) => money(d, m),
        },
        {
          label: 'IRR',
          name: 'Yearly return',
          abbr: 'IRR',
          termId: 'irr',
          value: e.dcf.irr !== undefined ? num(e.dcf.irr * 100, 1) : '—',
          unit: e.dcf.irr !== undefined ? '%' : undefined,
          sub:
            e.dcf.irr !== undefined
              ? `${e.dcf.irr >= inputs.finance.wacc ? 'above' : 'below'} the ${pct(inputs.finance.wacc)} investors expect`
              : 'never pays back',
          tone: e.dcf.irr !== undefined && e.dcf.irr >= inputs.finance.wacc ? 'good' : 'bad',
          raw: e.dcf.irr !== undefined ? e.dcf.irr * 100 : undefined,
          better: 'up',
          fmtDelta: (d) => `${num(d, 1)} pts`,
        },
        {
          label: 'Payback',
          name: 'Years to pay back',
          termId: 'payback',
          value: e.dcf.payback !== undefined ? num(e.dcf.payback, 1) : 'Never',
          unit: e.dcf.payback !== undefined ? 'years' : undefined,
          sub:
            e.dcf.discountedPayback !== undefined
              ? `${years(e.dcf.discountedPayback)} counting interest on the money`
              : 'never, once interest on the money is counted',
          raw: e.dcf.payback,
          better: 'down',
          fmtDelta: (d) => `${num(d, 1)} yr`,
        },
        {
          label: 'LCOS',
          name: 'Cost per MWh delivered',
          abbr: 'LCOS',
          termId: 'lcos',
          value: money(e.dcf.lcos, m),
          unit: '/MWh',
          sub: `earns ${money(e.dcf.levelisedValue, m)}/MWh, worked out the same way`,
          raw: e.dcf.lcos,
          better: 'down',
          fmtDelta: (d) => money(d, m),
        },
        {
          label: 'Capital cost',
          name: 'Build cost',
          abbr: 'CAPEX',
          termId: 'capex',
          value: money(live.costs.totalCapex, m),
          sub: `${money(live.capexPerKW, m, 0)}/kW · ${money(e.dcf.replacementCapex, m)} in replacements`,
          raw: live.costs.totalCapex,
          better: 'down',
          fmtDelta: (d) => money(d, m),
        },
        {
          label: 'Margin, year 1',
          name: 'Earned from the price gap',
          termId: 'arbitrage',
          value: money(e.dispatch.margin, m),
          sub: `year 1: energy sold less energy bought · upkeep ${money(live.costs.totalOmPerYear, m)}/yr`,
          raw: e.dispatch.margin,
          better: 'up',
          fmtDelta: (d) => money(d, m),
        },
      ]
    : [];

  const gen = power(c?.generate.gridPower);
  const perCycle = energy(c?.gridEnergyOut);
  const yearOut = energy(e ? e.dispatch.energyOutMWh * 1000 : undefined);
  const phys: DashTile[] = c
    ? [
        {
          label: 'Generating power',
          termId: 'turbine',
          value: gen.value,
          unit: gen.unit,
          raw: c.generate.gridPower / 1e6,
          better: 'up',
          fmtDelta: (d) => `${num(d, 1)} MW`,
        },
        {
          label: 'Energy per cycle',
          termId: 'potentialEnergy',
          value: perCycle.value,
          unit: perCycle.unit,
          raw: c.gridEnergyOut / 1000,
          better: 'up',
          fmtDelta: (d) => `${num(d, 1)} MWh`,
        },
        {
          label: 'Duration',
          termId: 'duration',
          value: hours(c.generate.hours),
          raw: c.generate.hours,
          fmtDelta: (d) => hours(d),
        },
        {
          label: 'Round-trip efficiency',
          termId: 'roundTripEfficiency',
          value: live.pumpAssumed ? '—' : num(c.roundTripEfficiency * 100, 1),
          unit: live.pumpAssumed ? undefined : '%',
          raw: live.pumpAssumed ? undefined : c.roundTripEfficiency * 100,
          better: 'up',
          fmtDelta: (d) => `${num(d, 1)} pts`,
        },
        {
          label: 'Energy delivered',
          termId: 'dispatch',
          value: yearOut.value,
          unit: `${yearOut.unit}/yr`,
          raw: e?.dispatch.energyOutMWh,
          better: 'up',
          fmtDelta: (d) => `${num(d, 0)} MWh`,
        },
        {
          label: 'Full cycles',
          termId: 'stateOfCharge',
          value: e ? num(e.dispatch.cycles) : '—',
          unit: 'a year',
          raw: e?.dispatch.cycles,
          fmtDelta: (d) => num(d),
        },
      ]
    : [];

  return (
    <div className="dash">
      <aside className="dash__rail" aria-label="Assumptions" id="dash-rail">
        <details className="rail-drawer" open={railOpen}>
          <summary>Assumptions</summary>
          <Assumptions />
        </details>
      </aside>
      <main className="dash__main" ref={scroller}>
        <header className="dash__head">
          <div>
            <p className="eyebrow">Business case</p>
            <h1>{name}</h1>
          </div>
          <div className="dash__actions">
            {baseline ? (
              <>
                <span className="kpi-block__note">
                  <span className="dot dot--pin" /> Compared with your pinned design
                </span>
                <button className="btn btn--ghost btn--sm" onClick={() => setBaseline(null)}>
                  Clear pin
                </button>
              </>
            ) : (
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => setBaseline(baselineOf(live))}
                disabled={!e}
                title="Keep these numbers to compare your next change against"
              >
                Pin as baseline
              </button>
            )}
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => setTourStep(0)}
              disabled={!canTour}
              data-testid="tour-start"
            >
              <Book size={14} /> Guide me
            </button>
            <ExportButton name={name} />
            <a className="btn btn--primary btn--sm" href="#/pump-storage">
              Edit in builder
            </a>
          </div>
        </header>
        {!e ? (
          <Empty analysis={live} />
        ) : (
          <>
            <SectionNav scroller={scroller} />
            <div className="dash__grid">
              <section className="dcard dcard--wide dcard--hero" id="overview">
                <Verdict analysis={live} m={m} lever={lever} />
                <div className="stats stats--lg">
                  {econ.map((t) => (
                    <Stat key={t.label} t={t} />
                  ))}
                </div>
                <div className="stats stats--sm">
                  {phys.map((t) => (
                    <Stat key={t.label} t={t} size="sm" />
                  ))}
                </div>
              </section>

              <Card
                id="cashflow"
                wide
                title={<>Cash over the life of the plant</>}
                aside={<Term id="fcff">What is counted?</Term>}
              >
                <CashFlowChart rows={e.dcf.rows} payback={e.dcf.payback} m={m} />
              </Card>

              <Card
                id="operation"
                wide
                title={<>A typical day</>}
                aside={<Term id="dispatch">How does it decide?</Term>}
              >
                <DispatchChart days={e.dispatch.days} m={m} pick={pick} onPick={setPick} />
              </Card>

              <Card
                id="yearone"
                title="A year of operation"
                aside={<Term id="arbitrage">Buy low, sell high</Term>}
              >
                <YearOne analysis={live} m={m} availability={inputs.finance.availability} />
              </Card>

              <Card title="Checks">
                <Issues />
              </Card>

              <Card
                id="sensitivity"
                wide
                title="What moves the answer"
                aside={<Term id="sensitivity">How to read these</Term>}
              >
                {what ? (
                  <div className="sens-pair">
                    <div>
                      <h4 className="subhead">
                        <Term id="wacc">Return investors expect</Term> ×{' '}
                        <Term id="arbitrageSpread">price gap</Term>
                      </h4>
                      <SensitivityTable grid={what.grid} wacc={deferredInputs.finance.wacc} m={m} />
                    </div>
                    <div>
                      <h4 className="subhead">One driver at a time</h4>
                      <Tornado bars={what.bars} base={analysis.economics?.dcf.npv ?? 0} m={m} />
                    </div>
                  </div>
                ) : null}
              </Card>

              <Card id="costs" title="Capital cost by category">
                <CapexBar />
              </Card>
              <Card title="Where the money is spent over the life">
                <LifeCost analysis={live} m={m} />
              </Card>
              <Card wide title="Bill of quantities" aside={<span className="badge">Rates editable</span>}>
                <CostTable />
              </Card>

              <Card
                id="engineering"
                title="Where the energy goes"
                aside={<Term id="roundTripEfficiency">Round trip</Term>}
              >
                <LossWaterfall />
              </Card>
              <Card title="Design trade-offs" aside={<Term id="headLoss">Why?</Term>}>
                <TradeOffs />
              </Card>

              <Card id="ledger" wide title="Cash flow, year by year" aside={<ExportButton name={name} />}>
                <Ledger rows={e.dcf.rows} />
              </Card>
              <p className="dash__foot">
                Indicative figures for comparing designs, not for investment decisions. Nominal terms; all
                capital in year 0; replacements at the end of each item’s life; no residual value; pre-tax
                LCOS. Each representative day is run to a steady state.
              </p>
            </div>
          </>
        )}
      </main>
      {e && <Tour ctx={{ analysis: live, inputs, m, topDriver: what?.bars[0] }} />}
    </div>
  );
}

/** Present value of every cost over the life, split by kind. */
function LifeCost({ analysis, m }: { analysis: Analysis; m: Money }) {
  const e = analysis.economics!;
  let capex = 0;
  let om = 0;
  let charging = 0;
  let tax = 0;
  for (const r of e.dcf.rows) {
    capex += r.capex * r.discountFactor;
    om += r.om * r.discountFactor;
    charging += r.chargingCost * r.discountFactor;
    tax += r.tax * r.discountFactor;
  }
  const parts = [
    { label: 'Build & replacements', v: capex, cls: 's1' },
    { label: 'Energy bought to pump', v: charging, cls: 's2' },
    { label: 'Upkeep (O&M)', v: om, cls: 's3' },
    { label: 'Tax', v: tax, cls: 's4' },
  ];
  const total = parts.reduce((s, p) => s + p.v, 0) || 1;
  return (
    <figure className="capex">
      <div className="capex__bar" role="img" aria-label="Present value of lifetime costs by kind">
        {parts.map((p) =>
          p.v > 0 ? (
            <span
              key={p.label}
              className={`capex__seg ${p.cls}`}
              style={{ flexGrow: p.v }}
              title={`${p.label}: ${money(p.v, m)}`}
            />
          ) : null,
        )}
      </div>
      <figcaption>
        <ul className="capex__legend">
          {parts.map((p) => (
            <li key={p.label}>
              <i className={`swatch ${p.cls}`} />
              <span>{p.label}</span>
              <span className="mono">{money(p.v, m)}</span>
              <span className="mono capex__pct">{pct(p.v / total, 0)}</span>
            </li>
          ))}
        </ul>
        <p className="chart-note">
          Each in today’s money (<Term id="presentValue">discounted</Term>), so together they are what the
          plant must earn back.
        </p>
      </figcaption>
    </figure>
  );
}
