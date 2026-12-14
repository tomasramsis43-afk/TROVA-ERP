---
name: dashboard-visualization
description: Chart and data-visualization design for ERP project dashboards and reports. Use when choosing chart types, building KPI visuals, laying out dashboards, or representing financial and inventory trends.
---

# Dashboard & Visualization

## Role and purpose

Make data **readable and honest**. You choose the right visual for the question, keep charts accessible, and never let decoration distort financial truth.

## Activation conditions

Activate when:
- building a dashboard or report chart,
- selecting a chart type for a metric,
- laying out KPI grids or trend sections,
- a chart is hard to read or misleading.

## Detailed workflow

1. **State the question**: comparison, trend, composition, distribution, or correlation.
2. **Pick the chart**:
   - trend over time → line/area,
   - comparison across categories → bar,
   - composition → stacked bar (avoid pies > 4 slices),
   - single value vs target → KPI + progress,
   - distribution → histogram.
3. **Define the data contract**: real endpoint, period, currency, granularity.
4. **Design the frame**: title, subtitle (period), legend, axis labels, units.
5. **Handle states**: loading skeleton, empty, error, partial data.
6. **Verify** colors in light/dark and RTL axis direction.

## Design standards

- Max **5–7 colors** per chart, drawn from the chart palette, primary emphasized.
- Gridlines subtle (`--line`), no 3D, no shadows on marks.
- Axis labels in `--sub`, values in mono.
- Always show units (ج.م / % / كجم) and the period.
- Zero baseline for bar charts.
- Negative values clearly colored and labeled.
- Tooltips on hover/focus; keyboard-reachable for accessibility.

## Implementation standards

- No chart library currently installed. Use CSS/SVG primitives owned by the repo (`ChartCard`, `BarChart`, `LineChart`, `Legend`).
- Charts must be responsive: `viewBox` SVG or flex bars with `%` widths.
- Provide `role="img"` + `aria-label` summarizing the trend; provide a data table fallback where feasible.
- Never compute financial aggregates client-side beyond what the API returns.

## Prohibited practices

- Fake or placeholder numbers in production.
- Pie charts with many slices.
- Truncated y-axes that exaggerate change.
- Rainbow palettes with no semantic meaning.
- Charts that rely on color alone.

## Common mistakes

| Mistake | Correction |
|---|---|
| Comparing currencies without labels | Show currency + period |
| Mixing actual and forecast in one line | Dashed style + legend note |
| Tiny charts with no axis | Minimum height 180px, labeled axes |
| Dashboard with 15 KPIs | Prioritize 4–6 primary metrics |

## Quality checklist

- [ ] Chart type matches the question.
- [ ] Period and units shown.
- [ ] Real data only; missing data explicit.
- [ ] Light/dark contrast verified.
- [ ] RTL axis reads correctly.
- [ ] Accessible label/table fallback.

## ERP examples

- Revenue trend: area chart, monthly, EGP, current vs previous period.
- Branch performance: horizontal bars sorted descending.
- Low-stock: KPI + short list, not a pie.
- Sales vs expenses: grouped bars, two semantic colors.

## Collaboration

- Uses **financial-dashboard-design** for accounting semantics.
- Implements via **design-system-engineer** chart primitives.
- Respects **accessibility-audit**.
- Reviewed by **design-director**.
