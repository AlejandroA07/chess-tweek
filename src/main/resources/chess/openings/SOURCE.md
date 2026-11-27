# Opening names

`a.tsv` to `e.tsv` are the Lichess opening-name table, copied unchanged from
`https://github.com/lichess-org/chess-openings` at commit
`48a8c0e733facfdc9a3723fe882e51ec28014074` (2026-11-20). The upstream work is released under the
CC0 1.0 Universal Public Domain Dedication; `COPYING.txt` is the upstream copy of that text.

Bundling this table as data was approved by the owner on 2026-11-26 (Stage 10). It is read by
`com.chesstweek.shared.chess.OpeningTable`, which fails at load if any line is malformed, has an
illegal move, or repeats a position.

SHA-256:

```text
3282e4c9155289a29224f9a85fba0decb46efa35c2fa5e39662d2ac48fb0f793  a.tsv
2744a3890879bd9dce79093147fe5b6c3a9d9d42a3388af698e67b6829be1c48  b.tsv
447bbd4b15d68067b150faf12bf66aa14b18582cf80d736aaa7c0081131806ef  c.tsv
1cf4057a8aece94f27bb3f278ad410ee2844831a642364eeceaafa091dbcceda  d.tsv
48c6f6645b031a5937c8386839debab0e2e48837251687ba1afb6369677f8546  e.tsv
```
