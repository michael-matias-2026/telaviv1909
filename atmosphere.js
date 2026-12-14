// Three compiles these materials as GLSL ES 3. The palette is display-referred.
// Both the depth pass and the painted pass use the very same construction cues.
const motion = `
attribute vec4 _cue;
attribute vec4 _detail;
attribute vec4 _level;
attribute float _year;
uniform float uPose;
uniform float uYear;
float ramp(float a, float b, float t) {
  float s=clamp((t-a)/max(b-a,1.),0.,1.);
  return s*s*(3.-2.*s);
}
vec3 build(out float k) {
  float t=(uPose+1.)*500.;
  k=ramp(_cue.x,_cue.y,t)*(1.-ramp(_cue.z,_cue.w,t));
  vec3 p=(modelMatrix*vec4(position,1.)).xyz;
  float floorY=_detail.w*.01;
  if(_detail.z==15.){
    k=1.;
  } else if(_detail.z==16.) {
    p.xz-=_detail.xy*(.0625*(1.-k));
  } else if(_detail.z==6.) {
    p.y=mix(p.y,floorY,k); // the dunes level under the first streets
  } else {
    if(_year>ceil(uYear)) k=0.;
    if(_detail.w< -32767.5) {
      // The named towers have a rising work front. The finished floors
      // underneath keep their own height and their original window spacing.
      float top=mix(_level.x-.1,_level.y+.1,k);
      if(top<_level.z)k=0.;
      p.y=min(p.y,top*.01);
    }else p.y=mix(floorY,p.y,k);
  }
  return p;
}
`;

export const depthVertex=motion+`
void main(){
  float k;
  vec3 p=build(k);
  gl_Position=k<.00005 && _detail.z!=6. ? vec4(3.,3.,3.,1.) : projectionMatrix*viewMatrix*vec4(p,1.);
}
`;
export const depthFragment=`void main(){ gl_FragColor=vec4(1.); }`;

export const cityVertex=motion+`
uniform mat4 uLightView;
varying vec3 vPaint;
varying vec4 vPosition;
varying vec3 vNormal;
varying vec3 vLight;
varying vec4 vDetail;
void main(){
  float k;
  vec3 p=build(k);
  if(k<.00005 && _detail.z!=6.) {
    gl_Position=vec4(3.,3.,3.,1.);
    return;
  }
  vNormal=normalize(transpose(mat3(viewMatrix))*normalMatrix*normal);
  if(_detail.z==6.) vNormal=mix(vNormal,vec3(0.,1.,0.),k*_detail.y*.01);
  vPosition=vec4(p,k);
  vDetail=vec4(_detail.xy*.0625,_detail.z,_level.w);
  vLight=(uLightView*vec4(p,1.)).xyz*.5+.5;
  vPaint=max(vec3(.021),1.055*pow(max(color.rgb,vec3(0.)),vec3(.4166667))-.055);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`;
const palette=`
uniform float uDusk;
uniform float uNight;
uniform float uGold;
uniform float uAltitude;
uniform vec3 uSun;
uniform sampler2D uGrain;

float hash21(vec2 p) {
  vec3 p3=fract(p.xyx*vec3(.1031,.11369,.13787));
  p3+=dot(p3,p3.yzx+19.19);
  return fract((p3.x+p3.y)*p3.z);
}
float grain(vec2 pt) {
  return texture2D(uGrain,pt*(1./128.)).r;
}
vec3 edgeColor(){
  vec3 warm=mix(vec3(.98,.902,.78),vec3(1.,.823,.568),uGold);
  return mix(mix(warm,vec3(1.,.63,.414),uDusk),vec3(1.,.546,.309),uNight);
}
vec3 dust(){
  return mix(mix(vec3(.766,.826,.85),vec3(.96,.763,.528),uGold),vec3(.45,.306,.462),uNight);
}
float sq(float x){return x*x;}
`;

