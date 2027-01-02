import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBoardTopology } from './board-geometry';
import { builtinAdapter } from './bot-builtin';
import { customAdapter } from './bot-custom';
import { searchGame } from './bot-search';
import { activeStrategy, validateStrategy, withStrategy, type BotStrategy } from './bot-strategy';
import { runBotTask, validateTrial, type TrialResult } from './bot-task';
import { initialState } from './engine';
import { validateRelease } from './gallery-format';
import { clone, validateProject } from './model';
import { designStrategy, iterateStrategy } from './strategy-iteration';
import { bestRound, outcome } from './strategy-trial';
import { TEMPLATES } from './templates';
import { asVisual } from './visual';

const strategy: BotStrategy = { name: '抢边', summary: '尽量走边线', terms: [{ feature: 'edge', weight: 500 }] };
const settings = { endpoint: 'https://model.invalid/v1', key: 'private-secret', model: 'mock' };
const signal = new AbortController().signal;
const limits = { timeMs: 2000, maxDepth: 1, maxNodes: 500 };
const trial = { candidate: strategy, side: 'white' as const, maxPlies: 12 };
function respond(data: unknown) {
  const mock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(data) } }] })));
  vi.stubGlobal('fetch', mock);
  return mock;
}
afterEach(() => vi.unstubAllGlobals());

