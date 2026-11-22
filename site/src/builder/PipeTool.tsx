/** The pipe tool: click parts in turn to lay pipes, with a live preview line and quick actions. */
import { NodeToolbar, Position, useReactFlow, useViewport } from '@xyflow/react';
import { useEffect, useState, type RefObject } from 'react';
import { isHydraulic, isMachine, type NodeData } from '../engine';
import { PipeIcon, Wand } from '../components/Icons';
import { CATALOGUE } from '../model/catalogue';
import { useStore, type ComponentNode } from '../state/store';
import { needsPiping } from './geometry';

const nameOf = (n: ComponentNode | undefined) => (n ? CATALOGUE[(n.data as NodeData).kind].name : '');

/** Dashed line from the part the next pipe starts at to the cursor. */
export function PipeRubberBand({ wrapper }: { wrapper: RefObject<HTMLDivElement | null> }) {
  const from = useStore((s) => (s.pipeTool.on ? s.pipeTool.from : null));
  const node = useStore((s) => s.nodes.find((n) => n.id === from));
  const { flowToScreenPosition } = useReactFlow();
  useViewport(); // re-draw on pan and zoom
  const [cursor, setCursor] = useState<{ x: number; y: number; left: number; top: number } | null>(null);

  useEffect(() => {
    const el = wrapper.current;
    if (!el || !from) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      setCursor({ x: e.clientX - r.left, y: e.clientY - r.top, left: r.left, top: r.top });
    };
    el.addEventListener('pointermove', move);
    return () => el.removeEventListener('pointermove', move);
  }, [from, wrapper]);

  if (!node || !cursor) return null;
  const p = flowToScreenPosition(node.position);
  const a = { x: p.x - cursor.left, y: p.y - cursor.top };
  // Orthogonal preview, like the pipes it will become: down (or up) first, then across.
  const d = `M${a.x},${a.y} L${a.x},${cursor.y} L${cursor.x},${cursor.y}`;
  return (
    <svg className="pipe-band" aria-hidden="true">
      <path d={d} className="pipe-band__casing" />
      <path d={d} className="pipe-band__bore" />
      <circle cx={a.x} cy={a.y} r={7} className="pipe-band__start" />
      <circle cx={cursor.x} cy={cursor.y} r={5} className="pipe-band__end" />
    </svg>
  );
}

/** Instructions and actions while the pipe tool is on. */
export function PipeBanner() {
  const tool = useStore((s) => s.pipeTool);
  const from = useStore((s) => s.nodes.find((n) => n.id === s.pipeTool.from));
  const hasMachine = useStore((s) => s.nodes.some((n) => isMachine((n.data as NodeData).kind)));
  const setPipeTool = useStore((s) => s.setPipeTool);
  const autoPipe = useStore((s) => s.autoPipe);
  if (!tool.on) return null;
  return (
    <div className="pipe-banner" role="status" data-testid="pipe-banner">
      <span className="pipe-banner__icon">
        <PipeIcon size={16} />
      </span>
      <div className="pipe-banner__text">
        <b>{from ? `From ${nameOf(from)}` : 'Pipe tool'}</b>
        <span>
          {from
            ? 'Click the next part along the route. Keep clicking to chain pipes; click empty ground to start a new run.'
            : 'Click the part where the water starts, then each part along the route.'}
        </span>
      </div>
      {hasMachine && (
        <button className="btn btn--ghost btn--sm" onClick={() => autoPipe()}>
          <Wand size={14} /> Auto-pipe
        </button>
      )}
      <button className="btn btn--primary btn--sm" onClick={() => setPipeTool(false)}>
        Done <kbd>Esc</kbd>
      </button>
    </div>
  );
}

/** Floating actions above a selected part: start a pipe here, or pipe a machine in automatically. */
export function NodeActions({ id, selected }: { id: string; selected: boolean }) {
  const pipeOn = useStore((s) => s.pipeTool.on);
  const playing = useStore((s) => s.playing);
  const kind = useStore((s) => (s.nodes.find((n) => n.id === id)?.data as NodeData | undefined)?.kind);
  const unpiped = useStore((s) => needsPiping(id, s.nodes, s.edges));
  const hasReservoirs = useStore(
    (s) =>
      s.nodes.some((n) => n.data.kind === 'upperReservoir') &&
      s.nodes.some((n) => n.data.kind === 'lowerReservoir'),
  );
  const setPipeTool = useStore((s) => s.setPipeTool);
  const autoPipe = useStore((s) => s.autoPipe);
  if (!kind || !isHydraulic(kind)) return null;
  return (
    <NodeToolbar isVisible={selected && !pipeOn && !playing} position={Position.Top} offset={14}>
      <div className="node-actions">
        <button className="node-actions__btn" onClick={() => setPipeTool(true, id)}>
          <PipeIcon size={14} /> Pipe from here
        </button>
        {unpiped && hasReservoirs && (
          <button className="node-actions__btn is-accent" onClick={() => autoPipe(id)}>
            <Wand size={14} /> Pipe to reservoirs
          </button>
        )}
      </div>
    </NodeToolbar>
  );
}
