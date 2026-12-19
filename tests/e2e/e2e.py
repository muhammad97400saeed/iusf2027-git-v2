#!/usr/bin/env python3
"""
End-to-end acceptance tests for IUSF 2027.

Drives the real Next.js production server in headless Chrome and verifies the
results directly in PostgreSQL. Run via:  npm run test:e2e
(see tests/e2e/README.md). Writes tests/e2e/results.json and screenshots to
docs/screenshots/.
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.async_api import async_playwright, expect

BASE = os.environ.get("E2E_BASE_URL", "http://localhost:3000")
DB = os.environ.get("TEST_DATABASE_URL", "postgres://postgres@127.0.0.1:54329/iusf_test")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "docs" / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)

USERS = {
    "super": ("admin@iusf.test", "SuperAdmin#2027"),
    "conf": ("conference@iusf.test", "ConfAdmin#2027"),
    "reviewer": ("reviewer@iusf.test", "Reviewer#2027"),
    "readonly": ("readonly@iusf.test", "ReadOnly#2027"),
    "outsider": ("student@iusf.test", "Student#2027x"),
}
SHIM = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321")
results = []
STATE = {}  # values shared between tests (reference code, tracking key)


def sql(query: str) -> str:
    out = subprocess.run(["psql", "-X", "-A", "-t", "-q", DB, "-c", query], capture_output=True, text=True, check=True)
    return out.stdout.strip()


def wait_sql(query: str, expected: str, timeout: float = 8.0) -> str:
    """Polls the database until `query` returns `expected` (server actions finish asynchronously)."""
    deadline = time.time() + timeout
    value = sql(query)
    while value != expected and time.time() < deadline:
        time.sleep(0.25)
        value = sql(query)
    return value


def words(n: int, word: str = "innovation") -> str:
    return " ".join(f"{word}{i}" for i in range(n))


async def shot(page, name, full=True):
    await page.evaluate("window.scrollTo(0, 0)")
    await page.wait_for_timeout(400)
    await page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)


def test(name):
    def deco(fn):
        fn._test_name = name
        return fn
    return deco


# ----------------------------------------------------------------- helpers
async def fill_team(page, group, members, supervisor="Dr. Laila Hassan", phone="+20 100 555 1234"):
    await page.fill("#f-group_name", group)
    await page.fill("#f-supervisor_name", supervisor)
    await page.fill("#f-whatsapp", phone)
    for i, (sid, name) in enumerate(members):
        if i > 0:
            await page.get_by_role("button", name="Add team member").click()
        await page.fill(f"#f-members-{i}-student_id", sid)
        await page.fill(f"#f-members-{i}-full_name", name)


def theme_boxes(page):
    return page.locator("[data-testid=theme-group] input[name=themes]")


def faculty_input(page, name):
    """The radio button or checkbox of a faculty (its group of themes has the same name)."""
    return page.locator("input[name=faculty], input[name=faculties]").and_(page.get_by_label(name))


async def theme_names(page):
    return " | ".join(await page.locator("[data-testid=theme-group] label").all_inner_texts())


async def login(page, who, locale="en"):
    email, password = USERS[who]
    await page.goto(f"{BASE}/{locale}/admin/login")
    await page.fill("input[name=email]", email)
    await page.fill("input[name=password]", password)
    await page.click("button[type=submit]")
    await page.wait_for_load_state("networkidle")


# ----------------------------------------------------------------- public site
@test("Home page renders in English and Arabic with correct lang/dir")
async def t_home(ctx):
    page = await ctx.new_page()
    for locale, d in (("en", "ltr"), ("ar", "rtl")):
        await page.goto(f"{BASE}/{locale}")
        assert await page.get_attribute("html", "lang") == locale
        assert await page.get_attribute("html", "dir") == d
        assert await page.locator("#faculties li.card").count() == 8
        assert await page.locator("#themes ol li").count() == 4
        # one day, one deadline
        text = await page.locator("body").inner_text()
        for needle in {"en": ("20 April 2027", "20 March 2027"), "ar": ("20 أبريل 2027", "20 مارس 2027")}[locale]:
            assert needle in text, (locale, needle)
        for old in ("19–20", "19-20", "1 February", "1 فبراير"):
            assert old not in text, (locale, old)
        # the two main actions, in order, next to each other at the top
        main_links = await page.locator("main a[href*='/submit/']").evaluate_all("els => els.map(e => e.getAttribute('href'))")
        assert main_links[:2] == [f"/{locale}/submit/abstract", f"/{locale}/submit/project"], main_links
        await page.wait_for_timeout(3200)
        await shot(page, f"01-home-{locale}-desktop")
    await page.goto(f"{BASE}/en")
    await page.wait_for_timeout(3200)
    await page.screenshot(path=str(SHOTS / "00-home-en-hero.png"))
    await page.close()


@test("Root URL redirects to a locale; unknown pages return 404")
async def t_redirects(ctx):
    page = await ctx.new_page()
    r = await page.goto(f"{BASE}/")
    assert page.url.rstrip("/").endswith("/en") or page.url.rstrip("/").endswith("/ar"), page.url
    r = await page.goto(f"{BASE}/en/this-page-does-not-exist")
    assert r.status == 404
    await page.close()


@test("Sign in is in the header (English, Arabic, phone) and no longer in the footer")
async def t_sign_in_link(ctx):
    page = await ctx.new_page()
    for locale, label in (("en", "Sign in"), ("ar", "تسجيل الدخول")):
        await page.set_viewport_size({"width": 1440, "height": 900})
        await page.goto(f"{BASE}/{locale}")
        assert await page.locator("footer a[href*='/admin']").count() == 0
        for width in (1440, 390):
            await page.set_viewport_size({"width": width, "height": 800})
            link = page.locator(f"a[href='/{locale}/admin']:visible").first
            assert (await link.inner_text()).strip() == label
            box = await link.bounding_box()
            assert box["y"] < 60 and 0 <= box["x"] and box["x"] + box["width"] <= width, (locale, width, box)
        await link.click()
        await page.wait_for_url(f"**/{locale}/admin/login*")
        assert (await page.locator("h1").inner_text()).strip() == label
    await page.close()


@test("All eight faculty pages work from the faculty tab bar, with the right themes")
async def t_faculties(ctx):
    page = await ctx.new_page()
    expected = {"computers-it": 6, "engineering": 5, "physical-therapy": 5, "dentistry": 5,
                "pharmacy": 4, "nursing": 4, "business-economics": 5, "arts": 6}
    await page.goto(f"{BASE}/en")
    tabs = page.locator("nav[aria-label='Faculty pages'] a")
    assert await tabs.count() == 8
    hrefs = [await tabs.nth(i).get_attribute("href") for i in range(8)]
    order = [href.rsplit("/", 1)[-1] for href in hrefs]
    assert order == ["physical-therapy", "arts", "nursing", "computers-it",
                     "engineering", "business-economics", "dentistry", "pharmacy"], order
    for href in hrefs:
        slug = href.rsplit("/", 1)[-1]
        for locale in ("en", "ar"):
            r = await page.goto(f"{BASE}/{locale}/faculties/{slug}")
            assert r.status == 200, (slug, r.status)
            cards = await page.locator("ol.mt-8 > li").count()
            assert cards == expected[slug], (slug, locale, cards)
            text = await page.locator("main").inner_text()
            assert "will be published here" not in text and "ستُنشر" not in text, (slug, locale)
    await page.goto(f"{BASE}/en/faculties/business-economics")
    await shot(page, "03-faculty-business-en")
    await page.goto(f"{BASE}/ar/faculties/computers-it")
    await shot(page, "04-faculty-computers-ar")
    await page.goto(f"{BASE}/en/faculties/nursing")
    await shot(page, "05-faculty-nursing-en")
    await page.close()


@test("Footer and navigation links resolve (no broken internal links)")
async def t_links(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en")
    hrefs = set()
    for a in await page.locator("a[href^='/']").all():
        href = await a.get_attribute("href")
        hrefs.add(href.split("#")[0])
    for href in sorted(hrefs):
        if "/admin" in href:
            continue
        r = await page.request.get(BASE + href)
        assert r.status == 200, (href, r.status)
    await page.close()


# ----------------------------------------------------------------- abstract form
@test("Abstract form: empty submit lists every required field")
async def t_abstract_empty(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    await page.click("[data-testid=submit-button]")
    summary = page.locator("[data-testid=error-summary]")
    await expect(summary).to_be_visible()
    assert await page.locator("#err-group_name").count() == 1
    assert await page.locator("#err-faculty_id").count() == 1
    assert "at least one research theme" in await page.locator("#err-theme_ids").inner_text()
    assert await page.locator("#err-abstract").count() == 1
    assert await page.locator("#err-whatsapp").count() == 1
    await shot(page, "07-abstract-validation-en")
    await page.close()


@test("Abstract form: exactly one faculty; themes follow the faculty")
async def t_abstract_faculty(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    radios = page.locator("input[name=faculty]")
    assert await radios.count() == 8
    assert await radios.first.get_attribute("type") == "radio"
    assert await theme_boxes(page).count() == 0  # no themes before a faculty is chosen
    await faculty_input(page, "Faculty of Engineering").check()
    assert await theme_boxes(page).count() == 5
    assert await theme_boxes(page).first.get_attribute("type") == "checkbox"
    await theme_boxes(page).nth(0).check()
    await theme_boxes(page).nth(2).check()
    await expect(page.locator("[data-testid=theme-count]")).to_have_text("Selected: 2")
    await faculty_input(page, "Faculty of Pharmacy").check()
    assert await page.locator("input[name=faculty]:checked").count() == 1
    # only the new faculty's themes, and nothing of the old selection
    assert await page.locator("[data-testid=theme-group]").count() == 1
    assert await theme_boxes(page).count() == 4
    assert await page.locator("input[name=themes]:checked").count() == 0
    names = await theme_names(page)
    assert "Herbal" in names and "Smart and Sustainable Cities" not in names
    assert "Teamwork for Change" not in names  # conference themes are not offered
    await faculty_input(page, "Faculty of Engineering").check()
    assert await page.locator("input[name=themes]:checked").count() == 0
    await page.close()


@test("Abstract form: 250-word limit enforced in the browser")
async def t_abstract_words(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    await page.fill("#f-abstract", words(251))
    counter = await page.locator("[data-testid=word-count]").inner_text()
    assert "1 words over the limit" in counter, counter
    await page.fill("#f-abstract", words(250))
    counter = await page.locator("[data-testid=word-count]").inner_text()
    assert "250 of 250" in counter, counter
    await page.close()


@test("Team members: add/remove, single leader, duplicate IDs rejected")
async def t_members(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    add = page.get_by_role("button", name="Add team member")
    await add.click()
    await add.click()
    assert await page.locator("input[name=team-leader]").count() == 3
    # leader defaults to member 1, switch to member 3
    await page.fill("#f-members-2-full_name", "Omar Khaled")
    await page.locator("input[name=team-leader]").nth(2).check()
    assert await page.locator("input[name=team-leader]:checked").count() == 1
    assert "Omar Khaled" in await page.locator("text=Team leader:").inner_text()
    # remove the leader -> leadership moves to the first member, still exactly one
    await page.get_by_role("button", name="Remove member 3").click()
    assert await page.locator("input[name=team-leader]").count() == 2
    assert await page.locator("input[name=team-leader]:checked").count() == 1
    # duplicate student IDs
    await page.fill("#f-members-0-student_id", "2023-1001")
    await page.fill("#f-members-1-student_id", "2023-1001")
    await page.click("[data-testid=submit-button]")
    await expect(page.locator("#err-members-1-student_id")).to_contain_text("only once")
    await page.close()


@test("Language switch keeps the form input (EN -> AR)")
async def t_lang_switch(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    await page.fill("#f-group_name", "Bilingual Team")
    await page.fill("#f-members-0-full_name", "Sara Ahmed")
    await page.wait_for_timeout(500)
    await page.click("a[hreflang=ar]")
    await page.wait_for_url("**/ar/submit/abstract")
    await page.wait_for_load_state("networkidle")
    assert await page.input_value("#f-group_name") == "Bilingual Team"
    assert await page.input_value("#f-members-0-full_name") == "Sara Ahmed"
    assert await page.get_attribute("html", "dir") == "rtl"
    await page.click("button:has-text('مسح النموذج')") if False else None
    await page.evaluate("sessionStorage.clear()")
    await page.close()


@test("Spam protection: a form submitted within 2 seconds is refused")
async def t_too_fast(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract")
    await page.evaluate("sessionStorage.clear()")
    await faculty_input(page, "Faculty of Computers and Information Technology").check()
    await theme_boxes(page).first.check()
    await page.fill("#f-abstract", words(40))
    await fill_team(page, "Speedy Bots", [("BOT-1", "Bot Name")])
    await page.click("[data-testid=submit-button]")
    await expect(page.locator("[data-testid=error-summary]")).to_contain_text("could not be accepted")
    assert sql("select count(*) from teams where group_name = 'Speedy Bots'") == "0"
    await page.evaluate("sessionStorage.clear()")
    await page.close()


ABSTRACT_GROUP = "Green Data Lab (test)"


@test("Abstract submission is saved in the database with its team and leader")
async def t_abstract_submit(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/abstract?faculty=computers-it")
    await page.evaluate("sessionStorage.clear()")
    await page.reload()
    assert await faculty_input(page, "Faculty of Computers and Information Technology").is_checked()
    await page.get_by_label("From Data to Intelligence: AI, Machine Learning, Data Science, and Intelligent Decision-Making").check()
    await theme_boxes(page).nth(3).check()
    await page.fill("#f-abstract", "This study proposes a machine learning model that forecasts campus energy demand from sensor data. " + words(60, "data"))
    await fill_team(page, ABSTRACT_GROUP, [("2023-1101", "Mariam Adel"), ("2023-1102", "Youssef Samir"), ("2023-1103", "Nour El-Din Tarek")])
    await page.locator("input[name=team-leader]").nth(1).check()
    await page.wait_for_timeout(2200)
    await shot(page, "08-abstract-form-filled-en")
    # Double click: idempotency must keep this to one record
    await page.locator("[data-testid=submit-button]").dblclick()
    ref = page.locator("[data-testid=reference-code]")
    await expect(ref).to_be_visible(timeout=15000)
    code = (await ref.inner_text()).strip()
    assert code.startswith("IUSF27-A-") and len(code) == 15, code
    key = (await page.locator("[data-testid=tracking-key]").inner_text()).strip()
    assert len(key) == 14 and key.count("-") == 2, key
    STATE["abstract_ref"], STATE["abstract_key"] = code, key
    # the key is stored only as a hash
    assert sql(f"select tracking_key_hash is not null and tracking_key_hash <> '{key}' from abstract_submissions where reference_code = '{code}'") == "t"
    await shot(page, "09-abstract-confirmation-en")
    row = sql(f"""select a.status, f.slug, t.group_name, t.whatsapp, a.word_count,
                  (select count(*) from team_members m where m.team_id = t.id),
                  (select full_name from team_members m where m.team_id = t.id and m.is_leader)
                  from abstract_submissions a join teams t on t.id = a.team_id join faculties f on f.id = a.faculty_id
                  where a.reference_code = '{code}'""")
    assert row == "submitted|computers-it|Green Data Lab (test)|+201005551234|75|3|Youssef Samir", row
    assert sql(f"select count(*) from teams where group_name = '{ABSTRACT_GROUP}'") == "1"
    themes = sql(f"""select count(*) || '/' || count(*) filter (where th.faculty_id = a.faculty_id)
                     from abstract_themes x join themes th on th.id = x.theme_id join abstract_submissions a on a.id = x.abstract_id
                     where a.reference_code = '{code}'""")
    assert themes == "2/2", themes
    await page.close()


@test("Arabic abstract submission (RTL) is saved")
async def t_abstract_ar(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/ar/submit/abstract")
    await page.evaluate("sessionStorage.clear()")
    await page.reload()
    await faculty_input(page, "كلية إدارة الأعمال والاقتصاد").check()
    assert await theme_boxes(page).count() == 5
    assert "تصميم مشروعات خضراء لتحويل الموارد المهدرة إلى فرص اقتصادية مستدامة" in await theme_names(page)
    await page.get_by_label("تصميم مشروعات خضراء لتحويل الموارد المهدرة إلى فرص اقتصادية مستدامة").check()
    # right to left: the box is on the right of its text
    box = await theme_boxes(page).first.bounding_box()
    label = await page.locator("[data-testid=theme-group] label").first.bounding_box()
    assert box["x"] > label["x"] + label["width"] / 2, (box, label)
    await page.fill("#f-abstract", "يقترح هذا البحث نموذج أعمال لإعادة تدوير مخلفات المقاهي الجامعية وتحويلها إلى سماد عضوي " + words(30, "كلمة"))
    await page.fill("#f-group_name", "فريق الاقتصاد الأخضر (اختبار)")
    await page.fill("#f-supervisor_name", "د. منى السيد")
    await page.fill("#f-whatsapp", "01012345678")
    await page.fill("#f-members-0-student_id", "BA-2201")
    await page.fill("#f-members-0-full_name", "هالة محمود")
    await page.get_by_role("button", name="إضافة عضو").click()
    await page.fill("#f-members-1-student_id", "BA-2202")
    await page.fill("#f-members-1-full_name", "كريم عادل")
    await page.wait_for_timeout(2200)
    await shot(page, "10-abstract-form-ar")
    await page.click("[data-testid=submit-button]")
    await expect(page.locator("[data-testid=reference-code]")).to_be_visible(timeout=15000)
    await shot(page, "11-abstract-confirmation-ar")
    assert sql("select locale from abstract_submissions a join teams t on t.id=a.team_id where t.group_name like 'فريق الاقتصاد الأخضر%'") == "ar"
    await page.close()


# ----------------------------------------------------------------- project form
PROJECT_TITLE = "Smart irrigation controller (test)"


@test("Joint project form: themes follow the selected faculties; valid selections are kept")
async def t_project_themes(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/project")
    await page.evaluate("sessionStorage.clear()")
    await page.reload()
    await expect(page.locator("h1")).to_contain_text("Joint Collaborative Project")
    await page.click("[data-testid=submit-button]")
    await expect(page.locator("#err-faculty_ids")).to_contain_text("at least one faculty")
    await expect(page.locator("#err-theme_ids")).to_contain_text("at least one research theme")
    groups = page.locator("[data-testid=theme-group]")
    eng, pharmacy, nursing = (faculty_input(page, f"Faculty of {n}") for n in ("Engineering", "Pharmacy", "Nursing"))
    await eng.check()
    assert await theme_boxes(page).count() == 5
    await theme_boxes(page).nth(1).check()
    await pharmacy.check()
    assert await groups.count() == 2 and await theme_boxes(page).count() == 9
    assert await page.locator("input[name=themes]:checked").count() == 1  # kept when a faculty is added
    await groups.nth(1).locator("input").first.check()
    await nursing.check()
    assert await theme_boxes(page).count() == 13
    values = await theme_boxes(page).evaluate_all("els => els.map(e => e.value)")
    assert len(set(values)) == 13  # every theme once
    await expect(page.locator("[data-testid=theme-count]")).to_have_text("Selected: 2")
    await eng.uncheck()  # takes its themes and its selected theme away, nothing else
    assert await theme_boxes(page).count() == 8
    await expect(page.locator("[data-testid=theme-count]")).to_have_text("Selected: 1")
    assert "Smart and Sustainable Cities" not in await theme_names(page)
    await eng.check()
    await expect(page.locator("[data-testid=theme-count]")).to_have_text("Selected: 1")
    await page.evaluate("sessionStorage.clear()")
    await page.close()


@test("Project form: multiple faculties, URL validation, saved with both faculties")
async def t_project(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/submit/project")
    await page.evaluate("sessionStorage.clear()")
    await page.reload()
    boxes = page.locator("input[name=faculties]")
    assert await boxes.count() == 8 and await boxes.first.get_attribute("type") == "checkbox"
    await faculty_input(page, "Faculty of Engineering").check()
    await faculty_input(page, "Faculty of Computers and Information Technology").check()
    names = await theme_names(page)
    assert "Smart and Sustainable Cities" in names and "Beyond Technology" in names and "Herbal" not in names
    await page.get_by_label("New and Renewable Energy & Energy Efficiency").check()
    await page.get_by_label("Beyond Technology").check()
    await page.fill("#f-title", PROJECT_TITLE)
    await page.fill("#f-description", "A low-cost IoT controller that waters campus gardens only when soil moisture drops. " + words(40, "sensor"))
    await page.fill("#f-video_url", "not a link")
    await page.fill("#f-github_url", "https://gitlab.com/team/repo")
    await fill_team(page, "AgriTech Makers (test)", [("ENG-3301", "Ahmed Fathy"), ("CS-4410", "Salma Nabil")])
    await page.wait_for_timeout(2200)
    await page.click("[data-testid=submit-button]")
    await expect(page.locator("#err-github_url")).to_contain_text("GitHub repository link")
    await expect(page.locator("#err-video_url")).to_contain_text("https://")
    await page.fill("#f-video_url", "youtu.be/abc123XYZ")  # scheme added automatically
    await page.fill("#f-github_url", "github.com/agritech-makers/smart-irrigation.git")
    await shot(page, "12-project-form-en")
    await page.click("[data-testid=submit-button]")
    ref = page.locator("[data-testid=reference-code]")
    await expect(ref).to_be_visible(timeout=15000)
    code = (await ref.inner_text()).strip()
    assert code.startswith("IUSF27-P-"), code
    STATE["project_ref"], STATE["project_key"] = code, (await page.locator("[data-testid=tracking-key]").inner_text()).strip()
    await shot(page, "13-project-confirmation-en")
    row = sql(f"""select p.video_url, p.github_url, (select string_agg(f.slug, ',' order by f.slug) from project_faculties pf join faculties f on f.id = pf.faculty_id where pf.project_id = p.id)
                  from project_submissions p where p.reference_code = '{code}'""")
    assert row == "https://youtu.be/abc123XYZ|https://github.com/agritech-makers/smart-irrigation|computers-it,engineering", row
    themes = sql(f"""select string_agg(f.slug, ',' order by f.slug) from project_themes x join themes th on th.id = x.theme_id
                     join faculties f on f.id = th.faculty_id join project_submissions p on p.id = x.project_id where p.reference_code = '{code}'""")
    assert themes == "computers-it,engineering", themes
    await page.close()


@test("Database refuses direct writes from the browser (anon key)")
async def t_rls_direct(ctx):
    env = dict(line.split("=", 1) for line in (ROOT / "tests" / "e2e" / ".env.e2e").read_text().splitlines() if "=" in line and not line.startswith("#"))
    url, key = env["NEXT_PUBLIC_SUPABASE_URL"], env["NEXT_PUBLIC_SUPABASE_ANON_KEY"]
    def call(path, method="GET", body=None):
        req = urllib.request.Request(url + path, method=method, data=json.dumps(body).encode() if body else None,
                                     headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
    assert call("/rest/v1/abstract_submissions?select=*") == 401
    assert call("/rest/v1/team_members?select=*") == 401
    assert call("/rest/v1/rpc/submit_abstract", "POST", {"payload": {}}) == 401
    assert call("/rest/v1/faculties", "POST", {"slug": "x", "name_en": "xx", "name_ar": "xx"}) == 401
    assert call("/rest/v1/faculties?select=slug") == 200


# ----------------------------------------------------------------- admin
@test("Admin area requires sign-in; wrong password and non-admin accounts are refused")
async def t_admin_auth(ctx):
    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/admin/abstracts")
    assert "/en/admin/login" in page.url
    await shot(page, "20-admin-login-en", full=False)
    await page.fill("input[name=email]", USERS["super"][0])
    await page.fill("input[name=password]", "wrong-password")
    await page.click("button[type=submit]")
    await expect(page.locator("[role=status]")).to_contain_text("incorrect")
    await login(page, "outsider")
    await expect(page.locator("h1")).to_contain_text("No admin access")
    r = await page.request.get(f"{BASE}/api/admin/export?type=abstract&format=csv")
    assert r.status == 403
    await page.close()


@test("Public tracking: reference + tracking key, or leader ID + WhatsApp; wrong proof refused")
async def t_track(ctx):
    page = await ctx.new_page()
    code, key = STATE["abstract_ref"], STATE["abstract_key"]
    await page.goto(f"{BASE}/en/track")
    await page.fill("#trk-reference", code)
    await page.fill("#trk-key", "AAAA-BBBB-CCCC")
    await page.click("button:has-text('Check status')")
    await expect(page.locator("main [role=alert]")).to_contain_text("No submission matches")
    await page.fill("#trk-key", key.lower())
    await page.click("button:has-text('Check status')")
    result = page.locator("#track-result")
    await expect(result).to_contain_text("Current status")
    main = await page.locator("main").inner_text()
    assert "Submitted" in main and ABSTRACT_GROUP in main and "From Data to Intelligence" in main
    assert "2023-1102" not in main and "1005551234" not in main  # no student IDs or phone numbers
    await shot(page, "30-track-result-en")
    # leader's student ID + WhatsApp (local format), in Arabic
    await page.goto(f"{BASE}/ar/track")
    await page.fill("#trk-reference", code)
    await page.click("text=بيانات قائد الفريق")
    await page.fill("#trk-student", "2023-1102")
    await page.fill("#trk-whatsapp", "0100 555 1234")
    await page.click("button[type=submit]")
    await expect(page.locator("#track-result")).to_be_visible()
    await shot(page, "31-track-result-ar")
    # nothing sensitive in the URL
    assert key not in page.url and "2023-1102" not in page.url
    await page.close()


@test("Reviewer: sees only assigned submissions; no exports, settings or content")
async def t_reviewer(ctx):
    page = await ctx.new_page()
    await login(page, "reviewer")
    await expect(page.locator("h1")).to_contain_text("Dashboard")
    await expect(page.locator("main")).to_contain_text("My review assignments")
    for href in ("settings", "users", "roles", "faculties", "reports", "audit"):
        assert await page.locator(f"aside a[href='/en/admin/{href}']").count() == 0, href
    for kind in ("abstracts", "projects"):
        await page.goto(f"{BASE}/en/admin/{kind}")
        await expect(page.locator("main")).to_contain_text("no submissions your account can view yet")
    assert await page.locator("a:has-text('Export CSV')").count() == 0
    r = await page.request.get(f"{BASE}/api/admin/export?type=abstract&format=csv")
    assert r.status == 403
    sub_id = sql(f"select id from abstract_submissions where reference_code = '{STATE['abstract_ref']}'")
    await page.goto(f"{BASE}/en/admin/abstracts/{sub_id}")
    assert (await page.title()) and await page.locator("text=Mariam Adel").count() == 0
    await page.goto(f"{BASE}/en/admin/settings")
    await expect(page.locator("main [role=alert]")).to_contain_text("permission")
    await page.close()


@test("Review workflow: conference admin assigns, reviewer evaluates (masked contacts), decision reaches tracking")
async def t_review_flow(ctx):
    code = STATE["project_ref"]
    sub_id = sql(f"select id from project_submissions where reference_code = '{code}'")
    admin = await ctx.new_page()
    await login(admin, "conf")
    await admin.goto(f"{BASE}/en/admin/projects/{sub_id}")
    panel = admin.locator("section[aria-labelledby=reviewers-title]")
    await panel.locator("select[name=reviewer]").select_option(label="Test Reviewer — 0 open")
    await panel.locator("button:has-text('Assign')").click()
    await expect(panel).to_contain_text("Test Reviewer")
    assert wait_sql(f"select count(*) from submission_assignments where submission_id = '{sub_id}'", "1") == "1"

    other = await ctx.browser.new_context(viewport={"width": 1440, "height": 900})
    rev = await other.new_page()
    await login(rev, "reviewer")
    await expect(rev.locator("main")).to_contain_text("Assigned to me")
    await rev.goto(f"{BASE}/en/admin/projects")
    assert await rev.locator("tbody tr").count() == 1
    await rev.locator("table a", has_text="IUSF27-P-").first.click()
    await rev.wait_for_load_state("networkidle")
    main = rev.locator("main")
    await expect(main).to_contain_text("partly hidden")
    await expect(main).to_contain_text("Ahmed Fathy")
    text = await main.inner_text()
    assert "ENG-3301" not in text and "+201005551234" not in text, "contact data must be masked"
    form = rev.locator("section[aria-labelledby=evaluation-title]")
    await form.get_by_label("Accept with minor revisions").check()
    await form.locator("input[name=score]").fill("8")
    await form.locator("textarea[name=comments]").fill("Clear method; add the dataset size.")
    await form.locator("button:has-text('Save evaluation')").click()
    await expect(form.locator("[role=status]")).to_contain_text("Evaluation saved")
    assert wait_sql(f"select recommendation || ':' || score from submission_reviews where submission_id = '{sub_id}'", "minor_revision:8") == "minor_revision:8"
    assert await rev.locator("button:has-text('Update status')").count() == 0
    await shot(rev, "32-reviewer-evaluation-en")
    await other.close()

    await admin.reload()
    await expect(admin.locator("section[aria-labelledby=evaluations-title]")).to_contain_text("Clear method")
    await admin.select_option("select[name=status]", "accepted")
    await admin.click("button:has-text('Update status')")
    await expect(admin.locator("[role=status]").first).to_contain_text("Status updated")
    await admin.fill("textarea[name=message]", "Congratulations! Prepare a 10-minute talk.")
    await admin.click("button:has-text('Save message')")
    assert wait_sql(f"select status || ':' || coalesce(team_message, '') from project_submissions where id = '{sub_id}'",
                    "accepted:Congratulations! Prepare a 10-minute talk.").startswith("accepted:Congr")
    await shot(admin, "33-admin-review-panel-en")

    page = await ctx.new_page()
    await page.goto(f"{BASE}/en/track")
    await page.fill("#trk-reference", code)
    await page.fill("#trk-key", STATE["project_key"])
    await page.click("button:has-text('Check status')")
    await expect(page.locator("#track-result")).to_contain_text("Accepted")
    await expect(page.locator("main")).to_contain_text("Prepare a 10-minute talk")
    await page.close()
    await admin.close()


@test("Read-only admin: views records and reports, contacts shown only in joint projects, no changes or exports")
async def t_readonly(ctx):
    page = await ctx.new_page()
    await login(page, "readonly")
    await page.goto(f"{BASE}/en/admin/abstracts")
    own = int(sql("select count(*) from abstract_submissions a join faculties f on f.id = a.faculty_id where f.slug = 'computers-it'"))
    assert own >= 1 and await page.locator("tbody tr").count() == own  # every abstract of the assigned faculty, no other
    await expect(page.locator("[data-testid=faculty-scope]")).to_contain_text("can view abstracts and projects belonging to your assigned faculty")
    assert "Only Super Admins" not in await page.content()
    await page.locator("table a", has_text="IUSF27-A-").first.click()
    await expect(page.locator("main")).to_contain_text("Faculty of Computers and Information Technology")
    await expect(page.locator("main")).to_contain_text("partly hidden")
    assert await page.locator("a[href^='https://wa.me/']").count() == 0
    await page.goto(f"{BASE}/en/admin/projects")
    assert await page.locator("tbody tr").count() == 1
    assert "partly hidden" not in await page.locator("main").inner_text()
    assert await page.locator("a:has-text('Export CSV')").count() == 0
    assert await page.locator("input[name=select-all], thead input[type=checkbox]").count() == 0
    await page.locator("table a", has_text="IUSF27-P-").first.click()
    await page.wait_for_load_state("networkidle")
    assert await page.locator("button:has-text('Update status')").count() == 0
    assert await page.locator("button:has-text('Save notes')").count() == 0
    text = await page.locator("main").inner_text()  # a joint project: full contact data
    assert "ENG-3301" in text and "+201005551234" in text and "partly hidden" not in text
    assert await page.locator("a[href^='https://wa.me/']").count() == 1
    await shot(page, "42-readonly-joint-project-en")
    r = await page.request.get(f"{BASE}/api/admin/export?type=project&format=csv")
    assert r.status == 403
    await page.goto(f"{BASE}/en/admin/reports")
    await expect(page.locator("h1")).to_contain_text("Reports")
    await expect(page.locator("main")).to_contain_text("Status by faculty")
    await shot(page, "34-admin-reports-en")
    await page.goto(f"{BASE}/en/admin/content")
    await expect(page.locator("main [role=alert]")).to_contain_text("permission")
    await page.close()


@test("Conference admin: adds a theme to a faculty; it appears on the public page and in the form")
async def t_editor_theme(ctx):
    page = await ctx.new_page()
    await login(page, "conf")
    pt = sql("select id from faculties where slug = 'physical-therapy'")
    await page.goto(f"{BASE}/en/admin/faculties/{pt}")
    await page.click("summary:has-text('Add theme')")
    details = page.locator("details:has(summary:has-text('Add theme'))")
    await details.locator("textarea[name=title_en]").fill("Rehabilitation Technologies (admin test)")
    await details.locator("textarea[name=title_ar]").fill("تقنيات التأهيل (اختبار)")
    await details.locator("button:has-text('Add theme')").click()
    await expect(details.locator("[role=status]")).to_contain_text("Theme added")
    await shot(page, "24-admin-faculty-editor-en")
    public = await ctx.new_page()
    await public.goto(f"{BASE}/en/faculties/physical-therapy")
    await expect(public.locator("ol.mt-8 > li")).to_have_count(6)
    await public.goto(f"{BASE}/en/submit/abstract")
    await faculty_input(public, "Faculty of Physical Therapy").check()
    assert "Rehabilitation Technologies (admin test)" in await theme_names(public)
    # unpublish -> disappears
    theme_id = sql("select id from themes where title_en = 'Rehabilitation Technologies (admin test)'")
    await page.reload()
    item = page.locator(f"details:has(summary:has-text('Rehabilitation Technologies (admin test)'))")
    await item.locator("summary").click()
    await item.locator("input[name=is_published]").uncheck()
    await item.locator("button:has-text('Save theme')").click()
    await expect(item.locator("[role=status]")).to_contain_text("Theme saved")
    assert sql(f"select is_published from themes where id = '{theme_id}'") == "f"
    await public.goto(f"{BASE}/en/faculties/physical-therapy")
    await expect(public.locator("ol.mt-8 > li")).to_have_count(5)
    await public.close()
    await page.close()


@test("Super admin: dashboard, search & filters, CSV and Excel export")
async def t_super_dashboard(ctx):
    page = await ctx.new_page()
    await login(page, "super")
    await expect(page.locator("h1")).to_contain_text("Dashboard")
    tiles = await page.locator("main ul li.card").all_inner_texts()
    joined = " ".join(tiles)
    assert "Abstracts" in joined and "Projects" in joined
    await page.wait_for_timeout(500)
    await shot(page, "21-admin-dashboard-en")
    await page.goto(f"{BASE}/en/admin/abstracts?q=youssef")
    assert await page.locator("tbody tr").count() == 1
    await page.goto(f"{BASE}/en/admin/abstracts?status=rejected")
    await expect(page.locator("main")).to_contain_text("No submissions match")
    eng = sql("select id from faculties where slug='engineering'")
    await page.goto(f"{BASE}/en/admin/projects?faculty={eng}")
    assert await page.locator("tbody tr").count() == 1
    await page.goto(f"{BASE}/en/admin/abstracts")
    await shot(page, "22-admin-abstracts-list-en")
    csv = await page.request.get(f"{BASE}/api/admin/export?type=abstract&format=csv&locale=en")
    body = (await csv.body()).decode("utf-8-sig")
    assert csv.status == 200 and "IUSF27-A-" in body and "Youssef Samir" in body and "هالة محمود" in body
    xlsx = await page.request.get(f"{BASE}/api/admin/export?type=project&format=xlsx&locale=ar")
    data = await xlsx.body()
    assert xlsx.status == 200 and data[:2] == b"PK"
    (ROOT / "tests" / "e2e" / ".last-export.xlsx").write_bytes(data)
    await page.close()


@test("Super admin: submission detail shows team, leader, WhatsApp and links")
async def t_detail(ctx):
    page = await ctx.new_page()
    await login(page, "super")
    pid = sql(f"select id from project_submissions where title = '{PROJECT_TITLE}'")
    await page.goto(f"{BASE}/en/admin/projects/{pid}")
    main = page.locator("main")
    await expect(main).to_contain_text("Ahmed Fathy")
    await expect(main).to_contain_text("Leader")
    await expect(main.locator("a[href^='https://wa.me/201005551234']")).to_have_count(1)
    await expect(main.locator("a[href='https://github.com/agritech-makers/smart-irrigation']")).to_have_count(1)
    await shot(page, "23-admin-project-detail-en")
    await page.goto(f"{BASE}/ar/admin/abstracts")
    await shot(page, "27-admin-abstracts-ar")
    await page.close()


@test("Settings: word limit and closing submissions take effect immediately")
async def t_settings(ctx):
    page = await ctx.new_page()
    await login(page, "conf")
    assert await page.locator("input[name=require_student_accounts]").count() in (0, 1)
    await page.goto(f"{BASE}/en/admin/settings")
    await shot(page, "25-admin-settings-en")
    await page.fill("input[name=abstract_word_limit]", "120")
    await page.click("button:has-text('Save settings')")
    await expect(page.locator("[role=status]").first).to_contain_text("Settings saved")
    assert wait_sql("select abstract_word_limit from site_settings", "120") == "120"
    public = await ctx.new_page()
    await public.goto(f"{BASE}/en/submit/abstract")
    assert "of 120 words" in await public.locator("[data-testid=word-count]").inner_text()
    await page.uncheck("input[name=submissions_open]")
    await page.fill("input[name=abstract_word_limit]", "250")
    await page.click("button:has-text('Save settings')")
    assert wait_sql("select submissions_open from site_settings", "f") == "f"
    await public.goto(f"{BASE}/en/submit/abstract")
    await expect(public.locator("main")).to_contain_text("Submissions are closed")
    await page.check("input[name=submissions_open]")
    await page.click("button:has-text('Save settings')")
    wait_sql("select submissions_open from site_settings", "t")
    assert sql("select submissions_open, abstract_word_limit, to_char(abstract_deadline at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') from site_settings") == "t|250|2027-03-20 23:59"
    await public.close()
    await page.close()


@test("Faculty banner image upload goes to storage and shows on the faculty page")
async def t_upload(ctx):
    page = await ctx.new_page()
    await login(page, "conf")
    eng = sql("select id from faculties where slug='engineering'")
    await page.goto(f"{BASE}/en/admin/faculties/{eng}")
    png = ROOT / "tests" / "e2e" / "fixtures" / "banner.png"
    form = page.locator("form:has(input[name=column][value=banner_url])").first
    await form.locator("input[type=file]").set_input_files(str(png))
    await form.locator("button:has-text('Upload image')").click()
    await expect(form.locator("[role=status]")).to_contain_text("Faculty saved")
    url = sql("select banner_url from faculties where slug='engineering'")
    assert "/storage/v1/object/public/public-media/faculties/" in url, url
    public = await ctx.new_page()
    await public.goto(f"{BASE}/en/faculties/engineering")
    assert await public.locator(f"section img[src='{url}']").count() == 1
    await public.close()
    await page.close()


@test("Super admin creates a reviewer with a password that works right away; a new one is asked only on request")
async def t_users(ctx):
    page = await ctx.new_page()
    await login(page, "super")
    await page.goto(f"{BASE}/en/admin/users")
    form = page.locator("form:has(button:has-text('Create admin account'))")
    await form.locator("input[name=full_name]").fill("New Reviewer")
    await form.locator("input[name=email]").fill("new.reviewer@iusf.test")
    await form.locator("select[name=role]").select_option("reviewer")
    await form.locator("select[name=assigned_faculty]").select_option(label="Faculty of Nursing")
    await form.get_by_label("Faculty of Pharmacy", exact=True).check()
    await form.get_by_label("Faculty of Dentistry", exact=True).check()
    await form.get_by_label("I'll set a password for them").check()
    await form.locator("input[name=password]").fill("alllowercaseletters")  # long enough, too simple
    await form.locator("button:has-text('Create admin account')").click()
    await expect(form.locator("[role=status]")).to_contain_text("Check the highlighted fields")
    await form.locator("input[name=password]").fill("TempPassword#123")
    await form.locator("button:has-text('Create admin account')").click()
    await expect(page.locator("main")).to_contain_text("Admin account ready")
    # the form starts afresh: invitation again, and no password field
    assert await form.locator("input[name=mode][value=invite]").is_checked()
    await expect(form.locator("input[name=password]")).to_have_count(0)
    await shot(page, "26-admin-users-en")
    assert sql("select role || ':' || must_change_password from admin_users where email = 'new.reviewer@iusf.test'") == "reviewer:false"
    access = """select f.slug || ':' || (select string_agg(x.slug, ',' order by x.slug) from admin_user_faculties uf
                join faculties x on x.id = uf.faculty_id where uf.user_id = a.user_id)
                from admin_users a join faculties f on f.id = a.assigned_faculty_id where a.email = 'new.reviewer@iusf.test'"""
    assert sql(access) == "nursing:dentistry,pharmacy", sql(access)
    other = await ctx.browser.new_context()
    p2 = await other.new_page()
    await p2.goto(f"{BASE}/en/admin/login")
    await p2.fill("input[name=email]", "new.reviewer@iusf.test")
    await p2.fill("input[name=password]", "TempPassword#123")
    await p2.click("button[type=submit]")
    await expect(p2.locator("h1")).to_contain_text("Dashboard")
    # only when the Super Admin asks for it, a new password is needed before anything else
    await page.locator("tbody tr", has_text="new.reviewer@iusf.test").get_by_role("button", name="Require a new password").click()
    asked = "select must_change_password from admin_users where email = 'new.reviewer@iusf.test'"
    assert wait_sql(asked, "t") == "t"
    await p2.goto(f"{BASE}/en/admin/abstracts")
    await expect(p2.locator("h1")).to_contain_text("Choose your own password")
    await p2.fill("input[name=password]", "MyOwnReview#2027")
    await p2.fill("input[name=confirm]", "MyOwnReview#2027")
    await p2.click("button:has-text('Update password')")
    # the panel refreshes after the action: the page they asked for opens
    await expect(p2.locator("h1")).to_contain_text("Abstracts")
    await p2.goto(f"{BASE}/en/admin")
    await expect(p2.locator("h1")).to_contain_text("Dashboard")
    assert sql("select must_change_password from admin_users where email = 'new.reviewer@iusf.test'") == "f"
    # account page: the current password is required to change it
    await p2.goto(f"{BASE}/en/admin/account")
    await p2.fill("input[name=current]", "not-my-password")
    await p2.fill("form:has(input[name=current]) input[name=password]", "Another#Pass2027")
    await p2.fill("form:has(input[name=current]) input[name=confirm]", "Another#Pass2027")
    await p2.click("button:has-text('Change password')")
    await expect(p2.locator("main")).to_contain_text("current password is not correct")
    await shot(p2, "35-admin-account-en")
    await other.close()

    # removed and added again: the password given now replaces the old one; a current admin keeps theirs
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await page.goto(f"{BASE}/en/admin/users")
    await page.locator("tbody tr", has_text="new.reviewer@iusf.test").get_by_role("button", name="Remove access").click()
    assert wait_sql("select count(*) from admin_users where email = 'new.reviewer@iusf.test'", "0") == "0"
    for password, message in (("AddedAgain#2027", "Admin account ready"), ("Takeover#2027", "Its password has not changed")):
        await form.locator("input[name=full_name]").fill("New Reviewer")
        await form.locator("input[name=email]").fill("new.reviewer@iusf.test")
        await form.locator("select[name=role]").select_option("reviewer")
        await form.get_by_label("Faculty of Pharmacy", exact=True).check()
        await form.get_by_label("I'll set a password for them").check()
        await form.locator("input[name=password]").fill(password)
        await form.locator("button:has-text('Create admin account')").click()
        await expect(page.locator("main")).to_contain_text(message)
    again = await ctx.browser.new_context()
    p3 = await again.new_page()
    for password, heading in (("MyOwnReview#2027", None), ("Takeover#2027", None), ("AddedAgain#2027", "Dashboard")):
        await p3.goto(f"{BASE}/en/admin/login")
        await p3.fill("input[name=email]", "new.reviewer@iusf.test")
        await p3.fill("input[name=password]", password)
        await p3.click("button[type=submit]")
        if heading:
            await expect(p3.locator("h1")).to_contain_text(heading)
        else:
            await expect(p3.locator("main")).to_contain_text("incorrect")
            assert "/admin/login" in p3.url
    await again.close()
    await page.close()


def scenario_project(*slugs: str) -> str:
    """Saves a project of these faculties (one theme each) and returns its reference number."""
    key = "+".join(slugs)
    names = ", ".join(f"'{s}'" for s in slugs)
    result = json.loads(sql(f"""select public.submit_project(jsonb_build_object(
        'idempotency_key', gen_random_uuid(), 'locale', 'en', 'group_name', 'Scenario {key}', 'title', 'Scenario project {key}',
        'faculty_ids', (select jsonb_agg(id) from faculties where slug in ({names})),
        'theme_ids', (select jsonb_agg(x.id) from (select distinct on (th.faculty_id) th.id from themes th join faculties f on f.id = th.faculty_id
                       where f.slug in ({names}) and th.is_published order by th.faculty_id, th.sort_order) x),
        'description', '{words(60, "step")} {key}', 'video_url', 'https://youtu.be/dQw4w9WgXcQ', 'github_url', 'https://github.com/iusf/scenario',
        'supervisor_name', 'Dr. Scenario', 'whatsapp', '+20 100 555 1234',
        'members', jsonb_build_array(jsonb_build_object('student_id', 'SC-{"".join(x[0] for x in slugs)}', 'full_name', 'Leader of {key}', 'is_leader', true))))"""))
    assert result["ok"], (key, result)
    return result["reference_code"]


def scenario_abstract(slug: str) -> str:
    """Saves an abstract of this faculty and returns its reference number."""
    result = json.loads(sql(f"""select public.submit_abstract(jsonb_build_object(
        'idempotency_key', gen_random_uuid(), 'locale', 'en', 'group_name', 'Scenario abstract {slug}', 'abstract', '{words(60, "finding")} {slug}',
        'faculty_id', (select id from faculties where slug = '{slug}'),
        'theme_ids', (select jsonb_agg(x.id) from (select th.id from themes th join faculties f on f.id = th.faculty_id
                       where f.slug = '{slug}' and th.is_published order by th.sort_order limit 1) x),
        'supervisor_name', 'Dr. Scenario', 'whatsapp', '+20 100 555 1234',
        'members', jsonb_build_array(jsonb_build_object('student_id', 'SA-{slug[:3]}', 'full_name', 'Author of {slug}', 'is_leader', true))))"""))
    assert result["ok"], (slug, result)
    return result["reference_code"]


@test("Access by faculty: own abstracts and projects, joint projects with allowed faculties; nothing else by address, search, filter or export")
async def t_faculty_access(ctx):
    cs, eng, pt, pharmacy = "computers-it", "engineering", "physical-therapy", "pharmacy"
    made = {k: scenario_project(*k) for k in [(eng,), (cs,), (eng, cs), (eng, cs, pharmacy), (eng, pharmacy), (cs, pt), (eng, pt)]}
    own_abstract, pt_abstract = scenario_abstract(eng), scenario_abstract(pt)
    cs_abstract = STATE["abstract_ref"]  # sent through the form
    form_project = STATE["project_ref"]  # sent through the form: Computers & IT with Engineering

    page = await ctx.new_page()
    await login(page, "super")
    await page.goto(f"{BASE}/en/admin/projects")
    assert await page.locator("tbody tr").count() == len(made) + 1  # a Super Admin sees them all
    await page.goto(f"{BASE}/en/admin/users")
    row = page.locator("tbody tr", has_text="conference@iusf.test")
    form = page.locator("form:has(button:has-text('Save changes'))")
    faculty = lambda name: form.get_by_label(name, exact=True)
    await row.get_by_role("button", name="Edit").click()
    await expect(form).to_contain_text("collaborative projects involving the assigned faculty and at least one of the selected faculties")
    await form.locator("select[name=assigned_faculty]").select_option(label="Faculty of Engineering")
    # the assigned faculty can't be one of the others as well
    await form.get_by_role("button", name="Select all").click()
    await expect(faculty("Faculty of Engineering")).to_be_disabled()
    assert not await faculty("Faculty of Engineering").is_checked()
    await form.get_by_role("button", name="Clear all").click()
    await faculty("Faculty of Computers and Information Technology").check()
    await faculty("Faculty of Physical Therapy").check()
    await shot(page, "39-admin-user-edit-en")
    await form.locator("button:has-text('Save changes')").click()
    query = """select a.role || ':' || a.is_active || ':' || f.slug || ':' || (select string_agg(x.slug, ',' order by x.slug)
               from admin_user_faculties uf join faculties x on x.id = uf.faculty_id where uf.user_id = a.user_id)
               from admin_users a join faculties f on f.id = a.assigned_faculty_id where a.email = 'conference@iusf.test'"""
    expected = "conference_admin:true:engineering:computers-it,physical-therapy"
    assert wait_sql(query, expected) == expected, sql(query)
    # the Super Admin's own row offers the name only
    await row.get_by_role("button", name="Close").click()
    await page.locator("tbody tr", has_text="admin@iusf.test").first.get_by_role("button", name="Edit").click()
    await expect(form).to_contain_text("can't change your own role")
    assert await form.locator("select, input[type=checkbox]").count() == 0

    other = await ctx.browser.new_context(viewport={"width": 1440, "height": 900})
    conf = await other.new_page()
    await login(conf, "conf")

    async def refs(query="", kind="projects"):
        await conf.goto(f"{BASE}/en/admin/{kind}{query}")
        return set(re.findall(r"IUSF27-[AP]-[A-Z0-9]{6}", " ".join(await conf.locator("tbody").all_inner_texts())))

    async def exported(kind, extra=""):
        r = await conf.request.get(f"{BASE}/api/admin/export?type={kind}&format=csv&locale=en{extra}")
        assert r.status == 200, r.status
        return set(re.findall(r"IUSF27-[AP]-[A-Z0-9]{6}", (await r.body()).decode("utf-8-sig")))

    # Assigned Engineering, allowed Computers & IT and Physical Therapy
    allowed = {form_project, made[(eng,)], made[(eng, cs)], made[(eng, pt)], made[(eng, cs, pharmacy)]}
    hidden = {k: v for k, v in made.items() if v not in allowed}
    assert await refs() == allowed
    note = conf.locator("[data-testid=faculty-scope]")
    await expect(note).to_contain_text("Assigned faculty: Faculty of Engineering")
    await expect(note).to_contain_text("Faculty of Computers and Information Technology")
    await shot(conf, "40-admin-faculty-scope-en")
    assert await exported("project") == allowed
    ident = {s: sql(f"select id from faculties where slug = '{s}'") for s in (cs, eng, pt, pharmacy)}
    for query in (f"?faculty={ident[eng]}", f"?faculty={ident[cs]}", f"?faculty={ident[pharmacy]}", f"?faculty={ident[pt]}", "?q=Scenario", "?scope=unassigned",
                  "?status=submitted&sort=oldest", "?page=2"):
        assert await refs(query) <= allowed, query
        assert await exported("project", "&" + query[1:]) <= allowed, query
    for key, ref in hidden.items():
        assert await refs(f"?q={ref}") == set(), key
        pid = sql(f"select id from project_submissions where reference_code = '{ref}'")
        r = await conf.goto(f"{BASE}/en/admin/projects/{pid}")
        content = await conf.content()
        assert ref not in content and f"Leader of {'+'.join(key)}" not in content, (key, r.status)
    pid = sql(f"select id from project_submissions where reference_code = '{made[(eng, cs, pharmacy)]}'")
    await conf.goto(f"{BASE}/en/admin/projects/{pid}")
    await expect(conf.locator("main")).to_contain_text("Leader of engineering+computers-it+pharmacy")

    # Abstracts: those of Engineering, none of the allowed faculties
    assert await refs(kind="abstracts") == {own_abstract} == await exported("abstract")
    await expect(note).to_contain_text("can view abstracts and projects belonging to your assigned faculty")
    await shot(conf, "41-admin-own-abstracts-en")
    assert await refs(f"?faculty={ident[eng]}", "abstracts") == {own_abstract}
    for query in (f"?faculty={ident[cs]}", f"?faculty={ident[pt]}", f"?q={cs_abstract}", f"?q={pt_abstract}", "?page=2"):
        assert await refs(query, "abstracts") == set(), query
        if "page" not in query:
            assert await exported("abstract", "&" + query[1:]) == set(), query
    for ref, seen in ((own_abstract, True), (cs_abstract, False), (pt_abstract, False)):
        sub_id = sql(f"select id from abstract_submissions where reference_code = '{ref}'")
        await conf.goto(f"{BASE}/en/admin/abstracts/{sub_id}")
        assert (ref in await conf.content()) == seen, ref
    # Dashboard and reports count only the visible projects
    await conf.goto(f"{BASE}/en/admin")
    tiles = [t.split("\n") for t in await conf.locator("main ul li.card").all_inner_texts()]
    shown = {t[0].strip(): t[-1].strip() for t in tiles}
    assert shown.get("Abstracts") == "1" and str(len(allowed)) in shown.values(), shown
    content = await conf.content()
    assert not any(ref in content for ref in hidden.values())
    await conf.goto(f"{BASE}/en/admin/users")
    await expect(conf.locator("main [role=alert]")).to_contain_text("permission")
    await conf.goto(f"{BASE}/ar/admin/projects")
    await shot(conf, "40-admin-faculty-scope-ar")

    # A second allowed faculty: works from the next request on, and only for joint projects with Engineering
    await page.reload()
    await row.get_by_role("button", name="Edit").click()
    await faculty("Faculty of Pharmacy").check()
    await form.locator("button:has-text('Save changes')").click()
    count = "select count(*) from admin_user_faculties uf join admin_users a using (user_id) where a.email = 'conference@iusf.test'"
    assert wait_sql(count, "3") == "3"
    assert await refs() == allowed | {made[(eng, pharmacy)]}
    # Nothing allowed: the own faculty stays visible
    await page.reload()
    await row.get_by_role("button", name="Edit").click()
    await form.get_by_role("button", name="Clear all").click()
    await form.locator("button:has-text('Save changes')").click()
    assert wait_sql(count, "0") == "0"
    assert await refs() == {made[(eng,)]} == await exported("project")
    assert await refs(kind="abstracts") == {own_abstract}
    await page.reload()
    await expect(row).to_contain_text("None: own faculty only")
    # Deactivated: no access at all, with the session still open
    await row.get_by_role("button", name="Deactivate").click()
    assert wait_sql("select is_active from admin_users where email = 'conference@iusf.test'", "f") == "f"
    r = await conf.request.get(f"{BASE}/api/admin/export?type=project&format=csv")
    assert r.status == 403, r.status
    await conf.goto(f"{BASE}/en/admin/projects/{pid}")
    assert "Leader of" not in await conf.content()
    sql("""update admin_users set is_active = true, assigned_faculty_id = (select id from faculties where slug = 'computers-it') where email = 'conference@iusf.test'""")
    sql("""insert into admin_user_faculties (user_id, faculty_id) select a.user_id, f.id from admin_users a, faculties f
           where a.email = 'conference@iusf.test' and f.slug <> 'computers-it'""")
    await other.close()
    await page.close()


@test("Roles & permissions: matrix, custom role, and audit log")
async def t_roles(ctx):
    page = await ctx.new_page()
    await login(page, "super")
    await page.goto(f"{BASE}/en/admin/roles")
    await expect(page.locator("#matrix")).to_contain_text("Permission overview")
    assert await page.locator("section[aria-labelledby=matrix] thead th").count() == 5
    await shot(page, "36-admin-roles-en")
    form = page.locator("form:has(button:has-text('Create role'))")
    await form.locator("input[name=key]").fill("faculty_coordinator")
    await form.locator("input[name=name_en]").fill("Faculty coordinator")
    await form.locator("input[name=name_ar]").fill("منسق الكلية")
    await form.locator("select[name=copy_from]").select_option("read_only")
    await form.locator("button:has-text('Create role')").click()
    await expect(form.locator("[role=status]")).to_contain_text("Role created")
    assert wait_sql("select string_agg(permission_key, ',' order by permission_key) from role_permissions where role_key = 'faculty_coordinator'",
                    "reports.view,submissions.view_all") == "reports.view,submissions.view_all"
    # reserved permissions cannot be granted to the custom role
    await page.reload()
    section = page.locator("#role-faculty_coordinator")
    assert await section.locator("input[value='users.manage']").is_disabled()
    await section.locator("input[value='faculties.manage']").check()
    await section.locator("button:has-text('Save role')").click()
    await expect(section.locator("[role=status]")).to_contain_text("Role saved")
    assert wait_sql("select count(*) from role_permissions where role_key = 'faculty_coordinator'", "3") == "3"
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await section.locator("button:has-text('Delete role')").click()
    assert wait_sql("select count(*) from admin_roles where key = 'faculty_coordinator'", "0") == "0"
    await page.goto(f"{BASE}/en/admin/audit")
    main = page.locator("main")
    for text in ("Signed in", "Exported submissions", "Assigned a reviewer", "Granted a permission", "Deleted a role"):
        await expect(main).to_contain_text(text)
    await shot(page, "37-admin-audit-en")
    await page.close()


@test("Sessions: idle timeout, sign out on all devices, first-admin setup page hidden")
async def t_sessions(ctx):
    r = await (await ctx.new_page()).request.get(f"{BASE}/en/admin/setup")
    assert r.status == 404, r.status  # a super admin exists, so setup is closed
    page = await ctx.new_page()
    await login(page, "reviewer")
    old = str(int((time.time() - 2 * 3600) * 1000))
    await ctx.add_cookies([{"name": "iusf_admin_seen", "value": old, "domain": "localhost", "path": "/",
                            "secure": True, "httpOnly": True, "sameSite": "Lax"}])
    await page.goto(f"{BASE}/en/admin")
    assert "/en/admin/login" in page.url and "reason=idle" in page.url, page.url
    await expect(page.locator("main")).to_contain_text("signed out after a period without activity")
    # two browsers; "sign out on all devices" in one ends the other
    await login(page, "reviewer")
    second = await ctx.browser.new_context()
    p2 = await second.new_page()
    email, password = USERS["reviewer"]
    await p2.goto(f"{BASE}/en/admin/login")
    await p2.fill("input[name=email]", email)
    await p2.fill("input[name=password]", password)
    await p2.click("button[type=submit]")
    await expect(p2.locator("h1")).to_contain_text("Dashboard")
    await page.goto(f"{BASE}/en/admin/account")
    await page.click("button:has-text('Sign out on all devices')")
    await page.wait_for_url("**/admin/login?reason=signed_out")
    await p2.goto(f"{BASE}/en/admin/abstracts")
    assert "/en/admin/login" in p2.url, p2.url
    await second.close()
    await page.close()


@test("Optional student accounts: off by default; when a Super Admin enables them, students sign in by e-mail code")
async def t_student_mode(ctx):
    page = await ctx.new_page()
    assert (await page.request.get(f"{BASE}/en/account")).status == 404
    admin = await ctx.new_page()
    await login(admin, "super")
    await admin.goto(f"{BASE}/en/admin/settings")
    await admin.check("input[name=require_student_accounts]")
    await admin.click("button:has-text('Save settings')")
    assert wait_sql("select require_student_accounts from site_settings", "t") == "t"
    try:
        student = await ctx.browser.new_context(viewport={"width": 1280, "height": 900})
        sp = await student.new_page()
        await sp.goto(f"{BASE}/en/submit/abstract")
        await expect(sp.locator("main")).to_contain_text("Sign in to submit")
        await sp.click("a:has-text('Sign in to continue')")
        await sp.fill("#student-email", "admin@iusf.test")  # admin accounts never get student codes
        await sp.click("button:has-text('Email me a sign-in code')")
        await expect(sp.locator("main")).to_contain_text("on their way")
        with urllib.request.urlopen(f"{SHIM}/__test/otp?email=admin@iusf.test") as r:
            assert json.loads(r.read())["code"] is None
        await sp.reload()
        await sp.fill("#student-email", "laila.student@iusf.test")
        await sp.click("button:has-text('Email me a sign-in code')")
        await expect(sp.locator("#otp-code")).to_be_visible()
        with urllib.request.urlopen(f"{SHIM}/__test/otp?email=laila.student@iusf.test") as r:
            otp = json.loads(r.read())["code"]
        await sp.fill("#otp-code", otp)
        await sp.click("button:has-text('Sign in')")
        await sp.wait_for_url("**/en/submit/abstract")
        await sp.evaluate("sessionStorage.clear()")
        await sp.reload()
        await faculty_input(sp, "Faculty of Engineering").check()
        await theme_boxes(sp).first.check()
        await sp.fill("#f-abstract", "A student account submission used to test linking submissions to accounts. " + words(30, "linked"))
        await fill_team(sp, "Account Linked Team (test)", [("ENG-9001", "Laila Student")])
        await sp.wait_for_timeout(2200)
        await sp.click("[data-testid=submit-button]")
        ref = sp.locator("[data-testid=reference-code]")
        await expect(ref).to_be_visible(timeout=15000)
        await expect(sp.locator("main")).to_contain_text("Linked to your student account")
        code = (await ref.inner_text()).strip()
        await sp.goto(f"{BASE}/en/account")
        await expect(sp.locator("main")).to_contain_text(code)
        await shot(sp, "38-student-account-en")
        await student.close()
    finally:
        sql("update site_settings set require_student_accounts = false")
    await page.goto(f"{BASE}/en/submit/abstract")
    assert await page.locator("[data-testid=submit-button]").count() == 1
    await admin.close()
    await page.close()


# ----------------------------------------------------------------- responsive
@test("Phone, tablet and laptop layouts (390–1280px) have no horizontal overflow")
async def t_mobile(ctx):
    for width, height, tag in ((390, 844, "mobile"), (820, 1180, "tablet"), (1024, 768, "small-laptop"), (1280, 800, "laptop")):
        c = await ctx.browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1.5 if tag == "mobile" else 1)  # 2 would make the longest screenshots too tall for Chrome
        page = await c.new_page()
        for path in ("/en", "/ar", "/en/faculties/computers-it", "/ar/submit/project", "/en/submit/abstract"):
            await page.goto(BASE + path)
            await page.wait_for_load_state("networkidle")
            if "/submit/" in path:  # with the theme checkboxes of one or all faculties open
                boxes = page.locator("input[name=faculty], input[name=faculties]")
                for i in range(await boxes.count()):
                    await boxes.nth(i).check()
                assert await theme_boxes(page).count() >= 4
                if path == "/ar/submit/project" and tag == "mobile":
                    await page.screenshot(path=str(SHOTS / "12-project-form-ar-mobile.png"), full_page=True)
            overflow = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert overflow <= 1, (tag, path, overflow)
        if tag == "mobile":
            await page.goto(f"{BASE}/en")
            await page.screenshot(path=str(SHOTS / "02-home-en-mobile.png"), full_page=True)
            await page.goto(f"{BASE}/ar")
            await page.screenshot(path=str(SHOTS / "02-home-ar-mobile.png"), full_page=True)
            await page.goto(f"{BASE}/en/submit/abstract")
            await page.screenshot(path=str(SHOTS / "06-abstract-form-mobile.png"), full_page=True)
            await page.goto(f"{BASE}/en")
            await page.click("button[aria-controls=mobile-menu]")
            await page.screenshot(path=str(SHOTS / "02-mobile-menu-en.png"))
        await c.close()


# ----------------------------------------------------------------- runner
async def main():
    only = sys.argv[1:]
    tests = [v for v in globals().values() if callable(v) and hasattr(v, "_test_name")]
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        for fn in tests:
            if only and not any(o in fn.__name__ for o in only):
                continue
            ctx = await browser.new_context(viewport={"width": 1440, "height": 900})
            start = time.time()
            try:
                await fn(ctx)
                results.append({"test": fn._test_name, "status": "passed", "seconds": round(time.time() - start, 1)})
                print(f"PASS  {fn._test_name}")
            except Exception as e:  # noqa: BLE001
                results.append({"test": fn._test_name, "status": "failed", "error": f"{type(e).__name__}: {e}"})
                print(f"FAIL  {fn._test_name}\n      {type(e).__name__}: {e}")
                traceback.print_exc(limit=3)
                try:
                    pages = ctx.pages
                    if pages:
                        await pages[-1].screenshot(path=f"/tmp/fail-{fn.__name__}.png", full_page=True)
                except Exception:  # noqa: BLE001
                    pass
            finally:
                await ctx.close()
        await browser.close()
    (ROOT / "tests" / "e2e" / "results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))
    failed = [r for r in results if r["status"] != "passed"]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
