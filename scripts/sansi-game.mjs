import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function sansiGame(root) {
  const source='https://zhongchou.modian.com/item/154700.html';
  const tutorial='https://www.bilibili.com/video/BV1o9Ngz9EKo/';
  const bounds=[[4,8],[2,9],[1,9],[1,9],[0,9],[0,9],[0,8],[0,8],[0,7],[1,5]];
  const names=['神','守卫','盾士','战车','铁骑','剑客','宗师'],symbols=['神','守','盾','车','骑','剑','宗'];
  return {
    project:{version:1,id:'sansi',name:'三思棋',description:'大卷设计。三张双面行动卡循环翻转，创造、融合并操控六种战骰，将对方神的五点生命耗尽。基础双人版。',
      board:{rows:10,cols:10,pattern:'checker',light:'#b6d5cf',dark:'#8aafa5',coordinates:true,theme:'custom'},
      pieceTypes:names.map((name,n)=>({id:n ? 'sansi-'+n : 'sansi-god',name,symbol:symbols[n],shape:'token'})),
      pieces:[{id:'white-god',type:'sansi-god',side:'white',row:8,col:1},{id:'black-god',type:'sansi-god',side:'black',row:1,col:8}],
      regions:[{id:'outside',name:'棋盘外',tag:'board-void',color:'#40544c',cells:bounds.flatMap(([lo,hi],row)=>Array.from({length:10},(_,col)=>({row,col})).filter(c=>c.col<lo||c.col>hi))}],
      rules:{engine:'custom',firstTurn:'white',winLength:3,code:await readFile(resolve(root,'scripts/rules/sansi.js'),'utf8')},
      ui:{accent:'#476d62',showHints:true,showHistory:true,sideLabels:{white:'白方',black:'黑方'},sideColors:{white:'#38776e',black:'#343741'}}},
    entry:{id:'sansi',revision:1,title:'三思棋',summary:'八枚战骰，三张双面行动卡。创造守卫、融合战阵、筹划下一轮翻面，用六种技能击败对方的神。',author:'大卷 · 规则设计',tags:['行动卡','融合','技能','策略'],publishedAt:'2026-10-19',
      instructions:'基础双人版，采用原作的 82 格异形棋盘。白方位于左下、黑方位于右上，各有一位神、5 点生命和八枚场外战骰。本站坐标从左至右 a–j、从下至上 1–10。\n开局从十二张双面行动卡中随机抽九张，白方起交替各选三张：白方须两张红卡、一张蓝卡，黑方一红两蓝。每方再选择三张牌统一正面或背面朝上，白方先行。蓝卡的一面为万能，可选创造、融合或操控。\n每回合按任意顺序用完三张卡，效果完成后翻面，本回合不能重复使用。可以放弃一张的效果并翻面。尚未用卡时，可跳过整回合休整，神回复 1 生命（上限 5），同时选择保持全部牌面或全部翻面。\n创造：点击神的一环或二环内空格，生成一枚 1 点守卫；每方最多八枚战骰在场。环按横竖斜最大距离计算。融合：选择同在神的一环或同在二环的至少两枚己方战骰，总点数不超过 6，再选择任一素材原格生成相应点数战骰，其余骰回收。\n操控：先点棋子，再点空格。神和盾士可跳至自身一、二环任一空格；守卫不能移动；战车沿横竖空格移动；铁骑走田字（横、纵各两格），可越子；剑客沿横竖斜线移动，或跳过相邻棋子落在紧接的空格，可转向连跳但不能折返。宗师需先声明作盾士、战车、铁骑或剑客进行操控。\n守卫与己方守卫或战车横竖斜共线，攻击两者间单位 1 点；战车连接战车时，攻击延伸至棋盘边缘，己方战车除外。盾士保护一环内至多两名己方非盾士单位；超过两名则保护全部失效，盾士与宗师不能被保护。铁骑融合或操控后，对一环内单位造成 2 点伤害。剑客跳吃对跳过的敌子造成 1 点伤害。宗师静止兼具守卫、盾士、战车能力，操控时只使用声明形态的能力。\n攻击只在当前单位创造、融合或操控后结算一次，旧连线不会持续攻击。一次攻击若会伤及未受保护的己方单位，该攻击失效。所有战骰均只有 1 生命，受到伤害即回收；神降至 0 生命立即败北。\n支持本机双人、电脑对弈、悔棋、重做、重新选牌及复制到工坊。选牌、素材选择和连跳步骤都随对局快照保存。战骰速查与操作提示可在试玩面板查看。神通扩展和单人谜题不在此基础版中。',
      credits:'规则设计：大卷（大卷的憨主意）。依据摩点官方项目与项目所附米宝映画教学独立编写。棋盘、棋子与封面由代码绘制，未复用原作美术。原作名称及资料权利归原权利人；公开授权状态尚未核实。',
      sources:[{label:'三思棋 · 官方众筹与规则',url:source},{label:'三思棋 · 米宝映画教学',url:tutorial},{label:'三思棋 · 简介参考',url:'https://post.smzdm.com/p/aww3lk9g/'}]},
  };
}
