import {
  WebGLRenderer, PerspectiveCamera, OrthographicCamera, Scene, Mesh, PlaneGeometry, Vector3,
  Matrix4, ShaderMaterial, DoubleSide, WebGLRenderTarget, NearestFilter, DepthTexture, UnsignedIntType,
  DataTexture, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, GLTFLoader
} from './vendor/three.js';
import { MeshoptDecoder } from './vendor/meshopt.js';
import { cityVertex,cityFragment,skyVertex,skyFragment,depthVertex,depthFragment } from './atmosphere.js';
import { builders,activeCranes } from './construction.js';

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export function ease(a,b,v) {
  const x=clamp((v-a)/(b-a),0,1);
  return x*x*(3-2*x);
}
const base=new URL('./models/',import.meta.url);
async function get(name){
  const controller=new AbortController();
  const watchdog=setTimeout(()=>controller.abort(),30000);
  try{
    const response=await fetch(new URL(name,base),{signal:controller.signal});
    if(!response.ok)throw Error('Missing model '+name);
    return await response.arrayBuffer();
  }finally{clearTimeout(watchdog);}
}

function noise(){
  const pixels=new Uint8Array(128*128*4);
  let seed=1909;
  for(let i=0;i<pixels.length;i+=4){
    seed=Math.imul(seed,1664525)+1013904223>>>0;
    pixels[i]=seed>>>24;
    pixels[i+3]=255;
  }
  const map=new DataTexture(pixels,128,128,RGBAFormat);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// The decoder and offline checks use these same request rules. The two
// close-up packs supplement silhouettes which already load with the district.
export function layersForView(year,pose,east,north,dist){
  const near=(x,n,limit)=>Math.hypot(east-x,north-n)<limit && dist<limit*2.7;
  const wanted=['land'];
  if(year<1910)wanted.push('lottery');
  if(year>=1959)wanted.push('skyscrapers');
  if(year>=1959 && activeCranes(pose))wanted.push('cranes');
  if(year>1909)wanted.push('town','roads');
  if(year>=1930 && near(244,1670,275))wanted.push('fountain');
  if(year>=1910 && near(0,0,180))wanted.push('museum');
  if(year>=1925)wanted.push('blocks','boulevards');
  if(year>=1946)wanted.push('districts');
  return wanted;
}

export async function makeCity(canvas,{invalidate,fail}){
  if(!MeshoptDecoder.supported)throw Error('Meshopt unavailable');
  const [buffer]=await Promise.all([get('city.json'),MeshoptDecoder.ready]);
  const manifest=JSON.parse(new TextDecoder().decode(buffer));
  if(manifest.version!==1 || manifest.poses.length!==116)throw Error('Invalid timeline');
  const assets=new Map(manifest.assets.map(a=>[a.name,a]));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loaded=new Map(),fetching=new Set(),meshes=[];
  let queue=[],active=true;
  const modest=navigator.hardwareConcurrency<=2 || navigator.deviceMemory<=4;
  const renderer=new WebGLRenderer({canvas,alpha:false,antialias:!modest,preserveDrawingBuffer:false});
  renderer.autoClear=false;
  renderer.info.autoReset=false;
  const gl=renderer.getContext();
  // Don't queue a long series of stale views when the GPU falls behind a
  // fast slider. A zero-timeout fence allows input and playback to continue.
  let fence=null,submitted=0;
  function available(now){
    if(!fence)return true;
    const status=gl.clientWaitSync(fence,0,0);
    if(status===gl.TIMEOUT_EXPIRED && now-submitted<2500)return false;
    gl.deleteSync(fence);
    fence=null;
    return true;
  }
  let shaderOK=true;
  renderer.debug.onShaderError=(gl,program,vert,frag)=>{
    shaderOK=false;
    console.error('City shader',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vert),gl.getShaderInfoLog(frag));
  };
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    active=false;
    fail('The 3D view was interrupted. You can still watch the complete film.');
  });

  const camera=new PerspectiveCamera(44,1,.6,9000);
  const city=new Scene(), sky=new Scene();
  const shadowSize=modest?896:matchMedia('(pointer:coarse)').matches?1280:1792;
  const depthTex=new DepthTexture(shadowSize,shadowSize,UnsignedIntType);
  depthTex.magFilter=depthTex.minFilter=NearestFilter;
  const target=new WebGLRenderTarget(shadowSize,shadowSize,{
    depthTexture:depthTex,depthBuffer:true,magFilter:NearestFilter,minFilter:NearestFilter,generateMipmaps:false
  });
  const lamp=new OrthographicCamera(-1,1,1,-1,1,9000);
  const lightView=new Matrix4(), sun=new Vector3(), distance=new Vector3();
  const uniforms={
    uYear:{value:1909},uPose:{value:0},uGold:{value:1},uDusk:{value:0},uNight:{value:0},uAltitude:{value:0},
    uGrain:{value:noise()},uSun:{value:sun},uLightView:{value:lightView},
    uShade:{value:new Vector3(1/shadowSize,.001,0)},uShadow:{value:depthTex},
    uInverseProjection:{value:camera.projectionMatrixInverse},uCameraWorld:{value:camera.matrixWorld}
  };
  const buildings=new ShaderMaterial({uniforms,vertexShader:cityVertex,fragmentShader:cityFragment,
    vertexColors:true,side:DoubleSide});
  const depth=new ShaderMaterial({uniforms:{uYear:uniforms.uYear,uPose:uniforms.uPose},
    vertexShader:depthVertex,fragmentShader:depthFragment,colorWrite:false,side:DoubleSide,
    polygonOffset:true,polygonOffsetFactor:2.55,polygonOffsetUnits:2});
  for(const material of [buildings,depth])material.defaultAttributeValues._level=[0,0,0,0];
  const horizon=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms,vertexShader:skyVertex,fragmentShader:skyFragment,depthTest:true,depthWrite:false
  }));
  horizon.frustumCulled=false;
  sky.add(horizon);
  let objectsChanged=true;
  let rig;
  function poseAt(year){
    const i=Math.floor(year)-1909,sequence=manifest.poses;
    return sequence[i]+((sequence[i+1]??sequence[i])-sequence[i])*(year-Math.floor(year));
  }

  async function load(name) {
    const asset=assets.get(name);
    let bytes;
    for(let i=0;i<2;++i){
      try{
        bytes=await get(asset.file);
        if(bytes.byteLength!==asset.bytes)throw Error('Incomplete file '+name);
        break;
      }catch(e){if(i)throw e;}
    }
    let group=(await loader.parseAsync(bytes,'')).scene;
    const items=new Set(asset.items);
    group.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const data=mesh.userData;
      if(!items.delete(data.batch) || !['_year','_cue','_detail','color','normal','position']
          .every(a=>mesh.geometry.hasAttribute(a)))throw Error('Missing attributes '+mesh.name);
      mesh.material.dispose();
      mesh.material=buildings;
      mesh.matrixAutoUpdate=false;
      mesh.updateMatrix();
      mesh.renderOrder=data.kind==='terrain' ? 1 : 0;
      if(name!=='cranes')meshes.push(mesh);
    });
    if(items.size)throw Error('Incomplete scene '+name);
    if(name==='cranes'){
      rig=builders(group);
      group=rig.group;
    }
    city.add(group);
    loaded.set(name,group);
    objectsChanged=true;
  }

  function pump(){
    if(!active)return;
    for(const name of queue){
      if(fetching.size>=2)return;
      if(fetching.has(name)||loaded.has(name))continue;
      fetching.add(name);
      load(name).then(()=>{
        fetching.delete(name);
        pump();
        invalidate();
      }).catch(e=>{
        active=false;
        console.warn('Model loading stopped.',e.message);
        fail('The 3D city could not load. The film and the historical sources are available.');
      });
    }
  }

  function demand(year,center,playing) {
    const dist=camera.position.distanceTo(center);
    const wanted=layersForView(year,poseAt(year),center.x,-center.z,dist);
    queue=wanted.slice();
    if(playing){
      if(year<1910)queue.push('town','roads');
      if(year>1918 && year<1925)queue.push('blocks','boulevards');
      if(year>1940 && year<1946)queue.push('districts');
      if(year>1952 && year<1959)queue.push('skyscrapers');
    }
    pump();
    const missing=wanted.filter(name=>!loaded.has(name));
    return {ready:!missing.length,land:loaded.has('land'),next:missing[0],
      ratio:1-missing.length/wanted.length,names:wanted};
  }
  function show(year,names) {
    for(const [name,group] of loaded){
      const on=names.includes(name);
      if(group.visible!==on)objectsChanged=true;
      group.visible=on;
    }
    for(const mesh of meshes){
      const {firstYear,batch,ends}=mesh.userData;
      const cohort=Math.ceil(year);
      mesh.visible=firstYear<=cohort && (batch!=='assembly' || (year>1947 && year<1949));
      if(ends.length)mesh.geometry.setDrawRange(0,ends[cohort-1909]);
    }
  }

  let previousPose=-1,previousScale=-1,lastShadow=-1000;
  const previousCenter=new Vector3();
  function shadows(center,dist,now,moving){
    const scale=clamp(dist*.84,24,1640);
    const changed=objectsChanged || previousPose!==uniforms.uPose.value ||
      Math.abs(previousScale-scale)>scale*.11 || previousCenter.distanceTo(center)>.115*scale;
    const power=1.-uniforms.uNight.value*.84;
    if(changed && moving && modest && previousPose>=0){
      uniforms.uShade.value.z=0;
      return;
    }
    if(changed && (!moving || now-lastShadow>165 || objectsChanged && previousPose<0)) {
      lastShadow=now;
      previousPose=uniforms.uPose.value;
      previousScale=scale;
      previousCenter.copy(center);
      objectsChanged=false;
      lamp.left=lamp.bottom=-scale;
      lamp.right=lamp.top=scale;
      lamp.position.copy(center).addScaledVector(sun,4200);
      lamp.lookAt(center);
      lamp.updateProjectionMatrix();
      lamp.updateMatrixWorld();
      lightView.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse);
      city.overrideMaterial=depth;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(city,lamp);
      city.overrideMaterial=null;
      renderer.setRenderTarget(null);
    }
    uniforms.uShade.value.set(1/shadowSize,.91*scale/(shadowSize*8999),power);
  }

  let w=1,h=1,lastW=1,lastH=1;
  let activeRatio=1,frameTime=16;
  const pointer=matchMedia('(pointer:coarse)');
  function resolution(moving){
    const cap=modest?(moving?195000:1050000):moving?(pointer.matches?530000:990000):1680000;
    const scale=Math.min(devicePixelRatio||1,2.05,Math.sqrt(cap/(w*h)))*(moving?activeRatio:1);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(width!==lastW || height!==lastH){
      renderer.setSize(width,height,false);
      lastW=width;
      lastH=height;
    }
  }
  let frame=0;
  function paint(year,center,state,now,moving,dt){
    if(!active || !state.land)return false;
    if(moving && dt>0 && dt<100){
      frameTime=.89*frameTime+.11*dt;
      if(frame%16===0){
        if(frameTime>26)activeRatio=Math.max(.65,activeRatio-.125);
        else if(frameTime<18)activeRatio=Math.min(1,activeRatio+.0625);
      }
    }
    resolution(moving);
    const pose=poseAt(year);
    const gold=1-ease(1909,1918,year),dusk=ease(2008,2024,year),night=ease(2016,2024,year);
    uniforms.uPose.value=pose;
    uniforms.uYear.value=year;
    uniforms.uGold.value=gold;
    uniforms.uDusk.value=dusk;
    uniforms.uNight.value=night;
    uniforms.uAltitude.value=ease(440,1600,camera.position.y);
    sun.set(.396-1.024*gold-.87*dusk,.754-.441*gold-.36*dusk,.606-1.06*gold).normalize();
    show(year,state.names);
    if(rig && rig.group.visible)rig.move(pose);
    // At altitude reserve depth precision for the small height differences
    // between paving and sand. Keep close-ups free to approach a facade.
    const roofLimit=year<1959?96:year<1996?168:year<2012?220:280;
    camera.near=Math.max(clamp(camera.position.y*.034,.105,18),
      clamp((camera.position.y-roofLimit)*.65,0,380));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.info.reset();
    shadows(center,distance.subVectors(center,camera.position).length(),now,moving);
    renderer.clear();
    renderer.render(city,camera);
    renderer.render(sky,camera);
    if(!shaderOK)throw Error('3D shaders unavailable');
    submitted=now;
    fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    ++frame;
    return true;
  }
  return {
    camera,paint,demand,available,
    size(width,height){w=width;h=height;},
    suspend(){active=false;},
    resume(){active=true;objectsChanged=true;},
    get stats(){return {draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      pixels:lastW*lastH,loaded:[...loaded.keys()]};}
  };
}
