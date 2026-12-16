#!/usr/bin/env python3
"""Automated accessibility scan (axe-core, WCAG 2.1 A/AA rules) of key pages."""
import asyncio, json, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
AXE = (ROOT / "node_modules" / "axe-core" / "axe.min.js").read_text()
BASE = os.environ.get("E2E_BASE_URL", "http://localhost:3000")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
PAGES = ["/en", "/ar", "/en/faculties", "/en/faculties/business-economics", "/ar/faculties/computers-it",
         "/en/submit/abstract", "/ar/submit/project", "/en/track", "/ar/track", "/en/admin/login"]

async def main():
    report = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        page = await b.new_page(viewport={"width": 1280, "height": 900})
        pages = list(PAGES)
        # signed-in admin pages
        await page.goto(BASE + "/en/admin/login")
        await page.fill("input[name=email]", "admin@iusf.test")
        await page.fill("input[name=password]", "SuperAdmin#2027")
        await page.click("button[type=submit]")
        await page.wait_for_load_state("networkidle")
        pages += ["/en/admin", "/en/admin/abstracts", "/ar/admin/settings", "/en/admin/roles", "/en/admin/users",
                  "/en/admin/reports", "/en/admin/audit", "/en/admin/account"]
        for path in pages:
            await page.goto(BASE + path, wait_until="networkidle")
            await page.wait_for_timeout(3200)
            # the parts that open on demand: theme checkboxes, the edit row of an admin
            if "/submit/" in path:
                await page.locator("input[name=faculty], input[name=faculties]").first.check()
                await page.locator("[data-testid=theme-group] input").first.check()
            if path.endswith("/admin/users"):
                await page.locator("tr", has_text="conference@iusf.test").locator("button[aria-expanded]").click()
            await page.add_script_tag(content=AXE)
            res = await page.evaluate("""async () => {
              const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } });
              return r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, sample: v.nodes.slice(0,2).map(n => n.target.join(' ')) }));
            }""")
            report[path] = res
            print(path, "violations:", len(res), [f"{v['id']}({v['impact']},{v['nodes']})" for v in res])
        await b.close()
    (ROOT / "tests" / "e2e" / "a11y-results.json").write_text(json.dumps(report, indent=2))
    sys.exit(1 if any(report.values()) else 0)

asyncio.run(main())
