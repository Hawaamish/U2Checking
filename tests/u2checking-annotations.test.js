const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const source = html.slice(html.indexOf("/* ---------- page annotations ---------- */"), html.indexOf("/* ---------- render ---------- */"));

function setup(rows = [], user = "alice@example.com", admin = false) {
  const listeners = {}, messages = [], calls = [];
  const elements = {};
  for (const id of ["annotationM", "annotationImage", "annotationCanvas", "annotationUndo", "annotationSave", "annotationCancel", "bAnnotate", "zoomAnnotate", "zoomAnnotationCanvas", "zoomAnnotationUndo", "zoomAnnotationSave", "zoomAnnotationCancel", "annotationManageM", "annotationLayerList", "annotationManageClose", "bManageAnnotations", "zoomManageAnnotations"]) {
    elements[id] = { classList: { add() {}, remove() {} }, focus() {}, removeAttribute() {} };
  }
  elements.main = { querySelector: () => null };
  Object.assign(elements.annotationImage, { complete: true, naturalWidth: 100 });
  Object.assign(elements.annotationCanvas, {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 100 }),
    setPointerCapture() {}, lastElementChild: { setAttribute() {} },
  });
  Object.assign(elements.zoomAnnotationCanvas, {
    style: {},
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 }),
    setPointerCapture() {}, lastElementChild: { setAttribute() {} },
  });
  elements.shotToggle = { querySelector: () => ({ complete: true, naturalWidth: 100 }) };
  const page = { id: "page", image_path: "image" };
  const sb = {
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: structuredClone(rows), error: null }) }) }) }),
    rpc: async (name, args) => {
      calls.push({ name, ...structuredClone(args) });
      if (name === "delete_tracker_annotation_layer") {
        const layer = rows.find(row => row.owner === args.p_owner && row.image_path === args.p_image_path);
        if (!(args.p_owner === user || admin)) return { error: new Error("Permission denied") };
        if (!layer || layer.revision !== args.p_revision || !layer.strokes.length) return { error: new Error("The annotation layer changed") };
        layer.strokes = []; layer.revision++; return { data: layer.revision, error: null };
      }
      const current = rows.find(row => row.owner === user), revision = current?.revision || 0;
      if (revision !== args.p_revision) return { error: new Error("Your annotation layer changed elsewhere") };
      const next = { owner: user, image_path: args.p_image_path, revision: revision + 1, strokes: structuredClone(args.p_strokes) };
      if (current) Object.assign(current, next); else rows.push(next);
      return { data: next.revision, error: null };
    },
  };
  const context = vm.createContext({
    $: id => elements[id], P: () => page, sb, me: user, isAdmin: admin, nm: owner => owner, esc: value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),
    pushMobileLayer() {}, closeMobileLayer: (_key, close) => close(), allRows: query => query(false), toast: message => messages.push(message),
    draw() {}, confirm: () => true, fetchImageBlob: async () => ({}), cachedImageUrl: () => "blob:test",
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: (name, fn) => { listeners[name] = fn; } },
    window: { addEventListener: (name, fn) => { listeners[name] = fn; } },
  });
  vm.runInContext(source, context);
  return { context, elements, listeners, messages, calls, page, sb };
}

test("saved strokes are validated and only shown for their image", async () => {
  const row = { owner: "alice@example.com", image_path: "image", revision: 3, strokes: [{ color: "red", points: [[0, 10000], [5000, 3000]] }] };
  const { context, page } = setup([row]);
  const entry = await context.fetchAnnotations(page);
  assert.equal(entry.layers[0].revision, 3);
  assert.match(context.strokeMarkup(entry.layers[0].strokes), /M0 10000 L5000 3000/);
  assert.throws(() => context.strokeMarkup([{ color: 'red" onload="x', points: [[0, 0]] }]), /Invalid/);
  page.image_path = "replacement";
  const replaced = await context.fetchAnnotations(page);
  assert.equal(replaced.layers[0].revision, 3);
  assert.equal(replaced.imagePath, "replacement");
  await context.openAnnotation(page);
  assert.equal(context.annotationMarkup(page), "");
});

