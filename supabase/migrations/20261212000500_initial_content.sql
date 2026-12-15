-- =====================================================================
-- IUSF 2027 — Initial content extracted from proj.docx
-- Idempotent: fixed UUIDs + ON CONFLICT DO NOTHING, so re-running never
-- overwrites edits made later in the admin dashboard.
-- See docs/REQUIREMENTS_SPEC.md for provenance and review flags.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Conference settings (flyer, page 1)
-- ---------------------------------------------------------------------
insert into public.site_settings (
  id, short_name, conference_name_en, conference_name_ar, tagline_en, tagline_ar,
  university_name_en, university_name_ar, university_url, academic_year,
  start_date, end_date, abstract_deadline, project_deadline, submissions_open,
  abstract_word_limit, project_word_limit, min_team_members, max_team_members,
  require_video_url, require_github_url
) values (
  1, 'IUSF 2027',
  'Innovation University Student Forum',
  'منتدى جامعة الابتكار الطلابي',
  'Connecting Ideas to Inspire Innovation and Drive Sustainability.',
  'نربط الأفكار لنُلهم الابتكار ونقود الاستدامة.',
  'Innovation University', 'جامعة الابتكار', 'https://iu.edu.eg', '2026/2027',
  date '2027-04-19', date '2027-04-20',
  timestamptz '2027-02-01 23:59:59+02', null, true,
  250, 250, 1, null,
  false, false
) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Faculties (Arabic brief, page 1)
-- ---------------------------------------------------------------------
insert into public.faculties
  (id, slug, name_en, name_ar, short_name_en, short_name_ar, icon, sort_order,
   intro_en, intro_ar, description_en, description_ar, participation_en, participation_ar,
   dean_name_en, dean_name_ar)
values
('f0000000-0000-4000-8000-000000000001', 'computers-it',
 'Faculty of Computers and Information Technology', 'كلية الحاسبات وتكنولوجيا المعلومات',
 'Computers & IT', 'الحاسبات والمعلومات', 'cpu', 1,
 'Six themes spanning artificial intelligence and data science, software and digital transformation, cybersecurity and cloud, IoT and robotics, health computing, and technology entrepreneurship.',
 'ستة محاور تشمل الذكاء الاصطناعي وعلوم البيانات، والبرمجيات والتحول الرقمي، والأمن السيبراني والحوسبة السحابية، وإنترنت الأشياء والروبوتات، والحوسبة الصحية، وريادة الأعمال التكنولوجية.',
 'The Faculty of Computers and Information Technology proposes six research and applied research themes for IUSF 2027. Each theme groups the specific areas a team can build on — from intelligent decision-making to interdisciplinary technology ventures.',
 'تقترح كلية الحاسبات وتكنولوجيا المعلومات ستة محاور بحثية وتطبيقية لمنتدى IUSF 2027، يضم كل محور المجالات المحددة التي يمكن للفرق البناء عليها، من اتخاذ القرارات الذكية إلى المشروعات التكنولوجية متعددة التخصصات.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000002', 'engineering',
 'Faculty of Engineering', 'كلية الهندسة',
 'Engineering', 'الهندسة', 'cog', 2,
 'Five themes on smart and sustainable cities, renewable energy and efficiency, AI for people and the environment, the circular economy, and climate resilience.',
 'خمسة محاور حول المدن الذكية والمستدامة، والطاقة المتجددة وكفاءة الطاقة، والذكاء الاصطناعي في خدمة الإنسان والبيئة، والاقتصاد الدائري، والمرونة في مواجهة التغير المناخي.',
 'The Faculty of Engineering proposes five research and applied research themes for IUSF 2027, each centred on sustainability — in cities, energy, industry and the response to climate risk.',
 'تقترح كلية الهندسة خمسة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تتمحور جميعها حول الاستدامة في المدن والطاقة والصناعة ومواجهة المخاطر المناخية.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000003', 'physical-therapy',
 'Faculty of Physical Therapy', 'كلية العلاج الطبيعي',
 'Physical Therapy', 'العلاج الطبيعي', 'activity', 3,
 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.',
 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.',
 'The Faculty of Physical Therapy takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.',
 'تشارك كلية العلاج الطبيعي في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000004', 'dentistry',
 'Faculty of Dentistry', 'كلية طب الأسنان',
 'Dentistry', 'طب الأسنان', 'tooth', 4,
 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.',
 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.',
 'The Faculty of Dentistry takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.',
 'تشارك كلية طب الأسنان في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000005', 'pharmacy',
 'Faculty of Pharmacy', 'كلية الصيدلة',
 'Pharmacy', 'الصيدلة', 'pill', 5,
 'Four themes, from herbal formulations and human physiology to sustainable chemistry and AI-driven green pharmacy.',
 'أربعة محاور تمتد من المستحضرات العشبية وفسيولوجيا جسم الإنسان إلى الكيمياء المستدامة والصيدلة الذكية الخضراء.',
 'The Faculty of Pharmacy proposes four research and applied research themes for IUSF 2027, moving from natural products and the human body to chemistry and smart, sustainable pharmacy.',
 'تقترح كلية الصيدلة أربعة محاور بحثية وتطبيقية لمنتدى IUSF 2027، تنتقل من المنتجات الطبيعية وجسم الإنسان إلى الكيمياء والصيدلة الذكية المستدامة.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000006', 'nursing',
 'Faculty of Nursing', 'كلية التمريض',
 'Nursing', 'التمريض', 'heart-pulse', 6,
 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.',
 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.',
 'The Faculty of Nursing takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.',
 'تشارك كلية التمريض في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.',
 '', '', null, null),

