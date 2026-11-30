import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  DEFAULT_FINANCE,
  DEFAULT_NODE_DATA,
  DEFAULT_OPERATION,
  DEFAULT_PIPE,
  TARIFF_PRESETS,
  isHydraulic,
  isMachine,
  type Band,
  type CategoryTerms,
  type ComponentKind,
  type CostCategory,
  type CostPresetId,
  type DayType,
  type FinanceInputs,
  type Layout,
  type NodeData,
  type OperationInputs,
  type PipeData,
  type RateKey,
  type Season,
  type Tariff,
  type TariffPresetId,
} from '../engine';
import type { Currency } from '../lib/format';
import type { ExplainerId } from '../learn/terms';
import { CATALOGUE } from '../model/catalogue';
import { TEMPLATES, type PlacedEdge, type PlacedNode } from '../model/templates';

export type ComponentNode = Node<NodeData & Record<string, unknown>, 'component'>;
export type PipeEdge = Edge<PipeData & Record<string, unknown>, 'pipe'>;

export type Mode = 'generate' | 'pump';
export type GuideMode = 'guided' | 'expert';
export type Theme = 'system' | 'light' | 'dark';
export type PanelTab = 'results' | 'inspect' | 'costs';

/** What the user changed last, so a sharp change in results can be explained. */
export type ChangeKind =
  | 'diameter'
  | 'flow'
  | 'elevation'
  | 'efficiency'
  | 'volume'
  | 'material'
  | 'length'
  | 'fitting'
  | 'structure';

export interface Highlight {
  label: string;
  nodeIds: string[];
  edgeIds: string[];
}

export interface Nudge {
  id: number;
  kicker: string;
  text: string;
  termId?: string;
  /** Offer to undo the last clear. */
  undo?: boolean;
}

interface Snapshot {
  nodes: ComponentNode[];
  edges: PipeEdge[];
  templateId: string | null;
}

interface State {
  nodes: ComponentNode[];
  edges: PipeEdge[];
  selectedId: string | null;
  mode: Mode;
  playing: boolean;
  /** Fill of the upper reservoir, 0–1. The lower one is the complement. */
  level: number;
  played: { generate: boolean; pump: boolean };
  guideMode: GuideMode;
  step: number;
  discovered: string[];
  explainer: ExplainerId | null;
  highlight: Highlight | null;
  lastChange: { kind: ChangeKind; at: number } | null;
  nudge: Nudge | null;
  currency: Currency;
  zarPerUsd: number;
  usableFraction: number;
  theme: Theme;
  panelTab: PanelTab;
  layers: { flowLabels: boolean; frictionHeat: boolean };
  /** Headline numbers of a pinned design, to compare against. */
  baseline: Record<string, number> | null;
  templateId: string | null;
  /** The expert layout, kept while the guided build uses an empty mine. */
  stash: Snapshot | null;
  /** The layout before the last clear, for undo. */
  undoClear: Snapshot | null;
  /** Pipe tool: click parts in order to lay pipes between them. `from` is the part the next pipe starts at. */
  pipeTool: { on: boolean; from: string | null };

  /* Economics (Phase 2): the cost library, tariff, operation and finance inputs for this project. */
  costPreset: CostPresetId;
  /** Project overrides of library rates [USD per unit]. */
  rateOverrides: Partial<Record<RateKey, number>>;
  termOverrides: Partial<Record<CostCategory, Partial<CategoryTerms>>>;
  /** The preset the tariff started from; null once its prices or hours are edited. */
  tariffPreset: TariffPresetId | null;
  tariff: Tariff;
  operation: OperationInputs;
  finance: FinanceInputs;
  seenDashboard: boolean;
  /** Step of the dashboard guide on screen, or null when it is closed. */
  tourStep: number | null;
  /** The dashboard guide was finished or dismissed, so it no longer opens by itself. */
  dashTourDone: boolean;

