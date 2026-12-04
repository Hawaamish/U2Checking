const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
function section(start, end) {
  return html.slice(html.indexOf(start), html.indexOf(end));
}
const patchMarkup = (element, markup) => { element.innerHTML = markup; };

test("page search matches both labels and checklist text", () => {
  const context = vm.createContext({
    pages: [{ id: "1", label: "Page 1" }, { id: "2", label: "Page 2" }],
    its: id => id === "2" ? [{ text: "A Special Point" }] : [],
  });
  vm.runInContext(section("function matchingPages(", "function renderList("), context);
  assert.deepEqual(Array.from(context.matchingPages("PAGE 1"), p => p.id), ["1"]);
  assert.deepEqual(Array.from(context.matchingPages("special"), p => p.id), ["2"]);
  assert.equal(context.matchingPages("missing").length, 0);
});

test("gallery identifies the selected page and escapes page labels", () => {
  const elements = { gallerySearch: { value: "" }, galleryCount: {}, galleryGrid: {} };
  const context = vm.createContext({
    $: id => elements[id], patchMarkup,
    pages: [{ id: "1", label: "<Page>", image_path: "page.webp" }], cur: "1",
    matchingPages: () => [{ id: "1", label: "<Page>", image_path: "page.webp" }],
    pageThumbnailPath: path => path + ".thumb-240-v1",
    stat: () => ({ d: 1, n: 2, pc: 50 }),
    esc: value => String(value).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]),
  });
  vm.runInContext(section("function renderGallery(", "const commentIcon="), context);
  context.renderGallery();
  assert.match(elements.galleryGrid.innerHTML, /aria-current="page"/);
  assert.match(elements.galleryGrid.innerHTML, /&lt;Page&gt;/);
  assert.match(elements.galleryGrid.innerHTML, /<img data-p="page\.webp\.thumb-240-v1" data-original="page\.webp"/);
  assert.equal(elements.galleryCount.textContent, "1 of 1 pages");
});

