-- =====================================================================
-- IUSF 2027 — Final faculty themes, dates and texts (16 December 2026)
--   • One day: 20 April 2027. Submissions close on 20 March 2027, 23:59:59 Cairo
--   • Final themes of all eight faculties (مؤتمر الطلاب.docx). Computers & IT,
--     Engineering and Pharmacy keep theirs, which are the same
--   • No more "themes will be published here" texts
-- Changes only values that are still the ones loaded by the seeder, so nothing
-- edited in the dashboard is overwritten, and running it again changes nothing.
-- In a new, empty database it does nothing: the seeder loads the same content.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Dates
-- ---------------------------------------------------------------------
update public.site_settings
   set start_date = '2027-04-20'
 where id = 1 and start_date = '2027-04-19' and end_date = '2027-04-20';
update public.site_settings
   set abstract_deadline = '2027-03-20 23:59:59+02'
 where id = 1 and abstract_deadline = '2027-02-01 23:59:59+02';

-- ---------------------------------------------------------------------
-- 2. Themes of the faculties that had none, or other ones
-- ---------------------------------------------------------------------
-- Must run before section 3: the old text of a faculty shows that its themes
-- were not loaded yet.
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, needs_review, review_note, source_ref)
select v.id::uuid, f.id, v.sort_order, v.title_en, v.title_ar, true, 'English translated from the Arabic original — please verify.', v.source_ref
  from (values
    ('a3000000-0000-4000-8000-000000000001', 'physical-therapy', 1,
     'Evidence-Based Practice in Physical Therapy and Rehabilitation',
     'الممارسة القائمة على الأدلة العلمية في العلاج الطبيعي وإعادة التأهيل',
     'مؤتمر الطلاب.docx — Physical Therapy list, item 1'),
    ('a3000000-0000-4000-8000-000000000002', 'physical-therapy', 2,
     'Recent Advances in Manual Therapy Techniques',
     'التطورات الحديثة في تقنيات العلاج اليدوي (Manual Therapy Techniques)',
     'مؤتمر الطلاب.docx — Physical Therapy list, item 2'),
    ('a3000000-0000-4000-8000-000000000003', 'physical-therapy', 3,
     'Sports Injuries: Modern Management and Rehabilitation Approaches and the Latest Clinical Guidelines',
     'الإصابات الرياضية أساليب الإدارة والتأهيل الحديثة وأحدث الإرشادات الإكلينيكية',
     'مؤتمر الطلاب.docx — Physical Therapy list, item 3'),
    ('a3000000-0000-4000-8000-000000000004', 'physical-therapy', 4,
     'Telerehabilitation and Artificial Intelligence in Physical Therapy: Modern Applications in Assessment and Treatment',
     'التأهيل عن بُعد والذكاء الاصطناعي في العلاج الطبيعي تطبيقات حديثة في التقييم والعلاج',
     'مؤتمر الطلاب.docx — Physical Therapy list, item 4'),
    ('a3000000-0000-4000-8000-000000000005', 'physical-therapy', 5,
     'Research Methodology and Searching Scientific Databases',
     'منهجية البحث العلمي والبحث في قواعد البيانات العلمية',
     'مؤتمر الطلاب.docx — Physical Therapy list, item 5'),
    ('a4000000-0000-4000-8000-000000000001', 'dentistry', 1,
     'Advanced Dental Biomaterials and Their Clinical Applications',
     'المواد الحيوية السنية المتقدمة وتطبيقاتها الاكلينيكية',
     'مؤتمر الطلاب.docx — Dentistry list, item 1'),
    ('a4000000-0000-4000-8000-000000000002', 'dentistry', 2,
     'Regenerative Dentistry and Tissue Engineering',
     'طب الأسنان التجديدي وهندسة الأنسجة',
     'مؤتمر الطلاب.docx — Dentistry list, item 2'),
    ('a4000000-0000-4000-8000-000000000003', 'dentistry', 3,
     'Digital Dentistry and Artificial Intelligence',
     'طب الأسنان الرقمي والذكاء الاصطناعي',
     'مؤتمر الطلاب.docx — Dentistry list, item 3'),
    ('a4000000-0000-4000-8000-000000000004', 'dentistry', 4,
     'Technology-Based Patient Care: Teledentistry and Robotics',
     'رعاية المرضى المعتمدة على التكنولوجيا: طب الأسنان عن بُعد والروبوتات',
     'مؤتمر الطلاب.docx — Dentistry list, item 4'),
    ('a4000000-0000-4000-8000-000000000005', 'dentistry', 5,
     'Special Care Dentistry and Modern Trends in Dental Practice',
     'رعاية الأسنان الخاصة والاتجاهات الحديثة في الممارسة السنية',
     'مؤتمر الطلاب.docx — Dentistry list, item 5'),
    ('a6000000-0000-4000-8000-000000000001', 'nursing', 1,
     'Innovation and Sustainability in Nursing Education',
     'الابتكار والاستدامة في التعليم التمريضي',
     'مؤتمر الطلاب.docx — Nursing list, item 1'),
    ('a6000000-0000-4000-8000-000000000002', 'nursing', 2,
     'Innovation in Nursing Practice and Healthcare Quality',
     'الابتكار في الممارسة التمريضية وجودة الرعاية الصحية',
     'مؤتمر الطلاب.docx — Nursing list, item 2'),
    ('a6000000-0000-4000-8000-000000000003', 'nursing', 3,
     'Scientific Research, Innovation and Entrepreneurship in Nursing',
     'البحث العلمي والابتكار وريادة الأعمال في التمريض',
     'مؤتمر الطلاب.docx — Nursing list, item 3'),
    ('a6000000-0000-4000-8000-000000000004', 'nursing', 4,
     'Nursing Leadership and Management and Institutional Sustainability',
     'القيادة والإدارة التمريضية والاستدامة المؤسسية',
     'مؤتمر الطلاب.docx — Nursing list, item 4'),
    ('a8000000-0000-4000-8000-000000000001', 'arts', 1,
     'Design and Innovation in Products, Furniture and Interior Spaces',
     'التصميم والابتكار في المنتجات والأثاث والفراغات الداخلية',
     'مؤتمر الطلاب.docx — Arts and Design list, item 1'),
    ('a8000000-0000-4000-8000-000000000002', 'arts', 2,
     'Visual Arts, Communication, Advertising and Graphic Design',
     'الفنون البصرية والاتصال والإعلان والتصميم الجرافيكي',
     'مؤتمر الطلاب.docx — Arts and Design list, item 2'),
    ('a8000000-0000-4000-8000-000000000003', 'arts', 3,
     'Digital Design, Interactive Media and Artificial Intelligence in Creativity',
     'التصميم الرقمي والوسائط التفاعلية والذكاء الاصطناعي في الإبداع',
     'مؤتمر الطلاب.docx — Arts and Design list, item 3'),
    ('a8000000-0000-4000-8000-000000000004', 'arts', 4,
     'Clothing, Fashion, Sustainable Materials and Responsible Design',
     'الأزياء والموضة والمواد المستدامة والتصميم المسؤول',
     'مؤتمر الطلاب.docx — Arts and Design list, item 4'),
    ('a8000000-0000-4000-8000-000000000005', 'arts', 5,
     'Photography, Cinema, Television and Visual Storytelling',
     'التصوير والسينما والتلفزيون والسرد البصري',
     'مؤتمر الطلاب.docx — Arts and Design list, item 5'),
    ('a8000000-0000-4000-8000-000000000006', 'arts', 6,
     'Design for Sustainability and Improving Quality of Life',
     'التصميم من أجل الاستدامة وتحسين جودة الحياة',
     'مؤتمر الطلاب.docx — Arts and Design list, item 6')
  ) as v (id, faculty, sort_order, title_en, title_ar, source_ref)
  join public.faculties f on f.slug = v.faculty
 where f.intro_en = 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.'
