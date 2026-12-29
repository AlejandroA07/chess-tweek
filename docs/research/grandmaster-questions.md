# Grandmaster questions and the order of thinking

Researched on 2026-11-30 for the owner's request to investigate what grandmasters ask themselves, in what order, and what should inform Thinking Practice.

This is research, not a feature decision. It was written for Thinking Practice, which has since been retired, and was moved here on 2026-12-25 from the old `docs/planning/` folder. It now informs the review questions in the game view (issue #228) and the questions beside every puzzle, Guided Reasoning's until 2026-12-29 (`frontend/src/shared/ui/questionGroups.ts`). The owner wants untimed reasoning practice. Nothing here adds a speed target.

## Main finding

The inspected primary sources support **recurring questions and conditional priorities**, not one literal script that all grandmasters recite in the same order. Some grandmasters teach a short move-safety routine; others teach positional questions for finding a plan; others teach calculation techniques. Those are related tools, not interchangeable complete algorithms.

The most useful distinction for the owner's concern is between understanding the position **after the opponent's actual move** and examining the position **after one's own hypothetical candidate**. Checking danger in the first position does not establish safety in the second. A third task is comparing the positions reached at the ends of candidate lines. The training recommendation below keeps these tasks separate.

## What actual grandmasters publish

The order column describes the cited teaching presentation. It is not a measurement of the author's every thought in tournament play. All summaries are paraphrases.

| Source | Published emphasis/order | What the source does not establish |
|---|---|---|
| GM Noël Studer, move routine | Opponent's last-move effects; own forcing candidates; opponent's response before committing. | An exhaustive positional-analysis algorithm. |
| GM Igor Smirnov, three questions | Opponent's intention; position changes, including opportunities; consequences of the intended move. | That these topics are strictly separate chronological mental stages. |
| GM Jacob Aagaard, 2011 positional column | Weaknesses; opponent's idea; worst-placed piece, examining relevant features on both sides. | That this numbered exercise guide replaces concrete calculation. |
| GM Avetik Grigoryan, planning method | Their problems; own problems; area of strength; piece improvement; exchanges; their plan; further progress. | A controlled test proving this planning order superior to other orders. |
| GM Artur Yusupov, calculation teaching | Generate alternatives, compare and calculate; avoid premature stopping or overlooking choices after forced play. | A fixed numbered every-move questionnaire. |

### Studer: incoming move, own idea, outgoing safety

Studer's own article first directs attention to threats, manoeuvres, and weaknesses associated with the opponent's move. It then considers one's own ideas, listing checks, captures, and threats in that order. Before execution, it asks what the opponent could do in response. This is especially relevant to a player who acts on their own idea without updating for the opponent. Its claims of effectiveness are coaching experience, not trial results. See [How To Think During A Chess Game](https://nextlevelchess.com/how-to-think-during-a-chess-game/).

In his separate planning article, Studer explicitly says that he does not have a universal sequential strategic procedure. He discusses whether queen exchanges benefit a side, improving an ineffective piece, and anticipating the opponent's desired plan. Those are useful questions when tactics do not supply a clear direction, not evidence that every position requires the same strategic checklist. See [Find A Plan In Any Position](https://nextlevelchess.com/plan-2/).

### Smirnov: intention and change are related, but not identical

Smirnov's public lesson presents opponent intention, what changed, and what follows one's move. The change question covers resources the opponent may have conceded, not only threats to defend against. The final question looks forward from one's own candidate. This is a compact coaching framework, not evidence of a universal grandmaster sequence. Its promotional improvement claims should not be adopted as established outcomes. See [3 Rules That Will Change Your Chess Thinking System Forever](https://chess-teacher.com/change-your-chess-thinking-system/).

### Aagaard: questions guide attention and candidate discovery

In Aagaard's own December 2011 column, the printed order is weaknesses, opponent idea, then worst-placed piece. He asks readers to consider weaknesses and piece placement for both sides, and allows that different subsets of the three may matter in different examples. This is a positional exercise method. See [Positional Exercises, printed p.23 in the publisher's magazine sample](https://www.newinchess.com/media/wysiwyg/product_pdf/7054.pdf).

Separately, Aagaard's *Calculation* excerpt values Kotov's idea of considering candidate options while explicitly rejecting mechanical tree thinking. He treats searching for additional moves and ideas as a creative tool. That directly cautions against presenting rigid, exhaustive branch traversal as the one grandmaster method. See [Grandmaster Preparation: Calculation, printed p.16](https://www.newinchess.com/media/wysiwyg/product_pdf/7281.pdf).

### Grigoryan: a broader planning survey

Grigoryan's publicly explained seven-question method surveys the themes summarized in the table, then addresses those that have useful answers. The article explicitly connects tactics and strategy. Its self-reported student results are not controlled evidence, and its presentation order should not be converted into a requirement to answer seven strategic questions before responding to an urgent check. See [The 7Q Method, especially the question headings and “7Q Method in practice”](https://chessmood.com/blog/7q-method-chess-planning).

### Yusupov: calculation can require going back

The public introduction to Yusupov's calculation lecture identifies overlooking candidates, stopping after finding a satisfactory line, ending calculation too early, insufficient comparison, and failing to notice that a choice has appeared after forced moves. This supports reopening the search when the position demands it. It does not prescribe calculating all possibilities to a fixed depth. Only the public introduction is used here, not the paid lectures. See [Calculate Like a Grandmaster, “Typical Calculation Mistakes”](https://www.modern-chess.com/course/calculate-like-a-grandmaster/56509/?theme=1).

### An important trainer who was not a grandmaster

[IM Mark Dvoretsky](https://www.europechess.org/wp-content/uploads/2016/09/ECU-NEWSLETTER-September-2016.pdf)'s direct interview describes prophylactic thinking as understanding what the opponent wants and then deciding whether it needs prevention. Recognizing an idea does not automatically dictate passive defence. He emphasizes practical skills, serious attempts, and subsequent discussion of the approach. This is relevant to the question sequence but must not be presented as the words of a GM. See [Dvoretsky's final interview, Part III, prophylaxis and exercise-feedback questions](https://en.chessbase.com/post/mark-dvoretsky-s-final-interview-part-iii). Similarly, [Dan Heisman identifies himself as a national master and FIDE candidate master](https://www.danheisman.com/about-dan.html), and [Jeremy Silman was an international master](https://new.uschess.org/news/im-jeremy-silman-1954-2023); neither should be labelled a grandmaster.

## Teaching advice versus observed thinking

Connors, Burns, and Campitelli studied 22 players, including six GMs, using think-aloud analysis of two positions. Masters searched faster than the lower groups. Importantly, participants were asked to verbalize what they were thinking, not explain or justify it. The study investigated search characteristics, not adherence to a numbered question list. Its small sample and two tasks do not establish universal thought order. See [the original 2011 study, especially Methods](https://onlinelibrary.wiley.com/doi/10.1111/j.1551-6709.2011.01196.x).

Moxley, Ericsson, Charness, and Krampe compared initially proposed and final choices in tactical problems. Both stronger and weaker tournament players improved their choices after deliberation. This supports examining and possibly revising an initial candidate. It did not test a checklist intervention, all phases of actual games, or whether longer thought always improves an individual decision. See [the original 2012 paper, DOI 10.1016/j.cognition.2012.03.005](https://clinica.ispa.pt/sites/default/files/3_-_the_role_of_intuition_and_deliberative_thinking_in_experts_superior_tactical_decision-making.pdf).

Consequently, a coached explanation exercise and an observation of natural GM thinking are different kinds of evidence. A learner may benefit from explicit questions even when an experienced player recognizes a relationship without consciously naming it. Conversely, a polished explanation written after a game is not a recording of every thought during it. The inspected evidence does not justify claims that GMs always calculate a set number of moves, never return to an earlier line, or repeat identical words on every turn.

## An order worth practising

The following is an original synthesis for this owner, **not an attributed GM algorithm**. It keeps the four categories Thinking Practice used (Read, Choose, Test, Verify) while making their questions more precise. The order follows dependencies: first establish what position exists, then test moves that would change it, then compare their consequences.

| Existing category | Proposed question | A concrete answer should contain |
|---|---|---|
| **Read** | What changed, and am I in check? | The move's actual effects: an attack, an opened line, a removed defender, or another relevant change. |
| **Read** | What can each side do now that matters immediately? | A real threat or opportunity, with enough of a line to distinguish it from a harmless attack. “Nothing urgent identified” may be appropriate. |
| **Choose** | Which useful candidate should I investigate? | Its purpose: meet danger, use an opportunity, or improve the position. Quiet-position subquestions can help here. |
| **Test** | After this candidate, what is their strongest reply and my answer? | The opponent's resource in the resulting position, including checks, captures, counter-threats, or a quiet defensive move when relevant. |
| **Test** | What position results, and how does it compare with another candidate? | Material, king safety, activity, or another decisive feature; more investigation when the line is unsettled. |
| **Verify** | What does the move I am actually about to play expose? | Destination safety, newly undefended responsibilities, and opened lines. Repeat if the intended move changes. |

These are not six equally long essays. Initially, the app can teach one relationship at a time; a developed practice decision can connect them. The owner should have enough time to reason, but no reward for producing more words or spending longer.

### Branch according to the position

- **In check or facing a concrete immediate danger:** consider legal ways to meet it, including active responses and counterplay. Do not insist on finishing a planning survey before investigating the urgent issue.
- **A forcing opportunity appears:** examine it concretely. A check or capture is a candidate, not an instruction to play it. An apparently hanging piece may be defended by a tactic.
- **No immediate tactical issue supplies direction:** inspect weaknesses on both sides, pieces that can improve, the opponent's plan, and relevant exchanges or pawn changes. Use those answers to generate candidates, then test them.
- **A candidate fails:** return to the real starting position and consider another idea. Do not remain mentally committed to a favourite move or continue from a position reached only in imagination.
- **A line remains tactically unstable:** continue or reject it as unresolved rather than announcing success at the first favourable capture. Depth depends on what must be established, not a fixed “three moves ahead” quota.

This branching is the proposal's main answer to the ordering question: maintain a dependable starting routine, while allowing calculation and evaluation to send the player back to earlier choices. The source methods support the component concerns; no comparative experiment here proves this precise branching design optimal.

## Two opponent questions that must not be conflated

“What would they do if they could move again?” examines the **current** position to uncover threats and plans. It is an analytical hypothetical, not a legal pass move to insert into a game. “What would they do after my candidate?” examines a **different** position. My candidate might block a line, remove a defender, create a tactical resource, or leave something unprotected.

For example, the opponent's current direct attack might be adequately defended. Moving its defender could make the same attack decisive. Equally, a candidate countercheck may change which opponent actions are legal. The app should display or clearly identify which position a question concerns; otherwise the learner can answer a sensible question about the wrong board state.

It should also distinguish a move's assumed intention from its objectively available consequences. The opponent may overlook their best resource, and a move can accidentally concede an opportunity. Practice should investigate the board rather than depend on guessing another person's mental plan.

## Implications for the app

These are research recommendations for the owner to consider, written for Thinking Practice. They apply equally to the game view's review questions (#228) and to Guided Reasoning:

1. Keep the four familiar category names, but teach the difference between incoming change, a hypothetical reply, and evaluation at the end of a line.
2. Use quiet-position planning questions within Choose, rather than adding every GM's checklist to every move.
3. Give exercises with a valid “no immediate threat” answer, a harmless apparent threat, a quiet best defence, and a natural-looking candidate that fails. The player needs to learn discrimination, not always find an announced tactic.
4. Record the candidate before asking about its reply, and permit revision. After revision, ask whether the old safety reasoning still applies.
5. Feedback should identify a missed relationship or refuting line. Remembering the question order, answering accurately, and choosing a sound move are separate observations.
6. Preserve untimed practice and optional reduced prompts. The intended habit is starting and applying the routine; the actual position still requires thought.

The inspected coaching sources provide a credible vocabulary and several useful orderings. The empirical evidence supports a role for recognition, selective search, and deliberation; it does not identify a single best script. A small, well-explained pilot is a better-supported next step than presenting any synthesized list as “the questions all grandmasters ask.”

## Source limitations

Public, first-party lessons, publisher samples, and original studies were used. The Quality Chess *Positional Play* excerpt URL returned 403 when opened, so its inaccessible interior was not reconstructed from third-party summaries; Aagaard's directly readable 2011 column is used for its published order. No unauthorized full-book reposts or paid course contents were needed. Commercial authors' improvement claims were treated as coaching claims, not causal findings. This was a targeted research review, not an exhaustive systematic review of all grandmaster methods or chess cognition.
