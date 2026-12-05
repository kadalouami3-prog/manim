# Guides

These guides describe what is available **now** (version 1.0, end of
phase 9). Arabic versions, one per role, are in [docs/ar/](ar/README.md).

## Super administrator

- **Dashboard → الإدارة العامة (overview):** live counts of users, students,
  teachers, courses and pending teacher applications, plus the latest
  sign-ups with their roles. Every number is counted in the database.
- **طلبات الأساتذة (teacher applications):** each card shows the applicant,
  the subjects they teach, experience, qualifications and motivation.
  Add an optional note and choose **قبول** (grants the teacher role and
  creates the teacher profile) or **رفض** (the applicant sees your note).
  Each decision is recorded in the audit log.
- **المستخدمون (users):** search by name or e-mail and filter by role or
  status. Open an account to see its details, **grant / revoke** a role
  (super admin, content manager, teacher, student) or **suspend** it with a
  reason (the person loses access at once) and **reactivate** it later.
  You cannot remove your own super admin role or suspend yourself, so the
  platform always keeps an administrator.
- **إعدادات المنصة (settings):** registrations, teacher applications, course
  review, support e-mail and bank transfer instructions (an empty field means
  "not set").
- **حالة المنصة (platform status):** each deployment setting with its state
  (ok, not set, warning, error) and what to do — names only, never values;
  whether the database matches the deployed code (and which workflow to run
  if not); storage buckets; a launch checklist computed from real data
  (chapters, teachers, published courses, plans, a payment method, support
  e-mail, registrations) with a link to fix each missing item; the public
  health-check link and monitoring links. **إعادة الفحص** runs the checks
  again. The overview shows a red alert when something blocks the platform.
- **خطط الاشتراك (plans):** create a plan with its Arabic name (French and
  English optional), a code (`bac-month`), period and duration, price in
  dinars and what it covers (all levels, middle or secondary school, or one
  level). Visible plans appear on the pricing section and in students'
  billing page. Edit a plan from its card; a plan that was already bought
  cannot be deleted, hide it instead.
- **رموز التخفيض (discount codes):** a percentage or a fixed amount, for
  every purchase, subscriptions or courses (or one plan), with an optional
  maximum number of uses, a limit per student and dates. A code counts as
  used only once the payment is confirmed.
- **المدفوعات (payments):** the month's revenue, paid payments, active
  subscribers and the queue of transfers to check. Open the receipt, compare
  the amount and the reference, then **تأكيد الدفع** (access opens at once,
  the invoice is issued and the student is notified) or **رفض** with a
  reason the student sees. Card payments confirm themselves.
- **Manual subscription:** on a student's page (المستخدمون → open the
  account), grant a plan (with its usual duration or a number of days) for a
  cash payment or a gift, or revoke one.
- **التحديات الأسبوعية (weekly challenges):** create a challenge with a
  title, what counts (lessons completed, exercises, exams submitted or points
  earned), a target, a reward in points, a level (or all levels) and its
  dates (Algeria time; the default is next Sunday to the Sunday after).
  Students see it with a progress bar; when they reach the target they get
  the points and a notification automatically. Disable or delete it at any
  time (points already awarded stay).
- **سجل العمليات (audit log):** every role change, suspension, settings
  change and review decision, with who did it, when, and the before/after
  values. It cannot be edited or deleted.
- **الإحصائيات التفصيلية (analytics):** from the overview, or **الإحصائيات**
  in the content manager menu. Choose the last 7, 30 or 90 days. You see new
  accounts, active learners, enrolments, completed lessons, submitted exams
  and the average score, each with the change from the previous period of
  the same length (↑/↓ and a percentage); revenue, confirmed payments and
  current subscribers (super admin only); one chart per measure (by day, or
  by week for 90 days; touch or hover a bar for its value) and
  **عرض الأرقام في جدول** for the exact figures; students by level and the
  ten wilayas with most students; the five courses with most new
  enrolments; payments by method and subscribers by plan. Every figure is
  counted from the database at the moment you open the page.
- **Backups:** see [BACKUPS.md](BACKUPS.md) to turn on the nightly encrypted
  backup and test a restore once a month.
- You also see the **content manager** area and can open every page.
- On a phone, the ☰ button at the top opens the full menu.

## Content manager

- **إدارة المحتوى:** number of courses awaiting review, open content reports
  and chapters.
