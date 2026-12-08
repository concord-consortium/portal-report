# Implementation Plan: Add the MC Qs Score to the Dashboard's Downloadable CSV

**Jira**: https://concord-consortium.atlassian.net/browse/CLASSDASH-127
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

### Share the MC Qs Score count and label between the dashboard and the CSV

**Summary**: Move the dashboard's correct-answer count out of the private `StudentAnswers.getAutoScore` into `js/util/scoring.ts`, next to `getScoredQuestions`, and move the "MC Qs Score" label into `scoring-constants.js`. The dashboard renders the same output as before; the next step reuses both, so the CSV and the screen have one source of truth for the number and the label.

**Files affected**:
- `js/util/scoring.ts`: add `countCorrectAnswers`
- `js/util/scoring-constants.js`: add `AUTOMATIC_SCORE_LABEL_LINES`
- `js/components/portal-dashboard/student-answers.tsx`: `getAutoScore` calls `countCorrectAnswers`
- `js/components/portal-dashboard/level-viewer.tsx`: `scoreTypeLabels[AUTOMATIC_SCORE]` built from `AUTOMATIC_SCORE_LABEL_LINES`
- `test/util/scoring_spec.ts` (new): tests for `getScoredQuestions` and `countCorrectAnswers`

**Estimated diff size**: ~70 lines

`js/util/scoring-constants.js`, after `AUTOMATIC_SCORE`:

```js
// The dashboard shows this label on two lines; the CSV joins them with a space.
export const AUTOMATIC_SCORE_LABEL_LINES = ["MC Qs", "Score"];
```

`js/util/scoring.ts`, after `getScoredQuestions`:

```ts
// Counts answers marked correct among the given questions, submitted or not; pass getScoredQuestions(activity) for the MC Qs Score.
export const countCorrectAnswers = (scoredQuestions: List<any>, answers: Map<any, any>, student: Map<any, any>): number =>
  scoredQuestions.filter((question: any) => answers.getIn([question.get("id"), student.get("id"), "correct"])).count();
```

`js/components/portal-dashboard/student-answers.tsx`, `getAutoScore`:

```ts
// before
const scoredQuestions = getScoredQuestions(activity);
const questionsWithCorrectAnswer = scoredQuestions.filter(
  (question: any) => answers.getIn([question.get("id"), student.get("id"), "correct"])
);
const correctQuestionCount = questionsWithCorrectAnswer.count();

// after
const scoredQuestions = getScoredQuestions(activity);
const correctQuestionCount = countCorrectAnswers(scoredQuestions, answers, student);
```

Add `countCorrectAnswers` to the existing `../../util/scoring` import.

`js/components/portal-dashboard/level-viewer.tsx`:

```tsx
// before
[AUTOMATIC_SCORE]: <>MC Qs<br/>Score</>
// after
[AUTOMATIC_SCORE]: <>{AUTOMATIC_SCORE_LABEL_LINES[0]}<br/>{AUTOMATIC_SCORE_LABEL_LINES[1]}</>
```

Add `AUTOMATIC_SCORE_LABEL_LINES` to the existing `../../util/scoring-constants` import.

`test/util/scoring_spec.ts` (new). The fixture has two scored questions so a count that keeps only the last match fails, three students with different counts so a constant fails, and a hidden scored question and an unscored one so a filter that drops `visible` or `scored` fails:

```ts
import { fromJS, Map } from "immutable";
import { countCorrectAnswers, getScoredQuestions } from "../../js/util/scoring";

const activity = fromJS({
  questions: [
    { id: "mc1", type: "multiple_choice", scored: true, visible: true },
    { id: "mc2", type: "multiple_choice", scored: true, visible: true },
    { id: "mc_hidden", type: "multiple_choice", scored: true, visible: false },
    { id: "mc_unscored", type: "multiple_choice", scored: false, visible: true },
    { id: "or1", type: "open_response", visible: true },
  ]
});
const answers = fromJS({
  mc1: { s1: { correct: true }, s2: { correct: true }, s3: { correct: false } },
  mc2: { s1: { correct: true }, s2: { correct: false } },
  mc_hidden: { s1: { correct: true }, s2: { correct: true }, s3: { correct: true } },
  mc_unscored: { s3: { correct: true } },
}) as Map<string, any>;
const student = (id: string) => fromJS({ id }) as Map<string, any>;

describe("getScoredQuestions", () => {
  it("keeps only the visible, scored multiple choice questions", () => {
    expect(getScoredQuestions(activity).map((q: any) => q.get("id")).toArray()).toEqual(["mc1", "mc2"]);
  });
});

describe("countCorrectAnswers", () => {
  const scored = getScoredQuestions(activity);
  it("counts the student's correct answers across the scored questions", () => {
    expect(["s1", "s2", "s3"].map(id => countCorrectAnswers(scored, answers, student(id)))).toEqual([2, 1, 0]);
  });
  it("is 0 for a student with no answers", () => {
    expect(countCorrectAnswers(scored, answers, student("s4"))).toBe(0);
  });
});
```

