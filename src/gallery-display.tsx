import { createContext, useState, type ReactNode } from 'react';

export const GalleryDisplay = createContext<{ink:boolean;playerTools:ReactNode}>({ink:false,playerTools:null});

function usePreference(key:string) {
  const [enabled,setEnabled]=useState(()=>{
    try{return localStorage.getItem(key)==='1';}catch{return false;}
  });
  return [enabled,(value:boolean)=>{
    setEnabled(value);
    try{localStorage.setItem(key,value?'1':'0');}catch{/* Private browsing can still switch modes. */}
  }] as const;
}
export const useGalleryInk=()=>usePreference('chess-studio:gallery-ink');
export const usePanelCollapsed=()=>usePreference('chess-studio:gallery-panel-collapsed');
