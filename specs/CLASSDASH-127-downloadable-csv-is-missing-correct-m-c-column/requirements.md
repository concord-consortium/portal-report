# Add the MC Qs Score to the Dashboard's Downloadable CSV

**Jira**: https://concord-consortium.atlassian.net/browse/CLASSDASH-127
**Repo**: https://github.com/concord-consortium/portal-report
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

The class dashboard shows each student's multiple choice score for an activity ("MC Qs Score", such as 3/5), but the CSV teachers download from the dashboard leaves it out. This adds the score to the CSV, one column per activity that has scored multiple choice questions.

## Project Owner Overview

Teachers using the dashboard's "Download as CSV" expect the file to carry what they see on screen. The dashboard's MC Qs Score column, the count of scored multiple choice questions each student answered correctly, is missing from the file, so teachers working now have to copy scores by hand or read them off the screen. The CSV was added in CLASSDASH-116, which left scores out on purpose; this story reverses that for the automatic multiple choice score only.

The fix is confined to the dashboard's CSV. Manual and rubric scores, per-question correct/incorrect markers, and the separate student answers report produced by report-service are not changed.

## Background

CLASSDASH-116 added "Download as CSV" to the class dashboard (`specs/CLASSDASH-116-add-downloadable-csv.md`). Its Out of Scope section excludes "feedback, scores or rubric data", and its decision on marking multiple choice answers correct or wrong chose choice text only, with markers noted as an easy follow-up. The only multiple choice correctness information in the file today is the "Correct answer" row (row 3), which lists the correct choices per question.

The dashboard computes the score that the story calls the "m/c score column" in `StudentAnswers.getAutoScore` (`js/components/portal-dashboard/student-answers.tsx`): for each activity, the visible, scored multiple choice questions (`getScoredQuestions` in `js/util/scoring.ts`) are counted, as are those whose answer for the student is `correct`, and the cell shows `correct/scored`. The column header is "MC Qs Score" (`scoreTypeLabels[AUTOMATIC_SCORE]` in `level-viewer.tsx`). It is shown when the activity's score type is automatic, which is the default for an activity with scored multiple choice questions and no rubric (`getScoringSettings`).

The CSV builder, `buildDashboardCsvRows` in `js/util/dashboard-csv.ts`, never computes a score: its columns are the nine student columns followed by one column per visible question (two for image questions). The cause is therefore that the score is never computed, for every activity and question type, not that it is dropped for some.

Reproducing with the class the story names was not needed: the cause shows with fixtures and does not depend on data.

## Requirements

- For each activity that has at least one visible, scored multiple choice question, the CSV has one score column, headed `Activity <n> MC Qs Score`, where `<n>` is the activity's number as in the answer headers.
- An activity with no visible scored multiple choice questions has no score column.
- The score column comes directly after that activity's last answer column, where the dashboard shows it.
- Each student's cell is the number of that activity's visible, scored multiple choice questions the student answered correctly, as a plain integer. It is computed the same way as the dashboard's MC Qs Score numerator, so the two always agree.
- A student with no correct answers, including one who has not started, gets `0`, as the dashboard shows `0/N`.
- A correct answer to a required question that the student hasn't submitted counts toward the score, as it does on the dashboard, even though its answer cell is left empty.
- The denominator is in the Prompt row: the score column's Prompt cell is `Correct out of <N> scored multiple choice question(s)`, where `<N>` is the number of visible scored multiple choice questions in the activity.
- The score column's "Correct answer" row cell is empty.
- The score column appears whatever score type the teacher has chosen for the activity (automatic, manual, rubric or none).
- The column is the same with the Anonymize students toggle on or off and for researchers; it carries no student identity.
- Existing columns, rows and cell formats are unchanged apart from the added columns.

## Technical Notes