The dashboard's existing coverage stays green: `cypress/e2e/portal-dashboard/portal-dashboard-activity-score.spec.js` checks the "MC Qs" / "Score" header and a `0/1` score cell.

---

### Add an MC Qs Score column per activity to the dashboard CSV

**Summary**: In `buildDashboardCsvRows`, generalize a column from "a question's answer" to "a function of the student", collect columns per activity, and after each activity's answer columns add its score column when the activity has visible scored multiple choice questions. Update the unit and Cypress tests.

**Files affected**:
- `js/util/dashboard-csv.ts`: column type, per-activity loop, score column
- `test/util/dashboard-csv_spec.ts`: headers, Prompt row, empty-row test, new score test
- `cypress/e2e/portal-dashboard/portal-dashboard-download-csv.spec.js`: score assertions on the demo download

**Estimated diff size**: ~110 lines

`js/util/dashboard-csv.ts`:

Imports:

```ts
import { countCorrectAnswers, getScoredQuestions } from "./scoring";
import { AUTOMATIC_SCORE_LABEL_LINES } from "./scoring-constants";
```

Replace `IAnswerColumn` with a column whose cell takes the student. `AnswerCell`, `safely` and the per-type cell functions stay as they are:

```ts
interface IColumn {
  header: string;
  prompt: string;
  correctAnswer: string;
  cell: (student: Map<string, any>) => Cell;
}
```

Split the visibility filter so it can be applied per activity:

```ts
const getVisibleQuestions = (activity: Map<string, any>): List<Map<string, any>> =>
  activity.get("questions").filter((q: Map<string, any>) => q.get("visible"));

const getVisibleActivityQuestions = (sequenceTree: Map<string, any>): List<List<Map<string, any>>> =>
  sequenceTree.get("children").map(getVisibleQuestions);
```

In `buildDashboardCsvRows`, replace the `answerColumns` loop:

```ts
const columns: IColumn[] = [];
sequenceTree.get("children").forEach((activity: Map<string, any>, activityIndex: number) => {
  const activityLabel = `Activity ${activityIndex + 1}`;
  getVisibleQuestions(activity).forEach(question => {
    const label = `${activityLabel} Q${question.get("questionNumber")}`;
    const prompt = `Q${question.get("questionNumber")}: ${promptText(question)}`;
    const correctAnswer = question.get("type") === "multiple_choice" ? correctAnswerText(question) : "";
    columnsForQuestion(question, report.get("sourceKey")).forEach(([suffix, answerCell]) => {
      const cell = safely(answerCell);
      columns.push({
        header: `${label}${suffix}`, prompt, correctAnswer,
        cell: student => {
          const answer = answers.getIn([question.get("id"), student.get("id")]) as Map<string, any> | undefined;
          // An unsubmitted answer to a required question isn't shown, as in the dashboard.
          if (!answer || (question.get("required") && !answer.get("submitted"))) {
            return "";
          }
          return cell(answer, question, student);
        }
      });
    });
  });

  // The dashboard's MC Qs Score, as a count: "3/5" in a cell opens as a date in spreadsheets.
  const scoredQuestions = getScoredQuestions(activity);
  if (scoredQuestions.size > 0) {
    columns.push({
      header: `${activityLabel} ${AUTOMATIC_SCORE_LABEL_LINES.join(" ")}`,
      prompt: `Correct out of ${scoredQuestions.size} scored multiple choice question(s)`,
      correctAnswer: "",
      cell: student => countCorrectAnswers(scoredQuestions, answers, student)
    });
  }
});
```

The header, Prompt and Correct answer rows map over `columns` instead of `answerColumns`, and each student row's cells become `columns.map(column => column.cell(student))`. `activityQuestions` and `visibleQuestions` stay as they are for the Questions, Answered and Progress (%) columns, so those numbers don't change.

`test/util/dashboard-csv_spec.ts`:

