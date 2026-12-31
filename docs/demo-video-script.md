# Demo video script

One continuous story, about 15 minutes: the institute launches a **Resort and Spa Management** programme, hires a teacher, enrols a student, runs the course, and the student finishes with a grade and a paid fee challan. Each scene creates what the next one needs, so record them in order.

| Scene | Modules shown | Signed in as | Length |
|---|---|---|---|
| 1 | Sign-in, dashboard | Admin | 0:45 |
| 2 | Programmes, diplomas, courses, batches | Admin | 1:30 |
| 3 | Teachers, students, users | Admin | 1:30 |
| 4 | Offer courses, assign teachers, registration, rooms | Admin | 1:30 |
| 5 | Course registration, My courses, fee challan | Student | 1:00 |
| 6 | First sign-in, classes, stream, classwork | Teacher | 2:00 |
| 7 | Timetable and clashes | Teacher, Admin | 1:15 |
| 8 | To-do, calendar, turning in work | Student | 1:00 |
| 9 | To review, marks, attendance | Teacher | 1:45 |
| 10 | Grades, marks, transcript | Teacher, Student | 1:00 |
| 11 | Fees and teachers' pay | Student, Admin | 0:45 |
| 12 | Notifications, search, audit logs, settings, phone view | All | 1:15 |
| 13 | Closing | Admin | 0:15 |

## Before recording

### 1. Set up a demo database

**Already done on this computer:** the demo is a full copy of the normal local database, with registration extended and sample registrations, attendance, marks, timetable slots and challans added. The steps below build one from the sample data instead, for use on another computer.

Use this rather than the live site or your normal local database, so recording changes nothing there. Start Docker Desktop, then run in PowerShell from the project folder:

```powershell
docker compose up -d postgres
docker compose exec postgres createdb -U portal portal_demo
docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d
docker compose logs -f server
```

When the log shows the server is listening, press Ctrl+C, then add the sample data:

```powershell
docker compose exec server npm run seed
```

The sample data's registration window closes on 20 December 2026. Extend it and the semester, or the student can't register in scene 5:

```powershell
'UPDATE "Registration" SET "endDate" = ''2027-01-31'', "semesterEnd" = ''2027-01-31'' WHERE semester = ''FALL'' AND year = 2026;' | docker compose exec -T postgres psql -U portal -d portal_demo
docker compose restart server
```

It should print `UPDATE 1`. This also keeps Fall 2026 the current semester if you record in January.

- **Go back to your normal database:** `docker compose up -d`
- **Reset the demo to its ready-to-record state** (erases everything you entered in the demo). This restores the saved snapshot `portal_demo_ready`, which has the copied data, the sample activity and registration open:

  ```powershell
  docker compose stop server
  docker compose exec postgres dropdb -U portal portal_demo
  docker compose exec postgres createdb -U portal -T portal_demo_ready portal_demo
  docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d
  ```
- **Check which database you're on:** Academics → Registration shows Fall 2026 as Active on the demo, and Closed on your normal database.

### 2. Prepare the browser and files

- Open http://localhost:5180 in three separate browser profiles: **Admin**, **Teacher**, **Student**. Separate profiles let you switch roles without signing out.
- Record at 1920×1080, browser zoom 110–125%, bookmarks bar hidden, system notifications off, password saving off.
- Make three small files: `Course_Outline.pdf`, `Proposal_Template.pdf`, `Zain_Resort_Proposal.pdf`.
- Keep this script on a second screen so you can paste the values.

### 3. Accounts

| Role | Person | Email | Password |
|---|---|---|---|
| Admin | Portal Administrator | admin@eithm.edu.pk | `Admin@12345` |
| Teacher | Ms. Nadia Farooq | nadia.farooq@eithm.edu.pk | temporary, then `Nadia@2027` |
| Teacher | Mr. Imran Saleem | imran.saleem@eithm.edu.pk | temporary, then `Imran@2027` |
| Student | Zain Abbas | zain.abbas@eithm.edu.pk | temporary, then `Zain@2027` |
| Student | Hamna Riaz | hamna.riaz@eithm.edu.pk | temporary, then `Hamna@2027` |

You create everyone except the admin in scene 3. The portal shows each temporary password once the person is saved: **copy it down**.

### If you record on the live site

- Registration must be Active (Academics → Registration). If it isn't, use **Registration Dates** in its actions menu, which reopens it for every student.
- Use your own admin login, and choose your own passwords for the new accounts.
- **Skip Credit Limits** in scenes 4 and 5: it would apply to every real student in batch 2026. Zain registers for DRS-101 and DRS-102 only.
- **Don't add room 102** unless it really exists. In scene 7 use two existing rooms and an hour when both are free.
- Follow the warnings under "Never use these on the live site" in [live-test-data.md](live-test-data.md), and blur real people's details.

