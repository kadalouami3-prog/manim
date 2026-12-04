# Guides

These guides describe what is available **now** (end of phase 3). They will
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
  and chapters. The course review screen arrives in phase 4.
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
   students. Course creation tools arrive in phase 4.
4. A student account can also apply from **طلب التدريس** in the menu.

## Student

1. Sign up with your name, e-mail, password, **level** (1AM → 3AS) and, from
   1AS, your **stream**. Confirm your e-mail.
2. **فضاء التلميذ** shows your level and your real progress: points, streak
   days, completed lessons, solved exercises and achievements (all zero for
   a new account).
3. **الملف الشخصي:** change your name, phone, wilaya, level/stream, school,
   interface language, and how you appear on the leaderboard: real name,
   pseudonym (default) or hidden.
4. Forgot your password? **نسيت كلمة المرور؟** on the login page sends a
   link valid on any device.
