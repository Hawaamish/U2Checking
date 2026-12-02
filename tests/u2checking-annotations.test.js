const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const source = html.slice(html.indexOf("/* ---------- page annotations ---------- */"), html.indexOf("/* ---------- render ---------- */"));

const sampleMembers = [
  { email: "alice@example.com", name: "Alice", role: "member", color: "blue" },
  { email: "bob@example.com", name: "Bob", role: "member", color: "red" },
  { email: "admin@example.com", name: "Admin", role: "admin", color: "green" },
];

function setup(rows = [], user = "alice@example.com", admin = false) {
  const listeners = {}, messages = [], calls = [];
  const elements = {};
  for (const id of ["annotationM", "annotationImage", "annotationCanvas", "annotationUndo", "annotationSave", "annotationCancel", "annotationEraser", "annotationColorDot", "bAnnotate", "zoomAnnotate", "zoomAnnotationCanvas", "zoomAnnotationUndo", "zoomAnnotationSave", "zoomAnnotationCancel", "zoomAnnotationEraser", "annotationManageM", "annotationLayerList", "annotationManageClose", "bManageAnnotations", "zoomManageAnnotations"]) {
    elements[id] = { classList: { add() {}, remove() {} }, focus() {}, removeAttribute() {}, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, style: { setProperty() {} } };
  }
  elements.main = { querySelector: () => null };
  Object.assign(elements.annotationImage, { complete: true, naturalWidth: 100 });
  Object.assign(elements.annotationCanvas, {
    style: {},
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 100 }),
    setPointerCapture() {}, appendChild() {}, lastElementChild: { setAttribute() {} },
  });
  Object.assign(elements.zoomAnnotationCanvas, {
    style: {},
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 }),
    setPointerCapture() {}, appendChild() {}, lastElementChild: { setAttribute() {} },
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
    $: id => elements[id], P: () => page, sb, me: user, isAdmin: admin, members: sampleMembers,
    nm: owner => owner, esc: value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),
    pushMobileLayer() {}, closeMobileLayer: (_key, close) => close(), allRows: query => query(false), toast: message => messages.push(message),
    draw() {}, confirm: () => true, fetchImageBlob: async () => ({}), cachedImageUrl: () => "blob:test",
    navigator: {},
    document: {
      querySelector: () => null, querySelectorAll: () => [], addEventListener: (name, fn) => { listeners[name] = fn; },
      createElementNS: () => ({ setAttribute() {} }),
    },
    window: { addEventListener: (name, fn) => { listeners[name] = fn; } },
    setTimeout: fn => { context.shapeTimerFn = fn; return 1; }, clearTimeout: () => { context.shapeTimerFn = null; },
  });
  vm.runInContext(source, context);
  return { context, elements, listeners, messages, calls, page, sb };
}

test("saved strokes are validated and only shown for their image", async () => {
  const row = { owner: "alice@example.com", image_path: "image", revision: 3, strokes: [{ points: [[0, 10000], [5000, 3000]] }] };
  const { context, page } = setup([row]);
  const entry = await context.fetchAnnotations(page);
  assert.equal(entry.layers[0].revision, 3);
  assert.match(context.strokeMarkup(entry.layers[0].strokes, "#2166d1"), /M0 10000 L5000 3000/);
  assert.match(context.strokeMarkup(entry.layers[0].strokes, "#2166d1"), /stroke="#2166d1"/);
  assert.throws(() => context.strokeMarkup([{ points: [[0, 0, 0]] }], "#2166d1"), /Invalid/);
  assert.throws(() => context.strokeMarkup([{ points: [] }], "#2166d1"), /Invalid/);
  page.image_path = "replacement";
  const replaced = await context.fetchAnnotations(page);
  assert.equal(replaced.layers[0].revision, 3);
  assert.equal(replaced.imagePath, "replacement");
  await context.openAnnotation(page);
  assert.equal(context.annotationMarkup(page), "");
});

test("legacy strokes keep their own saved color and width; new strokes use the member's color and the fixed size", async () => {
  const row = { owner: "bob@example.com", image_path: "image", revision: 1, strokes: [
    { color: "green", width: 10, points: [[1, 1], [2, 2]] },
    { points: [[3, 3], [4, 4]] },
  ] };
  const { context, page } = setup([row]);
  const entry = await context.fetchAnnotations(page);
  const markup = context.strokeMarkup(entry.layers[0].strokes, context.memberColor("bob@example.com"));
  assert.match(markup, /stroke="#168a47" stroke-width="10"/);
  assert.match(markup, /stroke="#e53935" stroke-width="3"/);
});

