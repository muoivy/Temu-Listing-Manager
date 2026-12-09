import { normalizeText } from './dom';

/** The explicit Temu acknowledgement is authoritative for the current Submit.
 * Do not infer success from a click, redirect, vanished listing or a Seller
 * Products search result. This intentionally uses visible words, not hashed
 * Temu CSS classes or a particular dialog implementation. */
export interface SubmissionSuccessModal {
  acknowledge: HTMLElement;
  text: string;
}

function visuallyRendered(element: Element): boolean {
  if (!element.isConnected || !element.getClientRects().length) return false;
  const view=element.ownerDocument.defaultView;
  for(let node: Element|null=element;node;node=node.parentElement) {
    if(node.hasAttribute('hidden'))return false;
    const style=view?.getComputedStyle(node);
    if(style && (style.display==='none' || style.visibility==='hidden' || style.visibility==='collapse' || style.opacity==='0'))return false;
  }
  // Temu can put a visible popup inside an aria-hidden animation wrapper.
  // Accessibility attributes are not proof that a rendered control is hidden.
  return true;
}

export function findSubmissionSuccessModal(doc: Document=document): SubmissionSuccessModal|undefined {
  const headings=[...doc.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,[role="heading"],strong,span,div,p')]
    .filter(el=>normalizeText(el.textContent)==='Submission successful' && visuallyRendered(el));
  for(const heading of headings) {
    for(let root=heading.parentElement,level=0;root && root!==doc.body && level<10;root=root.parentElement,level++) {
      const text=normalizeText(root.textContent);
      if(text.length>1200)break; // Never treat a whole page as a confirmation modal.
      if(!/your submission is being processed\b/i.test(text) || !/the update is complete\b/i.test(text))continue;
      const buttons=[...root.querySelectorAll<HTMLElement>('button,[role="button"]')]
        .filter(el=>normalizeText(el.textContent)==='Got it' && visuallyRendered(el));
      if(buttons.length!==1)continue;
      return {acknowledge:buttons[0]!,text:text.slice(0,600)};
    }
  }
  return undefined;
}
