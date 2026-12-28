import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { inbox } from "@/lib/views";
import { Icon } from "@/components/icons";
import { AutoRefresh } from "@/components/auto-refresh";
import { ReplyBox } from "@/components/reply-box";
import { ChatPane } from "@/components/chat-pane";

export const metadata = { title: "Your messages" };

export default function Page({ params }: PageProps<"/inbox/[code]">) {
  return (
    <Suspense fallback={<p className="small">Loading your messages…</p>}>
      <Inbox params={params} />
    </Suspense>
  );
}

async function Inbox({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const { code } = await params;
  const v = await inbox(decodeURIComponent(code)).catch(() => undefined);
  if (v === undefined)
    return (
      <div className="sheet pad" role="alert">
        <h2>We could not load your messages</h2>
        <p className="small">Please reload the page in a minute.</p>
      </div>
    );
  if (!v)
    return (
      <div className="sheet pad">
        <h2>We could not find that case code</h2>
        <p className="small" style={{ marginTop: 6 }}>
          Check the link we sent you. The code looks like V-ABC23.
        </p>
      </div>
    );
  return (
    <div className="stack">
      <AutoRefresh seconds={4} />
      <div className="sheet pad">
        <p className="eyebrow">Vendor inbox</p>
        <h1>{v.name ?? "Your vendor setup"}</h1>
        <p className="small" style={{ marginTop: 6 }}>
          Case {v.code}. Messages from our assistant appear here, with any questions you asked in the form. Reply here, not in a new form.
        </p>
      </div>
      {!v.sentForm ? (
        <div className="sheet pad">
          <h2>Please fill in the form first</h2>
          <p className="small" style={{ margin: "6px 0 14px" }}>
            We have not received your form yet.
          </p>
          <Link className="btn main" href={`/form?case=${v.code}`}>
            Open the form
          </Link>
        </div>
      ) : (
        <section className="sheet chat">
          <div className="top">
            <h2>Messages</h2>
          </div>
          <div className="thread">
            {v.messages.length ? (
              v.messages.map((m) => (
                <div className={`msgb ${m.who === "vendor" ? "me" : ""}`} key={m.id}>
                  <p className="who">{m.who === "vendor" ? "You" : m.who === "team" ? "Our team" : "Our assistant"}</p>
                  <div className="tx">
                    {m.body}
                    {m.files?.length > 0 && (
                      <>
                        <br />
                        {m.files.map((f, i) => (
                          <span className="file" key={i}>
                            <Icon name="clip" />
                            {f}
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="small">Thank you. We are reading your papers now. A message will appear here in a minute.</p>
            )}
          </div>
          <ChatPane code={v.code} inThread />
          <ReplyBox code={v.code} quick={v.quick} country={v.country} decided={v.status !== "pending"} asking={v.asking} />
        </section>
      )}
    </div>
  );
}