- **Where the CSV is built:** `buildDashboardCsvRows(state)` in `js/util/dashboard-csv.ts`, called by the `downloadDashboardCsv` thunk in `js/actions/download-csv.ts`. Answer columns are collected per activity from `getSequenceTree(state)` (`getVisibleActivityQuestions`), so a per-activity column fits the existing loop.
- **Where the dashboard computes the score:** `StudentAnswers.getAutoScore` (private, in `student-answers.tsx`) over `getScoredQuestions(activity)` and `answers.getIn([questionId, studentId, "correct"])`. `correct` is set in `getAnswerTrees` (`js/selectors/report-tree.js`): every selected choice is correct and at least one was selected. `scored` is set in `transform-json-response.ts`: at least one choice is marked correct. Sharing the count between the dashboard and the CSV keeps one source of truth.
- **The dashboard counts answers the grid hides.** `getAutoScore` counts a correct answer to a required question even when it isn't submitted, while the CSV's answer cells (and the dashboard grid) leave such answers empty. Following the dashboard's computation keeps the score equal to the screen.
- **Why not `3/5` in one cell:** spreadsheets read `x/y` as a date. A throwaway check imported `1/2`, `3/5`, `0/4` and `12/12` through LibreOffice's CSV filter (en-US): `1/2` became 2026-01-02, `3/5` became 2026-03-05 and `12/12` became 2026-12-12, while `0/4` stayed text. Excel and Google Sheets apply the same date parsing. An integer cell sorts and sums correctly in all three.
- **Score type:** the dashboard reads the activity's score type from `state.feedback.settings.activitySettings`. The CSV does not need it under the requirement that the column appears for every score type.
- **CLASSDASH-116's spec:** its Out of Scope line "Feedback, scores or rubric data in the CSV" no longer holds for the MC Qs Score once this ships. That file is a closed spec, a record of what CLASSDASH-116 decided, so it is left as it is; this spec is where the change is recorded.
- **Cypress:** `cypress/e2e/portal-dashboard/portal-dashboard-download-csv.spec.js` reads the demo download back by header name and checks the first nine headers, so an added column does not break it. The demo data (`js/data/sequence-structure.json`, `activity-structure.json`) includes a scored multiple choice question ("Correct answer(s): a").

## Out of Scope

- Per-question correct or incorrect markers on multiple choice answer cells.
- Manual scores, rubric scores and written feedback in the CSV.
- The student answers report produced by report-service, and any other CSV.
- Changes to how the dashboard computes or shows the score.
- Reproducing with production data.

## Open Questions

### RESOLVED: What does "correct M/C column" mean: the activity's MC Qs Score, per-question correctness, or both?
**Context**: The story's title says "correct M/C column" and its description says "the m/c score column". The dashboard shows a per-activity "MC Qs Score" (correct out of scored). The attached screenshot could not be retrieved to confirm which column Trudi means. CLASSDASH-116 deliberately left per-question correct/wrong markers out, as a possible follow-up.
**Options considered**:
- A) One `Activity <n> MC Qs Score` column per activity, the count correct (recommended: matches "the m/c score column" and the dashboard's MC Qs Score)
- B) Mark each multiple choice answer cell, such as `a (correct)` or `b (incorrect)`
- C) Both A and B

**Decision**: A. Doug identified it as the score column on the current dashboard, and the demo dashboard (`?portal-dashboard`, Activity 1 set to "Use score from autoscored multiple-choice questions") confirmed it: the column after the activity's questions is headed "MC Qs Score", with Jerome Wu at `1/1` and the other students at `0/1`. The per-question correct and incorrect icons are a separate thing in the answer grid. Per-question markers (B) can follow as their own story if teachers ask.

### RESOLVED: Where should the score column go?
**Context**: The dashboard shows the MC Qs Score to the right of the expanded activity's questions. In a sequence there is one score per activity.
**Options considered**:
- A) Directly after each activity's last answer column (recommended: mirrors the dashboard)
- B) After `Progress (%)`, before all answer columns, one per activity
- C) At the far right, after all answer columns

**Decision**: A. It is where the dashboard puts the column (to the right of the expanded activity's last question), and it keeps each score next to its questions in a sequence.

### RESOLVED: Does the classic report's CSV also need the score?
**Context**: The only CSV in portal-report is the dashboard's. The other downloadable CSV teachers and researchers get is report-service's student answers report, a separate repo and format, whose multiple choice correct/wrong markers have never appeared because of a known key mismatch (CLASSDASH-116 Technical Notes).
**Options considered**:
- A) Dashboard CSV only; a separate REPORT story for report-service if needed (recommended)
- B) Both in this story

