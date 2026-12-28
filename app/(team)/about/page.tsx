import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PageHead } from "@/components/page-head";
import { RunSample } from "@/components/run-sample";

export const metadata = { title: "About · VendorFlow" };

/**
 * The About page: one place where an evaluator sees what the app does, where AI is used and where it is not, and how to try it.
 * Plain text only. It explains the app; it adds no rule and runs nothing except the same sample buttons as the test lab.
 */
export default function Page() {
  return (
    <Suspense fallback={<p className="small">Loading…</p>}>
      <About />
    </Suspense>
  );
}

const FLOW: [IconName, string, string][] = [
  ["inbox", "Vendor submission", "The vendor fills in our form and adds their papers."],
  ["doc", "Reading the papers", "Plain code reads each paper first. AI reads only what code is not sure of."],
  ["shield", "Fourteen checks", "Plain code compares the form and the papers. No AI decides a result."],
  ["chat", "Ask or review", "Fixable gaps go back to the vendor. Anything serious goes to a person."],
  ["person", "Human decision", "A person approves or rejects, and must type a reason."],
  ["history", "Audit history", "Every step, message and decision is saved with who and when."],
];

const CHECKS: [string, string[]][] = [
  ["Complete", ["Every document is there", "Each one is the right type", "Each one can be read"]],
  ["Consistent", ["Legal name", "Bank account number", "Company type", "PAN agrees with the GSTIN", "GST state", "Bank's country"]],
  ["Credible", ["Tax ID format and check digit", "Bank code", "Bank account has not changed", "Not already a vendor", "Bank account is the vendor's own"]],
];

const CASES: { story: string; title: string; says: string; outcome: string; tag: "a" | "r" }[] = [
  { story: "saffron", title: "Incomplete submission", says: "A wrong paper, a missing one and a brand name on the cheque. One message asks for all three, then only for what is left.", outcome: "Asks the vendor", tag: "a" },
  { story: "meridian", title: "Company type mismatch", says: "The form says sole proprietor; the GST certificate says private limited. The assistant asks which is right.", outcome: "Asks the vendor", tag: "a" },
  { story: "nilgiri", title: "Changed bank account", says: "The bank letter shows a different account from the first form. The assistant stops and a person calls the trusted contact.", outcome: "Goes to a person", tag: "r" },
  { story: "bluepeak", title: "Cross-border branch", says: "A US company asks to be paid through its Indian office. Indian papers and checks are added; the account never changes.", outcome: "Asks, then ready", tag: "a" },
  { story: "copycat", title: "Duplicate tax registration", says: "Same GSTIN as Kaveri Textiles, already approved. The app recommends rejecting; a person decides.", outcome: "Recommend reject", tag: "r" },
];

