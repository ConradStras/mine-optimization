import { useState, type ReactNode } from 'react';
import {
  BAND_LABELS,
  BANDS,
  DAY_LABELS,
  DAY_TYPES,
  SEASONS,
  SEASON_LABELS,
  type DayType,
  type LedgerRow,
  type Season,
  type SensitivityGrid,
  type TornadoBar,
} from '../engine';
import { energy, money, num, pct, perKWh, currencySymbol, type Money } from '../lib/format';
import { useWidth } from './useWidth';

/* ---------- Shared bits ---------- */

const niceStep = (span: number, ticks = 4) => {
  const raw = span / ticks;
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
};

function ticksFor(min: number, max: number, n = 4): number[] {
  const step = niceStep(max - min || 1, n);
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 1e-6; v += step) out.push(v);
  return out;
}

function Tip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  // Keep the tooltip inside the plot: flip to the left of the cursor past the middle.
  const left = x / w;
  return (
    <div
      className="ctip"
      role="status"
      style={left > 0.55 ? { right: `${(1 - left) * 100 + 2}%` } : { left: `${left * 100 + 2}%` }}
    >
      {children}
    </div>
  );
}

/* ---------- Cash flow ---------- */

export function CashFlowChart({ rows, payback, m }: { rows: LedgerRow[]; payback?: number; m: Money }) {
  const [view, setView] = useState<'cumulative' | 'annual'>('cumulative');
  const [hover, setHover] = useState<number | null>(null);
  const [box, measured] = useWidth<HTMLDivElement>();
  const W = Math.max(measured, 300);
  const H = 260;
  const pad = { l: 64, r: 16, t: 16, b: 30 };
  const N = rows.length - 1;
  const values =
    view === 'cumulative' ? rows.flatMap((r) => [r.cumulative, r.cumulativePv]) : rows.map((r) => r.fcff);
  const yMin = Math.min(0, ...values);
  const yMax = Math.max(0, ...values);
  const ticks = ticksFor(yMin, yMax);
  const lo = Math.min(yMin, ticks[0]!);
  const hi = Math.max(yMax, ticks[ticks.length - 1]!);
  const plotW = W - pad.l - pad.r;
  const sx = (t: number) => pad.l + (t / Math.max(N, 1)) * plotW;
  const sy = (v: number) => pad.t + ((hi - v) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const band = plotW / (N + 1);
  const xTicks = ticksFor(0, N, W < 480 ? 3 : 6).filter((t) => t <= N);
  const path = (get: (r: LedgerRow) => number) =>
    rows.map((r, i) => `${i ? 'L' : 'M'}${sx(r.year).toFixed(1)} ${sy(get(r)).toFixed(1)}`).join(' ');
  const h = hover !== null ? rows[hover] : undefined;
  const last = rows[rows.length - 1]!;

  return (
    <figure className="dchart">
      <div className="dchart__bar">
        <div className="segmented segmented--sm" role="radiogroup" aria-label="Cash flow view">
          {(['cumulative', 'annual'] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={view === v}
              className={view === v ? 'is-on' : ''}
              onClick={() => setView(v)}
            >
              {v === 'cumulative' ? 'Running total' : 'Each year'}
            </button>
          ))}
        </div>
        <div className="legend">
          {view === 'cumulative' ? (
            <>
              <span>
                <i className="swatch swatch--line s1" /> Cash
              </span>
              <span>
                <i className="swatch swatch--line swatch--dash s2" /> Worth today (discounted)
              </span>
            </>
          ) : (
            <>
              <span>
                <i className="swatch dv-pos" /> Cash in
              </span>
              <span>
                <i className="swatch dv-neg" /> Cash out
              </span>
            </>
          )}
        </div>
      </div>
      <div className="dchart__plot" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={
            view === 'cumulative'
              ? `Running total of free cash flow over ${N} years, ending at ${money(last.cumulative, m)}`
              : `Free cash flow in each of ${N} years`
          }
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const t = Math.round(((px - pad.l) / plotW) * N);
            setHover(Math.min(Math.max(t, 0), N));
          }}
          onMouseLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="chart__grid" />
              <text x={pad.l - 8} y={sy(t) + 4} textAnchor="end" className="chart__tick">
                {money(t, m)}
              </text>
            </g>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={sy(0)} y2={sy(0)} className="chart__zero" />
          {xTicks.map((t) => (
            <text key={t} x={sx(t)} y={H - 10} textAnchor="middle" className="chart__tick">
              {t === 0 ? 'Build' : `yr ${t}`}
            </text>
          ))}
          {view === 'annual' &&
            rows.map((r) => {
              const bw = Math.max(Math.min(band - 2, 18), 2);
              const y0 = sy(0);
              const y1 = sy(r.fcff);
              return (
                <rect
                  key={r.year}
                  x={sx(r.year) - bw / 2}
                  y={Math.min(y0, y1)}
                  width={bw}
                  height={Math.max(Math.abs(y1 - y0), 1)}
                  rx={Math.min(3, bw / 2)}
                  className={r.fcff >= 0 ? 'dv-pos' : 'dv-neg'}
                  opacity={hover === null || hover === r.year ? 1 : 0.45}
                />
              );
            })}
          {view === 'cumulative' && (
            <>
              <path d={path((r) => r.cumulativePv)} className="cline cline--s2 cline--dash" />
              <path d={path((r) => r.cumulative)} className="cline cline--s1" />
              <text x={sx(N) - 4} y={sy(last.cumulative) - 8} textAnchor="end" className="chart__label">
                {money(last.cumulative, m)}
              </text>
              <text x={sx(N) - 4} y={sy(last.cumulativePv) + 16} textAnchor="end" className="chart__label">
                NPV {money(last.cumulativePv, m)}
              </text>
            </>
          )}
          {payback !== undefined && payback <= N && (
            <g>
              <line x1={sx(payback)} x2={sx(payback)} y1={pad.t} y2={H - pad.b} className="chart__now-line" />
              <text x={sx(payback) + 6} y={pad.t + 10} className="chart__label">
                Pays back · {num(payback, 1)} yr
              </text>
            </g>
          )}
          {h && (
            <g>
              <line x1={sx(h.year)} x2={sx(h.year)} y1={pad.t} y2={H - pad.b} className="chart__crosshair" />
              {view === 'cumulative' && (
                <>
                  <circle cx={sx(h.year)} cy={sy(h.cumulativePv)} r={4} className="cdot cdot--s2" />
                  <circle cx={sx(h.year)} cy={sy(h.cumulative)} r={4.5} className="cdot cdot--s1" />
                </>
              )}
            </g>
          )}
        </svg>
        {h && (
          <Tip x={sx(h.year)} w={W}>
            <b>{h.year === 0 ? 'Build (year 0)' : `Year ${h.year}`}</b>
            <dl>
              {h.year > 0 && (
                <>
                  <dt>Energy sold</dt>
                  <dd>{money(h.revenue + h.ancillary, m)}</dd>
                  <dt>Energy bought</dt>
                  <dd>−{money(h.chargingCost, m)}</dd>
                  <dt>Upkeep</dt>
                  <dd>−{money(h.om, m)}</dd>
                  <dt>Tax</dt>
                  <dd>−{money(h.tax, m)}</dd>
                </>
              )}
              {h.capex > 0 && (
                <>
                  <dt>{h.year === 0 ? 'Capital' : 'Replacements'}</dt>
                  <dd>−{money(h.capex, m)}</dd>
                </>
              )}
              <dt className="ctip__total">Cash left over</dt>
              <dd className="ctip__total">{money(h.fcff, m)}</dd>
              <dt>Running total</dt>
              <dd>{money(h.cumulative, m)}</dd>
            </dl>
          </Tip>
        )}
      </div>
    </figure>
  );
}

