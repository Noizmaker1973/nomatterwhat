# Dibiasio Realty — Online Rental Applications

A branded application portal for Dibiasio Realty. Applicants fill out one of three
applications on their phone or computer, e-sign, and upload their ID, pay stubs and
other documents. Agents get a dashboard with every application, a document checklist,
a deal sheet, credit-report tracking, and a printable / PDF package for the landlord.

## The three applications

| Link | Based on | Notes |
|---|---|---|
| `/apply?f=beantown` | Beantown Companies Rental Application (Rev 02-2026) | One application per household, up to 5 members (cars for the first two), one personal reference, emergency contact, other-adult signatures |
| `/apply?f=hamilton` | The Hamilton Company Lease Application + checklist + verification request | One per adult; includes release authorization, student and lead-paint questions, and a 2.5× income check |
| `/apply?f=standard` | Dibiasio Realty standard rental application | One per adult; for all other landlords |
| `/apply?f=fairways` | The Fairways (First Realty Management, Worcester) Sec 8 rental application | One per adult; requires a housing packet upload; links the rental criteria before signing; no guarantor option |
| `/apply?f=jcm` | JCM Prospective Tenant Rental Application (version 2) | One per adult applicant; first/middle/last name, 5-year residence history, occupants & pets, four court/credit questions; guarantor option |
| `/apply?f=guarantor` | Guarantor Form | For a parent or relative guaranteeing a tenant's lease (see below) |

Every question from the original paper forms is captured, regrouped into short
mobile-friendly steps. The fields are defined in `public/js/forms.js`, so to add or
change a question you edit one file.

## How agents use it

1. **New applicant link** (dashboard → *New link*): choose the application and enter
   the apartment (address, unit, rent, move-in…). Copy, text or email the link. The
   applicant sees the apartment and agent at the top, and those fields come pre-filled.
2. Applicants who use the same link (roommates / co-applicants) are grouped into one **deal**.
3. You get an email (if SMTP is configured), and the deal shows:
   - each applicant's full application (SSN masked unless you choose *Show full SSN*), signature and consents
   - a **document checklist** showing what's missing, with one-tap "please upload" messages
     that include the applicant's private upload link
   - **income ÷ rent**, move-in total and balance due
   - **credit report** status (Not requested / Requested / Received / Waived), score, notes and the report itself
   - the **deal sheet** (property, lease terms, move-in costs, broker fee, commission, plus
     Hamilton/Beantown/standard-specific office fields)
   - an activity log
4. **Print / PDF** builds a branded package for the landlord. You can include or leave out
   the full SSN, the deal sheet, and commission details.

Each agent also has personal links (*Team* page) to post on listings. Anyone who
applies through them is assigned to that agent automatically.

## Sending an application back to finish

After submitting, applicants can always add documents from their private link, but their answers
are locked. To let them finish or correct an application, click **↩ Send back to applicant to
finish** on their card and say what's needed. Then email, text or copy the link it gives you.
The applicant sees your note on their status page, opens their saved answers (SSNs and ITINs show
only the last 4 digits and are kept unless retyped), makes the changes, uploads anything missing,
signs again and resubmits. You get an alert, the card lists exactly which answers changed, and
every earlier signed version stays under *Previous versions*. The link stops working once they
resubmit, or when you click **Close to changes**.

## Saved applicants: reuse and convert applications

When a family is denied, or a landlord wants their own form, start the next application from
the one they already completed instead of asking for everything again.

- **Keeping it on file.** Applicants can tick an optional box when they sign: *keep my application
  and documents on file so my agent can help me apply to other apartments*. If they agree another
  way (a text, an email), click **They agreed** on their card and write down how. The
  **Saved applicants** page lists everyone on file with every application they've made.
  **Remove from saved applicants** turns reuse off (their applications stay on their deals).
- **⇄ Use for another application** (on an applicant card, or *New application* on Saved
  applicants): pick the application from the dropdown (Standard, Beantown, Hamilton, JCM, The
  Fairways) and either *this apartment* (e.g. the landlord wants their own form; no on-file
  agreement needed) or *another apartment* (on-file agreement needed; enter the new apartment).
  Their answers are converted to the new form (`lib/profile.js`), and their ID, pay stubs and
  other uploads are copied (re-encrypted). Credit reports, court-record printouts and signed
  guarantor forms stay behind.
- **The applicant signs it.** The new application is a draft. Send them its link (Text / Email /
  Copy); they see their answers filled in (SSNs show only the last 4 digits), fix anything that
  changed, answer the questions the new form asks, and sign. Until then the draft can't be
  printed on the landlord's form or put in a landlord package. Background questions (felony,
  eviction, court) are only carried over when the new form is the same form; otherwise they
  answer them fresh.
