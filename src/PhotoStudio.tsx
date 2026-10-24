import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { ArrowLeftRight, Copy, Download, Image as ImageIcon, RotateCcw, RotateCw, Save, SlidersHorizontal } from 'lucide-react';
import type { MediaEntry } from './libraryIntelligence';
import './photoStudio.css';
type Edit={brightness:number;contrast:number;saturation:number;warmth:number;rotation:number;flipX:boolean;flipY:boolean;crop:number};
const base:Edit={brightness:100,contrast:100,saturation:100,warmth:0,rotation:0,flipX:false,flipY:false,crop:0};
const KEY='auralis-photo-studio-edits-v2';
const PRESETS:{name:string;edits:Partial<Edit>}[]=[{name:'Original',edits:base},{name:'Warm',edits:{brightness:104,contrast:108,saturation:110,warmth:18}},{name:'Cool',edits:{brightness:102,contrast:108,saturation:95,warmth:-18}},{name:'Vivid',edits:{brightness:105,contrast:112,saturation:135,warmth:3}},{name:'Soft',edits:{brightness:106,contrast:92,saturation:93,warmth:0}},{name:'Monochrome',edits:{brightness:102,contrast:116,saturation:0,warmth:0}}];
function store(){try{const obj:unknown=JSON.parse(localStorage.getItem(KEY)||'{}');return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj as Record<string,Edit>:{};}catch{return {};}}
function render(image:HTMLImageElement,edit:Edit,preview=false):HTMLCanvasElement {
 const naturalW=image.naturalWidth, naturalH=image.naturalHeight;
 // Cap export resolution to 4096px on the long edge to avoid giant canvas allocations.
 const maxSide=preview?1500:4096;
 const scale=Math.min(1,maxSide/Math.max(naturalW,naturalH));
 const crop=Math.min(.7,Math.max(0,edit.crop))/2;
 const sw=naturalW*(1-2*crop)*scale, sh=naturalH*(1-2*crop)*scale;
 const quarter=((Math.round(edit.rotation/90)%4)+4)%4;
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(quarter%2?sh:sw));canvas.height=Math.max(1,Math.round(quarter%2?sw:sh));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Canvas rendering is unavailable.');
 ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(quarter*Math.PI/2);ctx.scale(edit.flipX?-1:1,edit.flipY?-1:1);
 ctx.filter=`brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturation}%)`;
 ctx.drawImage(image,naturalW*crop,naturalH*crop,naturalW*(1-2*crop),naturalH*(1-2*crop),-sw/2,-sh/2,sw,sh);
 ctx.restore();
 if(edit.warmth){const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);const delta=edit.warmth/2;for(let i=0;i<pixels.data.length;i+=4){pixels.data[i]=Math.max(0,Math.min(255,pixels.data[i]+delta));pixels.data[i+2]=Math.max(0,Math.min(255,pixels.data[i+2]-delta));}ctx.putImageData(pixels,0,0);}
 return canvas;
}
function histogram(canvas:HTMLCanvasElement):number[][]{
 // Downsample before reading pixels: WebView2 should not allocate a multi-megabyte
 // ImageData array each time the user moves a photo adjustment slider.
 const sampled=document.createElement('canvas');
 const ratio=Math.min(1,256/Math.max(canvas.width,canvas.height));
 sampled.width=Math.max(1,Math.round(canvas.width*ratio));
 sampled.height=Math.max(1,Math.round(canvas.height*ratio));
 const ctx=sampled.getContext('2d',{willReadFrequently:true});if(!ctx)return [[],[],[]];
 ctx.drawImage(canvas,0,0,sampled.width,sampled.height);
 const pixels=ctx.getImageData(0,0,sampled.width,sampled.height).data;
 const bins=Array.from({length:3},()=>Array.from({length:32},()=>0));
 for(let i=0;i<pixels.length;i+=4){bins[0][Math.min(31,pixels[i]>>3)]++;bins[1][Math.min(31,pixels[i+1]>>3)]++;bins[2][Math.min(31,pixels[i+2]>>3)]++;}
 return bins;
}
function drawHistogram(canvas:HTMLCanvasElement,bins:number[][]){const ctx=canvas.getContext('2d');if(!ctx)return;const {width:w,height:h}=canvas;ctx.clearRect(0,0,w,h);const max=Math.max(1,...bins.flat());for(let c=0;c<3;c++){ctx.fillStyle=['rgba(255,96,96,.45)','rgba(89,230,160,.45)','rgba(109,157,255,.45)'][c];bins[c].forEach((v,i)=>ctx.fillRect(i*w/32,h-(v/max)*h,w/32,Math.max(1,(v/max)*h)));}}
const clean=(s:string)=>s.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*]/g,'_').slice(0,110);
export default function PhotoStudio({files}:{files:MediaEntry[]}){
 const photoFiles=useMemo(()=>files.filter(f=>f.kind==='photo').slice(0,2000),[files]);
 const [current,setCurrent]=useState('');const [query,setQuery]=useState('');
 const [saved,setSaved]=useState(store);const [edit,setEdit]=useState<Edit>({...base});
 const [before,setBefore]=useState(false);const [imageVersion,setImageVersion]=useState(0);const [status,setStatus]=useState('Choose a JPEG, PNG, WebP, or browser-decodable image.');
 const image=useRef<HTMLImageElement|null>(null);const previewRef=useRef<HTMLCanvasElement>(null);const histRef=useRef<HTMLCanvasElement>(null);
 const [size,setSize]=useState('');const file=photoFiles.find(f=>f.path===current);
 const filtered=useMemo(()=>photoFiles.filter(f=>f.name.toLowerCase().includes(query.toLowerCase())).slice(0,80),[photoFiles,query]);
 useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(saved));}catch{/* storage */}},[saved]);
 useEffect(()=>{setEdit(saved[current]||{...base});},[current]);
 useEffect(()=>{
  image.current=null;if(!file)return;let active=true;setStatus('Loading original photo…');const img=new Image();img.crossOrigin='anonymous';img.onload=()=>{if(!active)return;image.current=img;setImageVersion(v=>v+1);setSize(`${img.naturalWidth} × ${img.naturalHeight}`);setStatus('Original loaded. Editing is non-destructive.');};
  img.onerror=()=>{if(!active)return;setStatus('This format cannot be decoded by WebView2. Try JPEG/PNG or convert the image first.');};
  img.src=convertFileSrc(file.path);return()=>{active=false;img.onload=null;img.onerror=null;image.current=null;};
 },[file?.path]);
 const redraw=useCallback(()=>{
  const img=image.current;const target=previewRef.current;if(!img||!target)return;
  try{const result=render(img,before?base:edit,true);target.width=result.width;target.height=result.height;target.getContext('2d')?.drawImage(result,0,0);if(histRef.current)drawHistogram(histRef.current,histogram(result));}
  catch(err){setStatus(`Preview failed: ${err instanceof Error?err.message:'unknown error'}`);}
 },[edit,before]);
 useEffect(()=>{const id=window.setTimeout(redraw,75);return()=>window.clearTimeout(id);},[redraw,size,imageVersion]);
 const update=(patch:Partial<Edit>)=>setEdit(previous=>({...previous,...patch}));
 const saveAdjustments=()=>{if(!current)return;setSaved(p=>({...p,[current]:edit}));setStatus('Saved adjustment recipe in Auralis settings (original photo unchanged).');};
 const exportEdited=async(format:'image/png'|'image/jpeg'|'image/webp')=>{
  const img=image.current;if(!img||!file)return;
  try{setStatus('Rendering photo export…');const output=render(img,edit);const blob=await new Promise<Blob|null>(resolve=>output.toBlob(resolve,format,.92));if(!blob)throw new Error('Could not encode this image.');const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=`${clean(file.name)}-auralis.${format.split('/')[1]==='jpeg'?'jpg':format.split('/')[1]}`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),20000);setStatus(`Export ready: ${anchor.download} (${output.width} × ${output.height}).`);}catch(err){setStatus(`Export failed: ${err instanceof Error?err.message:'unknown error'}`);}
 };
 const control=(label:string,key:'brightness'|'contrast'|'saturation'|'warmth'|'crop',min:number,max:number,step=1)=><label className="photo-edit-control"><span>{label}<strong>{edit[key]}{key==='crop'?'':'%'}</strong></span><input type="range" min={min} max={max} step={step} value={edit[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>;
 return <div className="photo-studio-root"><section className="nova-panel"><div className="nova-panel-head"><div><span className="nova-eyebrow">AURALIS STUDIO / PHOTOS</span><h3>Non-destructive Photo Studio</h3></div><SlidersHorizontal size={20}/></div><p className="nova-muted">Adjust a locally indexed photo. Save an adjustment recipe or export a new image. The source file is never overwritten.</p><div className="photo-studio-layout"><div className="photo-studio-browser"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a photo…" aria-label="Search photos"/>{filtered.map(f=><button type="button" key={f.path} className={current===f.path?'active':''} onClick={()=>setCurrent(f.path)}><ImageIcon size={15}/><span>{f.name}</span>{saved[f.path]&&<Save size={12}/>}</button>)}{!filtered.length&&<p className="nova-muted">Import photos in your Gallery first.</p>}</div><div className="photo-studio-editor"><div className="photo-studio-canvas-wrap">{file?<canvas ref={previewRef} aria-label="Edited photo preview"/>:<div className="photo-studio-placeholder"><ImageIcon size={35}/> Select a photo to begin</div>}</div><p className="nova-muted" role="status">{size&&`${size} · `}{status}</p>{file&&<><div className="photo-studio-actions"><button className="nova-secondary" aria-pressed={before} onMouseDown={()=>setBefore(true)} onMouseUp={()=>setBefore(false)} onMouseLeave={()=>setBefore(false)} onTouchStart={()=>setBefore(true)} onTouchEnd={()=>setBefore(false)}><ArrowLeftRight size={15}/> Hold for original</button><button className="nova-secondary" onClick={()=>update({rotation:(edit.rotation+90)%360})}><RotateCw size={15}/> Rotate</button><button className="nova-secondary" onClick={()=>update({rotation:(edit.rotation+270)%360})}><RotateCcw size={15}/> Back</button><button className="nova-secondary" aria-pressed={edit.flipX} onClick={()=>update({flipX:!edit.flipX})}>Flip H</button><button className="nova-secondary" aria-pressed={edit.flipY} onClick={()=>update({flipY:!edit.flipY})}>Flip V</button></div><canvas ref={histRef} className="photo-studio-histogram" width={320} height={72} aria-label="Color histogram"/>
      <div className="photo-studio-controls">{control('Brightness','brightness',30,200)}{control('Contrast','contrast',30,200)}{control('Saturation','saturation',0,200)}{control('Warmth','warmth',-80,80)}{control('Center crop','crop',0,.7,.05)}</div>
      <div className="photo-studio-presets">{PRESETS.map(p=><button type="button" key={p.name} onClick={()=>setEdit(v=>({...v,...p.edits}))}>{p.name}</button>)}</div><div className="photo-studio-actions"><button className="nova-primary" onClick={saveAdjustments}><Save size={16}/> Save edits</button><button className="nova-secondary" onClick={()=>{setEdit({...base});setBefore(false);}}><RotateCcw size={15}/> Reset</button><button className="nova-secondary" onClick={()=>{try{localStorage.setItem('auralis-photo-adjustment-clipboard',JSON.stringify(edit));setStatus('Adjustment recipe copied.');}catch{/* storage */}}}><Copy size={15}/> Copy edits</button><button className="nova-secondary" onClick={()=>{try{const v:Edit=JSON.parse(localStorage.getItem('auralis-photo-adjustment-clipboard')||'null');if(v&&typeof v.brightness==='number')setEdit({...base,...v});}catch{/* invalid clipboard */}}}>Paste edits</button></div><div className="photo-studio-actions"><button className="nova-secondary" onClick={()=>void exportEdited('image/jpeg')}><Download size={15}/> JPEG</button><button className="nova-secondary" onClick={()=>void exportEdited('image/png')}><Download size={15}/> PNG</button><button className="nova-secondary" onClick={()=>void exportEdited('image/webp')}><Download size={15}/> WebP</button></div></>}
    </div></div></section></div>;
}
