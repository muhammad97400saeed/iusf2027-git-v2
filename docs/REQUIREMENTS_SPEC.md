# IUSF 2027 — Requirements Specification

## 0. Decisions of December 2026 (these replace the older ones below)

| Topic | Now | Before |
|---|---|---|
| Conference date | **20 April 2027**, one day | 19–20 April 2027 |
| Submission deadline (both forms) | **20 March 2027**, 23:59 Cairo time | 1 February 2027 |
| Faculty themes | the university's final theme document (`مؤتمر الطلاب.docx`, Arabic): 40 themes, see §4.6 | 23 themes from photographed sheets |
| Themes in the forms | one or more, checkboxes, only themes of the chosen faculties | one theme, or a conference theme |
| Second form | **Joint Collaborative Project** — المشروع التعاوني المشترك | Submit a project |
| Admins | assigned faculty (one) and allowed faculties (several); they see abstracts and projects of the assigned faculty, and its joint projects with at least one allowed faculty (changed on 17 December 2026) | every admin saw every faculty |
| Admin link | **Sign in** at the top of every page | in the footer |

The four conference themes stay on the homepage as the frame of the forum. They can no longer be chosen in a form; submissions that already have one keep it.

Phase 1 follows. Source of truth: `proj.docx` (3 pages: Arabic brief, conference flyer photo, five photographed faculty theme sheets).
Every item below cites where it came from. Anything not in the source is marked **[configurable]** or **[needs review]** and is editable from the admin dashboard rather than hard-coded.

---

## 1. Conference facts (from the flyer, page 1)

| Item | Value | Source |
|---|---|---|
| Full name | Innovation University Student Forum (IUSF 2027) | Flyer header and body |
| Call | First call for submissions | Flyer |
| Tagline | *Connecting Ideas to Inspire Innovation and Drive Sustainability.* | Flyer |
| Dates | April 19–20, 2027 | Flyer date band |
| Academic year | 2026/2027 | Flyer body |
| Abstract deadline | 1 February 2027 | Handwritten "1 Feb" on flyer + Arabic brief ("deadline 1 feb 2027") |
| Abstract length | Maximum 250 words | Flyer + Arabic brief |
| Abstract content types | Original research, case studies, innovative projects, or thoughtful reviews relevant to the conference themes | Flyer |
| Submission method | Electronic; two links (Abstract form, Project form) | Flyer ("(Link)" + handwritten "2 link") + Arabic brief |
| Patronage | Dr. Mohamed Fahmy — Chairman of Innovation University Board of Trustees; Prof. Dr. Helmy Alghor — President of Innovation University | Flyer |
| Conference President | Prof. Helmy Alghor | Flyer |
| Conference Executive Chairman | Prof. Mahmoud Elmeligy | Flyer |
| Conference Coordinator | Prof. Mohamed Shohdy | Flyer |
| Chair of Scientific Committee | Prof. Abeer Farghaly | Flyer |
| Edition | "Second" student scientific conference (IUSF2-27 / IUSF2-2027) | Engineering, CS&IT and Business theme sheets |

### Conference themes (flyer, numbered 01–04 in the source)
1. Green Entrepreneurship & Student Startups
2. Emerging Technologies for Sustainable Transformation
3. Teamwork for Change
4. Inclusive Innovation & Social Sustainability

## 2. Functional requirements (Arabic brief, page 1)

- Home page designed after the flyer.
- Navigation bar with **8 tabs**, one page per faculty, each showing the proposed research and applied themes.
- End of home page: deadline 1 Feb 2027 and a paragraph describing two buttons — **Abstract** (opens a form) and **Projects** (opens another form).
- **Abstract form:** group name; faculty (exactly one of many); abstract (≤ 250 words); theme (المحور); supervisor name; WhatsApp number; student ID & name — dynamic list with the ability to mark the leader.
- **Project form:** same data as the abstract form, but faculty selection allows **multiple** faculties; plus a video link field and a GitHub link field.
- Constraints: match the university website's design and colours; professional; real (not a demo); English and Arabic; Supabase + Vercel; a separate detailed deployment guide.

## 3. The eight faculties

| # | English (brief) | Arabic (source) | Arabic used on site | Themes in source? |
|---|---|---|---|---|
| 1 | Faculty of Computers and Information Technology | الحاسبات وتكنولوجيا المعلومات | كلية الحاسبات وتكنولوجيا المعلومات | Yes — 6 (bilingual table) |
| 2 | Faculty of Engineering | الهندسة | كلية الهندسة | Yes — 5 (bilingual table) |
| 3 | Faculty of Physical Therapy | العلاج الطبيعي | كلية العلاج الطبيعي | **No** |
| 4 | Faculty of Dentistry | الاسنان | كلية طب الأسنان **[needs review]** | **No** |
| 5 | Faculty of Pharmacy | الصيدلة | كلية الصيدلة | Yes — 4 (bilingual list) |
| 6 | Faculty of Nursing | التمريض | كلية التمريض | **No** |
| 7 | Faculty of Business Administration and Economics | إدارة الاعمال والاقتصاد | كلية إدارة الأعمال والاقتصاد | Yes — 8 (Arabic only, with descriptions) |
| 8 | Faculty of Arts | الفنون | كلية الفنون | **No** |

