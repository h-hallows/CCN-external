/**
 * The write side of the funnel — work order 04 T70.
 *
 * ONE STATEMENT, AS `ccn_app`, AND NO READ. Migration 0057 grants the public role INSERT
 * and revokes SELECT, so this module cannot read back what it wrote and nothing on the
 * public surface can enumerate the funnel. That matters more than it looks: the counts
 * are commercial information, and in aggregate they say how many families enquired this
 * week.
 *
 * AND IT SWALLOWS ITS OWN FAILURES, which is the opposite of the posture everywhere else
 * in this application. `recordInquiry` lets a failure reach the caller as a 500 because
 * an enquiry that was not stored is a family that thinks it has been heard and has not.
 * A funnel event is not that. If this write fails — the table missing because migration
 * 0057 has not been applied to production, the pool exhausted, the database away — the
 * correct outcome is that the measurement is lost and the page the visitor is reading
 * carries on working. A measurement system that can take the product down is a worse
 * trade than a measurement system with gaps.
 *
 * The failure is logged rather than silent, so a permanent one is findable rather than
 * merely invisible.
 */
import { getDb, withRole } from '@h-hallows/core/db';
import type { SiteEventInput } from '@h-hallows/core/domain';

export async function recordSiteEvent(event: SiteEventInput): Promise<boolean> {
  try {
    const handle = await getDb();
    await withRole(handle, 'ccn_app', null, (tx) => tx.query(
      `INSERT INTO site_events (name, path, visit, field) VALUES ($1, $2, $3, $4)`,
      [event.name, event.path, event.visit, event.field],
    ));
    return true;
  } catch (err) {
    /*
     * Once per failure and no retry. A retry on a measurement write turns a database
     * that is briefly away into twice the load on a database that is briefly away.
     */
    console.error('[event] not recorded', err instanceof Error ? err.message : err);
    return false;
  }
}
