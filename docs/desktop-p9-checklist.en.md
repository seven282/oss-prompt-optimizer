# Desktop P9 Real-Device Checklist

[中文](desktop-p9-checklist.md)

## Status and scope

**Not verified on a real device.** This is a to-run list,
not a verification result.
Target: the desktop app with built-in runtime `0.3.0-rc.4`
and the current plugin version.
CI compat proves install, boot, and uninstall,
not desktop UI behaviour.
Run every item, record failures in the format below,
then update this section with the outcome.

## Setup

- Record desktop version, OS version, plugin version, source.
- Use a throwaway test session for destructive items.
- Prepare screenshots: one result shot per item,
  plus a process shot for failures.
- Back up `cordis.patch.yml` before config changes;
  restore it afterwards.

## Checks

### 1. Desktop install and update

- Steps: install or update the desktop app whose built-in
  runtime is `0.3.0-rc.4`, then launch it.
- Expect: the app opens, no plugin load error dialog,
  old sessions still open.
- Shots: version info in About + full main window.

### 2. Plugin install entry

- Steps: install this plugin from the plugin entry;
  restart or refresh as prompted.
- Expect: the plugin appears in the installed list and
  the ✨ button appears at the left of the input box.
- Shots: plugin list entry + button position.
- Steps: disable, then re-enable the plugin.
- Expect: the ✨ button disappears and returns,
  with no duplicate button.

### 3. Settings panel

- Steps: Settings (bottom left) → Prompt Optimizer;
  walk every field group.
- Expect: all 16 fields present: output style,
  situation profile, context awareness, cache,
  optimization profile, local template, auto-optimize,
  auto-adapt, plus advanced provider, model, timeoutMs,
  context messages, context tokens, preview before write,
  shortcut, and history switch.
- Steps: change one field (e.g. output style);
  do not save; close and reopen the panel.
- Expect: the new value persisted and is shown back;
  the next optimization uses it immediately.
- Steps: reset the field to its default.
- Expect: default restored, no leftover patch entry.
- Shots: full panel + changed value shown back.

### 4. ✨ Optimize

- Steps: type a short instruction, click ✨.
- Expect: input replaced by the optimized result
  (or a preview card first, per setting);
  plain style by default, no error.
- Steps: click ✨ again on the same instruction.
- Expect: cache hit or fast return, same result,
  no duplicate billing notice.
- Steps: optimize an instruction containing `{{变量}}`.
- Expect: the variable survives verbatim,
  never renamed or dropped.
- Shots: before and after.

### 5. Preview and diff

- Steps: enable preview before write, click ✨.
- Expect: a preview card shows the diff between
  original and optimized text; nothing written yet.
- Steps: try apply, discard, copy, and refine direction.
- Expect: only apply writes back; discard leaves input
  unchanged; copied text matches the card.
- Shots: full preview card + diff close-up.

### 6. Error card

- Steps: set provider/model to a nonexistent pair,
  click ✨.
- Expect: an error card names the error code and cause;
  the original text is not lost.
- Steps: restore a valid route, click ✨ again.
- Expect: optimization works again, no error card.
- Shots: full error card, code readable.

### 7. Shortcut

- Steps: type an instruction, press `mod+shift+o`.
- Expect: same effect as clicking ✨.
- Steps: change the shortcut in the panel;
  try the new and old combinations at once.
- Expect: new combination works, old one does not,
  no restart needed.
- Steps: save an invalid value (bare `o`, reserved `mod+c`).
- Expect: the panel rejects it or binds nothing;
  system shortcuts such as copy keep working.
- Shots: shortcut field + input box after trigger.

### 8. History and favorites

- Steps: with defaults, optimize once,
  run `/optimize --history`.
- Expect: no history (off by default, nothing stored).
- Steps: enable history, optimize twice, list history.
- Expect: two entries, correct ids and times.
- Steps: favorite from the preview card,
  or `/optimize --favorite <id>`.
- Expect: favorite mark applies;
  `--history show <id>` returns the full text.
- Steps: clear history in settings (confirm twice);
  clear again keeping favorites.
- Expect: list empty, or favorites only, as chosen.
- Shots: history list + favorite mark.

### 9. @file and @session

- Setup: enable `referenceExpansion`, set an allowlist
  root in config, restart.
- Steps: optimize with `@file:<relative path>`
  pointing at a text file inside the root.
- Expect: the result reflects the file content;
  the report lists the expanded reference.
- Steps: try a path outside the root, `..` traversal,
  and a sensitive filename, once each.
- Expect: each refused with a stated reason,
  never silently expanded, optimization does not crash.
- Steps: optimize with `@session:current`.
- Expect: current session context expands;
  another id never reads another session.
- Shots: expansion report + one refusal report.

### 10. Clarifying questions

- Setup: enable `clarifyQuestions` in config, restart.
- Steps: optimize a vague instruction missing
  audience and format.
- Expect: result delivered as usual, with at most
  3 clarifying questions, each stating the default
  applied when unanswered; nothing blocks.
- Steps: optimize a complete instruction.
- Expect: no questions attached, or clearly fewer.
- Shots: result + question area.

### 11. selectMode and focusBrief switches

- Setup: set `selectCandidates: 3`,
  `selectMode: pairwise`, `focusBrief: true`
  in config, restart (deployment config, not panel).
- Steps: optimize a medium-complexity instruction.
- Expect: one normal result, no error;
  a selection summary is visible in status.
- Steps: set `selectMode: pointwise`,
  `focusBrief: false`, restart, optimize again.
- Expect: default behaviour returns, same result
  shape, no leftover anomaly.
- Note: the internal effects (both-orders verdicts,
  brief injection) are invisible in the desktop UI;
  this item only proves enabling them does not crash
  or change delivery shape. Effect evidence lives
  in the evaluation docs.
- Shots: both results + status summary.

## Failure record format

Record each failure separately, one block per item:

```text
Id: P9-<item> (e.g. P9-5)
Desktop / runtime / plugin versions:
Operating system:
Steps: actual sequence (note deviations from the list)
Expected:
Actual:
Error code / verbatim message:
Screenshots: file names or links
Repro: always / intermittent (count)
```

## Completion rule

- All 11 items need a result shot or a failure record
  before the status may read verified on device.
- Any failure: status reads partially verified,
  listing failed ids; never claim a full pass.
- A runtime or plugin major-version change
  invalidates this run; retest from the top.
