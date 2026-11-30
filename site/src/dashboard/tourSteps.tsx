/**
 * A step-by-step guide through the dashboard for someone new to the money side. Each step points
 * at one part of the page, explains it in plain words with the user's own numbers, and introduces
 * the technical terms it uses (they count as discovered in the glossary).
 */
import type { ReactNode } from 'react';
import type { Analysis, EconomicInputs, TornadoBar } from '../engine';
import { money, num, pct, perKWh, currencySymbol, type Money } from '../lib/format';

export interface TourContext {
  analysis: Analysis;
  inputs: EconomicInputs;
  m: Money;
  topDriver?: TornadoBar;
}

export interface TourStep {
  id: string;
  /** Element id on the page that this step points at. */
  target: string;
  title: string;
  body: (c: TourContext) => ReactNode;
  /** Something to try, in one sentence. */
  tryThis?: string;
  terms: string[];
}

const kWh = (usdPerMWh: number, m: Money) =>
  `${currencySymbol(m.currency)}${perKWh(usdPerMWh, m).toFixed(m.currency === 'ZAR' ? 2 : 3)}/kWh`;

export const TOUR: TourStep[] = [
  {
    id: 'answer',
    target: 'overview',
    title: 'Start with the answer',
    body: ({ analysis, inputs, m }) => {
      const e = analysis.economics!;
      const good = e.dcf.npv >= 0;
      return (
        <>
          <p>
            The box at the top answers one question: <b>is this plant worth building?</b> It adds up
            everything the plant earns and costs over {inputs.finance.lifeYears} years, in today’s money.
          </p>
          <p>
            Investors expect their money to earn <b>{pct(inputs.finance.wacc)}</b> a year somewhere else. Your
            plant earns <b>{pct(e.dcf.irr)}</b>, so it{' '}
            {good ? (
              <>
                beats that and creates <b>{money(e.dcf.npv, m)}</b> of value.
              </>
            ) : (
              <>
                falls <b>{money(-e.dcf.npv, m)}</b> short of it.
              </>
            )}
          </p>
        </>
      );
    },
    terms: ['npv', 'irr', 'wacc'],
  },
  {
    id: 'day',
    target: 'operation',
    title: 'How it earns: buy low, sell high',
    body: ({ analysis, inputs, m }) => {
      const e = analysis.economics!;
      const p = inputs.tariff.prices.high;
      return (
        <>
          <p>
            Electricity costs more at some hours than others. In winter your plant pumps water up at night,
            when power costs about <b>{kWh(p.offPeak, m)}</b>, and lets it run back down through the turbine
            in the peak, when it costs <b>{kWh(p.peak, m)}</b>.
          </p>
          <p>
            Every 100 kWh it buys gives back only <b>{num(e.storage.roundTrip * 100, 0)} kWh</b>, so the price
            gap has to be wide enough to cover that loss. The blue line shows how full the upper reservoir is.
          </p>
        </>
      );
    },
    tryThis: 'Switch to Low demand: the gap is much smaller in summer, so each day earns less.',
    terms: ['timeOfUse', 'arbitrage', 'roundTripEfficiency', 'stateOfCharge'],
  },
  {
    id: 'year',
    target: 'yearone',
    title: 'One year of running',
    body: ({ analysis, m }) => {
      const e = analysis.economics!;
      const y1 = e.dcf.rows[1]!;
      return (
        <>
          <p>
            In its first year the plant sells energy worth <b>{money(y1.revenue + y1.ancillary, m)}</b> and
            buys <b>{money(y1.chargingCost, m)}</b> of electricity to pump. Upkeep (operating and maintenance)
            costs <b>{money(y1.om, m)}</b>.
          </p>
          <p>
            What is left is the operating profit: <b>{money(y1.ebitda, m)}</b>. After tax, that is the cash
            the plant hands back each year.
          </p>
        </>
      );
    },
    terms: ['ebitda', 'omCost', 'fcff', 'degradation'],
  },
  {
    id: 'cash',
    target: 'cashflow',
    title: 'Cash over the plant’s life',
    body: ({ analysis, m }) => {
      const e = analysis.economics!;
      return (
        <>
          <p>
            The line starts deep below zero: the <b>{money(e.dcf.initialCapex, m)}</b> it costs to build. Each
            year’s cash then lifts it.{' '}
            {e.dcf.payback !== undefined ? (
              <>
                It crosses zero after <b>{num(e.dcf.payback, 1)} years</b>: that is the payback.
              </>
            ) : (
              <>It never crosses zero, so the plant never pays back.</>
            )}
          </p>
          <p>
            The dashed line counts money in later years as worth less, because it arrives later. Where it ends
            is the value created today.
          </p>
        </>
      );
    },
    tryThis: 'Hover over any year to see what came in and what went out.',
    terms: ['capex', 'payback', 'presentValue', 'npv'],
  },
  {
    id: 'whatif',
    target: 'sensitivity',
    title: 'What if the numbers are wrong?',
    body: ({ m, topDriver }) => (
      <>
        <p>
          Nobody knows future electricity prices or interest rates exactly. The table tries several of each:
          blue cells create value, orange ones lose it. Your design is the outlined cell.
        </p>
        {topDriver && (
          <p>
            The bars below change one thing at a time. The longest is <b>{topDriver.label.toLowerCase()}</b>:
            it moves the value by up to <b>{money(Math.abs(topDriver.high - topDriver.low), m)}</b>, so it is
            the number most worth checking.
          </p>
        )}
      </>
    ),
    terms: ['sensitivity', 'arbitrageSpread', 'wacc'],
  },
  {
    id: 'costs',
    target: 'costs',
    title: 'Where the money goes',
    body: ({ analysis, m }) => {
      const e = analysis.economics!;
      return (
        <>
          <p>
            These bars split the build cost and the lifetime cost. Every rate in the bill of quantities below
            can be typed over with a real quote, and everything updates.
          </p>
          <p>
            Spread over every MWh it will deliver, your plant costs <b>{money(e.dcf.lcos, m)}/MWh</b> and
            earns <b>{money(e.dcf.levelisedValue, m)}/MWh</b>. If it earns more than it costs, it pays.
          </p>
        </>
      );
    },
    terms: ['capex', 'omCost', 'lcos'],
  },
  {
    id: 'yours',
    target: 'dash-rail',
    title: 'Make it yours',
    body: () => (
      <>
        <p>
          Every assumption is on the left: who uses the energy, the electricity tariff, the money side and the
          cost of each part. Change any of them and the whole page updates. A blue box marks a value you
          changed.
        </p>
        <p>
          Click <b>Pin as baseline</b> first, and every headline number will show how far your change moved
          it.
        </p>
      </>
    ),
    tryThis: 'Lower “Return investors expect” by a point and watch “Value created today”.',
    terms: ['mineLoad', 'dispatch'],
  },
];
