import { RotateCcw } from 'lucide-react';
import { Button, Segmented } from './kit';
import { useFilters, WINDOWS, type UiFilters } from './filters';

/** Filters that change the opponent's sample. League baselines always use the full window. */
export function FilterBar({ showGameNumber = true }: { showGameNumber?: boolean }) {
  const f = useFilters();
  return (
    <div className="no-print flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <Segmented label="Time window" value={f.ui.window} onChange={(v) => f.set({ window: v })} options={WINDOWS.map((w) => ({ value: w.value, label: w.label }))} />
      <Segmented<UiFilters['side']> label="Side" value={f.ui.side} onChange={(v) => f.set({ side: v })} options={[{ value: 'any', label: 'Both sides' }, { value: 'blue', label: 'Blue' }, { value: 'red', label: 'Red' }]} />
      <Segmented<UiFilters['fp']> label="Pick order" value={f.ui.fp} onChange={(v) => f.set({ fp: v })} options={[{ value: 'any', label: 'Any pick' }, { value: 'fp', label: 'First pick' }, { value: 'sp', label: 'Second pick' }]} />
      {showGameNumber && (
        <Segmented label="Game in series" value={f.ui.g || 'all'} onChange={(v) => f.set({ g: v === 'all' ? '' : v })} options={[{ value: 'all', label: 'All games' }, { value: '1', label: 'G1' }, { value: '2', label: 'G2' }, { value: '3', label: 'G3' }, { value: '4,5', label: 'G4–5' }]} />
      )}
      {f.active > 0 && <Button size="sm" variant="ghost" onClick={f.reset}><RotateCcw size={13} />Reset filters</Button>}
    </div>
  );
}