- **AppFolio copy sheet**: their details in the order most online applications ask for them
  (AppFolio and similar), each line with a Copy button, plus their documents. The SSN stays
  masked unless you click *Show full SSN*, which is logged on the deal. The applicant still
  fills in and signs the management company's online application themselves.

Only admins, and the agent assigned to the applicant's deal, can use their saved information.

## Original landlord forms

Each applicant card in the dashboard has a **form (PDF)** button. It prints the applicant's answers,
signature and the deal-sheet terms onto the landlord's original paper form (`templates/*.pdf`:
Beantown, Hamilton, or the standard e-FORMS application). The field positions live in
`lib/original.js`; if a landlord revises their form, replace the template and adjust the positions.

**Landlord package:** *Form + documents (PDF)* on an applicant card, or *Landlord package (PDF)*
at the top of a deal for every applicant at once, merges the original form(s) with the uploaded
documents (ID, pay stubs, tax return, …) into one PDF. Photos (JPEG, PNG, HEIC, WebP, GIF, TIFF)
are turned upright and converted to PDF pages; Word documents get a placeholder page. Agents tick
which uploads to include (a checkbox next to each document); the choice is saved and applies to
both buttons. Credit reports start unticked. Any photo can also be opened alone as a PDF.

## Applications without guarantors

A form with `noGuarantor: true` in `public/js/forms.js` (The Fairways) has no guarantor anywhere:
no guarantor upload or "Need a guarantor?" box for applicants, and no guarantor link, paper form or
"Send guarantor form" button on its deals. The Fairways' original PDF (`templates/fairways.pdf`)
is filled on both pages: the application and the signed acknowledgment under the rental criteria.

## Guarantor applications

Guarantors apply online like tenants. Every deal has its own **Guarantor link** (deal page →
*Applicant link* card): the guarantor fills out the Guarantor Form online (their details, the tenant
they're guaranteeing, employment and income), uploads ID and proof of income, and signs. Their
application is added to the same deal, labelled *Guarantor*, with everything an applicant card has:
original-form PDF (printed on the landlord's Guarantor Form, notary block left blank), landlord
package, document requests, send-back, credit and eviction checks, status page and alerts. Their
income is shown separately from household income, with a rent multiple (4× is the usual bar). For a
guarantor who isn't tied to a deal yet, choose *Guarantor Application* under **New link**. The
*Include the guarantor link* option on a new link, and the guarantor messages, point to the online
form, with the PDF as a paper option.

## Requesting documents

**Request documents** on any applicant card opens a checklist of that application's documents
(missing required ones pre-ticked), a box for anything custom and an optional note. Email, text or
copy the message; it includes the applicant's private upload link.

## Guarantor form

The blank guarantor form (`public/forms/guarantor-form.pdf`) is offered on every
application as an optional "Guarantor form" upload with a download link. In the dashboard, agents
can include it when sending an applicant link, or send it on its own from a deal or an applicant
card. With SMTP the PDF is attached; with Gmail drafts the message carries a link to it.

## Health notices

The dashboard shows a notice when the storage disk passes 80% (yellow) or 95% (red), and emails
an alert the first time each level is reached (`STORAGE_WARN_PCT` / `STORAGE_CRITICAL_PCT` change
the thresholds). It also lists every alert that failed to send, linked to the application it was
about, so a new application can't go unnoticed; agents dismiss the list once they've checked.
A submission that can't be saved because the disk is full is recorded the same way.

## Email

With `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` set (see `.env.example`), the portal sends mail
from the company mailbox (`MAIL_FROM_ADDRESS`, e.g. james@dibiasiorealty.com):

- alerts to the assigned agent when an application or new documents arrive (copied to `NOTIFY_EMAIL`)
- the dashboard's **Email** buttons (applicant link, "please upload" requests, credit-check
  requests, free-form messages). These go out as "Agent Name | Dibiasio Realty" and replies go to
  the agent's own address. Each one is logged on the deal.

**Alerts without SMTP (Resend):** sign up at resend.com with the address that should receive
alerts and set `RESEND_API_KEY`. Each new application or document upload is emailed to
`RESEND_TO` (default `NOTIFY_EMAIL`). Without a verified domain, Resend only delivers to the
account owner's address, so other agents see new applications in the dashboard.

**Alerts via ntfy:** set `NTFY_TOPIC` to a long random name. Each new application or
document upload then sends a notification to the free ntfy phone app (subscribe to that
topic), and ntfy forwards it by email to the assigned agent (and `NOTIFY_EMAIL`). Only the
application type, property and a dashboard link go through ntfy, never applicant details.

Without SMTP, the Email buttons open a pre-filled draft in the agent's own mail app, or in Gmail
in the browser when `EMAIL_COMPOSE=gmail` (signed in as the agent's address), so mail still comes from their own account.

## Credit checks on YouGotListings

YGL has no API for credit reports, so the dashboard prepares the data and a bookmarklet fills
YGL's form. *Credit check (YGL)* on an applicant card lists every adult (Beantown: each household
member 18+; other forms: the applicant) with first/last name, SSN, street number, street name,
city, state and ZIP taken from the application, all editable. *Copy & open YGL* copies one
person's details (prefixed `DRCREDIT:`, valid 15 minutes) and opens
https://app.yougotlistings.com/credit-reports/create; the *Fill from Dibiasio* bookmarklet (Team
page) fills the form by matching field names and labels, then clears the clipboard. The agent
reviews and submits on YGL. Field matching lives in `public/js/ygl.js`.

