# Sales leads: test flow for Sales Member and Sales Lead

Do the parts in order: later parts use leads you add in Part 1. Steps marked **Edge** try something wrong on purpose.

All names, phones and CNICs here are invented. **Don't press Send in WhatsApp**: an invented number could still belong to someone.

## Before you start

Portal: http://localhost:5180. Docker Desktop must be running.

Two logins can't share one browser window, so use a separate one for each:

| Who | Email | Password | Open in |
|---|---|---|---|
| Sales Member (Umer) | `umer.sales@eithm.edu.pk` | `Sales@12345` | Chrome |
| Sales Lead (Hira) | `hira.sales@eithm.edu.pk` | `Sales@12345` | Chrome Incognito |
| Admin | `admin@eithm.edu.pk` | `Admin@12345` | Edge |
| Second member (Nida), used briefly | `nida.sales@eithm.edu.pk` | `Sales@12345` | Edge InPrivate |

Try to finish within one calendar month: the dashboard counts and targets start again on the 1st.

Files to upload are in [sales-test-files](sales-test-files). To see another person's change, refresh the page.

**Write down Umer's starting numbers** (Sales Dashboard → This month):

Leads generated ____  Matured ____  Lost ____

---

## Part 1. Sales Member (as Umer)

### Sign in and access
- [x] **1.** Sign in → opens **Sales Dashboard**, with "Your own leads" under the title. The top bar says **Sales Member**.
- [x] **2.** Sidebar → only Notifications, Sales Dashboard, Sales Leads and Settings.
- [x] **3. Edge** Type each address after `localhost:5180`: `/admin/users`, `/sales/admissions`, `/classes`, `/dashboard` → back to the Sales Dashboard every time.

### Add leads
- [x] **4. Edge** Sales Leads → **Add Lead** → save it empty → Student Name, Phone and Source are marked red.
- [x] **5. Edge** Try these values one at a time:

| Field | Type | Expected message |
|---|---|---|
| Student Name | `A` | Student name must be at least 2 characters |
| Phone | `12345` | Enter a valid phone number |
| Phone | `call me` | Enter a valid phone number |
| Email | `zain@` | Invalid email address |
| Enquiry Date | tomorrow | Enquiry date can't be in the future |
| Next Follow-up | yesterday | Follow-up date can't be in the past |

- [ ] **6.** Add these four leads. Leave Enquiry Date as today, and anything not listed empty.

| | Lead 1 | Lead 2 | Lead 3 | Lead 4 |
|---|---|---|---|---|
| Student Name | Zain Abbas | Fatima Abbas | Hina Rauf | Omar Farooq |
| Phone | `0300-5551001` | `+92 300 5551001` | `0300-5551002` | `0300-5551003` |
| Source | WhatsApp | WhatsApp | Instagram | Walk-in |
| Contact Person | Abbas Haider | Abbas Haider | Hina Rauf | |
| Relationship | Father | Father | Self | |
| Programme | Culinary | Culinary | Tourism & Hospitality Management | |
| Next Follow-up | today | | 3 days from today | |
| Notes | Asked about fees and timings | Zain's sister | Wants evening classes | |

- [x] **7. Edge** While adding **Fatima** → a yellow warning says the number is already on Zain Abbas's lead. You can still save, because brothers and sisters share a parent's number.
- [x] **8.** All four show as **New**, owner **Umer Sales**.
- [ ] **9.** Sales Dashboard → Leads generated is **4 higher**. Zain is under Follow-ups due, marked Today.

### Find leads
- [x] **10.** Search `5551001`, then `+923005551001`, then `abbas` → Zain and Fatima each time.
- [x] **11.** Filter by Source: Instagram, then Owner: Nida Sales, then Follow-up: Due or overdue → the list follows. **Clear filters** brings everything back.
- [x] **12. Edge** Search `zzzz` → "No leads match your filters."