- **مراجعة الدورات (course reviews):** every course a teacher submitted, with
  the teacher's message. **معاينة الدورة** opens the course and all its
  lessons exactly as students will see them (you can read drafts). Then
  **موافقة ونشر** publishes it, or write a note and **طلب تعديلات** to send it
  back; the teacher is notified with your note either way.
- **المسار الدراسي (curriculum):** choose a level and a subject, then
  **إضافة فصل** to add a chapter (Arabic title required, French/English
  optional, short description). For secondary levels, tick the streams the
  chapter concerns, or leave all unticked when it is common to every stream.
  Untick **ظاهر للتلاميذ** to hide a chapter, use the arrows to reorder, and
  the bin to delete. A chapter already used by lessons, exercises or exams
  cannot be deleted (hide it instead), so no content loses its place.
  Enter the official programme chapters yourself: the platform ships with
  none, so that every title comes from the real curriculum.
- **الإحصائيات (analytics):** the same figures as the super admin without
  money (revenue, payments and plans are hidden from this role).
- A super admin grants this role from **المستخدمون**.

## Teacher

1. Sign up and choose **أستاذ**. Confirm your e-mail.
2. You land on **طلب التدريس**: select the subjects you teach and add your
   experience, qualifications and motivation, then **حفظ معلومات الطلب**.
   You can edit these details while the application is pending.
3. When the administration approves the application, signing in takes you to
   **فضاء الأستاذ**, with your courses, published/draft counts and enrolled
   students.
4. A student account can also apply from **طلب التدريس** in the menu.
5. **الإحصائيات** (menu) shows your own courses only: enrolled students, new
   enrolments, completed lessons and submitted exams over 7, 30 or 90 days
   with the change from the previous period, the average score and the
   answers waiting for your grading. The table lists each course with its
   average progress (share of published lessons completed by its students)
   and how many finished it. **تفاصيل الدروس** shows, lesson by lesson, how
   many students completed it out of those enrolled, and average watch time:
   where the bars drop is where students stop.

### Creating a course

1. **دوراتي → دورة جديدة:** title, level, subject (only subjects taught at
   that level are offered), streams for secondary levels, description, and
   access: **free** for everyone, or **paid** (available to subscribers and,
   optionally, for a single purchase price in DZD).
2. In the course page, **إضافة قسم** creates sections (for example one per
   chapter) and **إضافة درس** adds a lesson and opens its editor. Arrows
   reorder sections and lessons.
3. **Lesson editor:** write the lesson in the text box; the preview beside it
   (or the **معاينة** tab on a phone) shows the result live. Formatting:
   `## heading`, `**bold**`, `- list`, and formulas in LaTeX: `$f(x)=x^2$`
   inside a sentence, `$$\lim_{x\to 0} \frac{\sin x}{x}=1$$` on its own
   line. Paste a **YouTube, Vimeo or Bunny Stream** link for the video (an
   *unlisted* video is best) and enter its **duration**: students who watch
   90% of it complete the lesson automatically. Link the lesson to a curriculum chapter, tick
   **منشور** when it is ready, and **معاينة مجانية** to let anyone watch it
   even in a paid course. Attach PDFs, images, Word/PowerPoint files (up to
   100 MB) or links under **الملفات المرفقة**: only people who may access the
   course can open them (each download link is valid for one minute).
4. Upload a **cover image** and press **إرسال للمراجعة** with an optional
   message. When the content team approves it, the course appears in the
   public catalogue; if they ask for changes, their note is shown at the top
   of the course page. (If the super admin turned review off, you see
   **نشر الدورة** instead.)
5. A published course can be hidden again with **إخفاء الدورة (أرشفة)**.
   Changes to a published course are live immediately. Only drafts can be
   deleted.

### Question bank

1. **بنك الأسئلة → سؤال جديد:** choose the type, level and subject, write the
   question (formulas allowed, with a live preview) and its answer:
   * **اختيار من متعدد**: one or several correct options (several = the
     student must tick exactly those);
   * **صحيح أو خطأ**;
   * **إجابة قصيرة**: one accepted answer per line; extra spaces, hamza forms
     and diacritics are ignored;
   * **إجابة عددية**: value, tolerance (absolute, or relative such as 0.02 =
     ±2 %) and unit; students may type `9,81` or `9.81`;
   * **عبارة رياضية**: any equivalent expression is accepted (`(x+1)^2` =
     `x^2+2x+1`); the expression is checked when you leave the field;
   * **إجابة مفصّلة**: graded by you after the exam.
