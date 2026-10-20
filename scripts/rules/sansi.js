// 三思棋 · 大卷。基础双人版，依据官方众筹页所附米宝映画教学。
// https://www.bilibili.com/video/BV1o9Ngz9EKo/
// This file travels with the project; no imports or application-side game logic.
const ssNames = ['神','守卫','盾士','战车','铁骑','剑客','宗师'];
const ssActions = {create:'创造',fuse:'融合',control:'操控',wild:'万能'};
const ssDeck = Object.keys(ssActions).flatMap(a => Object.keys(ssActions).filter(b => b !== a).map(b => ({id:a+'-'+b,faces:[a,b],blue:a === 'wild' || b === 'wild'})));
const ssBounds = [[4,8],[2,9],[1,9],[1,9],[0,9],[0,9],[0,8],[0,8],[0,7],[1,5]];
const ssDirs = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const ssOther = side => side === 'white' ? 'black' : 'white';
const ssLabel = side => side === 'white' ? '白方' : '黑方';
const ssSame = (a,b) => !!a && !!b && a.row === b.row && a.col === b.col;
const ssCell = p => ({row:p.row,col:p.col});
const ssAt = p => String.fromCharCode(97+p.col)+(10-p.row);
const ssPoint = p => p.type === 'sansi-god' ? 0 : Number(p.type.slice(6));
const ssInside = p => p && Number.isInteger(p.row) && Number.isInteger(p.col) && p.row >= 0 && p.row < 10 && p.col >= ssBounds[p.row][0] && p.col <= ssBounds[p.row][1];
const ssDistance = (a,b) => Math.max(Math.abs(a.row-b.row),Math.abs(a.col-b.col));
const ssCard = c => ssDeck.find(d => d.id === c.id);
const ssFace = c => ssCard(c).faces[c.face];
const ssButton = action => ({action,to:{row:4,col:4}});
const ssDice = (s,side = s.turn) => s.pieces.filter(p => p.side === side && ssPoint(p) > 0);
const ssGod = (s,side = s.turn) => s.pieces.find(p => p.side === side && ssPoint(p) === 0);
const ssOccupant = (s,c) => s.pieces.find(p => ssSame(p,c));
const ssEmpty = (s,c) => ssInside(c) && !ssOccupant(s,c);
const ssAllCells = () => ssBounds.flatMap(([lo,hi],row) => Array.from({length:hi-lo+1},(_,i) => ({row,col:lo+i})));

function ssValid(s) {
  const d = s.data;
  if (!d.phase || !['draft','faces','play'].includes(d.phase) || !d.hands || !d.hp) return false;
  const cards = ['white','black'].flatMap(side => d.hands[side] || []);
  if (cards.some(c => !ssCard(c) || ![0,1].includes(c.face) || typeof c.used !== 'boolean') || new Set(cards.map(c => c.id)).size !== cards.length) return false;
  return ['white','black'].every(side => Array.isArray(d.hands[side]) && d.hands[side].length <= 3 && (d.phase !== 'play' || d.hands[side].length === 3) && Number.isInteger(d.hp[side]) && d.hp[side] >= 0 && d.hp[side] <= 5 && !!ssGod(s,side) && ssDice(s,side).length <= 8) && s.pieces.every(p => ssInside(p) && /^sansi-(god|[1-6])$/.test(p.type));
}

function ssCanDraft(s,id) {
  const card = ssDeck.find(c => c.id === id), hand = s.data.hands[s.turn];
  if (!card || !s.data.offer.includes(id) || hand.length >= 3) return false;
  const quota = s.turn === 'white' ? 1 : 2;
  return hand.filter(c => ssCard(c).blue === card.blue).length < (card.blue ? quota : 3-quota);
}

// Shield coverage is evaluated before simultaneous damage is applied.
// A moving master has only its declared form for this action.
function ssProtection(s,active,mode) {
  const protectedIds = new Set();
  for (const shield of s.pieces) {
    const type = shield.id === active && mode ? mode : ssPoint(shield);
    if (![2,6].includes(type)) continue;
    const near = s.pieces.filter(p => p.side === shield.side && p.id !== shield.id && ![2,6].includes(ssPoint(p)) && ssDistance(p,shield) === 1);
    if (near.length <= 2) near.forEach(p => protectedIds.add(p.id));
  }
  return protectedIds;
}