### Work on a lead
- [x] **13. Edge** Open **Zain Abbas** → press **Save** in Activity with no text → "Write a short note".
- [x] **14.** Choose **Call**, write `Father will visit on Saturday`, set Next follow-up to 2 days from today → it appears in the history with Umer's name and the time, and the follow-up date changes.
- [x] **15. Edge** Open **Talha Nadeem** (his follow-up is overdue). Save a **Note** `Checked the file` → still overdue. Save a **Call** `Spoke to father` with no new date → "not planned". A call counts as doing the follow-up; a note doesn't.
- [ ] **16.** Open **Omar Farooq** → **Edit** → change Enquiry Date to the 15th of last month → on the dashboard, This month goes down by 1 and Last month goes up by 1. Then set it back to today.

### Board and stages
- [ ] **17.** Sales Leads → **Board** → colleagues' cards have a lock; yours don't.
- [ ] **18.** Drag **Omar Farooq** to **Contacted** → "Omar Farooq moved to Contacted."
- [ ] **19. Edge** Try these drags. None should move the card:

| Drag | To | Expected message |
|---|---|---|
| Omar Farooq | Form sent | To move a lead to Form sent, open it and create the admission link. |
| Omar Farooq | Admitted | A lead moves to Admitted when an admin approves its admission form. |
| Areesha Noor (Nida's) | Contacted | This is Nida Sales's lead. Only its owner, a Sales Lead or an admin can move it. |

- [ ] **20. Edge** Drag Omar to **Lost** → press Mark as Lost without a reason → "Choose why the lead was lost". Pick **Fees too high** → he moves to Lost.
- [ ] **21.** Open Omar → "Lost on … Fees too high". Click **Contacted** above → he is open again, and the history shows both changes.
- [ ] **22.** Drag Omar to **Visited**, then back to **New** → moving backwards is allowed.

### A colleague's lead
- [ ] **23. Edge** Open **Iqra Shahid** (Nida's) → you can read everything, but there is no Edit, Reassign or Activity form, and the stages can't be clicked. It says "Only Nida Sales, a Sales Lead or an admin can change this lead."

### Excel
- [ ] **24.** **Import** → Download template → it opens in Excel, with drop-down lists for Source, Relationship and Programme.
- [ ] **25. Edge** Import → choose `import-wrong-headings.xlsx` → it says which headings are missing. Choose `matric-certificate.pdf` → "Choose an Excel file ending in .xlsx…"
- [ ] **26.** Choose `import-mixed-rows.xlsx` → **2 leads ready to import, 8 will be skipped**:

| Row | Problem in the file | Expected message |
|---|---|---|
| 4 | Zain's number, already a lead | This phone number is already a lead |
| 5 | Same number as row 2 | This phone number is already a lead |
| 6 | No name | Student name must be at least 2 characters |
| 7 | Phone is "call later" | Enter a valid phone number |
| 8 | Source is "Newspaper" | Choose a source from the list |
| 9 | Date in 2099 | Enquiry date can't be in the future |
| 10 | Email is "farah@" | Invalid email address |
| 11 | Programme is "Medical" | Unknown programme |

- [ ] **27.** Press **Import 2** → Hassan Javed and Maryam Tahir are added, owned by Umer. Maryam's phone has its missing 0 back: `03005552002`.
- [ ] **28. Edge** Import the same file again → 0 ready, 10 skipped, and the Import button is off.
- [ ] **29.** **Export** → "11 leads exported." The file has only Umer's leads, even with Owner set to All.

---

## Part 2. Sales Lead (as Hira)

### Access
- [ ] **30.** Sign in → the top bar says **Sales Lead**. The sidebar is the same as Umer's.
- [ ] **31.** Sales Dashboard → "The whole team", with a **Team** table listing Umer, Nida and Hira. The totals are higher than Umer's.
- [ ] **32. Edge** Type `/sales/admissions`, then `/admin/users` → back to the Sales Dashboard.

### Manage everyone's leads
- [ ] **33.** Board → no locked cards. Drag Nida's **Areesha Noor** to **Contacted** → it moves.
- [ ] **34.** Open Nida's **Iqra Shahid** → log a Note `Please call before Friday` → saved under Hira's name. **Edit** and **Reassign** are there; there is **no Delete**.
- [ ] **35.** Add Lead → there is now an **Owner** field. Add `Sana Waheed`, `0300-5551004`, source Referral, owner **Umer Sales** → Umer gets the notification "New lead assigned to you".
- [ ] **36.** Open **Hina Rauf** → **Reassign** to Nida Sales → Nida gets "Lead assigned to you".
- [ ] **37. Edge** As Umer, open Hina Rauf → you can still see it but no longer change it, and its card is locked.

### Targets
- [ ] **38. Edge** Sales Dashboard → **Set targets** → for Umer enter `-1`, `2.5`, then `1001` → "Enter whole numbers from 0 to 1000." each time.
- [ ] **39.** Enter `10` for Umer → "Targets saved." As Umer, **My target** shows "0 of 10". Umer has no Set targets button.
- [ ] **40.** Give Hira a target of `3` and save, then clear the box and save → the Team table goes back to "no target".

### Excel
- [ ] **41.** Import `import-good-rows.xlsx` → 2 ready. Set **Owner of these leads** to Nida Sales → Import → both belong to Nida, and Nida is notified.
- [ ] **42.** Export with no filters → "19 leads exported.", covering the whole team. Filter Owner: Nida Sales and export → only Nida's.

---

## Part 3. From lead to student

Uses **Zain Abbas**. The parent needs no login, so any window works; make it narrow to see the phone layout.

### Send the link (as Umer)
- [ ] **43.** Open Zain → **Create admission link** → **Create link** → **Copy link**. The lead moves to **Form sent**.
- [ ] **44.** Press **Share on WhatsApp** → a chat opens with the message ready. Close it without sending.

### Fill in the form (as the parent)
- [ ] **45.** Open the link → the form opens with Zain's name and Culinary already filled in.
- [ ] **46. Edge** Submit it empty → every missing field is red, including "CNIC Front image is required" and "CNIC Back image is required".
- [ ] **47.** Fill it in:

| Field | Value | Field | Value |
|---|---|---|---|
| Student Email | `zain.abbas@example.com` | Grade | `A` |
| Phone No | `0300-5551001` | Board / University | `BISE Lahore` |
| CNIC | `3520255500111` (dashes appear) | Guardian Name | `Abbas Haider` |
| Date of Birth | 14 May 2007 | Guardian Relationship | Father |
| Gender | Male | Guardian Phone No | `0300-5551001` |
| Address | `House 21, Street 7, Model Town, Lahore` | Guardian Email | `abbas.haider@example.com` |
| Last Qualification | `Intermediate (FSc)` | Guardian CNIC | `3520255500222` |
| Passing Year | `2025` | | |

- [ ] **48. Edge** Choose `matric-certificate.pdf` as CNIC Front → submit → "must be an image (JPEG, PNG or WebP)". Any photo over 5 MB → "is larger than the 5MB limit."
- [ ] **49. Edge** Press **Add certificate** and submit without filling it in → "Pick the certificate's type".
- [ ] **50.** Upload `student-photo.jpg`, `cnic-front.jpg` and `cnic-back-blurred.jpg`. For the certificate choose Matric and `matric-certificate.pdf`. Submit → **Form submitted**. Open the link again → still Form submitted.

### While it waits for the admin
- [ ] **51. Edge** As Umer, open Zain → "The admission form is waiting for an admin's review." The stages can't be clicked, but **Mark as lost** is still there; don't use it. You can't see the answers or documents.
- [ ] **52. Edge** As Hira, open Zain → the same: a Sales Lead can't review the form either.

### Check it (as Admin)
- [ ] **53.** Sales Dashboard → "1 admission form is waiting for your review". The main **Dashboard** shows nothing about sales.
- [ ] **54.** Open the form → answers and documents side by side. Click a document → it opens large.
- [ ] **55.** **Send Back** with an empty note → "Say what needs correcting". Then write `The back of the CNIC is blurred. Please send a clearer photo.` → "Form sent back." Umer is notified.
- [ ] **56.** As the parent, open the **same link** → your note is at the top and all the answers are still there. Replace CNIC Back with `cnic-back-clear.jpg` and submit.
- [ ] **57. Edge** As Admin, open the form → **Admit Student** straight away → Roll No and Program are marked.
- [ ] **58.** (Add a batch to a Culinary program first if none has one.) Enter Roll No `EITHM-26-CU-201`, choose the program, then its batch and Section A → **Admit Student** → a popup shows Zain's login → **Done** opens the student record, with the files in **Documents**.

### Check the result
- [ ] **59.** As Umer: Zain is **Admitted**, there is a "Lead admitted" notification, Matured is **1 higher**, and My target shows "1 of 10".
- [ ] **60. Edge** Drag Zain's card to Contacted → "Zain Abbas is already admitted."

---

## Part 4. Admission links that must stop working

- [ ] **61. Edge** As Umer, open **Omar Farooq** → create a link and copy it (link A). Press **Create a new link** and copy that (link B). Open link A → "This link doesn't work any more". Link B works.
- [ ] **62. Edge** Add an `x` to the end of link B → "This link doesn't work any more".
- [ ] **63. Edge** Mark Omar as lost, reason **No response** → link B stops too, and a lost lead has no link button.
- [ ] **64. Edge** **A student who already exists.** As Hira, open **Hina Rauf** (Nida's lead) → create a link. Fill the form in with step 47's values, **keeping Zain's CNIC**, but name `Hina Rauf`, email `hina.rauf@example.com`, gender Female.
  - The parent sees only "Form submitted".
  - Admin sees "A student with this CNIC or email already exists: Zain Abbas (EITHM-26-CU-201)". Admitting with Roll No `EITHM-26-CU-202` is refused.
- [ ] **65.** As Hira, mark Hina as lost → reason **Other**, `Already studying here` → Admin sees that the form was cancelled.

Links also expire after 7 days, which you can't check in one sitting.

---

## Part 5. Changing someone's role (as Admin)

- [ ] **66.** Users → search `nida.sales` → ⋮ → **Edit user** → role **Sales Lead** → save. Nida refreshes, without signing in again → the top bar says Sales Lead, and Reassign appears on other people's leads.
- [ ] **67.** Change Nida back to **Sales Member** → refresh → Reassign is gone and the locks are back.

## Part 6. On a phone

Make the window narrow, or press F12 and choose a phone.

- [ ] **68.** As Umer, open Sales Dashboard, Sales Leads, the Board and one lead → nothing is cut off, and the columns scroll sideways.
- [ ] **69.** On the Board, use a card's ☰ menu → **Move to Visited** → it moves without dragging.
- [ ] **70.** The top bar has no room for the role here: tap the round initials → "Signed in as Sales Member".

---

## Who can do what

If you see anything different from this, it's a bug.

| | Sales Member | Sales Lead | Admin |
|---|---|---|---|
| See all leads | Yes | Yes | Yes |
| Edit, move, log calls, create links | Own only | Everyone's | Everyone's |
| Add a lead for someone else, reassign | No | Yes | Yes |
| Dashboard numbers | Own | Whole team | Whole team |
| Set targets | No | Yes | Yes |
| Export | Own only | Everyone's | Everyone's |
| Delete a lead | No | No | Yes |
| Review forms, open documents, admit | No | No | Yes |
| Rest of the portal | No | No | Yes |

## Reporting a problem

> Step 36, as Hira, Chrome: reassigned Hina Rauf to Nida. Expected a notification for Nida; nothing came. (Screenshot)

## Clean up (as Admin)

1. Students → delete **Zain Abbas**.
2. Open each of these leads and press the red bin: Zain Abbas, Fatima Abbas, Hina Rauf, Omar Farooq, Hassan Javed, Maryam Tahir, Sana Waheed, Rimsha Arif, Taimoor Shah.
3. Set targets → Umer back to `5`.
4. Check that Nida is a **Sales Member** again.

To run the test again, delete these first; otherwise the import and roll number steps give different results.
