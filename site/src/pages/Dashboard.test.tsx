import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { AnalysisProvider } from '../state/analysis';
import { useStore } from '../state/store';
import { Dashboard } from './Dashboard';
import { TOUR } from '../dashboard/tourSteps';
import { TERM_BY_ID } from '../learn/terms';

const initial = useStore.getState();
beforeEach(() => useStore.setState({ ...initial, currency: 'USD' }, true));

const show = () =>
  render(
    <AnalysisProvider>
      <Dashboard />
    </AnalysisProvider>,
  );

describe('dashboard', () => {
  it('answers whether the design pays and shows its cash flow', () => {
    show();
    expect(screen.getByTestId('verdict')).toBeInTheDocument();
    expect(screen.getByText('Cash over the life of the plant')).toBeInTheDocument();
    expect(screen.getByText('A typical day')).toBeInTheDocument();
    expect(screen.getByText('Bill of quantities')).toBeInTheDocument();
    expect(useStore.getState().seenDashboard).toBe(true);
  });

  it('a cheaper cost of capital raises the NPV', () => {
    const npv = () => {
      const { unmount } = show();
      const verdict = screen.getByTestId('verdict').textContent ?? '';
      unmount();
      return verdict;
    };
    const before = npv();
    useStore.getState().setFinance({ wacc: 0.04 });
    const after = npv();
    expect(after).not.toEqual(before);
    expect(after).toMatch(/Worth building/);
  });

  it('offers a way back to the builder when nothing can generate yet', () => {
    useStore.setState({ nodes: [], edges: [] });
    show();
    expect(screen.getByText('Nothing to evaluate yet')).toBeInTheDocument();
    expect(
      within(screen.getByText('Nothing to evaluate yet').parentElement!).getByText(/Open the builder/),
    ).toBeInTheDocument();
  });
});

describe('dashboard guide', () => {
  it('opens by itself on the first visit and walks through every step', async () => {
    const user = userEvent.setup();
    show();
    const tour = screen.getByTestId('tour');
    expect(within(tour).getByText('Start with the answer')).toBeInTheDocument();
    // The first step's terms count as met in the glossary.
    expect(useStore.getState().discovered).toEqual(expect.arrayContaining(['npv', 'irr', 'wacc']));
    for (let i = 1; i < TOUR.length; i++) {
      await user.click(screen.getByTestId('tour-next'));
      expect(within(screen.getByTestId('tour')).getByText(TOUR[i]!.title)).toBeInTheDocument();
    }
    await user.click(screen.getByTestId('tour-next')); // Finish
    expect(screen.queryByTestId('tour')).not.toBeInTheDocument();
    expect(useStore.getState().dashTourDone).toBe(true);
  });

  it('stays closed once dismissed, and “Guide me” brings it back', async () => {
    const user = userEvent.setup();
    useStore.setState({ dashTourDone: true });
    show();
    expect(screen.queryByTestId('tour')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('tour-start'));
    expect(screen.getByTestId('tour')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close the guide' }));
    expect(screen.queryByTestId('tour')).not.toBeInTheDocument();
  });

  it('closes with Escape', () => {
    show();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(screen.queryByTestId('tour')).not.toBeInTheDocument();
  });

  it('every step points at a part of the page and every new word has a term card', () => {
    show();
    for (const step of TOUR) {
      expect(document.getElementById(step.target), step.target).not.toBeNull();
      for (const t of step.terms) expect(TERM_BY_ID[t], t).toBeDefined();
    }
  });

  it('leads with plain names and keeps the acronym beside them', () => {
    useStore.setState({ dashTourDone: true });
    show();
    expect(screen.getByText('Value created today')).toBeInTheDocument();
    expect(screen.getByText('Cost per MWh delivered')).toBeInTheDocument();
    expect(screen.getByText('LCOS')).toBeInTheDocument();
  });
});
