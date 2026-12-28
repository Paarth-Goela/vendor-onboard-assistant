import { MissingSetting } from "@/lib/settings";

/** A plain-words error when the database cannot be reached, with what to do. */
export function DbError({ err }: { err: unknown }) {
  console.error(err);
  return (
    <div className="sheet pad" role="alert">
      <h2>We could not load the vendors</h2>
      <p className="small" style={{ marginTop: 6 }}>
        {err instanceof MissingSetting
          ? `${err.setting} is not set. Fill in that line of .env.local (or Vercel's Environment Variables), then restart the app.`
          : "The database did not answer. Reload the page in a minute. If it keeps happening, open /setup to check the connection."}
      </p>
    </div>
  );
}
