# Plan: a separate batch for every run of a program

**Status:** in progress. Phases 1 (programs and batches) and 2 (students, registration and fees) are built; phase 3 is next. Branch: `feature/program-batches` (local only).

## Goal

Each program (ABS, DTM, DCS…) runs as many times a year as needed. Every run is its own batch with its own code, dates, students, registration and fees, and any number of batches can run at once.

Code: **year – program – run number**, e.g. `2027-ABS-01`.

## What changes

| | Today | After |
|---|---|---|
| Batches | One per year, shared by all 13 diplomas | Any number per program |
| Name | Typed by the admin (`Spring-2027`) | Created by the portal (`2027-ABS-01`) |
| Dates | None; everything follows one term calendar | Each batch has a start and end date |
| Registration | One open period for the whole institute | Each batch has its own registration dates |
| A student's path | Moves through every diploma of a group, one per semester | Joins the batch of the program they applied for |
| Fee | One challan per term | One challan per batch |
| Sections | Always A and B | One class by default; the admin can add more |

**Stays the same:** logins, roll numbers, student documents, classrooms, how marks and grades are calculated, fee amounts and discounts, and the sales board, targets and reports.

## Words on screen

The client says "program" for what the portal calls a "diploma". To avoid mix-ups:

| The portal says now | It will say | Example |
|---|---|---|
| Programme | **Programme** (unchanged) | CPD, Culinary |
| Diploma | **Program** | ABS, DTM |
| – | **Category** of a program | Award, Certificate, Diploma |
| Batch | **Batch** | 2027-ABS-01 |

## How it will work

**1. Set up a program (once).** On the program's page the admin sets:
- category: Award, Certificate or Diploma
- timeframe, e.g. 6 weeks (a program has no dates; its batches do)
- its courses, as now

The admin picks the category, because the client's lengths overlap. There is no yearly limit: the number of batches is simply how many you add.

