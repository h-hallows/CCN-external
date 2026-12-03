# Statutory texts

These are the operative legal artifacts of the business. Everything else in this repo
is a tool; these are the documents the law requires to exist and to say particular
things.

| File | Statute | Status | Who may change it |
|---|---|---|---|
| `oral-disclosure.ts` | § 1812.5095(f), first paragraph | **Verbatim statutory text** | Nobody. It is the statute. |
| `written-statement.ts` | § 1812.5095(f), second paragraph | **Verbatim statutory text** | Nobody. It is the statute. |
| `nurses-registry-disclosure.ts` | § 1812.533(b)(4) | **Draft — counsel must approve** | Counsel |
| `provider-notice.ts` | § 1812.5095(d) | **Draft — counsel must approve** | Counsel |
| `referral-agency-line.ts` | § 1812.5095(h) + § 1812.533(b)(2) | Statutory line; the contact detail is a business fact | Counsel for the wording, the operator for the number |
| `complaint-contacts.ts` | § 1812.533(b)(4) | **Unfilled — needs real addresses** | Counsel |

## Where the statute itself is kept

`sources/` holds one plain-text transcription per section, each with the Legislative
Counsel URL it came from, the date it was retrieved and the amendment note that page
prints, in the statute's own form — typographic quotation marks, and "(Name of agency)"
where the modules interpolate `LEGAL_NAME`.

It exists because the test that claimed to check the verbatim texts compared them to
second copies of themselves, written in the test file by the same hand. It said so in a
comment and kept comparing anyway. These files are still copies — nothing in a repository
can be the statute — but verifying one is reading a page and comparing two blocks of
text, rather than reading a string concatenation and trusting your eye.

A remediation note had the residence disclosure's "self-employed" down as our invention
and instructed that it be struck. It is § 1812.524's word, twice. That is the kind of
mistake this directory is for.

## Two statutory regimes, not one

The earlier specs treated § 1812.5095 as governing. That is right for CNAs, HCAs and
companions. **It is the wrong chapter for nurses.** Private duty nursing referrals fall
under Civil Code Chapter 7, §§ 1812.524–1812.533, which has obligations with no
§ 1812.5095 equivalent — an assignment log, a posted fee schedule, a residence
disclosure delivered *before care begins* rather than within three days afterwards.

The operating posture is the superset: a Chapter 7 referral delivers the § 1812.5095(f)
pair as well as the § 1812.533(b)(4) pair. A referral with no nurse in it delivers the
§ 1812.5095(f) pair alone — the residence disclosure is a nurses' registry obligation,
and giving it on a companion case would tell a family that licensed nursing personnel
are involved when none are.

**The posture is a declaration now, not a habit.** It used to be enacted in two
applications and stated in neither: the console records a § 1812.5095(f) disclosure on
every referral, and the household's documents screen listed the two (f) panels
unconditionally while gating the Chapter 7 pair on a column. Nothing said what the
posture was, so counsel's answer would have had nowhere to land. It is now
`disclosuresFor` in `@h-hallows/core/domain`, which carries the reasoning and the
narrower alternative beside it.

**And it is waiting on one subdivision.** § 1812.524(b) says a nurses' registry making
referrals for nurses' employment *other than private duty nursing* "shall comply with
Chapters 1 … and 2 … with respect to those referrals", which reads as Chapter 7
governing alone where the referral *is* private duty nursing — and therefore as
§ 1812.5095 not reaching it. If that is right, the superset hands a household a
statement that its nurse "may be your employee", about a person § 1812.524(c) defines as
self-employed. It is not flipped on that reading, because withholding a disclosure that
turns out to have been required is the direction that cannot be undone, and an extra
document is a confusing letter. COUNSEL.md question 20.

## Why the lint lets these files say what it bans everywhere else

§ 1812.5095(f)'s written statement contains "independent contractor". The
§ 1812.533(b)(4) disclosure contains "home health agency", and "self-employed" because
§ 1812.524(a) defines the service it describes as the assignment of a "private duty,
self-employed" nurse and (c) defines a private duty nurse as "a self-employed nurse".
The statute puts all three there. Meanwhile § 1812.5095(g) bars CCN from using those
labels in its own copy.

The two mandates do not actually collide. (f) and (g) open on the same condition — "An
employment agency referring a domestic worker to a job" — so either both reach a
referral or neither does, and reproducing (f) cannot breach (g). `tests/statutory.test.ts`
asserts that shared trigger against the transcription, because the argument rests on it.

Statutory text is reproduced exactly; CCN's own copy never uses those labels. Scoping
the lint exception to this one directory is what keeps those two facts from collapsing
into each other. The advertising bans — bond, licensure — hold even here, because no
statutory text contains them.

## Versioning

Every file exports `VERSION` and `LAST_REVIEWED`. Every `disclosures` row stores the
version it used. When counsel revises wording the old version stays, and old records keep
pointing at it. A compliance record that cannot prove *which* text was delivered is a
weaker record than one that can.
