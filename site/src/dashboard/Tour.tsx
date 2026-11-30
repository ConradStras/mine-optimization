import { useEffect } from 'react';
import { X } from '../components/Icons';
import { Term } from '../learn/Term';
import { TERM_BY_ID } from '../learn/terms';
import { useStore } from '../state/store';
import { TOUR, type TourContext } from './tourSteps';

const ALL_TERMS = [...new Set(TOUR.flatMap((s) => s.terms))];

export function Tour({ ctx }: { ctx: TourContext }) {
  const step = useStore((s) => s.tourStep);
  const setStep = useStore((s) => s.setTourStep);
  const endTour = useStore((s) => s.endTour);
  const discover = useStore((s) => s.discover);
  const discovered = useStore((s) => s.discovered);
  const current = step !== null ? TOUR[step] : undefined;

  // Point at the step's part of the page, and count its terms as met.
  useEffect(() => {
    if (!current) return;
    for (const t of current.terms) discover(t);
    const el = document.getElementById(current.target);
    if (!el) return;
    const drawer = el.querySelector('details');
    if (drawer) drawer.open = true;
    el.classList.add('is-tour');
    el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    return () => el.classList.remove('is-tour');
  }, [current, discover]);

  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select');
      if (e.key === 'Escape') endTour();
      else if (!typing && e.key === 'ArrowRight' && step < TOUR.length - 1) setStep(step + 1);
      else if (!typing && e.key === 'ArrowLeft' && step > 0) setStep(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, setStep, endTour]);

  if (!current || step === null) return null;
  const met = ALL_TERMS.filter((t) => discovered.includes(t)).length;
  const last = step === TOUR.length - 1;
  return (
    <aside className="tour" role="dialog" aria-label={`Dashboard guide: ${current.title}`} data-testid="tour">
      <header className="tour__head">
        <span className="tour__kicker">
          Guide · {step + 1} of {TOUR.length}
        </span>
        <button className="icon-btn icon-btn--sm" aria-label="Close the guide" onClick={endTour}>
          <X size={14} />
        </button>
      </header>
      <div className="tour__track" aria-hidden="true">
        {TOUR.map((s, i) => (
          <button
            key={s.id}
            tabIndex={-1}
            className={i < step ? 'is-done' : i === step ? 'is-now' : ''}
            onClick={() => setStep(i)}
            title={s.title}
          />
        ))}
      </div>
      <h3>{current.title}</h3>
      <div className="tour__body">{current.body(ctx)}</div>
      {current.tryThis && (
        <p className="tour__try">
          <span>Try it</span>
          {current.tryThis}
        </p>
      )}
      <div className="tour__terms">
        <span>New words</span>
        {current.terms.map((t) => (
          <Term key={t} id={t}>
            {TERM_BY_ID[t]?.name.replace(/\s*\(.*\)$/, '')}
          </Term>
        ))}
      </div>
      <footer className="tour__foot">
        <span className="tour__met" title="Terms you have opened or met in the guide">
          {met}/{ALL_TERMS.length} terms met
        </span>
        {step > 0 && (
          <button className="btn btn--ghost btn--sm" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button
          className="btn btn--primary btn--sm"
          onClick={() => (last ? endTour() : setStep(step + 1))}
          data-testid="tour-next"
        >
          {last ? 'Finish' : 'Next'}
        </button>
      </footer>
    </aside>
  );
}
