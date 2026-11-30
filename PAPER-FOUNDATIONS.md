# Raven Paper Foundations

The reference for the inventory is [Looseleaf Paper Foundations](https://kevintngo.github.io/looseleaf/#/foundations/paper). Its [page source](https://github.com/kevintngo/looseleaf/blob/4bdb647940e2fefb3cebb394f3bad25c766a27d2/src/docs/content/foundations/paper.tsx) declares the swatches and uses the same stock, edge and shadow modules as the components.

| Dimension | Official inventory |
| --- | --- |
| Stock | Paper, Card, Slip, Index card, Graph, Dot grid, Guest check, Ledger, Order pad, Kraft, Napkin, Sticky yellow, Sticky green, Sticky orange, Sticky pink, Sticky blue, Photo, Parchment, Receipt |
| Tooth | Cold, fine, kraft, none. Each uses its own tile combination. |
| Texture tiles | Relief, slip, fibre, cloud, kraft, mottle, linen |
| Edges | Cut, torn, deckle, crimp, zig, perf, scallop, plus stock default and the per-side example |
| Rules | None, ruled, ruled-hand, index, graph, dots, ledger, pad, window |
| Shadows | Hair, loose, lift, slip, card, pad, check, paper, sticky |
| Tape | Masking, washi-dots, washi-stripes, washi-zigzag, washi-gingham, kraft, clear |
| Tape cuts | Saw, torn, straight, scissor |
| Tape accents | Tomato, tangerine, lemon, grass, teal, sky, grape, bubblegum |
| Fasteners | Clip, pin, staple, binder clip |

Open **Edit appearance** in a resource form or under **Organize → Manage decks**. **Paper → Browse All** shows the 19 original stocks. **Tape** offers visual samples, accents and placements. **Details** offers paper edges, fasteners and decorations. **Advanced Options** exposes the original stock, ruling, shadow and stationery fields. **Done** keeps the draft appearance for the next form save. **Cancel** discards edits made in the appearance editor. **Reset to default** restores the type or Deck cover styling.

The app stores the style as an optional resource or Deck field. The two nullable D1 columns are in migration 0007. Apply that migration before publishing the updated backend, then publish the frontend. Old records inherit their automatic styling.