test("page image fills the viewport without hiding checklist controls", async () => {
  const splitClasses = new Set(), attributes = { "aria-expanded": "false" };
  let restoredFocus = false, annotated = 0, managed = 0;
  const split = {
    classList: { toggle: (name, enabled) => enabled ? splitClasses.add(name) : splitClasses.delete(name) },
    querySelector: () => button,
  };
  const button = {
    id: "shotToggle", dataset: {},
    getAttribute: name => attributes[name],
    setAttribute: (name, value) => { attributes[name] = value; },
    focus: () => { restoredFocus = true; },
    closest: selector => selector === ".split" ? split : null,
  };
  const main = {};
  const context = vm.createContext({
    $: id => id === "main" ? main : {},
    P: () => ({}), closeMobileLayer() {}, backToPages() {},
    openComments() {}, addOne() {}, doPrint() {}, share() {}, openModal() {},
    openAnnotation: async () => { annotated++; }, openAnnotationManager: async () => { managed++; },
    confirm: () => false, toast() {}, fail() {}, scheduleSync() {}, rmFiles() {},
    sb: {}, annotationEdit: null,
  });
  vm.runInContext(section('$("main").onclick=async e=>{', '$("main").onchange='), context);
  await main.onclick({ target: { closest: () => button } });
  assert.equal(attributes["aria-expanded"], "true");
  assert.equal(attributes["aria-label"], "Close enlarged image view");
  assert.equal(splitClasses.has("image-expanded"), true);
  const closeButton = { id: "imageViewClose", dataset: {}, closest: () => split };
  await main.onclick({ target: { closest: () => closeButton } });
  assert.equal(attributes["aria-expanded"], "false");
  assert.equal(splitClasses.has("image-expanded"), false);
  assert.equal(restoredFocus, true);
  await main.onclick({ target: { closest: () => button } });
  assert.equal(attributes["aria-expanded"], "true");
  assert.equal(splitClasses.has("image-expanded"), true);
  await main.onclick({ target: { closest: () => ({ id: "zoomAnnotate", dataset: {} }) } });
  await main.onclick({ target: { closest: () => ({ id: "zoomManageAnnotations", dataset: {} }) } });
  assert.equal(annotated, 1);
  assert.equal(managed, 1);
  await main.onclick({ target: { closest: () => button } });
  assert.equal(attributes["aria-expanded"], "false");
  assert.equal(attributes["aria-label"], "Enlarge page image");
  assert.equal(splitClasses.has("image-expanded"), false);

  let pageId = "page";
  const rendered = {
    innerHTML: "", querySelectorAll: () => [],
    querySelector: selector => selector === ".split.image-expanded" && rendered.innerHTML.includes('class="split image-expanded"')
      ? { dataset: { page: "page" } } : null,
  };
  const renderContext = vm.createContext({
    $: () => rendered, patchMarkup, P: () => ({ id: pageId, label: "Page", image_path: "page.webp" }),
    its: () => [{ id: "item", text: "Point", done: false, created_by: "member@example.com" }], stat: () => ({ d: 0, n: 1, pc: 0 }),
    me: "member@example.com", isAdmin: false,
    canEditItem: item => renderContext.isAdmin || (!!item.created_by && item.created_by.toLowerCase() === renderContext.me.toLowerCase()),
    commentCounts: () => new Map(), filter: "all", pendingChecks: new Map(),
    commentIcon: "<svg></svg>", commentLabel: () => "Open comments", checkStatus: () => "",
    nm: () => "Member Name", memberColor: () => "#2166d1",
    esc: String, grow() {}, annotationMarkup: () => "", annotationsVisible: true, annotationEdit: null,
  });
  vm.runInContext(section("const pageIcons=", "function commentCounts()"), renderContext);
  vm.runInContext(section("function renderMain()", "function grow("), renderContext);
  renderContext.renderMain();
  for (const label of ["Annotate", "Hide annotations", "Manage annotations", "Share", "Print", "Edit page", "Delete page"]) {
    assert.match(rendered.innerHTML, new RegExp('aria-label="' + label + '" data-tooltip="' + label + '"><svg[^>]*aria-hidden="true">'));
  }
  renderContext.annotationsVisible = false;
  renderContext.renderMain();
  assert.match(rendered.innerHTML, /aria-label="Show annotations" data-tooltip="Show annotations"><svg/);
  renderContext.annotationsVisible = true;
  renderContext.renderMain();
  assert.match(rendered.innerHTML, /class="image-toggle" id="shotToggle"[^>]*aria-expanded="false"/);
  assert.match(rendered.innerHTML, /<input type="checkbox" data-c=/);
  assert.match(rendered.innerHTML, /class="it authored" style="--owner-color:#2166d1" data-item-row="item"/);
  assert.match(rendered.innerHTML, /<input type="checkbox" data-c="item"[^>]* aria-label="Mark point 1 as checked"/);
  assert.match(rendered.innerHTML, /data-t="item">Point<\/textarea>/);
  renderContext.its = () => [{ id: "other", text: "Another member's point", done: false, created_by: "other@example.com" }];
  renderContext.renderMain();
  assert.doesNotMatch(rendered.innerHTML, /data-c="other"[^>]* disabled/);
  assert.match(rendered.innerHTML, /data-t="other" readonly>/);
  assert.doesNotMatch(rendered.innerHTML, /data-x="other"/);
  renderContext.isAdmin = true;
  renderContext.renderMain();
  assert.doesNotMatch(rendered.innerHTML, /data-c="other"[^>]* disabled/);
  assert.match(rendered.innerHTML, /data-x="other"/);
  renderContext.its = () => [{ id: "legacy", text: "Older point", done: false, created_by: null }];
  renderContext.isAdmin = false;
  renderContext.renderMain();
  assert.doesNotMatch(rendered.innerHTML, /data-c="legacy"[^>]* disabled/);
  assert.match(rendered.innerHTML, /data-t="legacy" readonly>/);
  renderContext.its = () => [{ id: "item", text: "Point", done: false, created_by: "member@example.com" }];
  renderContext.renderMain();
  assert.match(rendered.innerHTML, /title="Drag to reorder; added by Member Name; use arrow keys to move"/);
  assert.match(rendered.innerHTML, /class="ib[^"]*" data-th=/);
  assert.match(rendered.innerHTML, /<div class="split" data-page="page">[\s\S]*class="image-toggle"[\s\S]*type="checkbox"[\s\S]*data-th=/);
  assert.match(rendered.innerHTML, /class="btn image-view-close" id="imageViewClose"/);
  rendered.innerHTML = rendered.innerHTML.replace('class="split" data-page=', 'class="split image-expanded" data-page=');
  renderContext.renderMain();
  assert.match(rendered.innerHTML, /class="split image-expanded" data-page="page"/);
  assert.match(rendered.innerHTML, /aria-expanded="true" aria-label="Close enlarged image view"/);
  assert.match(rendered.innerHTML, /class="annotation-view-tools"[^>]*>[\s\S]*id="zoomAnnotate"[\s\S]*data-annotation-visibility[\s\S]*id="zoomManageAnnotations"/);
  pageId = "another-page";
  renderContext.renderMain();
  assert.match(rendered.innerHTML, /class="split" data-page="another-page"/);
  assert.match(rendered.innerHTML, /aria-expanded="false" aria-label="Enlarge page image"/);
  assert.match(html, /\.split\.image-expanded\{position:fixed;inset:0;/);
  assert.match(html, /@keyframes image-slide-in-left/);
  assert.match(html, /@keyframes image-slide-in-right/);
});

test("selecting a gallery page keeps mobile detail history when already open", async () => {
  const calls = [], main = { scrollTop: 200 };
  const context = vm.createContext({
    cur: "1", notes: [{ id: "note" }], notesFor: "1", annotationCache: new Map(), annotationEdit: null,
    mobile: { matches: true },
    document: { body: { classList: { contains: () => true } } },
    $: () => main,
    showMobileDetail: () => calls.push("detail"),
    draw: () => calls.push("draw"),
    loadNotes: async () => calls.push("notes"),
  });
  vm.runInContext(section("async function selectPage(", '$("plist").onclick='), context);
  await context.selectPage("2");
  assert.equal(context.cur, "2");
  assert.equal(context.notes.length, 0);
  assert.equal(context.notesFor, null);
  assert.equal(main.scrollTop, 0);
  assert.deepEqual(calls, ["draw", "notes", "draw"]);
});

test("mobile back closes comments without discarding inline annotation drafts", () => {
  let handler, closed = 0, discarded = 0, restores = 0;
  const context = vm.createContext({
    window: { matchMedia: () => ({ matches: true }), addEventListener: (_type, fn) => { handler = fn; } },
    uuid: () => "nav", history: { state: null, pushState() {}, go: () => { restores++; } },
    annotationEdit: { inline: true, saving: false, strokes: [1], startSnapshot: "[]" },
    annotationChanged: edit => JSON.stringify(edit.strokes) !== edit.startSnapshot,
    annotationManager: null, commentSending: false, recStarting: false, pageSaving: false, rec: null,
    confirm: () => false, closeAnnotation: () => { discarded++; }, toast() {},
  });
  vm.runInContext(section("const mobile=window.matchMedia", "function showMobileDetail("), context);
  context.closeComment = () => { closed++; };
  vm.runInContext('mobileLayers.push({key:"detail",close(){}},{key:"comment",close:closeComment});mobileDepth=2', context);
  handler({ state: { trackerNav: { token: "nav", depth: 1 } } });
  assert.equal(closed, 1);
  assert.equal(discarded, 0);
  handler({ state: { trackerNav: { token: "nav", depth: 0 } } });
  assert.equal(restores, 1);
  assert.equal(discarded, 0);
});

test("mobile back keeps the root page in history instead of leaving the app", () => {
  let handler;
  const states = [];
  const context = vm.createContext({
    window: { matchMedia: () => ({ matches: true }), addEventListener: (_type, fn) => { handler = fn; } },
    uuid: () => "nav",
    history: { state: null, pushState: state => states.push(state) },
  });
  vm.runInContext(section("const mobile=window.matchMedia", "function showMobileDetail("), context);
  assert.equal(states.length, 1);
  assert.equal(states[0].trackerNav.token, "nav");
  assert.equal(states[0].trackerNav.depth, 0);
  handler({ state: { trackerNav: { token: "nav", depth: 0 } } });
  assert.equal(states.length, 2);
  assert.equal(states[1].trackerNav.token, "nav");
  assert.equal(states[1].trackerNav.depth, 0);
});

test("page list highlights general comments for each page independently", () => {
  const elements = {
    ovT: {}, ovB: { style: {} }, q: { value: "" }, plist: { querySelectorAll: () => [] },
    galleryM: { classList: { contains: () => false } },
  };
  const pages = [{ id: "1", label: "Page 1", image_path: "page.webp" }, { id: "2", label: "Page 2" }];
  const context = vm.createContext({
    $: id => elements[id], patchMarkup, pages, projectPages: () => pages, cur: "1", pageCommentCounts: new Map([["2", 2]]),
    pageCommentCountsError: false, matchingPages: () => pages, groupPages: (list, render) => list.map(render),
    stat: () => ({ d: 0, n: 0, pc: 0 }),
    isMentionSearch: () => false, esc: value => String(value), commentIcon: "<svg></svg>",
    pageThreadKey: id => "page:" + id, mClass: () => "", mAttr: () => "", mText: () => "",
    pinned: new Set(), pdots: () => "", railBadge: () => "", commentLabel: () => "Page comments",
  });
  vm.runInContext(section("function renderList(", "function renderGallery("), context);
  context.renderList();
  assert.match(elements.plist.innerHTML, /class="page-comment-btn" data-page-comments="1"[^>]*no comments/);
  assert.match(elements.plist.innerHTML, /class="page-comment-btn has" data-page-comments="2"[^>]*2 comments/);
  assert.match(elements.plist.innerHTML, /<\/button><button class="page-comment-btn/);
  assert.doesNotMatch(elements.plist.innerHTML, /<img\b/);
  assert.match(elements.plist.innerHTML, /Page 1/);
});

test("page comment counts discard stale results and report loading failures", async () => {
  const pending = [], messages = [];
  const context = vm.createContext({
    pageCommentCountsVersion: 0, pageCommentCounts: null, pageCommentCountsError: false,
    trackedLoad: (_table, request) => request,
    allRows: () => new Promise(resolve => pending.push(resolve)),
    toast: message => messages.push(message),
  });
  vm.runInContext(section("async function loadPageCommentCounts(", "async function loadNotifications("), context);
  const first = context.loadPageCommentCounts(), second = context.loadPageCommentCounts();
  pending[1]({ data: [{ page_id: "2" }, { page_id: "2" }], error: null });
  await second;
  pending[0]({ data: [{ page_id: "1" }], error: null });
  await first;
  assert.equal(context.pageCommentCounts.get("2"), 2);
  assert.equal(context.pageCommentCounts.has("1"), false);
  const failed = context.loadPageCommentCounts();
  pending[2]({ data: null, error: new Error("offline") });
  await failed;
  assert.equal(context.pageCommentCounts, null);
  assert.equal(context.pageCommentCountsError, true);
  assert.match(messages[0], /offline/);
});

test("comment media defers image and audio downloads", () => {
  const thread = { scrollHeight: 0, scrollTop: 0, clientHeight: 0 };
  const context = vm.createContext({
    notes: [{ id: "n", item_id: "item", author: "member@example.com", created_at: "2026-01-01",
      voice_path: "voice.webm", attachments: [{ type: "image/webp", path: "image.webp" },
        { type: "audio/webm", path: "audio.webm", name: "Audio" }] }],
    commentItem: "item", members: [], me: "member@example.com", isAdmin: false,
    $: () => thread, patchMarkup, threadItemId: id => id, pageThumbnailPath: path => path, nm: () => "Member", esc: String,
  });
  vm.runInContext(section("function renderCommentThread(", "function replyDescription("), context);
  context.renderCommentThread();
  assert.match(thread.innerHTML, /<img data-p="image.webp" loading="lazy"/);
  assert.equal((thread.innerHTML.match(/preload="none"/g) || []).length, 2);
});

test("background rendering preserves focused and unsaved checklist text", () => {
  const field = {
    nodeType: 1, tagName: "TEXTAREA", attributes: [], value: "My draft", defaultValue: "Original",
    hasAttribute: () => false, getAttribute: () => null, matches: () => true,
    selectionStart: 2, selectionEnd: 5,
  };
  const incoming = { attributes: [], value: "Remote text", hasAttribute: () => false, getAttribute: () => null };
  const context = vm.createContext({ document: { activeElement: field }, dirty: false, grow() {} });
  vm.runInContext(section("function renderKey(", "function busy("), context);
  context.patchNode(field, incoming);
  assert.equal(field.value, "My draft");
  assert.equal(field.selectionStart, 2);
  assert.equal(field.selectionEnd, 5);
  assert.equal(context.dirty, true);
  context.document.activeElement = null;
  context.patchNode(field, incoming);
  assert.equal(field.value, "My draft");
  context.patchNode(field, { ...incoming, value: "My draft" });
  assert.equal(field.defaultValue, "My draft");
  context.patchNode(field, incoming);
  assert.equal(field.value, "Remote text");
});

test("background rendering keeps the visible row in place when earlier rows change", () => {
  let position = 160;
  const anchor = { isConnected: true, getBoundingClientRect: () => ({ top: position, bottom: position + 40 }) };
  const element = {
    id: "main", scrollTop: 300, getBoundingClientRect: () => ({ top: 0, bottom: 400 }),
    querySelectorAll: () => [anchor],
  };
  const context = vm.createContext({
    document: { createElement: () => ({ content: {}, set innerHTML(_markup) {} }) },
    window: { innerHeight: 600 }, getComputedStyle: () => ({ overflowY: "auto" }),
  });
  vm.runInContext(section("function renderKey(", "function busy("), context);
  context.patchChildren = () => { position -= 60; };
  context.patchMarkup(element, "<div></div>");
  assert.equal(element.scrollTop, 240);
});

test("background rendering reuses existing rows when rows are inserted or removed", () => {
  const context = vm.createContext({ document: { activeElement: null } });
  vm.runInContext(section("function renderKey(", "function busy("), context);
  const row = id => ({
    nodeType: 1, tagName: "DIV", attributes: [], childNodes: [],
    hasAttribute: name => name === "data-item-row", getAttribute: () => id,
    matches: () => false, contains: () => false, cloneNode: () => row(id),
    get firstChild() { return null; },
    get nextSibling() { const i = this.parent.childNodes.indexOf(this); return this.parent.childNodes[i + 1] || null; },
  });
  const a = row("a"), b = row("b");
  const parent = {
    childNodes: [a, b], get firstChild() { return this.childNodes[0] || null; },
    insertBefore(node, before) {
      const old = this.childNodes.indexOf(node);
      if (old !== -1) this.childNodes.splice(old, 1);
      const i = before ? this.childNodes.indexOf(before) : this.childNodes.length;
      this.childNodes.splice(i, 0, node); node.parent = this;
    },
    removeChild(node) { this.childNodes.splice(this.childNodes.indexOf(node), 1); },
  };
  a.parent = parent; b.parent = parent;
  context.patchChildren(parent, { childNodes: [row("new"), row("b")] });
  assert.equal(parent.childNodes.length, 2);
  assert.equal(parent.childNodes[0].getAttribute("data-item-row"), "new");
  assert.equal(parent.childNodes[1], b);
});