  onNodesChange: (changes: NodeChange<ComponentNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<PipeEdge>[]) => void;
  onConnect: (c: Connection) => void;
  /** Lay a pipe between two hydraulic parts. Returns false when it already exists or is not allowed. */
  connect: (a: string, b: string, opts?: { select?: boolean }) => boolean;
  /** Pipe each machine to the reservoirs on any side it is not yet connected. Returns pipes added. */
  autoPipe: (machineId?: string) => number;
  setPipeTool: (on: boolean, from?: string | null) => void;
  /** A click on a part while the pipe tool is on. */
  pipeClick: (id: string) => void;
  addComponent: (kind: ComponentKind, at?: { x: number; y: number }) => string;
  updateNode: (id: string, patch: Partial<NodeData>, change: ChangeKind) => void;
  setElevation: (id: string, elevation: number) => void;
  updateEdge: (id: string, patch: Partial<PipeData>, change: ChangeKind) => void;
  remove: (id: string) => void;
  select: (id: string | null) => void;
  loadTemplate: (id: string) => void;
  loadLayout: (nodes: PlacedNode[], edges: PlacedEdge[]) => void;
  clear: () => void;
  undoLastClear: () => void;
  setMode: (m: Mode) => void;
  setPlaying: (p: boolean) => void;
  setLevel: (l: number) => void;
  setGuideMode: (g: GuideMode) => void;
  setStep: (s: number) => void;
  discover: (termId: string) => void;
  showExplainer: (e: ExplainerId | null) => void;
  setHighlight: (h: Highlight | null) => void;
  setNudge: (n: Omit<Nudge, 'id'> | null) => void;
  setCurrency: (c: Currency) => void;
  setZarPerUsd: (r: number) => void;
  setUsableFraction: (f: number) => void;
  setTheme: (t: Theme) => void;
  setPanelTab: (t: PanelTab) => void;
  toggleLayer: (l: keyof State['layers']) => void;
  setBaseline: (b: Record<string, number> | null) => void;
  setCostPreset: (p: CostPresetId) => void;
  /** Override a library rate for this project; null restores the preset's rate. */
  setRate: (key: RateKey, usd: number | null) => void;
  setTerms: (c: CostCategory, patch: Partial<CategoryTerms> | null) => void;
  resetCosts: () => void;
  setTariffPreset: (p: TariffPresetId) => void;
  setTariffPrice: (season: Season, band: Band, usdPerMWh: number) => void;
  setTariffHour: (day: DayType, hour: number, band: Band) => void;
  setHighSeasonMonths: (m: number) => void;
  setOperation: (patch: Partial<OperationInputs>) => void;
  setFinance: (patch: Partial<FinanceInputs>) => void;
  resetEconomics: (part: 'tariff' | 'operation' | 'finance') => void;
  markDashboardSeen: () => void;
  setTourStep: (step: number | null) => void;
  /** Close the guide and remember not to open it by itself again. */
  endTour: () => void;
}

const cloneTariff = (t: Tariff): Tariff => ({
  prices: { high: { ...t.prices.high }, low: { ...t.prices.low } },
  schedule: {
    weekday: [...t.schedule.weekday],
    saturday: [...t.schedule.saturday],
    sunday: [...t.schedule.sunday],
  },
  highSeasonMonths: t.highSeasonMonths,
});

let counter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const toFlowNode = (n: PlacedNode): ComponentNode => ({
  id: n.id,
  type: 'component',
  position: { x: n.x, y: -n.elevation },
  data: { ...n.data },
});

export const toFlowEdge = (e: PlacedEdge): PipeEdge => ({
  id: e.id,
  type: 'pipe',
  source: e.source,
  target: e.target,
  data: { ...e.data },
});

export const elevationOf = (n: ComponentNode): number => Math.round(-n.position.y);

export const toLayout = (nodes: ComponentNode[], edges: PipeEdge[]): Layout => ({
  nodes: nodes.map((n) => ({ id: n.id, elevation: elevationOf(n), data: n.data as NodeData })),
  edges: edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    data: (e.data ?? DEFAULT_PIPE) as PipeData,
  })),
});

export const toPlaced = (nodes: ComponentNode[], edges: PipeEdge[]) => ({
  nodes: nodes.map<PlacedNode>((n) => ({
    id: n.id,
    x: Math.round(n.position.x),
    elevation: elevationOf(n),
    data: n.data as NodeData,
  })),
  edges: edges.map<PlacedEdge>((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    data: (e.data ?? DEFAULT_PIPE) as PipeData,
  })),
});

/** localStorage can throw (private windows, blocked storage); the app must work without it. */
const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage unavailable: keep working in memory */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