- `ANSWER_HEADERS`: insert `"Activity 1 MC Qs Score"` after `"Activity 1 Q8"`. Activity 2's only multiple choice question has no correct choice, so it gets no score column; the header test then also guards "no column without scored questions".
- Prompt row test: insert `"Correct out of 1 scored multiple choice question(s)"` after `"Q8: Record and type"`.
- "leaves every answer cell empty for a student with no answers": every cell except the score column is `""`, and the score column is `0`.
- New test:

  ```ts
  it("gives each activity's MC Qs Score as the number of scored questions answered correctly", () => {
    const score = column("Activity 1 MC Qs Score");
    expect([armstrong[score], galloway[score], jenkins[score]]).toEqual([0, 0, 1]);
    expect(correctRow[score]).toBe("");
  });
  ```

  The fixture's one scored question has Jenkins right (`a`), Galloway wrong (`b`) and Armstrong unanswered, so a constant or an answered-count fails. The multi-question count is covered by `scoring_spec.ts`.
- New test, for the requirement that the score follows the dashboard when a required answer isn't submitted. Making the scored question required hides every unsubmitted answer to it, so Jenkins' answer cell goes empty while his score stays 1; adding a `submitted` check to the count fails it:

  ```ts
  it("counts a correct answer to a required question that isn't submitted, as the dashboard does", () => {
    const required = makeState().setIn(["report", "questions", "multiple_choice_1", "required"], true);
    const row = buildDashboardCsvRows(required)[5];
    expect(row[column("Activity 1 Q2")]).toBe("");
    expect(row[column("Activity 1 MC Qs Score")]).toBe(1);
  });
  ```
- New test, for the requirement that the column appears whatever score type the teacher chose. The other fixtures have no `feedback` state, so every activity defaults to the automatic score type; this one sets Activity 1 to no score, and fails if the column is gated on the score type, as the dashboard's score column is:

  ```ts
  it("has the score column whatever score type the teacher chose for the activity", () => {
    const noScore = makeState().setIn(["feedback", "settings", "activitySettings", "activity_1"], fromJS({ scoreType: "none" }));
    expect(buildDashboardCsvRows(noScore)[0]).toContain("Activity 1 MC Qs Score");
  });
  ```
- Unchanged and still passing: the Correct answer row filter (the score's cell is `""`), "leaves Progress (%) empty when no questions are visible" (hiding every question hides the scored one, so the header is the student headers alone), and the single-activity test (activity 2 has no scored question).

`cypress/e2e/portal-dashboard/portal-dashboard-download-csv.spec.js`, inside "downloads the class's answers from the header button": in the demo sequence, Activity 1's one scored question (`multiple_choice_22`) is answered correctly by Jerome Wu and wrongly by John Jenkins, and Activity 2 has no scored question.

```js
expect(cellOf(rows[1], "Activity 1 MC Qs Score")).to.equal("Correct out of 1 scored multiple choice question(s)");
expect(cellOf(studentRow("Wu, Jerome"), "Activity 1 MC Qs Score")).to.equal("1");
expect(cellOf(jenkins, "Activity 1 MC Qs Score")).to.equal("0");
expect(header).not.to.include("Activity 2 MC Qs Score");
```

## Open Questions

<!-- Implementation-focused questions only. Requirements questions go in requirements.md. -->

### RESOLVED: Judgment call: share the count, or compute it again in the CSV?
**Options considered**:
- A) Compute the count inline in `dashboard-csv.ts`
- B) Extract `countCorrectAnswers` and use it in both places

**Decision**: B. The requirement is that the CSV and the screen always agree; one function makes that true by construction, and the extraction is three lines.

### RESOLVED: Where the "MC Qs Score" text lives
**Options considered**:
- A) Hardcode `"MC Qs Score"` in `dashboard-csv.ts`
- B) A shared constant used by `level-viewer.tsx` and the CSV

**Decision**: B. A display label hardcoded next to the label map it copies is a known review finding in this codebase; the constant is in `scoring-constants.js` beside `AUTOMATIC_SCORE`.

## Self-Review

Roles: commit reviewer, test writer, senior engineer, operator. Each claim was checked against the current code; the plan's code was not applied to the source tree.

### Commit reviewer

No confirmed findings. The first step builds and passes alone: `countCorrectAnswers` and the label constant are new, and the dashboard's output is unchanged. The second step depends only on the first.

### Test writer

No confirmed findings beyond the second review's typing fix below. A throwaway test in stage 4 imported `getScoredQuestions` from `js/util/scoring.ts` and ran it over `getSequenceTree` and `getAnswersByQuestion` on the existing CSV fixture, giving 1 scored question in Activity 1, 0 in Activity 2, and counts of 1, 0 and 0 for Jenkins, Armstrong and Galloway. Each new assertion fails for a named mutation: a constant, a count of answered rather than correct questions (Galloway answered wrong), keeping only the last match (two scored questions in `scoring_spec.ts`), and dropping the `visible` or `scored` filter.

