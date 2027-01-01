import './gallery-fit.css';
import { useLayoutEffect, type RefObject } from 'react';

// Measure the whole table, including dynamically supplied hands and shared cards.
// Keep its layout width independent of scaling so resizing cannot feed back into itself.
export function useTableFit(ref:RefObject<HTMLDivElement|null>, enabled=true) {
  useLayoutEffect(()=>{
    const slot=ref.current;
    if(!slot || !enabled)return;
    let table:HTMLElement|null=null;
    function fit(){
      if(!slot || !table)return;
      const width=slot.clientWidth-4, height=slot.clientHeight-4;
      if(width<=0 || height<=0)return;
      const player=slot.closest('.gallery-player');
      const cards=table.matches('.with-shared-zone,.with-skill-zones');
      // Keep a minimum line length on narrow screens. If the trays wrap, making
      // the whole table narrower can make the board smaller in both dimensions.
      const minimum=cards ? (height<360 && width>height?570:Math.min(width,390)) : Math.min(width,320);
      const grid=table.querySelector<HTMLElement>('[role=grid]');
      const natural=player ? Math.max(width,minimum)
        : table.matches('.board-stage') ? Math.min(900,Math.max(width,height<240?600:320)) : Math.min(width,560);
      const target=table;
      function measure(size:number) {
        target.style.setProperty('--table-width',size+'px');
        return Math.min(1,Math.max(1,height-3)/Math.max(1,target.offsetHeight),width/Math.max(1,target.offsetWidth));
      }
      let scale=measure(natural);
      // Prefer a native-size board and unscaled text. Compare the new geometry
      // with the full-width layout, including the height of any wrapped cards.
      if(player && grid && grid.offsetHeight && table.offsetHeight>height && natural>minimum){
        const board=grid.closest<HTMLElement>('.board-frame');
        const fraction=cards && board && width<=980 ? Math.max(0.5,board.offsetWidth/natural) : 1;
        const excess=(table.offsetHeight-height+3)*grid.offsetWidth/grid.offsetHeight;
        const initialWidth=grid.offsetWidth*scale;
        scale=measure(Math.max(minimum,Math.floor(natural-excess/fraction)));
        if(cards && grid.offsetWidth*scale<initialWidth-3)scale=measure(natural);
      }
      table.style.setProperty('--table-scale',String(scale));
    }
    const resize=new ResizeObserver(fit);
    resize.observe(slot);
    function attach(){
      if(table)resize.unobserve(table);
      table=slot?.querySelector<HTMLElement>(':scope > :is(.game-table,.board-frame,.board-stage)')??null;
      if(table)resize.observe(table);
      fit();
    }
    const changes=new MutationObserver(attach);
    changes.observe(slot,{childList:true});
    attach();
    return ()=>{
      changes.disconnect();resize.disconnect();
      table?.style.removeProperty('--table-width');
      table?.style.removeProperty('--table-scale');
    };
  },[ref,enabled]);
}
