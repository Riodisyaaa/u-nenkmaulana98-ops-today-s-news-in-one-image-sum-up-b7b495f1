# THE WORLD TODAY — Sunday, 6 December 2026

[![Bounty](https://make.fun/badge/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1)
[![Rank](https://make.fun/badge/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1/Riodisyaaa/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1/rank.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1/leaderboard)
[![Reward](https://make.fun/badge/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1/Riodisyaaa/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1/reward.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1)

A program that draws one newspaper-style front page summing up the world
news of **Sunday 6 December 2026 (UTC)**: one lead story (Ukraine's winter
energy fight) plus 27 smaller stories grouped by region — Europe, the Middle
East, the United States, Markets & Tech, Asia, Africa, Sport and the wider
world — each naming its real news source and the date 6 December 2026.

## How it works

`main.ts` (TypeScript, Node 22, no dependencies, no network) draws the page
pixel by pixel into an RGB buffer and encodes it as a PNG:

- **Text** is rendered from bitmap font atlases shipped in `fonts/`
  (generated from the DejaVu fonts), so the program needs no system font
  and no network at run time.
- **PNG encoding** is hand-rolled with Node's built-in `zlib` (fixed filter
  and deflate level), so the output is byte-for-byte deterministic.
- **Scenes** — the masthead's schematic world map and the lead's dusk
  skyline over Kyiv — are drawn with simple vector shapes.

## Run it

```sh
node main.ts
# writes /output/entry.png (1024x1024, under the 1 MiB cap)
```

Run it twice and the file is byte-identical.

## The page

- Masthead: **THE WORLD TODAY — SUNDAY, 6 DECEMBER 2026**, with a small
  schematic world map.
- Lead: Ukraine digs in for a hard winter as strikes hit the power grid
  (Reuters, 6 December 2026), with a dusk skyline scene.
- 27 sourced stories across 8 regions, each with a headline, a short
  sourced summary, and a small scene motif.

## License

MIT — see [LICENSE](LICENSE).
