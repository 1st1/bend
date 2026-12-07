// The keys are also the CSS variable suffixes and the portable recipe format.
export const knobs = [
  ['strongBlur','Strong blur','px',0,60,60], ['strongOpacity','Strong blur opacity','%',0,100,87],
  ['lightBlur','Light blur','px',0,20,0], ['lightOpacity','Light blur opacity','%',0,100,100],
  ['saturation','Backdrop saturation','%',0,250,144], ['brightness','Backdrop brightness','%',0,200,102],
  ['tint','Dark tint','%',0,90,56],
  ['ridgeWidth','Top bevel depth','px',1,16,1], ['highlight','Top highlight','%',0,100,16],
  ['shade','Ridge shadow','%',0,100,3], ['glint','Bottom glint','%',0,100,6],
] as const;
export type Recipe=Record<typeof knobs[number][0],number>;
export const defaults=Object.fromEntries(knobs.map(([key,,,,,v])=>[key,v])) as Recipe;
export const glassStyle=Object.fromEntries(knobs.map(([key,,unit])=>[`--glass-${key}`,defaults[key]+unit]));
