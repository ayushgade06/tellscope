import { describe, expect, it } from 'vitest';
import { applyAction, burned, current, decodeState, encodeState, finishGame, gameNumber, newSeries, nextSlot, picksOf, RuleError, seriesOver, TOURNAMENT_ORDER, undo, unavailable, wins, type SeriesState } from '../../src/engine/rules';
import { rng } from '../../src/engine/stats';

const champs = Array.from({ length: 170 }, (_, i) => `c${i}`);

function draftGame(st: SeriesState, start: number): SeriesState {
  let k = start;
  while (nextSlot(st)) {
    while (unavailable(st).has(champs[k])) k++;
    st = applyAction(st, champs[k++]);
  }
  return st;
}

describe('rules engine', () => {
  it('order is 6 bans, 6 picks, 4 bans, 4 picks with the right teams', () => {
    expect(TOURNAMENT_ORDER.map((s) => s.kind[0] + s.who).join(' ')).toBe('bF bS bF bS bF bS pF pS pS pF pF pS bS bF bS bF pS pF pF pS');
  });

  it('First Selection: red side can hold first pick', () => {
    const st = newSeries(5, 'C9', 'LYON', { blueTeam: 'C9', firstPickTeam: 'LYON' });
    expect(current(st).redTeam).toBe('LYON');
    expect(nextSlot(st)).toMatchObject({ kind: 'ban', teamId: 'LYON' });
    let s = st;
    for (let i = 0; i < 6; i++) s = applyAction(s, `ban${i}`);
    expect(nextSlot(s)).toMatchObject({ kind: 'pick', teamId: 'LYON' });
  });

  it('simulates a full Bo5 under hard Fearless with burns carried forward', () => {
    let st = newSeries(5, 'C9', 'LYON', { blueTeam: 'C9', firstPickTeam: 'C9' });
    st = draftGame(st, 0);
    const g1Picks = [...picksOf(current(st), 'C9'), ...picksOf(current(st), 'LYON')];
    expect(g1Picks).toHaveLength(10);
    st = finishGame(st, 'C9');
    expect(gameNumber(st)).toBe(2);
    expect(current(st).blueTeam).toBe('LYON'); // loser gets the choice by default
    for (const c of g1Picks) expect(burned(st).get(c)).toBe(1);
    expect(() => applyAction(st, g1Picks[0])).toThrow(RuleError);
    st = draftGame(st, 0); st = finishGame(st, 'LYON');
    st = draftGame(st, 0); st = finishGame(st, 'C9');
    st = draftGame(st, 0); st = finishGame(st, 'LYON');
    st = draftGame(st, 0);
    expect(gameNumber(st)).toBe(5);
    expect(burned(st).size).toBe(40);
    st = finishGame(st, 'C9');
    expect(seriesOver(st)).toBe(true);
    expect(wins(st)).toEqual({ C9: 3, LYON: 2 });
  });

  it('rejects illegal actions', () => {
    let st = newSeries(3, 'A', 'B', { blueTeam: 'A', firstPickTeam: 'A' });
    st = applyAction(st, 'x');
    expect(() => applyAction(st, 'x')).toThrow(RuleError); // already banned this game
    st = applyAction(st, null); // skipped ban is allowed
    for (let i = 0; i < 4; i++) st = applyAction(st, `b${i}`);
    expect(() => applyAction(st, null)).toThrow(RuleError); // picks cannot be skipped
    expect(() => finishGame(st, 'A')).toThrow(RuleError); // draft not complete
    expect(() => newSeries(3, 'A', 'B', { blueTeam: 'Z', firstPickTeam: 'A' })).toThrow(RuleError);
  });

  it('Fearless off allows repeats across games', () => {
    let st = newSeries(3, 'A', 'B', { blueTeam: 'A', firstPickTeam: 'A' }, 'off');
    st = draftGame(st, 0);
    const p = picksOf(current(st), 'A')[0];
    st = finishGame(st, 'A');
    expect(unavailable(st).has(p)).toBe(false);
  });

  it('undo steps back through actions and finished games', () => {
    let st = newSeries(3, 'A', 'B', { blueTeam: 'A', firstPickTeam: 'A' });
    st = draftGame(st, 0);
    st = finishGame(st, 'A');
    st = undo(st);
    expect(gameNumber(st)).toBe(1);
    expect(current(st).winner).toBeNull();
    expect(current(st).actions).toHaveLength(20);
    st = undo(st);
    expect(current(st).actions).toHaveLength(19);
  });

  it('URL state round-trips and is re-validated', () => {
    let st = newSeries(5, 'A', 'B', { blueTeam: 'B', firstPickTeam: 'A' });
    st = draftGame(st, 3); st = finishGame(st, 'B', { blueTeam: 'A', firstPickTeam: 'B' });
    st = applyAction(st, 'zz');
    expect(decodeState(encodeState(st))).toEqual(st);
  });

  it('property: random legal sequences never repeat a pick within a Fearless series', () => {
    const r = rng(7);
    for (let trial = 0; trial < 25; trial++) {
      let st = newSeries(5, 'A', 'B', { blueTeam: 'A', firstPickTeam: r() < 0.5 ? 'A' : 'B' });
      while (!seriesOver(st)) {
        while (nextSlot(st)) {
          const free = champs.filter((c) => !unavailable(st).has(c));
          const slot = nextSlot(st)!;
          st = applyAction(st, slot.kind === 'ban' && r() < 0.1 ? null : free[Math.floor(r() * free.length)]);
        }
        st = finishGame(st, r() < 0.5 ? 'A' : 'B');
      }
      const all = st.games.flatMap((g) => [...picksOf(g, 'A'), ...picksOf(g, 'B')]);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
