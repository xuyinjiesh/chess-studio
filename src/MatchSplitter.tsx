import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

// Each orientation has its own override. CSS bounds both against the space left for the board.
export function MatchSplitter() {
  const grip=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState({bottom:false,percent:30});
  useLayoutEffect(()=>{
    const el=grip.current!, layout=el.parentElement!, panel=el.nextElementSibling!;
    const resize=new ResizeObserver(()=>{
      const bottom=el.clientWidth>el.clientHeight;
      const percent=Math.round(100*(bottom?panel.clientHeight/layout.clientHeight:panel.clientWidth/layout.clientWidth));
      setSize(old=>old.bottom===bottom&&old.percent===percent?old:{bottom,percent});
    });
    resize.observe(panel);resize.observe(layout);
    return ()=>resize.disconnect();
  },[]);
  const property=size.bottom?'--dock-height':'--dock-width';
  function move(e:PointerEvent<HTMLDivElement>) {
    const el=e.currentTarget;
    if(!el.hasPointerCapture(e.pointerId))return;
    const layout=el.parentElement!, bounds=layout.getBoundingClientRect();
    layout.style.setProperty(property,(size.bottom?bounds.bottom-e.clientY-el.offsetHeight/2:bounds.right-e.clientX-el.offsetWidth/2)+'px');
  }
  function reset(){grip.current?.parentElement?.style.removeProperty(property);}
  return <div ref={grip} role="separator" className="match-splitter" tabIndex={0} aria-label="调整面板大小"
    aria-controls="match-panel" aria-orientation={size.bottom?'horizontal':'vertical'} aria-valuenow={size.percent}
    title="拖动调整大小，双击恢复默认" onDoubleClick={reset}
    onPointerDown={e=>{if(e.isPrimary&&e.button===0)e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerMove={move} onKeyDown={e=>{
      if(e.key==='Enter'){reset();return;}
      const direction=e.key===(size.bottom?'ArrowUp':'ArrowLeft')?1:e.key===(size.bottom?'ArrowDown':'ArrowRight')?-1:0;
      if(!direction)return;
      e.preventDefault();
      const panel=e.currentTarget.nextElementSibling!;
      e.currentTarget.parentElement!.style.setProperty(property,((size.bottom?panel.clientHeight:panel.clientWidth)+direction*24)+'px');
    }}/>;
}
