# Local Video Studio

Windows Electron owns drafts, queue, media, settings and prompt assistance. ComfyUI runs model graphs.

## Start with the outcome

- Inspect `git status --short`, scoped diffs and current files. Preserve unrelated work. Use [docs index](docs/README.md) for one route and [code map](docs/AGENT_START_HERE.md) if needed. Read relevant sections only.
- Product work uses the [studio Skill](.agents/skills/local-video-studio/SKILL.md) and `node scripts/app-harness.mjs guide <id> --brief`. Use `list --brief` only for unknown IDs. Keep large logs local, inspect failures and decisive evidence.
- Cross-session or multi-stage work uses one `docs/tasks/<date>-<topic>/TASK.md`. Resume its summary first. Small fixes need no plan. Follow [document policy](docs/development/DOCUMENT_POLICY.md).
- Priority within this repo is latest user instruction, accepted behavior, contracts, code/evidence, then historical plans. Disk is the editing baseline.

## Ownership and cost

- Work solo. Only delegate a cheaper independent deliverable with objective acceptance and useful concurrent parent work. Follow [WORKFLOW](docs/development/WORKFLOW.md) before delegation. Default zero children, exception one total per request including failures, depth/concurrency one, one corrective follow-up. No bypass via CLI, separate tasks or compaction. Only the user can expand this. Track whole-tree cost, unknown usage stays unknown.
- Proceed with authorized reversible choices. Ask about unresolved product decisions, public/persisted contract changes or destructive data operations. Respect existing approvals.
- One writer per file. Re-read before patching with `apply_patch`, preserve EOL. Coordinate overlaps and shared dist, ports, userData, Electron, ComfyUI and GPU. Never stop or reassign peers, kill their processes or reset, stash, clean, restore, stage or commit their work.
- Keep secrets, weights, media, local paths and logs out of Git. Prefer shared core helpers and focused Electron services. Preserve typed preload and single sources of state/catalog/path/version.

## Product invariants

- Drafts cannot alter queued snapshots. Preserve IDs, IPC, fallback paths and task/output/history identity across restart, cancellation, deletion and migration. Defaults remain choices. History retains parent navigation and reachable actions.
- Preserve focus, typing, selection, drag/drop and playback. Check actual DOM, states and breakpoints for substantial UI changes. Preserve approved layout and components. Follow [DESIGN §9.1](DESIGN.md#91-说明文字什么时候加加在哪怎么写). Prefer clear controls over extra copy. Keep units, accessible names, consequences and recovery visible without hover. Rebuild prototypes only by request.
- Settings inspects files offline. Verify files, node schema, graph, queue and generation separately per [workflow](docs/WORKFLOW_CONTRACT.md) and [setup](docs/DEPENDENCIES_AND_SETUP.md). Weights remain user-managed unless UI downloads them.
- Recommendations and budgets are advisory. Block only concrete incompatibility or missing requirements. Preserve cancellation and distinguish slow loading/thinking from actual failure.
- One heavy GPU stage at a time. Keep execution policy workflow-specific. App owns the configured local ComfyUI listener from startup takeover to exit. Remote endpoints are connection-only.

## Verify and deliver

Use [verification matrix](docs/CHANGE_VERIFICATION.md) including adjacent checks. Reuse passing evidence until inputs or failures invalidate it.

- Docs — check diff, links and commands. Focused logic — relevant Vitest and `npm.cmd run typecheck`.
- Shared state, IPC, queue, history or workflows — focused tests and `npm.cmd run verify`. Shared renderer/CSS or substantial UX also requires [manual UX](docs/UX_CONTRACT.md).
- UI submission — missing input → recovery → real click → task ID. Runtime strategy — verify, static graphs and real minimal generation when available. Start offline local ComfyUI via the app within owned resources.
- Inspect scoped diff and unexpected deletions. Report checks, limits, preserved behavior and cleanup. Static success cannot prove quality or performance.

Classify patch/minor/major in `CHANGELOG.md` Unreleased. One release owner aligns package, lockfile and README milestone, checks `npm.cmd pkg get version` and keeps Electron on `app.getVersion()`. Version, commit or push requests never authorize packaging, GitHub Releases or asset uploads. Require explicit packaged Release requests and retain existing published releases when finishing them.