on conflict (id) do nothing;

-- Business themes 6, 7, 8 are not in the final document: hidden, not deleted.
update public.themes t
   set is_published = false,
       review_note = 'Not in the final themes document (16 December 2026), so hidden from the website and the forms.'
  from public.faculties f
 where f.id = t.faculty_id and f.slug = 'business-economics'
   and f.intro_en = 'Eight applied themes, from AI-driven business decisions and digital finance to green projects, supply chains, international digital trade and social impact.'
   and t.id in ('a7000000-0000-4000-8000-000000000006', 'a7000000-0000-4000-8000-000000000007', 'a7000000-0000-4000-8000-000000000008');

-- ---------------------------------------------------------------------
-- 3. Introductions of the faculties
-- ---------------------------------------------------------------------
update public.faculties set intro_en = 'Five themes covering evidence-based practice, manual therapy, sports injuries, telerehabilitation and artificial intelligence, and scientific research methods.'
 where slug = 'physical-therapy' and intro_en = 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.';
update public.faculties set intro_ar = 'خمسة محاور تشمل الممارسة القائمة على الأدلة، والعلاج اليدوي، والإصابات الرياضية، والتأهيل عن بُعد والذكاء الاصطناعي، ومنهجية البحث العلمي.'
 where slug = 'physical-therapy' and intro_ar = 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.';
