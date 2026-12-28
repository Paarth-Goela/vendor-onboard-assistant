/**
 * Vendor onboarding: the script for our Google Form.
 * Paste this into the form's script editor (the three dots menu, then "Script editor").
 * Under Project Settings, add two script properties: APP_URL (for example https://your-app.vercel.app)
 * and FORM_SECRET (the same value as FORM_SECRET in Vercel). Then run setup once and allow it.
 * It sends each answer and file to our app, then moves the file to the bin, because our app has it now.
 */
const PROPS = PropertiesService.getScriptProperties();
const MAX = 4 * 1024 * 1024;

function setup() {
  ScriptApp.newTrigger("onFormSubmit").forForm(FormApp.getActiveForm()).onFormSubmit().create();
}

function onFormSubmit(e) {
  const responseId = e.response.getId();
  const answers = {};
  const files = [];
  e.response.getItemResponses().forEach((r) => {
    const title = r.getItem().getTitle();
    const value = r.getResponse();
    if (!value || !value.length) return;
    if (r.getItem().getType() === FormApp.ItemType.FILE_UPLOAD) {
      [].concat(value).forEach((id) => files.push({ title, id }));
    } else {
      answers[title] = value;
    }
  });
  send("start", { responseId, answers: JSON.stringify(answers), files: String(files.length) });
  files.forEach((f, i) => {
    const file = DriveApp.getFileById(f.id);
    const part = { responseId, index: String(i), question: f.title, name: file.getName() };
    if (file.getSize() > MAX) part.tooBig = "true";
    else part.file = file.getBlob();
    send("file", part);
    file.setTrashed(true); // our app has it now
  });
  send("finish", { responseId });
}

function send(step, payload) {
  for (let tries = 1; tries <= 3; tries++) {
    const res = UrlFetchApp.fetch(PROPS.getProperty("APP_URL") + "/api/google-form/" + step, {
      method: "post",
      headers: { "x-form-secret": PROPS.getProperty("FORM_SECRET") },
      payload,
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() < 300) return;
    Utilities.sleep(1000 * tries);
  }
  throw new Error("Our app did not accept: " + step);
}
