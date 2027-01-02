import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, Settings2, Sparkles, Square } from 'lucide-react';
import type { AISettings } from './ai';
import { activeStrategy, featureNames, type BotStrategy } from './bot-strategy';
import type { Project } from './model';
import { bestRound, iterateStrategy, outcome, type StrategyRound } from './strategy-iteration';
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

type Props = {
  project: Project; settings: AISettings; configure: () => void;
  disabled: boolean; visible: boolean; apply: (project: Project) => void;
};
export function StrategyPanel({ project, settings, configure, disabled, visible, apply }: Props) {
  const [goal, setGoal] = useState('');
  const [count, setCount] = useState(2);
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
    setHistory([]); setSelected(undefined); setProgress(''); setError(''); setStopped(false);
  }, [project]);
  useEffect(() => {
    if (!visible || disabled) active.current?.abort();
    return () => active.current?.abort();
  }, [visible, disabled]);

  async function run() {
    if (active.current || disabled || !visible) return;
    if (!configured) return configure();
    const controller = new AbortController();
    active.current = controller;
    setError(''); setStopped(false);
    try {
      await iterateStrategy({
        project, settings, goal: goal.trim(), rounds: history, count, signal: controller.signal,
        progress: setProgress,
        complete: result => {
          setHistory(old => [...old, result]);
          setSelected(undefined);
        },
      });
    } catch (e) {
      if (active.current !== controller) return;
      if (controller.signal.aborted) setStopped(true);
      else setError((e as Error).message);
    } finally {
      if (active.current === controller) { active.current = null; setProgress(''); }
    }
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
      <div className="ai-composer">
        <textarea aria-label="战略偏好" placeholder="可选。例如优先保护己方的王，利用炮控制中路…" rows={3} maxLength={1200}
          value={goal} onChange={e => setGoal(e.target.value)} disabled={busy}/>
        <div>
          <button className="text-button" disabled={busy} onClick={configure}><Settings2 size={14}/><span>{settings.model || '配置模型'}</span></button>
          <select aria-label="自动迭代轮数" value={count} disabled={busy} onChange={e => setCount(Number(e.target.value))}>
            {[1, 2, 3, 5].map(n => <option key={n} value={n}>迭代 {n} 轮</option>)}
          </select>
        </div>
      </div>
      <p>每轮调用模型 1 次，和当前策略交换先后手各下 1 局。模型会收到规则和试对弈棋谱。</p>
      {busy ? <button className="button full" onClick={() => active.current?.abort()}><Square size={13}/>停止迭代</button>
        : <button className={round ? 'button full' : 'button primary full'} onClick={() => void run()}><Sparkles size={15}/>
          {!configured ? '配置模型后生成' : history.length ? '继续迭代' : '生成电脑策略'}</button>}
      {busy && <div className="strategy-line" role="status"><LoaderCircle size={15} className="spin"/>{progress}</div>}
      {stopped && <p role="status">已停止迭代。{round && '已完成的轮次仍可查看和应用。'}</p>}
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
      <p>每局最多 48 步。默认展示净胜局较多的一轮，同分取最新。两局结果仅供参考。</p>
      <strong>{round.strategy.name}</strong><p>{round.strategy.summary}</p>
      <Weights strategy={round.strategy} project={project}/>
      <button className="button primary full" disabled={locked} onClick={() => apply({ ...project, botStrategy: round.strategy })}>
        <Check size={15}/>应用第 {round.number} 轮策略
      </button>
      <button className="text-button" disabled={locked} onClick={() => { setHistory([]); setSelected(undefined); setStopped(false); setError(''); }}>清空试验记录</button>
    </article>}
  </section>;
}