update public.faculties set description_en = 'The Faculty of Physical Therapy proposes five research and applied research themes for IUSF 2027, from evidence-based practice and manual therapy to sports rehabilitation, telerehabilitation and research methodology.'
 where slug = 'physical-therapy' and description_en = 'The Faculty of Physical Therapy takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.';
update public.faculties set description_ar = 'تقترح كلية العلاج الطبيعي خمسة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تمتد من الممارسة القائمة على الأدلة والعلاج اليدوي إلى تأهيل الإصابات الرياضية والتأهيل عن بُعد ومنهجية البحث العلمي.'
 where slug = 'physical-therapy' and description_ar = 'تشارك كلية العلاج الطبيعي في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.';
update public.faculties set intro_en = 'Five themes on advanced biomaterials, regenerative dentistry, digital dentistry and artificial intelligence, teledentistry and robotics, and special care dentistry.'
 where slug = 'dentistry' and intro_en = 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.';
update public.faculties set intro_ar = 'خمسة محاور حول المواد الحيوية المتقدمة، وطب الأسنان التجديدي، وطب الأسنان الرقمي والذكاء الاصطناعي، وطب الأسنان عن بُعد والروبوتات، ورعاية الأسنان الخاصة.'
 where slug = 'dentistry' and intro_ar = 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.';
update public.faculties set description_en = 'The Faculty of Dentistry proposes five research and applied research themes for IUSF 2027, covering dental materials, regeneration, digital and technology-based care, and modern trends in dental practice.'
 where slug = 'dentistry' and description_en = 'The Faculty of Dentistry takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.';
update public.faculties set description_ar = 'تقترح كلية طب الأسنان خمسة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تشمل المواد السنية، والطب التجديدي، والرعاية الرقمية المعتمدة على التكنولوجيا، والاتجاهات الحديثة في الممارسة السنية.'
 where slug = 'dentistry' and description_ar = 'تشارك كلية طب الأسنان في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.';
update public.faculties set intro_en = 'Four themes on nursing education, nursing practice and healthcare quality, research and entrepreneurship, and leadership and institutional sustainability.'
 where slug = 'nursing' and intro_en = 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.';
update public.faculties set intro_ar = 'أربعة محاور حول التعليم التمريضي، والممارسة التمريضية وجودة الرعاية الصحية، والبحث العلمي وريادة الأعمال، والقيادة والاستدامة المؤسسية.'
 where slug = 'nursing' and intro_ar = 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.';
update public.faculties set description_en = 'The Faculty of Nursing proposes four research and applied research themes for IUSF 2027, linking innovation and sustainability to nursing education, practice, research and management.'
 where slug = 'nursing' and description_en = 'The Faculty of Nursing takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.';
update public.faculties set description_ar = 'تقترح كلية التمريض أربعة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تربط الابتكار والاستدامة بالتعليم والممارسة والبحث والإدارة في مجال التمريض.'
 where slug = 'nursing' and description_ar = 'تشارك كلية التمريض في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.';
update public.faculties set intro_en = 'Five applied themes, from AI-driven business decisions and digital finance to green projects, digital marketing and supply chains.'
 where slug = 'business-economics' and intro_en = 'Eight applied themes, from AI-driven business decisions and digital finance to green projects, supply chains, international digital trade and social impact.';
update public.faculties set intro_ar = 'خمسة محاور تطبيقية، من القرارات الذكية المدعومة بالذكاء الاصطناعي والحلول المالية الرقمية إلى المشروعات الخضراء والتسويق الرقمي وسلاسل الإمداد.'
 where slug = 'business-economics' and intro_ar = 'ثمانية محاور تطبيقية، من القرارات الذكية المدعومة بالذكاء الاصطناعي والحلول المالية الرقمية إلى المشروعات الخضراء وسلاسل الإمداد والتجارة الرقمية الدولية والأثر الاجتماعي.';
update public.faculties set intro_en = 'Six themes across product and interior design, visual arts and advertising, digital and interactive media, fashion, film and photography, and design for sustainability.'
 where slug = 'arts' and intro_en = 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.';
update public.faculties set intro_ar = 'ستة محاور تشمل تصميم المنتجات والفراغات الداخلية، والفنون البصرية والإعلان، والوسائط الرقمية والتفاعلية، والأزياء، والتصوير والسينما، والتصميم من أجل الاستدامة.'
 where slug = 'arts' and intro_ar = 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.';
