/**
 * The questions Guided Reasoning shows beside the board: what to ask before a move, in the order a
 * careful player asks them. They extend the Read, Choose, Test, Verify routine with the checks a
 * hard position needs, so they still help when the move will not come. Guided Reasoning and the
 * Thinking Guide show them; six come from the retired course's lessons (docs/planning/15-thinking-guide.md, decision 14).
 */
export type QuestionGroup = { key: string; title: string; questions: string[] }

export const REASONING_QUESTIONS: QuestionGroup[] = [
  {
    key: 'changed',
    title: 'What changed?',
    questions: [
      "What did my opponent's last move attack or threaten?",
      'What did it stop defending, and which lines did it open or close?',
      'What does my opponent want to play next if I do nothing?',
      'Was that move a mistake I can punish?',
    ],
  },
  {
    key: 'safety',
    title: 'Safety',
    questions: [
      'Am I in check, or is any of my pieces attacked?',
      'Which of my pieces are undefended, or defending too much?',
      'How safe is my king: open lines, weak squares, the back rank?',
      "How safe is my opponent's king?",
      'Can I answer a threat with an active move, or a stronger threat of my own?',
    ],
  },
  {
    key: 'forcing',
    title: 'Checks, captures, threats',
    questions: [
      'Which checks do I have, even the ones that look silly?',
      'Which captures do I have, and what does each win or lose?',
      'Which threats can I make: mate, the queen, an undefended piece?',
      'Which enemy pieces are undefended, pinned, overloaded, or trapped?',
      'Are two enemy pieces lined up or a knight jump apart: fork, pin, skewer?',
      'Can I remove a defender, or drive a piece away from what it guards?',
    ],
  },
  {
    key: 'candidates',
    title: 'Candidates',
    questions: [
      'What are my two or three candidate moves?',
      'Which of my pieces is doing least, and where would it be best?',
      'What is the position asking for: attack, defence, or a better piece?',
      'Is there a move I rejected too quickly because it gives up material?',
      'If no forcing move works, which active move improves my position?',
    ],
  },
  {
    key: 'calculate',
    title: 'Calculate',
    questions: [
      "For each candidate, what is my opponent's most forcing reply?",
      'How do I answer that reply, and where does the line end?',
      'Is there an in-between move for either side?',
      'Can my opponent counter-attack something more valuable?',
      'Does my follow-up still work after their best reply?',
      'At the end of the line, who is better: material, king safety, activity?',
    ],
  },
  {
    key: 'verify',
    title: 'Before I move',
    questions: [
      'Is the square I am moving to safe?',
      'What does the moving piece stop defending? Which lines open?',
      'Is there a better version: another piece or move order?',
      'Does my move open a line to my king or queen?',
      'If I changed my mind, did I check the new move again?',
      'After one last look, can I play it without hesitating?',
    ],
  },
]

export const QUESTION_COUNT = REASONING_QUESTIONS.reduce((total, group) => total + group.questions.length, 0)
