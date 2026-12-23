/**
 * Deterministic data fencing for untrusted text embedded in prompts.
 *
 * The marker is derived from the data itself (FNV-1a + djb2), so the same
 * data always yields the same fence — cache keys built over the rendered
 * prompt stay stable. When the data happens to contain its own marker, a
 * salt is mixed in and the marker regenerated until it does not occur in
 * the data, so embedded text can never forge the closing fence.
 *
 * @see docs/configuration.md
 */
/**
 * The fence marker for `data`: `⟦data:<16 hex>⟧`, regenerated with a salt
 * while the marker occurs inside the data itself. Deterministic — the
 * same data always maps to the same marker.
 */
export declare function dataFenceMarker(data: string): string;
/**
 * First candidate marker (salt 0, 1, 2, …) that does not occur in `data`.
 * Split out so the salt-regeneration path is unit-testable without a hash
 * preimage.
 */
export declare function pickFenceMarker(data: string, candidate: (salt: number) => string): string;
/**
 * Wrap `data` in its deterministic fence with the pure-data guardrail
 * restated before and after, plus a length declaration. Everything
 * between the two markers is data; text inside cannot forge the closing
 * marker (see `dataFenceMarker`).
 */
export declare function fenceData(data: string, en: boolean): string;
