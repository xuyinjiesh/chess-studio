/** The board, palette and movement diagram share the same silhouettes. */
function silhouettes(black:boolean){
  const detail=black?'#f7fff5':'#1e2928';
  const figures:Record<string,React.ReactNode>={
    k:<>
      <path d="M32 6v15m-6-10h12" strokeWidth="4"/>
      <path d="M17 47q4-8-1-14C2 14 23 11 32 25 41 11 62 14 48 33q-5 6-1 14Z"/>
      <path d="M32 25v8m-14 3q14-6 28 0m-27 5q13-5 26 0" fill="none" stroke={detail} strokeWidth="2"/>
    </>,
    q:<>
      <path d="m11 18 10 11-1-16 8 13 4-17 4 17 8-13-1 16 10-11-8 22 2 7H17l2-7Z"/>
      {[[10,17],[20,12],[32,9],[44,12],[54,17]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="3.3"/>)}
      <path d="M19 36q13-5 26 0m-25 5q12-4 24 0" fill="none" stroke={detail} strokeWidth="2"/>
    </>,
    b:<>
      <circle cx="32" cy="10" r="4"/>
      <path d="M16 47q12-6 7-11-14-10 9-24 23 14 9 24-5 5 7 11Z"/>
      <path d="m39 18-9 11m-7 8q9-3 18 0" fill="none" stroke={detail} strokeWidth="2.7"/>
    </>,
    r:<>
      <path d="M15 12h7v6h6v-6h8v6h6v-6h7v12l-6 5 1 13 4 5H16l4-5 1-13-6-5Z"/>
      <path d="M17 24h30M22 29h20M21 42h22" fill="none" stroke={detail} strokeWidth="2"/>
    </>,
    n:<>
      <path d="M16 48q2-9 12-16l4-9-10 7-4 5-8-4 1-5 10-13 1-6 8 4C47 12 53 29 49 48Z"/>
      <path d="M32 16q15 5 12 26M32 23l-1 5" stroke={detail} strokeWidth="2.3" fill="none"/>
      <path d="m21 21 2-1m-8 9h.2" stroke={detail} strokeWidth="3"/>
    </>,
    p:<>
      <path d="M18 48q8-9 8-17a10 10 0 1 1 12 0q0 8 8 17Z"/>
      <path d="M24 33h16" strokeWidth="4"/>
      <path d="M25 33h14" stroke={detail} strokeWidth="1.7"/>
    </>,
  };
  return figures;
}
const lightPieces=silhouettes(false);
const darkPieces=silhouettes(true);

export function ChessArt({type,side}:{type:string;side:string}){
  const black=side==='black';
  const figures=black?darkPieces:lightPieces;
  const edge=black?'#192322':'#25302e';
  return <svg viewBox="0 0 64 64" className={`chess-piece studio-chess ${side}`} strokeWidth="2.6" stroke={edge} fill={black?'#222d2c':'#fffef7'} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {figures[type]}
    <path d={type==='p'?'M18 47h28l3 5v3H15v-3Z':'M16 47h32l4 5v3H12v-3Z'}/>
    {black&&<path d={type==='p'?'M19 47h26':'M17 47h30'} fill="none" stroke="#f7fff5" strokeWidth="1.9"/>}
  </svg>;
}