2. Add a **worked solution** (shown to students after the exam, according to
   the exam's rule) and tick **مشاركة مع الأساتذة** to let colleagues reuse
   the question (they cannot edit it).
3. A question used in an exam cannot be deleted; remove it from the exam
   first.

### Exercises and exams (in a course)

1. In the course editor, the **التمارين والاختبارات** card lists them.
2. **تمرين:** statement, hints, a step-by-step solution, and when the solution
   is shown: always, after the student presses «حاولت حلّه», or when you
   tick **نشر الحل الآن**. Tick **منشور** to show it in the course.
3. **اختبار:** save the settings first — duration (empty = untimed), number of
   attempts, opening/closing time (Algeria time), shuffling, passing score,
   and when results are shown: right after submitting, after closing, or
   when you publish them. Then add questions from your bank (or **سؤال جديد**,
   which brings you back to the exam), set the points of each, order them,
   and tick **منشور**.
4. Once a student has started, the questions and points are frozen (you can
   still change the settings and the order).
5. **النتائج:** attempts with scores and the class average. Open an attempt
   to grade essays (or change an automatic grade) with a note for the
   student. For exams whose results you publish yourself, press
   **نشر النتائج**: students get a notification.

## Student

1. Sign up with your name, e-mail, password, **level** (1AM → 3AS) and, from
   1AS, your **stream**. Confirm your e-mail.
2. **فضاء التلميذ** shows your level and your real progress: points, streak
   days, completed lessons, solved exercises and achievements (all zero for
   a new account).
3. **الدورات** (in the site menu) lists every published course: search by
   words (spelling variants such as أ/ا or ة/ه are understood) and filter by
   level and subject. On a course page, **ابدأ الدورة** enrols you in a free
   course (or a paid one if your subscription covers it). Lessons marked
   **معاينة مجانية** are open to everyone.
4. In a lesson: watch the video, read the text and formulas, download the
   attached files, then press **أنهيت هذا الدرس**: you earn points (once per
   lesson) and move to the next lesson. **دوراتي** in your dashboard shows
   every enrolled course with a progress bar.
5. **Exercises:** read the statement, try it on paper, then press
   «حاولت حلّه» to see the solution (unless the teacher releases it later),
   and mark it «نجحت في حلّه» (points) or «أحتاج مساعدة».
6. **Exams:** the exam page shows the duration, attempts and rules. Once you
   press **ابدأ الاختبار** the timer runs even if you close the page; every
   answer is saved automatically («محفوظ»), so you can reload or come back
   from another device. Submit with **تسليم** (or it is submitted when time is
   up). Your score and corrections appear according to the teacher's rule;
   **نتائجي** lists all your attempts.
7. **Videos** start where you stopped (press «ابدأ من البداية» to start
   over). When the teacher gave the lesson a duration, watching 90% of it
   completes the lesson for you. Your dashboard shows «واصل من حيث توقفت»,
   your last 7 days and the current challenges.
8. **الإنجازات والتحديات** shows every achievement (earned, or locked with
   your progress) and the weekly challenges. **لوحة الترتيب** ranks students
   by points this week, this month or since the beginning, in your level or
   in all levels.
9. **The bell** at the top shows unread notifications (results, achievements,
   challenges, payments). Open one to go to the page it is about, or mark all
   as read.
10. **الاشتراك والفواتير:** choose a plan (or **اشترِ الدورة** on a paid
   course), enter a discount code if you have one, then pay:
   - **by transfer** (CCP / BaridiMob / bank): send the exact amount to the
     account shown, then upload a photo or PDF of the receipt. Access opens
     once the administration checks it (you get a notification);
   - **by CIB or Edahabia card** (when enabled): you pay on Chargily's
     secure page and access opens as soon as Chargily confirms.
   Every confirmed payment has a printable invoice (**طباعة / PDF**).
11. **الملف الشخصي:** change your name, phone, wilaya, level/stream, school,
   interface language, and how you appear on the leaderboard: real name,
   pseudonym (default) or hidden.
12. Forgot your password? **نسيت كلمة المرور؟** on the login page sends a
   link valid on any device.
