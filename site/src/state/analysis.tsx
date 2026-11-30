import { useMemo, type ReactNode } from 'react';
import { analyse, diameterSweep, flowSweep, resolveLibrary } from '../engine';
import { AnalysisContext, type AnalysisValue } from './context';
import { toLayout, useStore } from './store';

/** Runs the engine once per change of the layout or the economic inputs and shares the result with every view. */
export function AnalysisProvider({ children }: { children: ReactNode }) {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const usableFraction = useStore((s) => s.usableFraction);
  const costPreset = useStore((s) => s.costPreset);
  const rateOverrides = useStore((s) => s.rateOverrides);
  const termOverrides = useStore((s) => s.termOverrides);
  const tariff = useStore((s) => s.tariff);
  const operation = useStore((s) => s.operation);
  const finance = useStore((s) => s.finance);
  const costLibrary = useMemo(
    () => resolveLibrary(costPreset, rateOverrides, termOverrides),
    [costPreset, rateOverrides, termOverrides],
  );
  const economics = useMemo(() => ({ tariff, operation, finance }), [tariff, operation, finance]);
  const value = useMemo<AnalysisValue>(() => {
    const analysis = analyse(toLayout(nodes, edges), { usableFraction, costLibrary, economics });
    const sweeps = analysis.spec
      ? { flow: flowSweep(analysis.spec, 48, 0.1, 3), diameter: diameterSweep(analysis.spec, 48, 0.4, 2) }
      : null;
    return { analysis, sweeps, costLibrary, economics };
  }, [nodes, edges, usableFraction, costLibrary, economics]);
  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}