export const cityFragment=palette+`
varying vec3 vPaint;
varying vec4 vPosition;
varying vec3 vNormal;
varying vec3 vLight;
varying vec4 vDetail;
uniform sampler2D uShadow;
uniform vec3 uShade;
uniform float uPose;

float occ(vec2 p, float z){
  return step(texture2D(uShadow,p).r,z);
}
float shade(vec3 coord, float ndl){
  vec2 q=coord.xy;
  float border=max(abs(q.x-.5),abs(q.y-.5));
  if (border>=.5||uShade.z<.001||ndl<=0.) return 0.;
  float bias=uShade.y*clamp(.65+.9*(1.-ndl),.2,1.9);
  float z=coord.z-bias;
  vec2 pix=q/uShade.x-.5;
  vec2 f=fract(pix);
  vec2 low=(floor(pix)+.5)*uShade.x, high=low+uShade.x;
  float lo=mix(occ(low,z),occ(vec2(high.x,low.y),z),f.x);
  float hi=mix(occ(vec2(low.x,high.y),z),occ(high,z),f.x);
  return mix(lo,hi,f.y)*(1.-smoothstep(.415,.5,border))*uShade.z;
}

// Antialiased rectangles with a coverage estimate as the room size drops
// below one pixel. Keep the original module spacing on tapered facades.
float band(float x, float halfWidth, float d){
  float w=max(.006,.55*d);
  float window=1.-smoothstep(halfWidth-w,halfWidth+w,abs(fract(x)-.5));
  return mix(window,halfWidth*2.,smoothstep(.28,1.2,d));
}
vec3 windows(vec3 paint, vec2 uv, vec2 duv, vec3 N, vec3 eye, float style, float h){
  bool glass=style==4. || style==5.;
  bool ribbon=style==2.;
  bool slab=style==3.;
  float a=slab?.384:(ribbon?.441:(glass?.474:.265));
  float b=slab?.302:(ribbon?.255:(glass?.372:.283));
  float pane=band(uv.x,a,duv.x)*band(uv.y,b,duv.y);
  vec3 reflection=reflect(-eye,N);
  float top=clamp(reflection.y*2.+.59,0.,1.);
  float rim=pow(clamp(1.-abs(dot(N,eye)),0.,1.),2.);
  float seed=hash21(floor(uv)+floor(vPaint.rg*215.));
  float clear=1.-smoothstep(.41,1.51,max(duv.x,duv.y));
  float brightness=(seed-.5)*clear;
  float reflectedSun=pow(max(0.,dot(reflection,normalize(vec3(-.84,.13,.52)))),10.);
  vec3 paneTint=mix(vec3(.066,.153,.245),vec3(.341,.583,.721),top);
  paneTint+=rim*vec3(.155,.178,.176);
  if(glass){
    paneTint=mix(paneTint,paint,.14);
    paneTint+=mix(vec3(.08,.063,.029),vec3(.39,.199,.119),uDusk)*reflectedSun;
    paint=mix(paint,vec3(.871,.854,.775),.13);
  }else{
    paneTint*=.682;
    if(ribbon) paneTint*=.82;
  }
  vec3 evening=mix(vec3(.066,.116,.221),vec3(.365,.349,.483),top);
  evening+=vec3(.34,.127,.069)*reflectedSun+rim*vec3(.118,.132,.135);
  if(glass)evening+=vec3(.121,.065,.063)*smoothstep(26.,185.,h);
  paneTint=mix(paneTint,evening,uNight)+brightness*(glass?.174:.072);
  float lit=glass?smoothstep(.713,.944,seed):smoothstep(.756,.917,seed);
  // Preserve the aggregate light in distant windows when whole floors
  // fit within a single pixel in the aerial view.
  lit=mix((glass?.157:.108)*(1.+uAltitude*.79),lit,clear);
  float power=smoothstep(.16,1.,uDusk*.24+uNight*.85)*mix(.7,1.,smoothstep(0.,40.,h));
  vec3 lamp=glass ? mix(vec3(1.,.817,.562),vec3(.836,.889,1.),step(.34,hash21(floor(uv*.74)))) : vec3(1.,.677,.338);
  paneTint+=lamp*lit*power*(glass?1.12:1.76);
  return mix(paint,paneTint,pane);
}

// Keep the narrow trim on the five named facades legible when the geometry
// is smaller than a pixel. Dimensions come from scripts/landmarks.py.
vec3 trim(vec3 c,vec3 p,float id,float width,float range) {
  float height=id==102.?187.:id==105.?169.:id==108.?154.:id==111.?237.:161.7;
  float cap=1.-smoothstep(.85,3.8,abs(p.y-height+.69));
  float d=smoothstep(520.,1240.,range);
  c+=mix(vec3(.74,.866,1.),vec3(1.,.736,.524),step(102.5,id))*cap*(.39+.32*d);
  if(id==115. && p.y>13. && p.y<160.28) {
    // The two wings sit 20.78 m either side of the atrium and repeat
    // their half-diamonds every 16.36 m in the rotated site grid.
    vec2 a=mat2(.978031,.20846,-.20846,.978031)*vec2(p.x-1360.,-p.z-770.);
    vec2 q=a-sign(a.y)*vec2(1.45,20.78);
    if(q.x>22.66 && abs(q.y)<16.41){
      float curve=abs(mod((p.y-13.)/16.36+1.,2.)-1.);
      float wire=.716*abs(abs(q.y)-15.93*curve);
      float beam=1.-smoothstep(.14,max(.58,min(3.2,width*.84)),wire);
      c+=vec3(.751,.874,1.)*d*(.829*beam+.241*exp(-wire*.52));
    }
  }
  return c;
}

// Use the original motorway strips. Each 26-metre UV span is shared by
// the opposing lanes. The streaks grow in the same evening light as the film.
vec3 carriageway(vec2 uv,vec2 duv,vec3 p,vec3 asphalt) {
  float n=-p.z;
  float middle=1900.+.266*n-90.*cos(.0021*n-1.6)+125.*sin(.00123*n-2.8)
    +.000043*sq(max(0.,n-1400.));
  float u=uv.x*.03125;
  float f=1.-abs(u);
  float lamp=1.-uv.y*.03125;
  float lane=u*3.03;
  float id=floor(lane+.5);
  float direction=p.x>middle?1.:-1.;
  float along=n*(.026+.0011*id)+id*2.675+(.27+.414*uPose)*direction;
  float sampleId=hash21(vec2(id,floor(along)));
  float blur=clamp(duv.x*.03125,.015,1.);
  float close=1.-smoothstep(.09,.62,blur);
  float track=band(lane+.5,.171,duv.x*.094);
  float vehicle=band(along,.064,duv.y*.024);
  vec3 body=mix(vec3(.255,.169,.154),vec3(.922,.849,.723),sampleId);
  float inside=1.-smoothstep(.78,.93,abs(u));
  asphalt=mix(asphalt,body,track*vehicle*inside*close*(1.-uDusk));
  vec3 streak=mix(vec3(1.,.87,.595),vec3(1.,.167,.067),step(0.,direction));
  float tail=band(along,.172+.251*sampleId,duv.y*.023);
  float spots=smoothstep(.42,.88,lamp)*smoothstep(.25,.97,abs(u));
  vec3 lit=streak*(.255+.324*tail+track*tail*1.072)*inside;
  lit+=vec3(.857,.521,.237)*spots;
  return asphalt+uNight*lit+vec3(.088,.063,.029)*uDusk*f;
}

// The first two strands of the survey grid hug the actual sand surface.
// The bend points and the eighteen-degree lot orientation are from the film.
float survey(vec2 p,float width){
  float u=.9510565*p.x-.309017*p.y;
  float v=abs(-.309017*p.x-.9510565*p.y+25.);
  float bend=7.7+clamp((v-6.92)/8.38,0.,1.)*2.30;
  float d=abs(bend-u);
  float stem=smoothstep(3.35,6.45,v)*(1.-smoothstep(15.27,15.46,v));
  float path=exp(-d*4.4)*stem;
  path+=exp(-abs(v-15.3)*3.9)*(1.-smoothstep(3.,7.,abs(u-10.)));
  path+=.55*(1.-smoothstep(.021,.069+width,d))*stem;
  return path*(1.-smoothstep(2.07,2.88,uPose));
}

void main(){
  vec3 p=vPosition.xyz;
  vec3 N=normalize(vNormal);
  vec3 eye=cameraPosition-p;
  float range=length(eye);
  eye*=1./max(range,.001);
  float style=floor(vDetail.z+.5);
  vec2 uv=vDetail.xy, duv=fwidth(uv);
  vec3 pixel=fwidth(p);
  float footprint=length(pixel.xz);
  if (style==6. && p.y< -4.5) discard;
  float ndl=dot(N,uSun);
  float shadow=shade(vLight,ndl);
  if(style==6.)shadow*=1.-uGold*smoothstep(39.,79.,range);
  float skylight=.526+.172*max(0.,N.y);
  vec3 key=mix(vec3(.599,.536,.428),vec3(.68,.364,.194),uDusk);
  float light=(.067+.95*max(0.,ndl))*(1.-shadow);
  vec3 lightColor=skylight*vec3(.908,1.,1.119)+light*key;
  vec3 fill=vec3(.182,.272,.356)+vec3(.064,.082,.106)*max(0.,N.y);
  vec3 paint=vPaint;
  if(style==6.){
    float wide=grain(p.xz*.027);
    float ridge=grain(p.xz*vec2(.65,1.034));
    float tiny=sin(p.x*32.+p.z*16.+ridge*6.);
    float fleck=mix(.96,1.04,ridge)+.022*tiny*(1.-smoothstep(.071,.231,footprint));
    paint*=mix(.91,1.09,wide)*mix(fleck,1.,smoothstep(85.,620.,range));
    lightColor+=vec3(.104,.061,.016)*(1.-shadow);
    float track=smoothstep(3.,18.,uPose)*smoothstep(52.,130.,vDetail.x*2.);
    paint=mix(paint,vec3(.728,.714,.64)*(.79+.38*wide),track*.81);
    paint=mix(paint,vec3(.568,.524,.489)+vec3(.2,.19,.16)*wide,1.-smoothstep(2.,11.,vDetail.x*2.));
  } else if(style==7.){
    lightColor+=vec3(.031,.102,.017);
    paint*=.80+.42*clamp(p.y*.117,0.,1.);
  }
  vec3 c=paint*mix(lightColor,fill,uNight);
  if(style==6. && uPose<2.88){
    c+=vec3(.67,.366,.079)*survey(p.xz,min(.23,footprint));
  } else if(style>=1. && style<=5.) {
    c=windows(c,uv,duv,N,eye,style,p.y);
    c*=1.-shadow*.19*(1.-uNight);
    c*=.785+.215*smoothstep(.25,6.,p.y);
  } else if(style==8.) {
    float edge=pow(1.-min(1.,abs(dot(N,eye))),2.);
    c=mix(c,vec3(.471,.674,.744),(.18+.43*edge)*(1.-uNight*.78));
  } else if(style>=10. && style<14.){
    c=mix(c,paint*1.464+vec3(.42,.188,.075),style==10.?.87:uDusk);
  } else if(style==9.) {
    c+=vec3(.135,.149,.153)*pow(1.-min(1.,abs(dot(N,eye))),3.)*(1.-uNight*.6);
  } else if(style==14.){
    c=carriageway(uv,duv,p,c);
  } else if(style==15.){
    c+=vec3(.255,.138,.014)+uNight*vec3(.18,.062,.015);
  } else if(style==16.){
    c=vec3(1.34,.83,.31)+vec3(.23,.18,.13)*vPosition.w;
  }
  if(style!=6. && vPosition.w<.999 && p.y>2.) {
    float trace=sin(vPosition.w*3.141593);
    c+=vec3(.223,.119,.024)*trace*(1.-max(0.,N.y));
    c+=vec3(.36,.194,.06)*trace*max(0.,N.y);
  }
  float tower=floor(vDetail.w+.5);
  if(tower>=102. && uNight>.001) {
    c=mix(c,trim(c,p,tower,length(pixel),range),uNight);
  }
  if(uAltitude>0. && uNight>0.){
    float angle=uNight*uAltitude;
    // Keep roofs distinct from the walls below. The sand-colored pavement
    // and the planted medians remain darker than the lit asphalt lanes.
    c*=1.+angle*(.17-.34*max(0.,N.y));
    if(style==0. && p.y>0. && p.y<.34 && abs(N.y)>.9){
      float asphalt=(1.-smoothstep(.475,.55,vPaint.r))*
                    (1.-smoothstep(.063,.15,abs(vPaint.g-vPaint.r)));
      float q=.61+.34*grain(p.xz*.052)+.19*grain(p.xz*.019);
      c+=vec3(.76,.393,.126)*angle*q*asphalt*(.5+.45*smoothstep(.058,.171,p.y));
    }
  }
  // Near-vertical rays pass through less of the low coastal haze.
  float top=uAltitude*smoothstep(.03,.38,eye.y);
  float fog=1.-exp(-range*mix(.000164,.000273,uNight)*(1.-.73*top));
  fog=max(fog,smoothstep(3370.+top*1520.,6410.+top*1820.,range));
  vec3 horizon=mix(edgeColor(),vec3(.313,.387,.623),top*uNight*.82);
  c=mix(c,mix(dust(),horizon,smoothstep(3430.+top*1490.,6870.+top*1480.,range)),fog);
  c+=vec3((hash21(gl_FragCoord.xy)-.5)*.0042);
  gl_FragColor=vec4(c,1.);
}
`;

