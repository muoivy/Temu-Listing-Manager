import { isVisible, normalizeText } from './dom';

/** Locate the label in the FIVE-STEP editor navigation, never in the product
 * form or seller assistant. Temu has several other "Product description" labels.
 * If the header is ambiguous, leave navigation to the verified URL fallback. */
export function descriptionStepControl(doc: Document = document): HTMLElement | undefined {
  const candidates=[...doc.querySelectorAll<HTMLElement>('[role="tab"], button, a, span, div')]
    .filter(el=>isVisible(el) && normalizeText(el.textContent)==='Product description'
      && !el.closest('#publish-form-wrapper, [data-testid="beast-core-modal"], [role="dialog"]'));
  const candidatesInStepper=candidates.filter(el=>{
    for(let node=el.parentElement,level=0;node && node!==doc.body && level<9;node=node.parentElement,level++) {
      const text=normalizeText(node.textContent);
      if(text.length<=350 && text.includes('Product description') && text.includes('Product details')
        && text.includes('Variations') && text.includes('Offer') && text.includes('Safety and compliance')) return true;
    }
    return false;
  });
  const leaf=candidatesInStepper.filter(el=>!candidatesInStepper.some(other=>other!==el && el.contains(other)));
  // Click the leaf label: the event bubbles to Temu's tab handler without
  // guessing the hashed class name or clicking a different action.
  return leaf.length===1?leaf[0]:undefined;
}