### Senior Engineer

No confirmed findings. Immutable's `forEach` stops when a callback returns `false`; every callback in the new loop is a block body that returns nothing, so iteration isn't cut short.

### Operator

#### RESOLVED: Added columns move later columns
In a sequence, each score column shifts every column to its right, so anything that reads the file by column position (rather than by header, as the Cypress test does) sees different positions after this ships. The CSV is recent (it shipped in 4.29.0), so little can depend on positions yet. No change to the plan; listed as a risk.

### Second review (Test writer, Senior Engineer, Release reviewer)

The plan was applied to the source tree as written, checked, and reverted. `npx tsc --noEmit` and ESLint on the five changed files showed no new errors, the full Jest suite passed (48 suites, 277 tests) with the plan's `dashboard-csv_spec.ts` changes, and a download from the demo dashboard (`?portal-dashboard`) had one score column, `Activity 1 MC Qs Score`, between `Activity 1 Q7` and `Activity 2 Q1`, with Wu `1` and every other student `0`, as the planned Cypress assertions expect.

#### RESOLVED: `scoring_spec.ts` as written does not compile, so its suite fails to run
The fixtures pass `fromJS(...)` results straight to `countCorrectAnswers`, whose `answers` and `student` parameters are typed `Map<any, any>`. `fromJS` returns `Collection<unknown, unknown>`, and ts-jest type-checks test files, so the suite fails with TS2345 ("Argument of type 'Collection<unknown, unknown>' is not assignable to parameter of type 'Map<any, any>'") at both `countCorrectAnswers` calls. The Test writer entry above ("can be written against Jest as is") checked `getScoredQuestions`, which takes `any`, but not the new function. Evidence: the plan's test, copied verbatim into a throwaway spec, failed to run; with `answers` and `student` cast `as Map<string, any>` (and `Map` imported from `immutable`) all three tests passed. Resolved: the planned test now imports `Map` and casts `answers` and `student`, and the Test writer entry is corrected.

#### RESOLVED: The CSV first shipped in 4.29.0, not 4.30.0
The Operator entry says "The CSV shipped in 4.30.0, the current release, so little can depend on positions yet." The CLASSDASH-116 merge (`d5de21e`) is an ancestor of the `v4.29.0` tag and not of `v4.28.0`, so the CSV has been released since 4.29.0. The conclusion (few consumers can depend on column positions yet) still holds, on a slightly longer history. Resolved: the Operator entry now says 4.29.0.

### Third review (Mutation tester, Maintainer, Spreadsheet user, Scope auditor)

The plan was applied to the source tree again, checked with Jest and throwaway specs, and reverted. Scope: every step traces to the story's purpose (the dashboard's MC score in the downloadable CSV) or to a settled decision; no drift found. Confirmed: the planned Cypress claim that `portal-dashboard-activity-score.spec.js` checks "MC Qs" and `0/1` (lines 188 and 190), the demo data (Activity 1's only scored question is `multiple_choice_22`, Activity 2 has none), and that `csvCell` writes a numeric `0` as `0`, not an empty cell.

#### RESOLVED: No planned test fails if the score column is gated on the dashboard's score type
The requirement "The score column appears whatever score type the teacher has chosen for the activity (automatic, manual, rubric or none)" has no test. The decision behind it rejected matching the dashboard (show the score only for the automatic type), so a later change toward dashboard parity is a plausible regression. Every planned unit test builds state with no `feedback` key, where `getScoringSettings` defaults an activity with scored questions to `AUTOMATIC_SCORE`, and the Cypress download test never changes the score type. Evidence: with the plan applied, the score guard changed to `scoredQuestions.size > 0 && getScoringSettings(getScoringSettingsInState(state, activity.get("id")), { rubric, hasScoredQuestions: true }).scoreType === AUTOMATIC_SCORE` left all 20 tests in `dashboard-csv_spec.ts` passing. A throwaway spec that set `feedback.settings.activitySettings.activity_1.scoreType` to `manual`, `rubric` and `none` failed all three against the gated guard and passed all four types against the plan's guard. Recommended resolution: add one test to `dashboard-csv_spec.ts`, for example `makeState().setIn(["feedback", "settings", "activitySettings", "activity_1"], fromJS({ scoreType: "none" }))` and expect the header row still to contain `Activity 1 MC Qs Score`. It names the mutation it catches (gating the column on the score type) and needs no other fixture change. Resolved: the test is in the plan's `dashboard-csv_spec.ts` changes.
