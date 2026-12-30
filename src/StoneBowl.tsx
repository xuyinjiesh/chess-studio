import { useId } from 'react';

// Back to front, with a few loose stones resting on the top layer.
const stones = [
  [37,20,-15],[53,19,7],[69,23,28],
  [23,31,-29],[42,31,14],[57,30,-15],[77,35,16],
  [20,45,17],[35,44,-9],[50,44,15],[66,42,30],[81,47,-28],
  [27,56,-28],[43,58,23],[57,55,-16],[72,57,10],
  [41,66,10],[57,66,-7],
  [31,32,-24],[62,29,24],[67,48,-14],[40,52,16],[48,36,-15],
];

export function StoneBowl({side}:{side:'white'|'black'}) {
  const id = useId();
  const fill = (name:string) => `url(#${id}-${name})`;
  const white = side === 'white';
  return <svg width="100%" height="100%" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={id+'-shadow'}>
        <stop stopColor="#321909" stopOpacity=".6"/>
        <stop offset=".64" stopColor="#321909" stopOpacity=".25"/>
        <stop offset="1" stopColor="#321909" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+'-wood'} x2="1" y2=".18">
        <stop stopColor="#81401e"/>
        <stop offset=".14" stopColor="#c87937"/>
        <stop offset=".3" stopColor="#e4994b"/>
        <stop offset=".52" stopColor="#b8652b"/>
        <stop offset=".84" stopColor="#763516"/>
        <stop offset="1" stopColor="#482411"/>
      </linearGradient>
      <linearGradient id={id+'-shade'} x2="0" y2="1">
        <stop offset=".66" stopColor="#391407" stopOpacity="0"/>
        <stop offset="1" stopColor="#391407" stopOpacity=".72"/>
      </linearGradient>
      <linearGradient id={id+'-rim'} x1=".2" y1="0" x2=".78" y2="1">
        <stop stopColor="#ffdb97"/>
        <stop offset=".35" stopColor="#d58b42"/>
        <stop offset=".66" stopColor="#ad5c28"/>
        <stop offset=".86" stopColor="#e5994a"/>
        <stop offset="1" stopColor="#ffcb78"/>
      </linearGradient>
      <linearGradient id={id+'-inside'} x2=".25" y2="1">
        <stop stopColor="#5a2b12"/>
        <stop offset=".45" stopColor="#86461f"/>
        <stop offset="1" stopColor="#e8a25c"/>
      </linearGradient>
      <radialGradient id={id+'-stone'} cx=".32" cy=".23" r=".79">
        <stop stopColor={white?'#ffffff':'#707885'}/>
        <stop offset=".38" stopColor={white?'#fffdf5':'#30353e'}/>
        <stop offset=".75" stopColor={white?'#e7e1d5':'#13161c'}/>
        <stop offset="1" stopColor={white?'#a69c8e':'#030406'}/>
      </radialGradient>
      <g id={id+'-piece'}>
        <ellipse cx=".6" cy="1.4" rx="9.8" ry="8.2" fill="#140c05" opacity=".56"/>
        <ellipse rx="9.4" ry="7.7" fill={fill('stone')} stroke={white?'#948879':'#060709'} strokeWidth=".65"/>
        <ellipse cx="-3.8" cy="-4" rx="2.8" ry="1.1" fill="white" opacity={white?1:.46} transform="rotate(-24 -3.8 -4)"/>
      </g>
      <clipPath id={id+'-opening'}><ellipse cx="50" cy="43.5" rx="38.7" ry="31.2"/></clipPath>
    </defs>
    <ellipse cx="51" cy="86" rx="47" ry="14" fill={fill('shadow')}/>
    <ellipse cx="50" cy="48" rx="47.2" ry="46" fill={fill('wood')}/>
    <g fill="none" stroke="#60250a" strokeOpacity=".32">
      <path d="M3 49C7 72 30 81 52 81S93 68 97 48M6 63C24 91 75 95 94 62"/>
      <path d="M8 68C27 94 73 96 92 68M5 58C12 71 28 83 51 83" strokeWidth="2"/>
      <path d="M7 61C21 85 70 98 95 58M20 82Q48 100 79 83" stroke="#ffd18a" strokeOpacity=".62"/>
    </g>
    <ellipse cx="50" cy="48" rx="47.2" ry="46" fill={fill('shade')}/>
    <ellipse cx="50" cy="42" rx="46" ry="38" fill={fill('rim')} stroke="#924c21"/>
    <ellipse cx="50" cy="42" rx="44.5" ry="36.5" stroke="#fff0bc" strokeOpacity=".62" fill="none"/>
    <ellipse cx="50" cy="42" rx="42.9" ry="35.2" stroke="#713311" strokeOpacity=".36" fill="none"/>
    <ellipse cx="50" cy="42" rx="40.5" ry="33.3" fill={fill('inside')} stroke="#ffe1a1" strokeWidth=".9"/>
    <g clipPath={fill('opening')}>
      <rect width="100" height="100" fill="#311a10"/>
      {stones.map(([x,y,a],i)=><use key={i} href={'#'+id+'-piece'} transform={`translate(${x} ${y}) rotate(${a})`}/>)}
    </g>
  </svg>;
}
