# Team mission templates

In **Missions → New mission → Customize → Template**, choose **Team workflows** to preview the starting tasks and their owners. Choosing a workflow suggests a lead unless you already selected one. Edit its outputs, targets, limits and success criteria. Under **Template → Save a copy**, name your version. It appears in **Saved briefs**, where you can also manage your copies. Psyche can also open one by template name.

## Which template fits?

| Template | Bring | What the council produces | Evidence to review |
| --- | --- | --- | --- |
| Support triage | A request and its conversation history | A Markdown handoff with a classification, investigation and proposed response | A named owner plus an answer supported by evidence or a specific clarification question |
| Compare proposals | Alternatives and a decision to make | A Markdown recommendation and a CSV comparison | Common criteria applied to each option, with the strongest outstanding objection recorded |
| Fact check | A draft containing factual claims | A revised Markdown report and a CSV claim ledger | A source and verdict for each claim, or an explicit unresolved entry |
| Meeting brief | A meeting objective, prior decisions and blockers | A Markdown pre-read for the participants | Decisions needed, owners and missing inputs |
| Implementation plan | A proposed change and the relevant codebase | A Markdown plan covering affected components, dependencies and verification | A file-level sequence and a check for each change |

## How the research shaped the briefs

- **Foundry’s support workflow** classifies the conversation into structured fields, including whether it needs clarification, then branches to a specialist or a reply. The Compass triage brief carries that distinction into the handoff. A well-formed question is a useful outcome when the request lacks evidence. [Foundry sample and workflow YAML](https://github.com/microsoft-foundry/foundry-samples/tree/9ed5e7cd6c51bcbec5acfc81c4b0a75168d89643/samples/python/hosted-agents/agent-framework/responses/09-declarative-customer-support)
- **Microsoft Agent Framework** demonstrates concurrent specialists followed by aggregation. **Google Cloud’s swarm design** describes peers challenging proposals and calls for an explicit stopping condition. Compare proposals combines a shared comparison table with a written recommendation. A dissenting view can survive aggregation, and the default success policy bounds attempts. [Agent Framework workflow examples](https://github.com/microsoft/Agent-Framework-Samples/blob/5b854b7e1c3838f17f41bcf2412ef79d7662db37/07.Workflow/README.md) · [Google Cloud swarm pattern](https://docs.cloud.google.com/architecture/choose-design-pattern-agentic-ai-system#swarm-pattern)
- **Google ADK’s LLM Auditor** separates checking claims from revising the answer. Its examples illustrate why a polished rewrite alone is insufficient evidence. Fact check pairs the revised report with the ledger a reviewer can inspect. [ADK auditor implementation and examples](https://github.com/google/adk-samples/tree/252a57c445f26e4ded6401c5f3de90e4987ddc09/contrib/python/llm-auditor)
- **Microsoft Scout** describes meeting preparation and stalled decisions as user-facing outcomes. **OpenClaw** documents background workers returning results to their requester. Meeting brief adapts those ideas into a pre-read assembled from assigned research and recording tasks. Scout is the product reference and OpenClaw supplies the public implementation reference. [Scout product description](https://www.microsoft.com/en-us/copilot/blog/2026/06/02/introducing-microsoft-scout-your-always-on-personal-agent/) · [OpenClaw subagent returns](https://github.com/openclaw/openclaw/blob/7895017820138b4a298e83beac9d8c5b3694d77b/docs/tools/subagents.md)
- **OpenCode** distinguishes exploring a codebase, planning changes and building them. Implementation plan ends with a reviewable plan. The existing Feature build template remains the choice for a code deliverable. [OpenCode agent definitions](https://github.com/anomalyco/opencode/blob/d63a39e272cd5503486d525a454fc61212486dd6/services/site/src/docs/content/agents.mdx)

## What Compass simulates

Creating a team mission records council seats, named tasks and starter agent assignments in the local trace. The chosen lead owns the first task. Other tasks use the configured familiar roles, with the lead covering an unassigned role. Editing an existing mission changes its brief and preserves its task history. Saved copies retain the starting workflow for future missions.

The time, staffing, budget and attempt defaults are editable Compass design choices. The success policy waits for evidence. The templates describe work for the local simulation and confer no provider access, scheduling, message delivery or external execution.
