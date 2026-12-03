/**
 * § 1812.533(b)(4). DRAFTED TO THE STATUTORY REQUIREMENT — counsel must approve.
 *
 * The statute specifies required content and the phrase "a nurses' registry only", but
 * does not supply full wording. This is a draft and `status` says so, which is what
 * stops it being delivered.
 *
 * WHICH WORDS ARE THE STATUTE'S AND WHICH ARE OURS. Transcribed into
 * `sources/civ-1812.524-533.txt` so this stops being a matter of memory. (b)(4) requires
 * the disclosure to state that the registry does not perform the services of a home
 * health agency, to describe clearly that it is a nurses' registry only, to state that
 * complaints against licensed personnel go to the local district attorney and the
 * Department of Consumer Affairs, and to put each body's address and telephone number in
 * the patient's hands before they are under the care of any nursing personnel. The first
 * sentence now uses the statute's own phrase — "the services of a home health agency" —
 * rather than a paraphrase of it.
 *
 * "SELF-EMPLOYED" IS THE STATUTE'S WORD, AND THE REMEDIATION NOTE SAYING OTHERWISE WAS
 * WRONG. The note read: *"The word is not statutory — § 1812.533(b)(4) does not supply
 * it"*, and instructed that it be struck as a § 1812.5095(g) exposure. (b)(4) does not
 * supply it, but (b)(4) does not define the service either: it reaches for "nursing
 * services, as defined in subdivision (a) of Section 1812.524", and § 1812.524(a)
 * defines that as the assignment of a *"private duty, self-employed"* nurse, while (c)
 * defines a private duty nurse as *"a self-employed nurse… who accepts the
 * responsibilities of a self-employed private contractor"*. Striking the word would have
 * made the disclosure describe something other than the service the chapter is about.
 *
 * So it stays, sourced, and the conflict goes to counsel instead — COUNSEL.md question
 * 19. § 1812.5095(g) bars an employment agency "referring a domestic worker" from
 * specifying that a worker is self-employed, and § 1812.524(b) is the reason that may
 * not reach a private duty nursing referral at all: a registry referring for *"nurses'
 * employment other than private duty nursing"* must comply with Chapters 1 and 2 "with
 * respect to those referrals", which reads as Chapter 7 governing alone where the
 * referral is private duty nursing. That is a question about which chapter applies, and
 * it is not one this file may answer.
 *
 * THE TIMING IS THE THING TO GET RIGHT. The § 1812.5095(f) written statement is due
 * within three business days AFTER a referral. This one must be in the patient's hands
 * BEFORE any nursing care starts. A single "send within three days" job would satisfy
 * one and breach the other, which is why migration 0004 makes it a status gate on the
 * case rather than a reminder.
 */
import { LEGAL_NAME } from '@/lib/brand';
import type { StatutoryText } from './types';

export const NURSES_REGISTRY_DISCLOSURE: StatutoryText = {
  VERSION: '1',
  LAST_REVIEWED: '2026-12-02',
  status: 'draft',
  citation: "Cal. Civ. Code § 1812.533(b)(4)",
  purpose:
    'Delivered to the person receiving nursing services at their residence, with the '
    + 'complaint contacts, before they are under the care of any nursing personnel. '
    + 'Required for RN and LVN referrals.',
  text:
    `${LEGAL_NAME} does not perform the services of a home health agency. `
    + "It is a nurses' registry only.\n\n"
    + 'Nursing services are provided by a self-employed private duty nurse under the '
    + `direction of a physician. ${LEGAL_NAME} does not employ, direct, `
    + 'control or supervise the nurse in the performance of nursing services.\n\n'
    + 'Complaints concerning licensed nursing personnel may be directed to your local '
    + 'district attorney and to the California Department of Consumer Affairs. Contact '
    + 'details for both are provided with this notice.',
};
