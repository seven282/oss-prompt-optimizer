# Plugin id migration assessment (assessment only, not executed)

[简体中文](plugin-id-migration.md) | English

## Current state

Three names coexist: the npm package and repository
`oss-prompt-optimizer`, the host entry id and settings namespace
`prompt-optimizer` (`insert.id` in `cordis.patch.yml`), and the client
ModuleLoader id `oss-prompt-optimizer` with locale namespace
`prompt-optimizer-client`. The event namespace, the state directory
(`~/.dsh/oss-prompt-optimizer/`) and command names are independent.

## Breaking impact

Aligning the entry id with the package name (or vice versa) touches:
saved user settings (stored per namespace; a rename falls back to
defaults), hand-written config in `cordis.patch.yml`, the settings form
key (`configForms.get(id)`), the marketplace entry and screenshots, and
any third-party config referencing this plugin by id. Whether the host
offers id aliases or a settings-migration API is unverified and must not
be assumed lossless. If the state path moves too, history, eval baselines
and learning state "disappear" (the old file remains; the new path just
does not read it).

## Migration path (if ever decided)

1. Verify on a compatible host first: do old settings migrate or coexist
   after an id change?
2. Dual-read for one release: new id primary; if the new namespace is
   empty and old settings exist, prompt the user to migrate manually
   (never move silently against host storage semantics).
3. Keep the old state path, or copy once with verification; never delete
   the old file.
4. Update README, configuration docs, marketplace entry and screenshots;
   mark Breaking in the CHANGELOG.
5. Observe one release cycle before removing old-name compatibility.

## Rollback

Rollback restores the old id and namespace: settings return to their
pre-migration values (provided migration never overwrote the old
namespace), and the undeleted state file reads as before. Worst case,
settings changed under the new namespace during transition are lost and
must be re-entered — exactly why this must not run silently.

## Conclusion

The gain is naming tidiness; the cost is a breaking settings/config
change. Both names are already spelled out on the README first screen,
and discoverability is handled by docs and package metadata. **Do not
migrate**; reassess only if the host ships an official id-migration API.