describe('portable strategy profile', () => {
  it('keeps profiles across export and gallery release validation without admitting executable fields', () => {
    const project = validateProject({ ...TEMPLATES[3], botStrategy: { ...strategy, code: 'bad', key: 'private' } });
    expect(project.botStrategy).toEqual(strategy);
    expect(validateProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
    const release = validateRelease({ format: 'qijing-gallery-release', version: 1, project,
      entry: { id: 'local', revision: 1, title: project.name, summary: '示例', author: '测试', tags: [], publishedAt: '2026-12-30', instructions: '连线获胜' } });
    expect(activeStrategy(release.project)).toEqual(strategy);
    expect(validateProject(TEMPLATES[3])).not.toHaveProperty('botStrategy');
  });
  it('rejects invalid and duplicate weights and deactivates obsolete references', () => {
    for (const term of [{ feature: 'bad', weight: 1 }, { feature: 'region', weight: 1 }, { feature: 'tempo', type: 'p', weight: 1 },
      ...[NaN, Infinity, -2001, 0, 1.25, '2'].map(weight => ({ feature: 'value', weight }))])
      expect(() => validateStrategy({ ...strategy, terms: [term] })).toThrow();
    expect(() => validateStrategy({ ...strategy, terms: [...strategy.terms, ...strategy.terms] })).toThrow();
    const profile = validateStrategy({ ...strategy, terms: [{ feature: 'value', type: 'p', weight: 40 }] });
    expect(activeStrategy({ ...TEMPLATES[0], botStrategy: profile })).toEqual(profile);
    expect(activeStrategy({ ...TEMPLATES[3], botStrategy: profile })).toBeUndefined();
  });
  it('uses a different evaluation in search without changing legal moves, rules, or immediate victories', async () => {
    const project = clone(TEMPLATES[3]), state = initialState(project);
    const topology = createBoardTopology(project.board), base = builtinAdapter(project);
    const adjusted = withStrategy(base, project, topology, strategy);
    expect(withStrategy(base, project, topology)).toBe(base);
    expect(adjusted.moves).toBe(base.moves);
    expect((await searchGame(base, state, limits)).move?.to).toEqual({ row: 1, col: 1 });
    const turn = await runBotTask(base, topology, { project, state, limits, baseline: strategy }, withStrategy, searchGame);
    expect(turn).toMatchObject({ move: { to: { row: 0, col: 0 } } });
    for (const [row, col] of [[0,0], [0,1], [2,2], [2,1]]) {
      Object.assign(state, await base.play(state, { to: { row, col } }));
    }
    expect((await searchGame(adjusted, state, limits)).move?.to).toEqual({ row: 1, col: 1 });
    expect(project).toEqual(TEMPLATES[3]);
  });
  it('scores actual hex neighbors, regional control, finite reserves and extra turns symmetrically', async () => {
    const project = asVisual(clone(TEMPLATES[4]));
    project.board.pattern = 'hex';
    project.pieces = [{ id: 'a', side: 'white', type: 'token', row: 1, col: 1 }, { id: 'b', side: 'white', type: 'token', row: 2, col: 2 }];
    project.regions = [{ id: 'r', name: '得分区', tag: '', color: '#ffffff', cells: [{ row: 1, col: 1 }] }];
    project.rules.visual!.hands.white.token = 2;
    const topology = createBoardTopology(project.board), base = customAdapter(project, topology);
    const next = withStrategy(base, project, topology, { ...strategy, terms: [
      { feature: 'region', weight: 100, region: 'r' }, { feature: 'tempo', weight: 3 },
      { feature: 'reserve', weight: 12 }, { feature: 'support', weight: 5 }, { feature: 'line', weight: 7 },
    ] });
    const state = initialState(project);
    const bonus = async (side: 'white' | 'black') => await next.evaluate(state, side) - await base.evaluate(state, side);
    expect(await bonus('white')).toBe(144);
    expect(await bonus('black')).toBe(-144);
    state.turn = 'black';
    expect(await bonus('white')).toBe(138);
  });
});

describe('paired local trials and model iteration', () => {
  it('records only actual winners and rejects malformed sandbox reports', async () => {
    const project = TEMPLATES[3], state = initialState(project);
    const job = { project, state, limits, trial: { ...trial, maxPlies: 1 } };
    const raw = await runBotTask(builtinAdapter(project), createBoardTopology(project.board), job, withStrategy, searchGame);
    const game = validateTrial(raw, job.trial);
    expect(outcome(game)).toBe('未决');
    expect(game.moves).toHaveLength(1);
    expect(state.history).toHaveLength(0);
    for (const invalid of [{ side: 'black' }, { winner: 'unknown' }, { moves: ['<script>'] }, { moves: [] }])
      expect(() => validateTrial({ ...game, ...invalid }, job.trial)).toThrow();
  });
  it('retains the best result and includes real prior moves, never credentials, artwork or visual runtime', async () => {
    const project = asVisual(clone(TEMPLATES[0]));
    project.board.drawing = { private: 'private-art' } as never;
    project.pieceTypes[0].costume = { private: 'private-art' } as never;
    const game: TrialResult = { side: 'white', winner: 'white', moves: ['W a1-b1'] };
    const first = { number: 1, games: [game], strategy }, second = { number: 2, games: [{ ...game, winner: 'black' as const }], strategy };
    expect(bestRound([first, second])).toBe(first);
    const mock = respond(strategy);
    expect(await designStrategy(project, '更主动', [first, second], settings, signal)).toEqual(strategy);
    const body = mock.mock.calls[0][1].body;
    expect(body).not.toMatch(/private-art|private-secret|function visualGame/);
    const data = JSON.parse(JSON.parse(body).messages[1].content);
    expect(data).toMatchObject({ previous: second, best: first, goal: '更主动' });
  });
  it('does not spend more requests on aborted, invalid or already finished designs', async () => {
    const mock = respond({ ...strategy, terms: [{ feature: 'value', weight: 5, type: 'absent' }] });
    const options = { project: TEMPLATES[3], signal, settings, goal: '', count: 2, rounds: [], progress: vi.fn(), complete: vi.fn() };
    const ctrl = new AbortController(); ctrl.abort();
    await expect(iterateStrategy({ ...options, signal: ctrl.signal })).rejects.toHaveProperty('name', 'AbortError');
    for (const count of [0, 1.5, 100]) await expect(iterateStrategy({ ...options, count })).rejects.toThrow();
    const terminal = asVisual(clone(TEMPLATES[4])); terminal.pieces = [];
    await expect(iterateStrategy({ ...options, project: terminal })).rejects.toThrow('已结束');
    expect(mock).not.toHaveBeenCalled();
    await expect(iterateStrategy(options)).rejects.toThrow('引用');
    expect(mock).toHaveBeenCalledTimes(1);
    expect(options.complete).not.toHaveBeenCalled();
  });
});
