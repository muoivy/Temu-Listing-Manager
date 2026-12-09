import { TemuAdapter } from './adapter';
import { APP_VERSION } from '../shared/config';
import type { ContentRequest } from '../shared/types';

// Chrome may inject this bundled script into an already open seller tab. Keep
// one listener and one in-page action journal across repeated injections.
interface Registration {version:string;adapter:TemuAdapter;listener:Parameters<typeof chrome.runtime.onMessage.addListener>[0];}
const scope=globalThis as typeof globalThis & {__topSalesLegacyGuard?: boolean;__topSalesManagerContent?:Registration};
if(window===window.top && scope.__topSalesManagerContent?.version!==APP_VERSION && !scope.__topSalesLegacyGuard) {
  // The legacy v0.1.0 marker has no listener reference to remove safely. Its
  // page must refresh; the gateway refuses a mismatched PING before mutation.
  const previous=scope.__topSalesManagerContent;
  if(previous) {chrome.runtime.onMessage.removeListener(previous.listener);previous.adapter.dispose();}
  const adapter=new TemuAdapter();
  const listener:Registration['listener']=(message: unknown,sender,sendResponse)=>{
    if(sender.id!==chrome.runtime.id || !message || typeof message!=='object' || (message as {channel?: unknown}).channel!=='top-sales-manager/content') return false;
    void adapter.execute(message as ContentRequest).then(sendResponse);
    return true;
  };
  scope.__topSalesManagerContent={version:APP_VERSION,adapter,listener};
  chrome.runtime.onMessage.addListener(listener);
}
