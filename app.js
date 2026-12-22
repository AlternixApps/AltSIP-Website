(()=>{
'use strict';
const root=document.documentElement,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');let locale='ru',guide,home,tour,page='home',homeObserved=[],tourActivated=false;
try{const saved=localStorage.getItem('altsip-language');if(window.ALTSIP_COPY[saved])locale=saved;}catch(_){}
const t=k=>window.ALTSIP_COPY[locale]?.[k]||window.ALTSIP_COPY.ru[k]||k;
const icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"></use></svg>';
const sharedAudioSections=['sound','echo','record'].map(id=>$('#'+id));
function placeAudio(){for(const node of sharedAudioSections){const slot=$('[data-home-audio="'+node.id+'"]');if(slot&&node.parentElement!==slot)slot.append(node);}if(!$('#audio-sections')?.children.length)$('#audio-sections')?.remove();}
let audio,frame=0,lastFrame=0,weights=[1,0,0],echoWeights=[1,0],visible={noise:false,echo:false,record:false},packPromises={},lastRecordingState='',controlInput=false;
const audioButtonKeys={},audioControls={};
let waveWorker=null,waveWorkerReady=false,waveWorkerFailed=false,waveWorkerDeadline=0;
const workerCanvases=new Map(),mainCanvases=new Set(),lastWaveOptions=new Map();
const waveSizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{for(const entry of entries){const state=workerCanvases.get(entry.target.id);if(!state)continue;const width=entry.contentRect.width,height=entry.contentRect.height;if(Math.abs(width-state.width)<.01&&Math.abs(height-state.height)<.01)continue;state.width=width;state.height=height;if(width>0&&height>0&&!document.hidden&&page!=='guide'&&state.lastPaint){state.pending={...state.lastPaint,width,height};sendWaveFrame(state);}}}):null;
function removePreview(state){
 if(!state.preview)return;
 window.AltSIPWave.release(state.preview);
 state.preview.remove();state.preview=null;
 if(state.parentPosition!==null)state.canvas.parentElement.style.position=state.parentPosition;
}
function failWaveWorker(){
 if(waveWorkerFailed)return;
 waveWorkerFailed=true;waveWorkerReady=false;clearTimeout(waveWorkerDeadline);waveWorker?.terminate();waveWorker=null;
 // Once a canvas is transferred it cannot regain a main-thread 2D context.
 // Replace only those surfaces, then render through the existing path.
 for(const state of workerCanvases.values()){
  waveSizeObserver?.unobserve(state.canvas);
  let replacement;
  if(state.preview){
   replacement=state.preview;replacement.style.cssText=state.previewStyle;
   replacement.id=state.canvas.id;
   state.canvas.replaceWith(replacement);
   if(state.parentPosition!==null)replacement.parentElement.style.position=state.parentPosition;
  }else{replacement=state.canvas.cloneNode(false);state.canvas.replaceWith(replacement);}
  waveNodes[state.key]=replacement;
  mainCanvases.add(replacement);
 }
 workerCanvases.clear();draw();
}
function ensureWaveWorker(){
 if(waveWorker||waveWorkerFailed)return;
 if(document.hidden||page==='guide')return;
 if(typeof Worker!=='function'||!HTMLCanvasElement.prototype.transferControlToOffscreen||typeof OffscreenCanvas!=='function'){waveWorkerFailed=true;return;}
 try{
  const source=$('script[src*="wave-renderer.js"]')?.src;
  if(!source){waveWorkerFailed=true;return;}
  waveWorker=new Worker(source,{name:'altsip-wave'});
  waveWorkerDeadline=setTimeout(()=>{if(!waveWorkerReady)failWaveWorker();},2500);
  waveWorker.onerror=failWaveWorker;waveWorker.onmessageerror=failWaveWorker;
  waveWorker.onmessage=event=>{
   const {type,id}=event.data;
   if(type==='ready'){
    waveWorkerReady=true;clearTimeout(waveWorkerDeadline);
    // An early visible canvas may already have a 2D context. Migrate its
    // painted frame behind the worker surface without exposing a blank frame.
    for(const canvas of [...mainCanvases])if(canvas.isConnected&&lastWaveOptions.has(canvas))renderWave(canvas,lastWaveOptions.get(canvas));
   }
   else if(type==='unsupported')failWaveWorker();
   else if(type==='painted'){
    const state=workerCanvases.get(id);if(!state)return;
    state.slow=state.pending&&performance.now()-state.postedAt>32?(state.slow||0)+1:0;
    if(state.slow>=3){
      const budget=paintBudget.get(state.canvas);
      if(budget)budget.cached=true;
    }
    state.inFlight=false;removePreview(state);sendWaveFrame(state);
   }
  };
 }catch(_){failWaveWorker();}
}
function sendWaveFrame(state){
 if(!waveWorkerReady||state.inFlight||!state.pending)return;
 const next=state.pending;state.pending=null;state.inFlight=true;state.postedAt=performance.now();
 try{waveWorker.postMessage({type:'render',id:state.canvas.id,...next});}
 catch(_){failWaveWorker();}
}
const paintBudget=new WeakMap();
function renderWave(canvas,options){
 // Adapt to measured cadence instead of classifying devices by browser name.
 let budget=paintBudget.get(canvas);
 if(!budget){budget={at:0,slow:0,cached:false};paintBudget.set(canvas,budget);}
 const now=performance.now(),gap=now-budget.at;budget.at=now;
 if(gap>0&&gap<350)budget.slow=Math.max(0,budget.slow+(gap>39?1:-.5));
 if(budget.slow>=3)budget.cached=true;
 options.cached=budget.cached;
 if(!waveWorkerReady){mainCanvases.add(canvas);lastWaveOptions.set(canvas,options);window.AltSIPWave.render(canvas,options);return;}
 let state=workerCanvases.get(canvas.id);
 if(!state){
  const original=mainCanvases.has(canvas)?canvas:null;
  let replacement=canvas,parentPosition=null,previewStyle='';
  try{
   const key=Object.keys(waveNodes).find(name=>waveNodes[name]===canvas);
   if(!key)throw Error('Unknown wave surface');
   if(original){
    const parent=original.parentElement,box=original.getBoundingClientRect(),parentBox=parent.getBoundingClientRect();
    replacement=original.cloneNode(false);replacement.width=1;replacement.height=1;previewStyle=original.style.cssText;
    if(getComputedStyle(parent).position==='static'){parentPosition=parent.style.position;parent.style.position='relative';}
    original.removeAttribute('id');
    original.style.cssText+=';position:absolute;left:'+(box.left-parentBox.left)+'px;top:'+(box.top-parentBox.top)+'px;width:'+box.width+'px;height:'+box.height+'px;pointer-events:none;z-index:1';
    original.replaceWith(replacement);parent.append(original);waveNodes[key]=replacement;
    mainCanvases.delete(original);lastWaveOptions.delete(original);
   }
   state={canvas:replacement,key,width:replacement.clientWidth,height:replacement.clientHeight,inFlight:false,pending:null,lastPaint:null,preview:original,previewStyle,parentPosition};
   const offscreen=replacement.transferControlToOffscreen();
   workerCanvases.set(replacement.id,state);waveSizeObserver?.observe(replacement);
   waveWorker.postMessage({type:'init',id:replacement.id,canvas:offscreen,waves:options.waves},[offscreen]);
  }catch(_){
   if(state&&workerCanvases.has(state.canvas.id))failWaveWorker();
   else if(original&&replacement!==original){
    original.style.cssText=previewStyle;original.id=replacement.id;replacement.replaceWith(original);
    if(parentPosition!==null)original.parentElement.style.position=parentPosition;
    waveNodes[state?.key||Object.keys(waveNodes).find(name=>waveNodes[name]===replacement)]=original;
    mainCanvases.add(original);lastWaveOptions.set(original,options);
   }else{mainCanvases.add(canvas);lastWaveOptions.set(canvas,options);window.AltSIPWave.render(canvas,options);}
   return;
  }
 }
 const {waves,...paint}=options;
 state.lastPaint={width:state.width,height:state.height,pixelRatio:devicePixelRatio||1,options:paint};
 state.pending=state.lastPaint;
 sendWaveFrame(state);
}
 function translatePreservingViewport(){
 const y=scrollY,view=$('#'+page+'-view');
 const candidates=[...view.querySelectorAll('section[id],section[data-hp-scene],.ag-article')];
 const anchor=candidates.filter(e=>e.getBoundingClientRect().top<=innerHeight*.35).at(-1);
 const key=anchor?.id?{id:anchor.id}:anchor?.dataset.hpScene?{scene:anchor.dataset.hpScene}:anchor?{article:true}:null;
 const offset=anchor?.getBoundingClientRect().top||0,oldHeight=view.style.minHeight;
 root.classList.add('language-layout');view.style.minHeight=view.scrollHeight+'px';
 translate();view.style.minHeight=oldHeight;
 const restore=()=>{const next=key?.id?document.getElementById(key.id):key?.scene?view.querySelector('[data-hp-scene="'+key.scene+'"]'):key?.article?view.querySelector('.ag-article'):null;window.scrollTo({top:y<2?0:next?scrollY+next.getBoundingClientRect().top-offset:y,behavior:'instant'});};
 restore();requestAnimationFrame(()=>{restore();root.classList.remove('language-layout');});
 }
 function translate(){root.lang=locale;

 document.title=t('title');$('meta[name=description]').content=t('description');$('meta[property="og:title"]').content=t('title');$('meta[property="og:description"]').content=t('description');$$('[data-copy]').forEach(e=>e.textContent=t(e.dataset.copy));$$('[data-label]').forEach(e=>e.setAttribute('aria-label',t(e.dataset.label)));$$('[data-language]').forEach(e=>{e.setAttribute('aria-pressed',String(e.dataset.language===locale));if(e.dataset.language===locale)$('#language-current').textContent=e.textContent;});home?.setLocale(locale);placeAudio(page);tour?.setLocale(locale);observeHome();guide?.setLocale(locale);demo?.setLocale?.(locale);renderAudio();}
// Paint the popup outside the header's backdrop root, from the first open frame.
const languageMenu=$('.language-menu'),languageOptions=$('.language-options'),languageTrigger=$('#language-trigger');
let languageOpen=false,languageAnimation;
document.body.append(languageOptions);languageOptions.classList.add('is-portaled');
languageTrigger.setAttribute('aria-controls','site-language-options');languageOptions.id='site-language-options';
function positionLanguageMenu(){const b=languageTrigger.getBoundingClientRect();languageOptions.style.left=Math.max(12,Math.min(innerWidth-197,b.right-185))+'px';languageOptions.style.right='auto';languageOptions.style.top=(b.bottom+10)+'px';languageOptions.style.maxHeight=Math.max(100,innerHeight-b.bottom-24)+'px';}
function setLanguageOpen(open,{focus=false}={}){if(open===languageOpen)return;languageOpen=open;languageAnimation?.cancel();languageTrigger.setAttribute('aria-expanded',String(open));if(open){positionLanguageMenu();languageOptions.hidden=false;if(!reduced.matches)languageAnimation=languageOptions.animate([{opacity:0},{opacity:1}],{duration:120,easing:'ease-out'});if(focus)languageOptions.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});}else languageOptions.hidden=true;}
languageTrigger.addEventListener('click',()=>setLanguageOpen(!languageOpen,{focus:true}));
languageTrigger.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setLanguageOpen(true,{focus:true});}});
languageOptions.addEventListener('keydown',e=>{const buttons=[...languageOptions.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);let next;if(e.key==='ArrowDown')next=(i+1)%buttons.length;else if(e.key==='ArrowUp')next=(i+buttons.length-1)%buttons.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=buttons.length-1;if(next!==undefined){e.preventDefault();buttons[next].focus({preventScroll:true});}else if(e.key==='Tab'&&((e.shiftKey&&i===0)||(!e.shiftKey&&i===buttons.length-1))){e.preventDefault();setLanguageOpen(false);languageTrigger.focus({preventScroll:true});}});
document.addEventListener('pointerdown',e=>{if(languageOpen&&!languageMenu.contains(e.target)&&!languageOptions.contains(e.target))setLanguageOpen(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&languageOpen){setLanguageOpen(false);languageTrigger.focus({preventScroll:true});}});
window.addEventListener('resize',()=>{if(languageOpen)positionLanguageMenu();},{passive:true});
$$('[data-language]').forEach(e=>e.addEventListener('click',()=>{locale=e.dataset.language;translatePreservingViewport();setLanguageOpen(false);languageTrigger.focus({preventScroll:true});try{localStorage.setItem('altsip-language',locale);}catch(_){}}));
function loadPack(kind){
 if(window.ALTSIP_AUDIO_GROUPS?.[kind])return Promise.resolve(window.ALTSIP_AUDIO_GROUPS[kind]);
 if(!packPromises[kind])packPromises[kind]=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  window.AltSIPRoutes.script(script,'owner-audio-'+kind+'.js?v='+encodeURIComponent($('meta[name=altsip-audio-revision]')?.content||'78'));
  script.onload=()=>{const pack=window.ALTSIP_AUDIO_GROUPS?.[kind];if(pack)resolve(pack);else{delete packPromises[kind];script.remove();reject(Error('Missing audio group'));}};
  script.onerror=()=>{script.remove();delete packPromises[kind];reject(Error('Audio load failed'));};document.head.append(script);
 });return packPromises[kind];
}
// Start with the closest example. Do not compete with initial rendering or metered connections.
function anticipateAudio(){
 const connection=navigator.connection;
 const allowed=()=>page==='home'&&!document.hidden&&!connection?.saveData&&!/2g/.test(connection?.effectiveType||'');
 const near=new Set();
 let current=null;
 function warm(kind){
  if(!allowed()||audio.ready[kind])return;
  Promise.resolve().then(()=>audio.prepare(kind)).catch(()=>{}); // A click can retry a failed request.
 }
 function next(){
  if(current||!allowed())return;
  const item=[...near].find(el=>!audio.ready[el.dataset.sample]&&!packPromises[el.dataset.sample]);
  if(!item)return;
  current=item;
  const kind=item.dataset.sample;
  Promise.resolve().then(()=>audio.prepare(kind)).catch(()=>near.delete(item)).finally(()=>{current=null;next()});
 }
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)entry.isIntersecting?near.add(entry.target):near.delete(entry.target);
  next();
 },{rootMargin:'350px 0px 1650px'});
 for(const kind of ['noise','echo','record']){
  const sample=$('#'+(kind==='noise'?'sound':kind)+'-player');
  sample.dataset.sample=kind;
  observer.observe(sample);
  for(const event of ['pointerenter','focusin'])sample.addEventListener(event,()=>warm(kind));
 }
 document.addEventListener('visibilitychange',next);
 connection?.addEventListener?.('change',next);
}
const playerInView=kind=>{
 const rect=$('#'+(kind==='noise'?'sound':kind)+'-player').getBoundingClientRect();
 return page==='home'&&!document.hidden&&rect.bottom>0&&rect.top<innerHeight;
};
audio=new window.AltSIPAudio({loadPack,onChange:renderAudio,durations:{noise:window.ALTSIP_OWNER_WAVES?.['conversation-original']?.duration,echo:window.ALTSIP_OWNER_WAVES?.['echo-original']?.duration,record:window.ALTSIP_OWNER_WAVES?.['recording-a']?.duration}});
const modeNames=['original','light','high'];
const waveNodes={noise:$('#noise-wave'),echo:$('#echo-wave'),recordA:$('#wave-a'),recordB:$('#wave-b')};
const waveGroups={noise:['conversation-original','conversation-light','conversation-processed'].map(n=>window.ALTSIP_OWNER_WAVES?.[n]),echo:['echo-original','echo-processed'].map(n=>window.ALTSIP_OWNER_WAVES?.[n]),recordA:[window.ALTSIP_OWNER_WAVES?.['recording-a']],recordB:[window.ALTSIP_OWNER_WAVES?.['recording-b']]};
function draw(animated=false){animated=animated===true;if(!audio)return;
 if(visible.noise&&(!animated||audio.playing&&audio.kind==='noise'||morphing()))renderWave(waveNodes.noise,{waves:waveGroups.noise,weights,position:audio.position('noise'),playing:audio.playing&&audio.kind==='noise',clean:1-weights[0],warmth:weights[1],reduced:reduced.matches,dark:false});
 if(visible.echo&&(!animated||audio.playing&&audio.kind==='echo'||morphing('echo')))renderWave(waveNodes.echo,{waves:waveGroups.echo,weights:echoWeights,position:audio.position('echo'),playing:audio.playing&&audio.kind==='echo',clean:echoWeights[1],reduced:reduced.matches,dark:false,accent:'#397f8c'});
 if(visible.record&&(!animated||audio.playing&&audio.kind==='record'))for(const[i,k]of ['a','b'].entries())renderWave(waveNodes[i?'recordB':'recordA'],{waves:waveGroups[i?'recordB':'recordA'],weights:[1],position:audio.position('record'),playing:audio.playing&&audio.kind==='record',clean:1,record:true,reduced:reduced.matches,muted:audio.muted[i],dark:false,accent:k==='a'?'#188c72':'#4c8e9a'});
}
let waveDrawPending=false;
function queueWaveDraw(){if(waveDrawPending)return;waveDrawPending=true;requestAnimationFrame(()=>setTimeout(()=>{waveDrawPending=false;if(!needsFrames())draw();},0));}
function morphing(kind='noise'){const target=kind==='echo'?Number(audio.echoProcessed):modeNames.indexOf(audio.noiseMode);return(kind==='echo'?echoWeights:weights).some((v,i)=>v!==(i===target?1:0));}
function needsFrames(){if(document.hidden)return false;return page!=='guide'&&((audio.playing&&visible[audio.kind])||(visible.noise&&morphing())||(visible.echo&&morphing('echo')));}
function tick(now){frame=0;if(now-lastFrame>=15){const dt=Math.max(0,now-lastFrame);lastFrame=now;const blend=1-Math.exp(-dt/108),target=modeNames.indexOf(audio.noiseMode);for(let i=0;i<weights.length;i++){const to=i===target?1:0,v=weights[i];weights[i]=reduced.matches||Math.abs(v-to)<.004?to:v+(to-v)*blend;}for(let i=0;i<echoWeights.length;i++){const to=i===Number(audio.echoProcessed)?1:0,v=echoWeights[i];echoWeights[i]=reduced.matches||Math.abs(v-to)<.004?to:v+(to-v)*blend;}draw(true);}if(needsFrames())frame=requestAnimationFrame(tick);else lastFrame=0;}
function renderAudio(){if(!audio||controlInput)return;
 const listState=JSON.stringify({side:audio.solo,playing:audio.playing&&audio.kind==='record'});
 if(listState!==lastRecordingState){lastRecordingState=listState;document.dispatchEvent(new CustomEvent('sip-demo-recording-state',{detail:JSON.parse(listState)}));}
for(const kind of ['noise','echo','record']){const playing=audio.playing&&audio.kind===kind,key=audio.busy&&audio.kind===kind?'loading':playing?'pause':audio.positions[kind]>=audio.duration(kind)-.02?'replay':'play',signature=locale+':'+key+':'+audio.busy;if(audioButtonKeys[kind]===signature)continue;audioButtonKeys[kind]=signature;const b=$('#'+kind+'-play');b.disabled=audio.busy&&audio.kind===kind;b.setAttribute('aria-label',t(key));b.classList.toggle('is-loading',key==='loading');b.setAttribute('aria-busy',String(key==='loading'));b.innerHTML=key==='loading'?'<span class=audio-spinner aria-hidden=true></span>':icon(playing?'pause':'play');const error=$('#'+kind+'-error');if(key==='loading'){error.textContent=t('loading');error.dataset.loading='true';}else if(error.dataset.loading==='true'){error.textContent='';delete error.dataset.loading;}$('#'+(kind==='noise'?'sound':kind)+'-player').classList.toggle('is-playing',playing);}
 if(audioControls.noiseMode!==audio.noiseMode){audioControls.noiseMode=audio.noiseMode;$$('[data-noise-mode]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.noiseMode===audio.noiseMode)));$('.noise-mode').dataset.mode=audio.noiseMode;}
 if(audioControls.echoProcessed!==audio.echoProcessed){audioControls.echoProcessed=audio.echoProcessed;$('.echo-mode').dataset.mode=audio.echoProcessed?'processed':'original';$$('[data-echo-mode]').forEach(e=>e.setAttribute('aria-pressed',String((e.dataset.echoMode==='processed')===audio.echoProcessed)));}
 if(audioControls.solo!==audio.solo){audioControls.solo=audio.solo;$('.track-selection').dataset.solo=audio.solo;$$('button[data-solo]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.solo===audio.solo)));$$('[data-track-solo]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.trackSolo===audio.solo)));}
 for(const[i,k]of ['a','b'].entries()){if(audioControls['mute'+k]!==audio.muted[i]){audioControls['mute'+k]=audio.muted[i];$('[data-track='+k+']').classList.toggle('muted',audio.muted[i]);}const gain=Math.round(audio.gains[i]*100);if(audioControls['gain'+k]!==gain){audioControls['gain'+k]=gain;const input=$('#gain-'+k);input.value=gain;input.style.setProperty('--range',gain+'%');}}
 const volume=Math.round(audio.volume*100);if(audioControls.volume!==volume){audioControls.volume=volume;for(const input of [$('#master-volume'),$('#echo-volume')]){input.value=volume;input.style.setProperty('--range',volume+'%');}}
 if(!needsFrames())queueWaveDraw();if(needsFrames()&&!frame){lastFrame=performance.now();frame=requestAnimationFrame(tick);}else if(!needsFrames()&&frame){cancelAnimationFrame(frame);frame=0;lastFrame=0;}}