('f0000000-0000-4000-8000-000000000007', 'business-economics',
 'Faculty of Business Administration and Economics', 'كلية إدارة الأعمال والاقتصاد',
 'Business & Economics', 'الأعمال والاقتصاد', 'briefcase', 7,
 'Eight applied themes, from AI-driven business decisions and digital finance to green projects, supply chains, international digital trade and social impact.',
 'ثمانية محاور تطبيقية، من القرارات الذكية المدعومة بالذكاء الاصطناعي والحلول المالية الرقمية إلى المشروعات الخضراء وسلاسل الإمداد والتجارة الرقمية الدولية والأثر الاجتماعي.',
 $en$Guided by the conference motto "From idea to innovation… and from innovation to impact", the Faculty of Business Administration and Economics seeks to turn students' knowledge and ideas into innovative, implementable solutions and projects that respond to economic, managerial and technological challenges and add value for businesses, society and the labour market.

Within this framework, the Faculty proposes the following themes to encourage students to research, design and experiment, and to develop prototypes and practical initiatives with measurable impact.$en$,
 $ar$انطلاقاً من شعار المؤتمر «من الفكرة إلى الابتكار... ومن الابتكار إلى التأثير»، تسعى كلية إدارة الأعمال والاقتصاد إلى تحويل المعارف والأفكار الطلابية إلى حلول ومشروعات ابتكارية قابلة للتطبيق، تستجيب للتحديات الاقتصادية والإدارية والتكنولوجية، وتقدم قيمة مضافة لمؤسسات الأعمال والمجتمع وسوق العمل.

وفي هذا الإطار، تقترح الكلية المحاور التالية لتشجيع الطلاب على البحث والتصميم والتجريب وتطوير نماذج أولية ومبادرات عملية ذات أثر قابل للقياس.$ar$,
 $en$The Faculty encourages students to submit contributions that go beyond a theoretical treatment of their topic — through applied research, prototype design, digital applications and tools, business models and feasibility studies, and pilot initiatives and projects.

Contributions will be evaluated on the clarity of the problem or need addressed, the originality of the idea, the degree of innovation, feasibility, the efficiency of the proposed solution, the expected economic or social value, and the potential to develop and scale the project. The Faculty also encourages multidisciplinary student teams working with other faculties to develop integrated solutions to shared challenges.$en$,
 $ar$تُشجع الكلية الطلاب على تقديم مشاركات تتجاوز المعالجة النظرية للموضوعات، من خلال أبحاث تطبيقية، وتصميم نماذج أولية، وتطوير تطبيقات وأدوات رقمية، وإعداد نماذج أعمال ودراسات جدوى، وتنفيذ مبادرات ومشروعات تجريبية.

ويُراعى في تقييم المشاركات وضوح المشكلة أو الاحتياج المستهدف، وأصالة الفكرة، ودرجة الابتكار، وإمكانية التطبيق، وكفاءة الحل المقترح، والقيمة الاقتصادية أو المجتمعية المتوقعة، ومدى إمكانية تطوير المشروع وتوسيع نطاق الاستفادة منه. كما تُشجع الفرق الطلابية متعددة التخصصات بالتعاون مع الكليات الأخرى لتطوير حلول متكاملة للتحديات المشتركة.$ar$,
 null, 'أ.د/ نيفين طريح'),

