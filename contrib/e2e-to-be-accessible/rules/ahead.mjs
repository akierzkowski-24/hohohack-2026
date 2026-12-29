// Sites may have the browser load the next page in advance (speculation rules; WordPress does by default). A click then shows
// that page without a request, so no rule could hold it back, and the page under test was gone in the middle of a check.

/** Before the page is opened: nothing is loaded in advance, so that every way out is a request again. */
export async function nothingAhead(page) {
  await page.addInitScript(() => {
    const RULES = 'script[type=speculationrules i]';
    new MutationObserver((changes) => { for (const { addedNodes } of changes) for (const node of addedNodes) if (node.nodeType === 1) for (const el of node.matches(RULES) ? [node] : node.querySelectorAll(RULES)) el.remove(); }).observe(document, { childList: true, subtree: true });
  });
  // A site can also name a file of such rules in a header. Only the type of the answer tells that file from others.
  const cdp = await page.context().newCDPSession(page).catch(() => null); // not Chromium: no such rules
  cdp?.on('Fetch.requestPaused', ({ requestId, responseHeaders = [] }) => {
    const rules = responseHeaders.some(({ name, value }) => /^content-type$/i.test(name) && /speculationrules/i.test(value));
    cdp.send(rules ? 'Fetch.failRequest' : 'Fetch.continueRequest', { requestId, ...(rules && { errorReason: 'Aborted' }) }).catch(() => {}); // the page is closed
  });
  await cdp?.send('Fetch.enable', { patterns: [{ resourceType: 'Other', requestStage: 'Response' }] });
}
