import { chapters } from './chapters.js';
import { filmYear } from './film-years.js';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const sceneChoices = [1909,1938,1948,1965,2007,2024];
const noCity = 'The 3D view is unavailable on this device. You can still watch the complete film.';
let currentView = 'intro';
let engine = null;
let pendingEngine;
let renderToken = 0;
let hasCity = true;

function icon(button, name, label) {
  button.querySelector('use').setAttribute('href','#i-'+name);
  button.setAttribute('aria-label',label);
  button.title=label;
}

function weakDevice() {
  const capacity=navigator.deviceMemory;
  const cores=navigator.hardwareConcurrency;
  if (capacity && (capacity<=2 || (cores<=2 && capacity<=4))) return true;
  if (cores===1 || typeof WebGL2RenderingContext==='undefined' || typeof WebAssembly==='undefined') return true;
  try {
    const test=document.createElement('canvas');
    test.width=test.height=1;
    const gl=test.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:false});
    if(!gl)return true;
    const small=gl.getParameter(gl.MAX_TEXTURE_SIZE)<4096 || gl.getParameter(gl.MAX_VERTEX_ATTRIBS)<8;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return small;
  } catch { return true; }
}

function filmOnly(message=noCity) {
  hasCity=false;
  for(const a of document.querySelectorAll('[data-city-link]'))a.hidden=true;
  $('film-only').textContent=message;
  $('film-only').hidden=false;
  $('end-card').querySelector('h2').textContent='Tel Aviv from the dunes';
  if(currentView==='city')navigate('#film',true);
}

for(const year of sceneChoices){
  const c=chapters.find(item=>item.year===year);
  const el=document.createElement('button');
  el.type='button';
  el.className='scene';
  el.setAttribute('aria-label',year+' '+c.label+', play from this scene');
  el.innerHTML=`<span class="scene-thumb"><img width="144" height="81" src="./media/frames/${year}.webp" alt=""><svg><use href="#i-play"/></svg></span>
    <span><span class="date">${year}</span> <span class="name">${c.label}</span></span>`;
  el.addEventListener('click',()=>navigate('#watch/'+c.time));
  $('scene-links').append(el);
}

function show(name) {
  if(name!=='player' && currentView==='player') {
    stopFilm();
    if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  }
  if(name!=='city')engine?.suspend();
  currentView=name;
  root.dataset.view=name;
  ['intro','player','city'].forEach(id=>$(id).hidden=id!==name);
  $('mast').hidden=name==='player';
  for(const link of document.querySelectorAll('.mast nav a')) {
    if((name==='intro' && link.classList.contains('nav-film')) ||
       (name==='city' && link.classList.contains('nav-city')))link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  window.scrollTo(0,0);
}

function navigate(hash,replace=false) {
  if(hash!==location.hash)
    history[replace?'replaceState':'pushState'](null,'',hash);
  route();
}
let lastRoute;
function route() {
  const key=location.hash;
  const token=++renderToken;
  lastRoute=key;
  const [name,value,pin]=key.slice(1).split('/');
  if(name==='watch') {
    show('player');
    startFilm(Number(value)||0);
  } else if(name==='city' && hasCity) {
    show('city');
    $('loader').hidden=false;
    const year=Math.min(2024,Math.max(1909,Number(value)||engine?.year||1909));
    if(!pendingEngine) {
      pendingEngine=import('./explorer.js').then(module=>module.createExplorer({
        reflect(year,pin){
          if(currentView!=='city')return;
          lastRoute='#city/'+year+(pin?'/'+pin:'');
          if(location.hash!==lastRoute)history.replaceState(null,'',lastRoute);
        },
        failure(msg){ filmOnly(msg); }
      })).then(world=>engine=world);
    }
    pendingEngine.then(async instance=>{
      if(token!==renderToken || currentView!=='city')return;
      await instance.resume(year,pin);
    }).catch(error=>{
      if(token!==renderToken)return;
      console.warn('City unavailable.',error.message);
      filmOnly('The 3D city could not load. The film and the historical sources are available.');
    });
  } else {
    if(name==='city' || (name && name!=='film'))history.replaceState(null,'','#film');
    const was=currentView;
    show('intro');
    if(was==='player' || was==='city')$('play-film').focus({preventScroll:true});
  }
}

for(const link of document.querySelectorAll('a[href^="#"]')){
  link.addEventListener('click',event=>{
    if(link.id==='film-city')updateBridge();
    if(event.metaKey || event.shiftKey || event.ctrlKey || event.altKey)return;
    event.preventDefault();
    if(currentView==='player' && link.hasAttribute('data-city-link') && !film.ended){
      history.replaceState(null,'','#watch/'+film.currentTime.toFixed(3));
    }
    navigate(link.getAttribute('href'));
  });
}
document.querySelector('.brand').addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  navigate('#film');
});
window.addEventListener('hashchange',()=>{ if(lastRoute!==location.hash)route(); });
window.addEventListener('popstate',()=>{ if(lastRoute!==location.hash)route(); });
window.addEventListener('pageshow',event=>{
  if(event.persisted && currentView==='city')engine?.refresh();
});