('f0000000-0000-4000-8000-000000000008', 'arts',
 'Faculty of Arts', 'كلية الفنون',
 'Arts', 'الفنون', 'palette', 8,
 'Research themes for this faculty will be published here. Students can already submit under any of the four conference themes.',
 'ستُنشر المحاور البحثية لهذه الكلية هنا. ويمكن للطلاب التقديم الآن ضمن أيٍّ من محاور المؤتمر الأربعة.',
 'The Faculty of Arts takes part in IUSF 2027. Its proposed research and applied research themes will be listed on this page as soon as they are published.',
 'تشارك كلية الفنون في منتدى IUSF 2027، وستُدرج محاورها البحثية والتطبيقية المقترحة في هذه الصفحة فور نشرها.',
 '', '', null, null)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Conference-wide themes (flyer "CONFERENCE THEMES" 01–04)
-- ---------------------------------------------------------------------
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, needs_review, review_note, source_ref) values
('c0000000-0000-4000-8000-000000000001', null, 1, 'Green Entrepreneurship & Student Startups', 'ريادة الأعمال الخضراء والشركات الطلابية الناشئة', true, 'Arabic translation of the English flyer text — please verify.', 'proj.docx p.1 — conference flyer, theme 01'),
('c0000000-0000-4000-8000-000000000002', null, 2, 'Emerging Technologies for Sustainable Transformation', 'التقنيات الناشئة من أجل التحول المستدام', true, 'Arabic translation of the English flyer text — please verify.', 'proj.docx p.1 — conference flyer, theme 02'),
('c0000000-0000-4000-8000-000000000003', null, 3, 'Teamwork for Change', 'العمل الجماعي من أجل التغيير', true, 'Arabic translation of the English flyer text — please verify.', 'proj.docx p.1 — conference flyer, theme 03'),
('c0000000-0000-4000-8000-000000000004', null, 4, 'Inclusive Innovation & Social Sustainability', 'الابتكار الشامل والاستدامة الاجتماعية', true, 'Arabic translation of the English flyer text — please verify.', 'proj.docx p.1 — conference flyer, theme 04')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Computers and Information Technology (image 5 — bilingual table)
-- ---------------------------------------------------------------------
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, areas_en, areas_ar, source_ref) values
('a1000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 1,
 'From Data to Intelligence: AI, Machine Learning, Data Science, and Intelligent Decision-Making',
 'من البيانات إلى الذكاء: الذكاء الاصطناعي وتعلّم الآلة وعلوم البيانات واتخاذ القرارات الذكية',
 array['Artificial intelligence', 'Machine learning', 'Data science', 'Intelligent decision-making'],
 array['الذكاء الاصطناعي', 'تعلّم الآلة', 'علوم البيانات', 'اتخاذ القرارات الذكية'],
 'proj.docx image 5 — CS&IT table, row 1'),
('a1000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000001', 2,
 'Building the Digital Future: Software Engineering, Smart Applications, and Digital Transformation',
 'بناء المستقبل الرقمي: هندسة البرمجيات والتطبيقات الذكية والتحول الرقمي',
 array['Software engineering', 'Smart applications', 'Digital transformation'],
 array['هندسة البرمجيات', 'التطبيقات الذكية', 'التحول الرقمي'],
 'proj.docx image 5 — CS&IT table, row 2'),