test("editing and saving a legacy layer preserves its existing stroke styling", async () => {
  const legacyStroke = { color: "green", width: 10, points: [[100, 200], [300, 400]] };
  const rows = [{ owner: "alice@example.com", image_path: "image", revision: 4, strokes: [legacyStroke] }];
  const { context, elements, calls, page } = setup(rows);
  await context.openAnnotation(page);
  const canvas = elements.annotationCanvas;
  const pointer = { pointerId: 1, button: 0, clientX: 110, clientY: 70, currentTarget: canvas, preventDefault() {} };
  canvas.onpointerdown(pointer);
  canvas.onpointerup(pointer);
  await context.saveAnnotation();
  assert.deepEqual(calls[0].p_strokes[0], legacyStroke);
  assert.equal(JSON.stringify(calls[0].p_strokes[1]), JSON.stringify({ points: [[5000, 5000]] }));
  assert.deepEqual(rows[0].strokes[0], legacyStroke);
  assert.match(context.strokeMarkup(rows[0].strokes, context.memberColor("alice@example.com")), /stroke="#168a47" stroke-width="10"/);
});

test("the eraser removes only this member's strokes and can be undone", async () => {
  const rows = [
    { owner: "alice@example.com", image_path: "image", revision: 1, strokes: [{ color: "green", width: 10, points: [[100, 200], [300, 400]] }] },
    { owner: "bob@example.com", image_path: "image", revision: 1, strokes: [{ color: "red", width: 6, points: [[8000, 8000], [9000, 9000]] }] },
  ];
  const { context, elements, page } = setup(rows);
  await context.openAnnotation(page);
  context.toggleAnnotationEraser();
  assert.equal(elements.annotationEraser.attributes["aria-pressed"], "true");
  const canvas = elements.annotationCanvas;
  const pointer = { pointerId: 5, button: 0, clientX: 14, clientY: 23, currentTarget: canvas, preventDefault() {} };
  canvas.onpointerdown(pointer);
  canvas.onpointerup(pointer);
  assert.equal(vm.runInContext("annotationEdit.strokes.length", context), 0);
  assert.match(canvas.innerHTML, /stroke="#e53935" stroke-width="6"/);
  assert.doesNotMatch(canvas.innerHTML, /stroke="#168a47"/);
  context.undoAnnotation();
  assert.equal(vm.runInContext("annotationEdit.strokes.length", context), 1);
  assert.match(canvas.innerHTML, /stroke="#168a47" stroke-width="10"/);
  canvas.onpointerdown(pointer);
  canvas.onpointerup(pointer);
  await context.saveAnnotation();
  assert.deepEqual(rows[0].strokes, []);
  assert.deepEqual(rows[1].strokes, [{ color: "red", width: 6, points: [[8000, 8000], [9000, 9000]] }]);
});

test("validStrokes rejects an unrecognized legacy color or a non-integer legacy width", () => {
  const { context } = setup();
  assert.throws(() => context.strokeMarkup([{ color: "not-a-color", points: [[1, 1]] }], "#000"), /Invalid/);
  assert.throws(() => context.strokeMarkup([{ width: 0, points: [[1, 1]] }], "#000"), /Invalid/);
  assert.throws(() => context.strokeMarkup([{ width: "6", points: [[1, 1]] }], "#000"), /Invalid/);
});

test("each member draws in their own fixed, assigned color", () => {
  const { context } = setup();
  assert.equal(context.memberColor("alice@example.com"), "#2166d1");
  assert.equal(context.memberColor("bob@example.com"), "#e53935");
  assert.equal(context.memberColor("ALICE@EXAMPLE.COM"), "#2166d1");
  assert.equal(context.memberColor(""), "#78909c");
  assert.equal(context.memberColor("unknown@example.com"), "#546e7a");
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
  assert.equal(JSON.stringify(calls[0].p_strokes), JSON.stringify([{ points: [[0, 0], [5000, 5000]] }]));
  assert.match(context.annotationMarkup(page), /M0 0 L5000 5000/);
  assert.match(context.annotationMarkup(page), /stroke="#2166d1"/);
});

