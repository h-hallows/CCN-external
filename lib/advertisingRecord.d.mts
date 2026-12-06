export interface AdvertisementFacts {
  medium: string;
  publication: string;
  reference: string | null;
  snapshotUrl: string | null;
  recordedBy: string;
  /** § 1812.533(b)(2): the registry's correct name, as filed. */
  carriedName: string | null;
  /** § 1812.533(b)(2): a street address or a telephone number the public can reach. */
  carriedContact: string | null;
  /** California's date, supplied by the caller so the clock is never the server's. */
  today: string;
}

/**
 * `refused` is not an error: a deployment whose trading name is unfiled has nothing
 * lawful to put on the register, which is the same reason its pages are noindex.
 */
export type RecordOutcome =
  | { kind: 'refused'; why: string }
  | { kind: 'unchanged'; id: string; since: string }
  | { kind: 'recorded'; id: string; closed: string | null };

export declare function recordAdvertisement(
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>,
  facts: AdvertisementFacts,
): Promise<RecordOutcome>;

export declare function contentHash(name: string, contact: string): string;