('a1000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000001', 3,
 'Securing the Connected World: Cybersecurity, Networks, Cloud Computing, and Data Privacy',
 'تأمين العالم المتصل: الأمن السيبراني والشبكات والحوسبة السحابية وخصوصية البيانات',
 array['Cybersecurity', 'Networks', 'Cloud computing', 'Data privacy'],
 array['الأمن السيبراني', 'الشبكات', 'الحوسبة السحابية', 'خصوصية البيانات'],
 'proj.docx image 5 — CS&IT table, row 3'),
('a1000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000001', 4,
 'Beyond Technology: IoT, Robotics, Smart Systems, and Sustainable Solutions',
 'ما وراء التكنولوجيا: إنترنت الأشياء والروبوتات والأنظمة الذكية والحلول المستدامة',
 array['Internet of Things (IoT)', 'Robotics', 'Smart systems', 'Sustainable solutions'],
 array['إنترنت الأشياء', 'الروبوتات', 'الأنظمة الذكية', 'الحلول المستدامة'],
 'proj.docx image 5 — CS&IT table, row 4'),
('a1000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000001', 5,
 'Computing for Health and Life Sciences: Digital Healthcare, Bioinformatics, and Intelligent Medical Technologies',
 'الحوسبة من أجل الصحة وعلوم الحياة: الرعاية الصحية الرقمية والمعلوماتية الحيوية والتقنيات الطبية الذكية',
 array['Digital healthcare', 'Bioinformatics', 'Intelligent medical technologies'],
 array['الرعاية الصحية الرقمية', 'المعلوماتية الحيوية', 'التقنيات الطبية الذكية'],
 'proj.docx image 5 — CS&IT table, row 5'),
('a1000000-0000-4000-8000-000000000006', 'f0000000-0000-4000-8000-000000000001', 6,
 'From Innovation to Impact: Technology Entrepreneurship and Interdisciplinary Solutions',
 'من الابتكار إلى التأثير: ريادة الأعمال التكنولوجية والحلول متعددة التخصصات',
 array['Technology entrepreneurship', 'Interdisciplinary solutions'],
 array['ريادة الأعمال التكنولوجية', 'الحلول متعددة التخصصات'],
 'proj.docx image 5 — CS&IT table, row 6')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Engineering (image 4 — bilingual table; titles only in the source)
-- ---------------------------------------------------------------------
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, source_ref) values
('a2000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 1,
 'Smart and Sustainable Cities', 'المدن الذكية والمستدامة', 'proj.docx image 4 — Engineering table, row 1'),
('a2000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 2,
 'New and Renewable Energy & Energy Efficiency', 'الطاقة الجديدة والمتجددة وكفاءة الطاقة', 'proj.docx image 4 — Engineering table, row 2'),
('a2000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000002', 3,
 'Artificial Intelligence and Digital Transformation for Man & Environment', 'الذكاء الاصطناعي والتحول الرقمي في خدمة الإنسان والبيئة', 'proj.docx image 4 — Engineering table, row 3'),
('a2000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000002', 4,
 'Circular Economy and Sustainable Industry', 'الاقتصاد الدائري والصناعة المستدامة', 'proj.docx image 4 — Engineering table, row 4'),
('a2000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000002', 5,
 'Disaster Risk Reduction and Climate Resilience', 'الحد من المخاطر والمرونة في مواجهة التغير المناخي', 'proj.docx image 4 — Engineering table, row 5')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Pharmacy (image 6 — bilingual list)
-- ---------------------------------------------------------------------
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, source_ref) values
('a5000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', 1,
 'From Nature''s Treasures to Innovative Herbal Formulations', 'من كنوز الطبيعة إلى ابتكارات المستحضرات العشبية', 'proj.docx image 6 — Pharmacy list, item 1'),
('a5000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000005', 2,
 'Unveiling the Human Body: From Physiology to Disease Mechanisms', 'أسرار جسم الإنسان: من الفسيولوجيا إلى آليات المرض', 'proj.docx image 6 — Pharmacy list, item 2'),