**2. Add a batch.** Batches → **Add batch** (also on the program's page). The admin chooses the program and the start date. The portal gives the next code and works out the end date from the program's timeframe. Both dates can be changed later, e.g. when a batch runs over. The program's courses are offered to the batch automatically, each with its classroom.

- The year in the code is the year the batch **starts**.
- The number goes up by one and is never reused, even if a batch is deleted.
- A batch is **Upcoming**, **Running** or **Finished**, from its dates.

**3. Add students.** The admin picks the program, then one of its open batches, on the student form and when admitting a sales lead. All of the program's courses are then offered to the student, who registers for them on their own Registration page, up to the batch's last day to register. One challan per batch covers what they registered for, with the program's discount when they take every course.

**4. Teach.** Attendance, marks and classrooms work as they do now, listed by batch code. A finished batch leaves the teacher's daily lists but stays in the records.

**5. Finish and come back.** The transcript is grouped by batch. Later the same student can be added to another program's batch, keeping the same login, roll number and history.

### Example: ABS becomes popular

| Batch | Registration | Runs |
|---|---|---|
| `2027-ABS-01` | 10 Dec – 3 Jan | 4 Jan – 12 Feb |
| `2027-ABS-02` | 10 Jan – 31 Jan | 1 Feb – 12 Mar |

Both are running from 1 to 12 February, each with its own class list, attendance and fees.

## Rules for awkward cases

| Case | Rule |
|---|---|
| Two batches need the same teacher or room at the same hour | Refused as a clash, but only if the batches' dates overlap |
| A room's old batch has finished | The slot is free for the next batch. Today it stays taken until someone removes it |
| Student added after registration closes | The student form says so; the admin moves the batch's last day to register |
| Student fails a course | The admin adds them to that course in a later batch; only that course is charged |
| Student moves from ABS-01 to ABS-02 | Allowed until they have attendance, marks or a payment; what they registered for in ABS-01 is removed and they register again. After that, once ABS-01 has finished, it stays on their record |
| Batch starts late or runs over | The admin changes its dates; the code stays the same |
| Deleting a batch | Refused while it has students |
| Student still waiting for grades in another program | No longer blocks joining a new batch. Today it blocks all registration |
| The 40 credit hour limit | Removed. Students take the whole program, and DPCS alone is 97 credit hours |

## Decisions needed

Where the client hasn't answered, I've assumed the option below. **D1, D2 and D3 should be confirmed before work starts.**

| | Question | The plan assumes | If the answer is different |
|---|---|---|---|
| **D1** | Does a student join one program, or work through a whole category? | **Decided:** one program. They can join others later | - |
| **D2** | Do long diplomas (9–12 months) register and pay once, or per semester? | Once | Long batches get two or more parts, each with its own registration dates and challan. More work in phase 2 |
| **D3** | Is every student registered for all the program's courses automatically? | **Decided:** no. All the courses are offered to them and they register themselves, with no credit limit | - |
| **D4** | Does `2027-ABS-01` replace Spring/Summer/Autumn for all programs? | Yes | The season can be shown beside the code |
| **D5** | Can a batch have more than one section? | One class by default, more if added | – |
| **D6** | Can a student be in two running batches at once? | Not for now: one at a time, and the next after it finishes | A student gets a list of batches instead of one |
| **D7** | If one course is in two programs, does a change apply to both? | Not in this plan; each program keeps its own copy, as now | Phase 5 below |

## Existing students and batches

This is the riskiest part, because the live portal has real students.

- Batch `2026` is shared by every program. It becomes one batch per program that has students, e.g. `2026-DTM-01`.
- Each student goes into the program they are studying now. Registrations, attendance, marks, grades and challans move with them, and nothing is recalculated.
- `Spring-2027` becomes `2027-DTM-01` and so on, for the programs that need it.
- Batches of programs nobody is studying aren't carried over, unless a class already has work in it.

**How I'll make it safe:**
1. Practise on a **copy** of the database, never the original.
2. Give you a list of every student: old batch → new batch. You approve it before the real change.
3. Compare totals before and after: students, registrations, attendance, marks, challans and amounts.
4. Take a backup just before the live update, so it can be put back.

In your local copy this affects 20 students, 10 registrations and 2 challans. I haven't seen the live numbers.

**Needed from the client:** the start and end dates of the batches running now.

## Order of work

You can test after each phase. The live portal is updated once, at the end.

| Phase | What you get | How you'll test it |
|---|---|---|
| **1. Programs and batches** | Type and length on programs, Add batch, automatic codes, new wording | Add ABS-01 and ABS-02 with overlapping dates |
| **2. Students, registration and fees** (built) | Students join a batch, are offered its courses, register themselves and get one challan | Add a student to ABS-01, sign in as them, register, check the courses and fee |
| **3. Teaching and results** | Attendance, marks, transcript and dashboards by batch; timetable clashes by date | Run both ABS batches side by side; book one room for both |
| **4. Sales and admission** | Leads and the parent's form ask for a program; the admin picks the batch when admitting | Take one lead through to `2027-ABS-01` |
| **5. Shared courses** (only if D7 is yes) | One course list; programs pick from it | Change a course once, see it in two programs |
| **6. Move existing data** | The practice run, your approval list, then the switch | Check your own students' records |

Automated tests, the page-speed check and the phone/tablet/desktop check are updated in every phase, along with the README and test plan.

## Before starting

1. **You approve this plan**, with any changes.
2. **The client confirms D1, D2 and D3.**
3. **The sales work is committed separately** (locally, not pushed). It's still uncommitted, and phases 2 and 4 change some of the same files.

I won't commit or push any of this work until you approve it.

---

## Technical notes

- Built: `Batch` has `departmentId`, `startsOn` and `endsOn`, empty on the older shared batches, which work as before until phase 6. Its code is `name`. `BatchCounter` holds the last number per year and program code, which prevents reuse. After phase 6 the automatic yearly batches (`getYearlyBatches`) go away.
- `Section` gets `batchId` in place of the batch name.
- Built: `Registration.batchId`, one registration per program batch, created with it. `Student.batch` and `Student.section` stay and hold the student's current batch, so a student is in one batch at a time.
- After phase 6 every `Registration` belongs to a batch, with a part number in place of semester and year. `Enrollment` and `Challan` keep pointing at it, so attendance, marks and payments need no restructuring. Answering "per semester" to D2 means more than one `Registration` per batch.
- The term rules in `lib/terms.ts` (Fall is semester 1, one diploma per semester) are removed. Seven server services and three client pages or components use them.
- `TimetableSlot` has weekly slots with no dates, and unique keys on room, teacher and section. Those keys become a date-aware check that still holds when two people book at the same moment.
- Two migrations: the first adds the new structure and copies the data, the second removes the old columns once the totals match.
- Seven of the 15 test files cover batches or registration and need updating.
