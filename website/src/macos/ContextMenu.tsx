import {lazy,Suspense,type ReactNode} from 'react';
export type Point={x:number;y:number};
export type Entry={label:string;run?:()=>void;disabled?:boolean;keep?:boolean;divider?:boolean;choices?:Entry[];checked?:boolean};
export type MenuProps={at:Point;label:string;entries:Entry[];onClose:()=>void;header?:ReactNode;finalFocus?:()=>HTMLElement|null};
const Menu=lazy(()=>import('./SDKMenu'));
export function ContextMenu(props:MenuProps){return <Suspense><Menu {...props}/></Suspense>}