('a5000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000005', 3,
 'Chemistry Makes a Difference: From Fundamentals to Sustainable Applications', 'الكيمياء تصنع الفرق: من الأسس العلمية إلى التطبيقات المستدامة', 'proj.docx image 6 — Pharmacy list, item 3'),
('a5000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000005', 4,
 'Smart Pharmacy for a Sustainable Future: AI and Green Innovation', 'الصيدلة الذكية لمستقبل مستدام: الذكاء الاصطناعي والابتكار الأخضر', 'proj.docx image 6 — Pharmacy list, item 4')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Business Administration and Economics (images 3 + 2 — Arabic memo)
-- English versions translated by the development team (needs_review).
-- ---------------------------------------------------------------------
insert into public.themes (id, faculty_id, sort_order, title_en, title_ar, description_en, description_ar, needs_review, review_note, source_ref) values
('a7000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000007', 1,
 'Turning Business Data into Smart Decisions with Artificial Intelligence',
 'تحويل بيانات الأعمال إلى قرارات ذكية باستخدام الذكاء الاصطناعي',
 'Developing applied solutions and models that use artificial intelligence and data analysis to anticipate problems, improve managerial and financial decisions, raise organisational efficiency, and design smart services and products that meet customer needs.',
 'تطوير حلول ونماذج تطبيقية تستخدم الذكاء الاصطناعي وتحليل البيانات للتنبؤ بالمشكلات، وتحسين القرارات الإدارية والمالية، ورفع كفاءة المؤسسات، وتصميم خدمات ومنتجات ذكية تلبي احتياجات العملاء.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 3 — Business memo, theme 1'),
('a7000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000007', 2,
 'Innovating Digital Financial Solutions to Promote Financial Inclusion and Ease Access to Banking',
 'ابتكار حلول مالية رقمية لتعزيز الشمول المالي وتيسير الخدمات المصرفية',
 'Designing innovative ideas and applications that make financial services easier to reach, and developing electronic payment methods, digital financing services, and banking solutions for young people, small enterprises and groups that benefit least from financial services.',
 'تصميم أفكار وتطبيقات مبتكرة لتسهيل الوصول إلى الخدمات المالية، وتطوير وسائل الدفع الإلكتروني، وخدمات التمويل الرقمي، والحلول المصرفية الموجهة للشباب والمشروعات الصغيرة والفئات الأقل استفادة من الخدمات المالية.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 3 — Business memo, theme 2'),
('a7000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000007', 3,
 'Designing Green Projects that Turn Wasted Resources into Sustainable Economic Opportunities',
 'تصميم مشروعات خضراء لتحويل الموارد المهدرة إلى فرص اقتصادية مستدامة',
 'Developing practical projects and solutions based on renewable energy, recycling and the reuse of resources that reduce waste and pollution, and creating business models that generate an economic return while supporting environmental sustainability.',
 'تطوير مشروعات وحلول عملية تعتمد على الطاقة المتجددة، وإعادة التدوير، وإعادة استخدام الموارد، وتقليل الفاقد والتلوث، وابتكار نماذج أعمال تحقق عائداً اقتصادياً وتدعم الاستدامة البيئية.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 3 — Business memo, theme 3'),
('a7000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000007', 4,
 'Reinventing the Consumer Experience and Developing Marketing Solutions for Digital Markets',
 'إعادة ابتكار تجربة المستهلك وتطوير حلول تسويقية للأسواق الرقمية',
 'Designing innovative digital marketing campaigns, developing e-commerce ideas, using customer data analysis to understand behaviour, improving the purchasing experience, and finding new ways to reach markets and build brands.',
 'تصميم حملات تسويقية رقمية مبتكرة، وتطوير أفكار للتجارة الإلكترونية، واستخدام تحليل بيانات العملاء لفهم سلوكهم، وتحسين تجربة الشراء، وتطوير طرق جديدة للوصول إلى الأسواق وبناء العلامات التجارية.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 3 — Business memo, theme 4'),
