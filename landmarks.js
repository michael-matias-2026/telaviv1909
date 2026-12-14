import {Vector3} from './vendor/three.js';
import {chapters} from './chapters.js';

const $=id=>document.getElementById(id);
const pct=y=>((y-1909)*100/115)+'%';
const overlaps=(a,b)=>a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1];

export function landmarks({choose,jump,cancel,listToggle}){
  const pins=[];
  const compact=matchMedia('(max-width:680px)');
  const copy=new Vector3();
  for(const chapter of chapters){
    const c=chapter;
    const mark=document.createElement('i');
    mark.style.left=pct(c.year);
    $('ticks').append(mark);
    const button=document.createElement('button');
    button.type='button';
    button.style.left=mark.style.left;
    button.textContent=c.year;
    button.title='Go to '+c.year+' · '+c.name;
    button.setAttribute('aria-label',button.title);
    button.addEventListener('click',()=>jump(c.year));
    $('year-links').append(button);

    const row=document.createElement('button');
    row.type='button';
    row.innerHTML=`<strong>${c.year}</strong>${c.name}<svg aria-hidden="true"><use href="#i-next"/></svg>`;
    row.dataset.key=c.key;
    row.addEventListener('click',()=>choose(c,$('milestones')));
    $('directory').append(row);

    const el=document.createElement('button');
    el.type='button';
    el.className='pin';
    el.hidden=true;
    el.dataset.key=c.key;
    el.setAttribute('aria-controls','card');
    el.setAttribute('aria-label',c.pin+', '+c.year+(c.pin===c.name?'':', '+c.name));
    el.title=c.name+' · '+c.year;
    el.innerHTML=`<span>${c.pin}</span><i></i>`;
    el.addEventListener('click',()=>choose(c,el));
    $('pins').append(el);
    const [x,n,y]=c.point;
    pins.push({c,el,mark,button,row,point:new Vector3(x,y,-n)});
  }

  $('list-dismiss').addEventListener('click',()=>cancel(true));
  $('card-dismiss').addEventListener('click',()=>cancel(true));
  $('milestones').addEventListener('click',listToggle);

  function activate(year){
    for(const {c,mark,button,row} of pins){
      mark.classList.toggle('swept',c.year<=year);
      for(const item of [button,row]){
        if(c.year===year)item.setAttribute('aria-current','date');
        else item.removeAttribute('aria-current');
      }
    }
  }

  function showCard(c,focus){
    const panel=$('card');
    panel.hidden=!c;
    if(!c)return;
    $('card-year').textContent=c.year;
    $('card-name').textContent=c.name;
    $('card-story').textContent=c.text;
    $('card-image').src='./media/frames/'+c.year+'.webp';
    const link=$('card-source');
    link.href=c.links[0][1];
    link.querySelector('span').textContent=c.links[0][0];
    link.title=c.links[0][0]+' (opens in a new tab)';
    panel.scrollTop=0;
    if(focus)$('card-dismiss').focus({preventScroll:true});
  }
  function showList(open){
    $('milestones').setAttribute('aria-expanded',String(open));
    $('landmark-list').hidden=!open;
    if(open){
      $('landmark-list').scrollTop=0;
      $('list-dismiss').focus({preventScroll:true});
    }
  }
  function project(camera,target,year,width,height,selection,mask){
    const small=compact.matches;
    const blocked=[mask.tools];
    const yMin=mask.top, yMax=mask.bottom;
    const neighborhood=Math.max(360,camera.position.distanceTo(target)*.89);
    const cap=small?3:5;
    let labels=0;
    for(let i=pins.length-1;i>=0;--i){
      const {c,point,el}=pins[i];
      if(c.year>year || selection || (c.year!==year && point.distanceTo(target)>neighborhood) ||
         (c.year===1909 && year>1909) ||
         (c.year===1925 && year>=1948)){
        el.hidden=true;
        continue;
      }
      copy.copy(point).project(camera);
      const x=Math.round((1+copy.x)*width*.5),y=Math.round((1-copy.y)*height*.5);
      if(Math.abs(copy.z)>1 || y<yMin+25 || y>yMax-11 || x<20 || x>width-20){
        el.hidden=true;
        continue;
      }
      const labelW=el.dataset.width*1 || Math.ceil(32+c.pin.length*(small?5.8:6.25));
      const radius=labelW*.5;
      // Stagger the towers at Sarona and Azrieli without obscuring their crowns.
      const offset=c.key==='landmark' ? -radius*(small?.57:.46) :
        c.key==='square-tower' && year>2017 ? radius*.53 : 0;
      const shift=Math.round(Math.max(radius+10-x,Math.min(width-radius-10-x,offset)));
      const preferred=c.year===year?30:19;
      let stem=0,box,side=false;
      if(labels<cap && Math.abs(shift)<radius-11){
        for(const extension of [0,36,68]){
          const v=preferred+extension;
          box=[x+shift-radius-5,y-v-46,x+shift+radius+5,y-v];
          if(box[1]>=yMin && !blocked.some(b=>overlaps(box,b))){
            stem=v;break;
          }
        }
      }
      // On short landscape screens a high crown can sit just below the mast.
      // Keep the marker attached and put its name alongside it.
      if(!stem && c.year===year && x>labelW+47){
        const left=[x-labelW-36,y-20,x-24,y+20];
        if(left[1]>=yMin && left[3]<=yMax && !blocked.some(b=>overlaps(left,b))){
          stem=22;
          box=left;
          side=true;
        }
      }
      const dot=[x-17,y-17,x+17,y+17];
      if(blocked.some(b=>overlaps(dot,b))){
        el.hidden=true;continue;
      }
      if(stem){
        blocked.push(box);
        labels++;
      }
      blocked.push(dot);
      el.hidden=false;
      el.classList.toggle('is-dot',!stem);
      el.classList.toggle('is-side',side);
      el.classList.toggle('current',year===c.year);
      if(stem){
        el.style.setProperty('--stem',stem+'px');
        el.style.setProperty('--shift',(side?0:shift)+'px');
      }
      el.style.transform=`translate3d(${x}px,${y}px,0)`;
    }
  }
  function measure(){
    for(const {el} of pins){
      el.hidden=false;
      el.classList.remove('is-dot');
    }
    const widths=pins.map(({el})=>el.firstElementChild.offsetWidth);
    pins.forEach(({el},i)=>{el.dataset.width=widths[i];el.hidden=true;});
  }
  return {activate,showCard,showList,project,measure};
}
