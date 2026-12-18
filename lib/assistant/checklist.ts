import type { ChecklistItem } from "./types";

/**
 * Deterministic "good brief" checklist. It always runs (even when the model is
 * unavailable), so the assistant panel stays useful in fallback mode.
 */

const SUBJECT_PATTERN =
  /\b(maths?|mathematics|methods?|specialist|general\s+maths?|further\s+maths?|english|eal|literature|chemistry|biology|physics|psychology|accounting|economics|business(?:\s+management)?|legal\s+studies|history|geography|computing|informatics|software(?:\s+development)?|algorithmics|data\s+science|science|humanities?|vce|ucat|atar|vtac|seas)\b/i;

const TOPIC_PATTERN =
  /\b(calculus|differentiation|derivatives?|integrals?|integration|chain rule|functions?|graphs?|algebra|probability|statistics|vectors?|matrices|matrix|networks?|trigonometry|geometry|essays?|text response|creative|argument|analysis|comprehension|organic|stoichiometry|electrochemistry|redox|titration|genetics?|cells?|evolution|homeostasis|immunity|motion|fields?|electricity|circuits?|waves?|optics|memory|learning|sleep|stress|research methods|verbal reasoning|decision making|quantitative reasoning|situational judgement|bivariate|hypothesis testing|mechanics|complex numbers|proof)\b/i;

const GOAL_PATTERN =
  /\b(help|understand|understanding|explain|explanation|improve|improving|prepare|preparing|preparation|practi[cs]e|practi[cs]ing|revise|revising|revision|review|feedback|check|go through|work through|plan|planning|strategy|strategies|confidence|get better|better at|ready for|learn|master|structure|approach|how to|why)\b/i;

const CONTEXT_PATTERN =
  /\b(tried|try(?:ing)?|attempt(?:ed|s|ing)?|stuck|confused|confusing|don'?t (?:get|understand)|do not (?:get|understand)|not sure|struggl\w*|mistake\w*|wrong|failed|keeps? getting|keep getting|practi[cs]ed|been using|using|past (?:paper|exam)s?|homework|draft|working (?:on|through)|did badly|lost marks|got wrong|already)\b/i;

export function buildChecklist(brief: string): ChecklistItem[] {
  const text = brief.trim();
  const wordCount = text ? text.split(/\s+/).length : 0;

  const hasSubject = SUBJECT_PATTERN.test(text);
  const hasTopic =
    wordCount >= 8 || text.includes("?") || TOPIC_PATTERN.test(text);
  const hasGoal = GOAL_PATTERN.test(text);
  const hasContext = CONTEXT_PATTERN.test(text);

  return [
    hasSubject
      ? {
          id: "subject",
          status: "good",
          label: "Names a subject or course",
        }
      : {
          id: "subject",
          status: "improve",
          label: "Add the subject or course",
          hint: "For example, Mathematical Methods 1/2, VCE English or UCAT.",
        },
    hasTopic
      ? {
          id: "topic",
          status: "good",
          label: "Describes a specific topic or task",
        }
      : {
          id: "topic",
          status: "improve",
          label: "Name the topic or task",
          hint: "For example, chain rule questions, an essay draft or UCAT timing.",
        },
    hasGoal
      ? {
          id: "goal",
          status: "good",
          label: "Says what you want from the session",
        }
      : {
          id: "goal",
          status: "improve",
          label: "Say what you want from the session",
          hint: "For example, explain a concept, work through questions or plan revision.",
        },
    hasContext
      ? {
          id: "context",
          status: "good",
          label: "Shares what you've tried or where you're stuck",
        }
      : {
          id: "context",
          status: "improve",
          label: "Mention what you've tried or where you're stuck",
          hint: "For example, a past SAC question, a draft paragraph or a topic that isn't clicking.",
        },
  ];
}