## 4. Faculty research themes extracted from the embedded images

All themes are seeded into the `themes` table, linked to their faculty, and editable/publishable from **Admin → Faculties & themes**.

### 4.1 Computers and Information Technology (image 5 — rotated bilingual table, "IUSF2-27")
1. From Data to Intelligence: AI, Machine Learning, Data Science, and Intelligent Decision-Making — من البيانات إلى الذكاء: الذكاء الاصطناعي وتعلّم الآلة وعلوم البيانات واتخاذ القرارات الذكية
2. Building the Digital Future: Software Engineering, Smart Applications, and Digital Transformation — بناء المستقبل الرقمي: هندسة البرمجيات والتطبيقات الذكية والتحول الرقمي
3. Securing the Connected World: Cybersecurity, Networks, Cloud Computing, and Data Privacy — تأمين العالم المتصل: الأمن السيبراني والشبكات والحوسبة السحابية وخصوصية البيانات
4. Beyond Technology: IoT, Robotics, Smart Systems, and Sustainable Solutions — ما وراء التكنولوجيا: إنترنت الأشياء والروبوتات والأنظمة الذكية والحلول المستدامة
5. Computing for Health and Life Sciences: Digital Healthcare, Bioinformatics, and Intelligent Medical Technologies — الحوسبة من أجل الصحة وعلوم الحياة: الرعاية الصحية الرقمية والمعلوماتية الحيوية والتقنيات الطبية الذكية
6. From Innovation to Impact: Technology Entrepreneurship and Interdisciplinary Solutions — من الابتكار إلى التأثير: ريادة الأعمال التكنولوجية والحلول متعددة التخصصات

Research areas shown on the page are the sub-topics listed after the colon in each title (no additional areas invented).

### 4.2 Engineering (image 4 — rotated bilingual table, "IUSF2-27")
1. Smart and Sustainable Cities — المدن الذكية والمستدامة
2. New and Renewable Energy & Energy Efficiency — الطاقة الجديدة والمتجددة وكفاءة الطاقة
3. Artificial Intelligence and Digital Transformation for Man & Environment — الذكاء الاصطناعي والتحول الرقمي في خدمة الإنسان والبيئة
4. Circular Economy and Sustainable Industry — الاقتصاد الدائري والصناعة المستدامة
5. Disaster Risk Reduction and Climate Resilience — الحد من المخاطر والمرونة في مواجهة التغير المناخي

The source gives titles only (no descriptions); the site shows titles only.

### 4.3 Pharmacy (image 6 — bilingual list)
1. From Nature's Treasures to Innovative Herbal Formulations — من كنوز الطبيعة إلى ابتكارات المستحضرات العشبية
2. Unveiling the Human Body: From Physiology to Disease Mechanisms — أسرار جسم الإنسان: من الفسيولوجيا إلى آليات المرض
3. Chemistry Makes a Difference: From Fundamentals to Sustainable Applications — الكيمياء تصنع الفرق: من الأسس العلمية إلى التطبيقات المستدامة
4. Smart Pharmacy for a Sustainable Future: AI and Green Innovation — الصيدلة الذكية لمستقبل مستدام: الذكاء الاصطناعي والابتكار الأخضر

### 4.4 Business Administration and Economics (images 3 + 2 — two-page Arabic memo signed by the Dean, أ.د/ نيفين طريح)
Introduction (تمهيد), 8 themes each with a description, and a "Nature of contributions and implementation" section (طبيعة المشاركات وآليات التنفيذ) — all transcribed in full into the seed (`prisma/seed-data.ts`). Theme titles:
1. تحويل بيانات الأعمال إلى قرارات ذكية باستخدام الذكاء الاصطناعي
2. ابتكار حلول مالية رقمية لتعزيز الشمول المالي وتيسير الخدمات المصرفية
3. تصميم مشروعات خضراء لتحويل الموارد المهدرة إلى فرص اقتصادية مستدامة
4. إعادة ابتكار تجربة المستهلك وتطوير حلول تسويقية للأسواق الرقمية
5. تطوير حلول ذكية لخفض تكاليف العمليات وتحسين سلاسل الإمداد
6. ابتكار أدوات لدعم القرارات الاستثمارية وتمويل المشروعات وإدارة المخاطر
7. تطوير منصات التجارة الرقمية وتعزيز فرص الوصول إلى الأسواق الدولية (numbered "6" in the source)
8. ابتكار مشروعات ذات أثر اجتماعي واقتصادي لتمكين الشباب والمجتمعات (numbered "7" in the source)

English versions were translated by the development team and are flagged **needs review** in the database.

### 4.5 Physical Therapy, Dentistry, Nursing, Arts
No theme sheets were included in `proj.docx`. Their themes came with the final document (§4.6).

### 4.6 Final themes (December 2026)