test("members concurrently save separate layers and see both when reopening", async () => {
  const rows = [{ owner: "", image_path: "image", revision: 1, strokes: [{ points: [[10, 10]] }] }];
  const alice = setup(rows), bob = setup(rows, "bob@example.com");
  await Promise.all([alice.context.openAnnotation(alice.page), bob.context.openAnnotation(bob.page)]);
  assert.match(alice.elements.annotationCanvas.innerHTML, /#78909c/);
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
  const combined = alice.context.annotationMarkup(alice.page);
  assert.equal((combined.match(/<path/g) || []).length, 3);
  assert.match(combined, /#2166d1/);
  assert.match(combined, /#e53935/);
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
    { owner: "alice@example.com", image_path: "image", revision: 1, strokes: [{ points: [[1, 1]] }] },
    { owner: "bob@example.com", image_path: "image", revision: 1, strokes: [{ points: [[2, 2]] }] },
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
  assert.equal(JSON.stringify(calls[0].p_strokes), JSON.stringify([{ points: [[2500, 2500], [5000, 5000]] }]));
  assert.equal(modalOpened, false);
});

test("the cursor marker uses the member's assigned color at a fixed size", async () => {
  const { context, page, elements } = setup();
  elements.main.querySelector = () => ({ dataset: { page: "page" } });
  await context.openAnnotation(page, true);
  context.updateAnnotationCursor();
  const cursor = decodeURIComponent(elements.zoomAnnotationCanvas.style.cursor);
  assert.match(cursor, /fill="#2166d1"/);
  const canvas = elements.zoomAnnotationCanvas;
  context.bindAnnotationCanvas(canvas);
  canvas.onpointerdown({ pointerId: 1, button: 0, clientX: 200, clientY: 100, currentTarget: canvas, preventDefault() {} });
  assert.match(canvas.innerHTML, /stroke-width="3"/);
  assert.match(canvas.innerHTML, /stroke="#2166d1"/);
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
    { owner: "", image_path: "image", revision: 1, strokes: [{ points: [[1, 1]] }] },
    { owner: "alice@example.com", image_path: "image", revision: 2, strokes: [{ points: [[2, 2]] }] },
    { owner: "bob@example.com", image_path: "image", revision: 3, strokes: [{ points: [[3, 3]] }] },
  ];
  const member = setup(rows);
  await member.context.openAnnotationManager(member.page);
  assert.equal((member.elements.annotationLayerList.innerHTML.match(/>Delete<\/button>/g) || []).length, 1);
  assert.equal((member.elements.annotationLayerList.innerHTML.match(/class="color-dot"/g) || []).length, 3);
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
  const rows = [{ owner: "alice@example.com", image_path: "image", revision: 1, strokes: [{ points: [[1, 1]] }] }];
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

test("classifyShapePoints snaps a long, mostly-straight gesture to a line", () => {
  const { context } = setup();
  const points = [[0, 0], [2000, 1900], [4000, 4100], [6000, 6000]];
  assert.equal(JSON.stringify(context.classifyShapePoints(points)), JSON.stringify([[0, 0], [6000, 6000]]));
});

test("classifyShapePoints snaps a closed, boxy gesture to a rectangle outline", () => {
  const { context } = setup();
  const corners = [[1000, 1000], [5000, 1000], [5000, 4000], [1000, 4000]];
  const points = [];
  for (let side = 0; side < 4; side++) {
    const [ax, ay] = corners[side], [bx, by] = corners[(side + 1) % 4];
    for (let i = 0; i < 10; i++) points.push([ax + (bx - ax) * (i / 10), ay + (by - ay) * (i / 10)]);
  }
  points.push(corners[0]);
  const shape = context.classifyShapePoints(points);
  assert.equal(shape.length, 5);
  const xs = shape.map(p => p[0]), ys = shape.map(p => p[1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [1000, 5000]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [1000, 4000]);
});

test("classifyShapePoints snaps a closed, round gesture to a circle", () => {
  const { context } = setup();
  const points = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    points.push([3000 + Math.cos(a) * 2000, 3000 + Math.sin(a) * 2000]);
  }
  const shape = context.classifyShapePoints(points);
  assert.ok(shape.length > 5);
  for (const [x, y] of shape) assert.ok(Math.abs(Math.hypot(x - 3000, y - 3000) - 2000) < 5);
});

test("classifyShapePoints leaves a tiny gesture (such as a tap) untouched", () => {
  const { context } = setup();
  const points = [[100, 100], [110, 105], [95, 108]];
  assert.deepEqual(context.classifyShapePoints(points), points);
});

test("a quick touch drag before the hold delay elapses stays freehand", async () => {
  const { context, elements, page } = setup();
  await context.openAnnotation(page);
  const canvas = elements.annotationCanvas;
  const down = { pointerId: 3, button: 0, pointerType: "touch", clientX: 10, clientY: 20, currentTarget: canvas, preventDefault() {} };
  canvas.onpointerdown(down);
  assert.ok(context.shapeTimerFn);
  canvas.onpointermove({ pointerId: 3, clientX: 40, clientY: 20, currentTarget: canvas });
  assert.equal(context.shapeTimerFn, null);
  canvas.onpointerup({ pointerId: 3, currentTarget: canvas });
  const stroke = vm.runInContext("annotationEdit.strokes[0]", context);
  assert.equal(stroke.points.length, 2);
});

test("a long press on touch arms shape mode and snaps the drag to a shape", async () => {
  const { context, elements, page } = setup();
  await context.openAnnotation(page);
  const canvas = elements.annotationCanvas;
  const down = { pointerId: 4, button: 0, pointerType: "touch", clientX: 10, clientY: 20, currentTarget: canvas, preventDefault() {} };
  canvas.onpointerdown(down);
  context.shapeTimerFn();
  assert.equal(vm.runInContext("annotationEdit.shapeArmed", context), true);
  canvas.onpointermove({ pointerId: 4, clientX: 210, clientY: 120, currentTarget: canvas });
  canvas.onpointerup({ pointerId: 4, currentTarget: canvas });
  const stroke = vm.runInContext("annotationEdit.strokes[0]", context);
  assert.equal(stroke.points.length, 2);
  assert.equal(JSON.stringify(stroke.points[0]), JSON.stringify([0, 0]));
});