### How to read the scenes

**Say** is suggested narration. **Off camera** steps are needed later but dull to watch: pause recording, do them, then continue.

---

## Scene 1. Sign-in and dashboard (Admin)

1. Start on the login page. Sign in as the admin.
2. Pause on the dashboard, then move down the sidebar groups: Academics, People, Assessment, Finance, Administration.

**Say:** "This is the EITHM University Portal. It brings academic administration and online classrooms into one system, with one sign-in for admins, teachers and students. We'll launch a new programme and follow it through to a student's final grade."

## Scene 2. Academic structure (Admin)

**Academics → Programmes → add a main programme**

| Field | Value |
|---|---|
| Name | Resort and Spa Management |
| Description | Diplomas in running resorts, spas and guest wellness services. |

**Open Resort and Spa Management → add a diploma**

| Field | Value |
|---|---|
| Name | Diploma in Resort and Spa Management |
| Code | DRS |
| Main programme | Resort and Spa Management |
| Semester | leave empty (it becomes semester 1) |
| Head | Dr. Saima Javed |
| Whole-diploma discount (%) | 0 |
| Colour | Purple |
| Description | Resort operations, spa services, guest wellness and resort marketing. |

**Academics → Courses → Add Course** (tick Diploma in Resort and Spa Management for each)

| Course name | Code | Credit hours | Fee (Rs.) | Discount (%) |
|---|---|---|---|---|
| Principles of Resort Management | DRS-101 | 3 | 20000 | 0 |
| Spa Operations and Guest Wellness | DRS-102 | 3 | 24000 | 15 |
| Resort Marketing and Guest Experience | DRS-103 | 2 | 15000 | 0 |

Show DRS-101 being added. Add the other two **off camera**.

**Open DRS-101 → add a fee:** name `Spa practical kit`, amount `3000`.

**On DRS-101 → edit the assessment scheme:** Theory `100`, then add four assessments, all Theory:

| Assessment | Weightage |
|---|---|
| Quiz | 15 |
| Assignment | 15 |
| Mid Term | 30 |
| Final Term | 40 |

The total should read 100% / 100%. Set this now: without it, classwork can't count towards marks in scene 6.

**Academics → Batches → 2026:** show that DRS already has sections A and B.

**Say:** "Programmes contain diplomas, and each diploma is one semester. Every course has its own credit hours, fees and assessment scheme. The sections were created for us."

## Scene 3. People (Admin)

**People → Teachers → Add Teacher.** Show Nadia; add Imran **off camera**.

| Field | Teacher 1 | Teacher 2 |
|---|---|---|
| Name | Ms. Nadia Farooq | Mr. Imran Saleem |
| Phone | 0300-0000021 | 0300-0000022 |
| Email | nadia.farooq@eithm.edu.pk | imran.saleem@eithm.edu.pk |
| CNIC | 00000-0000021-1 | 00000-0000022-1 |
| Address | Garden Town, Lahore | Gulberg, Lahore |
| Qualification | MSc Hospitality Management | BSc Spa and Wellness Management |
| Programme | Resort and Spa Management | Resort and Spa Management |
| Teacher type | Visiting | Permanent |
| Pay | Rate per credit hour `3000` | Salary `110000` |
| Guardian name | Farooq Ahmad | Saleem Akhtar |
| Guardian contact | 0300-0000031 | 0300-0000032 |
| Guardian CNIC | 00000-0000031-1 | 00000-0000032-1 |

**People → Students → Add Student.** Show Zain; add Hamna **off camera**.

| Field | Student 1 | Student 2 |
|---|---|---|
| Name | Zain Abbas | Hamna Riaz |
| Roll no | EITHM-26-RS-001 | EITHM-26-RS-002 |
| Email | zain.abbas@eithm.edu.pk | hamna.riaz@eithm.edu.pk |
| Phone | 0300-0000023 | 0300-0000024 |
| CNIC | 00000-0000023-1 | 00000-0000024-1 |
| Date of birth | 9 May 2006 | 18 September 2006 |
| Gender | Male | Female |
| Address | Johar Town, Lahore | Iqbal Town, Lahore |
| Programme | Resort and Spa Management | Resort and Spa Management |
| Batch / section | 2026 / Section A | 2026 / Section A |
| Last qualification | Intermediate (ICS) | Intermediate (FSc) |
| Passing year | 2026 | 2026 |
| Grade | B | A |
| Board / university | BISE Lahore | BISE Lahore |
| Guardian name | Abbas Ali | Riaz Hussain |
| Guardian relationship | Father | Father |
| Guardian phone | 0300-0000033 | 0300-0000034 |
| Guardian email | abbas.ali@example.com | riaz.hussain@example.com |
| Guardian CNIC | 00000-0000033-1 | 00000-0000034-1 |