const firstTemplate = TEMPLATES[0]!;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      nodes: firstTemplate.nodes.map(toFlowNode),
      edges: firstTemplate.edges.map(toFlowEdge),
      selectedId: null,
      mode: 'generate',
      playing: false,
      level: 1,
      played: { generate: false, pump: false },
      guideMode: 'expert',
      step: 0,
      discovered: [],
      explainer: null,
      highlight: null,
      lastChange: null,
      nudge: null,
      currency: 'ZAR',
      zarPerUsd: 18,
      usableFraction: 0.9,
      theme: 'system',
      panelTab: 'results',
      layers: { flowLabels: true, frictionHeat: false },
      baseline: null,
      templateId: firstTemplate.id,
      stash: null,
      undoClear: null,
      pipeTool: { on: false, from: null },
      costPreset: 'southAfrica',
      rateOverrides: {},
      termOverrides: {},
      tariffPreset: 'southAfrica',
      tariff: cloneTariff(TARIFF_PRESETS.southAfrica.tariff),
      operation: { ...DEFAULT_OPERATION },
      finance: { ...DEFAULT_FINANCE },
      seenDashboard: false,
      tourStep: null,
      dashTourDone: false,

      onNodesChange: (changes) => {
        const moved = changes.some((c) => c.type === 'position' && c.dragging === false);
        const removed = changes.some((c) => c.type === 'remove');
        set((s) => ({
          nodes: applyNodeChanges(changes, s.nodes),
          ...(moved ? { lastChange: { kind: 'elevation' as const, at: Date.now() } } : {}),
          ...(removed
            ? { lastChange: { kind: 'structure' as const, at: Date.now() }, selectedId: null }
            : {}),
        }));
      },
      onEdgesChange: (changes) => {
        const removed = changes.some((c) => c.type === 'remove');
        set((s) => ({
          edges: applyEdgeChanges(changes, s.edges),
          ...(removed
            ? { lastChange: { kind: 'structure' as const, at: Date.now() }, selectedId: null }
            : {}),
        }));
      },
      onConnect: (c) => {
        if (c.source && c.target) get().connect(c.source, c.target, { select: true });
      },
      connect: (a, b, opts) => {
        const { nodes, edges } = get();
        if (a === b) return false;
        const kinds = [a, b].map((id) => nodes.find((n) => n.id === id)?.data.kind);
        if (kinds.some((k) => !k || !isHydraulic(k))) return false;
        const exists = edges.some(
          (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
        );
        if (exists) return false;
        const id = newId('pipe');
        set((s) => ({
          edges: [...s.edges, { id, type: 'pipe', source: a, target: b, data: { ...DEFAULT_PIPE } }],
          ...(opts?.select ? { selectedId: id, panelTab: 'inspect' as const } : {}),
          lastChange: { kind: 'structure', at: Date.now() },
          templateId: null,
        }));
        return true;
      },
      autoPipe: (machineId) => {
        const { nodes, edges, connect } = get();
        const elev = (n: ComponentNode) => -n.position.y;
        const byId = new Map(nodes.map((n) => [n.id, n]));
        const upper = nodes
          .filter((n) => n.data.kind === 'upperReservoir')
          .sort((x, y) => elev(y) - elev(x))[0];
        const lower = nodes
          .filter((n) => n.data.kind === 'lowerReservoir')
          .sort((x, y) => elev(x) - elev(y))[0];
        if (!upper || !lower) return 0;
        let added = 0;
        for (const m of nodes) {
          if (!isMachine(m.data.kind) || (machineId && m.id !== machineId)) continue;
          const near = edges
            .filter((e) => e.source === m.id || e.target === m.id)
            .map((e) => byId.get(e.source === m.id ? e.target : e.source))
            .filter((n): n is ComponentNode => !!n);
          if (!near.some((n) => elev(n) > elev(m)) && connect(upper.id, m.id)) added++;
          if (!near.some((n) => elev(n) < elev(m)) && connect(m.id, lower.id)) added++;
        }
        if (added > 0)
          get().setNudge({
            kicker: added === 1 ? 'Pipe added' : `${added} pipes added`,
            text: 'Each machine now runs from the upper reservoir to the lower one. Click a pipe to set its size.',
            termId: 'penstock',
          });
        return added;
      },
      setPipeTool: (on, from = null) =>
        set((s) => ({
          pipeTool: { on, from: on ? from : null },
          playing: on ? false : s.playing,
          highlight: on ? null : s.highlight,
        })),
      pipeClick: (id) => {
        const { pipeTool, nodes, connect } = get();
        const node = nodes.find((n) => n.id === id);
        if (!pipeTool.on || !node || !isHydraulic(node.data.kind)) return;
        if (pipeTool.from && pipeTool.from !== id) connect(pipeTool.from, id);
        // Clicking the current start again lets go of it; any other click carries the chain on.
        set({ pipeTool: { on: true, from: pipeTool.from === id ? null : id } });
      },
      addComponent: (kind, at) => {
        const item = CATALOGUE[kind];
        const id = newId(kind);
        const taken = get().nodes;
        let position = at ?? { x: item.defaultX, y: -item.defaultElevation };
        // Step click-added components sideways until they clear everything already placed.
        const overlaps = (n: ComponentNode) => {
          const o = CATALOGUE[(n.data as NodeData).kind].size;
          return (
            Math.abs(n.position.x - position.x) < (o.w + item.size.w) / 2 + 16 &&
            Math.abs(n.position.y - position.y) < (o.h + item.size.h) / 2 + 8
          );
        };
        for (let i = 0; !at && i < 40 && taken.some(overlaps); i++) {
          position = { x: position.x + item.size.w / 2 + 20, y: position.y };
        }
        const node: ComponentNode = {
          id,
          type: 'component',
          position,
          data: { ...DEFAULT_NODE_DATA[kind] },
        };
        set((s) => ({
          nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), { ...node, selected: true }],
          selectedId: id,
          panelTab: 'inspect',
          lastChange: { kind: 'structure', at: Date.now() },
          templateId: null,
        }));
        return id;
      },
      updateNode: (id, patch, change) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === id ? { ...n, data: { ...n.data, ...patch } as ComponentNode['data'] } : n,
          ),
          lastChange: { kind: change, at: Date.now() },
        })),
      setElevation: (id, elevation) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id ? { ...n, position: { ...n.position, y: -elevation } } : n)),
          lastChange: { kind: 'elevation', at: Date.now() },
        })),
      updateEdge: (id, patch, change) =>
        set((s) => ({
          edges: s.edges.map((e) =>
            e.id === id ? { ...e, data: { ...(e.data ?? DEFAULT_PIPE), ...patch } } : e,
          ),
          lastChange: { kind: change, at: Date.now() },
        })),
      remove: (id) =>
        set((s) => ({
          nodes: s.nodes.filter((n) => n.id !== id),
          edges: s.edges.filter((e) => e.id !== id && e.source !== id && e.target !== id),
          selectedId: null,
          lastChange: { kind: 'structure', at: Date.now() },
        })),
      select: (id) =>
        set((s) => ({
          selectedId: id,
          panelTab: id ? 'inspect' : s.panelTab === 'inspect' ? 'results' : s.panelTab,
        })),
      loadTemplate: (id) => {
        const t = TEMPLATES.find((x) => x.id === id);
        if (!t) return;
        set({
          nodes: t.nodes.map(toFlowNode),
          edges: t.edges.map(toFlowEdge),
          selectedId: null,
          templateId: id,
          level: 1,
          playing: false,
          highlight: null,
          lastChange: null,
          panelTab: 'results',
        });
      },
      loadLayout: (nodes, edges) =>
        set({
          nodes: nodes.map(toFlowNode),
          edges: edges.map(toFlowEdge),
          selectedId: null,
          templateId: null,
          level: 1,
          playing: false,
          highlight: null,
          lastChange: null,
        }),
      clear: () =>
        set((s) => ({
          undoClear: { nodes: s.nodes, edges: s.edges, templateId: s.templateId },
          nodes: [],
          edges: [],
          selectedId: null,
          templateId: null,
          level: 1,
          playing: false,
          highlight: null,
          lastChange: null,
          nudge: {
            id: Date.now(),
            kicker: 'Canvas cleared',
            text: 'Every component was removed.',
            undo: true,
          },
        })),
      undoLastClear: () =>
        set((s) =>
          s.undoClear
            ? {
                nodes: s.undoClear.nodes,
                edges: s.undoClear.edges,
                templateId: s.undoClear.templateId,
                undoClear: null,
                nudge: null,
              }
            : s,
        ),
      setMode: (mode) => set({ mode, playing: false }),
      setPlaying: (playing) =>
        set((s) => {
          if (!playing) return { playing };
          // Restart from the sensible end if the reservoir is already empty/full.
          const level =
            s.mode === 'generate' && s.level <= 0.001
              ? 1
              : s.mode === 'pump' && s.level >= 0.999
                ? 0
                : s.level;
          return { playing, level, played: { ...s.played, [s.mode]: true } };
        }),
      setLevel: (level) => set({ level: Math.min(1, Math.max(0, level)) }),
      setGuideMode: (guideMode) =>
        set((s) => {
          if (guideMode === s.guideMode) return s;
          if (guideMode === 'guided')
            // Keep the expert layout aside; the guided build starts in an empty mine.
            return {
              guideMode,
              step: 0,
              stash:
                s.nodes.length > 0 ? { nodes: s.nodes, edges: s.edges, templateId: s.templateId } : s.stash,
              nodes: [],
              edges: [],
              selectedId: null,
              templateId: null,
              played: { generate: false, pump: false },
              level: 1,
              playing: false,
              explainer: null,
              highlight: null,
            };
          // Back to expert: keep what was built in guided mode, or bring back the stashed layout.
          if (s.nodes.length === 0 && s.stash)
            return {
              guideMode,
              nodes: s.stash.nodes,
              edges: s.stash.edges,
              templateId: s.stash.templateId,
              stash: null,
              explainer: null,
            };
          return { guideMode, explainer: null };
        }),
      setStep: (step) => set({ step, explainer: null, highlight: null }),
      discover: (termId) =>
        set((s) => (s.discovered.includes(termId) ? s : { discovered: [...s.discovered, termId] })),
      showExplainer: (explainer) => set({ explainer }),
      setHighlight: (highlight) => set({ highlight }),
      setNudge: (n) => set({ nudge: n ? { ...n, id: Date.now() } : null }),
      setCurrency: (currency) => set({ currency }),
      setZarPerUsd: (zarPerUsd) => set({ zarPerUsd }),
      setUsableFraction: (usableFraction) =>
        set({ usableFraction, lastChange: { kind: 'volume', at: Date.now() } }),
      setTheme: (theme) => set({ theme }),
      setPanelTab: (panelTab) => set({ panelTab }),
      toggleLayer: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
      setBaseline: (baseline) => set({ baseline }),
      setCostPreset: (costPreset) => set({ costPreset }),
      setRate: (key, usd) =>
        set((s) => {
          const rateOverrides = { ...s.rateOverrides };
          if (usd === null) delete rateOverrides[key];
          else rateOverrides[key] = usd;
          return { rateOverrides };
        }),
      setTerms: (c, patch) =>
        set((s) => {
          const termOverrides = { ...s.termOverrides };
          if (patch === null) delete termOverrides[c];
          else termOverrides[c] = { ...termOverrides[c], ...patch };
          return { termOverrides };
        }),
      resetCosts: () => set({ rateOverrides: {}, termOverrides: {} }),
      setTariffPreset: (p) => set({ tariffPreset: p, tariff: cloneTariff(TARIFF_PRESETS[p].tariff) }),
      setTariffPrice: (season, band, usd) =>
        set((s) => {
          const tariff = cloneTariff(s.tariff);
          tariff.prices[season][band] = usd;
          return { tariff, tariffPreset: null };
        }),
      setTariffHour: (day, hour, band) =>
        set((s) => {
          const tariff = cloneTariff(s.tariff);
          tariff.schedule[day][hour] = band;
          return { tariff, tariffPreset: null };
        }),
      setHighSeasonMonths: (m) =>
        set((s) => ({
          tariff: { ...cloneTariff(s.tariff), highSeasonMonths: Math.min(12, Math.max(0, Math.round(m))) },
          tariffPreset: null,
        })),
      setOperation: (patch) => set((s) => ({ operation: { ...s.operation, ...patch } })),
      setFinance: (patch) => set((s) => ({ finance: { ...s.finance, ...patch } })),
      resetEconomics: (part) =>
        set(
          part === 'tariff'
            ? { tariffPreset: 'southAfrica', tariff: cloneTariff(TARIFF_PRESETS.southAfrica.tariff) }
            : part === 'operation'
              ? { operation: { ...DEFAULT_OPERATION } }
              : { finance: { ...DEFAULT_FINANCE } },
        ),
      markDashboardSeen: () => set((s) => (s.seenDashboard ? s : { seenDashboard: true })),
      setTourStep: (tourStep) => set({ tourStep }),
      endTour: () => set({ tourStep: null, dashTourDone: true }),
    }),
    {
      name: 'shaftline.pumpStorage.v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        nodes: s.nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
        edges: s.edges.map(({ id, type, source, target, sourceHandle, targetHandle, data }) => ({
          id,
          type,
          source,
          target,
          sourceHandle,
          targetHandle,
          data,
        })),
        guideMode: s.guideMode,
        step: s.step,
        played: s.played,
        discovered: s.discovered,
        currency: s.currency,
        zarPerUsd: s.zarPerUsd,
        usableFraction: s.usableFraction,
        theme: s.theme,
        layers: s.layers,
        baseline: s.baseline,
        templateId: s.templateId,
        mode: s.mode,
        costPreset: s.costPreset,
        rateOverrides: s.rateOverrides,
        termOverrides: s.termOverrides,
        tariffPreset: s.tariffPreset,
        tariff: s.tariff,
        operation: s.operation,
        finance: s.finance,
        seenDashboard: s.seenDashboard,
        dashTourDone: s.dashTourDone,
        stash: s.stash
          ? {
              nodes: s.stash.nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
              edges: s.stash.edges.map(({ id, type, source, target, data }) => ({
                id,
                type,
                source,
                target,
                data,
              })),
              templateId: s.stash.templateId,
            }
          : null,
      }),
    },
  ),
);