('a7000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000007', 5,
 'Developing Smart Solutions to Cut Operating Costs and Improve Supply Chains',
 'تطوير حلول ذكية لخفض تكاليف العمليات وتحسين سلاسل الإمداد',
 'Creating tools and models that improve inventory, procurement, transport and distribution management and demand forecasting, reduce waste and costs, and offer practical responses to supply-chain disruption that raise operational efficiency.',
 'ابتكار أدوات ونماذج تساعد على تحسين إدارة المخزون والمشتريات والنقل والتوزيع، والتنبؤ بالطلب، وتقليل الهدر والتكاليف، وتطوير حلول عملية لمواجهة اضطرابات سلاسل الإمداد وتحسين كفاءة التشغيل.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 3 — Business memo, theme 5'),
('a7000000-0000-4000-8000-000000000006', 'f0000000-0000-4000-8000-000000000007', 6,
 'Innovating Tools to Support Investment Decisions, Project Finance and Risk Management',
 'ابتكار أدوات لدعم القرارات الاستثمارية وتمويل المشروعات وإدارة المخاطر',
 'Designing simplified models and tools to analyse investment opportunities, evaluate projects, study financial risk and improve financing decisions, and developing solutions that help small enterprises and start-ups reach suitable sources of finance.',
 'تصميم نماذج وأدوات مبسطة لتحليل الفرص الاستثمارية، وتقييم المشروعات، ودراسة المخاطر المالية، وتحسين قرارات التمويل، وتطوير حلول تساعد المشروعات الصغيرة والناشئة على الوصول إلى مصادر التمويل المناسبة.',
 true, 'English translated from the Arabic original — please verify.', 'proj.docx image 2 — Business memo, theme 6'),
('a7000000-0000-4000-8000-000000000007', 'f0000000-0000-4000-8000-000000000007', 7,
 'Developing Digital Trade Platforms and Expanding Access to International Markets',
 'تطوير منصات التجارة الرقمية وتعزيز فرص الوصول إلى الأسواق الدولية',
 'Creating and developing digital platforms that connect producers and small and medium-sized enterprises with international markets and buyers; exploring cross-border e-commerce models; easing export, import and digital payments; and using technology in international marketing, transaction management and logistics — widening the reach of local products and strengthening the competitiveness of enterprises in global markets.',
 'ابتكار وتطوير منصات رقمية تربط المنتجين والمشروعات الصغيرة والمتوسطة بالأسواق والمشترين الدوليين، واستكشاف نماذج التجارة الإلكترونية العابرة للحدود، وتيسير عمليات التصدير والاستيراد والمدفوعات الرقمية، وتوظيف التكنولوجيا في التسويق الدولي وإدارة المعاملات والخدمات اللوجستية، بما يعزز فرص انتشار المنتجات المحلية ويدعم تنافسية المشروعات في الأسواق العالمية.',
 true, 'English translated from the Arabic original — please verify. Numbered "6" in the source (duplicate numbering); shown as theme 7.', 'proj.docx image 2 — Business memo, second theme numbered 6'),
('a7000000-0000-4000-8000-000000000008', 'f0000000-0000-4000-8000-000000000007', 8,
 'Innovating Projects with Social and Economic Impact to Empower Young People and Communities',
 'ابتكار مشروعات ذات أثر اجتماعي واقتصادي لتمكين الشباب والمجتمعات',
 'Designing implementable initiatives and projects that address community and economic problems, support the economic empowerment of young people and women, and improve access to services and resources — with indicators to measure the project''s social and economic impact.',
 'تصميم مبادرات ومشروعات قابلة للتنفيذ تعالج مشكلات مجتمعية واقتصادية، وتدعم التمكين الاقتصادي للشباب والمرأة، وتحسن فرص الوصول إلى الخدمات والموارد، مع وضع مؤشرات لقياس الأثر الاجتماعي والاقتصادي للمشروع.',
 true, 'English translated from the Arabic original — please verify. Numbered "7" in the source; shown as theme 8.', 'proj.docx image 2 — Business memo, theme numbered 7')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Patronage & committee (flyer). Arabic spellings are transliterations.
-- ---------------------------------------------------------------------
insert into public.committee_members (id, group_key, sort_order, name_en, name_ar, role_en, role_ar) values
('b0000000-0000-4000-8000-000000000001', 'patron', 1, 'Dr. Mohamed Fahmy', 'د. محمد فهمي',
 'Chairman of Innovation University Board of Trustees', 'رئيس مجلس أمناء جامعة الابتكار'),