/* ---------- A typical day of dispatch ---------- */

export interface DayPick {
  season: Season;
  day: DayType;
}

export function DispatchChart({
  days,
  m,
  pick,
  onPick,
}: {
  days: Record<Season, Record<DayType, import('../engine').DayResult>>;
  m: Money;
  pick: DayPick;
  onPick: (p: DayPick) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const d = days[pick.season][pick.day];
  const [box, measured] = useWidth<HTMLDivElement>();
  const W = Math.max(measured, 300);
  const pad = { l: 64, r: 16 };
  const plotW = W - pad.l - pad.r;
  const colW = plotW / 24;
  const x = (h: number) => pad.l + h * colW;
  // Three stacked panels, each with its own axis: price, power, storage level.
  const P1 = { t: 8, h: 64 };
  const P2 = { t: 96, h: 120 };
  const P3 = { t: 244, h: 60 };
  const H = P3.t + P3.h + 26;

  const maxPrice = Math.max(
    ...SEASONS.flatMap((s) => DAY_TYPES.flatMap((t) => days[s][t].hours.map((x) => x.price))),
  );
  const maxMW =
    Math.max(
      1,
      ...SEASONS.flatMap((s) =>
        DAY_TYPES.flatMap((t) => days[s][t].hours.flatMap((x) => [x.chargeKW, x.dischargeKW, x.loadKW])),
      ),
    ) / 1000;
  const yP = (p: number) => P1.t + P1.h - (p / maxPrice) * P1.h;
  const yW = (mw: number) => P2.t + P2.h / 2 - (mw / maxMW) * (P2.h / 2);
  const yS = (s: number) => P3.t + P3.h - s * P3.h;
  const sym = currencySymbol(m.currency);
  const showLoad = d.hours.some((h) => h.loadKW > 0);
  const socPath = [
    `M${x(0)} ${yS(d.hours[23]!.soc)}`,
    ...d.hours.map((h) => `L${x(h.hour + 1)} ${yS(h.soc)}`),
  ].join(' ');
  const loadPath = d.hours
    .map(
      (h, i) =>
        `${i ? 'L' : 'M'}${x(h.hour)} ${yW(h.loadKW / 1000)} L${x(h.hour + 1)} ${yW(h.loadKW / 1000)}`,
    )
    .join(' ');
  const hh = hover !== null ? d.hours[hover] : undefined;
  const margin = d.value - d.cost;

  return (
    <figure className="dchart">
      <div className="dchart__bar">
        <div className="segmented segmented--sm" role="radiogroup" aria-label="Season">
          {SEASONS.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={pick.season === s}
              className={pick.season === s ? 'is-on' : ''}
              onClick={() => onPick({ ...pick, season: s })}
            >
              {SEASON_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="segmented segmented--sm" role="radiogroup" aria-label="Day">
          {DAY_TYPES.map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={pick.day === t}
              className={pick.day === t ? 'is-on' : ''}
              onClick={() => onPick({ ...pick, day: t })}
            >
              {DAY_LABELS[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="dchart__plot" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${SEASON_LABELS[pick.season]} ${DAY_LABELS[pick.day]}: pumps ${energy(d.energyIn).value} ${energy(d.energyIn).unit}, delivers ${energy(d.energyOut).value} ${energy(d.energyOut).unit}`}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const h = Math.floor((px - pad.l) / colW);
            setHover(h >= 0 && h < 24 ? h : null);
          }}
          onMouseLeave={() => setHover(null)}
        >
          {/* Panel titles */}
          <text x={pad.l - 8} y={P1.t + 10} textAnchor="end" className="chart__tick">
            {sym}
            {perKWh(maxPrice, m).toFixed(2)}
          </text>
          <text x={pad.l - 8} y={P1.t + P1.h} textAnchor="end" className="chart__tick">
            0
          </text>
          <text x={pad.l} y={P1.t - 0} className="chart__ptitle" dy="-0.1em">
            Price per kWh
          </text>
          {d.hours.map((h) => (
            <rect
              key={`p${h.hour}`}
              x={x(h.hour) + 1}
              y={yP(h.price)}
              width={colW - 2}
              height={P1.t + P1.h - yP(h.price)}
              rx={2}
              className={`band band--${h.band}`}
              opacity={hover === null || hover === h.hour ? 1 : 0.5}
            />
          ))}

          <text x={pad.l} y={P2.t - 6} className="chart__ptitle">
            Power, MW · generating ↑ pumping ↓
          </text>
          {[maxMW, maxMW / 2, 0, -maxMW / 2, -maxMW].map((v) => (
            <g key={v}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={yW(v)}
                y2={yW(v)}
                className={v === 0 ? 'chart__zero' : 'chart__grid'}
              />
              <text x={pad.l - 8} y={yW(v) + 4} textAnchor="end" className="chart__tick">
                {num(Math.abs(v), maxMW < 10 ? 1 : 0)}
              </text>
            </g>
          ))}
          {d.hours.map((h) => (
            <g key={`w${h.hour}`} opacity={hover === null || hover === h.hour ? 1 : 0.5}>
              {h.dischargeKW > 0 && (
                <rect
                  x={x(h.hour) + 1}
                  y={yW(h.dischargeKW / 1000)}
                  width={colW - 2}
                  height={yW(0) - yW(h.dischargeKW / 1000)}
                  rx={2}
                  className="bar-gen"
                />
              )}
              {h.exportKW > 0 && (
                <rect
                  x={x(h.hour) + 1}
                  y={yW(h.dischargeKW / 1000)}
                  width={colW - 2}
                  height={yW(0) - yW(h.exportKW / 1000)}
                  rx={2}
                  className="bar-export"
                />
              )}
              {h.chargeKW > 0 && (
                <rect
                  x={x(h.hour) + 1}
                  y={yW(0)}
                  width={colW - 2}
                  height={yW(-h.chargeKW / 1000) - yW(0)}
                  rx={2}
                  className="bar-pump"
                />
              )}
            </g>
          ))}
          {showLoad && <path d={loadPath} className="cline cline--load" />}

          <text x={pad.l} y={P3.t - 6} className="chart__ptitle">
            Upper reservoir (state of charge)
          </text>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={yS(v)} y2={yS(v)} className="chart__grid" />
              <text x={pad.l - 8} y={yS(v) + 4} textAnchor="end" className="chart__tick">
                {v * 100}%
              </text>
            </g>
          ))}
          <path d={`${socPath} L${x(24)} ${yS(0)} L${x(0)} ${yS(0)} Z`} className="soc-area" />
          <path d={socPath} className="cline cline--water" />

          {[0, 6, 12, 18, 24].map((h) => (
            <text key={h} x={x(h)} y={H - 6} textAnchor="middle" className="chart__tick">
              {String(h).padStart(2, '0')}:00
            </text>
          ))}
          {hh && (
            <rect
              x={x(hh.hour)}
              y={P1.t - 4}
              width={colW}
              height={P3.t + P3.h - P1.t + 6}
              className="chart__hovercol"
            />
          )}
        </svg>
        {hh && (
          <Tip x={x(hh.hour) + colW / 2} w={W}>
            <b>
              {String(hh.hour).padStart(2, '0')}:00–{String(hh.hour + 1).padStart(2, '0')}:00 ·{' '}
              {BAND_LABELS[hh.band]}
            </b>
            <dl>
              <dt>Price</dt>
              <dd>
                {sym}
                {perKWh(hh.price, m).toFixed(2)}/kWh
              </dd>
              {hh.dischargeKW > 0 && (
                <>
                  <dt>Generating</dt>
                  <dd>{num(hh.dischargeKW / 1000, 1)} MW</dd>
                </>
              )}
              {hh.exportKW > 0 && (
                <>
                  <dt>of which exported</dt>
                  <dd>{num(hh.exportKW / 1000, 1)} MW</dd>
                </>
              )}
              {hh.chargeKW > 0 && (
                <>
                  <dt>Pumping</dt>
                  <dd>{num(hh.chargeKW / 1000, 1)} MW</dd>
                </>
              )}
              {showLoad && (
                <>
                  <dt>Mine load</dt>
                  <dd>{num(hh.loadKW / 1000, 1)} MW</dd>
                </>
              )}
              <dt>Reservoir</dt>
              <dd>{pct(hh.soc, 0)} full</dd>
            </dl>
            {hh.loadLimited && (
              <p className="ctip__note">Held back: the mine is using less than the plant could give.</p>
            )}
          </Tip>
        )}
      </div>
      <figcaption className="legend">
        {BANDS.map((b) => (
          <span key={b}>
            <i className={`swatch band band--${b}`} /> {BAND_LABELS[b]}
          </span>
        ))}
        <span>
          <i className="swatch bar-gen" /> Generating
        </span>
        <span>
          <i className="swatch bar-pump" /> Pumping
        </span>
        {d.hours.some((h) => h.exportKW > 0) && (
          <span>
            <i className="swatch bar-export" /> Exported
          </span>
        )}
        {showLoad && (
          <span>
            <i className="swatch swatch--line swatch--load" /> Mine load
          </span>
        )}
      </figcaption>
      <div className="daysum">
        <span>
          Pumps <b className="mono">{energy(d.energyIn).value}</b> {energy(d.energyIn).unit} for{' '}
          <b className="mono">{money(d.cost, m)}</b>
        </span>
        <span>
          Delivers <b className="mono">{energy(d.energyOut).value}</b> {energy(d.energyOut).unit} worth{' '}
          <b className="mono">{money(d.value, m)}</b>
        </span>
        <span>
          Day’s margin <b className={`mono ${margin >= 0 ? 'is-good' : 'is-bad'}`}>{money(margin, m)}</b>
        </span>
      </div>
    </figure>
  );
}

/* ---------- Sensitivity heatmap ---------- */

export function SensitivityTable({ grid, wacc, m }: { grid: SensitivityGrid; wacc: number; m: Money }) {
  const [metric, setMetric] = useState<'npv' | 'irr'>('npv');
  const maxAbs = Math.max(1, ...grid.cells.flat().map((c) => Math.abs(c.npv)));
  const tone = (npv: number) => {
    const t = Math.min(Math.abs(npv) / maxAbs, 1);
    const pctMix = Math.round(12 + t * 58);
    return `color-mix(in oklab, var(${npv >= 0 ? '--dv-pos' : '--dv-neg'}) ${pctMix}%, var(--dv-mid))`;
  };
  return (
    <div className="sens">
      <div className="dchart__bar">
        <div className="segmented segmented--sm" role="radiogroup" aria-label="Show">
          <button
            role="radio"
            aria-checked={metric === 'npv'}
            className={metric === 'npv' ? 'is-on' : ''}
            onClick={() => setMetric('npv')}
          >
            Value today
          </button>
          <button
            role="radio"
            aria-checked={metric === 'irr'}
            className={metric === 'irr' ? 'is-on' : ''}
            onClick={() => setMetric('irr')}
          >
            Yearly return
          </button>
        </div>
        <div className="legend">
          <span>
            <i className="swatch dv-neg" /> Destroys value
          </span>
          <span>
            <i className="swatch dv-pos" /> Creates value
          </span>
        </div>
      </div>
      <div className="sens__scroll">
        <table className="sens__table">
          <caption className="sr-only">
            {metric === 'npv' ? 'Net present value' : 'Internal rate of return'} by cost of capital (rows) and
            average arbitrage spread (columns)
          </caption>
          <thead>
            <tr>
              <th scope="col" className="sens__corner">
                Return ↓ · price gap →
              </th>
              {grid.spreads.map((s, j) => (
                <th key={j} scope="col" className={grid.factors[j] === 1 ? 'is-now' : ''}>
                  {money(s, m)}
                  <span>/MWh</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.waccs.map((w, i) => (
              <tr key={w}>
                <th scope="row" className={Math.abs(w - wacc) < 1e-9 ? 'is-now' : ''}>
                  {pct(w, 1)}
                </th>
                {grid.cells[i]!.map((c, j) => {
                  const current = Math.abs(w - wacc) < 1e-9 && grid.factors[j] === 1;
                  return (
                    <td
                      key={j}
                      className={current ? 'is-current' : ''}
                      style={{ background: tone(c.npv) }}
                      title={`WACC ${pct(w, 1)}, spread ${money(grid.spreads[j], m)}/MWh: NPV ${money(c.npv, m)}, IRR ${pct(c.irr)}`}
                    >
                      <span className="mono">{metric === 'npv' ? money(c.npv, m) : pct(c.irr)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="chart-note">
        Outlined: your design today. Each column stretches every price away from off-peak; the dispatch is
        re-run for each.
      </p>
    </div>
  );
}

/* ---------- Tornado ---------- */

export function Tornado({ bars, base, m }: { bars: TornadoBar[]; base: number; m: Money }) {
  const [hover, setHover] = useState<string | null>(null);
  const [box, measured] = useWidth<HTMLDivElement>();
  const W = Math.max(measured, 300);
  const small = W < 520;
  const labelW = small ? 100 : 150;
  const side = small ? 40 : 60;
  const pad = { r: 16, t: 26 };
  const rowH = 30;
  const H = pad.t + bars.length * rowH + 8;
  const all = bars.flatMap((b) => [b.low, b.high, base]);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const span = hi - lo || 1;
  const plotW = W - labelW - pad.r - side - 10 - (small ? 30 : 0);
  const sx = (v: number) => labelW + side + ((v - lo) / span) * plotW;
  return (
    <figure className="dchart dchart--narrow">
      <div className="dchart__plot" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Change in NPV when each driver moves up or down"
        >
          <line x1={sx(base)} x2={sx(base)} y1={pad.t - 10} y2={H - 4} className="chart__now-line" />
          <text x={sx(base)} y={pad.t - 14} textAnchor="middle" className="chart__label">
            Your design {money(base, m)}
          </text>
          {lo < 0 && hi > 0 && (
            <line x1={sx(0)} x2={sx(0)} y1={pad.t - 4} y2={H - 4} className="chart__zero" />
          )}
          {bars.map((b, i) => {
            const y = pad.t + i * rowH + 6;
            const bh = rowH - 12;
            const seg = (v: number, cls: string) => {
              const x0 = Math.min(sx(v), sx(base));
              return (
                <rect
                  x={x0}
                  y={y}
                  width={Math.max(Math.abs(sx(v) - sx(base)), 1.5)}
                  height={bh}
                  rx={3}
                  className={cls}
                />
              );
            };
            const faded = hover !== null && hover !== b.id;
            return (
              <g
                key={b.id}
                opacity={faded ? 0.45 : 1}
                onMouseEnter={() => setHover(b.id)}
                onMouseLeave={() => setHover(null)}
              >
                <rect x={0} y={y - 6} width={W} height={rowH} fill="transparent" />
                <text x={labelW} y={y + bh / 2 + 4} textAnchor="end" className="chart__label">
                  {b.label}
                </text>
                {seg(b.low, 'dv-neg')}
                {seg(b.high, 'dv-pos')}
                <text
                  x={Math.min(sx(b.low), sx(b.high)) - 6}
                  y={y + bh / 2 + 4}
                  textAnchor="end"
                  className="chart__tick"
                >
                  {b.low < b.high ? b.lowLabel : b.highLabel}
                </text>
                <text x={Math.max(sx(b.low), sx(b.high)) + 6} y={y + bh / 2 + 4} className="chart__tick">
                  {b.low < b.high ? b.highLabel : b.lowLabel}
                </text>
              </g>
            );
          })}
        </svg>
        {hover &&
          (() => {
            const b = bars.find((x) => x.id === hover)!;
            return (
              <Tip x={sx(Math.max(b.low, b.high))} w={W}>
                <b>{b.label}</b>
                <dl>
                  <dt>{b.lowLabel}</dt>
                  <dd>{money(b.low, m)}</dd>
                  <dt>{b.highLabel}</dt>
                  <dd>{money(b.high, m)}</dd>
                  <dt className="ctip__total">Swing</dt>
                  <dd className="ctip__total">{money(Math.abs(b.high - b.low), m)}</dd>
                </dl>
              </Tip>
            );
          })()}
      </div>
      <figcaption className="legend">
        <span>
          <i className="swatch dv-neg" /> Worse case
        </span>
        <span>
          <i className="swatch dv-pos" /> Better case
        </span>
        <span className="legend__note">
          Value created today; biggest effect first. Head and efficiency keep today’s build cost.
        </span>
      </figcaption>
    </figure>
  );
}
