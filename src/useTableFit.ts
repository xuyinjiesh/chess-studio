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
      const limit=slot.closest('.gallery-fullscreen')?Infinity:
        slot.closest('.gallery-detail-preview')?560:table.matches('.board-stage')?900:table.matches('.game-table')?680:560;
      const natural=table.matches('.game-table,.board-stage') ? Math.min(limit,Math.max(width, height<240 ? 600 : 320)) : Math.min(width,limit);
      table.style.setProperty('--table-width',natural+'px');
      const scale=Math.min(1,(height-3)/Math.max(1,table.offsetHeight),width/Math.max(1,table.offsetWidth));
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