| Faculty | Themes | Compared with `proj.docx` |
|---|:-:|---|
| Computers and Information Technology | 6 | same |
| Engineering | 5 | same |
| Physical Therapy | 5 | new |
| Dentistry | 5 | new |
| Pharmacy | 4 | same |
| Nursing | 4 | new |
| Business Administration and Economics | 5 | the first five of eight; themes 6–8 are hidden, not deleted |
| Arts | 6 | new |

The wording is the document's. Two typing errors were corrected: «االقيادة» → «القيادة» and «رعاية لمرضى» → «رعاية المرضى». The document is Arabic only: the English titles of the new themes were translated by the development team and are flagged **needs review** in the dashboard. Its headings «كلية الفنون والتصميم» and «كلية طب الفن والاسنان» differ from the names on the site, which were kept (see U17).

## 5. Unclear or missing information (flagged, made configurable)

| # | Issue | Handling |
|---|---|---|
| U1 | Handwritten notes on the flyer (near the date band, beside the submission link, in the margins) are illegible except "1 Feb" and "2 link". A circle is drawn around "20" in the date. | Resolved in December 2026: 20 April 2027 (§0). Editable in Admin → Settings. |
| U2 | Venue not stated. | `venue_en/venue_ar` setting; hidden while empty. |
| U3 | Contact e-mail/phone/address and social links not provided. | Settings fields; footer shows them only when filled. |
| U4 | Deadline time-of-day and time zone not stated. | 20 March 2027, 23:59 Cairo time (UTC+2); editable. |
| U5 | No themes for Physical Therapy, Dentistry, Nursing, Arts. | Resolved: §4.6. |
| U6 | Business sheet numbers two themes "6". | Renumbered 1–8; noted on the theme record. |
| U7 | Business sheet quotes a motto «من الفكرة إلى الابتكار… ومن الابتكار إلى التأثير» that differs from the flyer tagline. | Flyer tagline is used site-wide; the motto appears only inside the Business faculty introduction where it was written. |
| U8 | Business themes are Arabic-only. | English translated; `needs_review = true`. |
| U9 | Flyer content is English-only. | Arabic translated (conference themes, tagline, about text); listed for review. |
| U10 | Arabic spellings of committee names are transliterations; English spelling of the Business Dean's name is unknown. | Editable in Admin → Content → Committee; Dean's English name left empty (shown in Arabic only). |
| U11 | Official logo only exists as a photo inside the flyer; the university website (iu.edu.eg) could not be reached from the build environment to collect brand files or colours. | A text wordmark is used until an admin uploads the official logo in Admin → Settings. No logo was redrawn or fabricated. Palette follows the brief (navy/blue). |
| U12 | Faculty naming: the brief says "Computers and Information Technology"; the university site uses "Computing & Information Technology". Arabic "الاسنان" vs the usual "طب الأسنان". | Brief's wording used; all names editable. |
| U13 | Project description length, and whether video/GitHub links are mandatory, are unspecified. | Default 250 words (same as abstract); links optional by default; both configurable. |
| U14 | Team size limits unspecified ("as many as needed"). | No limit by default (technical safety cap of 50); configurable min/max. |
| U15 | Pharmacy sheet has a cut-off word at the top edge. | Ignored (not part of the theme list). |
| U16 | The "second edition" wording appears in faculty sheets but not on the flyer. | Mentioned once in the About text; editable. |
| U17 | The university website lists "Faculty of Art and Design" and "Faculty of Computer and Information Technology"; the brief says "Faculty of Arts" and "Computers and Information Technology". | Brief's names kept; editable in the dashboard. Please confirm the official names. |
| U18 | "Provide a confirmation method": the forms collect no student e-mail address, so no confirmation e-mail can be sent. | On-screen confirmation with reference + tracking key, downloadable receipt, print, WhatsApp share of the reference, and the public tracking page. In student-account mode the submission is also linked to the student's e-mail account. An e-mail receipt would need an e-mail field and a mail provider. |
| U19 | Whether reviews should be blind (reviewers not seeing student names) is not specified. | Reviewers see team and member names but student IDs and phone numbers are masked; the masking of contact data is a permission (`See student IDs and WhatsApp numbers`). Full blind review would be an extension. |
| U20 | Official logo files were not supplied. | The site uses the logo images published on iu.edu.eg; ask the communications office for the official files and upload them in Settings so the site does not depend on the university web server. |

## 6. Derived design decisions

- **Theme selection in forms:** the published themes of the selected faculty (abstract) or faculties (joint project), at least one. Checked in the browser, the server action and PostgreSQL.
- **Joint project with a single faculty:** accepted, because the request asks for "at least one faculty". The final document speaks of two or more; the texts on the site invite several.
- **Exactly one leader, unique student IDs, 1 faculty (abstract) / ≥ 1 faculty (project)** are enforced in the browser, in the Next.js server action (zod), and again in PostgreSQL (`submit_abstract` / `submit_project` functions and constraints).
- **Reference numbers:** `IUSF27-A-XXXXXX` (abstracts) and `IUSF27-P-XXXXXX` (projects), random, unique.
- **Duplicate protection:** idempotency key per form session + content fingerprint; repeated sends return the original reference instead of creating a second record.
