# Running the project in Kiro

Status on 2026-11-30: **partly observed in Kiro** (see the next section). The checklist further down covers what is
left. Record only what you see.

## Observed on 2026-11-30

Kiro IDE 1.5.49 on macOS, one chat session in "vibe" mode with the model set to "auto". Times are from Kiro's logs and
session record on the development computer, which are not in the repository.

| Time (UTC) | Observed |
|---|---|
| 18:12 | Folder opened as untrusted: 3 hooks loaded, hook execution disabled |
| 18:30 | Folder trusted: MCP server `pack-validator` connected and listed its tools |
| 18:37 | `validate_pack` on `pipeline/out/dev`: PASS, 87 articles, 2,826 passages, 0 errors, 1 warning (timeline events unreviewed) |
| 18:37 | Hook "Check the pack at the end of an agent turn" completed |
| 18:48 | Asked in chat to implement evaluation task 5.1 |
| 19:38 | Kiro edited `tasks.md`; hook "Regenerate the test checklist when a spec changes" completed |
| 19:38 | Kiro committed the work as `661103b`; the end-of-turn hook completed again |

Review of `661103b` (done with Claude Code, fixed in `5029915`):

- 19 Python and 3 JavaScript property tests passed. Only the license tests (P3) and the JavaScript citation and refusal
  tests (P1, P2) run shipped code. The other Python tests check logic written inside the test file.
- The test checklist counted those tests, and cut features, as coverage. The commit message says 104 of 199 criteria;
  the corrected figure is 93 of 199.
- Three parent tasks in the evaluation spec were changed from in progress to not started, and a note had the wrong date.

Not yet observed: the file hook on a pack or `ask.json` change, the `pack-auditor` agent, evaluation task 5.2, running
a task from the Specs panel, and the Correctness feature. Whether the steering files were applied was not checked.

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

Open the folder as trusted, or hooks stay disabled. If a hook does not appear or does not fire, note the exact message.
The trigger names `PostFileSave` and `Stop` match the [hooks documentation](https://kiro.dev/docs/hooks/), and a hook
of each kind ran on 2026-11-30.

## 3. Do real work

1. Run the `pack-auditor` agent. Note the verdict and the tool calls.
2. Have Kiro run evaluation task 5.2 (runner and summary); 5.1 is done. Use the Correctness feature on the
   requirements it cites (R5).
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
