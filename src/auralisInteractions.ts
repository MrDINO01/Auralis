/** Delegated, low-overhead tactile feedback. Never changes click semantics. */
export function installAuralisInteractions(): () => void {
  const prefersReduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let sliderDragging = false;
  const onPointerDown=(event:PointerEvent)=>{
    sliderDragging = event.target instanceof Element && !!event.target.closest('input[type=range]');
    if(event.button!==0||prefersReduced.matches)return;
    const shell=document.querySelector('.app-shell');
    if(!shell||shell.classList.contains('ov-no-motion')||shell.classList.contains('ov-mode-performance'))return;
    const target=event.target instanceof Element?event.target.closest('button:not(:disabled),[role="button"],.glass-select-trigger,.nova-file'):null;
    if(!(target instanceof HTMLElement))return;
    const rect=target.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const ripple=document.createElement('span');ripple.className='auralis-tactile-ripple';
    const size=Math.min(96,Math.max(32,Math.max(rect.width,rect.height)*.42));
    ripple.style.width=`${size}px`;ripple.style.height=`${size}px`;
    ripple.style.left=`${event.clientX-rect.left-size/2}px`;
    ripple.style.top=`${event.clientY-rect.top-size/2}px`;
    // position: relative is applied via the style sheet to applicable controls.
    target.appendChild(ripple);
    ripple.addEventListener('animationend',()=>ripple.remove(),{once:true});
    window.setTimeout(()=>ripple.remove(),550);
  };
  let lastSpark = 0;
  const onDragOver=(event:DragEvent | PointerEvent)=>{
    if(prefersReduced.matches || Date.now()-lastSpark<110)return;
    const shell=document.querySelector('.app-shell');
    if(!shell||shell.classList.contains('ov-no-motion')||shell.classList.contains('ov-mode-performance')||!(sliderDragging||shell.classList.contains('auralis-dragging')))return;
    lastSpark=Date.now();
    const spark=document.createElement('span');spark.className='auralis-drag-spark';
    spark.style.left=`${event.clientX}px`;spark.style.top=`${event.clientY}px`;
    document.body.appendChild(spark);
    spark.addEventListener('animationend',()=>spark.remove(),{once:true});
    window.setTimeout(()=>spark.remove(),500);
  };
  const onDragStart=(event:DragEvent)=>{
    if(prefersReduced.matches)return;
    const target=event.target instanceof Element?event.target.closest('.app-shell'):null;
    if(!target||target.classList.contains('ov-mode-performance'))return;
    target.classList.add('auralis-dragging');
  };
  const onDragEnd=()=>document.querySelector('.app-shell')?.classList.remove('auralis-dragging');
  const onPointerUp=()=>{sliderDragging=false;};
  document.addEventListener('pointerdown',onPointerDown,{passive:true});
  document.addEventListener('pointermove',onDragOver,{passive:true});
  document.addEventListener('pointerup',onPointerUp,{passive:true});
  document.addEventListener('pointercancel',onPointerUp,{passive:true});
  document.addEventListener('dragstart',onDragStart);
  document.addEventListener('dragover',onDragOver,{passive:true});
  document.addEventListener('dragend',onDragEnd);
  document.addEventListener('drop',onDragEnd);
  return()=>{document.removeEventListener('pointerdown',onPointerDown);document.removeEventListener('pointermove',onDragOver);document.removeEventListener('pointerup',onPointerUp);document.removeEventListener('pointercancel',onPointerUp);document.removeEventListener('dragstart',onDragStart);document.removeEventListener('dragover',onDragOver);document.removeEventListener('dragend',onDragEnd);document.removeEventListener('drop',onDragEnd);};
}
