// Bind the recorded local-space Blender rig to the six construction sites.
// All six mesh sources are identical. These paths preserve the camera film's
// mast height, turn, hook travel and retirement time in scene seconds.
import {Group} from './vendor/three.js';

const {cos,sin}=Math;
const shalom=.1*Math.PI-.038,landmark=-.21;
export const sites=[
  // name, east, north, start, end, height, bearing, scale, sweep, base
  ['Shalom Meir',-196+4*cos(shalom)-.5*sin(shalom),165+4*sin(shalom)+.5*cos(shalom),
    36.61,40.06,118.1,.18,1.04,-1.7,0],
  ['Circle',1827,1229,50.81,53.09,185,1.61,1.24,-1.6,0],
  ['Triangle',1903,1166,51.05,53.13,167,-1.91,1.24,1.5,0],
  ['Square',1917,1285,56.55,57.76,152,-1.91,1.24,-1.6,35.93],
  ['Sarona',1630,988,62.29,64.30,232,1.11,1.33,-1.57,0],
  ['Landmark A',1360-2*sin(landmark),770+2*cos(landmark),66.16,70.15,158.4,.621,1.25,1.7,0]
];
function ramp(a,b,t){
  const k=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return k*k*(3-2*k);
}
export function extension(site,t){
  const start=site[3],end=site[4];
  return ramp(start,start+.32,t)*(1-ramp(end-.376,end+.057,t));
}
export function activeCranes(t){
  return sites.some(s=>extension(s,t)>=.009);
}

export function builders(source){
  const group=new Group();
  const parts={};
  source.traverse(m=>{if(m.isMesh)parts[m.userData.batch]=m;});
  const section=name=>parts[name].clone();
  const motions=sites.map(site=>{
    const [name,east,north,start,end,height,angle,span,swing,base]=site;
    const platform=new Group(),arm=new Group(),car=new Group(),lines=new Group(),hook=new Group();
    platform.name=name;
    group.add(platform);
    platform.add(section('mast'),arm);
    arm.add(section('jib'),car);
    car.add(section('trolley'),lines,hook);
    lines.add(section('lines'));
    hook.add(section('hook'));
    return t=>{
      const k=extension(site,t);
      platform.visible=k>=.009;
      if(!platform.visible)return;
      const progress=(t-start)/(end-start);
      const turn=angle+swing*(1.9*progress+.54*sin(progress*6.79+.41));
      const scale=span*k;
      const rise=base+(height-base)*ramp(start,end,t);
      platform.position.set(east,rise+16.43*scale,-north);
      platform.scale.setScalar(scale);
      arm.rotation.y=turn;
      car.position.x=21.11+11*sin(4.29*t);
      const lower=2.65*sin(6.76*t);
      hook.position.y=lower;
      lines.scale.y=1-lower/13.83;
      lines.position.y=4.42*(1-lines.scale.y);
    };
  });
  return {group,move:t=>motions.forEach(position=>position(t))};
}
