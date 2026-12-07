export type LinkTarget={url:string;source:string;x:number;y:number;trigger:HTMLElement};
export function webLink(value:unknown){const url=typeof value==='string'&&URL.parse(value);return url && (url.protocol==='https:' || url.protocol==='http:')?url.href:null}

// Events inside a publication belong to its document. Translate only the hit
// point; always bind the action to the clicked URL and originating pane.
export function linkHit(e:MouseEvent|KeyboardEvent,source:string,frame?:HTMLIFrameElement):LinkTarget|null {
  const trigger=(e.target as Element)?.closest?.<HTMLElement>('a[href],[data-link-url]');
  const url=webLink(trigger?.dataset.linkUrl??(trigger as HTMLAnchorElement)?.href);
  if(!url || !trigger)return null;
  const bounds=trigger.getBoundingClientRect(),offset=frame?.getBoundingClientRect();
  const pointer='clientX' in e && (e.clientX || e.clientY);
  return {source,url,trigger,x:(pointer?e.clientX:bounds.left)+(offset?.left??0),y:(pointer?e.clientY:bounds.bottom)+(offset?.top??0)};
}
