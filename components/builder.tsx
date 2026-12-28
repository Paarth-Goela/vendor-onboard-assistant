"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { BuilderField, Spec } from "@/lib/builder";
import { Icon } from "./icons";
import { post } from "./post";

const MAX_FIELDS = 30;
const MAX_VALUE = 2000;
type AnswerKey = Extract<BuilderField, { type: "answer" }>["key"];
type Slot = "pan" | "gst" | "w9" | "bank" | "none";
type NewField = BuilderField extends infer T ? (T extends unknown ? Omit<T, "id"> : never) : never;

/** Every real form question, plus the upload boxes and a free field. */
const PALETTE: { id: string; label: string; make: () => NewField }[] = [
  { id: "company", label: "Company name (new case)", make: () => ({ type: "answer", key: "company", value: "" }) },
  { id: "contact", label: "Trusted contact (new case)", make: () => ({ type: "answer", key: "contact", value: "" }) },
  { id: "code", label: "Case code", make: () => ({ type: "answer", key: "code", value: "" }) },
  { id: "country", label: "Which country is your company in?", make: () => ({ type: "answer", key: "country", value: "" }) },
  { id: "office", label: "Which office will we pay?", make: () => ({ type: "answer", key: "office", value: "" }) },
  { id: "companyType", label: "What type of company are you?", make: () => ({ type: "answer", key: "companyType", value: "" }) },
  { id: "account1", label: "Bank account number", make: () => ({ type: "answer", key: "account1", value: "" }) },
  { id: "account2", label: "Bank account number again", make: () => ({ type: "answer", key: "account2", value: "" }) },
  { id: "group", label: "Are you part of a group of companies?", make: () => ({ type: "answer", key: "group", value: "" }) },
  { id: "parentName", label: "Parent company name", make: () => ({ type: "answer", key: "parentName", value: "" }) },
  { id: "nameReason", label: "Reason for a different name (reply)", make: () => ({ type: "answer", key: "nameReason", value: "" }) },
  { id: "message", label: "Message in words (reply)", make: () => ({ type: "answer", key: "message", value: "" }) },
  { id: "pan", label: "Upload box: PAN card", make: () => ({ type: "paper", slot: "pan", paperId: "" }) },
  { id: "gst", label: "Upload box: GST certificate", make: () => ({ type: "paper", slot: "gst", paperId: "" }) },
  { id: "w9", label: "Upload box: W-9", make: () => ({ type: "paper", slot: "w9", paperId: "" }) },
  { id: "bank", label: "Upload box: Bank proof", make: () => ({ type: "paper", slot: "bank", paperId: "" }) },
  { id: "upload", label: "A file from this computer", make: () => ({ type: "upload", slot: "none", fileName: "" }) },
  { id: "custom", label: "Your own field", make: () => ({ type: "custom", label: "", value: "" }) },
];
const LABEL = Object.fromEntries(
  PALETTE.flatMap((p) => {
    const f = p.make();
    return f.type === "answer" ? [[f.key, p.label]] : [];
  }),
) as Record<AnswerKey, string>;
const CHOICES: Partial<Record<AnswerKey, string[]>> = {
  country: ["India", "USA"],
  office: ["India", "USA"],
  companyType: ["Private limited", "Public limited", "LLP", "Partnership", "Sole proprietor", "LLC", "Corporation"],
  group: ["Yes", "No"],
};
const SLOT_LABEL: Record<Slot, string> = { pan: "PAN card box", gst: "GST certificate box", w9: "W-9 box", bank: "Bank proof box", none: "No box (as in a reply)" };

let counter = 0;
const newId = () => `n${Date.now().toString(36)}${(++counter).toString(36)}`;

