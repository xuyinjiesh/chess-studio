// Pure board queries shared by the trusted preview and the exported worker.
// Every scan is a topology step. A hole ends the line just like an edge.
export function placementQueries(project,topology,occupied,playable,key,side) {
  const {pieces:rules,match={}}=project.rules.visual;
  const neutral=new Set(project.pieceTypes.filter(t=>t.neutral).map(t=>t.id));
  const {step,axisCount}=topology;
  const line=match.line;
  const ban=line?.forbidden;
  const mine=p=>p && p.side===side && !neutral.has(p.type);
  const at=c=>occupied.get(key(c));

  // Collect a whole wave before changing ownership. Each piece can change
  // sides at most once, including when several new rays meet in one wave.
  function bracket(to,b,typeId) {
    const changed=new Set(), ends=new Set();
    let origins=[to];
    while (origins.length) {
      const wave=new Set();
      for (const origin of origins) for (const dir of b.dirs) {
        const row=[];
        for (let c=step(origin,dir);playable(c);c=step(c,dir)) {
          if (key(c)===key(to)) {
            if (row.length>=b.min&&(!b.anchor||typeId===b.anchor)) for (const victim of row) wave.add(victim);
            break;
          }
          const p=at(c);
          if (!p || neutral.has(p.type)) break;
          if (mine(p)||changed.has(p)) {
            const type=changed.has(p)&&b.effect==='convert'?b.convert:p.type;
            if (row.length>=b.min && (!b.anchor||type===b.anchor)) {
              ends.add(p);
              for (const victim of row) wave.add(victim);
            }
            break;
          }
          if (rules[p.type].immune || b.target&&p.type!==b.target || b.max&&row.length>=b.max) break;
          row.push(p);
        }
      }
      for (const p of wave) changed.add(p);
      if (!b.chain || !['flip','convert'].includes(b.effect)) break;
      origins=[...wave];
    }
    return {hits:[...changed],ends:[...ends]};
  }

  function lengths(c,owns) {
    const counts=[];
    for (let axis=0;axis<axisCount;axis++) {
      let n=1;
      for (const d of [axis,axis+axisCount])
        for (let p=step(c,d);playable(p)&&owns(p);p=step(p,d)) n++;
      counts.push(n);
    }
    return counts;
  }
  function won(c) {
    if (!line||!mine(at(c))) return false;
    return lengths(c,p=>mine(at(p))).some(n=>line.exact?n===line.length:n>=line.length);
  }

  function forbidden(to,hits,effect) {
    if (!ban || ban.side!=='both' && ban.side!==side) return;
    // Test the proposed board without touching the live piece objects.
    const added=new Set([key(to)]), removed=new Set();
    for (const p of hits) (effect==='flip'||effect==='convert'?added:removed).add(key(p));
    const owns=c=>added.has(key(c))||mine(at(c));
    const empty=c=>!added.has(key(c)) && (removed.has(key(c))||!at(c));
    function classify(c,extension) {
      const counts=lengths(c,owns);
      // A five has priority over a simultaneous foul. A three may not
      // count an extension which would immediately win in another axis.
      if (counts.includes(line.length)) return extension?'成五':undefined;
      if (ban.overline && counts.some(n=>n>line.length)) return '长连禁手';
      if (!ban.doubleFour&&!ban.doubleThree) return;
      const fours=new Set(), threes=new Map();
      for (let d=0;d<axisCount;d++) {
        const cells=Array.from({length:11},(_,i)=>step(c,d,i-5));
        const marks=cells.map(p=>!playable(p)?'#':owns(p)?'X':empty(p)?'.':'#').join('');
        // Distinguish two broken fours on the same axis. A straight
        // four with two winning ends is a single group of four stones.
        if (ban.doubleFour) for (let i=1;i<=5;i++) {
          const s=marks.slice(i,i+5);
          if (s.includes('#') || marks[i-1]==='X'||marks[i+5]==='X') continue;
          const gap=s.indexOf('.');
          if (gap<0 || gap!==s.lastIndexOf('.')) continue;
          fours.add(d+':'+[0,1,2,3,4].filter(j=>j!==gap).map(j=>i+j).join(','));
          if (fours.size>=2) return '四四禁手';
        }
        if (ban.doubleThree) for (let i=2;i<=5;i++) {
          const s=marks.slice(i,i+4);
          if (s.includes('#') || marks[i-1]!=='.'||marks[i+4]!=='.'||
              marks[i-2]==='X'||marks[i+5]==='X') continue;
          const gap=s.indexOf('.');
          if (gap<0 || gap!==s.lastIndexOf('.')) continue;
          const id=d+':'+[0,1,2,3].filter(j=>j!==gap).map(j=>i+j).join(',');
          if (!threes.has(id)) threes.set(id,[]);
          threes.get(id).push(cells[i+gap]);
        }
      }
      if (threes.size<2) return;
      let live=0;
      for (const continuations of threes.values()) {
        const real=continuations.some(p=>{
          added.add(key(p));
          const invalid=classify(p,true);
          added.delete(key(p));
          return !invalid;
        });
        if (real&&++live>=2) return '三三禁手';
      }
    }
    return classify(to,false);
  }

  // Rank a placement by the contiguous friendly line it creates and
  // the opponent's line it blocks. Do not prune distant legal choices.
  function priority(c) {
    const run=player=>Math.max(...lengths(c,p=>{
      const t=at(p);
      return t?.side===player&&!neutral.has(t.type);
    }));
    const center=Math.abs(c.row-(project.board.rows-1)/2)+Math.abs(c.col-(project.board.cols-1)/2);
    return run(side)*1.1+run(side==='white'?'black':'white')-center/100;
  }

  // For the computer opponent, value open winning windows, including gaps.
  // The first stone in a window counts it once. A blocked end or a hole
  // prevents the window from being counted.
  function potential(player) {
    let total=0;
    const n=line.length;
    for (const p of occupied.values()) {
      if (neutral.has(p.type)) continue;
      const own=q=>q?.side===p.side&&!neutral.has(q.type);
      for (let d=0;d<axisCount;d++) {
        let spaces=0;
        while (spaces<n-1) {
          const prev=step(p,d,-spaces-1);
          if (!playable(prev)||at(prev)) break;
          spaces++;
        }
        let count=1;
        for (let i=0;i<n;i++) {
          const q=step(p,d,i);
          if (!playable(q)) break;
          if (i && at(q)) {
            if (!own(at(q))) break;
            count++;
          }
          if (i+spaces+1<n) continue;
          const left=step(p,d,i-n),right=step(p,d,i+1);
          if (line.exact && (playable(left)&&own(at(left)) || playable(right)&&own(at(right)))) continue;
          total+=(p.side===player?1:-1)*Math.pow(6,Math.min(count,6));
        }
      }
    }
    return total;
  }

  function scores() {
    const score={white:0,black:0}, weights=match.score;
    const values=new Map(weights?.types.map(t=>[t.type,t.value]));
    const bonus=new Map();
    for (const {region,value} of weights?.regions||[]) {
      const area=project.regions.find(r=>r.id===region);
      for (const c of area?.cells||[]) bonus.set(key(c),(bonus.get(key(c))||0)+value);
    }
    for (const [id,p] of occupied) if (!neutral.has(p.type))
      score[p.side]+=(values.get(p.type)??1)+(bonus.get(id)||0);
    return score;
  }
  return {bracket,forbidden,won,scores,priority,potential};
}
