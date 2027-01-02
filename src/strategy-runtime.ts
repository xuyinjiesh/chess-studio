// Standalone module bundled into an exported task. Never evaluate project source
// in Node. Scripts are sent as data to the same browser sandbox as the editor.
import { createBoardTopology } from './board-geometry';
import { builtinAdapter } from './bot-builtin';
import { customAdapter, customWorkerSource } from './bot-custom';
import { searchGame } from './bot-search';
import { withStrategy, type BotStrategy } from './bot-strategy';
import { runBotTask, type BotTask } from './bot-task';
import type { Project } from './model';
import { runSandbox } from './sandbox';
import { trialPair, trialTimeout } from './strategy-trial';
import visualGame from './visual-runtime.js';

export { bestRound, checkedRound, MAX_ROUNDS, outcome } from './strategy-trial';
export { projectKey, parseCandidate, roundReport, strategyFile, taskProject } from './strategy-exchange';

export function sandboxBootstrap() {
  return 'globalThis.runTrial = job => (' + runSandbox.toString() + ')(' +
    JSON.stringify(customWorkerSource()) + ', job, ' + trialTimeout + ');';
}

export function simulate(project: Project, strategy: BotStrategy, number: number,
  inBrowser: (job: BotTask) => Promise<unknown>) {
  return trialPair(project, strategy, number, async job => {
    const topology = createBoardTopology(project.board);
    if (project.rules.engine === 'custom') {
      if (!project.rules.visual) return inBrowser(job);
      // Always use the bundled visual runtime, ignoring any supplied source.
      const adapter = customAdapter(project, topology, {
        onMove: (state, move, p) => visualGame(p, state, topology).play(move),
        getLegalMoves: (state, p) => visualGame(p, state, topology).moves(),
        evaluate: (state, side, p) => visualGame(p, state, topology).evaluate(side),
      });
      return runBotTask(adapter, topology, job, withStrategy, searchGame);
    }
    return runBotTask(builtinAdapter(project), topology, job, withStrategy, searchGame);
  }, new AbortController().signal);
}