update public.faculties set description_en = 'The Faculty of Arts proposes six research and applied research themes for IUSF 2027, from furniture, graphic design and digital media to fashion, visual storytelling and design that improves quality of life.'
 where slug = 'arts' and description_en = 'The Faculty of Arts takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.';
update public.faculties set description_ar = 'تقترح كلية الفنون ستة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تمتد من تصميم الأثاث والجرافيك والوسائط الرقمية إلى الأزياء والسرد البصري والتصميم الذي يحسّن جودة الحياة.'
 where slug = 'arts' and description_ar = 'تشارك كلية الفنون في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.';

-- ---------------------------------------------------------------------
-- 4. Website texts
-- ---------------------------------------------------------------------
update public.content_blocks set value_en = $t$IUSF 2027 is Innovation University's student forum for the {academic_year} academic year, and the second edition of its student scientific conference. It gives students a stage for work that begins as an idea and ends as something others can test, use or build on.

The forum is organised around four conference themes, from green entrepreneurship to inclusive innovation. Each of the eight faculties has its own research and applied research themes, and every submission is made under the themes of the faculties taking part.

There are two ways to take part: submit a research abstract of up to {abstract_word_limit} words under one faculty, or submit a Joint Collaborative Project with a video demonstration and a GitHub repository. A joint project brings together students from more than one faculty to work on a shared challenge.$t$
 where key = 'home.about_body' and value_en = $t$IUSF 2027 is Innovation University's student forum for the {academic_year} academic year, and the second edition of its student scientific conference. It gives students a stage for work that begins as an idea and ends as something others can test, use or build on.

The forum is organised around four conference themes, from green entrepreneurship to inclusive innovation. Each participating faculty also proposes research and applied research themes of its own, so a team can work within one discipline or across several.

There are two ways to take part: submit a research abstract of up to {abstract_word_limit} words, or submit a project with a video demonstration and a GitHub repository. A project can bring together students and faculties from across the university.$t$;

update public.content_blocks set value_ar = $t$منتدى IUSF 2027 هو الملتقى الطلابي لجامعة الابتكار للعام الأكاديمي {academic_year}، والدورة الثانية من مؤتمرها العلمي الطلابي. يمنح الطلاب منصة لعرض أعمال تبدأ بفكرة وتنتهي بشيء يمكن للآخرين اختباره أو استخدامه أو البناء عليه.

يقوم المنتدى على أربعة محاور رئيسية، من ريادة الأعمال الخضراء إلى الابتكار الشامل. ولكل كلية من الكليات الثماني محاورها البحثية والتطبيقية الخاصة، وتُقدَّم كل مشاركة ضمن محاور الكليات المشاركة فيها.

وللمشاركة طريقان: تقديم ملخص بحثي لا يتجاوز {abstract_word_limit} كلمة ضمن كلية واحدة، أو تقديم مشروع تعاوني مشترك مع فيديو توضيحي ومستودع على GitHub. ويجمع المشروع المشترك طلاباً من أكثر من كلية للعمل على تحدٍّ واحد.$t$
 where key = 'home.about_body' and value_ar = $t$منتدى IUSF 2027 هو الملتقى الطلابي لجامعة الابتكار للعام الأكاديمي {academic_year}، والدورة الثانية من مؤتمرها العلمي الطلابي. يمنح الطلاب منصة لعرض أعمال تبدأ بفكرة وتنتهي بشيء يمكن للآخرين اختباره أو استخدامه أو البناء عليه.

يقوم المنتدى على أربعة محاور رئيسية، من ريادة الأعمال الخضراء إلى الابتكار الشامل. كما تقترح كل كلية مشاركة محاورها البحثية والتطبيقية الخاصة، بحيث يستطيع كل فريق العمل داخل تخصص واحد أو عبر عدة تخصصات.

وللمشاركة طريقان: تقديم ملخص بحثي لا يتجاوز {abstract_word_limit} كلمة، أو تقديم مشروع مع فيديو توضيحي ومستودع على GitHub. ويمكن للمشروع الواحد أن يجمع طلاباً وكليات من أنحاء الجامعة.$t$;

update public.content_blocks set value_en = 'Choose the track that fits your work. Submit an abstract to present research, a case study or a review from one faculty. Choose the Joint Collaborative Project to show something a team from several faculties has built together, with a video demonstration and a link to its GitHub repository.'
 where key = 'home.submission_intro' and value_en = 'Choose the track that fits your work. Submit an abstract to present research, a case study or a review. Submit a project to show something your team has built, with a video demonstration and a link to its GitHub repository.';

