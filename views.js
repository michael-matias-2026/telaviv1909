// Camera targets, metres back, bearing and down angle in the film's east/north grid.
// The last column gives the portrait distance multiplier.
const tour=[
  [1909,7.6,-22.6,1.45,38,-17,10.5,1.43],
  [1910,12,10,3,378,-25,19,1.14],
  [1916,23,129,5,699,-31,22,1.15],
  [1925,45,539,11,1490,-65,26,1.17],
  [1932,188,1280,11,1060,-18,37,1.12],
  [1938,244,1670,4,311,42,37,1.24],
  [1943,119,983,10,1250,1,39,1.13],
  [1948,8,68,4,650,8,22,1.12],
  [1957,-88,99,10,943,-3,27,1.14],
  [1965,-196,165,55,563,27,18,1.18],
  [1975,329,422,24,1627,20,27,1.14],
  [1987,1190,898,16,1588,7,30,1.16],
  [1995,1838,1190,21,1115,12,31,1.18],
  [1999,1862,1212,78,610,8,17,1.22],
  [2007,1872,1228,78,557,-10,12,1.24],
  [2012,1753,1085,76,709,-12,17,1.22],
  [2017,1718,1075,103,781,-13,13,1.31],
  [2024,1698,1042,60,1172,-17.5,4.2,1.35]
];
const detail={
  lottery:[7.6,-22.6,1.1,26,-18,8,1.6],
  geddes:[109,833,3,1260,-54,51,1.32],
  square:[244,1670,3,169,48,31,1.33],
  museum:[-.5,3.8,7,60,71,7,1.6],
  shalom:[-196,165,65,344,31,12,1.23],
  azrieli:[1845,1216,94,434,6,9,1.34],
  'square-tower':[1917,1285,78,406,-15,10,1.24],
  sarona:[1630,988,117,543,5,9,1.22],
  landmark:[1360,770,84,465,-11,11,1.25]
};
const segments=[
  [1909,0],[1910,1.85],[1925,6.1],[1938,10.05],[1948,14.4],
  [1965,19.1],[1999,26.8],[2007,29.9],[2017,33.8],[2024,37.85]
];

function between(points,x,i) {
  let index=1;
  while(index<points.length-1 && x>points[index][i])++index;
  const a=points[index-1],b=points[index];
  return [a,b,(x-a[i])/(b[i]-a[i])];
}

export function yearToSecond(year){
  const [a,b,k]=between(segments,year,0);
  return a[1]+(b[1]-a[1])*k;
}
export function secondToYear(seconds){
  if(seconds<=0)return 1909;
  if(seconds>=segments.at(-1)[1])return 2024;
  const [a,b,k]=between(segments,seconds,1);
  return a[0]+(b[0]-a[0])*k;
}

export function tourView(year,pin){
  if(pin)return detail[pin];
  const [a,b,k]=between(tour,year,0);
  const t=k*k*(3-2*k);
  return a.slice(1).map((v,i)=>v+(b[i+1]-v)*t);
}

// Compare the same ground through time. In portrait, look along the
// growth of the city so both the founding district and the Ayalon fit.
// In landscape, follow the sea. This view never depends on the year.
export function overviewView(width,height){
  const aspect=width/height;
  if(aspect<.92){
    const fov=Math.min(84,Math.max(58,2*Math.atan(.377/aspect)*180/Math.PI));
    // Give the square room beside the zoom control on a narrow phone.
    const extra=Math.max(0,390-width)*2.25;
    return [770,1150+extra,15,3170,-22,40,1,fov];
  }
  const fov=Math.min(72,Math.max(48,2*Math.atan(.723/aspect)*180/Math.PI));
  if(height<=540)return [1030,640,10,3170,24,28,1,Math.max(52,fov)];
  return [700,565,10,3170,22,44,1,fov];
}

// Make a little more room for tower crowns below the landscape phone header.
export function focusY(height){
  return Math.min(.525,.457+Math.max(0,540-height)*.00031);
}

export function era(year){
  if(year===1909)return 'The shell lottery';
  if(year<1925)return 'The first streets';
  if(year===1925)return 'The Geddes plan';
  if(year<1933)return 'The city grows north';
  if(year===1938)return 'Dizengoff Square';
  if(year<1948)return 'The White City';
  if(year===1948)return 'Independence';
  if(year<1959)return 'New districts';
  if(year<1965)return 'Shalom Meir rises';
  if(year===1965)return 'Shalom Meir Tower';
  if(year<1980)return 'City of towers';
  if(year<1996)return 'The Ayalon corridor';
  if(year<1999)return 'Azrieli takes shape';
  if(year<2007)return 'Azrieli Center';
  if(year===2007)return 'The third tower';
  if(year<2012)return 'The eastern skyline';
  if(year<2017)return 'Sarona takes shape';
  if(year===2017)return 'Azrieli Sarona';
  if(year<2024)return 'The new skyline';
  return 'Landmark TLV';
}
