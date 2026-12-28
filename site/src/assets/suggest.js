import { api } from "./api.js";

const form = document.getElementById("suggest");
const error = document.getElementById("form-error");
const PROMPTS = {
  text: "What should it say?",
  record: "What should we add?",
  explanation: "Your explanation",
  translation: "Your translation",
};

const kind = () => form.elements.kind.value;
function showFields() {
  for (const field of form.querySelectorAll("[data-for]"))
    field.hidden = !field.dataset.for.split(" ").includes(kind());
  document.getElementById("proposal-label").textContent = PROMPTS[kind()];
  document.getElementById("source-hint").textContent = ["text", "record"].includes(kind())
    ? "Needed for changes to the legal record"
    : "Optional";
}
function clearError() {
  error.textContent = "";
  const input = form.querySelector("[aria-invalid]");
  if (input) {
    input.removeAttribute("aria-invalid");
    const descriptions = (input.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter((id) => id && id !== error.id);
    if (descriptions.length) input.setAttribute("aria-describedby", descriptions.join(" "));
    else input.removeAttribute("aria-describedby");
  }
}

const params = new URLSearchParams(location.search);
if (params.has("target")) form.elements.target.value = params.get("target");
if (params.has("clause")) form.elements.clause.value = params.get("clause");
showFields();
const button = form.querySelector("button[type=submit]");
button.disabled = false;
let attempt;
let previousContents;

form.addEventListener("input", clearError);
form.addEventListener("change", (event) => event.target.name === "kind" && showFields());
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  button.disabled = true;
  button.textContent = "Sending…";
  const { "cf-turnstile-response": turnstile = "", ...fields } = Object.fromEntries(
    new FormData(form),
  );
  for (const section of form.querySelectorAll("[data-for][hidden]")) {
    for (const input of section.querySelectorAll("[name]")) delete fields[input.name];
  }
  const contents = JSON.stringify(fields);
  if (contents !== previousContents) {
    attempt = crypto.randomUUID();
    previousContents = contents;
  }
  try {
    const { id } = await api("suggestions", { ...fields, turnstile, attempt });
    document.getElementById("reference").textContent = id;
    document.getElementById("follow").href = `/suggestions/?ref=${id}`;
    attempt = undefined;
    previousContents = undefined;
    form.hidden = true;
    const sent = document.getElementById("sent");
    sent.hidden = false;
    sent.focus();
  } catch (problem) {
    error.textContent = problem.message;
    // The widget must not have the id "turnstile": it would shadow Cloudflare's window.turnstile.
    const input =
      problem.field === "turnstile"
        ? document.getElementById("spam-check")
        : form.elements[problem.field];
    if (input instanceof HTMLElement) {
      input.setAttribute("aria-invalid", "true");
      input.setAttribute(
        "aria-describedby",
        [input.getAttribute("aria-describedby"), error.id].filter(Boolean).join(" "),
      );
      input.focus();
    }
    // Each spam check token works once, so a retry needs a new one.
    window.turnstile?.reset();
  } finally {
    button.disabled = false;
    button.textContent = "Send suggestion";
  }
});
