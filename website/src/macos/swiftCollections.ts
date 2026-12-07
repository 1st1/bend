// Swift collection operations whose JS equivalents have different sentinels or mutate differently.
export function firstIndex<T>(items:T[], predicate:(item:T)=>boolean) {
  const index=items.findIndex(predicate);
  return index < 0 ? null : index;
}
export function removeWhere<T>(items:T[], predicate:(item:T)=>boolean) {
  for(let i=items.length-1;i>=0;i--) if(predicate(items[i])) items.splice(i,1);
}

export function optionalMap<T,U>(value:T|null|undefined, transform:(v:T)=>U):U|null {
  return value==null ? null : transform(value);
}