**People → Users:** search `zain` to show that his login exists and is active.

**Say:** "Adding a person creates their login in the same step. The admin passes on a temporary password, and the portal makes them change it when they first sign in."

Don't open **View password** in a video you'll share.

## Scene 4. Open the courses for registration (Admin)

1. **Academics → Offer courses → Offer Courses button:** Programme `Resort and Spa Management`, Diploma `Diploma in Resort and Spa Management`, Batch `2026`, Course `DRS-101`. Show this one, then offer DRS-102 and DRS-103 **off camera**. Each course goes to both sections, A and B.
2. **Academics → Assign teachers:** Programme `Resort and Spa Management`, Diploma `DRS`. Show the first, confirm the popup, and do the rest **off camera**.

   | Course | Section A | Section B |
   |---|---|---|
   | DRS-101 | Ms. Nadia Farooq | Ms. Nadia Farooq |
   | DRS-102 | Mr. Imran Saleem | Mr. Imran Saleem |
   | DRS-103 | Not assigned | Not assigned |

3. **Academics → Registration:** show that Fall 2026 is Active. In its actions menu choose **Credit Limits** and add Batch `2026`, limit `6`.
4. **Administration → Rooms:** add room `102`.

**Say:** "Offering a course creates a classroom for each section automatically, and assigning a teacher puts them in charge of it. Registration is open, with a credit limit for this batch."

**Off camera:** sign in once as Imran and Hamna and set their passwords. As Hamna, register for DRS-101 and DRS-102.

## Scene 5. Register for courses (Student: Zain)

1. Sign in with the temporary password and change it to `Zain@2027`. You can cut this, since scene 6 shows the same step.
2. **Registration:** tick all three courses. That is 8 credits, over the limit of 6, so the Register button is disabled.
3. Untick DRS-103. Click **Register (2 · 6 CR)**.
4. **My courses** and **Classes:** he is already in both classrooms.
5. **Fee challan:** it shows **Rs. 43,400**.

| Charge | Amount (Rs.) |
|---|---|
| DRS-101 fee | 20,000 |
| DRS-101 spa practical kit | 3,000 |
| DRS-102 fee less 15% | 20,400 |
| **Total** | **43,400** |

**Say:** "Zain only sees courses offered to his batch, and the portal enforces the credit limit. Registering adds him to the classrooms and works out his fee, including the spa kit and the discount."

## Scene 6. Run the classroom (Teacher: Nadia)

1. Sign in with the temporary password. The portal opens Change password. Set `Nadia@2027`.
2. **Classes →** Principles of Resort Management, section **DRS 2026-A**. Show **People:** Zain and Hamna are already there.
3. **Stream:** post this with `Course_Outline.pdf` attached, then pin it.

   > Welcome to Principles of Resort Management! Please read the course outline before our first class on Monday. Bring a notebook for the resort case studies.

4. **Classwork:** create the topic `Week 1 - Introduction to Resorts`.
5. Add a material: title `Resorts Overview`, link `https://en.wikipedia.org/wiki/Resort`, topic Week 1.
6. Create two assignments. Show the first; create the quiz **off camera**.

   | Field | Assignment | Online quiz |
   |---|---|---|
   | Title | Resort Concept Proposal | Online Quiz 1 - Types of Resorts |
   | Instructions | Propose a 50-room beach resort with a spa: theme, location, guest services and rough budget (2 pages). | Upload your answers to the ten questions on types of resorts. |
   | Due | 7 days from today, 11:59 PM | 5 days from today, 11:59 PM |
   | Points | 10 | 20 |
   | Topic | Week 1 | Week 1 |
   | Marksheet | Assignment | Quiz |
   | Weightage (%) | 15 | 5 |
   | Attachment | `Proposal_Template.pdf` | none |

**Say:** "Nadia never had to build a class list. She posts to the stream, organises work by topic, and links each assignment to the marksheet as she creates it."

## Scene 7. Timetable and clashes (Teacher, then Admin)

1. As **Nadia**, Timetable → schedule DRS-101 (DRS 2026-A): **Monday, 9:00 AM, room 101**.
2. As **Imran**, schedule DRS-102 (DRS 2026-A): **Monday, 9:00 AM, room 102**. The same section already has a class then, so the button reads **Report clash to admin**. Click it.
3. As the **admin**, Administration → Timetable clashes → **Resolve**: move it to **Tuesday, 11:00 AM, room 102**.
4. As **Zain**, open the Timetable to show both classes.