function ssAligned(a,b) {
  const r = b.row-a.row, c = b.col-a.col;
  return (r || c) && (!r || !c || Math.abs(r) === Math.abs(c));
}

function ssAttack(s,mover,mode,jumped) {
  const type = mode || ssPoint(mover), groups = [], allies = s.pieces.filter(p => p.side === mover.side && p.id !== mover.id);
  const effective = p => p.id === mover.id ? type : ssPoint(p);
  if ([1,3,6].includes(type)) {
    const fullLines = new Set();
    for (const ally of allies) {
      const other = ssPoint(ally);
      if (![1,3,6].includes(other) || !ssAligned(mover,ally)) continue;
      const dr = Math.sign(ally.row-mover.row), dc = Math.sign(ally.col-mover.col);
      if ([3,6].includes(type) && [3,6].includes(other)) {
        const key = dr === 0 ? 'h' : dc === 0 ? 'v' : dr*dc === 1 ? 'd' : 'a';
        if (fullLines.has(key)) continue;
        fullLines.add(key);
        const targets = [];
        for (const sign of [-1,1]) for (let n=1;;n++) {
          const c = {row:mover.row+dr*n*sign,col:mover.col+dc*n*sign};
          if (!ssInside(c)) break;
          const p = ssOccupant(s,c);
          if (p && !(p.side === mover.side && [3,6].includes(effective(p)))) targets.push(p);
        }
        groups.push({targets,damage:1});
      } else {
        const targets = [];
        for (let n=1;n<ssDistance(mover,ally);n++) {
          const c = {row:mover.row+dr*n,col:mover.col+dc*n};
          if (!ssInside(c)) break;
          const p = ssOccupant(s,c); if (p) targets.push(p);
        }
        groups.push({targets,damage:1});
      }
    }
  } else if (type === 4) groups.push({targets:s.pieces.filter(p => p.id !== mover.id && ssDistance(p,mover) === 1),damage:2});
  else if (type === 5 && jumped) groups.push({targets:[jumped],damage:1});
  const protectedIds = ssProtection(s,mover.id,mode), damage = new Map();
  for (const group of groups) {
    if (group.targets.some(p => p.side === mover.side && !protectedIds.has(p.id))) continue;
    for (const p of group.targets) if (p.side !== mover.side && !protectedIds.has(p.id)) damage.set(p.id,Math.max(damage.get(p.id) || 0,group.damage));
  }
  const removed = [], hits = [];
  for (const [id,n] of damage) {
    const p = s.pieces.find(p => p.id === id);
    if (!p) continue;
    if (ssPoint(p) === 0) { s.data.hp[p.side] = Math.max(0,s.data.hp[p.side]-n); hits.push(ssLabel(p.side)+'神 −'+n); }
    else { removed.push(id); hits.push(ssLabel(p.side)+ssNames[ssPoint(p)]+'回收'); }
  }
  s.pieces = s.pieces.filter(p => !removed.includes(p.id));
  if (s.data.hp[ssOther(mover.side)] === 0) s.winner = mover.side;
  return hits.length ? ' · '+hits.join('，') : '';
}

