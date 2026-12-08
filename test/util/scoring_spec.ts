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
