// Swift collection operations whose JS equivalents have different sentinels or mutate differently.
export function firstIndex<T>(items:readonly T[], predicate:(item:T)=>boolean) {
  const index=items.findIndex(predicate);
  return index < 0 ? null : index;
}
export function removeWhere<T>(items:T[], predicate:(item:T)=>boolean) {
  for(let i=items.length-1;i>=0;i--) if(predicate(items[i])) items.splice(i,1);
}

export function optionalMap<T,U>(value:T|null|undefined, transform:(v:T)=>U):U|null {
  return value==null ? null : transform(value);
}

export function zip<A,B>(left:A[],right:B[]):[A,B][] {
  return left.slice(0,right.length).map((v,i)=>[v,right[i]]);
}
export function equalSets<T>(left:Set<T>,right:Set<T>) {
  return left.size===right.size && [...left].every(v=>right.has(v));
}
export function insertNew<T>(set:Set<T>,value:T) {
  const size=set.size;
  return set.add(value).size!==size;
}
export function compactMapEnumerated<T,U>(items:T[],select:(index:number,item:T)=>U|null):U[]{
  return items.map((item,index)=>select(index,item)).filter((v):v is U=>v!=null);
}