test("mouse and touch strokes, undo, shortcuts, and save retain the original image", async () => {
  const { context, elements, listeners, calls, page } = setup();
  await context.openAnnotation(page);
  const canvas = elements.annotationCanvas;
  const pointer = (id, x, y) => ({ pointerId: id, button: 0, clientX: x, clientY: y, currentTarget: canvas, preventDefault() {} });
  canvas.onpointerdown(pointer(1, 10, 20));
  canvas.onpointermove(pointer(1, 110, 70));
  canvas.onpointerup(pointer(1, 110, 70));
  canvas.onpointerdown(pointer(2, 210, 120));
  canvas.onpointerup(pointer(2, 210, 120));
  let prevented = false;
  listeners.keydown({ key: "z", ctrlKey: true, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  listeners.keydown({ key: "s", ctrlKey: true, preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "save_tracker_annotation_layer");
  assert.equal(calls[0].p_image_path, "image");
  assert.equal(JSON.stringify(calls[0].p_strokes), JSON.stringify([{ color: "red", width: 6, points: [[0, 0], [5000, 5000]] }]));
  assert.match(context.annotationMarkup(page), /M0 0 L5000 5000/);
});

test("members concurrently save separate layers and see both when reopening", async () => {
  const rows = [{ owner: "", image_path: "image", revision: 1, strokes: [{ color: "green", points: [[10, 10]] }] }];
  const alice = setup(rows), bob = setup(rows, "bob@example.com");
  await Promise.all([alice.context.openAnnotation(alice.page), bob.context.openAnnotation(bob.page)]);
  assert.match(alice.elements.annotationCanvas.innerHTML, /#168a47/);
  for (const [editor, x] of [[alice, 20], [bob, 80]]) {
    const canvas = editor.elements.annotationCanvas;
    const event = { pointerId: 1, button: 0, clientX: x, clientY: 30, currentTarget: canvas, preventDefault() {} };
    canvas.onpointerdown(event); canvas.onpointerup(event);
  }
  await Promise.all([alice.context.saveAnnotation(), bob.context.saveAnnotation()]);
  assert.deepEqual(rows.map(row => row.owner).sort(), ["", "alice@example.com", "bob@example.com"]);
  assert.equal(rows[1].strokes.length, 1);
  assert.equal(rows[2].strokes.length, 1);
  await alice.context.openAnnotation(alice.page);
  assert.equal((alice.elements.annotationCanvas.innerHTML.match(/<path/g) || []).length, 3);
  assert.equal((alice.context.annotationMarkup(alice.page).match(/<path/g) || []).length, 3);
});

test("the same member's concurrent edits conflict without discarding the draft", async () => {
  const rows = [], first = setup(rows), second = setup(rows);
  await Promise.all([first.context.openAnnotation(first.page), second.context.openAnnotation(second.page)]);
  for (const editor of [first, second]) {
    const canvas = editor.elements.annotationCanvas;
    const event = { pointerId: 1, button: 0, clientX: 20, clientY: 30, currentTarget: canvas, preventDefault() {} };
    canvas.onpointerdown(event); canvas.onpointerup(event);
  }
  await first.context.saveAnnotation();
  await second.context.saveAnnotation();
  assert.match(second.messages[0], /layer changed elsewhere/);
  assert.equal(second.elements.annotationSave.disabled, false);
  assert.equal(rows.length, 1);
});

test("visibility hides all layers without changing saved data or the editor", async () => {
  const rows = [
    { owner: "alice@example.com", image_path: "image", revision: 1, strokes: [{ color: "red", points: [[1, 1]] }] },
    { owner: "bob@example.com", image_path: "image", revision: 1, strokes: [{ color: "blue", points: [[2, 2]] }] },
  ];
  const { context, page, elements } = setup(rows);
  await context.openAnnotation(page);
  assert.equal((context.annotationMarkup(page).match(/<path/g) || []).length, 2);
  vm.runInContext("annotationsVisible=false", context);
  assert.equal(context.annotationMarkup(page), "");
  assert.equal((elements.annotationCanvas.innerHTML.match(/<path/g) || []).length, 2);
  vm.runInContext("annotationsVisible=true", context);
  assert.equal((context.annotationMarkup(page).match(/<path/g) || []).length, 2);
  assert.equal(rows[0].strokes.length, 1);
});

test("closing annotation dialogs returns focus to their zoom controls", async () => {
  const { context, page, elements } = setup();
  const focused = [];
  elements.main.querySelector = () => ({});
  elements.zoomAnnotate.focus = () => focused.push("annotate");
  elements.zoomManageAnnotations.focus = () => focused.push("manage");
  await context.openAnnotation(page);
  context.closeAnnotation();
  await context.openAnnotationManager(page);
  context.closeAnnotationManager();
  assert.deepEqual(focused, ["annotate", "manage"]);
});

test("zoom editing draws on the image, preserves drafts on cancel, and saves without the modal", async () => {
  const { context, page, elements, listeners, calls } = setup();
  elements.main.querySelector = () => ({ dataset: { page: "page" } });
  let modalOpened = false;
  elements.annotationM.classList.add = () => { modalOpened = true; };
  context.fetchImageBlob = () => { throw new Error("Zoom editing should reuse the displayed image"); };
  await context.openAnnotation(page, true);
  assert.equal(modalOpened, false);
  context.bindAnnotationCanvas(elements.zoomAnnotationCanvas);
  const canvas = elements.zoomAnnotationCanvas;
  const pointer = (x, y) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, currentTarget: canvas, preventDefault() {} });
  canvas.onpointerdown(pointer(200, 100));
  canvas.onpointermove(pointer(300, 150));
  canvas.onpointerup(pointer(300, 150));
  assert.equal(elements.zoomAnnotationSave.disabled, false);
  context.confirm = () => false;
  assert.equal(context.closeAnnotation(), false);
  assert.match(canvas.innerHTML, /M2500 2500/);
  listeners.keydown({ key: "s", ctrlKey: true, preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0].p_strokes), JSON.stringify([{ color: "red", width: 6, points: [[2500, 2500], [5000, 5000]] }]));
  assert.equal(modalOpened, false);
});

test("the selected size sets the stroke width and the cursor dot diameter", async () => {
  const { context, page, elements } = setup();
  elements.main.querySelector = () => ({ dataset: { page: "page" } });
  await context.openAnnotation(page, true);
  vm.runInContext('annotationEdit.width = 16; annotationEdit.color = "blue"', context);
  context.updateAnnotationCursor();
  const cursor = decodeURIComponent(elements.zoomAnnotationCanvas.style.cursor);
  assert.match(cursor, /r="8" fill="#2166d1"/);
  assert.match(cursor, /\) 11 11, crosshair$/);
  const canvas = elements.zoomAnnotationCanvas;
  context.bindAnnotationCanvas(canvas);
  canvas.onpointerdown({ pointerId: 1, button: 0, clientX: 200, clientY: 100, currentTarget: canvas, preventDefault() {} });
  assert.equal(vm.runInContext("annotationEdit.strokes[0].width", context), 16);
  assert.match(canvas.innerHTML, /stroke-width="16"/);
  assert.match(context.strokeMarkup([{ color: "red", points: [[1, 1]] }]), /stroke-width="3"/);
});

