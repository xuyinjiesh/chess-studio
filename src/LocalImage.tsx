import {useRef,useState} from 'react';

// Re-encode locally to a bounded raster. Never persist a file path, remote URL or active document.
async function encode(file:File,background:boolean){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10000000)throw new Error('请选择 10 MB 以内的 PNG、JPEG 或 WebP。');
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    for(let max=background?1440:256;max>=48;max=Math.floor(max*.75)){
      const ratio=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/webp',.84);
      if(url.length<=(background?120000:24000))return url;
    }
    throw new Error();
  }finally{bitmap.close();}
}

export function LocalImage({value,change,background=false}:{value?:string;change:(url?:string)=>void;background?:boolean}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const latest=useRef(change);latest.current=change;
  const name=background?'背景图':'棋子图';
  return <div className="design-row">
    <label className="image-upload">{busy?'处理中…':(value?'更换':'上传')+name}
      <input aria-label={'上传'+name} type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';
        if(!file)return;
        setBusy(true);setError('');
        try{latest.current(await encode(file,background));}
        catch{setError('图片读取失败，请使用 10 MB 以内的 PNG、JPEG 或 WebP。');}
        finally{setBusy(false);}
      }}/>
    </label>
    {value&&<button disabled={busy} onClick={()=>latest.current(undefined)}>移除{name}</button>}
    {error&&<small role="alert">{error}</small>}
  </div>;
}