**Say:** "Everyone shares one timetable. If a booking would put a section in two places at once, it goes to the admin, who picks a free slot. Everyone affected is notified."

## Scene 8. Do the work (Student: Zain)

1. **To-do:** both pieces of work are listed. **Calendar:** show their due dates.
2. On the stream, comment on the welcome post: `Thank you, Ma'am. Will the outline be covered in the quiz?`
3. Open **Resort Concept Proposal**, attach `Zain_Resort_Proposal.pdf`, click **Turn in**.

**Say:** "Students get one list of what's due across all their courses, and they turn work in right here."

**Off camera:** turn in the quiz as Zain, and both pieces of work as Hamna. Any small file will do.

## Scene 9. Grade, mark and take attendance (Teacher: Nadia)

1. **To review:** open Zain's proposal. Grade `8`, feedback `Good theme and guest services. Add a cost breakdown for spa equipment and staffing.` Click **Save grade**. Enter the other three grades from the table below **off camera**.
2. **Marks → DRS-101, section A:** the classwork grades are already filled in.
3. Add three items for work done on paper, then type in the marks and click **Save marksheet**.

   | Add to | Out of | Weightage (%) | Zain | Hamna |
   |---|---|---|---|---|
   | *Assignment (from classwork)* | *10* | *15* | *8* | *9* |
   | *Quiz (from classwork)* | *20* | *5* | *17* | *18* |
   | Quiz | 10 | 10 | 9 | 7 |
   | Mid Term | 30 | 30 | 24 | 22 |
   | Final Term | 40 | 40 | 33 | 30 |

   Expected result: Zain **82%, A-**; Hamna **77%, B+**.

4. **Attendance → DRS-101, section A:** take today's, click **Mark all present**, set Hamna to **Absent**, then **Save attendance**.

**Say:** "Online grades flow straight to the marksheet. Paper exams are added next to them, and the portal applies the weightings and works out the grade."

## Scene 10. Release the results (Teacher, then Student)

1. As **Nadia**, Grades → DRS-101 → **Generate**. Leave today's date and confirm. Both of her sections are covered.
2. As **Zain**, show in turn:
   - **Marks:** DRS-101 at 82%
   - **Attendance:** 100%
   - **Transcript:** grade **A-**, CGPA **3.67**

**Say:** "Teachers choose the date results become visible. From then, the grade is on the student's transcript and counts towards their GPA."

## Scene 11. Fees (Student, then Admin)

1. As **Zain**, Fee challan → **I've paid this challan** → add a receipt photo → **I've paid**.
2. As the **admin**, Finance → Fees: set Status to **Awaiting approval**, search `Zain` → **Review** → check the receipt → **Approve payment**.
3. Open the teachers' pay tab: Nadia earns **Rs. 18,000** (2 sections × 3 credit hours × Rs. 3,000); Imran's salary is **Rs. 110,000**.

**Say:** "The student sends the receipt and finance checks it before approving. Pay for visiting teachers is calculated from the credit hours they teach."

## Scene 12. Everyday tools

1. **Zain:** open the notification bell and click one to jump to its page.
2. **Admin:** press Ctrl+K and search `Resort and Spa Management`.
3. **Admin:** Administration → Audit Logs, to show today's actions.
4. **Admin:** Settings, switch between light and dark.
5. **Zain:** narrow the window to phone width and open the dashboard and menu.

**Say:** "Everyone is notified of what concerns them, search reaches the whole portal, and admins have a record of who did what. It works the same on a phone."

## Scene 13. Closing (Admin)

Finish on the admin dashboard.

**Say:** "One system, from launching a programme to releasing a transcript. That's the EITHM University Portal."

---

## If you need a shorter video

For a 3-minute version, use these clips in order: the dashboard (1), offering a course (4), the credit limit and challan (5), creating the assignment (6), the clash being resolved (7), the marksheet filling in (9), the transcript (10), the phone view (12).

## If something goes wrong

| Problem | Cause and fix |
|---|---|
| "Registration is not currently open" | As the admin, Academics → Registration → the semester's actions menu → **Registration Dates**: set an end date in the future and save. This works only while the semester hasn't ended. |
| The assignment form has no Marksheet field | DRS-101 has no assessment scheme. Set it (scene 2). |
| Zain sees no courses to register for | The courses weren't offered to batch 2026 (scene 4), or he isn't in batch 2026, section A. |
| Room 102 isn't accepted | It wasn't added on the Rooms page (scene 4). |
| The percentages don't match | Check the weightages in scenes 2, 6 and 9 first, then the marks. |
