import { AppError } from '../shared/errors';

export const normalizeText = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();

export function isVisible(element: Element): boolean {
  if (!element.isConnected) return false;
  const view = element.ownerDocument.defaultView;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return false;
    const style = view?.getComputedStyle(node);
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0')) return false;
  }
  return element.getClientRects().length > 0;
}

export function isDisabled(element: Element): boolean {
  if (element.closest('[disabled], [aria-disabled="true"], [inert]')) return true;
  // tabindex=-1 is normal for Temu's div[role=button]. CBX_groupDisabled is
  // also present on enabled checkbox decorations, so do not fuzzy-match it.
  return [...element.classList].some(token => /(?:^|[_-])disabled(?:[_-]|$)/i.test(token));
}

export function exactElements<T extends HTMLElement = HTMLElement>(scope: ParentNode, selector: string, text: string, visible = true): T[] {
  return [...scope.querySelectorAll<T>(selector)].filter(el => normalizeText(el.textContent) === text && (!visible || isVisible(el)));
}

export function unique<T>(values: T[], code: string, label: string): T {
  if (values.length !== 1) throw new AppError(code, `Cannot identify exactly one ${label}.`, `Found ${values.length}; Temu's page structure may have changed.`);
  return values[0]!;
}

export function namedButton(scope: ParentNode, text: string): HTMLElement {
  return unique(exactElements(scope, 'button, [role="button"]', text), 'CONTROL_NOT_FOUND', `"${text}" control`);
}

export function clickControl(element: HTMLElement): void {
  if (!isVisible(element)) throw new AppError('CONTROL_NOT_VISIBLE', 'The requested control is not visible.');
  if (isDisabled(element)) throw new AppError('CONTROL_DISABLED', 'The requested control is disabled.', normalizeText(element.textContent));
  element.scrollIntoView?.({block:'center', inline:'nearest'});
  element.click();
}

export function setTextInput(input: HTMLInputElement, value: string): void {
  if (isDisabled(input) || input.readOnly) throw new AppError('INPUT_DISABLED', 'The requested text field is not editable.');
  const view = input.ownerDocument.defaultView;
  const setter = Object.getOwnPropertyDescriptor(view?.HTMLInputElement.prototype ?? HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new AppError('INPUT_SETTER_UNAVAILABLE', 'Cannot update this input using its native setter.');
  input.focus();
  setter.call(input, value);
  input.dispatchEvent(new Event('input', {bubbles:true, composed:true}));
  input.dispatchEvent(new Event('change', {bubbles:true, composed:true}));
  input.blur();
}

export interface WaitOptions { timeoutMs?: number; stableMs?: number; code?: string; message?: string; detail?: string; }

/** Wait for observed state, with a small polling fallback for properties/SPA URL
 * changes which do not generate DOM mutations. No fixed-delay automation. */
export function waitFor<T>(read: () => T | false | null | undefined, options: WaitOptions = {}): Promise<T> {
  const {timeoutMs=25_000, stableMs=0, code='PAGE_TIMEOUT', message='Timed out waiting for Temu to update.', detail} = options;
  return new Promise<T>((resolve, reject) => {
    let settled=false;
    let validSince=0;
    let observer: MutationObserver | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T | undefined, error?: unknown): void => {
      if (settled) return;
      settled=true; observer?.disconnect();
      if (poll) clearInterval(poll);
      if (timeout) clearTimeout(timeout);
      if (error) reject(error); else resolve(value as T);
    };
    const check = (): void => {
      if (settled) return;
      try {
        const value=read();
        if (value !== false && value !== null && value !== undefined) {
          validSince ||= Date.now();
          if (Date.now()-validSince >= stableMs) finish(value);
        } else validSince=0;
      } catch (error) { finish(undefined,error); }
    };
    observer=new MutationObserver(check);
    if (document.documentElement) observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
    poll=setInterval(check,150);
    timeout=setTimeout(() => finish(undefined,new AppError(code,message,detail)),timeoutMs);
    check();
  });
}

export function visibleValidationErrors(scope: ParentNode): string[] {
  const selector = '[data-testid="beast-core-form-item-error"], [class*="Form_itemError"], [class*="Form_errorMessage"], [class*="Form_error_"], [aria-invalid="true"]';
  const messages=[...scope.querySelectorAll<HTMLElement>(selector)].filter(isVisible).map(element => {
    if (element.matches('[aria-invalid="true"]')) {
      const describedBy=element.getAttribute('aria-describedby');
      const description=describedBy?.split(/\s+/).map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ');
      return normalizeText(description || element.closest('[data-testid="beast-core-form-item"]')?.textContent || 'A required field is invalid.');
    }
    return normalizeText(element.textContent);
  }).filter(Boolean);
  return [...new Set(messages)].map(text => text.slice(0,500));
}

const NOTIFICATION_SELECTOR = '[role="alert"], [role="status"], [aria-live="assertive"], [data-testid*="message"], [data-testid*="notification"], [class*="Toast_"], [class*="toast-"], [class*="Message_"]';

export function notificationTexts(doc: Document = document): Set<string> {
  return new Set([...doc.querySelectorAll<HTMLElement>(NOTIFICATION_SELECTOR)].filter(isVisible).map(el => normalizeText(el.textContent)).filter(text => text.length > 0 && text.length <= 600));
}

export function throwNewPageError(previous: Set<string>, doc: Document = document): void {
  for (const text of notificationTexts(doc)) {
    if (!previous.has(text) && /\b(?:error|failed|failure|unable|cannot|can't|invalid|required|not uploaded|try again)\b/i.test(text)) {
      throw new AppError('TEMU_ERROR',text.slice(0,500));
    }
  }
}

export function isBusy(scope: ParentNode): boolean {
  return [...scope.querySelectorAll('[aria-busy="true"], [data-testid="beast-core-spin-mask"], [data-testid="beast-core-spin-spinner"], [class*="UPD_uploading"]')].some(isVisible);
}