for(const kind of ['noise','echo','record'])$('#'+kind+'-play').addEventListener('click',async()=>{$('#'+kind+'-error').textContent='';try{await audio.play(kind,()=>playerInView(kind));}catch(_){$('#'+kind+'-error').textContent=t('audioError');}});
function setAudioLevel(setter,inputs,value){
 for(const input of inputs){input.value=value;input.style.setProperty('--range',value+'%');}
 // GainNode updates run in the input task; repainting every player and canvas
 // here delays the thumb on a busy main thread without changing the waveform.
 controlInput=true;try{setter(Number(value)/100);}finally{controlInput=false;}
}
$$('[data-noise-mode]').forEach(e=>e.addEventListener('click',()=>audio.setNoiseMode(e.dataset.noiseMode)));
const masterVolume=$('#master-volume'),echoVolume=$('#echo-volume');
for(const input of [masterVolume,echoVolume])input.addEventListener('input',e=>setAudioLevel(v=>audio.setVolume(v),[masterVolume,echoVolume],e.target.value));
$$('[data-echo-mode]').forEach(e=>e.addEventListener('click',()=>audio.setEchoProcessed(e.dataset.echoMode==='processed')));
for(const[i,k]of ['a','b'].entries()){const input=$('#gain-'+k);input.addEventListener('input',e=>setAudioLevel(v=>audio.setGain(i,v),[input],e.target.value));}
$$('button[data-solo]').forEach(e=>e.addEventListener('click',()=>audio.setSolo(e.dataset.solo)));$$('[data-track-solo]').forEach(e=>e.addEventListener('click',()=>audio.setSolo(audio.solo===e.dataset.trackSolo?'both':e.dataset.trackSolo)));
document.addEventListener('sip-demo-recording',async e=>{
 const side=e.detail?.side;if(!['a','b'].includes(side))return;
 if(!e.detail.playing){if(audio.kind==='record')audio.pause();return;}
 audio.setSolo(side);
 if(audio.playing&&audio.kind==='record')return;
 try{await audio.play('record');if(document.hidden)audio.pause();}catch(_){$('#record-error').textContent=t('audioError');}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();else{ensureWaveWorker();renderAudio();}});window.addEventListener('pagehide',()=>audio.pause());window.addEventListener('resize',draw,{passive:true});reduced.addEventListener('change',renderAudio);
