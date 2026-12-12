// WCAG check e2e doesn't have built in: run axe-core in the page and return serious/critical violations.
export async function a11yViolations(browser: any, selector: string) {
  return browser.evaluate(async (sel: string) => {
    const r = await (window as any).axe.run(document.querySelector(sel), { runOnly: ['wcag2a', 'wcag2aa'] });
    return r.violations.filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
      .map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  }, selector);
}