test("zoom editing reports an image that has not loaded", async () => {
  const { context, page, elements, messages } = setup();
  elements.main.querySelector = () => ({ dataset: { page: "page" } });
  elements.shotToggle.querySelector = () => ({ complete: false, naturalWidth: 0 });
  await context.openAnnotation(page, true);
  assert.match(messages[0], /Wait for the page image/);
});

test("members can delete their own layer; admins can delete other and earlier layers", async () => {
  const rows = [
    { owner: "", image_path: "image", revision: 1, strokes: [{ color: "green", points: [[1, 1]] }] },
    { owner: "alice@example.com", image_path: "image", revision: 2, strokes: [{ color: "red", points: [[2, 2]] }] },
    { owner: "bob@example.com", image_path: "image", revision: 3, strokes: [{ color: "blue", points: [[3, 3]] }] },
  ];
  const member = setup(rows);
  await member.context.openAnnotationManager(member.page);
  assert.equal((member.elements.annotationLayerList.innerHTML.match(/>Delete<\/button>/g) || []).length, 1);
  await member.context.deleteAnnotationLayer(2);
  assert.equal(member.calls.length, 0);
  await member.context.deleteAnnotationLayer(1);
  assert.equal(rows[1].strokes.length, 0);
  assert.equal(rows[1].revision, 3);
  assert.equal((member.context.annotationMarkup(member.page).match(/<path/g) || []).length, 2);
  const admin = setup(rows, "admin@example.com", true);
  await admin.context.openAnnotationManager(admin.page);
  assert.equal((admin.elements.annotationLayerList.innerHTML.match(/>Delete<\/button>/g) || []).length, 2);
  await admin.context.deleteAnnotationLayer(0);
  await admin.context.deleteAnnotationLayer(2);
  assert.equal(rows[0].strokes.length, 0);
  assert.equal(rows[2].strokes.length, 0);
  assert.equal(admin.context.annotationMarkup(admin.page), "");
});

test("deletion conflicts preserve the newer layer and report an error", async () => {
  const rows = [{ owner: "alice@example.com", image_path: "image", revision: 1, strokes: [{ color: "red", points: [[1, 1]] }] }];
  const { context, page, messages } = setup(rows);
  await context.openAnnotationManager(page);
  rows[0].revision = 2;
  await context.deleteAnnotationLayer(0);
  assert.match(messages[0], /layer changed/);
  assert.equal(rows[0].strokes.length, 1);
});

test("cancelled touch is discarded and a failed save keeps the draft", async () => {
  const { context, elements, messages, page, sb } = setup();
  await context.openAnnotation(page);
  const canvas = elements.annotationCanvas;
  const pointer = { pointerId: 7, button: 0, clientX: 20, clientY: 30, currentTarget: canvas, preventDefault() {} };
  canvas.onpointerdown(pointer);
  canvas.onpointercancel(pointer);
  assert.equal(elements.annotationSave.disabled, true);
  canvas.onpointerdown(pointer);
  canvas.onpointerup(pointer);
  sb.rpc = async () => ({ error: new Error("Annotations changed elsewhere") });
  await context.saveAnnotation();
  assert.match(messages[0], /changed elsewhere/);
  assert.equal(elements.annotationSave.disabled, false);
  await context.saveAnnotation();
  assert.equal(messages.length, 2);
});