function ssDestinations(s,p,mode,chain) {
  const type = mode || ssPoint(p), results = [];
  const add = (to,jumped) => { if (ssEmpty(s,to)) results.push({to,...(jumped ? {jumped} : {})}); };
  if (chain || type === 5) {
    for (const [dr,dc] of ssDirs) {
      if (chain && (chain.direction[0] === -dr && chain.direction[1] === -dc)) continue;
      const adjacent = {row:p.row+dr,col:p.col+dc}, blocker = ssOccupant(s,adjacent);
      if (blocker) {
        const to = {row:p.row+dr*2,col:p.col+dc*2};
        if (!chain || !chain.visited.some(c => ssSame(c,to))) add(to,blocker.id);
      } else if (!chain) for (let n=1;;n++) {
        const to = {row:p.row+dr*n,col:p.col+dc*n};
        if (!ssEmpty(s,to)) break;
        add(to);
      }
    }
  } else if (type === 0 || type === 2) {
    for (const c of ssAllCells()) if (ssDistance(c,p) > 0 && ssDistance(c,p) <= 2) add(c);
  } else if (type === 3) {
    for (const [dr,dc] of ssDirs.slice(0,4)) for (let n=1;;n++) {
      const to = {row:p.row+dr*n,col:p.col+dc*n};
      if (!ssEmpty(s,to)) break;
      add(to);
    }
  } else if (type === 4) for (const dr of [-2,2]) for (const dc of [-2,2]) add({row:p.row+dr,col:p.col+dc});
  return results;
}

function ssFusionSets(s) {
  const god = ssGod(s), dice = ssDice(s).filter(p => [1,2].includes(ssDistance(p,god))), sets = [];
  for (let mask=1;mask<2**dice.length;mask++) {
    const group = dice.filter((_,i) => mask & 2**i);
    if (group.length < 2 || group.reduce((n,p) => n+ssPoint(p),0) > 6 || group.some(p => ssDistance(p,god) !== ssDistance(group[0],god))) continue;
    sets.push(group.map(p => p.id));
  }
  return sets;
}

function ssFinish(s,text) {
  const c = s.data.hands[s.turn][s.data.pending.card];
  c.face = 1-c.face; c.used = true; delete s.data.pending;
  if (!s.winner && s.data.hands[s.turn].every(c => c.used)) {
    s.turn = ssOther(s.turn); s.data.hands[s.turn].forEach(c => {c.used=false;});
    text += ' · '+ssLabel(s.turn)+'回合';
  }
  return ssResult(s,text);
}
function ssResult(s,message) { return {valid:true,pieces:s.pieces,turn:s.turn,winner:s.winner || null,data:s.data,message}; }

function getLegalMoves(state) {
  if (state.winner) return [];
  if (!state.data.phase) return [ssButton('deal')];
  if (!ssValid(state)) return [];
  const d = state.data, pending = d.pending;
  if (d.phase === 'draft') return d.offer.filter(id => ssCanDraft(state,id)).map(id => ssButton('draft-'+id));
  if (d.phase === 'faces') return [ssButton('face-0'),ssButton('face-1')];
  if (!pending) return [...d.hands[state.turn].flatMap((c,i) => c.used ? [] : [ssButton('use-'+i)]),...(d.hands[state.turn].every(c => !c.used) ? [ssButton('rest-keep'),ssButton('rest-flip')] : [])];
  if (pending.chain) {
    const p = state.pieces.find(p => p.id === pending.chain.id);
    return [...ssDestinations(state,p,5,pending.chain).map(m => ({from:ssCell(p),to:m.to,action:'jump'})),ssButton('end-jump')];
  }
  const moves = [];
  if (pending.kind === 'wild') return ['create','fuse','control'].map(a => ssButton('choose-'+a));
  if (pending.kind === 'create' && ssDice(state).length < 8) {
    const god = ssGod(state);
    for (const c of ssAllCells()) if (ssEmpty(state,c) && [1,2].includes(ssDistance(c,god))) moves.push({to:c,action:'create'});
  }
  if (pending.kind === 'fuse') {
    const selected = pending.selected || [], sets = ssFusionSets(state).filter(set => selected.every(id => set.includes(id)));
    const ids = new Set(sets.flat());
    for (const p of ssDice(state)) if (ids.has(p.id) && !selected.includes(p.id)) moves.push({to:ssCell(p),action:'pick-fuse'});
    if (selected.length >= 2) for (const id of selected) moves.push({to:ssCell(state.pieces.find(p => p.id === id)),action:'finish-fuse'});
  }
  if (pending.kind === 'control') for (const p of state.pieces.filter(p => p.side === state.turn)) {
    for (const mode of ssPoint(p) === 6 ? [2,3,4,5] : [ssPoint(p)]) for (const m of ssDestinations(state,p,mode)) moves.push({from:ssCell(p),to:m.to,action:ssPoint(p) === 6 ? 'as-'+mode : 'control'});
  }
  moves.push(ssButton('burn'));
  return moves;
}

