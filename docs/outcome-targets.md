# Outcome targets in synthetic Briefs

[Compass #37](https://github.com/OpenCoven/coven-compass/issues/37) proposes a way to compare a measurement with a target. The examples below are synthetic. The source owner has yet to approve a metric, observation window, or correction policy. [Brief success](handoff/16-brief-success-profile.md) still requires a separate evaluation and an authorized acceptance receipt. A comparison cannot change a mission's state, start work, grant tools, or spend money.

## Try the examples

Serve `dist/` and open [the shortfall case](http://127.0.0.1:8000/?source=fixture&scenario=brief-outcome-shortfall). Under **Policy details → Outcome targets**, compare the proposed rule with the selected reading. Follow the case links to see a correction, a delayed settlement, an incomplete statement and a refund. All identifiers and digests are placeholders. No customer data, credentials, purchases or live accounts are involved.

| Scenario after `?source=fixture&scenario=brief-outcome-` | Measurement | Comparison |
| --- | --- | --- |
| `shortfall` | 30 days required, 21 configured | Below target by 9 days |
| `correction` | A replacement reading shows 30 configured | Met in the fixture, with both readings retained for review |
| `stale` | The last reading is older than the example's one-hour window | Unknown |
| `pending` | The source has yet to settle | Pending |
| `partial` | A page is missing | Unknown |
| `met` | Two distinct sales and a repeated delivery sum to 50,000 USD cents | Met in the fixture |
| `refund` | A replacement statement contains a 500-cent refund | Below target at 49,500 USD cents, pending review |

In the simulation, open **New mission → Customize → Add criteria → Outcome target** and enter the number of verified examples required. After saving, inspect **Brief → Policy details**. The target stays unknown because the simulation supplies no verified observations. Edit the number and use History to revisit the opening event. Each policy revision retains its own target. A typed count, progress counter, screenshot, or model claim cannot prove attainment.

## Proposed comparison rules

The [fixture data](../dist/fixtures/brief-policy-cases.json) includes a separate copy of the target on each observation. The [comparison](../dist/brief-outcome.js) requires the full definition, source and adapter revision, scope, policy revision, candidate digest, current settled attempt, evidence reference and digest, and selected observation revision. Time comes from the fixture's fixed UTC clock. A missing binding, future reading, stale reading or mismatched unit leaves the comparison unknown. An observation marked final is a test input only. Compass does not authenticate it.

- The retention example uses the synthetic source `fixture-retention` at `retention-report.1`. It compares one explicitly complete snapshot with a fixed 30-day requirement and permits no shortfall. It subtracts configured days from required days with a lower bound of zero. The report contains decimal unsigned 32-bit whole days, as specified by [Coven's producer](https://github.com/OpenCoven/coven/blob/225d12609c1f5bd324856a6f666e6cf9f718ce41/crates/coven-cli/src/automations/contract/psyche.rs#L51-L72) and [Psyche's operation](https://github.com/OpenCoven/psyche/blob/d1114141815f1fb4d6ffedca282bf21af34a962a/crates/psyche-coven/src/automation/retention.rs#L1-L28). Repeated snapshots never add days. Refunds have no meaning for this metric.
- The separate monetary example uses `fixture-account` at `ledger-v1` for one Project. Its zero baseline counts settled sales less linked refunds in USD cents from the inclusive start to the exclusive cutoff. Fees, taxes and chargebacks are outside this example. The source declares a complete statement and an independent list of expected entry IDs. The reader requires the exact set, counts identical deliveries once, rejects conflicting repeats and accepts refunds in any delivery order only up to the original sale amount. Decimal strings are summed as integers. A confirmed empty statement totals zero. A missing page cannot establish zero.
- Each correction supplies a complete replacement with a distinct evidence reference and digest and names its predecessor. The selected revision must resolve the entire supplied history in strictly increasing observation time. A fork, missing predecessor, cycle or competing revision leaves the result unknown. Both readings remain available. A correction calls for review without rewriting a receipt or reopening a mission. Waiting consumes no attempt and resets no limit.

## Decisions before live use

The [retained pilot](https://github.com/OpenCoven/coven-compass/issues/160#issuecomment-7435524610) established an execution receipt. The owner-local reader checks the principal, mission, attempt, receipt reference, report bytes and artifact digest. The [producer's complete observation](https://github.com/OpenCoven/coven/blob/225d12609c1f5bd324856a6f666e6cf9f718ce41/crates/coven-cli/src/automations/missions.rs#L1565-L1597) describes a settled execution. It does not establish when a target measurement becomes final.

The source owner must choose the read-only adapter, authentication and attribution under [#2](https://github.com/OpenCoven/coven-compass/issues/2), exact unit, window, freshness, completeness, duplicate and adjustment semantics, finality record and supersession rules. The policy and authority owners must identify the evaluator, correction review and reopening rules, and terminal transition and receipt under [#35](https://github.com/OpenCoven/coven-compass/issues/35). Real qualification needs redacted observation references with pinned adapter and policy revisions. The static Site has no daemon transport.