**Decision**: A. The story's steps reproduce from the dashboard, portal-report has no other CSV, and report-service is a different repo and deploy. If the student answers report needs the score, that is a separate REPORT story.

### RESOLVED: Judgment call: how to write the score in a cell
**Context**: The dashboard shows `3/5`.
**Options considered**:
- A) `3/5`, as on screen
- B) The count correct as an integer, with the denominator in the Prompt row
- C) A percentage

**Decision**: B. `3/5` becomes a date when the file is opened (verified, see Technical Notes). A count keeps the dashboard's number and stays sortable; the Prompt row, which already describes each column, carries the denominator. A percentage would be a number the dashboard never shows.

### RESOLVED: Judgment call: include the column only when the activity's score type is automatic?
**Context**: The dashboard shows the MC Qs Score only for the automatic score type; a teacher can switch an activity to manual, rubric or no score.
**Options considered**:
- A) Only for the automatic score type, as on screen
- B) Whenever the activity has scored multiple choice questions

**Decision**: B. The count is meaningful whatever score is shown, the file then doesn't change with a dashboard setting, and teachers who chose rubric scoring still get the multiple choice result they can't otherwise export.

### RESOLVED: Judgment call: what a student who hasn't started gets
**Context**: The dashboard shows `0/N` (dimmed) for a student who hasn't started.
**Options considered**:
- A) `0`
- B) An empty cell

**Decision**: A. It matches the dashboard's number, and the existing `Answered` and `Progress (%)` columns already tell not-started from wrong.

## Self-Review

Roles: Teacher, QA Engineer, Senior Engineer, Education Researcher. Findings below were checked against the code; one was fixed in place.

### QA Engineer

#### RESOLVED: Required, unsubmitted multiple choice answers count toward the dashboard's score but are hidden in the CSV's answer cells
`getAutoScore` reads `correct` with no `submitted` check, while `buildDashboardCsvRows` (and the dashboard grid, `answer.tsx`) leave an unsubmitted answer to a required question empty. The requirements didn't say which rule the score follows. Fixed in place: a requirement now says the score follows the dashboard, so the CSV and the screen never disagree on the number. None of the demo or test data has a required multiple choice question, so this is an edge case.

### Senior Engineer

No confirmed findings. The dashboard and the CSV read the same sequence tree (`getSequenceTree`) and the same answers (`getAnswersByQuestion`), with the same `visible` flags, so "computed the same way" holds if the count is shared rather than copied.

### Teacher

No confirmed findings.

### Education Researcher

No confirmed findings. Researcher downloads are always anonymized; the score column holds a count only.

### Second review (QA Engineer, Product Manager)

Checked against the story's scope (make the dashboard's MC score available in the downloadable CSV) and the code at HEAD. No requirement goes beyond the story or the decisions already settled; the Anonymize line restates existing behavior rather than adding any.

#### RESOLVED: Background's test count is stale
Background says a throwaway test confirmed the cause and "the other 12 tests pass". `test/util/dashboard-csv_spec.ts` at HEAD has 18 tests, so 17 others, not 12. The sentence also narrates how the cause was found rather than what the next engineer needs. Resolved: the throwaway-test narration is gone; Background keeps the finding.

### Third review (Spreadsheet user, Scope auditor)

No confirmed findings. Each requirement traces to the story (the dashboard's MC score in the downloadable CSV) or to a settled decision, and the Background and Technical Notes claims were rechecked against the code: `StudentAnswers` reads the same `getSequenceTree` activities and `getAnswersByQuestion` answers as the CSV, a hidden activity has no visible questions (activity visibility derives from its questions in `getActivityTrees`) so it gets no score column, and `csvCell` writes a `0` count as `0`. The one testing gap found (the "every score type" requirement has no test) is recorded in implementation.md's third review.
