# Pattern families: look-alike puzzles back to back

Status: proposed by the owner on 2026-12-13. On 2026-12-14, after trying example families on Lichess, the owner chose decisions 1 and 2 and took the recommendations that became decisions 3 to 6. Seeing the 701 families that Part 1 built, the owner then chose decisions 7 to 9: a Fork family is the forking piece, under Training. On 2026-12-25 the page was renamed Tactic patterns (decision 10). Work still to do is in GitHub issues.

## What the owner asked for

Inside one motif, for example Fork, play several puzzles back to back where the position is relatively the same: the same pieces doing the same thing. Only the noise changes: more pieces on the board, more moves before the pattern, or the pattern on another part of the board.

The pattern ladders of Stage 9, removed on 2026-12-24 (#232), did not do this. A ladder held every puzzle of one Lichess theme ordered by rating, so a knight fork of king and queen can be followed by a pawn fork of two minor pieces. The Lichess theme says "fork" but not which piece forks, what it hits, or how the fork is prepared.

## Definitions

- **Family:** the puzzles of one motif that share a fingerprint. The fingerprint ignores squares, so the same pattern anywhere on the board, and for either colour, is one family.
- **Fork fingerprint:** the moves of the solution up to and including the fork, each written only as its piece, whether it captures, and whether it gives check, followed by the forking piece and the pieces it forks. Examples:
  - "direct, then knight forks king and queen" (the first move is the fork);
  - "queen takes with check, king takes, then knight forks king and queen";
  - "queen checks, rook interposes, queen takes with check, king takes, then knight forks king and queen".
- **Package:** one family within one rating band.
- **Fork family as built (decision 7):** the forking piece only: Knight forks, Queen forks, Rook forks, Bishop forks, Pawn forks, and King forks. The fingerprint above is still computed and stored for every Puzzle.
- **Group (decision 14):** the puzzles of one family that are more alike: by target, or by exact moves. A group has packages and places like a family.

## Owner decisions

1. **Fingerprint (2026-12-14):** the lead-in and the fork, as defined above. A stricter fingerprint, which also fixes where every piece involved stands relative to the fork square, was tried and gave very alike families, but left 42% of the fork puzzles in families of one. The owner chose the looser rule. The strict rule is kept below for later.
2. **Rating bands (2026-12-14):** 1500–1699, 1700–1899, 1900–2099, and 2100–2299. A package holds every puzzle of its family in its band; there is no fixed package size. Since 2026-12-25 (#238) these are the bands of a whole library; when the owner keeps a rating range, the bands are 200 points wide from its lower end. Since 2026-12-26 a whole library is split the same way over every rating (`docs/specs/puzzle-library-filter.md`, decision 9).
3. **Smallest package (2026-12-14):** a package with fewer than 10 puzzles is not shown.
4. **Motifs (2026-12-14):** Fork first. Then Pin, Skewer, and Discovered attack, each with its own fingerprint rules, which name the pieces involved in the same way. Themes without clear piece roles, such as Deflection or Quiet move, were not planned; decision 15 adds them.
5. **Order inside a package (2026-12-14):** fewest pieces on the board first, then the shorter solution, then the lower rating.
6. **Wider fork rules (2026-12-14):** the rules that find the fork are widened in the first part, so that fewer fork-tagged puzzles are left without a family (see "Findings"). As built in Part 1, a fork also counts when the forking piece is taken and the recapture on its square wins more, when the fork gives check and the solution ends in mate (a family of its own), and when the solution ends on the fork. Measured over all Fork puzzles, the share without a family fell from 23.5% to 7.8%. The owner confirmed after Part 1 that a capturing fork move and a fork that wins by mate may be told apart in the fingerprint.
7. **A Fork family is the forking piece (2026-12-14, after Part 1):** with the full fingerprint, Fork alone had 701 families (61 kinds of fork, multiplied by the moves before them), too many to browse. The owner chose to group by the piece that forks, not by what it forks or the moves before it, and to change this later if the puzzles feel too different. On the owner's library this gives six families and 24 packages holding 151,986 Puzzles, 87% of the fork Puzzles rated 1500–2299 (Knight forks 59,193; Queen forks 52,949; Rook forks 14,687; Bishop forks 14,046; Pawn forks 10,780; King forks 331).
8. **Placement (2026-12-14):** Fork families is under Training, with its own card on the Training Dashboard.
9. **Place in a package (2026-12-14):** as in the former pattern ladders, the place moves when a Puzzle is started, so an unfinished Puzzle is skipped until the package is restarted (owner confirmed).
10. **Name (2026-12-25, #234):** the page is called **Tactic patterns**, because Pin, Skewer, and Discovered attack are planned (decision 4) and a fork-only name would soon be too narrow. Inside it, the families keep their names (Knight forks, Queen forks, …). Its address is `#/training/tactic-patterns`; the old `#/training/fork-families` addresses, with or without a family and band, open the same pages. The page's code took the name too when pins joined it (`TacticPatterns`); the backend keeps `PatternFamily…`.

11. **A Pin family is the pinning piece and what the pin does (2026-12-25):** six families: Rook, Queen, and Bishop pins, each split into those that **win** the pinned piece and those that **hold** it, so it cannot take. The owner took this over the pinning piece alone (three families, as for forks) and the pinned piece (five), because winning a pinned piece and using a piece that cannot move are different ideas to spot. In some hold puzzles the pin is only a detail of the attack; the owner knew this when choosing. The keys are `rook-wins`, `rook-holds`, and so on.
12. **A Skewer family is the skewering piece and what it goes through (2026-12-26):** six families: Rook, Queen, and Bishop skewers, each split into those through the **king** and those through **another piece**. The owner took this over the skewering piece alone (three families), because a skewer through the king is a check and forces the reply, while one through another piece is harder to spot and would be lost among the others. The keys are `rook-king`, `rook-piece`, and so on.
13. **A Discovered attack family is the piece behind and what it does (2026-12-26):** six families: Queen, Rook, and Bishop, each split into lines that open an **attack** and those that uncover a **check** (double checks included). The owner took this over the piece that moves away (six families), because the skill is to see what stands behind one's own piece, and because a check forces the reply while an attack leaves a free move. The keys are `queen-attack`, `queen-check`, and so on.

14. **Choose how alike, inside each family (2026-12-26):** a family's page lets the owner split it, instead of one switch for the whole Tactic patterns page, so the lists stay short. The levels are:
    - **All together:** the family as decided above.
    - **By target:** the fingerprint without the moves before the pattern, such as "Knight forks king and queen". For a pin it adds the pinned piece; for a skewer, the piece in front and the piece won; for a discovered attack, the piece that moves away, the piece attacked, and whether a check is double.
    - **By exact moves:** the full fingerprint, so also the same moves before the pattern.
15. **Every Lichess tactic (2026-12-26, #265):** the page covers all of Lichess's motifs, advanced themes and mate themes, in three parts: the named mates first, then the other motifs, then the advanced themes. Mate in 1 to 5 are not families, because they give the length and not the pattern. A **named mate** is one family, taken from its Lichess theme, because its name is already one pattern. Inside it, the middle level of How alike is **By pieces** and not By target, since the target is always the king: the piece that mates and the pieces that help it, such as "Rook mates with bishop". The keys are the theme's words, such as `smothered-mate`.
16. **The other motifs (2026-12-26, #265):** each of the ten is one family, like a named mate, and not split into families by piece as forks are, so the page stays short. The split is inside, **By pieces**, with a rule for each motif (see "Other motifs: findings"). The family of "Attacking f2 or f7" has the key `attacking-f-pawn`, because a key holds no digits.
17. **The advanced themes (2026-12-27, #265):** each of the eleven is one family with its own rule for By pieces, like the other motifs (see "Advanced themes: findings"). Discovered check stays a family of its own beside the Discovered attack families, because Lichess tags it separately, also for a double check. With them the page has every Lichess tactic. Migration V64 takes the list of tactics out of the checks of the two large tables, because comparing every row with it took most of an import's last step.

## Shared rules

These follow the Stage 9 decisions, first made for the pattern ladders:

- Only corpus puzzles that pass the library's filter; there are no other quality limits (`docs/specs/puzzle-library-filter.md`, decision 9). Positions are never generated or altered.
- Each package remembers where the owner stopped, and can be restarted. Mastered puzzles are skipped.
- Attempts are ordinary Puzzle attempts, so they update the Training Lists and misses reach Repetition.
- Families are derived data, rebuilt after every puzzle import, never on a request.

## Findings (investigation, 2026-12-13 and 2026-12-14)

From the owner's library, 2026-11-01 snapshot: 456,127 quality-gated Fork puzzles. A throwaway script replayed each solution and applied the fork rule of the Game Review tactic labels (`gamereview` `TacticDetector.fork`): an owner move lands a piece that attacks at least two enemy pieces worth a knight or more, each the king, worth more than the forking piece, or undefended, and the owner later captures on one of those squares.

- All 456,127 puzzles were fingerprinted in about 8 seconds, so rebuilding after an import is cheap.
- The rule found a fork in 348,785 puzzles (76.5%). The rest are mainly forks where the forking piece is captured and the recapture wins, forks that win by mate, and forks where a target is defended or is a pawn. Decision 6 addresses them.
- Fingerprints without rating bands: 284 families by forking piece and targets alone, and about 15,800 with the lead-in.
- With the four rating bands (1500–2299 only): 1,360 packages of 10 or more puzzles, holding 92,530 puzzles; 734 packages hold 20 or more. Packages of 10 or more per band: 494 at 1500–1699, 384 at 1700–1899, 333 at 1900–2099, and 149 at 2100–2299. 139 families have such a package in all four bands.
- Example: "queen takes with check, king takes, then knight forks king and queen" has 892, 489, 347, and 86 puzzles in the four bands.
- Inside one package the noise varies as the owner described: one family runs from a 7-piece endgame to a 24-piece middlegame, with the same five-move solution.

## Pin: findings (2026-12-25)

Lichess tags a Puzzle "pin" when a piece pinned to its king cannot take something it attacks, or cannot get away. The fingerprint (`PinFingerprints`) follows that: the moves up to the pin, the pinning piece, the pinned piece, and whether the pin **wins** the piece or only **holds** it. Pins to a piece other than the king are not tagged by Lichess and are not covered.

Measured on the public Lichess file of 2026-12-25 with the usual quality gates: 230,402 pin Puzzles, 105 without a family. Rated 1500–2299 there are 118,424, with 19,213 full fingerprints:

| Pinning piece | Wins the piece | Holds the piece | Total |
|---|---|---|---|
| Rook | 22,547 | 25,159 | 47,706 |
| Queen | 4,841 | 33,206 | 38,047 |
| Bishop | 20,112 | 12,559 | 32,671 |

By pinned piece: pawn 38,972, queen 32,583, rook 18,048, bishop 16,811, knight 12,010. Decision 11 follows from this table.

## Skewer: findings (2026-12-26)

Lichess tags a Puzzle "skewer" when the solver's bishop, rook, or queen takes a piece through the square that a more valuable piece has just left. The fingerprint (`SkewerFingerprints`) follows that: the moves up to the skewer, the skewering piece, the piece in front, and the piece behind it.

Measured on the public Lichess file of 2026-12-25 with Standard quality and every rating: 79,582 skewer Puzzles, 42 without a family, 7,038 full fingerprints. In brackets, the Puzzles rated 1450–1649:

| Skewering piece | Through the king | Through another piece | Total |
|---|---|---|---|
| Rook | 42,852 (5,580) | 3,383 (867) | 46,235 (6,447) |
| Queen | 18,764 (2,990) | 972 (149) | 19,736 (3,139) |
| Bishop | 8,950 (1,504) | 4,619 (1,374) | 13,569 (2,878) |

By the piece won: rook 46,929, queen 20,675, bishop 6,695, knight 2,876, pawn 2,365. Decision 12 follows from this table.

## Discovered attack: findings (2026-12-26)

Lichess tags a Puzzle "discoveredAttack" when a moving piece uncovers a check from the piece behind it, or opens a line along which the solver takes something on the next move. The fingerprint (`DiscoveredAttackFingerprints`) follows that: the moves up to the one that opens the line, the line's piece, the piece that moved, the piece attacked, and whether it is a check or an attack. Puzzles that Lichess tags only "discoveredCheck" are not covered.

Measured on the public Lichess file of 2026-12-25 with Standard quality and every rating: 196,614 discovered attack Puzzles, 307 without a family, 12,588 full fingerprints. In brackets, the Puzzles rated 1450–1649:

| Piece behind | Opens an attack | Uncovers a check | Total |
|---|---|---|---|
| Queen | 70,493 (11,849) | 18,602 (2,907) | 89,095 (14,756) |
| Rook | 52,274 (8,959) | 19,352 (3,002) | 71,626 (11,961) |
| Bishop | 19,035 (3,353) | 16,551 (2,520) | 35,586 (5,873) |

By the piece that moves away: knight 71,031 (12,259), bishop 56,619 (8,350), pawn 34,147 (5,769), rook 23,575 (4,162), queen 8,902 (1,776), king 2,033 (274). Decision 13 follows from these numbers.

## Choose how alike: findings (2026-12-26)

Measured on the public Lichess file of 2026-12-26 with Standard quality and ratings 1500–1899. Only packages of at least 10 puzzles count. Exact moves leaves out more puzzles, because more of its groups are too small.

| Motif | Puzzles in families | Groups by target, per family | Groups by exact moves, per family | Puzzles in exact groups |
|---|---|---|---|---|
| Fork | 106,373 | 4–39 | 5–274 | 85,469 |
| Pin | 72,945 | 3–5 | 25–145 | 53,293 |
| Skewer | 19,898 | 5–8 | 2–71 | 14,007 |
| Discovered attack | 54,779 | 4–26 | 25–114 | 43,755 |

The groups add about two rows to the package tables for each puzzle in a family. Fingerprints are not computed again.

## Named mates: findings (2026-12-26)

The fingerprint (`MateFingerprints`) is the moves before the mate, the piece that mates, and the kinds of piece that help it. A piece helps when it gives check too, or guards a square next to the king that the mating piece leaves open, which includes protecting the mating piece there. The same rules serve every named mate.

Measured on the public Lichess file of 2026-12-01 with Standard quality and every rating. Of 189,691 mates in all, only 10 have no fingerprint: back rank Puzzles that win material by threatening the mate. A Puzzle with two named mates (3,986 have two or more) is in both families. The groups count only packages of at least 10 Puzzles rated 1500–1899:

| Mate | Puzzles | Groups by pieces | Groups by exact moves |
|---|---|---|---|
| Back rank | 56,105 | 2 | 63 |
| Opera | 27,742 | 11 | 62 |
| Pillsbury's | 26,679 | 19 | 56 |
| Epaulette | 12,274 | 28 | 26 |
| Smothered | 11,864 | 1 | 11 |
| Hook | 6,888 | 5 | 12 |
| Corner | 6,675 | 11 | 19 |
| Triangle | 5,253 | 4 | 10 |
| Anastasia's | 4,967 | 3 | 14 |
| Swallow tail | 4,889 | 5 | 14 |
| Arabian | 4,693 | 2 | 8 |
| Morphy's | 4,473 | 10 | 14 |
| Blind swine | 4,131 | 7 | 9 |
| Kill box | 3,764 | 6 | 10 |
| Dovetail | 3,037 | 4 | 9 |
| Vukovic | 1,965 | 7 | 11 |
| Boden's | 1,730 | 1 | 3 |
| Double bishop | 1,437 | 1 | 1 |
| Balestra | 1,125 | 4 | 5 |

Most named mates are rated below 1600, so the higher bands of the rare ones have no package.

## Other motifs: findings (2026-12-26)

The fingerprint (`MotifFingerprints`) finds each pattern where Lichess's own tagger finds the theme. By exact moves adds the moves before the pattern; for a sacrifice, the moves up to the piece being taken; for a hanging piece and the attacks, the whole solution.

Measured on the public Lichess file of 2026-12-01 with Standard quality and every rating: 1,174,958 motif entries, 231 without a fingerprint. The groups count only packages of at least 10 Puzzles rated 1500–1899:

| Motif | By pieces names | Puzzles | Groups by pieces | Groups by exact moves |
|---|---|---|---|---|
| Sacrifice | the best piece given up, and whether mate follows: "Queen sacrifice, then mate" | 285,633 | 9 | 328 |
| Kingside attack | the pieces the solver moves, and whether mate follows: "Attack with queen and rook, then mate" | 272,913 | 58 | 604 |
| Advanced pawn | the pawn's first move to the last two ranks: "Pawn takes and promotes to a queen" | 218,391 | 6 | 404 |
| Hanging piece | the piece that takes and the piece taken: "Queen takes the hanging rook" | 114,917 | 24 | 291 |
| Exposed king | as Kingside attack | 113,230 | 67 | 290 |
| Queenside attack | as Kingside attack | 50,811 | 44 | 102 |
| Trapped piece | the piece that moves before the trapped one is lost, and the trapped one: "Pawn traps the knight" | 46,391 | 24 | 68 |
| Capturing the defender | the piece that takes, the defender, and what it guarded: "Bishop takes the knight that guards the queen" | 28,198 | 71 | 71 |
| Attacking f2 or f7 | the piece that takes there and the piece taken: "Bishop takes the pawn on f2 or f7" | 22,343 | 17 | 15 |
| Double check | the two pieces that give check: "Knight and rook give double check" | 22,131 | 11 | 34 |

By exact moves reaches fewer puzzles in the wide motifs (11,632 of 38,151 for Exposed king), because their solutions are long and differ more.

An import and a change of ratings compute the missing fingerprints before their last transaction, in batches of 500 Puzzles, because a write waits for the database at most 15 seconds. With 772,192 Puzzles that transaction blocked other writes for 30.4 seconds with the fingerprints inside it, and 11.7 seconds without them (measured on 2026-12-27).

## Advanced themes: findings (2026-12-27)

The fingerprint (`AdvancedThemeFingerprints`) follows Lichess's own tagger, except for zugzwang, which Lichess finds with an engine: there the pattern is the pieces the solver moves, as in the attacks. By exact moves adds the moves before the pattern; for a zugzwang, the whole solution.

Measured as for the other motifs: 854,385 entries, 461 without a fingerprint, and groups of at least 10 Puzzles rated 1500–1899:

| Theme | By pieces names | Puzzles | Groups by pieces | Groups by exact moves |
|---|---|---|---|---|
| Defensive move | the piece, and whether it answers a check: "King answers a check", "Rook makes a quiet last move" | 183,295 | 12 | 409 |
| Deflection | the piece that pulls, the piece pulled away and what it guarded: "Rook pulls the king away from the queen" | 170,964 | 132 | 292 |
| Attraction | the piece offered and the piece lured: "Rook lures the king" | 153,206 | 15 | 109 |
| Quiet move | the piece, and whether mate follows: "Quiet rook move, then mate" | 116,440 | 10 | 128 |
| Discovered check | the piece that moves and the piece that checks: "Knight moves and the rook checks" | 69,066 | 13 | 114 |
| Intermezzo | the in-between move and the piece taken next: "Queen checks first, then the knight is taken" | 46,741 | 62 | 91 |
| Clearance | the piece that moves away and the piece that uses the line: "Knight clears the way for the queen" | 46,483 | 19 | 30 |
| Zugzwang | the pieces the solver moves: "Zugzwang with king and pawn, without mate" | 34,496 | 15 | 91 |
| X-ray attack | the piece that attacks and the piece it attacks through: "Rook attacks through the queen" | 14,980 | 9 | 27 |
| Interference | the piece that steps in, the piece blocked and what it guarded: "Knight blocks the rook that guards the queen" | 14,334 | 44 | 47 |
| Collinear move | the piece and the enemy piece it stays in line with: "Rook stays in line with the queen" | 4,380 | 7 | 8 |

With 772,192 Puzzles, the last transaction of an import blocks other writes for 6.5 seconds with V64, against 11.7 before it with eleven fewer tactics.

## Parts

1. **Fork families, backend.** The fork fingerprint with the wider rules, the derived family and package tables (a migration), the rebuild after import, the account's place per package, and the API. The handoff reports the share of Fork puzzles still without a family.
2. **Fork families, page.** Under Training (decision 8): the six families by forking piece (decision 7), each with its four rating bands and sizes, a package's player with resume and restart, and a card on the Training Dashboard. The backend groups the packages by forking piece in the same part.
3. **Pin, Skewer, and Discovered attack.** One part each: the motif's fingerprint rules and a check of its family sizes, reported to the owner before the motif is shown.
4. **Choose how alike.** The groups inside each family (decision 14).
5. **Every Lichess tactic (decision 15, #265).** The named mates, then the other motifs, then the advanced themes.

## The Tactic patterns pages

Owner decisions 7, 8, and 10 (2026-12-14 and 2026-12-25). They follow the shared tokens and module cards of Openings Puzzles, the closest existing Training page.

- **Training.** Tactic patterns is in the Training sub-menu and on the Training Dashboard after Openings Puzzles: Practice positions, Play Stockfish, Guided Reasoning, Openings Puzzles, Tactic patterns. The dashboard shows the five cards two by two, the last one centred. The card's status line is "64 families of forks, pins, skewers, discovered attacks, other motifs, advanced themes and named mates" (or "No tactic patterns yet"). The pages need the Lichess connection, because the place is kept per account, and are titled "Tactic patterns" in the page title, with no eyebrow or introduction at the top.
- **The Tactic patterns page** (centred like a dashboard) opens with "Back to Training dashboard", then a section per motif, "Forks", "Pins", "Skewers" and "Discovered attacks", then one each for the "Other motifs", the "Advanced themes" and the "Named mates", each with the shared dashboard cards, one per family, largest first. A motif without families has no section. Above the sections, a row of buttons goes to each one, because the page is long. A card has the family's name ("Knight forks"), its packages as the description ("1500–1699 25,659 · 1700–1899 15,675 · 1900–2099 12,363 · 2100–2299 5,496"), its size as the status line ("59,193 puzzles"), and "Open". With no families it says that they appear after the Lichess Puzzle database is imported from Settings.
- **A family's page** opens with "Back to Tactic patterns", then the family's name as the heading and one muted line: "Every fork by a knight, whatever it hits and whatever comes before it. Each package starts with the fewest pieces on the board." Pin families are named "Rook pins that win the piece" and "Rook pins that hold the piece", and say "Every pin by a rook that wins the pinned piece, which cannot get away." or "Every pin by a rook that holds the pinned piece, so it cannot take." first. Skewer families are named "Rook skewers through the king" and "Rook skewers through another piece", and say "Every skewer by a rook that checks the king and wins the piece behind it." or "Every skewer by a rook that attacks a valuable piece and wins the one behind it." first. Discovered attack families are named "Queen attacks opened by another piece" and "Queen checks uncovered by another piece", and say "Every move that opens a queen’s line, so the queen behind it can take something next." or "Every move that uncovers a check from the queen behind it." first. A named mate, another motif and an advanced theme have the name and the sentence of their Theme, such as "Smothered mate" and "A knight mates a king surrounded by its own pieces." Below it, one package card per shown band in rating order, side by side (two across, stacked on narrow windows), in the shared module-card style: the eyebrow "Fewest pieces first", the band ("1500–1699") with its size, the place in words ("At puzzle 34 of 25,659. Last rating 1612." or "Not started."), then Start (not started) or Continue as the primary link and, once started, Restart as a text button with an inline confirmation ("Keep my place" with initial focus / "Restart package") that says only the place is forgotten and the Training Lists are unchanged. A band with fewer than 10 puzzles has no card.
- **How alike** is a row of three buttons under the family's line: "All together", "By target 33 groups" ("By pieces" for a named mate, another motif or an advanced theme) and "By exact moves 274 groups". Each count is the groups with a package to show; a level with none is disabled, and a family without groups has no row. The last choice is remembered on this Mac for every family; a family without a group at that level shows its packages instead. A finer level replaces the package cards with a list of groups, largest first, 30 at a time with "Show more". A row links to the group and has its name ("Knight forks king and queen"), its size and packages, and by exact moves also the moves ("Before the fork: queen takes with check, king takes.").
- **A group's page** is a family's page without How alike: its name, "Every puzzle with this pattern, whatever comes before it." or its moves, and its package cards. "Back to Knight forks" returns to the list. Its address is the family's with the group's key, `#/training/tactic-patterns/knight/n-kq`. Each group keeps its own places, apart from its family's; Mastered puzzles are skipped in all of them.
- **A package** is the shared puzzle player with its header (the eyebrow "Tactic patterns · 1500–1699", the family's name as the title, and one line on the order and that every attempt counts in the Training Lists), "Back to Knight forks", the place as the fact beside the board ("Puzzle 35 of 25,659"), and "Next fork", "Next pin", "Next skewer" or "Next discovered attack" as the next action. After a puzzle, as in Openings Puzzles, one muted line says the board stays open to explore, followed by the way back and "Open the source game on Lichess". When nothing is left after the place it says so and offers "Back to Knight forks" (with focus) instead of trying again.

## Acceptance

- Every puzzle in a package has the package's fingerprint and a rating inside its band, and passes the library's filter. No shown package has fewer than 10 puzzles.
- Inside a package, puzzles run by pieces on the board, then solution length, then rating.
- The same pattern on another part of the board, mirrored, or for the other colour, lands in the same family.
- Leaving and returning resumes at the next puzzle; restart starts the package again; Mastered puzzles are skipped.
- Attempts use the existing Puzzle state. No Puzzle record is copied or altered. Families are rebuilt after an import and match the imported snapshot.

## Maybe later

- **Strict layout families (dropped by the owner, 2026-12-25).** Also fix where every piece of the solution, and every forked piece, stands relative to the fork square (mirrored left to right, and from the solver's side). The families felt very alike when tried on 2026-12-14, but 42% of found forks were alone in their family. Loosening the rule for less important pieces, for example where a sacrificing piece started, could bring many of them into families.
