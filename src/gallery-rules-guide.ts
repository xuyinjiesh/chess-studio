import type { GalleryEntry } from './gallery-format';

// These notes describe the published v1 rules, not an approximation generated
// from script text. Keep other revisions on their own author's instructions.
const quick:Record<string,{common:string;types?:Record<string,string>}> = {
  'mini-eternal':{
    common:'可吃双方棋子和河中石，守护者除外。吃掉有色棋子后，由吃子方把它放回原属半场。进入对方禁区即胜。',
    types:{rook:'横竖直走，不能越子。',horse:'走日字，可以越子。',cannon:'平走，吃子时必须恰好隔一枚棋子。','river-stone':'河中石不能移动，被吃后永久离场。'}
  },
  'wrestle-chess':{
    common:'所有棋子还可以横竖走一格空位。每方最多三子在场，吃掉已上场的将或帅即胜。',
    types:{rook:'横竖直走，不能越子。',horse:'走日字。敌子能蹩马腿，己子不能。',cannon:'横竖走空格，不能越子。吃子时横、竖、斜向都可以，必须恰隔一子。',elephant:'斜走两格，穿过中心时也吃掉中心的敌子。',advisor:'斜走一格，可以吃子。',king:'横竖走一格，可以吃子，不受九宫限制。',pawn:'横竖走一格，可以吃子，没有过河限制。'}
  },
  'intransitive':{
    common:'八向走一格，不能跳跃。占领敌方基地、吃光对方棋子或让对方无路可走即可获胜。',
    types:{rock:'石头吃剪刀，怕布。',scissors:'剪刀吃布，怕石头。',paper:'布吃石头，怕剪刀。'}
  },
  'onitama':{
    common:'先选一张招式卡，按图中的相对位置落子，可越子。走完后与中间的待换卡交换。',
    types:{master:'擒获对方师父，或让己方师父踏入对方庙门即可获胜。',student:'弟子能擒获对方师父，自己踏入对方庙门不能获胜。'}
  },
  'hex':{common:'在空格落下一枚棋石后不可移动。沿共边的同色棋石连通两条目标边即胜，红连上下，蓝连左右。'},
  'shock-chess':{common:'落子先判连四。未获胜时，周围八格的棋子同时向外退一格，有阻挡就不动，出界则移除。击退后再次判定。'},
  'football':{
    common:'球员不能吃子。与球同格或相邻即可踢球，先选「传球 / 射门」，再选球员和落点。率先进球的一方获胜。',
    types:{gk:'沿横、竖、斜线最多走两格。',df:'沿横、竖、斜线最多走三格。',mf:'横竖最多走三格，斜走一格，或走不蹩腿的日字。传球可以连续走同方向的日字。',fw:'沿横、竖、斜线最多走四格。蓄力后可折线射门或日字连跳传球。',ball:'球员停在球上即控球。普通踢球不能往身后踢，遇敌方球员受阻。'}
  },
  'sansi':{
    common:'每回合使用三张行动卡，用完翻面。神的生命归零即落败，其他战骰受伤即回收。',
    types:{'sansi-god':'能跳到一环、二环内的空格。用创造卡在这两环生成守卫。','sansi-1':'守卫不能移动，可与同线己方守卫或战车连线攻击。','sansi-2':'可跳至一环或二环空格，保护相邻的至多两名友军，超过两名时全部失效。','sansi-3':'沿横竖空格移动。与战车连线时攻击可延至棋盘边缘。','sansi-4':'走田字，可越子。融合或操控后伤害一环内的单位。','sansi-5':'沿横竖斜线移动，或跳过相邻棋子落到紧随的空格。可转向连跳，不能折返。','sansi-6':'静止时兼具守卫、盾士与战车能力。操控前先声明模拟的棋种。'}
  },
  'incident-chess':{
    common:'正常行动后从三个随机技能中选一个，结算后换方。消灭对方将帅获胜，保命技能先结算。具体走法随已获技能变化。',
    types:{车:'基础走法为横竖直走，不可越子。',马:'基础走法为走日字，受马腿阻挡。',炮:'基础走法为横竖平移，隔一子打吃。',相:'基础走法为走田字，受象眼阻挡。',士:'基础走法为九宫内斜走一格。',将:'基础走法为九宫内横竖一步。没有将帅照面限制。',兵:'基础走法为前进一步，过河后也可左右一步。'}
  },
};

export function scriptNote(entry:GalleryEntry, type:string, name:string) {
  const note=entry.revision===1&&Object.hasOwn(quick,entry.id)?quick[entry.id]:undefined;
  if(!note)return entry.instructions.split(/\n+/).filter(line=>name&&line.includes(name)).slice(0,2).join('\n')||entry.summary;
  const detail=note.types&&Object.hasOwn(note.types,type)?note.types[type]:undefined;
  const skill=entry.id==='incident-chess'&&entry.instructions.split(/\n+/).find(line=>line.startsWith(name+'：')||line.startsWith('良驹难寻·'+name+'：'));
  return [detail||skill,note.common].filter(Boolean).join('\n');
}
