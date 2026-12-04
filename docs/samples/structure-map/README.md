# Structure-map samples (PR #151, for the owner's review)

Rendered through the real card pipeline (`renderCard`: TradingView's widget and our overlay) for Telegram, Threads and X,
from an analysis in xauusd's `structure_map` shape (xauusd #874): zones ahead above and below the price, one passed
zone (hatched), `levels_to_watch` with liquidity, the EQ from `range`, and the BOS at its level. The cards are
chart-only: a short title, the chart, and the footer "Chart by TradingView · Education only · not financial advice";
the details are in the caption (`samples.txt`).

The zones and levels are **synthetic**, placed around the live price at render time so that the chart is legible. They
are not analysis. The header reads "SAMPLE · synthetic levels". In the captions in `samples.txt` the prices are
placeholders (P1…); the overlay JSON keeps the synthetic numbers. These files are review material only: nothing here is
posted, and they can be removed before merge.
