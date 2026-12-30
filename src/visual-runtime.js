// Shared by the trusted editing preview and the scripted rule worker.
// No imports, generated function source, or project values interpolated into code.
export default function visualGame(project, state, boardTopology) {
  const {board, pieceTypes, regions} = project;
  const {pieces: rules, hands, infinite, recall, captureToHand} = project.rules.visual;
  const {pieces, turn} = state;
  const neutral = new Set(pieceTypes.filter(t => t.neutral).map(t => t.id));
  const key = c => c.row * board.cols + c.col;
  const holes = new Set((board.holes || []).map(key));
  const playable = c => boardTopology.contains(c) && !holes.has(key(c));
  const occupied = new Map(pieces.map(p => [key(p),p]));
  const empty = c => playable(c) && !occupied.has(key(c));
  const other = side => side === 'white' ? 'black' : 'white';
  const cell = p => ({row:p.row,col:p.col});
  const hex = boardTopology.kind === 'hex';
  const data = state.data.visual || {
    hands: structuredClone(hands),
    bonus: {white:false, black:false},
    extra: false,
    double: pieces.filter(p => rules[p.type].doubleStep &&
      p.row === (p.side === 'white' ? board.rows-2 : 1)).map(key)
  };
  // Versions without an explicit list allowed both sides to receive pieces.
  const hasHand = side => project.ui.handSides?.includes(side) ?? true;
  const count = (side,id) => hasHand(side) && Object.hasOwn(data.hands[side],id) ? data.hands[side][id] : 0;
  const unlimited = (side,id) => hasHand(side) && !!infinite?.[side].includes(id);
  const available = (side,id) => unlimited(side,id) || count(side,id) > 0;
  const canRecall = p => recall === true && hasHand(turn) && p?.side === turn && !neutral.has(p.type);
  const action = (side,index) => 'deploy-' + side + '-' + index;
  const enemy = (piece,p) => !!p && !neutral.has(p.type) && p.side !== piece.side;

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

  // Square and hex directions both follow boardTopology. Rotate the rule
  // for black independently of how the player has flipped the display.
  function targets(piece, preview, blocked) {
    // Only the editor requests explanations. Play and search stop at the
    // first impassable piece and never allocate strings for rejected moves.
    const square = p => String.fromCharCode(97+p.col)+(board.rows-p.row);
    const rule = rules[piece.type], found = new Map();
    if (neutral.has(piece.type)) return found;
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
        case 'notType': return p?.type !== test.type;
      }
      return false;
    }
    function trace(range, capture) {
      const jumpCapture = capture && rule.mode === 'jump';
      const skipped = !jumpCapture && range.skip?.length
        ? new Set(range.skip.map(destination).filter(playable).map(key))
        : null;
      const conditions = range.conditions?.length ? new Map() : null;
      for (const condition of range.conditions || []) {
        const to = destination(condition.to);
        if (playable(to)) conditions.set(key(to),condition);
      }
      function add(to, victim) {
        const id = key(to);
        if (id === key(piece) || skipped?.has(id)) return;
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
                type:'须有'+name,notType:'不能有'+name
              })[c.kind];
            });
            blocked.set(id,failed.join(group.any?' 或 ':'，'));
          }
          return;
        }
        if (victim || !found.has(id)) found.set(id,{to,victim});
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
      function inspect(to,occupant) {
        if (capture ? enemy(piece,occupant) : !occupant) add(to,occupant);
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
      if (!capture && rule.doubleStep && !hex && range.dirs.includes(2) && data.double.includes(key(piece)) && accepts(0)) {
        const middle = boardTopology.step(origin,direction(2));
        const to = boardTopology.step(origin,direction(2),2);
        if (empty(middle) && empty(to)) add(to);
      }
    }
    trace(rule.move,false);
    if (rule.mode !== 'none') trace(rule.mode === 'same' ? rule.move : rule.capture,true);
    if (blocked) for (const id of found.keys()) blocked.delete(id);
    // Filter the actual result so an overlapping jump capture takes priority
    // over a non-capturing move to the same empty square, just as in play.
    if (preview) {
      for (const [id,target] of found) if (!!target.victim !== (preview === 'capture')) found.delete(id);
    }
    return found;
  }

  function* legal() {
    if (state.winner) return;
    for (const piece of pieces) {
      if (piece.side !== turn) continue;
      for (const {to} of targets(piece).values()) yield {from:cell(piece),to};
      if (canRecall(piece)) yield {to:cell(piece),action:'recall'};
    }
    for (const [index,type] of pieceTypes.entries()) {
      if (!available(turn,type.id)) continue;
      for (let row=0; row<board.rows; row++) for (let col=0; col<board.cols; col++) {
        const to = {row,col};
        if (empty(to)) yield {to,action:action(turn,index)};
      }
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
    return result;
  }

  function view() {
    const zones = ['black','white'].flatMap(side => {
      const items = pieceTypes.flatMap((type,index) => {
        if (!available(side,type.id)) return [];
        const id = action(side,index);
        return [{id,label:type.name.trim() || type.id, piece:{type:type.id,side},
          ...(unlimited(side,type.id) ? {} : {count:count(side,type.id)}),
          action:id, interaction:'place'}];
      });
      const label = project.ui.sideLabels?.[side] || (side === 'black' ? '黑方' : '白方');
      return items.length ? [{id:'hand-'+side,label:label+'手牌',owner:side,items}] : [];
    });
    const message = [
      data.extra ? '额外行动' : '',
      zones.some(z => z.owner === turn) ? '从棋盒拖到空格，或点选棋子再落子。' : '',
      pieces.some(canRecall) ? '将己方棋子拖回棋盒会消耗一步。' : ''
    ].filter(Boolean).join(' ');
    return {zones,interaction:'move',message};
  }

  function evaluate(side) {
    let score = 0;
    for (const piece of pieces) {
      if (neutral.has(piece.type)) continue;
      const move = rules[piece.type].move;
      const mobility = move.dirs.filter(d=>!move.unlimited?.includes(d)).length * Math.min(move.distance,5)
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
  function remove(p) {
    const index = pieces.indexOf(p);
    if (index !== -1) pieces.splice(index,1);
    data.double = data.double.filter(k => k !== key(p));
  }

  // A trigger sees the original piece type for the entire action. Effects
  // resolve in panel order without recursively firing on their own result.
  function fire(piece, triggers, from) {
    const side = piece.side, dead = triggers.includes('death');
    let returnToHand = false;
    for (const event of rules[piece.type].events) {
      if (!triggers.includes(event.when)) continue;
      if (event.when === 'enter') {
        const area = regions.find(r => r.id === event.region);
        if (!area?.cells.some(c => key(c) === key(piece)) ||
            from && area.cells.some(c => key(c) === key(from))) continue;
      }
      if (event.effect === 'again' && !(data.extra && side === turn)) data.bonus[side] = true;
      if (event.effect === 'promote' && (!dead || hasHand(side))) {
        piece.type = event.type;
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

  function initial() {
    begin(turn);
    if (!winner && !canAct(turn)) winner = 'draw';
    return result(turn);
  }

  function canAct(side) {
    // Resolve the new occupancy map after captures, hand returns and promotions.
    const position = {...state,pieces,turn:side,data:{visual:data}};
    return !visualGame(project,position,boardTopology).legal().next().done;
  }

  function play(move) {
    const invalid = message => ({valid:false,message});
    if (state.winner || !playable(move.to)) return invalid('该位置不可用。');
    let mover, victim;
    const triggers = [];
    if (move.action === 'recall') {
      mover = occupied.get(key(move.to));
      if (move.from || !canRecall(mover)) return invalid('只能收回允许回到棋盒的己方棋子。');
      remove(mover);
      store(mover);
    } else if (move.from) {
      if (move.action || !playable(move.from)) return invalid('起点无效。');
      mover = occupied.get(key(move.from));
      if (!mover || mover.side !== turn) return invalid('请先选择己方棋子。');
      const target = targets(mover).get(key(move.to));
      if (!target) return invalid('这一步不符合棋子的移动或吃子规则。');
      victim = target.victim;
      const ranged = victim && rules[mover.type].mode === 'ranged';
      if (victim) {
        remove(victim);
        triggers.push('capture');
      }
      if (!ranged) {
        data.double = data.double.filter(k => k !== key(mover));
        mover.row = move.to.row;
        mover.col = move.to.col;
        triggers.push('move','enter');
      }
    } else {
      const type = pieceTypes.find((_,i) => action(turn,i) === move.action);
      if (!type || !available(turn,type.id)) return invalid('请先选择棋子或手牌。');
      if (!empty(move.to)) return invalid('请将手牌放到空格。');
      if (!unlimited(turn,type.id)) data.hands[turn][type.id]--;
      mover = {id:takeId(move.action),type:type.id,side:turn,...cell(move.to)};
      pieces.push(mover);
      triggers.push('deploy','enter');
    }
    if (triggers.includes('enter') && mover.row === (turn === 'white' ? 0 : board.rows-1))
      triggers.push('edge');
    const name = pieceTypes.find(t => t.id === mover.type).name;
    if (move.action !== 'recall') fire(mover,triggers,move.from);
    // Resolve death for the original owner, including victory and any
    // explicit return to their hand. A piece can enter only one box.
    const returned = victim && fire(victim,['death']);
    const captured = victim && !returned && captureToHand && hasHand(turn);
    if (captured) store({...victim,side:turn});
    const extra = data.bonus[turn] && !data.extra;
    data.bonus[turn] = false;
    data.extra = extra;
    let next = extra ? turn : other(turn);
    if (!extra && !winner) begin(next);
    const alive = side => pieces.some(p => p.side === side && !neutral.has(p.type)) || pieceTypes.some(t => available(side,t.id));
    if (!winner) {
      const white = alive('white'), black = alive('black');
      if (!white || !black) winner = white ? 'white' : black ? 'black' : 'draw';
    }
    if (!winner && !canAct(next)) {
      if (extra) {
        data.extra = false;
        next = other(turn);
        begin(next);
      }
      if (!winner && (!extra || !canAct(next))) winner = 'draw';
    }
    const coord = c => String.fromCharCode(97+c.col) + (board.rows-c.row);
    const text = move.action === 'recall' ? name + ' ' + coord(move.to) + ' 收回棋盒'
      : name + ' ' + (move.from ? coord(move.from) + (victim ? ' × ' : ' → ') : '放置 ') + coord(move.to);
    const gain = captured ? ' · ' + pieceTypes.find(t=>t.id===victim.type).name + '转入己方棋盒' : '';
    return result(next,text+gain+(data.extra && !winner ? ' · 再动' : ''));
  }

  return {targets,legal,moves,view,evaluate,initial,play};
}
