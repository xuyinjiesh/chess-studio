import { builtinAdapter } from './bot-builtin';
import { searchGame } from './bot-search';
import { runBotTask, type BotTask } from './bot-task';
import { withStrategy } from './bot-strategy';
import { createBoardTopology } from './board-geometry';

self.onmessage = async (event: MessageEvent<BotTask>) => {
  try {
    const { project } = event.data;
    if (project.rules.engine === 'custom') throw new Error('自定义规则必须在隔离沙箱中运行。');
    self.postMessage({ result: await runBotTask(builtinAdapter(project), createBoardTopology(project.board), event.data, withStrategy, searchGame) });
  } catch (error) { self.postMessage({ error: String((error as Error).message || error) }); }
};
