// The same time keys and 24 fps sampling used to print the year on the film.
// The opening and third tower have different holds in the fallback preview.
const middle=[
  [18.6,1938],[20.9,1939],[25.5,1946],[27.2,1948],[33,1948],[36.85,1961],
  [40.5,1965],[43.15,1965],[46.7,1982],[50.6,1996],[53.5,1999]
];
const sunset=[
  [60,2007],[62,2012],[64.65,2017],[66.55,2017],[70.85,2024],[75,2024]
];
const release=[
  [0,1909],[5.475,1909],[7.05,1912],[10.84,1925],[12.55,1925],[14.55,1931],
  ...middle,[55.22,1999],[56.46,2006],[58.05,2007],...sunset
];
const preview=[
  [0,1909],[3.65,1909],[5.7,1912],[9.9,1925],[11.85,1925],[14.4,1931],
  ...middle,[55.32,1999],[56.71,2007],...sunset
];

export function filmYear(seconds,videoWidth=1920){
  const stops=videoWidth===640?preview:release;
  const t=Math.floor(Math.max(0,seconds)*24+.0001)/24;
  for(let i=1;i<stops.length;i++){
    const [b,z]=stops[i];
    if(t>=b)continue;
    const [a,y]=stops[i-1];
    return Math.floor(y+(z-y)*(t-a)/(b-a)+.0001);
  }
  return 2024;
}
