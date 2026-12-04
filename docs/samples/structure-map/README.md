# Structure-map samples (PR #151, for the owner's review)

Rendered through the real card pipeline (`renderCard`: TradingView's widget and our overlay) for Telegram, Threads and X,
from an analysis in xauusd's `structure_map` shape (xauusd #874): zones ahead above and below the price, one passed
zone (hatched), `levels_to_watch` with liquidity, the dealing range (here the live chart's last 40 bars' high and
low), and the BOS at its level. The cards show the
zones and the structure only, on a scale fitted to them: a short title, the chart (1080 x 982 card), and the footer
"Chart by TradingView · Education only · not financial advice"; liquidity, invalidation and the other details are in the
caption (`samples.txt`). Because the zones are synthetic, candles from before the price reached today's area fall below
the fitted scale; with xauusd's own zones they sit around those candles.

The zones and levels are **synthetic**, placed around the live price at render time so that the chart is legible. They
are not analysis. The header reads "SAMPLE · synthetic levels". In the captions in `samples.txt` the prices are
placeholders (P1…); the overlay JSON keeps the synthetic numbers. These files are review material only: nothing here is
posted, and they can be removed before merge.