// Keep the large file completely detached from the landing page. Calling
// play in the initiating gesture also works with inline video on iOS.
const film=$('film'),player=$('player'),seek=$('seek');
const bridge=$('film-city'),bridgeText=bridge.querySelector('span');
const status=document.querySelector('.film-status');
let hideTimer,stallTimer,wanted=0,seeking=false,session=0;
function clock(seconds){
  return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
}
function updateBridge(){
  const y=filmYear(film.currentTime,film.videoWidth);
  const path='#city/'+y;
  if(bridge.getAttribute('href')!==path)bridge.setAttribute('href',path);
  const label=film.paused?'Explore '+y+' in 3D':'Explore in 3D';
  if(bridgeText.textContent!==label)bridgeText.textContent=label;
}
function timeDisplay(){
  const time=film.currentTime || 0;
  if(!seeking)seek.value=time;
  seek.style.setProperty('--fill',100*Number(seek.value)/75+'%');
  $('elapsed').textContent=clock(time);
  seek.setAttribute('aria-valuetext',clock(time)+' of 1:15');
  updateBridge();
}
function ui(){
  clearTimeout(hideTimer);
  player.classList.remove('hide-controls');
  if(!film.paused && $('end-card').hidden && !seeking){
    hideTimer=setTimeout(()=>{
      if(!film.paused && !seeking && !player.querySelector('.film-ui :focus-visible'))
        player.classList.add('hide-controls');
    },2450);
  }
}
function message(text,retry=false){
  clearTimeout(stallTimer);
  status.replaceChildren();
  status.hidden=!text;
  status.classList.toggle('retry',retry);
  if(!text)return;
  const item=document.createElement('span');
  item.textContent=text;
  status.append(item);
  if(retry){
    const tryAgain=document.createElement('button');
    tryAgain.className='button primary';
    tryAgain.type='button';
    tryAgain.textContent='Play film';
    tryAgain.addEventListener('click',()=>startFilm(film.currentTime||wanted));
    status.append(tryAgain);
  }
}
function busy(){
  clearTimeout(stallTimer);
  stallTimer=setTimeout(()=>{
    if(currentView==='player' && film.readyState<3 && !film.error)message('Loading film…');
  },650);
}
function begin(){
  const id=session;
  const playing=film.play();
  if(playing)playing.catch(error=>{
    if(id!==session || currentView!=='player'||error.name==='AbortError')return;
    message(error.name==='NotAllowedError'?'Tap to start the film.':'The film could not start. Please try again.',true);
    ui();
  });
}
function startFilm(time) {
  session++;
  wanted=Math.max(0,Math.min(time,74.9));
  $('end-card').hidden=true;
  $('film-city').hidden=!hasCity;
  message('');
  if(!film.hasAttribute('src') || film.error) {
    film.src='./media/film.mp4';
    film.muted=true;
    film.load();
  }
  if(film.readyState>=1) {
    film.currentTime=wanted;
    wanted=null;
  }
  busy();
  begin();
  ui();
}
function stopFilm(){
  session++;
  wanted=null;
  film.pause();
  seeking=false;
  message('');
  clearTimeout(hideTimer);
  clearTimeout(stallTimer);
  player.classList.remove('hide-controls');
}
function toggle(){
  if(film.ended)return startFilm(0);
  if(film.paused)begin();else film.pause();
  ui();
}
film.addEventListener('loadedmetadata',()=>{
  if(wanted!==null){film.currentTime=wanted;wanted=null;}
  timeDisplay();
});
film.addEventListener('timeupdate',timeDisplay);
film.addEventListener('seeked',timeDisplay);
film.addEventListener('play',()=>{
  updateBridge();
  icon($('toggle-film'),'pause','Pause film');
  $('end-card').hidden=true;
  $('film-city').hidden=!hasCity;
  ui();
});
film.addEventListener('playing',()=>{message('');ui()});
film.addEventListener('pause',()=>{
  updateBridge();
  icon($('toggle-film'),'play','Play film');
  ui();
});
film.addEventListener('ended',()=>{
  $('end-card').hidden=false;
  $('film-city').hidden=true;
  message('');
  ui();
});
film.addEventListener('error',()=>{
  if(currentView==='player')message('The movie is unavailable. Please try again.',true);
});
film.addEventListener('waiting',busy);
film.addEventListener('canplay',()=>{if(!status.classList.contains('retry'))message('')});
$('play-film').addEventListener('click',()=>navigate('#watch/0'));
$('replay').addEventListener('click',()=>startFilm(0));
$('toggle-film').addEventListener('click',toggle);
$('screen-toggle').addEventListener('click',()=>{
  if(player.classList.contains('hide-controls')&&matchMedia('(pointer:coarse)').matches){ui();return;}
  toggle();
});
player.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')ui()});
player.addEventListener('focusin',ui);
player.querySelector('.playback').addEventListener('pointerdown',ui);
seek.addEventListener('pointerdown',()=>{seeking=true;ui();});
for(const event of ['pointerup','pointercancel','change'])seek.addEventListener(event,()=>{seeking=false;ui();});
seek.addEventListener('input',()=>{
  const t=Number(seek.value);
  if(film.readyState<1)wanted=t;
  else film.currentTime=t;
  if(t<75){
    $('end-card').hidden=true;
    $('film-city').hidden=!hasCity;
  }
  timeDisplay();
  ui();
});
$('film-fit').addEventListener('click',()=>{
  const fit=player.classList.toggle('wide');
  $('film-fit').setAttribute('aria-label',fit?'Fill phone screen':'Show entire frame');
  $('film-fit').setAttribute('aria-pressed',String(fit));
  ui();
});

async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(player.requestFullscreen && document.fullscreenEnabled)await player.requestFullscreen();
    else if(film.webkitEnterFullscreen)film.webkitEnterFullscreen();
  } catch { ui(); }
}
$('full').addEventListener('click',fullscreen);
document.addEventListener('fullscreenchange',()=>{
  icon($('full'),document.fullscreenElement?'exit':'full',document.fullscreenElement?'Exit full screen':'Full screen');
  ui();
});
if(!(document.fullscreenEnabled && player.requestFullscreen) && !film.webkitEnterFullscreen)$('full').hidden=true;
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && currentView==='player')film.pause();
});
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  if(currentView==='player'){
    if(e.key==='Escape' && !document.fullscreenElement){navigate('#film');return;}
    if(e.target.matches('button,a,input'))return;
    if(e.code==='Space'){e.preventDefault();toggle();}
    else if(e.key==='ArrowRight' || e.key==='ArrowLeft'){
      e.preventDefault();
      film.currentTime=Math.max(0,Math.min(75,film.currentTime+(e.key==='ArrowRight'?5:-5)));
      ui();
    }else if(e.key==='f')fullscreen();
  }
});

if(weakDevice())filmOnly();
route();
