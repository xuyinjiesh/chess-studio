import { useMemo, useRef, useState } from 'react';
import { Copy, Download, FileUp, Play } from 'lucide-react';
import { activeStrategy } from './bot-strategy';
import { downloadJson } from './gallery-client';
import type { Project } from './model';
import { exampleStrategy, MAX_STRATEGY_BYTES, projectKey, roundReport, strategyFile } from './strategy-exchange';
import { agentPrompt } from './strategy-iteration';
import type { StrategyRound } from './strategy-trial';

type InputProps = { busy: boolean; onFile: (file: File) => void };
function ImportStrategy({ busy, onFile, task }: InputProps & { task?: boolean }) {
  const chooser = useRef<HTMLInputElement>(null);
  return <>
    <input type="file" ref={chooser} hidden accept=".json,application/json" aria-label="选择策略文件" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) onFile(file);
    }}/>
    <button className={task ? 'button full' : 'text-button'} disabled={busy} onClick={() => chooser.current?.click()}>
      <FileUp size={14}/>{task ? '导入策略并试对弈' : '导入 JSON'}
    </button>
  </>;
}

export function TaskPackage({ project, busy, valid, exportTask, onFile }: InputProps & {
  project: Project; valid: boolean; exportTask: () => void;
}) {
  const script = project.rules.engine === 'custom' && !project.rules.visual;
  return <section className="strategy-tools" aria-label="AI 任务包">
    <p>把规则、初始布局和目标交给本地 Agent。任务包不含模型配置或本地图片。</p>
    <button className="button primary full" disabled={busy || !valid} onClick={exportTask}><Download size={15}/>导出 AI 任务包</button>
    <ol className="strategy-steps">
      <li>解压 ZIP，用 Codex 等 Agent 打开文件夹。</li>
      <li>发送「按 AGENTS.md 完成策略迭代」。</li>
      <li>导入 <code>results/best-strategy.json</code>，在网页复测后应用。</li>
    </ol>
    <p>模拟器需要 Node.js 22+。{script && '此项目含脚本源码，离线模拟还需要 playwright-core 和 Chrome 或 Edge。也可直接使用 Agent 工作区。'}</p>
    <ImportStrategy busy={busy} onFile={onFile} task/>
  </section>;
}

export function AgentWorkspace({ project, goal, history, round, busy, onFile, text, change, run }: InputProps & {
  project: Project; goal: string; history: StrategyRound[]; round?: StrategyRound;
  text: string; change: (value: string) => void; run: () => void;
}) {
  const prompt = useMemo(() => agentPrompt(project, goal.trim(), history), [project, goal, history]);
  const details = useRef<HTMLDetailsElement>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<{ prompt: string; message: string }>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied({ prompt, message: '任务已复制，交给 Agent 生成策略 JSON。' });
    } catch {
      if (details.current) details.current.open = true;
      source.current?.select();
      setCopied({ prompt, message: '无法自动复制，请手动复制已选中的任务。' });
    }
  }
  return <section className="strategy-tools" aria-label="Agent 工作区">
    <p>支持浏览器操作的 Agent 可直接读写。也可复制任务，再粘贴策略。每次模拟后任务会附上最新棋谱。</p>
    <div className="strategy-line">
      <button className="button" disabled={busy} onClick={() => void copy()}><Copy size={14}/>复制任务</button>
      <ImportStrategy busy={busy} onFile={onFile}/>
    </div>
    {copied?.prompt === prompt && <p role="status">{copied.message}</p>}
    <details className="strategy-source" ref={details}>
      <summary>读取完整规则与任务</summary>
      <textarea ref={source} aria-label="规则与任务" value={prompt} readOnly rows={8} spellCheck={false}/>
    </details>
    <div className="strategy-line">
      <label htmlFor="agent-candidate">候选策略 JSON</label>
      <button className="text-button" disabled={busy}
        onClick={() => change(JSON.stringify(round?.strategy ?? activeStrategy(project) ?? exampleStrategy, null, 2))}>
        {round ? '填入第 ' + round.number + ' 轮' : activeStrategy(project) ? '填入当前策略' : '填入示例'}
      </button>
    </div>
    <textarea id="agent-candidate" value={text} disabled={busy} onChange={e => change(e.target.value)} rows={5}
      maxLength={MAX_STRATEGY_BYTES} placeholder="在这里写入或粘贴策略 JSON…" spellCheck={false}/>
    <button className="button primary full" disabled={busy || !text.trim()} onClick={run}><Play size={14}/>执行模拟对局</button>
  </section>;
}

export function ResultFiles({ project, round }: { project: Project; round: StrategyRound }) {
  const [error, setError] = useState('');
  async function download(report: boolean) {
    try {
      const key = await projectKey(project);
      const value = report ? roundReport(key, project, round) : strategyFile(key, round.strategy);
      downloadJson(value, (report ? 'trial-' : 'strategy-') + round.number + '.json');
      setError('');
    } catch (e) { setError((e as Error).message); }
  }
  return <>
    <details className="strategy-source">
      <summary>查看本轮棋谱</summary>
      <textarea readOnly aria-label="本轮棋谱" value={JSON.stringify(round, null, 2)} rows={6} spellCheck={false}/>
    </details>
    <div className="strategy-line">
      <button className="text-button" onClick={() => void download(true)}><Download size={14}/>导出对局报告</button>
      <button className="text-button" onClick={() => void download(false)}><Download size={14}/>导出策略</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </>;
}
