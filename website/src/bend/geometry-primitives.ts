// Browser representations of the CoreGraphics/stdlib operations used by generated layout code.
export type Size = {width:number; height:number};
export type Rect = Size & {x:number; y:number};
export const nullRect: Rect = {x:Infinity, y:Infinity, width:0, height:0};
export const emptyRect = (r:Rect) => r.width <= 0 || r.height <= 0;
export function containsPoint(r:Rect, p:{x:number;y:number}) {
  return p.x >= r.x && p.x < r.x+r.width && p.y >= r.y && p.y < r.y+r.height;
}
export function intersection(a:Rect,b:Rect): Rect {
  const x=Math.max(a.x,b.x), y=Math.max(a.y,b.y);
  const w=Math.min(a.x+a.width,b.x+b.width)-x, h=Math.min(a.y+a.height,b.y+b.height)-y;
  return w<0 || h<0 ? nullRect : {x,y,width:w,height:h};
}
export function union(a:Rect,b:Rect): Rect {
  if(a.x===Infinity) return b;
  if(b.x===Infinity) return a;
  const x=Math.min(a.x,b.x), y=Math.min(a.y,b.y);
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};
}
export function swiftMin<T>(values:T[], less:(a:T,b:T)=>boolean): T | undefined {
  return values.reduce<T|undefined>((best,v)=>best===undefined || less(v,best) ? v : best,undefined);
}
export function isDisjoint<T>(set:Set<T>, other:T[]) {
  return other.every(value=>!set.has(value));
}

export const offsetRect=(r:Rect,dx:number,dy:number):Rect=>({width:r.width,height:r.height,x:r.x+dx,y:r.y+dy});
export const insetRect=(r:Rect,dx:number,dy:number):Rect=>({x:r.x+dx,y:r.y+dy,width:r.width-2*dx,height:r.height-2*dy});
export const swiftSorted=<T>(items:T[],less:(a:T,b:T)=>boolean)=>items.slice().sort((a,b)=>less(a,b)?-1:less(b,a)?1:0);
