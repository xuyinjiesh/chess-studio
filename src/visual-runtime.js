// Shared by the trusted editing preview and the scripted rule worker.
// The exporter inlines this fixed module, never project-supplied code.
import { placementQueries } from './visual-lines.js';
export default function visualGame(project, state, boardTopology) {
  const {board, pieceTypes, regions} = project;
  const {pieces: rules, hands, infinite, recall, captureToHand} = project.rules.visual;
  const {pieces, turn} = state;
  const match = project.rules.visual.match || {};
  const protect = match.royal && match.protect!==false;
  const mobile = rule => rule.action!=='place' && rule.action!=='fixed';
  const threats = Object.values(rules).some(r=>mobile(r)&&r.threats?.length);
  const specials = Object.values(rules).flatMap(r=>mobile(r)?r.specials||[]:[]);
  const rememberLast = specials.some(s=>s.last);
  const neutral = new Set(pieceTypes.filter(t => t.neutral).map(t => t.id));
  const key = c => c.row * board.cols + c.col;
  const holes = new Set((board.holes || []).map(key));
  const playable = c => boardTopology.contains(c) && !holes.has(key(c));
  const occupied = new Map(pieces.map(p => [key(p),p]));
  let queries;
  const lines=()=>queries??=placementQueries(project,boardTopology,occupied,playable,key,turn);
  const empty = c => playable(c) && !occupied.has(key(c));
  const other = side => side === 'white' ? 'black' : 'white';
  const cell = p => ({row:p.row,col:p.col});
  const hex = boardTopology.kind === 'hex';
  const data = state.data.visual || {
    hands: structuredClone(hands),
    ...(specials.some(s=>s.first||s.partnerFirst)?{fresh:pieces.map(key)}:{}),
    bonus: {white:false, black:false},
    extra: false,
    double: pieces.filter(p => mobile(rules[p.type]) && rules[p.type].doubleStep &&
      p.row === (p.side === 'white' ? board.rows-2 : 1)).map(key)
  };
  // Versions without an explicit list allowed both sides to receive pieces.
  const hasHand = side => project.ui.handSides?.includes(side) ?? true;
  const count = (side,id) => hasHand(side) && Object.hasOwn(data.hands[side],id) ? data.hands[side][id] : 0;
  const direct = id => ['place','both'].includes(rules[id].action) && rules[id].drop?.supply==='free';
  const unlimited = (side,id) => direct(id) || hasHand(side) && !!infinite?.[side].includes(id);
  const available = (side,id) => !['fixed','move'].includes(rules[id].action) && (unlimited(side,id) || count(side,id) > 0);
  const canRecall = p => recall === true && hasHand(turn) && p?.side === turn && !neutral.has(p.type) && rules[p.type].action!=='fixed';
  const action = (side,index) => 'deploy-' + side + '-' + index;
  const enemy = (piece,p) => !!p && !neutral.has(p.type) && p.side !== piece.side;

  function inArea(area,side,c) {
    if (!area) return true;
    const row=side==='white'?board.rows-1-c.row:c.row;
    if (area.kind==='home') return row<board.rows/2;
    if (area.kind==='away') return row>=board.rows/2;
    if (area.kind==='palace') {
      const left=Math.floor((board.cols-3)/2);
      return row<3 && c.col>=left && c.col<left+3;
    }
    const y=area.mirror && side==='black'?board.rows-1-c.row:c.row;
    const inside=regions.find(r=>r.id===area.region)?.cells.some(p=>p.row===y&&p.col===c.col);
    return area.kind==='inside'?inside:!inside;
  }
  // Each game instance represents one position. Cache counts across all candidate cells.
  const activeLimits=new Map();
  function limitsFor(side) {
    if (!activeLimits.has(side)) activeLimits.set(side,match.limits.filter(l=>{
      const n=l.measure==='ply' ? data.ply??state.history.length : pieces.filter(p=>
        (l.measure==='all'||!neutral.has(p.type)&&p.side===(l.measure==='own'?side:other(side))) &&
        (!l.countType||p.type===l.countType) &&
        (!l.countRegion||inArea({kind:'inside',region:l.countRegion},side,p))).length;
      return l.op==='lt'?n<l.value:l.op==='eq'?n===l.value:n>=l.value;
    }));
    return activeLimits.get(side);
  }
  function restriction(side,action,type,to) {
    const l=limitsFor(side).find(l=>(l.action==='any'||l.action===action)&&(!l.type||type===l.type)&&
      (!l.region||inArea({kind:'inside',region:l.region},side,to)));
    if (!l) return;
    const reason=l.measure==='ply'&&l.op==='lt'?'前 '+l.value+' 手':
      l.measure==='own'&&l.op==='gte'?'己方数量已达 '+l.value:'当前局面';
    return reason+(l.region?'在「'+regions.find(r=>r.id===l.region).name+'」':'')+
      '禁止'+({place:'落子',capture:'吃子',move:'移动'})[action];
  }

  function zoneFor(rule) {
    return rule.zone || (rule.mode==='same' && rule.move.homeHalf ? {kind:'home'} : undefined);
  }
  function areaLabel(area) {
    if (area.kind==='home') return '己方半场';
    if (area.kind==='away') return '对方半场';
    if (area.kind==='palace') return '己方九宫';
    return '「'+regions.find(r=>r.id===area.region)?.name+'」'+(area.kind==='outside'?'以外':'内');
  }
  const nameOf = type => pieceTypes.find(t=>t.id===type)?.name || type;

  // Stacks have a count, but returned pieces also carry their identity.
  // Refer to initial pieces by index so even long custom IDs fit in state.data.
  function store({side,type,id}) {
    if (!unlimited(side,type)) data.hands[side] = {...data.hands[side],[type]:count(side,type)+1};
    const stack = action(side,pieceTypes.findIndex(t=>t.id===type));
    const index = project.pieces.findIndex(p=>p.id===id);
    const returned = data.returned ??= [];
    returned.push([stack,index < 0 ? id : index]);
    // Infinite supplies plus promotion can create arbitrarily many returns.
    // Retain up to a full 24×24 board of identities, never cap stock.
    if (returned.length > 576) returned.shift();
  }

  function takeId(stack) {
    const index = data.returned?.findLastIndex(([key])=>key===stack) ?? -1;
    if (index >= 0) {
      const [,ref] = data.returned.splice(index,1)[0];
      return typeof ref === 'number' ? project.pieces[ref].id : ref;
    }
    const base = 'hand-' + state.history.length;
    let id = base;
    // An initial ID may already be in a box, waiting to be restored.
    for (let n=1; pieces.some(p=>p.id===id) || project.pieces.some(p=>p.id===id); n++) id = base + '-' + n;
    return id;
  }

  // A new occupancy map is required after any simulated displacement.
  // The attack pass ignores pins and never tries to validate another move.
  function position(side, boardPieces=pieces, visual=data) {
    return visualGame(project,{...state,winner:null,turn:side,pieces:boardPieces,data:{visual}},boardTopology);
  }

  function attacked(side, id) {
    const protectedPiece = p => p.side===side && (id===undefined ? p.type===match.royal : p.id===id);
    if (!pieces.some(protectedPiece)) return false;
    for (const p of pieces) {
      if (p.side===side || neutral.has(p.type)) continue;
      for (const {victim,hits} of targets(p,undefined,undefined,'attack').values())
        if (hits?.some(protectedPiece) || victim && protectedPiece(victim)) return true;
    }
    return false;
  }

  // A threat is a line of influence, never a second capture move. A variant
  // may give protection to other targets without making them royal.
  function danger(side,opening=false) {
    if (threats) for (const p of pieces) {
      if (p.side===side || !rules[p.type].threats?.length) continue;
      for (const {victim} of targets(p,undefined,undefined,'threat').values()) {
        if (p.type===victim.type && p.col===victim.col) return '双方「'+nameOf(p.type)+'」同列照面，触发特殊威胁';
        return nameOf(victim.type)+' 进入敌方'+nameOf(p.type)+'的特殊威胁范围';
      }
    }
    if (protect && attacked(side)) return opening?'后手方的核心棋子已受攻击，请调整布局或先手阵营':'走后己方核心棋子会受攻击';
  }

  function safeFor(piece, to, partner, bring, victim) {
    const after = pieces.filter(p=>p!==victim).map(p => p.id===piece.id ? {...p,...cell(to)}
      : partner && p.id===partner.id ? {...p,...cell(bring)} : p);
    // This probes the square itself, even when the mover isn't the royal.
    return !position(piece.side,after,{...data,last:undefined}).attacked(piece.side,piece.id);
  }

  // A clear/safe path follows a topology ray. Non-collinear moves are jumps.
  function between(a,b) {
    const distance=boardTopology.distance(a,b);
    if (distance>1) for (let d=0;d<boardTopology.directionCount;d++) {
      const end=boardTopology.step(a,d,distance);
      if (end.row===b.row && end.col===b.col)
        return Array.from({length:distance-1},(_,i)=>boardTopology.step(a,d,i+1));
    }
    return [];
  }

  function relative(piece, offset, flip) {
    const sign=piece.side==='white'?1:-1;
    if (!hex) return {row:piece.row+offset.row*sign,col:piece.col+offset.col*flip};
    const a=boardTopology.toAxial(piece);
    const q=flip===1 ? offset.col : -offset.col-offset.row;
    return boardTopology.fromAxial({q:a.q+q*sign,r:a.r+offset.row*sign});
  }

  function startsHere(piece,s) {
    return (!s.rank || s.rank===(piece.side==='white'?board.rows-piece.row:piece.row+1)) &&
      (!s.file || s.file===piece.col+1) && (!s.first || data.fresh?.includes(key(piece)));
  }

  function addSpecials(piece, found, blocked, attacks) {
    for (const s of rules[piece.type].specials||[]) {
      if ((attacks && s.kind!=='take') || !startsHere(piece,s)) continue;
      for (const flip of s.mirror?[1,-1]:[1]) {
        const dest = c=>relative(piece,c,flip);
        const to=dest(s.to);
        if (!empty(to)) continue;
        const id=key(to);
        if (found.get(id)?.special) continue;
        const stop = reason=>blocked?.set(id,s.name+' · '+reason);
        const zone=zoneFor(rules[piece.type]);
        if (!inArea(zone,piece.side,to)) { stop('落点限'+areaLabel(zone)); continue; }
        let partner, victim, bring;
        if (s.kind!=='move') {
          const at=dest(s.at);
          const p=playable(at) && occupied.get(key(at));
          if (!p || neutral.has(p.type) || (s.type && p.type!==s.type) ||
              (s.kind==='link')!==(p.side===piece.side)) continue;
          if (s.partnerFirst && !data.fresh?.includes(key(p))) { stop('关联棋子已移动'); continue; }
          if (s.last) {
            const previous=dest(s.last);
            if (!playable(previous)||data.last?.[0]!==key(previous)||data.last[1]!==key(p)) continue;
          }
          if (s.kind==='link') {
            if (!mobile(rules[p.type])) { stop('关联棋子不能走子'); continue; }
            partner=p;
            bring=dest(s.bring);
            if (!playable(bring) || key(bring)!==key(piece) && !empty(bring)) { stop('联动落点被占用'); continue; }
            if (!inArea(zoneFor(rules[p.type]),p.side,bring)) { stop('联动棋子超出活动区域'); continue; }
            if (s.clear && (between(piece,p).some(c=>!empty(c)) ||
                between(p,bring).some(c=>!playable(c)||key(c)!==key(piece)&&!empty(c)))) { stop('联动路径受阻'); continue; }
          } else victim=p;
        }
        const path = s.clear || s.safe ? between(piece,to) : [];
        if (s.clear && path.some(c=>!empty(c))) { stop('路径受阻'); continue; }
        if (!attacks && s.safe && (attacked(piece.side,piece.id) ||
            path.some(c=>!empty(c)||!safeFor(piece,c)) || !safeFor(piece,to,partner,bring,victim))) {
          stop('起点、经过格或终点受到攻击');
          continue;
        }
        // First matching special overrides an ordinary move to the same cell.
        found.set(id,{to,victim,special:s,partner,bring});
      }
    }
  }

  // Square and hex directions both follow boardTopology. Rotate the rule
  // for black independently of how the player has flipped the display.
  function targets(piece, preview, blocked, pass='legal') {
    // Skip blocked cells during move generation. The editor and rejected
    // player inputs can request an explanation for each blocked square.
    const square = p => String.fromCharCode(97+p.col)+(board.rows-p.row);
    const rule = rules[piece.type], found = new Map();
    if (neutral.has(piece.type)||!mobile(rule)) return found;
    const zone=zoneFor(rule);
    const origin = cell(piece), sign = piece.side === 'white' ? 1 : -1;
    const direction = d => (d + (sign === 1 ? 0 : boardTopology.axisCount)) % boardTopology.directionCount;
    const axial = hex && boardTopology.toAxial(origin);
    function destination(offset) {
      const dr = sign * offset.row, dc = sign * offset.col;
      if (!hex) return {row:origin.row+dr,col:origin.col+dc};
      return boardTopology.fromAxial({q:axial.q+dc,r:axial.r+dr});
    }
    const friendly = p => !!p && !neutral.has(p.type) && p.side === piece.side;
    function satisfies(test) {
      const at = destination(test);
      if (!playable(at)) return false;
      const p = occupied.get(key(at));
      switch (test.kind) {
        case 'empty': return !p;
        case 'occupied': return !!p;
        case 'friend': return friendly(p);
        case 'enemy': return enemy(piece,p);
        case 'type': return p?.type === test.type;
        case 'notEnemy': return !enemy(piece,p);
        case 'notFriend': return !friendly(p);
        case 'notType': return p?.type !== test.type;
      }
      return false;
    }
    function trace(range, capture, threat, inactive) {
      const jumpCapture = !threat && capture && rule.mode === 'jump';
      const skipped = !jumpCapture && range.skip?.length
        ? new Set(range.skip.map(destination).filter(playable).map(key))
        : null;
      const conditions = range.conditions?.length ? new Map() : null;
      for (const condition of range.conditions || []) {
        const to = destination(condition.to);
        if (playable(to)) conditions.set(key(to),condition);
      }
      function add(to, victim, hits) {
        const id = key(to);
        if (id === key(piece) || skipped?.has(id)) return;
        if (threat && victim?.type!==threat.type) return;
        if (inactive) {
          if (!blocked.has(id)) blocked.set(id,'起点须在'+areaLabel(inactive));
          return;
        }
        if (!threat && !inArea(zone,piece.side,to)) {
          blocked?.set(id,'落点限'+areaLabel(zone));
          return;
        }
        if (range.homeHalf && (sign === 1 ? board.rows-1-to.row : to.row) >= board.rows/2) {
          blocked?.set(id,'落点限己方半场');
          return;
        }
        const group = conditions?.get(id);
        if (group && !(group.any ? group.cells.some(satisfies) : group.cells.every(satisfies))) {
          if (blocked) {
            const failed = group.cells.filter(c=>!satisfies(c)).map(c=>{
              const pos = destination(c);
              if (!playable(pos)) return '条件格不可用';
              const name = c.type && pieceTypes.find(t=>t.id===c.type)?.name;
              return square(pos) + ' ' + ({
                empty:'须为空',occupied:'须有棋子',friend:'须有己方棋子',enemy:'须有敌方棋子',
                notEnemy:'不能有敌子',notFriend:'不能有己子',type:'须有'+name,notType:'不能有'+name
              })[c.kind];
            });
            blocked.set(id,failed.join(group.any?' 或 ':'，'));
          }
          return;
        }
        if (victim || !found.has(id)) found.set(id,{to,victim,hits});
      }
      if (jumpCapture) {
        for (const d of range.dirs) {
          const middle = boardTopology.step(origin,direction(d));
          const landing = boardTopology.step(origin,direction(d),2);
          const victim = occupied.get(key(middle));
          if (playable(middle) && enemy(piece,victim) && empty(landing)) add(landing,victim);
        }
        return;
      }
      const pierce=capture&&!threat&&rule.mode==='pierce';
      const options=rule.pierce;
      function inspect(to,occupant) {
        if (!pierce) {
          if (capture ? enemy(piece,occupant) : !occupant) add(to,occupant);
          return;
        }
        if (occupant ? !enemy(piece,occupant)||options?.end===false : options?.empty===false) return;
        const hits=[];
        for (const c of between(origin,to)) {
          if (!playable(c)) return;
          const p=occupied.get(key(c));
          if (!p) continue;
          if (enemy(piece,p)) {
            if (options?.path!==false) hits.push(p);
          } else if (!friendly(p)||options?.friend===false) {
            blocked?.set(key(to),square(c)+' 有棋子阻挡');
            return;
          }
        }
        if (occupant) hits.push(occupant);
        if (hits.length) add(to,occupant||hits[0],hits);
      }
      const path = range.path;
      function accepts(screens) {
        if (!path) return range.jump || screens === 0;
        return path.op === 'min' ? screens >= path.count :
          path.op === 'max' ? screens <= path.count : screens === path.count;
      }
      function canPass(p,screens) {
        if (!path) return range.jump;
        if (path.op !== 'min' && screens > path.count) return false;
        if (path.side === 'friend' && !friendly(p)) return false;
        if (path.side === 'enemy' && !enemy(piece,p)) return false;
        return !path.type || p.type === path.type;
      }
      const directions = range.unlimited ? [...new Set([...range.dirs,...range.unlimited])] : range.dirs;
      const limit = d => range.unlimited?.includes(d) ? 24 : range.distance;
      for (const d of directions) {
        let screens = 0, stop;
        const last = limit(d);
        for (let n = 1; n <= last; n++) {
          const to = boardTopology.step(origin,direction(d),n);
          if (!playable(to)) break;
          const occupant = occupied.get(key(to));
          // An occupied destination counts as a screen only for farther cells.
          if (!stop && accepts(screens)) inspect(to,occupant);
          else if (blocked && !skipped?.has(key(to)) && (capture ? enemy(piece,occupant) : !occupant)) {
            const reason = stop || '沿途须'+({eq:'恰好',min:'至少',max:'至多'})[path.op]+path.count+'枚棋子，当前有'+screens+'枚';
            blocked.set(key(to),reason);
          }
          if (!occupant || stop) continue;
          screens++;
          if (!canPass(occupant,screens)) {
            if (!blocked) break;
            stop = !path ? square(to)+' 有棋子阻挡' :
              path.op!=='min' && screens>path.count ? '沿途棋子超过 '+path.count+' 枚' :
              square(to)+' 的棋子不符合沿途条件';
          }
        }
      }
      for (const offset of range.offsets) {
        const to = destination(offset);
        if (!playable(to)) continue;
        // An offset may predate a longer ray. It cannot bypass path checks
        // or holes when the same destination now lies on that ray.
        const steps = boardTopology.distance(origin,to);
        if (directions.some(d => {
          if (steps > limit(d)) return false;
          const point = boardTopology.step(origin,direction(d),steps);
          return point.row === to.row && point.col === to.col;
        })) continue;
        const {row,col}=offset;
        if (!hex && range.blockHorseLeg && Math.abs(row*col)===2) {
          const leg=destination({row:Math.trunc(row/2),col:Math.trunc(col/2)});
          if (!empty(leg)) {
            blocked?.set(key(to),square(leg)+' 须为空');
            continue;
          }
        }
        inspect(to,occupied.get(key(to)));
      }
      if (!capture && range===rule.move && rule.doubleStep && !hex && range.dirs.includes(2) && data.double.includes(key(piece)) && accepts(0)) {
        const middle = boardTopology.step(origin,direction(2));
        const to = boardTopology.step(origin,direction(2),2);
        if (empty(middle) && empty(to)) add(to);
      }
    }
    if (pass!=='threat') {
      if (pass!=='attack') trace(rule.move,false);
      if (rule.mode !== 'none') trace(rule.mode === 'same' ? rule.move : rule.capture,true);
      for (const c of rule.conditional||[]) {
        const inactive=inArea(c.when,piece.side,piece)?null:c.when;
        if (inactive && !blocked) continue;
        if (c.use!=='capture' && pass!=='attack') trace(c.range,false,null,inactive);
        if (c.use!=='move') trace(c.range,true,null,inactive);
      }
      if (rule.specials) addSpecials(piece,found,blocked,pass==='attack');
      // Filter actual victims, including remote takes and every hit on a piercing move.
      const filter=rule.targets;
      if (filter) for (const [id,t] of found) {
        if (!t.victim) continue;
        const denied=(t.hits||[t.victim]).find(p=>filter.types.includes(p.type)!==(filter.mode==='only'));
        if (!denied) continue;
        found.delete(id);
        blocked?.set(id,nameOf(piece.type)+'不能吃'+nameOf(denied.type));
      }
    }
    if (pass==='attack'||pass==='threat') {
      for (const t of rule.threats||[]) trace(t.range,true,t);
    }
    if (match.limits?.length && pass!=='threat') for(const [id,t] of found){
      const reason=restriction(piece.side,t.victim?'capture':'move',piece.type,t.to);
      if (reason) { found.delete(id); blocked?.set(id,reason); }
    }
    if (pass==='legal' && (protect||threats)) {
      for (const [id,target] of found) {
        const move={from:cell(piece),to:target.to};
        if (variants(move,piece,target).next().done) {
          found.delete(id);
          blocked?.set(id,rejection || '走后己方核心棋子会受攻击');
        }
      }
    }
    if (blocked) for (const id of found.keys()) blocked.delete(id);
    // Filter the actual result so an overlapping jump capture takes priority
    // over a non-capturing move to the same empty square, just as in play.
    if (preview) {
      for (const [id,target] of found) if (!!target.victim !== (preview === 'capture')) found.delete(id);
    }
    return found;
  }

  const rank = c => turn==='white'?c.row:board.rows-1-c.row;
  function matches(event, triggers, piece, from) {
    if (!triggers.includes(event.when)) return false;
    if (event.camp) return !!from && Math.min(rank(from),rank(piece))<event.camp.depth;
    if (event.when !== 'enter') return true;
    const owner=event.ownership==='own'?turn:event.ownership==='enemy'?other(turn):undefined;
    return regions.some(r=>(event.ownership?r.owner===owner:r.id===event.region) &&
      r.cells.some(c=>key(c)===key(piece)) && (!from||!r.cells.some(c=>key(c)===key(from))));
  }

  function moveTriggers(move,type,victim,special) {
    if (move.action==='recall') return [];
    if (victim && !special && rules[type].mode==='ranged') return ['capture'];
    const triggers = [move.from?'move':'deploy','enter'];
    if (victim) triggers.push('capture');
    if (move.to.row === (turn==='white'?0:board.rows-1)) triggers.push('edge');
    return triggers;
  }

  function choices(move,type,target) {
    const events = rules[type].events;
    if (!events.some(e=>e.alternatives||e.camp?.optional)) return [];
    const triggers = moveTriggers(move,type,target?.victim,target?.special);
    let last;
    for (const e of events)
      if (e.effect==='promote' && matches(e,triggers,move.to,move.from)) last=e;
    if (!last) return [];
    const options=[last.type,...(last.alternatives||[])];
    if (last.camp?.optional && rank(move.to)>=last.camp.force && !options.includes(type)) options.push(type);
    return options.length>1 ? options : [];
  }

  function promotionOptions(move) {
    if (move.action==='recall') return [];
    const source=move.from ? occupied.get(key(move.from)) : pieceTypes.find((_,i)=>action(turn,i)===move.action);
    if (!source || !rules[move.from?source.type:source.id].events.some(e=>e.alternatives||e.camp?.optional)) return [];
    const target=move.from && targets(source,undefined,undefined,'raw').get(key(move.to));
    if (move.from && !target) return [];
    return Array.from(variants(move,source,target),m=>m.visualPromotion).filter(Boolean);
  }

  // Replay on an isolated board including trigger effects, but stop before
  // evaluating the next player's replies: they would recurse here.
  let rejection;
  function permits(move) {
    if (!protect && !threats) return true;
    const copy={...data,bonus:{...data.bonus},hands:structuredClone(data.hands),returned:data.returned?.slice()};
    const result=position(turn,pieces.map(p=>({...p})),copy).play(move,true);
    rejection=result.message;
    return result.valid;
  }

  function* variants(move,piece,target) {
    const options = choices(move,move.from?piece.type:piece.id,target);
    if (!options.length) {
      if (permits(move)) yield move;
    } else for (const visualPromotion of options) {
      const candidate={...move,visualPromotion};
      if (permits(candidate)) yield candidate;
    }
  }

  // Identical gate for the legal move list, hover preview and submissions.
  function placement(to,type) {
    if (!empty(to)) return {error:'请选择空格。'};
    if (match.limits?.length) {
      const error=restriction(turn,'place',type,to);
      if (error) return {error,forbidden:true};
    }
    const rule=rules[type], drop=rule.drop, b=drop?.bracket;
    if (drop?.excludeRanks && rank(to)<drop.excludeRanks) return {error:'对方底线起 '+drop.excludeRanks+' 行禁止落子。'};
    if (drop?.uniqueFile && pieces.some(p=>p.side===turn&&p.type===type&&p.col===to.col))
      return {error:'同列已有己方同种棋子。'};
    const zone=rule.action ? drop?.area : zoneFor(rule);
    if (!inArea(zone,turn,to)) return {error:'落点限'+areaLabel(zone)};
    const {hits,ends}=b?lines().bracket(to,b,type):{hits:[],ends:[]};
    if (b && !b.optional && !hits.length) return {error:'需要在指定方向夹住符合条件的敌子。'};
    if (hits.length && b.effect==='hand' && !hasHand(turn)) return {error:'请先为当前方添加棋盒。'};
    if (protect && hits.some(p=>p.type===match.royal)) return {error:'不能夹取受保护的核心棋子。'};
    const error=match.line?.forbidden && lines().forbidden(to,hits,b?.effect);
    return {hits,ends,error,forbidden:!!error};
  }

  function* legal() {
    if (state.winner) return;
    for (const piece of pieces) {
      if (piece.side !== turn) continue;
      for (const target of targets(piece,undefined,undefined,'raw').values())
        yield* variants({from:cell(piece),to:target.to},piece,target);
      if (canRecall(piece)) {
        const move={to:cell(piece),action:'recall'};
        if (permits(move)) yield move;
      }
    }
    for (const [index] of pieceTypes.entries()) yield* drops(index);
  }

  function* drops(index,blocked) {
    const type=pieceTypes[index];
    if (!type||!available(turn,type.id)) return;
    for (let row=0; row<board.rows; row++) for (let col=0; col<board.cols; col++) {
      const to = {row,col};
      if (!empty(to)) continue;
      const result=placement(to,type.id);
      if (result.forbidden) blocked?.set(key(to),result.error);
      if (!result.error) yield* variants({to,action:action(turn,index)},type);
    }
  }

  function moves() {
    // Match the sandbox's maximum number of hints/search candidates. A player
    // can still submit another legal move on very large boards.
    const result = [];
    for (const move of legal()) {
      result.push(move);
      if (result.length === 10000) break;
    }
    if (match.line && singlePlacement()) return result.map(move=>({move,value:lines().priority(move.to)}))
      .sort((a,b)=>b.value-a.value).map(r=>r.move);
    return result;
  }

  function scoreText(scores) {
    const label=s=>project.ui.sideLabels?.[s]||(s==='black'?'黑方':'白方');
    return label('black')+' '+scores.black+'  :  '+scores.white+' '+label('white');
  }

  function singlePlacement() {
    const active=pieceTypes.filter(t=>available(turn,t.id));
    if (active.length!==1||rules[active[0].id].action!=='place') return;
    if (pieces.some(p=>p.side===turn && !neutral.has(p.type) && (mobile(rules[p.type])||canRecall(p)))) return;
    return action(turn,pieceTypes.indexOf(active[0]));
  }

  function view() {
    const auto=singlePlacement();
    const boxed=side=>project.ui.handSides?.includes(side)??false;
    const choices=auto?[]:pieceTypes.flatMap((t,i)=>direct(t.id)&&!boxed(turn)?[{
      action:action(turn,i),label:'落下'+(t.name.trim()||t.id),interaction:'place'
    }]:[]);
    const zones = ['black','white'].flatMap(side => {
      const items = pieceTypes.flatMap((type,index) => {
        if (!available(side,type.id) || direct(type.id)&&!boxed(side)) return [];
        const id = action(side,index);
        return [{id,label:type.name.trim() || type.id, piece:{type:type.id,side},
          ...(unlimited(side,type.id) ? {} : {count:count(side,type.id)}),
          action:id, interaction:'place'}];
      });
      const label = project.ui.sideLabels?.[side] || (side === 'black' ? '黑方' : '白方');
      return items.length ? [{id:'hand-'+side,label:label+'手牌',owner:side,items}] : [];
    });
    const cap=match.limits?.find(l=>l.measure==='own'&&l.action==='place'&&l.op==='gte'&&!l.countType&&!l.countRegion&&!l.region&&!l.type);
    const total=cap&&pieces.filter(p=>p.side===turn&&!neutral.has(p.type)).length;
    const message = [
      !state.winner&&cap&&('已上场 '+total+'/'+cap.value+' 子。'),
      ...(!state.winner&&match.limits?.length?limitsFor(turn).filter(l=>l.action==='place'&&l.region&&l.measure==='ply'&&l.op==='lt').map(l=>
        '前 '+l.value+' 手「'+regions.find(r=>r.id===l.region).name+'」禁止'+(l.type?nameOf(l.type):'')+'落子。'):[]),
      data.reason || (data.check && !state.winner ? (protect?'将军 · 请先解除威胁':'核心棋子受到攻击') : ''),
      !state.winner && data.warning,
      !state.winner && data.passed,
      match.score && scoreText(lines().scores()),
      data.extra ? '额外行动' : '',
      !state.winner && !auto && zones.some(z => z.owner === turn) ? cap&&total>=cap.value?'已达上限，请移动场上棋子。': '从棋盒拖到空格，或点选棋子再落子。' : '',
      pieces.some(canRecall) ? '将己方棋子拖回棋盒会消耗一步。' : ''
    ].filter(Boolean).join(' ');
    const details=[];
    if (match.showCounts) {
      const rows=['white','black'].map(side=>{
        const counts=new Map();
        for(const p of pieces) if(p.side===side&&!neutral.has(p.type)) counts.set(p.type,(counts.get(p.type)||0)+1);
        const label=project.ui.sideLabels?.[side]||(side==='white'?'白方':'黑方');
        return label+'：'+pieceTypes.filter(t=>!t.neutral).map(t=>t.name+' '+(counts.get(t.id)||0)).join(' · ');
      });
      if(match.quiet) rows.push((match.reset?.length?'连续无进展':'连续未吃子')+'：'+(data.quiet||0)+' / '+2*match.quiet+' 手');
      details.push({title:match.quiet?'兵力与和棋计数':'场上兵力',text:rows.join('\n')});
    }
    return {zones,choices,interaction:auto?'place':'move',message,...(details.length?{details}:{})};
  }

  function evaluate(side) {
    if (match.line) return lines().potential(side);
    if (match.score) {
      const points=lines().scores();
      return (points[side]-points[other(side)])*(match.score.order==='less'?-1:1);
    }
    let score = 0;
    for (const piece of pieces) {
      if (neutral.has(piece.type)) continue;
      const move = rules[piece.type].move;
      const mobility = !mobile(rules[piece.type])?0:move.dirs.filter(d=>!move.unlimited?.includes(d)).length * Math.min(move.distance,5)
        + (move.unlimited?.length || 0)*5 + move.offsets.length;
      score += (piece.side === side ? 1 : -1) * (100 + mobility * 2);
    }
    // Treat an unlimited box as one board's worth of reserves. Keep scores
    // finite even when both sides have unlimited pieces.
    const reserve = (s,id) => unlimited(s,id) ? board.rows*board.cols-holes.size : count(s,id);
    for (const type of pieceTypes) score += 90 * (reserve(side,type.id)-reserve(other(side),type.id));
    return score;
  }

  let winner = null;
  function forget(p) {
    data.double = data.double.filter(k => k !== key(p));
    if (data.fresh) data.fresh=data.fresh.filter(k=>k!==key(p));
  }

  function remove(p) {
    const index = pieces.indexOf(p);
    if (index !== -1) pieces.splice(index,1);
    forget(p);
  }

  // A trigger sees the original piece type for the entire action. Effects
  // resolve in panel order without recursively firing on their own result.
  function fire(piece, triggers, from, selected) {
    const side = piece.side, dead = triggers.includes('death');
    let returnToHand = false;
    for (const event of rules[piece.type].events) {
      if (!matches(event,triggers,piece,from)) continue;
      if (event.effect === 'again' && !(data.extra && side === turn)) data.bonus[side] = true;
      if (event.effect === 'promote' && (!dead || hasHand(side))) {
        if (event.camp?.optional && selected===piece.type && rank(piece)>=event.camp.force) continue;
        piece.type = event.alternatives?.includes(selected) ? selected : event.type;
        if (dead) returnToHand = true;
      }
      if (event.effect === 'hand') returnToHand = true;
      if (!winner && event.effect === 'win') winner = side;
      if (!winner && event.effect === 'lose') winner = other(side);
    }
    if (returnToHand && hasHand(side)) {
      if (!dead) remove(piece);
      store(piece);
      return true;
    }
    return false;
  }

  function begin(side) {
    for (const piece of [...pieces]) {
      if (piece.side === side && !neutral.has(piece.type)) fire(piece,['start']);
    }
  }

  function result(next, message) {
    return {valid:true, pieces, turn:next, winner, data:{...state.data,visual:data}, message};
  }

  // A position includes rights, not identities. A previous move matters
  // only if it enables a legal reply (e.g. a pinned pawn cannot take).
  function positionKey() {
    const codes=new Map(pieceTypes.map((t,i)=>[t.id,2*i+1]));
    const cells=Array(board.rows*board.cols).fill(0);
    const rights=[];
    let last;
    for (const p of pieces) {
      cells[key(p)]=codes.get(p.type)+(p.side==='black'?1:0);
      if (!mobile(rules[p.type])) continue;
      const set=rules[p.type].specials;
      if (!set?.length) continue;
      if (data.last && !last && p.side===turn && set.some(s=>s.last && startsHere(p,s))) {
        for (const t of targets(p,undefined,undefined,'raw').values()) {
          if (t.special?.last && !variants({from:cell(p),to:t.to},p,t).next().done) {
            last=data.last;
            break;
          }
        }
      }
      // Rights can persist while a path is blocked or the mover is in check.
      let mask=0;
      for (const [i,s] of set.entries()) {
        if (!(s.first||s.partnerFirst) || !startsHere(p,s)) continue;
        for (const flip of s.mirror?[1,-1]:[1]) {
          if (s.partnerFirst && s.at) {
            const at=relative(p,s.at,flip);
            const partner=playable(at) && occupied.get(key(at));
            if (!partner || !data.fresh?.includes(key(at)) || (s.type && s.type!==partner.type) ||
                (s.kind==='link')!==(p.side===partner.side)) continue;
          }
          mask |= 1 << (i*2+(flip===1?0:1));
        }
      }
      if (mask) rights.push([key(p),mask]);
    }
    const reserve = ['white','black'].flatMap(side=>pieceTypes.map(t=>count(side,t.id)));
    const phase=match.limits?.filter(l=>l.measure==='ply');
    if (phase?.length) rights.push(['ply',Math.min(data.ply??state.history.length,1+Math.max(...phase.map(l=>l.value)))]);
    return cells.map(n=>String.fromCharCode(n+65)).join('')+
      JSON.stringify([turn,rights.sort(),data.double.slice().sort(),last,
        reserve.some(Boolean)?reserve:null,+data.extra,+data.bonus.white,+data.bonus.black]);
  }

  // Inspect exchanges only after a repetition. Work on private boards, never
  // mutate the live state or let a search probe append to the match history.
  function captures(p) {
    return [...targets(p,undefined,undefined,'raw').values()].filter(t=>t.victim &&
      t.victim.type!==match.royal && permits({from:cell(p),to:t.to}));
  }

  function chasePairs(side) {
    const policy=match.pursuit;
    const pairs=new Map();
    for (const p of pieces) {
      if (p.side!==side || policy.exempt.includes(p.type)) continue;
      for (const t of captures(p)) {
        const v=t.victim;
        if (policy.homeSafe.includes(v.type) && inArea({kind:'home'},v.side,v)) continue;
        // An equal trade is possible only when the target is actually able
        // to take back (e.g. a pinned rook or a blocked horse is not).
        if (v.type===p.type && position(v.side).captures(v).some(reply=>reply.victim===p)) continue;
        if (!(policy.priority.includes(v.type) && policy.attackers.includes(p.type))) {
          const boardCopy=pieces.map(pc=>({...pc}));
          const copy={...data,bonus:{...data.bonus},hands:structuredClone(data.hands),returned:data.returned?.slice()};
          const take=position(side,boardCopy,copy).play({from:cell(p),to:t.to},true);
          if (!take.valid) continue;
          const reply=position(v.side,boardCopy,copy);
          if (boardCopy.some(pc=>pc.side===v.side && reply.captures(pc).some(x=>x.victim.id===p.id))) continue;
        }
        if (!pairs.has(v.id)) pairs.set(v.id,new Set());
        pairs.get(v.id).add(p.id);
      }
    }
    return pairs;
  }

  // Trace entries record the position dictionary index, signed side/check
  // flag, and reversible displacement. Walk back to follow a physical piece
  // even when two pieces of its type exchange places during the cycle.
  function perpetual(cycle,side) {
    const policy=match.pursuit;
    const own=cycle.filter(step=>(step[1]>0?'white':'black')===side);
    if (!own.length) return 0;
    if (policy.check && own.every(step=>Math.abs(step[1])===2)) return 2;
    if (!policy.chase || own.some(step=>Math.abs(step[1])===2)) return 0;
    let after=pieces, common;
    for (let i=cycle.length-1;i>=0;i--) {
      const [,flag,from,to]=cycle[i];
      const actor=flag>0?'white':'black';
      const moved=after.find(p=>key(p)===to);
      if (from<0 || !moved || moved.side!==actor || after.some(p=>key(p)===from)) return 0;
      const before=after.map(p=>p===moved?{...p,row:Math.floor(from/board.cols),col:from%board.cols}:p);
      if (actor===side) {
        const now=position(side,after).chasePairs(side);
        if (!now.size) return 0;
        const prior=position(side,before).chasePairs(side);
        common=[...(common||now.keys())].filter(id=>now.has(id) &&
          [...now.get(id)].some(attacker=>!prior.get(id)?.has(attacker)));
        if (!common.length) return 0;
      }
      after=before;
    }
    return common?.length?1:0;
  }

  // Position counts alone suffice for an automatic repetition draw. When
  // assigning blame, require the same sequence, including the warning lap.
  function cycleLength(trail,occurrences) {
    const end=trail.length-1;
    for (let length=1;length*(occurrences-1)<=end;length++) {
      if (trail[end-length][0]!==trail[end][0]) continue;
      const start=end-length*(occurrences-1);
      let i=end-length;
      while (i>=start && trail[i][0]===trail[i+length][0]) i--;
      if (i<start) return length;
    }
    return 0;
  }

  function adjudicate(visits) {
    const policy=match.pursuit;
    let loser, offense;
    if (policy) {
      const trail=data.trail;
      let cycle;
      if (policy.check && !policy.chase && !policy.warn) {
        // With checking alone, identical positions can recur via different routes.
        const repeats=trail.filter(step=>step[0]===trail[trail.length-1][0]);
        const first=repeats[repeats.length-match.repeat];
        cycle=first?trail.slice(trail.indexOf(first)+1):[];
      } else {
        const length=cycleLength(trail,match.repeat);
        if (!length) return;
        visits=match.repeat;
        if (policy.warn && cycleLength(trail,match.repeat+1)) visits++;
        cycle=trail.slice(-length*(match.repeat-1));
      }
      const a=perpetual(cycle,'white'), b=perpetual(cycle,'black');
      if (a!==b) {
        loser=a>b?'white':'black';
        offense=Math.max(a,b)===2?'长将':'长捉';
      }
    }
    const label=loser && (project.ui.sideLabels?.[loser] ||
      (loser==='black'?'黑方':pieceTypes.some(t=>t.shape==='xiangqi')?'红方':'白方'));
    if (policy?.warn && visits===match.repeat) {
      data.warning=loser?label+offense+'，再循环一次判负':'局面重复，再循环一次和棋';
      return;
    }
    winner=loser?other(loser):'draw';
    data.reason=loser?label+offense+'判负':'局面重复 '+visits+' 次，和棋';
  }

  function repetition(game,step) {
    if (match.pursuit && step?.captured && !captureToHand && !recall && !data.returned?.length &&
        !pieceTypes.some(t=>available('white',t.id)||available('black',t.id))) {
      data.positions=[];
      data.visits=[];
      data.trail=[];
    }
    const id=game.positionKey();
    const history=data.positions || [];
    const visits=data.visits||[];
    let index=history.indexOf(id);
    let start=0;
    if (index!==-1) {
      data.visits=visits.slice();
      data.visits[index]=(visits[index]||1)+1;
    } else {
      // Count duplicate positions only once, and bound distinct positions for
      // exceptionally long games to stay within the portable state budget.
      let size=id.length;
      start=history.length;
      while (start>0 && (size+=history[start-1].length+8)<=28000) start--;
      data.positions=[...history.slice(start),id];
      data.visits=[...visits.slice(start),1];
      index=data.positions.length-1;
    }
    if (match.pursuit) {
      // Keep a bounded window for custom games without a quiet-move limit.
      const trail=(data.trail||[]).slice(-479);
      if (start) for (let i=0;i<trail.length;i++) trail[i]=[trail[i][0]-start,...trail[i].slice(1)];
      const flag=(turn==='white'?1:-1)*(data.check?2:1);
      data.trail=[...trail,[index,flag,step?.from??-1,step?.to??-1]];
      delete data.warning;
    }
    if (data.visits[index]>=match.repeat) adjudicate(data.visits[index]);
  }

  function insufficient() {
    const material=match.material;
    if (!material || !match.royal || !['white','black'].every(side=>
        pieces.filter(p=>p.side===side && p.type===match.royal).length===1 &&
        !pieceTypes.some(t=>available(side,t.id)))) return false;
    const rest=pieces.filter(p=>p.type!==match.royal);
    if (!rest.length) return true;
    if (material.passive && rest.every(p=>material.passive.includes(p.type))) return true;
    if (rest.length===1 && material.single.includes(rest[0].type)) return true;
    const color=p=>(p.row+p.col)%2;
    return !hex && rest.every(p=>material.sameColor.includes(p.type)&&color(p)===color(rest[0]));
  }

  function finish(next,step) {
    delete data.passed;
    if (winner && !match.quiet) return;
    let game=position(next);
    if (!winner && match.royal) data.check=game.attacked(next);
    if (step && match.quiet) {
      if (step.reset) {
        data.quiet=0;
        delete data.checks;
      } else {
        const capped=data.check && turn!==next && match.checkLimit!==undefined;
        const n=capped?(data.checks?.[turn]||0)+1:0;
        if (capped) data.checks={...data.checks,[turn]:n};
        if (!capped || n<=match.checkLimit) data.quiet=(data.quiet||0)+1;
      }
    }
    if (winner) return;
    let stuck=game.legal().next().done;
    if (stuck && match.stuck==='pass' && !(data.check && match.royal && match.mate!==false)) {
      const skipped=next;
      next=other(next);
      begin(next);
      if (winner) return next;
      game=position(next);
      if (match.royal) data.check=game.attacked(next);
      stuck=game.legal().next().done;
      if (!stuck) data.passed=(project.ui.sideLabels?.[skipped]||(skipped==='black'?'黑方':'白方'))+'无合法行动，自动跳过';
    }
    if (stuck) {
      if (data.check && match.royal && match.mate!==false) {
        winner=other(next);
        data.reason='将死';
      } else if (match.stuck==='pass'||match.stuck==='score') {
        const {white,black}=game.scores();
        winner=!match.score||white===black?'draw':(white>black)===(match.score.order==='more')?'white':'black';
        data.reason=(match.stuck==='pass'?'双方均无合法行动':'无合法行动')+
          (winner==='draw'?'，和棋':match.score.order==='more'?'，高分获胜':'，低分获胜');
      } else if (match.stuck==='manual') {
        data.warning='无合法行动，可悔棋或重新开始。';
      } else {
        winner=match.stuck==='lose'?other(next):match.stuck==='win'?next:'draw';
        if (match.royal||match.stuck) data.reason=winner==='draw'?'无合法行动，和棋':
          match.royal && match.stuck==='lose' && !data.check?'困毙':'无合法行动';
      }
    } else if (insufficient()) {
      winner='draw';
      data.reason='子力不足，和棋';
    } else {
      if (match.repeat) repetition(game,step);
      if (!winner && match.quiet && data.quiet>=2*match.quiet) {
        winner='draw';
        data.reason=match.quiet+' 回合无进展，和棋';
      }
    }
    return next;
  }

  function setupIssue() {
    if (!match.setup) return;
    if (match.royal && ['white','black'].some(side=>pieces.filter(p=>p.side===side&&p.type===match.royal).length!==1))
      return '双方各需一枚核心棋子「'+nameOf(match.royal)+'」';
    for (const p of pieces) {
      const rule=rules[p.type];
      if (mobile(rule) && !inArea(rule.zone,p.side,p)) return nameOf(p.type)+' 的初始位置限'+areaLabel(rule.zone);
      if (mobile(rule) && rule.move.homeHalf && !inArea({kind:'home'},p.side,p)) return nameOf(p.type)+' 的初始位置限己方半场';
      const setup=rule.placement;
      if (!setup) continue;
      const rank=p.side==='white'?board.rows-1-p.row:p.row;
      const same=other=>other.type===p.type&&other.side===p.side;
      if (setup.limit && pieces.filter(same).length>setup.limit)
        return '每方最多摆放 '+setup.limit+' 枚「'+nameOf(p.type)+'」';
      if (setup.cells && !setup.cells.some(c=>c.row===rank&&c.col===p.col))
        return nameOf(p.type)+' 不能摆在 '+String.fromCharCode(97+p.col)+(board.rows-p.row);
      if (setup.homeFile && rank<board.rows/2 && pieces.some(q=>q!==p && same(q) && p.col===q.col &&
          inArea({kind:'home'},q.side,q))) return nameOf(p.type)+' 在己方半场每列最多一枚';
    }
    // A puzzle can start in check, but the side which just moved must be safe.
    return danger(other(turn),true);
  }

  function initial() {
    const issue=setupIssue();
    if (issue) throw new Error('初始布局无效：'+issue+'。');
    begin(turn);
    if (match.line) {
      const wins=['white','black'].filter(s=>{
        const game=position(s);
        return pieces.some(p=>p.side===s&&game.won(p));
      });
      if (wins.length) {
        winner=wins.length>1?'draw':wins[0];
        data.reason='初始布局已连珠';
      }
    }
    return result(finish(turn)??turn);
  }

  function play(move, probe=false) {
    const invalid = message => ({valid:false,message});
    if (state.winner || !playable(move.to)) return invalid('该位置不可用。');
    let mover, victim, target, drop, placed;
    if (move.action === 'recall') {
      mover = occupied.get(key(move.to));
      if (move.from || !canRecall(mover) || protect && mover.type===match.royal)
        return invalid('只能收回允许回到棋盒的己方棋子。');
    } else if (move.from) {
      if (move.action || !playable(move.from)) return invalid('起点无效。');
      mover = occupied.get(key(move.from));
      if (!mover || mover.side !== turn) return invalid('请先选择己方棋子。');
      target = targets(mover,undefined,undefined,'raw').get(key(move.to));
      if (!target) {
        const blocked=new Map();
        targets(mover,undefined,blocked,'raw');
        return invalid(blocked.get(key(move.to)) || '这一步不符合棋子的移动或吃子规则。');
      }
      victim = target.victim;
      if (protect && (victim?.type===match.royal || target.hits?.some(p=>p.type===match.royal))) return invalid('不能直接吃掉核心棋子。');
    } else {
      if (move.action===undefined) move={...move,action:singlePlacement()};
      drop = pieceTypes.find((_,i) => action(turn,i) === move.action);
      if (!drop || !available(turn,drop.id)) return invalid('请先选择棋子或手牌。');
      placed=placement(move.to,drop.id);
      if (placed.error) return invalid(placed.error);
    }
    const type=drop?.id ?? mover.type;
    const options=move.action==='recall'?[]:choices(move,type,target);
    if (options.length ? !options.includes(move.visualPromotion) : move.visualPromotion!==undefined)
      return invalid('请选择有效的升变目标。');
    const victims=target?.hits || (victim?[victim]:[]);
    const triggers = moveTriggers(move,type,victim,target?.special);
    if (match.limits?.some(l=>l.measure==='ply')) data.ply=(data.ply??state.history.length)+1;
    if (move.action==='recall') {
      remove(mover);
      store(mover);
    } else if (drop) {
      if (!unlimited(turn,type)) data.hands[turn][type]--;
      mover = {id:takeId(move.action),type,side:turn,...cell(move.to)};
      pieces.push(mover);
      const b=rules[type].drop?.bracket;
      for (const p of placed.hits) {
        if (b.effect==='remove'||b.effect==='hand') {
          remove(p);
          if (b.effect==='hand') store({...p,side:turn});
          else fire(p,['death']);
        } else {
          forget(p);
          p.side=turn;
          if (b.effect==='convert') p.type=b.convert;
        }
      }
    } else {
      for(const p of victims) remove(p);
      if (triggers.includes('move')) {
        forget(mover);
        Object.assign(mover,cell(move.to));
      }
      if (target.partner) {
        forget(target.partner);
        Object.assign(target.partner,cell(target.bring));
      }
    }
    if (rememberLast) data.last=triggers.includes('move')?[key(move.from),key(move.to)]:undefined;
    if (move.action !== 'recall') fire(mover,triggers,move.from,move.visualPromotion);
    const gains=[];
    for(const p of victims) {
      if (fire(p,['death']) || !captureToHand || !hasHand(turn)) continue;
      const type=rules[p.type].capturedAs||p.type;
      store({...p,type,side:turn});
      gains.push(type);
    }
    if (protect||threats) {
      const reason=position(turn).danger(turn);
      if (reason) return invalid(reason);
    }
    if (drop && rules[type].drop?.noMate && protect && match.mate!==false && pieces.includes(mover)) {
      const reply=position(other(turn));
      if (reply.attacked(other(turn)) && reply.legal().next().done)
        return invalid('禁止直接落子将死对方。');
    }
    if (probe) return {valid:true};
    if (!winner && match.line && move.action!=='recall') {
      const game=position(turn);
      const changed=[mover,...(placed?.hits||[]),...(target?.partner?[target.partner]:[])];
      if (changed.some(p=>pieces.includes(p)&&game.won(p))) {
        winner=turn;
        data.reason=match.line.length+' 连获胜';
      }
    }
    const extra = data.bonus[turn] && !data.extra;
    data.bonus[turn] = false;
    data.extra = extra;
    let next = extra ? turn : other(turn);
    if (!extra && !winner) begin(next);
    const alive = side => pieces.some(p => p.side === side && !neutral.has(p.type)) || pieceTypes.some(t => available(side,t.id));
    if (!winner && !match.score && match.stuck!=='pass' && match.stuck!=='manual' && !match.line) {
      const white = alive('white'), black = alive('black');
      if (!white || !black) winner = white ? 'white' : black ? 'black' : 'draw';
    }
    if (!winner && extra && position(next).legal().next().done) {
      data.extra = false;
      next = other(turn);
      begin(next);
    }
    const reversible=move.from && !victim && !target?.partner && mover.type===type && pieces.includes(mover);
    const capture=!!victim||!!placed?.hits.length;
    next=finish(next,{captured:capture,reset:capture||match.reset?.includes(type),from:reversible?key(move.from):-1,to:key(move.to)})??next;
    const name = pieceTypes.find(t => t.id === type).name;
    const coord = c => String.fromCharCode(97+c.col) + (board.rows-c.row);
    const text = move.action === 'recall' ? name + ' ' + coord(move.to) + ' 收回棋盒'
      : name + ' ' + (move.from ? coord(move.from) + (victim ? ' × ' : ' → ') : '放置 ') + coord(move.to);
    const gain = gains.length ? ' · ' + gains.map(id=>pieceTypes.find(t=>t.id===id).name).join('、') + '转入己方棋盒' : '';
    const promoted = mover.type!==type ? ' 升变为' + pieceTypes.find(t=>t.id===mover.type).name : options.length?' 不升变':'';
    const special = target?.special ? ' · '+target.special.name : '';
    const impact=placed?.hits.length?' · '+({flip:'翻转',remove:'移除',hand:'收取',convert:'转换'}[rules[type].drop.bracket.effect])+placed.hits.length+' 枚':'';
    const status = data.reason || data.passed || data.warning || (data.check && !winner?'将军':'');
    return result(next,text+special+promoted+(victims.length>1?' · 吃 '+victims.length+' 枚':'')+gain+impact+(data.extra && !winner ? ' · 再动' : '')+(status?' · '+status:''));
  }

  return {placement,drops,won:c=>lines().won(c),scores:()=>lines().scores(),promotionOptions,targets,legal,moves,view,evaluate,initial,play,attacked,danger,captures,chasePairs,setupIssue,positionKey};
}
