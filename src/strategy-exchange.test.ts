import { describe, expect, it, vi } from 'vitest';
import { clone, type Project } from './model';
import { asVisual } from './visual';
import { TEMPLATES } from './templates';
import { agentPrompt } from './strategy-iteration';
import { checkedRound, trialPair } from './strategy-trial';
import { exampleStrategy, parseCandidate, projectKey, roundReport, strategyFile, taskProject } from './strategy-exchange';
import { simulate } from './strategy-runtime';

const project = TEMPLATES[3];
const signal = new AbortController().signal;
const sample = exampleStrategy;

describe('local strategy handoff', () => {
  it('keeps game inputs and actual script source separate from artwork and visual runtime', () => {
    const visual = asVisual(clone(TEMPLATES[0]));
    visual.board.drawing = { private: 'private-art' } as never;
    visual.pieceTypes[0].costume = { private: 'private-photo' } as never;
    const snapshot = taskProject(visual);
    expect(snapshot.rules.code).toBe('');
    expect(snapshot.rules.visual).toEqual(visual.rules.visual);
    expect(snapshot.pieces).toEqual(visual.pieces);
    const prompt = agentPrompt(visual, '保留主动权', []);
    expect(prompt).toMatch(/保留主动权/);
    expect(prompt).toMatch(/LandingCondition|Condition 为/);
    expect(JSON.stringify(snapshot) + prompt).not.toMatch(/private-art|private-photo|function visualGame/);
    expect(taskProject(TEMPLATES[4]).rules.code).toBe(TEMPLATES[4].rules.code);
    expect(visual.rules.code).toMatch(/function visualGame/);
  });

  it('matches exported strategies across serialization and rejects changed rules, opening or opponent', async () => {
    const raw = JSON.stringify(strategyFile(await projectKey(project), sample));
    await expect(parseCandidate(JSON.parse(JSON.stringify(taskProject(project))), raw)).resolves.toEqual(sample);
    for (const patch of [
      { id: 'another' }, { botStrategy: sample }, { rules: { ...project.rules, firstTurn: 'black' } },
      { pieces: [{ id: 'new', type: 'stone', col: 0, row: 0, side: 'black' }] },
    ]) await expect(parseCandidate({ ...project, ...patch } as Project, raw)).rejects.toThrow('已变化');
  });

  it('accepts fenced JSON, drops unrelated fields, bounds inputs and validates references', async () => {
    const json = JSON.stringify({ ...sample, code: 'never run', apiKey: 'discard' });
    await expect(parseCandidate(project, '```json\n' + json + '\n```')).resolves.toEqual(sample);
    await expect(parseCandidate(project, '无'.repeat(22000))).rejects.toThrow('64 KB');
    await expect(parseCandidate(project, 'not-json')).rejects.toThrow('有效');
    await expect(parseCandidate(project, '{"format":"different","strategy":{}}')).rejects.toThrow('无法识别');
    await expect(parseCandidate(project, JSON.stringify({ ...sample,
      terms: [{ feature: 'value', type: 'missing', weight: 2 }] }))).rejects.toThrow('引用');
  });

  it('uses the actual opening turn, verifies both games and ignores imported claims', async () => {
    const opening = clone(project);
    opening.rules.firstTurn = 'black';
    const round = await simulate(opening, sample, 1, vi.fn());
    expect(round.games.map(g => g.side)).toEqual(['black', 'white']);
    expect(checkedRound(opening, round)).toEqual(round);
    expect(() => checkedRound(opening, { ...round, games: round.games.slice(1) })).toThrow('完整');
    expect(() => checkedRound(opening, { ...round, games: [...round.games].reverse() })).toThrow('无效');
    const report = roundReport(await projectKey(opening), opening, round);
    const edited = JSON.stringify({ ...report, games: ['forged'], outcomes: ['胜', '胜'] });
    await expect(parseCandidate(opening, edited)).resolves.toEqual(sample);
    expect(agentPrompt(opening, '', [round])).toContain(round.games[0].moves[0]);
  });

  it('runs visual games with bundled hooks even when a file also supplies code', async () => {
    const visual = asVisual(clone(TEMPLATES[4]));
    visual.rules.code = 'throw new Error("untrusted source")';
    visual.pieces[0].row = 1;
    visual.pieces[0].col = 4;
    const browser = vi.fn();
    const round = await simulate(visual, sample, 1, browser);
    expect(round.games).toHaveLength(2);
    expect(browser).not.toHaveBeenCalled();
  });

  it('routes all hand-written code to the browser and discards partial trials on cancellation', async () => {
    const script = clone(TEMPLATES[4]);
    script.rules.code = 'throw new Error("must not execute here")';
    const isolated = vi.fn(async () => { throw new Error('requires browser'); });
    await expect(simulate(script, sample, 1, isolated)).rejects.toThrow('requires browser');
    expect(isolated).toHaveBeenCalledTimes(1);
    const ctrl = new AbortController();
    const job = vi.fn(async () => {
      ctrl.abort();
      return { side: 'white', winner: null, moves: ['W a1'] };
    });
    await expect(trialPair(project, sample, 1, job, ctrl.signal)).rejects.toHaveProperty('name', 'AbortError');
    expect(job).toHaveBeenCalledTimes(1);
    await expect(trialPair(project, sample, 1, job, signal)).rejects.toThrow('无效');
  });
});