const observer=new IntersectionObserver(entries=>{let audioVisibilityChanged=false;for(const e of entries){if(e.isIntersecting)e.target.classList.add('seen');const kind=e.target.id==='sound-player'?'noise':e.target.id==='record-player'?'record':e.target.id==='echo-player'?'echo':null;if(kind){audioVisibilityChanged ||= visible[kind]!==e.isIntersecting;visible[kind]=e.isIntersecting;}if(!e.isIntersecting&&(audio.playing||audio.busy)&&e.target.id===(audio.kind==='noise'?'sound':audio.kind)+'-player')audio.pause();}if(audioVisibilityChanged)draw();if(needsFrames()&&!frame)frame=requestAnimationFrame(tick);},{rootMargin:'0px',threshold:[0,.02]});$$('.reveal').forEach(e=>observer.observe(e));
function observeHome(){for(const section of homeObserved)observer.unobserve(section);homeObserved=$$('#home-overview .hp-tech,#home-overview .hp-history');for(const section of homeObserved){section.classList.add('reveal');observer.observe(section);}}
// The same availability message is used in every downloads block.
const iosCopy={"ru":["AltSIP для iOS в разработке. Когда приложение станет доступно, здесь появится ссылка на загрузку.","Закрыть"],"en":["AltSIP for iOS is in development. A download link will appear here when it is available.","Close"],"uk":["AltSIP для iOS у розробці. Коли застосунок стане доступним, тут з’явиться посилання для завантаження.","Закрити"],"de":["AltSIP für iOS ist in Entwicklung. Sobald die App verfügbar ist, finden Sie hier den Download-Link.","Schließen"],"es":["AltSIP para iOS está en desarrollo. Cuando esté disponible, verás aquí el enlace de descarga.","Cerrar"],"fr":["AltSIP pour iOS est en cours de développement. Le lien de téléchargement apparaîtra ici dès sa sortie.","Fermer"],"it":["AltSIP per iOS è in fase di sviluppo. Il link per il download apparirà qui quando sarà disponibile.","Chiudi"],"pl":["AltSIP na iOS jest w przygotowaniu. Gdy aplikacja będzie dostępna, tutaj znajdziesz link do pobrania.","Zamknij"],"pt":["O AltSIP para iOS está em desenvolvimento. A ligação para descarregar aparecerá aqui quando estiver disponível.","Fechar"]};
const iosStatus=document.createElement('dialog');
iosStatus.id='ios-status';
iosStatus.setAttribute('aria-labelledby','ios-title');
iosStatus.setAttribute('aria-describedby','ios-description');
iosStatus.innerHTML='<h2 id="ios-title">AltSIP · iOS</h2><p id="ios-description"></p><form method="dialog"><button type="submit" autofocus></button></form>';
document.body.append(iosStatus);
document.addEventListener('click',event=>{
 const button=event.target.closest?.('.download-button.ios');
 if(!button||iosStatus.open)return;
 const [message,close]=iosCopy[locale]||iosCopy.en;
 iosStatus.querySelector('p').textContent=message;
 iosStatus.querySelector('button').textContent=close;
 iosStatus.showModal();
});
iosStatus.addEventListener('click',event=>{
 if(event.target!==iosStatus)return;
 const rect=iosStatus.getBoundingClientRect();
 if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)iosStatus.close();
});
let usageReady=false;
// Optional anonymous counters for this origin. No account data, cookies,
// referrer, persistent ID or browser fingerprint is sent to the counter.
function reportUsage(event){
 if(!usageReady||location.origin!=='https://altsipapp.com'||navigator.doNotTrack==='1'||navigator.globalPrivacyControl||navigator.webdriver)return;
 try{
  if(['home','guide','reserve'].includes(event)){
   try{
    const now=Date.now(),key='altsip.last-page',last=Number(sessionStorage.getItem(key));
    sessionStorage.setItem(key,String(now));
    if(!last||now-last>=1800000)event+='-start';
   }catch(_){/* Without tab storage count only page views. */}
  }
  void fetch('/_traffic/'+event,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
    cache:'no-store',redirect:'error',keepalive:true}).catch(()=>{});
 }catch(_){/* Downloads and navigation do not depend on measurement. */}
}
function reportInstaller(event){
 if(!event.isTrusted||event.defaultPrevented||(event.type==='auxclick'&&event.button!==1))return;
 const link=event.target.closest?.('a[href]');
 if(!link)return;
 const key=link.dataset.release;
 if(['windows','macIntel','macArm'].includes(key))reportUsage(key);
 else if(link.classList.contains('android'))reportUsage('android');
 else if(location.pathname==='/reserve/'&&link.origin===location.origin&&link.hasAttribute('download')){
  const name=link.pathname.split('/').pop();
  if(name==='AltSIP-Setup.exe')reportUsage('backup-windows');
  else if(name.endsWith('-arm64.dmg'))reportUsage('backup-macArm');
  else if(name.endsWith('-x86_64.dmg'))reportUsage('backup-macIntel');
 }
}
document.addEventListener('click',reportInstaller);
document.addEventListener('auxclick',reportInstaller);
const downloadDialog=$('#download-dialog');
$('[data-open-download]').addEventListener('click',()=>downloadDialog.showModal());
$('[data-close-download]').addEventListener('click',()=>downloadDialog.close());
downloadDialog.addEventListener('click',event=>{if(event.target!==downloadDialog)return;const r=downloadDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)downloadDialog.close();});
document.addEventListener('click',e=>{for(const m of $$('details.mac-choice'))if(m.open&&!m.contains(e.target))m.open=false;},true);document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const m of $$('details.mac-choice'))if(m.open){m.open=false;m.querySelector('summary').focus({preventScroll:true});}});
$$('[data-release]').forEach(a=>{
 const key=a.dataset.release,href=window.AltSIPRoutes.release(key);
 if(href)a.href=href;
 else if(window.ALTSIP_RELEASES){a.removeAttribute('href');a.setAttribute('aria-disabled','true');}
});
const stage=$('#demo-stage'),host=$('#sip-demo'),position=$('.demo-position');
const demo=window.AltSIPDemo.mount(host,{compactLayout:innerWidth<=800,tourStartNumber:'12025550142',accountNames:['Office','Support','Personal'],accountNumbers:['120142','440128','610148']});
demo.setNumberPreview('12025550142');
host.style.zoom='1.35';
function applySize(){
 const size=demo.getSize(),stageBox=stage.getBoundingClientRect(),width=stageBox.width,height=stageBox.height;if(width<1||height<1)return;
 const density=1.35,copyRight=$('.hero-copy').getBoundingClientRect().right;
 // Reserve the expanded pane and the rotated body's projected edge from the start.
 const maxPaneWidth=684,edgeAllowance=1.08;
 const paneBudget=innerWidth>800?(innerWidth-Math.max(36,innerWidth*.04)-copyRight-24)/(maxPaneWidth*density*edgeAllowance):1;
 const scale=Math.max(.1,Math.min(paneBudget,Math.min(1,(width-18)/(380*density),(height-24)/(560*density))*(innerWidth>800?.9:1)));
 const anchorWidth=(innerWidth<=800?380:maxPaneWidth)*density,anchorHeight=560*density;
 position.style.setProperty('--demo-width',size.width*density+'px');position.style.setProperty('--demo-height',size.height*density+'px');position.style.setProperty('--demo-shell-width',(innerWidth<=800?380:maxPaneWidth)*density+'px');position.style.setProperty('--demo-shell-height',anchorHeight+'px');position.style.setProperty('--demo-scale',scale.toFixed(5));
 position.style.setProperty('--demo-anchor-x',(anchorWidth*scale/2).toFixed(2)+'px');position.style.setProperty('--demo-anchor-y',(anchorHeight*scale/2).toFixed(2)+'px');
 const reservedRight=stageBox.left+width/2-anchorWidth*scale/2+(maxPaneWidth*density+48)*scale;
 const shift=innerWidth>800?Math.min(0,innerWidth-Math.max(36,innerWidth*.04)-reservedRight):0;
 position.style.setProperty('--pane-shift',shift.toFixed(2)+'px');
}
let resizeUnlock;
let lastCompactLayout=innerWidth<=800,stageWidth=0,stageHeight=0,sizeFrame=0;
function scheduleSize(){if(!sizeFrame)sizeFrame=requestAnimationFrame(()=>{sizeFrame=0;applySize();});}
function sizeDemo(){
 const compact=innerWidth<=800;
 if(compact!==lastCompactLayout){lastCompactLayout=compact;demo.setCompactLayout(compact);}
 stage.classList.add('is-resizing');clearTimeout(resizeUnlock);scheduleSize();
 resizeUnlock=setTimeout(()=>stage.classList.remove('is-resizing'),180);
}
host.addEventListener('sip-demo-resize',scheduleSize);
new ResizeObserver(entries=>{const box=entries[0]?.contentRect;if(!box||box.width<1||box.height<1)return;if(Math.abs(box.width-stageWidth)<.5&&Math.abs(box.height-stageHeight)<.5)return;stageWidth=box.width;stageHeight=box.height;sizeDemo();}).observe(stage);
sizeDemo();
root.dataset.theme='light';
demo.setTheme('light');
function syncMotion(){
 const on=page==='home';
 home?.setActive?.(on);
 tour?.setActive?.(on&&tourActivated);
}
// One request per dependency, in order. A failed load can be retried.
const modules=new Map();
function loadGuide(){
 if(window.AltSIPGuideCurrent&&window.AltSIPGuide)return Promise.resolve();
 const names=$('meta[name="guide-scripts"]').content.split(' ');
 return names.reduce((chain,name)=>chain.then(()=>{
  if(!modules.has(name))modules.set(name,new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   window.AltSIPRoutes.script(script,name);
   script.onload=resolve;
   script.onerror=()=>{modules.delete(name);script.remove();reject(Error(name))};
   document.head.append(script);
  }));
  return modules.get(name);
 }),Promise.resolve());
}
// Bind the icon before pushState changes the relative URL of the document.
$('link[rel="icon"]').href=window.AltSIPRoutes.asset('assets/icon.png');
const guideTab=$('#tab-guide');
for(const event of ['pointerenter','focus'])guideTab.addEventListener(event,()=>loadGuide().catch(()=>{}));
function openGuide(){
 const container=$('#guide');
 if(guide){guide.select(location.hash.slice(1)||'install',false);guide.resize();return;}
 container.setAttribute('aria-busy','true');
 loadGuide().then(()=>{
  container.removeAttribute('aria-busy');
  if(page!=='guide'||guide)return;
  guide=window.AltSIPGuide.mount(container,{lang:locale,initialTopic:location.hash.slice(1)});
  guide.select(location.hash.slice(1)||'install',false);
 }).catch(()=>{
  container.removeAttribute('aria-busy');
  if(page!=='guide')return;
  const retry=document.createElement('button');
  retry.textContent='↻ '+t('navGuide');
  retry.className='ag-retry';
  retry.onclick=openGuide;
  container.replaceChildren(retry);
 });
}
const pages=['home','guide'],pageScroll={home:0,guide:0},siteRoutes=window.AltSIPRoutes.create(window.AltSIPRoutes.assetBase);
function setPage(next,{history=true,restore=true}={}){
 if(!pages.includes(next)||next===page)return;
 pageScroll[page]=scrollY;audio.pause();page=next;reportUsage(page);
 if(page==='home')ensureWaveWorker();
 root.dataset.view=page;placeAudio(page);syncMotion();demo.setActive(page==='home');
 for(const id of pages)$('#'+id+'-view').hidden=id!==page;
 for(const b of $$('.page-tabs [data-page]')){b.setAttribute('aria-selected',String(b.dataset.page===page));b.tabIndex=b.dataset.page===page?0:-1;}
 $('.page-tabs').style.setProperty('--page-index',pages.indexOf(page));

 guide?.setTheme?.('light');
 const target=$('#'+page+'-view');target.classList.remove('page-enter');if(history)requestAnimationFrame(()=>target.classList.add('page-enter'));
 window.scrollTo({top:restore?pageScroll[page]:0,behavior:'instant'});
 if(history)window.history.pushState({view:page},'',siteRoutes.path(page,location.search)+(page==='guide'&&guide?.topic()?'#'+guide.topic():''));
 if(page==='guide')openGuide();
 $$('svg use').forEach(node=>{const id=node.getAttribute('href')?.split('#')[1];if(id?.startsWith('i-'))node.setAttribute('href',location.pathname+'#'+id);});
 sizeDemo();scrollMotion();
}
$$('.page-tabs [data-page]').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page)));
document.addEventListener('click',e=>{const link=e.target.closest('[data-route]');if(link){e.preventDefault();setPage(link.dataset.route,{restore:false});if(link.dataset.topic)guide?.select?.(link.dataset.topic);if(link.dataset.anchor){const target=document.getElementById(link.dataset.anchor);if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:'instant'}));}}});
$('.page-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const i=pages.indexOf(page);setPage(e.key==='Home'?'home':e.key==='End'?'guide':pages[(i+(e.key==='ArrowRight'?1:pages.length-1))%pages.length]);$('.page-tabs [data-page='+page+']').focus({preventScroll:true});});
function routeHash(){const canonical=siteRoutes.canonical(location);if(canonical)window.history.replaceState({view:siteRoutes.read(location)},'',canonical);const name=location.hash.slice(1);const next=siteRoutes.read(location);if(next==='guide'&&page==='guide')openGuide();else setPage(next,{history:false});const target=['sound','echo','record','download'].includes(name)?$('#'+name):null;if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:'instant'}));}
window.addEventListener('popstate',routeHash);
window.addEventListener('hashchange',routeHash);
$('.brand').href=siteRoutes.path('home');
$$('[data-route]').forEach(link=>{if(pages.includes(link.dataset.route))link.href=siteRoutes.path(link.dataset.route)+(link.dataset.anchor?'#'+link.dataset.anchor:'');});
$('.brand').addEventListener('click',e=>{e.preventDefault();if(page!=='home')setPage('home',{restore:false});window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});});
$('.back-top').addEventListener('click',e=>{e.preventDefault();window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});});
$('.skip').addEventListener('click',e=>{e.preventDefault();const main=$('#main');main.tabIndex=-1;main.focus({preventScroll:true});main.scrollIntoView({block:'start',behavior:'instant'});});
document.addEventListener('sip-demo-language',e=>{const next=e.detail?.locale;if(!window.ALTSIP_COPY[next])return;locale=next;translatePreservingViewport();try{localStorage.setItem('altsip-language',locale);}catch(_){}});

