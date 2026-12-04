# Guides

These guides describe what is available **now** (end of phase 2). They will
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
- You also see the **content manager** area and can open every page.
- Settings are changed in the SQL Editor for now (see `SETUP.md`, step 6).

## Content manager

- **إدارة المحتوى:** number of courses awaiting review, open content reports
  and chapters. The review and curriculum editors arrive in phases 3–4.
- A super admin grants this role (dashboard tool in phase 3; until then:
  `insert into user_roles (user_id, role) select id, 'content_manager' from profiles where email = '…';`
  in the SQL Editor).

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
