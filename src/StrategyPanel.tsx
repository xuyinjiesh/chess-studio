import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, Settings2, Sparkles, Square } from 'lucide-react';
import type { AISettings } from './ai';
import { activeStrategy, featureNames, type BotStrategy } from './bot-strategy';
import type { Project } from './model';
import { executeBotTask } from './bot';
import { downloadBlob } from './gallery-client';
import { MAX_STRATEGY_BYTES, parseCandidate } from './strategy-exchange';
import { iterateStrategy } from './strategy-iteration';
import { bestRound, MAX_ROUNDS, outcome, trialPair, type StrategyRound } from './strategy-trial';
import { AgentWorkspace, ResultFiles, TaskPackage } from './StrategyWorkspace';
import './strategy.css';

function Weights({ project, strategy }: { project: Project; strategy: BotStrategy }) {
  return <details className="strategy-weights">
    <summary>评分参数 · {strategy.terms.length} 项</summary>
    {strategy.terms.map((term, i) => <div key={i}>
      <span>{[term.type && project.pieceTypes.find(t => t.id === term.type)?.name, featureNames[term.feature],
        term.region !== undefined && project.regions.find(r => r.id === term.region)?.name].filter(Boolean).join(' · ')}</span>
      <b>{term.weight > 0 ? '+' : ''}{term.weight}</b>
    </div>)}
    <p>分值叠加在原局面评分上，双方使用相同权重。</p>
  </details>;
}

const modes = { api: 'API 模式', task: 'AI 任务包', agent: 'Agent 工作区' };
type Mode = keyof typeof modes;