export const skyVertex=`
varying vec3 vRay;
uniform mat4 uInverseProjection;
uniform mat4 uCameraWorld;
void main(){
  vRay=mat3(uCameraWorld)*(uInverseProjection*vec4(position.xy,1.,1.)).xyz;
  gl_Position=vec4(position.xy,1.,1.);
}
`;

export const skyFragment=palette+`
varying vec3 vRay;
float gauss(float x){
  return exp(-x*x);
}
float beach(float n) {
  return -918.+.238*n+24.*sin(.004*n+.46)+10.*sin(.011*n)
    -328.*gauss((n+1300.)/515.)+111.*gauss((n+565.)/359.)
    +100.*gauss((n-310.)/343.)-65.*gauss((n-3690.)/450.);
}
vec3 sea(vec3 d,vec3 tint) {
  float t=(cameraPosition.y+4.5)/max(-d.y,.00001);
  vec2 p=cameraPosition.xz+d.xz*t;
  float width=beach(-p.y)-p.x;
  float wave=grain(p*vec2(.224,.077));
  float chop=grain(p*vec2(.91,.18)+wave*1.4);
  float deep=smoothstep(0.,580.,width+.34*(wave-.45));
  vec3 color=mix(vec3(.219,.678,.696),vec3(.087,.387,.561),deep);
  color*=mix(.94,1.08,wave);
  float surf=(1.-smoothstep(4.,65.,width))*smoothstep(.21,.98,chop);
  surf*=.66+.34*cos(width*.42+wave*1.2);
  color=mix(color,vec3(.966,.976,.945),surf);
  color=mix(color,color*vec3(.49,.39,.61),uNight);
  float strip=gauss((d.z-.13)*5.)*max(0.,-d.x);
  color+=vec3(.71,.465,.213)*strip*(.132+smoothstep(.67,.84,chop));
  color=mix(dust(),color,smoothstep(-160.,-38.,width));
  float top=uAltitude*smoothstep(.03,.38,-d.y);
  float haze=mix(.000235,.000335,uNight)*(1.-.741*top);
  vec3 waterSky=mix(tint,vec3(.313,.387,.623),top*uNight*.82);
  color+=top*(1.-deep)*vec3(.066,.142,.154)*uNight;
  color+=top*(1.-smoothstep(.0,46.,width))*vec3(.326,.268,.17);
  return mix(color,waterSky,smoothstep(.001,.998,1.-exp(-haze*t)));
}
void main() {
  vec3 d=normalize(vRay);
  vec3 tint=edgeColor();
  vec3 sky;
  if(d.y<=0.)
    sky=sea(d,tint);
  else {
    vec3 blue=mix(vec3(.129,.488,.735),vec3(.563,.662,.816),uGold);
    blue=mix(mix(blue,vec3(.365,.399,.687),uDusk),vec3(.074,.131,.354),uNight);
    float w=1.-exp(-d.y*mix(6.,8.5,uNight));
    sky=mix(tint,blue,w);
    sky+=vec3(.222,.061,.161)*gauss((d.y-.082)*11.)*uNight;
    vec2 p=d.xz/(d.y+.081)*vec2(4.5,8.5);
    float cloud=.56*grain(p)+.256*grain(p*1.87)+.131*grain(p*4.29)+.053*grain(p*11.4);
    cloud=smoothstep(.462,.759,cloud)*smoothstep(.0,.069,d.y);
    vec3 lit=mix(vec3(1.,.953,.847),vec3(.935,.448,.477),uNight);
    sky=mix(sky,lit,cloud*(.41+uDusk*.143+uNight*.152));
    vec3 sun=normalize(vec3(-.97,.146-.19*uDusk,.084));
    float gap=length(d-sun);
    sky+=vec3(1.,.725,.41)*(.82*gauss(gap*16.)+.205*gauss(gap*3.52))*(1.-uNight);
    sky+=vec3(.799,.907,1.)*(1.-smoothstep(.011,.0135,gap));
    float star=hash21(floor(d.xz/(d.y+1.)*820.));
    sky+=vec3(.317,.337,.46)*smoothstep(.9992,1.,star)*smoothstep(.09,.39,d.y)*uNight;
    sky=mix(tint,sky,smoothstep(0.,.042,d.y));
  }
  sky+=vec3((hash21(gl_FragCoord.xy)-.5)*.006);
  gl_FragColor=vec4(sky,1.);
}
`;