('b0000000-0000-4000-8000-000000000002', 'patron', 2, 'Prof. Dr. Helmy Alghor', 'أ.د. حلمي الغر',
 'President of Innovation University', 'رئيس جامعة الابتكار'),
('b0000000-0000-4000-8000-000000000003', 'committee', 1, 'Prof. Helmy Alghor', 'أ.د. حلمي الغر',
 'Conference President', 'رئيس المؤتمر'),
('b0000000-0000-4000-8000-000000000004', 'committee', 2, 'Prof. Mahmoud Elmeligy', 'أ.د. محمود المليجي',
 'Conference Executive Chairman', 'الرئيس التنفيذي للمؤتمر'),
('b0000000-0000-4000-8000-000000000005', 'committee', 3, 'Prof. Mohamed Shohdy', 'أ.د. محمد شهدي',
 'Conference Coordinator', 'منسق المؤتمر'),
('b0000000-0000-4000-8000-000000000006', 'committee', 4, 'Prof. Abeer Farghaly', 'أ.د. عبير فرغلي',
 'Chair of Scientific Committee', 'رئيس اللجنة العلمية')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- CMS content blocks. Tokens replaced at render time:
--   {abstract_word_limit} {project_word_limit} {deadline} {dates} {academic_year}
-- ---------------------------------------------------------------------
insert into public.content_blocks (key, group_name, label, help_text, sort_order, multiline, value_en, value_ar) values
('home.hero_intro', 'home', 'Hero introduction', 'Short paragraph under the tagline on the homepage.', 1, true,
 'Students from all eight faculties are invited to share original research, case studies, innovative projects and thoughtful reviews for the {academic_year} academic year.',
 'يدعو المنتدى طلاب الكليات الثماني إلى مشاركة أبحاثهم الأصيلة ودراسات الحالة والمشروعات المبتكرة والمراجعات العلمية للعام الأكاديمي {academic_year}.'),

('home.about_body', 'home', 'About the forum', 'Paragraphs separated by a blank line. Lines starting with "- " become a bullet list.', 2, true,
 $en$IUSF 2027 is Innovation University's student forum for the {academic_year} academic year, and the second edition of its student scientific conference. It gives students a stage for work that begins as an idea and ends as something others can test, use or build on.

The forum is organised around four conference themes, from green entrepreneurship to inclusive innovation. Each participating faculty also proposes research and applied research themes of its own, so a team can work within one discipline or across several.

There are two ways to take part: submit a research abstract of up to {abstract_word_limit} words, or submit a project with a video demonstration and a GitHub repository. A project can bring together students and faculties from across the university.$en$,
 $ar$منتدى IUSF 2027 هو الملتقى الطلابي لجامعة الابتكار للعام الأكاديمي {academic_year}، والدورة الثانية من مؤتمرها العلمي الطلابي. يمنح الطلاب منصة لعرض أعمال تبدأ بفكرة وتنتهي بشيء يمكن للآخرين اختباره أو استخدامه أو البناء عليه.

يقوم المنتدى على أربعة محاور رئيسية، من ريادة الأعمال الخضراء إلى الابتكار الشامل. كما تقترح كل كلية مشاركة محاورها البحثية والتطبيقية الخاصة، بحيث يستطيع كل فريق العمل داخل تخصص واحد أو عبر عدة تخصصات.

وللمشاركة طريقان: تقديم ملخص بحثي لا يتجاوز {abstract_word_limit} كلمة، أو تقديم مشروع مع فيديو توضيحي ومستودع على GitHub. ويمكن للمشروع الواحد أن يجمع طلاباً وكليات من أنحاء الجامعة.$ar$),

('home.submission_intro', 'home', 'Submission section introduction', 'Paragraph describing the two submission buttons at the end of the homepage.', 3, true,
 'Choose the track that fits your work. Submit an abstract to present research, a case study or a review. Submit a project to show something your team has built, with a video demonstration and a link to its GitHub repository.',
 'اختر المسار المناسب لعملك. قدّم ملخصاً بحثياً لعرض بحث أو دراسة حالة أو مراجعة علمية، أو قدّم مشروعاً لعرض ما أنجزه فريقك مع فيديو توضيحي ورابط مستودعه على GitHub.'),