export function Builder({
  papers,
  starts,
  open,
  initial,
  testId,
}: {
  papers: { id: string; label: string; faulty: boolean }[];
  starts: { key: string; title: string; spec: Spec }[];
  open: { id: string; label: string }[];
  initial: Spec | null;
  testId: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [fields, setFields] = useState<BuilderField[]>(initial?.fields ?? []);
  const [sendAs, setSendAs] = useState<"new" | "reply">(initial?.sendAs ?? "new");
  const [replyTo, setReplyTo] = useState(open[0]?.id ?? "");
  const [exp, setExp] = useState({
    next: initial?.expected?.next ?? "",
    ask: initial?.expected?.ask?.join(", ") ?? "",
    person: initial?.expected?.person?.join(", ") ?? "",
    reject: initial?.expected?.recommendReject ?? false,
  });
  const [adding, setAdding] = useState(PALETTE[0].id);
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState("");
  const files = useRef(new Map<string, File>());
  const dragging = useRef(false); // a drag ends with a click on the same button. Ignore that click
  const dndId = useId();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const full = fields.length >= MAX_FIELDS;

  const addAt = (paletteId: string, index = fields.length) => {
    if (full) return setMsg({ text: `A test can have at most ${MAX_FIELDS} fields.`, bad: true });
    const p = PALETTE.find((x) => x.id === paletteId)!;
    const f = { ...p.make(), id: newId() } as BuilderField;
    setFields((list) => [...list.slice(0, index), f, ...list.slice(index)]);
    setMsg({ text: `Added "${p.label}".`, bad: false });
  };
  const update = (id: string, patch: Partial<BuilderField>) => setFields((list) => list.map((f) => (f.id === id ? ({ ...f, ...patch } as BuilderField) : f)));
  const move = (i: number, by: number) => setFields((list) => (i + by < 0 || i + by >= list.length ? list : arrayMove(list, i, i + by)));
  const remove = (id: string) => {
    files.current.delete(id);
    setFields((list) => list.filter((f) => f.id !== id));
  };

  const onDragEnd = (e: DragEndEvent) => {
    setTimeout(() => (dragging.current = false), 50);
    const a = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    if (!over) return;
    if (a.startsWith("pal:")) {
      const at = over === "canvas" ? fields.length : Math.max(0, fields.findIndex((f) => f.id === over));
      addAt(a.slice(4), at);
      return;
    }
    if (a !== over && over !== "canvas") {
      const from = fields.findIndex((f) => f.id === a);
      const to = fields.findIndex((f) => f.id === over);
      if (from >= 0 && to >= 0) setFields((list) => arrayMove(list, from, to));
    }
  };

  const nums = (s: string) =>
    s
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 14);
  const spec = (): Spec => ({
    name: name.trim() || "Untitled test",
    sendAs,
    replyTo: sendAs === "reply" ? replyTo : null,
    fields: fields.map((f) => (f.type === "answer" || f.type === "custom" ? { ...f, value: f.value.slice(0, MAX_VALUE) } : f)),
    expected:
      exp.next || exp.ask.trim() || exp.person.trim() || exp.reject
        ? {
            ...(exp.next ? { next: exp.next as "person" | "vendor" | "ready" } : {}),
            ...(exp.ask.trim() || exp.next ? { ask: nums(exp.ask) } : {}),
            ...(exp.person.trim() || exp.next ? { person: nums(exp.person) } : {}),
            ...(exp.reject ? { recommendReject: true } : {}),
          }
        : null,
  });

  const send = async () => {
    if (fields.some((f) => f.type === "paper" && !f.paperId)) return setMsg({ text: "Pick a paper for every upload box, or remove the empty ones.", bad: true });
    if (sendAs === "reply" && !replyTo) return setMsg({ text: "Pick the case this reply is for.", bad: true });
    const data = new FormData();
    data.set("spec", JSON.stringify(spec()));
    for (const f of fields) if (f.type === "upload" && files.current.get(f.id)) data.set(`upload_${f.id}`, files.current.get(f.id)!);
    setBusy("send");
    const out = await post("/api/lab/builder", data);
    setBusy("");
    if (!out.ok) return setMsg({ text: out.error, bad: true });
    router.push(`/vendor/${out.body.caseId}`);
  };
  const save = async () => {
    setBusy("save");
    const out = await post("/api/lab", { action: "save-test", spec: spec(), id: testId ?? undefined });
    setBusy("");
    if (!out.ok) return setMsg({ text: out.error, bad: true });
    setMsg({ text: `Saved as "${spec().name}". It is listed under Saved tests in the test lab.${fields.some((f) => f.type === "upload") ? " Files from this computer are not kept with a test." : ""}`, bad: false });
    if (!testId) router.replace(`/lab/builder?test=${out.body.id}`);
  };
  const startFrom = (key: string) => {
    const s = starts.find((x) => x.key === key);
    if (!s) return;
    files.current.clear();
    setFields(s.spec.fields.map((f) => ({ ...f, id: newId() })));
    setName(`${s.title}, changed`);
    setSendAs("new");
    setExp({ next: s.spec.expected?.next ?? "", ask: s.spec.expected?.ask?.join(", ") ?? "", person: s.spec.expected?.person?.join(", ") ?? "", reject: Boolean(s.spec.expected?.recommendReject) });
    setMsg({ text: `Loaded ${s.title}. Change one thing and send it to see what happens.`, bad: false });
  };

  return (
    <>
      <Link className="link" href="/lab">
        Test lab
      </Link>
      <div className="head" style={{ marginTop: 6 }}>
        <h1>Test form builder</h1>
        <p>
          <b>For testing only. Vendors never see this.</b> Put together any submission, correct or faulty, and send it through the same reading and checks as a
          real form. It does not change the vendor&apos;s form.
        </p>
      </div>
      {msg.text && (
        <p className={msg.bad ? "problem" : "note"} role={msg.bad ? "alert" : "status"} style={{ marginBottom: 18 }}>
          {msg.text}
        </p>
      )}
      <div className="sheet pad" style={{ marginBottom: 18 }}>
        <div className="two" style={{ marginTop: 0 }}>
          <label className="field">
            <span>Test name</span>
            <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="For example: W-9 in the PAN box" />
          </label>
          <label className="field">
            <span>Start from a sample</span>
            <select value="" onChange={(e) => startFrom(e.target.value)}>
              <option value="">Choose a sample vendor…</option>
              {starts.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={() => (dragging.current = true)}
        onDragCancel={() => setTimeout(() => (dragging.current = false), 50)}
        onDragEnd={onDragEnd}
      >
        <div className="builder">
          <div className="sheet pad">
            <h2>Fields</h2>
            <p className="small" style={{ margin: "4px 0 10px" }}>
              Drag one onto the test, or press it to add it at the end.
            </p>
            <div className="b-pal">
              {PALETTE.map((p) => (
                <PaletteItem key={p.id} id={p.id} label={p.label} onAdd={() => !dragging.current && addAt(p.id)} disabled={full} />
              ))}
            </div>
          </div>
          <div className="stack">
            <div className="sheet pad">
              <div className="sum">
                <h2>
                  The test submission <span className="small">{fields.length} of {MAX_FIELDS} fields</span>
                </h2>
                <span className="acts">
                  <label className="field" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span className="sr">Add field</span>
                    <select value={adding} onChange={(e) => setAdding(e.target.value)} style={{ width: "auto", maxWidth: 230 }}>
                      {PALETTE.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn sm" onClick={() => addAt(adding)} disabled={full}>
                    Add field
                  </button>
                </span>
              </div>
              <Canvas>
                <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                  {fields.length ? (
                    fields.map((f, i) => (
                      <FieldCard key={f.id} f={f} i={i} last={i === fields.length - 1} papers={papers} files={files} update={update} move={move} remove={remove} />
                    ))
                  ) : (
                    <p className="small">Empty. Drag fields here, press one on the left, or start from a sample. Any field can be left out, to test what is missing.</p>
                  )}
                </SortableContext>
              </Canvas>
            </div>
            <div className="sheet pad">
              <h2>What should happen? (optional)</h2>
              <p className="small" style={{ margin: "4px 0 6px" }}>
                After the run, the test lab compares this with what did happen.
              </p>
              <div className="two">
                <label className="field">
                  <span>The case should go to</span>
                  <select value={exp.next} onChange={(e) => setExp({ ...exp, next: e.target.value })}>
                    <option value="">Don&apos;t check</option>
                    <option value="ready">Ready to approve</option>
                    <option value="vendor">The vendor (amber)</option>
                    <option value="person">A person (red)</option>
                  </select>
                </label>
                <label className="toggle" style={{ alignSelf: "end", paddingBottom: 8 }}>
                  <input type="checkbox" checked={exp.reject} onChange={(e) => setExp({ ...exp, reject: e.target.checked })} />
                  It should recommend rejecting
                </label>
                <label className="field">
                  <span>Amber checks, by number</span>
                  <input value={exp.ask} onChange={(e) => setExp({ ...exp, ask: e.target.value })} placeholder="For example: 1, 2, 4" />
                </label>
                <label className="field">
                  <span>Red checks, by number</span>
                  <input value={exp.person} onChange={(e) => setExp({ ...exp, person: e.target.value })} placeholder="For example: 13" />
                </label>
              </div>
            </div>
            <div className="sheet pad">
              <h2>Send it</h2>
              <div className="two">
                <label className="field">
                  <span>Send as</span>
                  <select value={sendAs} onChange={(e) => setSendAs(e.target.value as "new" | "reply")}>
                    <option value="new">A new form</option>
                    <option value="reply" disabled={!open.length}>
                      A reply to an open sample case
                    </option>
                  </select>
                </label>
                {sendAs === "reply" && (
                  <label className="field">
                    <span>Reply to</span>
                    <select value={replyTo} onChange={(e) => setReplyTo(e.target.value)}>
                      {open.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="acts" style={{ marginTop: 14 }}>
                <button className="btn main" onClick={send} disabled={Boolean(busy)}>
                  {busy === "send" ? "Sending…" : sendAs === "new" ? "Send as a new form" : "Send as a reply"}
                </button>
                <button className="btn" onClick={save} disabled={Boolean(busy)}>
                  {busy === "save" ? "Saving…" : testId ? "Save changes to this test" : "Save as a test"}
                </button>
              </div>
              <p className="small" style={{ marginTop: 10 }}>
                The same size, page and daily limits apply as for a real form. Your own fields are kept as data. No check uses them, and no AI follows their text.
              </p>
            </div>
          </div>
        </div>
      </DndContext>
    </>
  );
}

function PaletteItem({ id, label, onAdd, disabled }: { id: string; label: string; onAdd: () => void; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `pal:${id}`, disabled });
  return (
    <button
      ref={setNodeRef}
      className="btn sm"
      style={{ transform: CSS.Translate.toString(transform), opacity: isDragging ? 0.6 : 1, position: "relative", zIndex: isDragging ? 10 : undefined }}
      {...listeners}
      {...attributes}
      onClick={onAdd}
      onKeyDown={(e) => {
        // Enter adds the field. Space starts a keyboard drag, handled by the library.
        if (e.key === "Enter") {
          e.preventDefault();
          onAdd();
          return;
        }
        listeners?.onKeyDown?.(e);
      }}
      aria-label={`${label}. Press Enter to add it, or Space to drag it.`}
    >
      {label}
    </button>
  );
}

function Canvas({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: "canvas" });
  return (
    <div ref={setNodeRef} className={`b-drop ${isOver ? "over" : ""}`} style={{ marginTop: 12 }}>
      {children}
    </div>
  );
}

function FieldCard({
  f,
  i,
  last,
  papers,
  files,
  update,
  move,
  remove,
}: {
  f: BuilderField;
  i: number;
  last: boolean;
  papers: { id: string; label: string; faulty: boolean }[];
  files: React.RefObject<Map<string, File>>;
  update: (id: string, patch: Partial<BuilderField>) => void;
  move: (i: number, by: number) => void;
  remove: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const [fileName, setFileName] = useState(f.type === "upload" ? f.fileName : "");
  const title =
    f.type === "answer" ? LABEL[f.key] : f.type === "paper" ? "Sample paper" : f.type === "upload" ? "A file from this computer" : "Your own field";
  const slotSelect = (slot: Slot) => (
    <label className="field">
      <span>Put it in</span>
      <select value={slot} onChange={(e) => update(f.id, { slot: e.target.value as Slot })}>
        {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => (
          <option key={s} value={s}>
            {SLOT_LABEL[s]}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div ref={setNodeRef} className={`b-field ${isDragging ? "dragging" : ""}`} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <button ref={setActivatorNodeRef} className="grip" {...listeners} {...attributes} aria-label={`Drag "${title}". Press Space, then the arrow keys`}>
        <Icon name="grip" />
      </button>
      <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
        <div className="fr">
          <h3>{title}</h3>
          <span className="acts">
            <button className="btn sm" onClick={() => move(i, -1)} disabled={i === 0}>
              Move up
            </button>
            <button className="btn sm" onClick={() => move(i, 1)} disabled={last}>
              Move down
            </button>
            <button className="btn sm no" onClick={() => remove(f.id)}>
              Remove
            </button>
          </span>
        </div>
        {f.type === "answer" &&
          (CHOICES[f.key] ? (
            <label className="field">
              <span>Answer</span>
              <input list={`c-${f.id}`} value={f.value} maxLength={MAX_VALUE} onChange={(e) => update(f.id, { value: e.target.value })} placeholder="Pick or type any value. Empty is allowed" />
              <datalist id={`c-${f.id}`}>
                {CHOICES[f.key]!.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          ) : f.key === "message" || f.key === "nameReason" ? (
            <label className="field">
              <span>Text</span>
              <textarea value={f.value} maxLength={MAX_VALUE} onChange={(e) => update(f.id, { value: e.target.value })} />
            </label>
          ) : (
            <label className="field">
              <span>Answer</span>
              <input value={f.value} maxLength={MAX_VALUE} onChange={(e) => update(f.id, { value: e.target.value })} placeholder="Empty is allowed" />
            </label>
          ))}
        {f.type === "paper" && (
          <div className="two" style={{ marginTop: 0 }}>
            <label className="field">
              <span>Paper</span>
              <select value={f.paperId} onChange={(e) => update(f.id, { paperId: e.target.value })}>
                <option value="">Choose a sample paper…</option>
                <optgroup label="Correct papers">
                  {papers
                    .filter((p) => !p.faulty)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Faulty papers">
                  {papers
                    .filter((p) => p.faulty)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
            {slotSelect(f.slot)}
          </div>
        )}
        {f.type === "upload" && (
          <div className="two" style={{ marginTop: 0 }}>
            <label className="field">
              <span>File {fileName ? `(${fileName})` : ""}</span>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  files.current.set(f.id, file);
                  setFileName(file.name);
                  update(f.id, { fileName: file.name.slice(0, 200) });
                }}
              />
            </label>
            {slotSelect(f.slot)}
          </div>
        )}
        {f.type === "custom" && (
          <div className="two" style={{ marginTop: 0 }}>
            <label className="field">
              <span>Question</span>
              <input value={f.label} maxLength={100} onChange={(e) => update(f.id, { label: e.target.value })} />
            </label>
            <label className="field">
              <span>Answer</span>
              <textarea value={f.value} maxLength={MAX_VALUE} onChange={(e) => update(f.id, { value: e.target.value })} />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
