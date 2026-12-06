import type { Axis } from './workspace';
export type WindowContext={id:string;window:{isKeyWindow:boolean};store:{requestAddress():void}};
export type DesktopHost={windows:WindowContext[];lastActive?:WindowContext;uuid():string;
  create(options:{id:string;fresh:boolean;show:boolean}):WindowContext;save():void};
export type MenuTarget={browserWindows:{newWindow():void};store:{
  selectedTab:{id:string;focusedPane:string};newTab():void;requestAddress():void;
  split(axis:Axis):void;closeTab(id:string):void;toggleZoom(id:string):void;
}};
export type LaunchHost={application:import('../macos/application').HostApplication;
  applyInputPreferences():void;delegate():{applicationDidFinishLaunching():void}};
export type RestoreTarget={browserWindows:{restore(show:boolean):void};browserWindowsReady:boolean;openPendingExternalURLs(show:boolean):void};