type Props = {
  project: Project; settings: AISettings; configure: () => void;
  disabled: boolean; visible: boolean; apply: (project: Project) => void;
};
export function StrategyPanel({ project, settings, configure, disabled, visible, apply }: Props) {
  const [mode, setMode] = useState<Mode>('api');
  const [candidate, setCandidate] = useState('');
  const [goal, setGoal] = useState('');
  const [roundInput, setRoundInput] = useState('2');
  const count = Number(roundInput);
  const validCount = /^\d+$/.test(roundInput) && count >= 1 && count <= MAX_ROUNDS;
  const [history, setHistory] = useState<StrategyRound[]>([]);
  const [selected, setSelected] = useState<number>();
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [stopped, setStopped] = useState(false);
  const active = useRef<AbortController | null>(null);
  const busy = !!progress;
  const current = activeStrategy(project);
  const round = history.find(r => r.number === selected) ?? bestRound(history);
  const configured = !!settings.model && !!settings.endpoint;
  useEffect(() => {
    active.current?.abort();
    active.current = null;
    setHistory([]); setSelected(undefined); setCandidate(''); setProgress(''); setError(''); setStopped(false);
  }, [project]);
  useEffect(() => {
    if (!visible || disabled) active.current?.abort();
    return () => active.current?.abort();
  }, [visible, disabled]);

  async function work(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (active.current || disabled || !visible) return;
    const controller = new AbortController();
    active.current = controller;
    setProgress(label); setError(''); setStopped(false);
    try {
      await action(controller.signal);
    } catch (e) {
      if (active.current !== controller) return;
      if (controller.signal.aborted) setStopped(true);
      else setError((e as Error).message);
    } finally {
      if (active.current === controller) { active.current = null; setProgress(''); }
    }
  }
  function complete(result: StrategyRound) {
    setHistory(old => [...old, result]);
    setSelected(mode === 'api' ? undefined : result.number);
  }
  function generate() {
    if (!validCount) return;
    if (!configured) return configure();
    void work('准备迭代…', signal => iterateStrategy({
      project, settings, goal: goal.trim(), rounds: history, count, signal, progress: setProgress, complete,
    }));
  }
  function exportTask() {
    void work('正在打包…', async signal => {
      const { taskArchive } = await import('./strategy-package');
      signal.throwIfAborted();
      const zip = await taskArchive(project, goal.trim(), count, history);
      signal.throwIfAborted();
      downloadBlob(zip, 'chess-studio-ai-task.zip');
    });
  }
  function loadCandidate(file?: File) {
    void work('正在校验策略…', async signal => {
      if (file && file.size > MAX_STRATEGY_BYTES) throw new Error('策略文件不能超过 64 KB。');
      const strategy = await parseCandidate(project, file ? await file.text() : candidate);
      signal.throwIfAborted();
      if (file && mode === 'agent') {
        setCandidate(JSON.stringify(strategy, null, 2));
        return;
      }
      const result = await trialPair(project, strategy, history.length + 1, executeBotTask, signal, setProgress);
      signal.throwIfAborted();
      complete(result);
    });
  }
  const locked = busy || disabled;
  return <section className="strategy-panel" aria-label="设计电脑策略">
    <label className="field-label">策略机制
      <select aria-label="策略机制" defaultValue="iterate" disabled={locked}>
        <option value="iterate">AI 自动生成与迭代</option>
        <option value="learn" disabled>自我对弈强化学习 · 待开放</option>
        <option value="llm" disabled>大语言模型逐步决策 · 待开放</option>
      </select>
    </label>
    <div className="strategy-line"><span>当前策略</span><strong>{current?.name || '原始局面评分'}</strong>
      {project.botStrategy && <button className="text-button" disabled={locked}
        onClick={() => apply({ ...project, botStrategy: undefined })}>恢复默认</button>}
    </div>
    {current && <><p>{current.summary}</p><Weights project={project} strategy={current}/></>}
    {!current && project.botStrategy && <p>策略引用的棋子、区域或手牌已失效，暂用原始评分。请重新生成。</p>}
    {disabled ? <p>返回编辑模式后可调整电脑策略。</p> : <>
      <div className="strategy-modes" role="group" aria-label="策略协作方式">
        {(Object.keys(modes) as Mode[]).map(key => <button key={key} aria-pressed={key === mode} disabled={busy}
          onClick={() => { setMode(key); setError(''); setStopped(false); }}>{modes[key]}</button>)}
      </div>
      <div className="ai-composer">
        <textarea aria-label="战略偏好" placeholder="可选。例如优先保护己方的王，利用炮控制中路…" rows={3} maxLength={1200}
          value={goal} onChange={e => setGoal(e.target.value)} disabled={busy}/>
        {mode !== 'agent' && <div>
          {mode === 'api' ? <button className="text-button" disabled={busy} onClick={configure}><Settings2 size={14}/><span>{settings.model || '配置模型'}</span></button>
            : <span>本地 Agent</span>}
          <label className="strategy-count">迭代
            <input aria-label="自动迭代轮数" type="number" inputMode="numeric" min={1} max={MAX_ROUNDS} step={1}
              value={roundInput} disabled={busy} aria-invalid={!validCount} onChange={e => setRoundInput(e.target.value)}/>
            轮
          </label>
        </div>}
      </div>
      {mode !== 'agent' && !validCount && <p role="alert">请输入 1–{MAX_ROUNDS} 之间的整数。</p>}
      {mode === 'api' && <>
        {validCount && <p>本次预计调用模型 {count} 次，每轮交换先后手各下 1 局。模型会收到规则和试对弈棋谱。</p>}
        {!busy && <button disabled={!validCount} className={round ? 'button full' : 'button primary full'} onClick={generate}><Sparkles size={15}/>
          {!configured ? '配置模型后生成' : history.length ? '继续迭代' : '生成电脑策略'}</button>}
      </>}
      {mode === 'task' && <TaskPackage project={project} valid={validCount} busy={busy} onFile={loadCandidate} exportTask={exportTask}/>}
      {mode === 'agent' && <AgentWorkspace project={project} goal={goal} history={history} round={round} busy={busy}
        text={candidate} change={value => { setCandidate(value); setError(''); }} onFile={loadCandidate} run={() => loadCandidate()}/>}
      {busy && <button className="button full" onClick={() => active.current?.abort()}><Square size={13}/>{mode === 'api' ? '停止迭代' : '停止'}</button>}
      {busy && <div className="strategy-line" role="status"><LoaderCircle size={15} className="spin"/>{progress}</div>}
      {stopped && <p role="status">{mode === 'api' ? '已停止迭代。' : '已停止。'}{round && '已完成的轮次仍可查看和应用。'}</p>}
      {error && <div className="error-box" role="alert">{error}</div>}
    </>}
    {round && <article className="strategy-result">
      <div className="strategy-line">
        <strong>试对弈结果</strong>
        <select aria-label="查看策略轮次" value={round.number} onChange={e => setSelected(Number(e.target.value))}>
          {history.map(r => <option key={r.number} value={r.number}>第 {r.number} 轮 · {r.games.map(outcome).join(' / ')}</option>)}
        </select>
      </div>
      <div className="strategy-games">
        {round.games.map((g, i) => <div key={g.side}>{i ? '后手' : '先手'}<b>{outcome(g)}</b><span>{g.moves.length} 步</span></div>)}
      </div>
      <p>每局最多 48 步。{mode === 'api' && '默认展示净胜局较多的一轮，同分取最新。'}两局结果仅供参考。</p>
      <strong>{round.strategy.name}</strong><p>{round.strategy.summary}</p>
      <Weights strategy={round.strategy} project={project}/>
      {mode !== 'api' && <ResultFiles project={project} round={round}/>}
      <button className="button primary full" disabled={locked} onClick={() => apply({ ...project, botStrategy: round.strategy })}>
        <Check size={15}/>应用第 {round.number} 轮策略
      </button>
      <button className="text-button" disabled={locked} onClick={() => { setHistory([]); setSelected(undefined); setStopped(false); setError(''); }}>清空试验记录</button>
    </article>}
  </section>;
}