update public.content_blocks set value_ar = 'اختر المسار المناسب لعملك. قدّم ملخصاً بحثياً لعرض بحث أو دراسة حالة أو مراجعة علمية من كلية واحدة، أو اختر المشروع التعاوني المشترك لعرض ما أنجزه فريق يضم أكثر من كلية، مع فيديو توضيحي ورابط مستودعه على GitHub.'
 where key = 'home.submission_intro' and value_ar = 'اختر المسار المناسب لعملك. قدّم ملخصاً بحثياً لعرض بحث أو دراسة حالة أو مراجعة علمية، أو قدّم مشروعاً لعرض ما أنجزه فريقك مع فيديو توضيحي ورابط مستودعه على GitHub.';

update public.content_blocks set value_en = $t$- Abstracts are limited to {abstract_word_limit} words and should present original research, a case study, an innovative project or a thoughtful review relevant to the chosen themes.
- An abstract belongs to exactly one faculty. The Joint Collaborative Project is for teams that bring several faculties together.
- Choose one or more research themes of the faculty or faculties you select.
- Register every team member with their student ID and full name, and mark exactly one team leader.
- Give your supervisor's name and a WhatsApp number the organising committee can use to reach the team.
- Submissions are made electronically through the two forms on this website. Keep the reference number you receive.$t$
 where key = 'submission.guidelines' and value_en = $t$- Abstracts are limited to {abstract_word_limit} words and should present original research, a case study, an innovative project or a thoughtful review relevant to the conference themes.
- An abstract belongs to exactly one faculty. A project can involve one or more faculties.
- Choose one research theme: one of your faculty's themes or one of the four conference themes.
- Register every team member with their student ID and full name, and mark exactly one team leader.
- Give your supervisor's name and a WhatsApp number the organising committee can use to reach the team.
- Submissions are made electronically through the two forms on this website. Keep the reference number you receive.$t$;

update public.content_blocks set value_ar = $t$- لا يتجاوز الملخص {abstract_word_limit} كلمة، ويعرض بحثاً أصيلاً أو دراسة حالة أو مشروعاً مبتكراً أو مراجعة علمية ذات صلة بالمحاور المختارة.
- يتبع الملخص كلية واحدة فقط، أما المشروع التعاوني المشترك فهو للفرق التي تجمع أكثر من كلية.
- اختر محوراً بحثياً واحداً أو أكثر من محاور الكلية أو الكليات التي تحددها.
- سجّل جميع أعضاء الفريق بالرقم الجامعي والاسم الكامل، وحدد قائداً واحداً للفريق.
- أدخل اسم المشرف ورقم واتساب يمكن للجنة المنظمة التواصل مع الفريق من خلاله.
- يتم التقديم إلكترونياً من خلال النموذجين المتاحين على هذا الموقع. احتفظ برقم المرجع الذي يظهر لك بعد التقديم.$t$
 where key = 'submission.guidelines' and value_ar = $t$- لا يتجاوز الملخص {abstract_word_limit} كلمة، ويعرض بحثاً أصيلاً أو دراسة حالة أو مشروعاً مبتكراً أو مراجعة علمية ذات صلة بمحاور المؤتمر.
- يتبع الملخص كلية واحدة فقط، بينما يمكن أن يشارك في المشروع كلية واحدة أو أكثر.
- اختر محوراً بحثياً واحداً: أحد محاور كليتك أو أحد محاور المؤتمر الأربعة.
- سجّل جميع أعضاء الفريق بالرقم الجامعي والاسم الكامل، وحدد قائداً واحداً للفريق.
- أدخل اسم المشرف ورقم واتساب يمكن للجنة المنظمة التواصل مع الفريق من خلاله.
- يتم التقديم إلكترونياً من خلال النموذجين المتاحين على هذا الموقع. احتفظ برقم المرجع الذي يظهر لك بعد التقديم.$t$;

update public.content_blocks set value_en = 'For collaborative projects that bring several faculties together. Select every participating faculty, then choose from their themes. Fields marked with an asterisk are required.'
 where key = 'form.project_intro' and value_en = 'Projects can involve several faculties. Fields marked with an asterisk are required.';

update public.content_blocks set value_ar = 'للمشروعات التعاونية التي تجمع أكثر من كلية. حدد كل الكليات المشاركة، ثم اختر من محاورها. الحقول المميزة بعلامة النجمة مطلوبة.'
 where key = 'form.project_intro' and value_ar = 'يمكن أن يشارك في المشروع أكثر من كلية. الحقول المميزة بعلامة النجمة مطلوبة.';

-- The message for faculties without themes is gone: every faculty has its themes.
delete from public.content_blocks where key = 'faculty.no_themes';
