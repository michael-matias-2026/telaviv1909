import { OrbitControls } from './vendor/three.js';
import { makeCity, ease } from './city-model.js';
import { chapters } from './chapters.js';
import { landmarks } from './landmarks.js';
import { era,tourView,overviewView,yearToSecond,secondToYear,focusY } from './views.js';

const $=id=>document.getElementById(id);
const rad=Math.PI/180;
const labels={
  land:'the coast',lottery:'the lottery',town:'the first streets',roads:'the boulevards',
  blocks:'the White City',boulevards:'the gardens',districts:'the eastern districts',
  skyscrapers:'the skyline',museum:'Rothschild Boulevard',fountain:'the square',cranes:'the construction sites'
};

export async function createExplorer({failure,reflect}){
  const area=$('city'), canvas=$('canvas'), slider=$('slider');
  const play=$('play-time');
  const coarse=matchMedia('(pointer:coarse)');
  const short=matchMedia('(max-width:920px)');
  let active=false,broken=false,playing=false,position=0,year=1909,lastYear=0;
  let raf=0,previous=0,holding=false,settleTimer,quick=false,changing=false;
  let width=1,height=1,mask={},selected=null,returnTo=null,free=false,overview=false;
  let listOpen=false,displayReady=false,attempt=0,restoreTo=null;
  let firstPartial=0,partialTimeout=0;
  function failed(reason){
    if(broken)return;
    broken=true;
    suspend();
    failure(reason);
  }
  function request(){
    if(!raf && active && !broken && !document.hidden)raf=requestAnimationFrame(draw);
  }
  const model=await makeCity(canvas,{invalidate:request,fail:failed});
  const camera=model.camera;
  const orbit=new OrbitControls(camera,canvas);
  orbit.enableDamping=false;
  orbit.enablePan=false;
  orbit.rotateSpeed=.61;
  orbit.zoomSpeed=1.19;
  orbit.maxDistance=3170;
  orbit.minPolarAngle=rad*7;
  orbit.maxPolarAngle=rad*86;

  function setButton(){
    const symbol=playing?'pause':year>=2024?'replay':'play';
    const title=playing?'Pause timeline':year>=2024?'Replay timeline':'Play timeline';
    play.querySelector('use').setAttribute('href','#i-'+symbol);
    play.setAttribute('aria-label',title);
    play.title=title;
    play.setAttribute('aria-pressed',String(playing));
    area.dataset.playing=String(playing);
  }
  function updateReadout(){
    const y=Math.floor(year+.00001);
    if(lastYear===y)return;
    lastYear=y;
    slider.value=String(y);
    $('year').textContent=y;
    const label=era(y);
    $('era').textContent=label;
    slider.setAttribute('aria-valuetext',y+' · '+label);
    slider.style.setProperty('--fill',(y-1909)*100/115+'%');
    pins.activate(y);
    setButton();
  }

  function bounds(){
    if(!active)return;
    width=area.clientWidth;
    height=area.clientHeight;
    if(!width || !height)return;
    const toolbox=document.querySelector('.view-tools').getBoundingClientRect();
    const bar=document.querySelector('.timeline').getBoundingClientRect();
    const header=$('mast').getBoundingClientRect();
    mask={tools:[toolbox.left-6,toolbox.top-6,toolbox.right+6,toolbox.bottom+6],
      top:header.bottom-1,bottom:bar.top-6};
    pins.measure();
    model.size(width,height);
    fit();
    request();
  }
  function fit(){
    const portrait=ease(.85,.44,width/height);
    camera.fov=overview&&!selected?overviewView(width,height)[7]:44+portrait*11;
    camera.aspect=width/height;
    // Keep the focus clear of the controls and any open source card.
    let x=.5,y=focusY(height);
    if(selected){
      const rect=$('card').getBoundingClientRect();
      if(width<=680 && height>540){
        y=Math.min(.395,Math.max(.22,(rect.top+mask.top)*.5/height));
      }else{
        x=(rect.right+width-60)*.5/width;
        y=(mask.top+mask.bottom)*.5/height;
      }
    }
    camera.setViewOffset(width,height,(.5-x)*width,(.5-y)*height,width,height);
    if(!free)frameView();
    viewTools();
  }
  function frameView(){
    const [east,north,elevation,meters,yaw,pitch,scale]=overview&&!selected
      ?overviewView(width,height):tourView(year,selected?.key);
    const portrait=ease(.88,.42,width/height);
    const r=meters*(1+(scale-1)*portrait);
    const flat=r*Math.cos(pitch*rad);
    orbit.minDistance=Math.max(11,Math.min(168,r*.18));
    orbit.target.set(east,elevation,-north);
    camera.position.set(east+flat*Math.cos(yaw*rad),elevation+r*Math.sin(pitch*rad),
      -north+flat*Math.sin(yaw*rad));
    changing=true;
    orbit.update();
    changing=false;
  }

  function settle(){
    quick=true;
    clearTimeout(settleTimer);
    settleTimer=setTimeout(()=>{
      quick=false;
      if(!active)return;
      if(!playing)reflect(Math.floor(year),selected?.key);
      request();
    },145);
  }
  function stop(){
    if(!playing)return;
    playing=false;
    setButton();
    reflect(Math.floor(year),selected?.key);
    request();
  }
  function cancel(restoreFocus=false){
    const wasOpen=selected || listOpen;
    if(!wasOpen)return;
    selected=null;
    listOpen=false;
    area.dataset.ready='false';
    pins.showCard(null);
    pins.showList(false);
    fit();
    reflect(Math.floor(year));
    restoreTo=restoreFocus?(returnTo||$('milestones')):null;
    returnTo=null;
    request();
  }
  function listToggle(){
    stop();
    if(listOpen){cancel(true);return;}
    cancel();
    returnTo=$('milestones');
    listOpen=true;
    pins.showList(true);
  }
  function choose(chapter,from){
    stop();
    restoreTo=null;
    listOpen=false;
    pins.showList(false);
    returnTo=from;
    selected=chapter;
    year=chapter.year;
    free=false;
    displayReady=false;
    area.dataset.ready='false';
    pins.showCard(chapter,!!from);
    updateReadout();
    fit();
    reflect(year,chapter.key);
    request();
  }
  function jump(y,fromInput=false){
    stop();
    cancel();
    if(!fromInput){
      free=false;
      viewTools();
    }
    year=Math.min(2024,Math.max(1909,Math.round(y)));
    updateReadout();
    if(!free)frameView();
    if(fromInput)settle();
    else reflect(year);
    area.dataset.ready='false';
    request();
  }
  function togglePlay(){
    if(playing){stop();return;}
    cancel();
    if(year>=2024)jump(1909);
    position=yearToSecond(year);
    previous=0;
    playing=true;
    setButton();
    request();
  }

  const pins=landmarks({choose,jump:y=>jump(y),cancel,listToggle});
  function viewTools(){
    const fixed=(free||overview) && !selected;
    const aerial=overview&&!free&&!selected;
    const canCompare=!fixed&&!selected;
    const title=canCompare?'Compare years from above':fixed?'Return to guided view':'Reset camera';
    const button=$('reset');
    button.classList.toggle('fixed-view',fixed);
    button.title=title;
    button.setAttribute('aria-label',title);
    button.querySelector('use').setAttribute('href',canCompare?'#i-map':'#i-reset');
    canvas.dataset.mode=selected?'landmark':free?'free':aerial?'overview':'guided';
    $('orbit-tip').textContent=aerial?(short.matches?'Overview':'Overview · Move the slider to compare'):
      fixed?(short.matches?'Free view':'Reset camera to follow the timeline'):
      (short.matches?'Drag to orbit':'Drag to orbit · '+(coarse.matches?'Pinch':'Scroll')+' to zoom');
  }
  function describeView(){
    const distance=Math.round(orbit.getDistance()*10)/10;
    const pitch=Math.round((90-orbit.getPolarAngle()/rad)*10)/10;
    const bearing=Math.round(orbit.getAzimuthalAngle()/rad*10)/10;
    canvas.dataset.distance=distance;
    canvas.dataset.pitch=pitch;
    canvas.dataset.bearing=bearing;
    canvas.setAttribute('aria-description',Math.floor(year)+', '+era(Math.floor(year))+
      '. Camera '+Math.round(distance)+' metres from the center, looking down '+Math.round(pitch)+' degrees.');
    viewTools();
  }
  function displayProgress(state,painted) {
    displayReady=state.ready;
    if(painted)$('loader').hidden=true;
    $('load-bar').value=state.ratio;
    $('progress').hidden=state.ready || !$('loader').hidden;
    if(!state.ready){
      const text='Loading '+(labels[state.next]??'the city')+'…';
      const msg=$('loader').hidden ? $('progress') : $('load-text');
      if(msg.textContent!==text)msg.textContent=text;
    }
  }
  function draw(now){
    raf=0;
    if(!active || broken || document.hidden)return;
    try{
      const dt=previous?now-previous:0;
      previous=now;
      if(playing && displayReady){
        position+=Math.min(.2,dt*.001);
        year=secondToYear(position);
        updateReadout();
        if(!free)frameView();
        if(year===2024)stop();
      }
      const state=model.demand(year,orbit.target,playing);
      const moving=quick || holding || playing;
      if(!model.available(now)){
        area.dataset.ready='false';
        displayProgress(state,false);
        request();
        return;
      }
      // Combine files that arrive in one burst. On slower connections draw
      // the coast and successive layers as they become available.
      if(!firstPartial && !state.ready)firstPartial=now;
      const canPaint=state.ready || (state.land && now-firstPartial>950);
      if(!canPaint && !partialTimeout && state.land){
        partialTimeout=setTimeout(()=>{partialTimeout=0;request();},980);
      }
      const painted=canPaint && model.paint(year,orbit.target,state,now,moving,dt);
      if(painted){
        if(!moving)describeView();
        clearTimeout(partialTimeout);
        partialTimeout=0;
        firstPartial=0;
        pins.project(camera,orbit.target,Math.floor(year),width,height,selected,mask);
        // A slow GPU can defer the first frame after a card closes. Wait for
        // projection before testing whether its original pin is still in view.
        if(restoreTo && state.ready && !moving){
          const element=restoreTo;
          restoreTo=null;
          if(!selected && !listOpen && (document.activeElement===document.body ||
              document.activeElement?.closest('[hidden]'))){
            (element.getClientRects().length?element:$('milestones')).focus({preventScroll:true});
          }
        }
        area.dataset.frame=String(++attempt);
        area.dataset.year=String(Math.floor(year));
        area.dataset.ready=String(state.ready && !moving);
        area.dataset.quality=moving?'motion':'still';
      }
      displayProgress(state,painted);
      if(playing && displayReady)request();
      else if(!moving || !displayReady)previous=0;
    } catch(e) {
      console.warn('3D view stopped.',e.message);
      failed('The interactive view was interrupted. You can still watch the complete film.');
    }
  }
  function moved(){
    if(changing || !active)return;
    stop();
    area.dataset.ready='false';
    if(!free){free=true;viewTools();}
    settle();
    request();
  }
  orbit.addEventListener('change',moved);
  orbit.addEventListener('start',()=>{
    stop();
    holding=true;
    if(listOpen)cancel();
  });
  orbit.addEventListener('end',()=>{
    holding=false;settle();request();
  });
  $('zoom-in').addEventListener('click',()=>orbit.dollyIn(.738));
  $('zoom-out').addEventListener('click',()=>orbit.dollyOut(.738));
  function reset(){
    stop();
    cancel();
    free=false;
    overview=false;
    area.dataset.ready='false';
    fit();
    request();
  }
  $('reset').addEventListener('click',()=>{
    if(free || overview || selected){reset();return;}
    cancel();
    overview=true;
    area.dataset.ready='false';
    fit();
    request();
  });
  slider.addEventListener('pointerdown',stop);
  slider.addEventListener('input',()=>jump(Number(slider.value),true));
  slider.addEventListener('change',()=>{
    if(!playing)reflect(Math.floor(year),selected?.key);
  });
  play.addEventListener('click',togglePlay);
  canvas.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const keys={
      ArrowLeft:()=>orbit.rotateLeft(.158),ArrowRight:()=>orbit.rotateLeft(-.158),
      ArrowUp:()=>orbit.rotateUp(.124),ArrowDown:()=>orbit.rotateUp(-.124),
      '+':()=>orbit.dollyIn(.782),'=':()=>orbit.dollyIn(.782),'-':()=>orbit.dollyOut(.782),
      Home:reset,' ':togglePlay
    };
    if(Object.hasOwn(keys,e.key)){e.preventDefault();keys[e.key]();}
  });
  window.addEventListener('keydown',e=>{
    if(!active || e.key!=='Escape')return;
    if(selected||listOpen)cancel(true);
    else if(playing)stop();
    else document.querySelector('.nav-film').click();
  });
  document.addEventListener('visibilitychange',()=>{
    if(!active)return;
    if(document.hidden)stop();
    else{previous=0;request();}
  });
  const observer=new ResizeObserver(bounds);
  observer.observe(area);
  function suspend(){
    active=false;
    restoreTo=null;
    model.suspend();
    orbit.enabled=false;
    cancelAnimationFrame(raf);
    clearTimeout(settleTimer);
    clearTimeout(partialTimeout);
    firstPartial=partialTimeout=0;
    raf=0;quick=false;holding=false;previous=0;playing=false;
    setButton();
  }
  function resume(y,key){
    if(broken)return;
    active=true;
    overview=false;
    free=false;
    orbit.enabled=true;
    model.resume();
    displayReady=false;
    area.dataset.ready='false';
    bounds();
    const chapter=chapters.find(c=>c.key===key);
    if(chapter)choose(chapter,null);
    else jump(y);
    request();
  }
  return {resume,suspend,refresh:bounds,get year(){return Math.floor(year);}};
}
