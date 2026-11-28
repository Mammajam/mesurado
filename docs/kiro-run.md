# Running the project in Kiro

Status on 2026-11-28: the files under `.kiro/` have **not yet been observed working in Kiro**. This is the checklist
for doing that. Record only what you see.

## Why the Kiro IDE

Mesurado rests on rules that must always hold: no citation, no answer; every content item has a license record. The
specs state them as EARS requirements. Kiro's documentation lists property-based testing of such requirements
([Correctness](https://kiro.dev/docs/specs/correctness/)) as an IDE feature, so the IDE fits the core best. The CLI
can use the same specs, hooks and agent as a supplement.

## 1. Set up

1. Install the IDE from <https://kiro.dev/downloads/> and sign in. The free tier has a monthly credit limit
   ([pricing](https://kiro.dev/pricing/)).
2. Check that `uv`, Node and Chrome work, and that `pipeline/out/dev` holds a built pack.
3. Open this folder in Kiro.

## 2. Check what Kiro loads

| Look at | Expected |
|---|---|
| Specs | six specs, with their open and done tasks |
| Steering | five files |
| MCP servers | `pack-validator` connected, three tools |
| Hooks | three hooks: pack changed, end of turn, spec changed |
| Agents | `pack-auditor` |

If a hook does not appear or does not fire, note the exact message. The trigger names `PostFileSave` and `Stop` come
from examples in the [hooks documentation](https://kiro.dev/docs/hooks/) and have not been confirmed in the app.

## 3. Do real work

1. Run the `pack-auditor` agent. Note the verdict and the tool calls.
2. Have Kiro run an open task from the evaluation spec: 5.1 (collect the properties under `tests/properties/`), then
   5.2 (runner and summary). Use the Correctness feature on the requirements those tasks cite (R5).
3. When Kiro edits a spec file such as `tasks.md`, check that `docs/test-checklist.md` is rebuilt.
4. When the turn ends, check the end-of-turn hook. If the pack and `app/config/ask.json` match the last check recorded
   in `eval/results/latest.md`, it only says there is nothing to do. After a change it rewrites that file.

File hooks react to changes made by Kiro's agent, so a save you type yourself may not fire them.

## 4. Record it

- Screenshots of the spec task, a hook run and the agent result (useful for the demo video).
- Commit what Kiro changed, with the plan task id and a line saying Kiro made it.
- Mark evaluation task 6.3 done only after each hook has fired.
- Write the Devpost answer from these notes: which Kiro app, which tasks, which hooks, what the validator did.

The tests do not run any script through Kiro:

```bash
uv run --offline pytest -q -p no:cacheprovider
```