## Eviction & court-record checks

Massachusetts eviction ("summary process") and civil cases are public on MassCourts, but its
search sits behind a CAPTCHA and has no API, so the agent runs the search and the portal does the
rest. **Eviction check** on an applicant card lists every adult (Beantown: each household member
18+) with last/first name, date of birth, the addresses on the application and the applicant's own
answer to the eviction question. **Search MassCourts** opens the court site with the name ready for
the *Fill from Dibiasio* bookmark (names only, never SSNs). The agent records the result (No
records found / Records found / Waived), each case found (type, outcome, court, case #, filing date,
how the match was confirmed) and notes, and can attach the docket printout. Printouts stay out of
the landlord package unless ticked. Results show on the card, in the deal's metrics, in the printed
summary and in the activity log. The logic lives in `public/js/eviction.js`.

Since May 2025, Massachusetts tenants can seal many eviction records; sealed cases don't appear
on MassCourts. For automated, nationwide eviction searches, use a tenant-screening provider
(a consumer reporting agency such as TransUnion SmartMove or RentSpree, which include eviction
records) via `CREDIT_SCREENING_URL`. Screening reports are covered by the FCRA, including
adverse-action notices.

## Credit reports

Pulling a consumer credit report requires an account with a tenant-screening provider
(consumer reporting agency), plus FCRA permissible purpose. The portal does **not**
pull credit itself. It handles the rest of the workflow:

- Every application includes the applicant's written authorization for a credit (and, for
  Beantown, CORI) check.
- Set `CREDIT_SCREENING_URL` to your provider's applicant link (for example TransUnion
  SmartMove, RentSpree or MyRental). Applicants see a **Start credit check** button
  right after submitting and on their status page, and agents can send the request in one tap.
- When the report arrives, upload it on the applicant's card. The status changes to *Received*.

If you later sign a screening partner with an API (e.g. TransUnion ShareAble), the
hook to add it is `PUT /api/apps/:id/credit` in `server.js`.

## Running it

```bash
cd dibiasio-apply
cp .env.example .env      # set DATA_KEY, ADMIN_EMAIL / ADMIN_PASSWORD, etc.
npm install
npm start                 # http://localhost:5050
npm test                  # end-to-end API tests
```

On first visit to `/agent`, the dashboard asks you to create an admin account (unless
`ADMIN_EMAIL`/`ADMIN_PASSWORD` are set). Add your agents from the *Team* page.

### Deploying (to get a public link)

`render.yaml` deploys to Render with a persistent disk (Starter plan, about $7/mo, plus disk).
Any Node host with a persistent disk and HTTPS will also work. In production:

- Set `NODE_ENV=production`, `PUBLIC_URL=https://apply.dibiasiorealty.com` (or similar),
  and a `DATA_KEY` that you **back up** — without it, stored data can't be decrypted.
- Point a subdomain such as `apply.dibiasiorealty.com` at the service and link to it from your website.

## Security & privacy

- Applicant answers (SSN, DOB, signatures…) and every uploaded document are encrypted
  at rest with AES-256-GCM. Applicants never see other applicants' data. Their private
  status link can only add documents, not read the application back.
- SSNs, ITINs and account numbers are never saved in the browser's draft.
- The standard application asks only for the last 4 digits of bank accounts.
- Agent passwords are scrypt-hashed. Sessions use HttpOnly, SameSite cookies, and
  logins and submissions are rate-limited.
- Uploads are limited to PDF, images and Word documents, 20 MB each.
- The forms include Massachusetts fair-housing language and the sealed-record notice. Have
  your attorney review the certification text before you go live.
