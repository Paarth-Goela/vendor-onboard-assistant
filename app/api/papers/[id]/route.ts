import { connection } from "next/server";
import { sql } from "@/lib/db";
import { body, guard, ok, str } from "@/lib/http";
import { deleteFile } from "@/lib/papers/keep";

/** Open or download a kept paper, for our team. Served as a download-safe type only. ?download=1 saves it. */
export async function GET(req: Request, ctx: RouteContext<"/api/papers/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const download = new URL(req.url).searchParams.get("download") === "1";
  const db = await sql();
  const rows = (await db`select mime, file_name, encode(data, 'base64') as b64, wiped_at, deleted_at, deleted_by, deleted_reason
                         from papers where id = ${id}`) as {
    mime: string | null;
    file_name: string;
    b64: string | null;
    wiped_at: string | null;
    deleted_at: string | null;
    deleted_by: string | null;
    deleted_reason: string | null;
  }[];
  const p = rows[0];
  if (!p) return new Response("We could not find this paper.", { status: 404 });
  if (!p.b64) {
    const why = p.deleted_at
      ? `This file was deleted by a person on ${new Date(p.deleted_at).toUTCString()}. Reason: ${p.deleted_reason ?? "none given"}.`
      : p.wiped_at
        ? "This file was wiped under an older rule that kept files for less than 48 hours."
        : "This file was not kept, because it had a problem.";
    return new Response(why, { status: 410, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const type = p.mime === "application/pdf" || p.mime === "image/png" || p.mime === "image/jpeg" ? p.mime : "application/octet-stream";
  return new Response(Buffer.from(p.b64, "base64"), {
    headers: {
      "content-type": type,
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${p.file_name.replace(/[^\w.-]/g, "_")}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "private, no-store",
    },
  });
}

/** A person deletes the file, with a reason. The row and the history stay. */
export async function DELETE(req: Request, ctx: RouteContext<"/api/papers/[id]">) {
  return guard(async () => {
    const { id } = await ctx.params;
    await deleteFile(id, str((await body(req)).reason, 500));
    return ok();
  });
}
