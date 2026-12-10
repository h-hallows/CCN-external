/**
 * What the opportunity buttons hand back. Its own module so the client component
 * imports no server code.
 *
 * Both answers get a message of the same length and temperature. A warm "wonderful,
 * thank you!" for yes and a terse "noted" for no is a performance record written in
 * tone, and providers read tone.
 */
import { reachUs } from '@/lib/reachUs';
export type RespondState =
  | { state: 'idle' }
  | { state: 'answered'; message: string }
  | { state: 'error'; message: string };

export const RESPOND_IDLE: RespondState = { state: 'idle' };

/*
 * THIS SAID "WE HAVE TOLD THE HOUSEHOLD" AND NOTHING TOLD THE HOUSEHOLD.
 *
 * `respondToOpportunity` writes one timeline note on the case and nothing else — by
 * design, so that a decline can never be counted against a provider, which is right.
 * But it also means no household screen changes and, unlike `lib/request.ts`, no
 * operator is notified: the only trace is a note somebody has to open the case to see.
 *
 * It was the one sentence on any of the four surfaces that asserted an event the code
 * does not perform. What is true is that the answer is recorded and a person acts on it,
 * so that is what it says now.
 */
export const INTERESTED =
  'Thank you. Your answer is on the case and somebody will call you to arrange it.';

export const NOT_THIS_ONE =
  'Thank you. We have taken this one off your list and we will keep you in mind for the next.';

export const ALREADY_ANSWERED =
  `You have already answered this one. If you have changed your mind, ${reachUs()}.`;

export const RESPOND_FAILED =
  `We could not record that just now. Try again in a moment, or ${reachUs()}.`;

export const NOT_FOUND = 'That is not on your list any more.';
