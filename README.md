# Vendor onboarding

Takes a vendor's form and papers, runs fourteen checks, chases what is missing, and gives a person a clear decision to confirm.

- **AI reads papers and writes messages.** Gemini reads each paper into fields and drafts messages to the vendor.
- **Plain code runs the checks.** The fourteen checks in `lib/checks/` use no AI, database or network.
- **A person decides.** Nothing is approved or rejected without a person clicking and typing a reason. Approve stays locked, on the server too, until every needed check has passed or been accepted.

All vendors, banks and papers are made up.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in each setting
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests for the checks and the app logic |
| `npm run test:db` | Tests against the real Neon database (needs `.env.local`) |
| `npm run test:e2e` | Screen tests in a browser. They reset the database |

The test lab is at `/lab`, in the menu. "Use saved readings" there makes the sample vendors run without calling Gemini. It also lists every sample paper and phone photo to download and try in the form.

`node scripts/make-photos.mts` makes the sample phone photos again (sharp, blurry, dark and cut off) from `lib/data/samples.ts`.

## Known limits

These are deliberate for a demo with made-up vendors. A real version would need to fix the first two.

- **No sign-in.** Anyone with the link can see every case, approve or reject, open the papers, and press Reset in the test lab. This lets an interviewer open the app at once. A real version needs logins for the team screens, the test lab and the paper files. The vendor forms would stay open, reached by case code.
- **Gemini's free plan.** It allows about 20 requests a day per model, and one vendor uses about 5, so live reading handles roughly 6 to 8 vendors a day. After that nothing passes: sample papers use their saved reading (labelled "Saved reading"), and anything else goes to a person or says "Please try again later". A real version needs a paid key.
- **Files are kept** with their vendor until a person deletes one, with a reason. Because there is no sign-in, anyone with the link can open them, so use made-up papers only. Reset clears every case made only of our sample papers, and keeps any case holding a real upload.
- **Email alerts** go through Resend's free plan (100 a day). Without our own domain they only reach the Resend account's own address. They carry only a link, from a fixed template. With `RESEND_API_KEY` empty, no email is sent and the history says so.
- **The chat pane** shows only entries from the fixed help text in `lib/data/help.ts`. Gemini picks the entry; when Gemini is busy, plain code matches the question's words.
- **No third AI model.** GitHub Models was considered as a backup and was retired by GitHub on 30 July 2026.