async function About() {
  await connection();
  // Said only from what this server really has. Nothing here shows a key.
  const gemini = Boolean(process.env.GEMINI_API_KEY);
  const email = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  return (
    <div className="about">
      <PageHead title="VendorFlow" eyebrow="About this project">
        <p>Vendor onboarding, from submission to approval.</p>
        <p className="small" style={{ maxWidth: "70ch" }}>
          A document-driven vendor onboarding app. It checks what a vendor sends, finds what does not agree, asks the vendor to fix what they can, and gives a person a
          decision they can explain.
        </p>
        <div className="acts" style={{ marginTop: 16 }}>
          <Link className="btn main" href="/">
            Explore dashboard
          </Link>
          <Link className="btn" href="/lab">
            Try demo scenarios
          </Link>
        </div>
      </PageHead>

      <dl className="numbers" aria-label="What the app covers">
        {(
          [
            ["Countries", "2", "India and the USA"],
            ["Plain-code checks", "14", "No AI decides a result"],
            ["Demo scenarios", "7", "Two normal, five hard cases"],
            ["Outcomes", "3", "Approved, pending, rejected"],
          ] as const
        ).map(([k, v, n]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
            <dd className="small">{n}</dd>
          </div>
        ))}
      </dl>

      <section className="sheet panel">
        <h2>How VendorFlow works</h2>
        <ol className="flow">
          {FLOW.map(([icon, t, s]) => (
            <li key={t}>
              <span className="ic">
                <Icon name={icon} />
              </span>
              <b>{t}</b>
              <span className="small">{s}</span>
            </li>
          ))}
        </ol>
        <div className="paths">
          <div className="path g">
            <b>Approved</b>
            <span className="small">Every required check is clear, both outside confirmations are done, and a person approved with a reason.</span>
          </div>
          <div className="path a">
            <b>Pending</b>
            <span className="small">Waiting for papers, a correction, an answer from the vendor, or a person&rsquo;s review.</span>
          </div>
          <div className="path r">
            <b>Rejected</b>
            <span className="small">A person rejected the vendor and typed the reason.</span>
          </div>
        </div>
      </section>

      <section className="panel bare">
        <h2>What VendorFlow checks</h2>
        <div className="cards3">
          {CHECKS.map(([g, list]) => (
            <div className="sheet card" key={g}>
              <h3>{g}</h3>
              <ul className="left">
                {list.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="panel bare">
        <h2>Country coverage</h2>
        <div className="cards2">
          <div className="sheet card">
            <h3>India</h3>
            <ul className="left">
              <li>PAN shape, and its 4th letter against the company type</li>
              <li>GSTIN shape and check digit</li>
              <li>PAN inside the GSTIN</li>
              <li>GST state code against the state</li>
              <li>IFSC looked up in our made-up bank list</li>
              <li>Bank account number on the form and the bank paper</li>
            </ul>
          </div>
          <div className="sheet card">
            <h3>United States</h3>
            <ul className="left">
              <li>W-9: present, signed, and read</li>
              <li>EIN shape and a prefix from the IRS list</li>
              <li>Routing number check digit</li>
              <li>Company type on the form and the W-9</li>
              <li>Bank account number on the form and the bank paper</li>
            </ul>
          </div>
        </div>
        <p className="callout">
          A US company paid through its Indian office gets the Indian papers and checks as well. Its GST certificate must say &ldquo;Foreign Company&rdquo;, or a person
          looks. A branch is the same company; a subsidiary is a separate company with its own tax IDs.
        </p>
      </section>

      <section className="sheet panel">
        <h2>Where AI is used, and where it is not</h2>
        <div className="cards3" style={{ marginTop: 14 }}>
          <div className="card soft">
            <h3>AI (Gemini)</h3>
            <ul className="left">
              <li>Reads a paper when plain code is not sure of it. A PDF&rsquo;s own text and OCR come first</li>
              <li>Turns a vendor&rsquo;s reply into set fields only</li>
              <li>Words the message to the vendor, which code checks before it is sent</li>
              <li>Picks an answer from our fixed help text</li>
            </ul>
          </div>
          <div className="card soft">
            <h3>Plain code</h3>
            <ul className="left">
              <li>Checks every tax ID and bank code</li>
              <li>Compares names, numbers and company types</li>
              <li>Finds duplicates and bank account changes</li>
              <li>Chooses what happens next</li>
              <li>Locks Approve, on the server too</li>
            </ul>
          </div>
          <div className="card soft">
            <h3>A person</h3>
            <ul className="left">
              <li>Confirms the tax registration</li>
              <li>Confirms the bank account with the trusted contact</li>
              <li>Reviews anything red</li>
              <li>Approves or rejects, with a reason</li>
            </ul>
          </div>
        </div>
        <p className="motto">AI reads. Rules check. People decide.</p>
        <p className="small" style={{ textAlign: "center", marginTop: 6 }}>
          No AI call can return a pass, a fail or a status. Gemini on this server: {gemini ? "set up" : "not set up, so papers are read by plain code or saved readings"}.
        </p>
      </section>

      <section className="panel bare">
        <div className="fr">
          <h2>Built for real-world exceptions</h2>
          <Link className="link small" href="/lab">
            The two normal vendors are in the test lab
          </Link>
        </div>
        <div className="cards3 scen" style={{ marginTop: 12 }}>
          {CASES.map((c) => (
            <div className="sheet card" key={c.story}>
              <h3>{c.title}</h3>
              <p className="small">{c.says}</p>
              <span className={`tag ${c.tag}`}>{c.outcome}</span>
              <div className="acts">
                <RunSample story={c.story} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel bare">
        <h2>Control and accountability</h2>
        <div className="cards3">
          <div className="sheet card">
            <h3>A person approves</h3>
            <p className="small">Nothing is approved or rejected without a person clicking it and typing a reason.</p>
          </div>
          <div className="sheet card">
            <h3>Every check is explained</h3>
            <p className="small">Each of the fourteen checks shows its result and one plain sentence saying why.</p>
          </div>
          <div className="sheet card">
            <h3>Full history</h3>
            <p className="small">Papers and their versions, messages, replies and decisions stay on the case, with who and when.</p>
          </div>
        </div>
      </section>

      <section className="sheet panel">
        <h2>How it is built</h2>
        <ol className="arch">
          <li>
            <b>Screens</b>
            <span className="small">Team pages and the vendor&rsquo;s form and inbox. Next.js on Vercel</span>
          </li>
          <li>
            <b>App routes</b>
            <span className="small">Forms, replies, papers, decisions, samples, and a daily job for reminders</span>
          </li>
          <li>
            <b>Reading papers</b>
            <span className="small">A PDF&rsquo;s own text (unpdf), then OCR (Tesseract.js), then Gemini if code is not sure{gemini ? "" : ". Gemini is not set up here"}</span>
          </li>
          <li>
            <b>The fourteen checks</b>
            <span className="small">Plain TypeScript. No AI, no database, no network</span>
          </li>
          <li>
            <b>Cases and decisions</b>
            <span className="small">What happens next, the Approve lock, reminders, and the history</span>
          </li>
          <li>
            <b>Database and files</b>
            <span className="small">Neon Postgres keeps cases, papers, readings, runs and messages</span>
          </li>
        </ol>
      </section>

      <section className="sheet panel">
        <h2>Try VendorFlow in 3 steps</h2>
        <ol className="three">
          <li>
            <b>Run a normal vendor</b>
            <span className="small">See the papers read and all fourteen checks.</span>
            <RunSample story="coromandel" label="Run Coromandel Tiles" />
          </li>
          <li>
            <b>Run a hard case</b>
            <span className="small">See what the vendor is asked and what goes to a person.</span>
          </li>
          <li>
            <b>Look at the decision and history</b>
            <span className="small">The decision card, paper versions, messages and the history tab.</span>
          </li>
        </ol>
        <div className="acts" style={{ marginTop: 18 }}>
          <Link className="btn main" href="/lab">
            Open Test Lab
          </Link>
          <Link className="btn" href="/">
            View vendor dashboard
          </Link>
        </div>
      </section>

      <details className="sheet pad">
        <summary>Project scope and limits</summary>
        <div className="cards2">
          <div>
            <h3>Built and working</h3>
            <ul className="left">
              <li>Our AI form, the vendor inbox, the fourteen checks, messages and reminders</li>
              <li>Reading papers by PDF text and OCR, the decision card and the history</li>
              <li>The test lab, with seven sample vendors and faulty papers</li>
            </ul>
          </div>
          <div>
            <h3>Needs setting up</h3>
            <ul className="left">
              <li>Gemini: {gemini ? "set up on this server" : "not set up on this server"}. The free plan allows about 20 requests a day per model</li>
              <li>Email alerts through Resend: {email ? "set up on this server" : "not set up on this server"}. Without our own domain they reach only the account owner</li>
              <li>The Google Form is parked: its code is kept but not set up</li>
            </ul>
          </div>
          <div>
            <h3>Done by a person, not by the app</h3>
            <ul className="left">
              <li>The app does not contact any government register. A person checks the register and clicks to confirm</li>
              <li>The app does not contact any bank. A person calls the trusted contact and clicks to confirm</li>
              <li>The bank code list is made up</li>
            </ul>
          </div>
          <div>
            <h3>Demonstration only</h3>
            <ul className="left">
              <li>Made-up vendors, banks and papers only</li>
              <li>No sign-in: anyone with the link can open the team pages</li>
            </ul>
          </div>
        </div>
      </details>
    </div>
  );
}