function onMove(state,move,project) {
  const fail = message => ({valid:false,message});
  if (state.winner) return fail('本局已结束，请重新开始。');
  if (project.board.rows !== 10 || project.board.cols !== 10) return fail('三思棋需要固定的 10 × 10 异形棋盘。');
  if (!ssInside(move.to) || move.from && !ssInside(move.from)) return fail('该格在棋盘外。');
  const s = {pieces:state.pieces.map(p => ({...p})),turn:state.turn,winner:null,data:JSON.parse(JSON.stringify(state.data))}, d = s.data, a = move.action;
  if (!d.phase) {
    if (a !== 'deal' || move.from) return fail('请先抽取行动卡。');
    if (state.pieces.length !== 2 || ['white','black'].some(side => !ssGod(state,side)) || state.pieces.some(p => !ssInside(p))) return fail('开局只放置双方的神，战骰均在储备中。');
    const ids = ssDeck.map(c => c.id);
    for (let i=ids.length-1;i>0;i--) {const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
    s.turn='white';s.data={phase:'draft',offer:ids.slice(0,9),hands:{white:[],black:[]},hp:{white:5,black:5},serial:0};
    return ssResult(s,'抽取九张行动卡 · 白方先选（两红一蓝）');
  }
  if (!ssValid(s)) return fail('对局状态无效，请重新开始。');
  if (d.phase === 'draft') {
    const id = a?.slice(6);
    if (move.from || !a?.startsWith('draft-') || !ssCanDraft(s,id)) return fail('请按配额选牌：白方两红一蓝，黑方一红两蓝。');
    d.hands[s.turn].push({id,face:0,used:false});d.offer=d.offer.filter(c => c !== id);
    s.turn=ssOther(s.turn);
    if (d.hands.white.length === 3 && d.hands.black.length === 3) {d.phase='faces';s.turn='white';}
    return ssResult(s,'选择「'+ssCard({id}).faces.map(f => ssActions[f]).join(' / ')+'」 · '+ssLabel(s.turn)+(d.phase === 'faces' ? '选择初始牌面' : '选牌'));
  }
  if (d.phase === 'faces') {
    if (move.from || !['face-0','face-1'].includes(a)) return fail('请选择三张牌统一朝上的初始牌面。');
    d.hands[s.turn].forEach(c => {c.face=Number(a.slice(-1));});
    if (s.turn === 'black') {d.phase='play';delete d.offer;}
    s.turn=ssOther(s.turn);
    return ssResult(s,'确认初始牌面 · '+ssLabel(s.turn)+(d.phase === 'play' ? '先行' : '选择初始牌面'));
  }
  const pending = d.pending;
  if (!pending) {
    if (move.from) return fail('先点击一张未使用的行动卡。');
    if (a === 'rest-keep' || a === 'rest-flip') {
      if (d.hands[s.turn].some(c => c.used)) return fail('已开始行动，不能休整回血。');
      const side=s.turn;d.hp[side]=Math.min(5,d.hp[side]+1);
      if (a === 'rest-flip') d.hands[side].forEach(c => {c.face=1-c.face;});
      s.turn=ssOther(side);d.hands[s.turn].forEach(c => {c.used=false;});
      return ssResult(s,ssLabel(side)+'休整 · 生命 '+d.hp[side]+'/5 · '+(a === 'rest-flip' ? '全部翻面' : '保留牌面'));
    }
    const i = /^use-[0-2]$/.test(a || '') ? Number(a.slice(-1)) : -1, card=d.hands[s.turn][i];
    if (!card || card.used) return fail('请选择一张未使用的行动卡。');
    d.pending={card:i,kind:ssFace(card)};
    return ssResult(s,'使用第 '+(i+1)+' 张卡 · '+ssActions[ssFace(card)]);
  }
  if (pending.chain) {
    if (a === 'end-jump' && !move.from) return ssFinish(s,'结束剑客连跳');
    const p=s.pieces.find(p => p.id === pending.chain.id), destination=ssDestinations(s,p,5,pending.chain).find(m => ssSame(m.to,move.to));
    if (a !== 'jump' || !ssSame(move.from,p) || !destination) return fail('只能继续相邻跳吃，不能折返；也可以结束连跳。');
    const from=ssCell(p),jumped=ssOccupant(s,{row:(p.row+move.to.row)/2,col:(p.col+move.to.col)/2});
    Object.assign(p,move.to);pending.chain.direction=[Math.sign(p.row-from.row),Math.sign(p.col-from.col)];pending.chain.visited.push(ssCell(p));
    const text='剑客连跳至 '+ssAt(p)+ssAttack(s,p,5,jumped);
    return s.winner || !ssDestinations(s,p,5,pending.chain).length ? ssFinish(s,text) : ssResult(s,text);
  }
  if (a === 'cancel' && !move.from) {delete d.pending;return ssResult(s,'取消选择 · 行动卡未消耗');}
  if (a === 'burn' && !move.from) return ssFinish(s,'放弃本张效果 · 行动卡翻面');
  if (pending.kind === 'wild') {
    const kind=a?.slice(7);
    if (move.from || !a?.startsWith('choose-') || !['create','fuse','control'].includes(kind)) return fail('万能卡请选择创造、融合或操控。');
    pending.kind=kind;return ssResult(s,'万能卡 → '+ssActions[kind]);
  }
  if (pending.kind === 'create') {
    if (a !== 'create' || move.from || !ssEmpty(s,move.to) || ![1,2].includes(ssDistance(move.to,ssGod(s))) || ssDice(s).length >= 8) return fail('在己方神的一环或二环空格创造；每方最多八枚战骰。');
    const p={id:'ss-'+s.turn+'-'+(++d.serial),type:'sansi-1',side:s.turn,...move.to};s.pieces.push(p);
    return ssFinish(s,'创造守卫 '+ssAt(p)+ssAttack(s,p));
  }
  if (pending.kind === 'fuse') {
    const selected=pending.selected || [],p=ssOccupant(s,move.to);
    if (a === 'pick-fuse' && !move.from && p?.side === s.turn && ssPoint(p)) {
      if (selected.includes(p.id)) {pending.selected=selected.filter(id => id !== p.id);return ssResult(s,'取消选择 '+ssAt(p));}
      if (ssFusionSets(s).some(set => [...selected,p.id].every(id => set.includes(id)))) {pending.selected=[...selected,p.id];return ssResult(s,'选择融合素材 '+ssAt(p));}
      return fail('素材须在神的同一环，至少两枚、点数之和不超过六。');
    }
    if (a !== 'finish-fuse' || move.from || !p || !selected.includes(p.id) || !ssFusionSets(s).some(set => set.length === selected.length && set.every(id => selected.includes(id)))) return fail('先选择至少两枚同环战骰，再选择一个素材位置完成融合。');
    const sum=s.pieces.filter(p => selected.includes(p.id)).reduce((n,p) => n+ssPoint(p),0);
    s.pieces=s.pieces.filter(p => !selected.includes(p.id));
    const fused={id:'ss-'+s.turn+'-'+(++d.serial),type:'sansi-'+sum,side:s.turn,...move.to};s.pieces.push(fused);
    return ssFinish(s,'融合为'+ssNames[sum]+' '+ssAt(fused)+ssAttack(s,fused));
  }
  if (pending.kind === 'control') {
    const p=ssOccupant(s,move.from),mode=a?.startsWith('as-') ? Number(a.slice(3)) : p && ssPoint(p);
    if (!p || p.side !== s.turn || (ssPoint(p) === 6 ? !/^as-[2-5]$/.test(a || '') : a !== 'control')) return fail('选择己方可移动单位；操控宗师需先声明战骰形态。');
    const destination=ssDestinations(s,p,mode).find(m => ssSame(m.to,move.to));
    if (!destination) return fail('该移动不符合走法，落点须为空格。');
    const from=ssCell(p),jumped=destination.jumped && s.pieces.find(p => p.id === destination.jumped);
    Object.assign(p,move.to);
    const text=ssNames[ssPoint(p)]+' '+ssAt(from)+' → '+ssAt(p)+ssAttack(s,p,mode,jumped);
    if (jumped && !s.winner) {
      pending.chain={id:p.id,direction:[Math.sign(p.row-from.row),Math.sign(p.col-from.col)],visited:[from,ssCell(p)]};
      if (ssDestinations(s,p,5,pending.chain).length) return ssResult(s,text+' · 可继续连跳');
    }
    return ssFinish(s,text);
  }
  return fail('请按当前操作提示行动。');
}

function getGameView(s) {
  const view={message:'',interaction:'move',actions:[],choices:[],zones:[],markers:[],details:[{title:'战骰速查 · 1–6 点',text:'守卫 1：不能移动，与己方守卫或战车形成横、竖、斜连线，攻击两者之间的单位 1 点。\n盾士 2：跳到自身一、二环空格；一环内至多两名己方非盾士单位免伤，超过两名则全部失去保护，宗师也不能被保护。\n战车 3：沿横竖空格移动，不能越子。连接守卫时攻击两者之间；连接战车时攻击整条直线，己方战车除外。\n铁骑 4：田字跳（横、纵各两格）；融合或操控后对一环所有单位造成 2 点伤害。\n剑客 5：沿横竖斜线移动；相邻有子时可跳到其后紧邻空格，对跳过的敌子造成 1 点伤害，可转向连跳，不能折返。\n宗师 6：静止兼有守卫、盾士、战车能力；操控前选盾士、战车、铁骑或剑客，以该形态执行一次行动。\n神：跳到自身一、二环空格，不攻击。每方初始 5 生命，战骰生命均为 1。'},{title:'回合、融合与伤害',text:'每回合按任意顺序用完三张行动卡，每张用后翻面。可以放弃单张效果，仍翻面；回合开始时也可整回合休整，神回 1 生命（上限 5），保留全部牌面或全部翻面。\n创造：在神的一环或二环空格放一枚 1 点守卫，最多八枚战骰在场。融合：同在神的一环或同在二环的至少两枚战骰，点数和不超过 6，合并在任一素材原格；回收的骰可再次创造。环按横竖斜方向的最大距离计算。\n所有攻击只在当前单位创造、融合或操控后触发，不是持续攻击区。不会因其他单位离开而自动触发连线。一次攻击若会伤及己方单位，该攻击失效；盾士保护先于伤害结算。神降到 0 生命立即败北。'}]};
  if (!s.data.phase) {view.message='八枚战骰，三张行动卡。先从十二张双面卡中抽取九张，双方轮流选牌。';view.actions=[{label:'抽取行动卡 · 开始选牌',move:ssButton('deal')}];return view;}
  if (!ssValid(s)) {view.message='对局状态无效，请重新开始。';return view;}
  const d=s.data,pending=d.pending;
  for (const side of ['white','black']) view.zones.push({id:'hand-'+side,label:ssLabel(side)+' · 行动卡',owner:side,description:'神 '+d.hp[side]+'/5 生命 · 储备战骰 '+(8-ssDice(s,side).length)+'/8',items:d.hands[side].map((c,i) => ({id:c.id,label:ssActions[ssFace(c)],subtitle:(ssCard(c).blue ? '蓝卡' : '红卡')+' · '+(c.face ? '背面' : '正面')+' → '+ssActions[ssCard(c).faces[1-c.face]],symbol:c.used ? '✓' : String(i+1),caption:c.used ? '本回合已用' : pending?.card === i && side === s.turn ? '正在使用' : '待用',...(d.phase === 'play' && !s.winner && !pending && side === s.turn && !c.used ? {move:ssButton('use-'+i)} : {disabled:true})}))});
  const shields=ssProtection(s);
  view.markers=s.pieces.map(p => ({cell:ssCell(p),label:ssPoint(p) === 0 ? d.hp[p.side]+'/5'+(shields.has(p.id) ? ' 盾' : '') : String(ssPoint(p))+(pending?.selected?.includes(p.id) ? ' 选' : shields.has(p.id) ? ' 盾' : '')}));
  if (s.winner) {view.message=ssLabel(s.winner)+'获胜 · 对方神的生命降为零。';return view;}
  if (d.phase === 'draft') {
    view.message=ssLabel(s.turn)+'选牌 · 白方两红一蓝，黑方一红两蓝；双方交替各选三张。';
    view.zones.push({id:'offer',label:'公共牌池',owner:'shared',items:d.offer.map(id => {const c=ssCard({id});return {id,label:c.faces.map(f => ssActions[f]).join(' / '),subtitle:c.blue ? '蓝卡 · 含万能' : '红卡',symbol:c.blue ? '◇' : '◆',move:ssButton('draft-'+id),disabled:!ssCanDraft(s,id)};})});return view;
  }
  if (d.phase === 'faces') {view.message=ssLabel(s.turn)+'选择初始牌面：三张须统一正面或统一背面。';view.actions=[{label:'全部正面朝上',move:ssButton('face-0')},{label:'全部背面朝上',move:ssButton('face-1')}];return view;}
  if (!pending) {
    const used=d.hands[s.turn].filter(c => c.used).length;
    view.message=ssLabel(s.turn)+' · 本回合已用 '+used+'/3 张。点击己方行动卡，再按提示操作。';
    if (!used) view.actions=[{label:'休整回血 · 保留牌面',move:ssButton('rest-keep')},{label:'休整回血 · 全部翻面',move:ssButton('rest-flip')}];return view;
  }
  if (pending.chain) {view.message='剑客连跳：选择刚跳过的棋子继续跳吃，或结束本次行动。';view.choices=[{action:'jump',label:'继续连跳',interaction:'move'}];view.actions=[{label:'结束连跳',move:ssButton('end-jump')}];return view;}
  view.message=ssLabel(s.turn)+' · 第 '+(pending.card+1)+' 张卡 · '+ssActions[pending.kind];
  view.actions=[{label:'放弃本张效果并翻面',move:ssButton('burn')},{label:'取消选择',move:ssButton('cancel')}];
  if (pending.kind === 'wild') view.actions.unshift(...['create','fuse','control'].map(a => ({label:'万能 → '+ssActions[a],move:ssButton('choose-'+a)})));
  if (pending.kind === 'create') {view.message+='：点击神的一环或二环空格，创造一枚守卫。';view.choices=[{action:'create',label:'创造守卫',interaction:'place'}];}
  if (pending.kind === 'fuse') {
    const selected=(pending.selected || []).map(id => s.pieces.find(p => p.id === id)),sum=selected.reduce((n,p) => n+ssPoint(p),0);
    view.message+='：点击同环素材，再点击下方的融合位置。已选 '+selected.length+' 枚，合计 '+sum+' 点。';
    view.choices=[{action:'pick-fuse',label:'选择 / 取消素材',interaction:'place'}];
    if (selected.length >= 2) view.actions.unshift(...selected.map(p => ({label:'在 '+ssAt(p)+' 融合为'+ssNames[sum],move:{to:ssCell(p),action:'finish-fuse'}})));
  }
  if (pending.kind === 'control') {
    view.message+='：选棋子，再选空格。宗师需先选择操控形态。';
    view.choices=[{action:'control',label:'常规操控',interaction:'move'},...(ssDice(s).some(p => ssPoint(p) === 6) ? [2,3,4,5].map(n => ({action:'as-'+n,label:'宗师作'+ssNames[n],interaction:'move'})) : [])];
  }
  return view;
}

function evaluate(s,side) {
  if (!ssValid(s)) return 0;
  const enemy=ssOther(side),protectedIds=ssProtection(s),values=[0,12,23,40,46,54,78];
  const score = who => s.data.hp[who]*180+ssDice(s,who).reduce((n,p) => n+values[ssPoint(p)]+(protectedIds.has(p.id) ? 7 : 0)+(12-ssDistance(p,ssGod(s,ssOther(who))))*1.5,0);
  return score(side)-score(enemy);
}