// The back-to-top affordance is the only scroll-dependent UI. Keep the hero
// heading and device in their settled position instead of painting transforms
// throughout a wheel gesture.
host.inert=true;host.setAttribute('aria-hidden','true');
let backTopHidden;
function scrollMotion(){const hidden=scrollY<300;if(hidden===backTopHidden)return;backTopHidden=hidden;const backTop=$('.back-top');backTop.dataset.hidden=String(hidden);backTop.tabIndex=hidden?-1:0;}
window.addEventListener('scroll',scrollMotion,{passive:true});scrollMotion();
home=window.AltSIPHome?.mount($('#home-overview'),{lang:locale,onMount:placeAudio,onViewport:renderAudio});home?.setTheme?.('light');tour=window.AltSIPTour?.mount(host,{demo,turnElement:$('.demo-turn')});tour?.setLocale(locale);root.dataset.view=page;root.classList.add('js');translate();routeHash();usageReady=true;reportUsage(page);syncMotion();demo.setActive(page==='home');
// Reveal only the populated, measured code-rendered dialer; no bitmap placeholder.
requestAnimationFrame(()=>root.classList.add('hero-ready'));
// Start the scripted tour after the populated dialer reaches the screen.
let tourPaintObserver,tourQueued=false;
const activateTour=()=>{if(tourActivated)return;tourActivated=true;tourPaintObserver?.disconnect();syncMotion();};
const queueTour=()=>{if(tourQueued)return;tourQueued=true;tourPaintObserver?.disconnect();requestAnimationFrame(()=>requestAnimationFrame(activateTour));};
if(performance.getEntriesByName('first-contentful-paint').length)queueTour();
else if(typeof PerformanceObserver==='function'&&PerformanceObserver.supportedEntryTypes?.includes('paint')){
 try{tourPaintObserver=new PerformanceObserver(list=>{if(list.getEntries().some(entry=>entry.name==='first-contentful-paint'))queueTour();});tourPaintObserver.observe({type:'paint',buffered:true});}
 catch(_){queueTour();}
}else queueTour();
window.addEventListener('load',()=>{ensureWaveWorker();draw();anticipateAudio();},{once:true});
})();