('submission.guidelines', 'submission', 'Submission guidelines', 'One guideline per line, each starting with "- ".', 4, true,
 $en$- Abstracts are limited to {abstract_word_limit} words and should present original research, a case study, an innovative project or a thoughtful review relevant to the conference themes.
- An abstract belongs to exactly one faculty. A project can involve one or more faculties.
- Choose one research theme: one of your faculty's themes or one of the four conference themes.
- Register every team member with their student ID and full name, and mark exactly one team leader.
- Give your supervisor's name and a WhatsApp number the organising committee can use to reach the team.
- Submissions are made electronically through the two forms on this website. Keep the reference number you receive.$en$,
 $ar$- لا يتجاوز الملخص {abstract_word_limit} كلمة، ويعرض بحثاً أصيلاً أو دراسة حالة أو مشروعاً مبتكراً أو مراجعة علمية ذات صلة بمحاور المؤتمر.
- يتبع الملخص كلية واحدة فقط، بينما يمكن أن يشارك في المشروع كلية واحدة أو أكثر.
- اختر محوراً بحثياً واحداً: أحد محاور كليتك أو أحد محاور المؤتمر الأربعة.
- سجّل جميع أعضاء الفريق بالرقم الجامعي والاسم الكامل، وحدد قائداً واحداً للفريق.
- أدخل اسم المشرف ورقم واتساب يمكن للجنة المنظمة التواصل مع الفريق من خلاله.
- يتم التقديم إلكترونياً من خلال النموذجين المتاحين على هذا الموقع. احتفظ برقم المرجع الذي يظهر لك بعد التقديم.$ar$),

('form.abstract_intro', 'forms', 'Abstract form introduction', 'Shown at the top of the abstract form.', 5, true,
 'Submit one abstract per team. Fields marked with an asterisk are required.',
 'يقدّم كل فريق ملخصاً واحداً. الحقول المميزة بعلامة النجمة مطلوبة.'),

('form.project_intro', 'forms', 'Project form introduction', 'Shown at the top of the project form.', 6, true,
 'Projects can involve several faculties. Fields marked with an asterisk are required.',
 'يمكن أن يشارك في المشروع أكثر من كلية. الحقول المميزة بعلامة النجمة مطلوبة.'),

('confirmation.next_steps', 'forms', 'Confirmation message', 'Shown after a successful submission.', 7, true,
 'Keep this reference number and quote it in any message about your submission. The organising committee may contact your team leader on the WhatsApp number you provided.',
 'احتفظ برقم المرجع هذا واذكره في أي مراسلة تخص مشاركتك. قد تتواصل اللجنة المنظمة مع قائد الفريق عبر رقم الواتساب الذي أدخلته.'),

('faculty.no_themes', 'faculties', 'Faculty without published themes', 'Shown on a faculty page that has no published themes yet.', 8, true,
 'This faculty''s proposed research themes will be published here. Until then, you can submit under any of the four conference themes.',
 'ستُنشر المحاور البحثية المقترحة لهذه الكلية هنا. وحتى ذلك الحين يمكنك التقديم ضمن أيٍّ من محاور المؤتمر الأربعة.'),

('footer.about', 'footer', 'Footer description', 'Short description in the site footer.', 9, true,
 'The Innovation University Student Forum — the university''s student conference for the {academic_year} academic year.',
 'منتدى جامعة الابتكار الطلابي — المؤتمر الطلابي للجامعة للعام الأكاديمي {academic_year}.'),

('submissions.closed_message', 'forms', 'Submissions closed message', 'Shown on the forms when submissions are closed or the deadline has passed.', 10, true,
 'Submissions for IUSF 2027 are closed. Thank you to every team that took part.',
 'أُغلق باب التقديم لمنتدى IUSF 2027. شكراً لكل الفرق المشاركة.')
on conflict (key) do nothing;
