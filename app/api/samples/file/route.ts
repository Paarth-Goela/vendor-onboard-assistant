import { samplePapers } from "@/lib/samples/papers";

/** Download one made-up sample paper or photo, to try in our form. Only names from our own list are served. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const paper = samplePapers().find((p) => p.id === id);
  if (!paper) return new Response("We could not find that sample paper.", { status: 404 });
  const bytes = await paper.draw();
  const type = id.endsWith(".jpg") ? "image/jpeg" : "application/pdf";
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${id.replace(/\//g, "-").replace(/[^\w.-]/g, "_")}"`,
      "x-content-type-options": "nosniff",
    },
  });
}
