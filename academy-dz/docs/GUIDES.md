# Guides

These guides describe what is available **now** (end of phase 4). They will
grow with each phase.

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
  review, support e-mail and bank transfer instructions.
- **سجل العمليات (audit log):** every role change, suspension, settings
  change and review decision, with who did it, when, and the before/after
  values. It cannot be edited or deleted.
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
   *unlisted* video is best), link the lesson to a curriculum chapter, tick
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

1. **بنك الأسئلة → سؤال جديد:** choose the type, level, subject (and
   chapter), write the question (LaTeX works: `$v=\frac{d}{t}$`), add a
   figure if needed (circuit, graph…; it stays private to exam takers), then
   the correct answer:
   * **اختيار من متعدد:** type the options and tick the correct one(s).
   * **إجابة عددية:** the value, an optional margin of error (absolute, or a
     percentage) and the unit. Students may type `9,81`, `9.81` or `3/4`.
   * **عبارة رياضية:** the expression in calculator syntax (`2*x^2-3x+1`,
     `sqrt(x)`, `exp(x)`, `ln(x)`, `sin(x)`, `pi`) and its variables. The
     form tells you immediately whether it understands it. Any equivalent
     answer is accepted (`2(x+1)` = `2x+2`).
   * **إجابة مكتوبة:** no key; you grade it by hand.
2. Add the worked solution in **الحل المفصَّل**: students see it with the
   correction. Tick **مشاركة** to let other teachers reuse the question.

### Exercises

**تماريني → تمرين جديد:** statement, optional hints, the step-by-step
solution, and when the solution appears: **بعد المحاولة** (after the student
presses "I tried"), **دائمًا**, or **عندما أنشره** (button **نشر الحل الآن**).
Link it to a course to show it on the course page. Press **نشر** to publish.
The exercise page shows how many students tried, solved it or asked for help.

### Exams and quizzes

1. **امتحاناتي → امتحان جديد:** title, level, subject, optional course,
   duration in minutes (empty = untimed), attempts (empty = unlimited),
   opening/closing times (Algiers time), pass mark, shuffling, and when
   students see the correction: **فور التسليم**, **بعد إغلاق الامتحان**, or
   **عندما أنشر النتائج**.
2. Add questions with **سؤال جديد** (it is saved in your bank too) or
   **من بنك الأسئلة**, set each question's points, reorder, then
   **نشر الامتحان**. Publishing is refused if a question has no correct answer.
3. Once a student has started, questions and points are locked so everyone is
   graded on the same paper. If you fix a mistaken key, use
   **إعادة التصحيح الآلي** on the results page.
4. **النتائج والتصحيح:** every attempt with its score; **صحِّح** opens a paper
   to mark written answers (points + a note for the student). You are
   notified when a written answer arrives. With "when I publish results",
   press **نشر النتائج** once everything is graded: students are notified.
   **إغلاق المحاولات المنتهية** submits papers whose time ran out.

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
5. **التمارين** (site menu): exercises by level and subject. Try on paper,
   then **حاولت، أرني الحل** to see the worked solution, **حللت التمرين** to
   earn points, or **أحتاج مساعدة**.
6. **الامتحانات:** press **ابدأ الامتحان**; the timer starts. Answers save by
   themselves (you can even close the page and come back with **متابعة
   المحاولة**); if the connection drops, the page says so and saves when it
   returns. Press **تسليم** when done — when time runs out the exam is
   submitted automatically. **نتائج امتحاناتي** lists your attempts; the
   correction with the right answers, the worked solution and your teacher's
   notes appears according to the exam's rule.
7. **الملف الشخصي:** change your name, phone, wilaya, level/stream, school,
   interface language, and how you appear on the leaderboard: real name,
   pseudonym (default) or hidden.
8. Forgot your password? **نسيت كلمة المرور؟** on the login page sends a
   link valid on any device.
