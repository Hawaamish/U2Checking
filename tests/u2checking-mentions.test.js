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

test("typing a mention detects its query at the caret without matching email addresses", () => {
  const context = vm.createContext({});
  vm.runInContext(section("function findMentionQuery(", "function hideMentionPicker("), context);
  const mention = context.findMentionQuery("Hello @Al, please check", 9, 9);
  assert.equal(mention.start, 6);
  assert.equal(mention.end, 9);
  assert.equal(mention.query, "Al");
  assert.equal(context.findMentionQuery("alice@example.com", 6, 6), null);
  assert.equal(context.findMentionQuery("@[alice@example.com]", 20, 20), null);
  assert.equal(context.findMentionQuery("@Ali", 1, 4), null);
  assert.equal(context.findMentionQuery("مرحبا @علي", 10, 10).query, "علي");
});

function mentionComposer() {
  const attributes = {}, draft = {}, messages = [];
  const text = {
    value: "", selectionStart: 0, selectionEnd: 0,
    setAttribute: (key, value) => { attributes[key] = value; },
    removeAttribute: key => { delete attributes[key]; },
    setRangeText(value, start, end) {
      this.value = this.value.slice(0, start) + value + this.value.slice(end);
      this.selectionStart = this.selectionEnd = start + value.length;
    },
    focus() {},
  };
  const picker = { hidden: true };
  const options = {
    buttons: [],
    set innerHTML(markup) {
      this.markup = markup;
      this.buttons = [...markup.matchAll(/id="(mentionOption\d+)"[^>]*data-mention="([^"]+)"/g)].map(match => ({
        id: match[1], dataset: { mention: match[2] },
        setAttribute() {}, scrollIntoView() {},
        closest() { return this; },
        click() { options.onclick({ target: this }); },
      }));
    },
    querySelector: () => options.buttons[0],
    querySelectorAll: () => options.buttons,
  };
  const highlight = { innerHTML: "", scrollTop: 0, scrollLeft: 0 };
  const elements = { commentText: text, commentHighlight: highlight, mentionPicker: picker, mentionOptions: options, commentM: { addEventListener() {} } };
  const context = vm.createContext({
    $: id => elements[id], window: { addEventListener() {} },
    members: [{ email: "hj@example.com", name: "Haji" }, { email: "ha@example.com", name: "Harry" }, { email: "me@example.com", name: "Me" }],
    me: "me@example.com", notificationsReady: true, commentItem: "item",
    esc: value => value, nm: email => ({ "hj@example.com": "Haji", "ha@example.com": "Harry" })[email], pd: () => draft, toast: message => messages.push(message),
  });
  vm.runInContext(section("let mentionRange=", "function addCommentFiles("), context);
  context.positionMentionPicker = () => {};
  context.syncCommentHighlight = () => {};
  function type(value, caret = value.length) {
    text.value = value; text.selectionStart = text.selectionEnd = caret;
    text.oninput({ target: text });
  }
  function key(key, shiftKey = false) {
    let prevented = false;
    text.onkeydown({ key, shiftKey, preventDefault() { prevented = true; } });
    return prevented;
  }
  return { context, text, picker, options, attributes, draft, highlight, messages, type, key };
}

test("mention suggestions filter at the caret and Tab inserts the selected member", () => {
  const c = mentionComposer();
  c.type("Hello @h, thanks", 8);
  assert.deepEqual(c.options.buttons.map(button => button.dataset.mention), ["hj@example.com", "ha@example.com"]);
  assert.equal(c.attributes["aria-expanded"], "true");
  assert.equal(c.key("ArrowDown"), true);
  assert.equal(c.attributes["aria-activedescendant"], "mentionOption1");
  assert.equal(c.key("Tab"), true);
  assert.equal(c.text.value, "Hello @Harry, thanks");
  assert.equal(c.draft.text, "Hello @[ha@example.com], thanks");
  assert.match(c.highlight.innerHTML, /<span>@Harry<\/span>/);
  assert.equal(c.picker.hidden, true);
  c.type("@hj");
  assert.deepEqual(c.options.buttons.map(button => button.dataset.mention), ["hj@example.com"]);
  assert.equal(c.key("Tab"), true);
  assert.equal(c.text.value, "@Haji ");
  assert.equal(c.draft.text, "@[hj@example.com] ");
});

test("editing around tags preserves their identity; editing a name removes its tag", () => {
  const c = mentionComposer();
  c.type("@hj");
  c.key("Tab");
  c.text.selectionStart = c.text.selectionEnd = 0;
  c.text.onbeforeinput({ target: c.text });
  c.text.value = "Hi " + c.text.value;
  c.text.selectionStart = c.text.selectionEnd = 3;
  c.text.oninput({ target: c.text });
  assert.equal(c.draft.text, "Hi @[hj@example.com] ");
  assert.match(c.highlight.innerHTML, /<span>@Haji<\/span>/);
  c.text.selectionStart = c.text.selectionEnd = 6;
  c.text.onbeforeinput({ target: c.text });
  c.text.value = "Hi @HaXji ";
  c.text.selectionStart = c.text.selectionEnd = 7;
  c.text.oninput({ target: c.text });
  assert.equal(c.draft.text, "Hi @HaXji ");
  assert.doesNotMatch(c.highlight.innerHTML, /<span>/);
});

test("members with the same name retain distinct identities through edits", () => {
  const c = mentionComposer();
  c.draft.displayText = "@Alex @Alex";
  c.draft.text = "@[one@example.com] @[two@example.com]";
  c.draft.mentions = [
    { start: 0, end: 5, email: "one@example.com" },
    { start: 6, end: 11, email: "two@example.com" },
  ];
  c.context.saveCommentText(c.draft, "@Alex and @Alex", 6, 10);
  assert.equal(c.draft.text, "@[one@example.com] and @[two@example.com]");
  c.context.saveCommentText(c.draft, "@Alex and @Al", 13, 13);
  assert.equal(c.draft.text, "@[one@example.com] and @Al");
});

test("mention picker leaves Tab alone without a match and rejects a stale selection", () => {
  const c = mentionComposer();
  c.type("@missing");
  assert.match(c.options.markup, /No matching members/);
  assert.equal(c.key("Tab"), false);
  c.type("@h");
  assert.equal(c.key("Tab", true), false);
  c.text.selectionStart = c.text.selectionEnd = 0;
  c.options.buttons[0].click();
  assert.equal(c.text.value, "@h");
  assert.match(c.messages[0], /Mention changed/);
  c.context.notificationsReady = false;
  c.type("@h");
  assert.match(c.options.markup, /Notifications are unavailable/);
  assert.equal(c.key("Tab"), false);
});

test("mention rendering escapes names and ordinary comment text", () => {
  const context = vm.createContext({
    members: [{ email: "alice@example.com", name: "<Alice>" }],
    nm: () => "<Alice>",
    esc: value => String(value).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]),
  });
  vm.runInContext(section("function renderMentionText(", "function renderCommentThread("), context);
  assert.equal(
    context.renderMentionText('<script> @[alice@example.com] @[unknown@example.com]'),
    '&lt;script&gt; <span class="mention">@&lt;Alice&gt;</span> @[unknown@example.com]',
  );
});

test("member labels use display names, including for the signed-in member", () => {
  const context = vm.createContext({
    members: [{ email: "alice@example.com", name: "Alice Example" }],
  });
  vm.runInContext(section("const nm=e=>", "const pageCollator="), context);
  assert.equal(vm.runInContext('nm("ALICE@example.com")', context), "Alice Example");
  assert.equal(vm.runInContext('nm("unknown@example.com")', context), "unknown");
});

test("realtime notification accepts only new mentions for the signed-in member", () => {
  const calls = [];
  const context = vm.createContext({
    me: "me@example.com", notificationsReady: true, notifications: [], notificationsVersion: 0,
    sameId: (a, b) => String(a) === String(b),
    renderNotifications: () => calls.push("render"),
    announceNotification: row => calls.push(row.id),
  });
  vm.runInContext(section("function receiveNotification(", "function announceNotification("), context);
  context.receiveNotification({ id: 1, recipient: "other@example.com" });
  context.receiveNotification({ id: 2, recipient: "me@example.com" });
  context.receiveNotification({ id: 2, recipient: "me@example.com" });
  assert.deepEqual(calls, ["render", 2]);
  assert.equal(context.notifications.length, 1);
  assert.equal(context.notificationsVersion, 1);
});

test("notification refresh announces only newly discovered unread mentions", async () => {
  const announced = [];
  const incoming = [
    { id: 1, note_id: "note-1", read_at: null },
    { id: 2, note_id: "note-2", read_at: null },
    { id: 3, note_id: "note-3", read_at: "2026-01-01" },
  ];
  const context = vm.createContext({
    me: "me@example.com", notificationsReady: true, notifications: [{ id: 1 }], notificationsVersion: 0,
    notificationsError: "",
    trackedLoad: (_table, request) => request, allRows: async () => ({ data: incoming, error: null }),
    sb: { from: () => ({ select: () => ({ in: async (_column, ids) => ({
      data: ids.map(id => ({ id, body: "Please review this point" })), error: null,
    }) }) }) },
    announceNotification: row => announced.push(row.id),
    renderNotifications() {},
    toast(message) { throw new Error(message); },
  });
  vm.runInContext(section("async function loadNotifications(", "function receiveNotification("), context);
  await context.loadNotifications();
  assert.deepEqual(announced, [2]);
  assert.equal(context.notifications.length, 3);
  assert.equal(context.notifications[1].comment_preview, "Please review this point");
});

test("notification loading failure disables mentions and reports the error", async () => {
  const messages = [];
  const context = vm.createContext({
    me: "me@example.com", notificationsReady: true, notifications: [], notificationsVersion: 0,
    notificationsError: "",
    trackedLoad: (_table, request) => request, allRows: async () => ({ data: null, error: new Error("database unavailable") }),
    renderNotifications() {},
    toast: message => messages.push(message),
  });
  vm.runInContext(section("async function loadNotifications(", "function receiveNotification("), context);
  await context.loadNotifications();
  assert.equal(context.notificationsReady, false);
  assert.match(messages[0], /database unavailable/);
});

test("a rejected notification request reports the error without breaking the tracker", async () => {
  const messages = [];
  const context = vm.createContext({
    me: "me@example.com", notificationsReady: false, notifications: [], notificationsVersion: 0,
    notificationsError: "",
    trackedLoad: (_table, request) => request, allRows: async () => { throw new Error("network unavailable"); },
    renderNotifications() {},
    toast: message => messages.push(message),
  });
  vm.runInContext(section("async function loadNotifications(", "function receiveNotification("), context);
  await context.loadNotifications();
  assert.equal(context.notificationsReady, false);
  assert.match(messages[0], /network unavailable/);
});

test("an outdated notification schema prompts the database upgrade", async () => {
  const messages = [];
  const context = vm.createContext({
    me: "me@example.com", notificationsReady: true, notifications: [], notificationsVersion: 0,
    notificationsError: "",
    trackedLoad: (_table, request) => request, allRows: async () => ({ data: null, error: { code: "42703", message: "column kind does not exist" } }),
    renderNotifications() {}, toast: message => messages.push(message),
  });
  vm.runInContext(section("async function loadNotifications(", "function receiveNotification("), context);
  await context.loadNotifications();
  assert.equal(context.notificationsReady, false);
  assert.match(messages[0], /updated tracker-mentions\.sql/);
});

test("reply controls appear for other members' comments, whether tagged or not", () => {
  const thread = { innerHTML: "" };
  const context = vm.createContext({
    commentItem: "item", me: "bob@example.com", isAdmin: false,
    members: [{ email: "alice@example.com" }, { email: "bob@example.com" }],
    notificationsReady: true, commentSending: false,
    notes: [
      { id: "1", item_id: "item", author: "alice@example.com", body: "Hi @[BOB@example.com]", created_at: "2026-01-01" },
      { id: "2", item_id: "item", author: "alice@example.com", body: "No tag", created_at: "2026-01-01", reply_to: "missing" },
      { id: "3", item_id: "item", author: "bob@example.com", body: "@[bob@example.com]", created_at: "2026-01-01" },
    ],
    $: () => thread, patchMarkup, nm: email => email, esc: value => String(value),
    renderMentionText: value => value,
  });
  vm.runInContext(section("const pageThreadKey=", "function commentLabel("), context);
  vm.runInContext(section("function renderCommentThread(", "function renderMain("), context);
  context.renderCommentThread();
  assert.match(thread.innerHTML, /data-reply="1"/);
  assert.match(thread.innerHTML, /data-reply="2"/);
  assert.doesNotMatch(thread.innerHTML, /data-reply="3"/);
  assert.match(thread.innerHTML, /Reply to a deleted comment/);
  context.notificationsReady = false;
  context.renderCommentThread();
  assert.match(thread.innerHTML, /data-reply="1" aria-label="Reply to alice@example\.com" title="Reply to this message \(swipe right on mobile\)" disabled/);
});

test("unread mention markers stay on the matching point or page discussion", () => {
  const context = vm.createContext({
    notifications: [
      { id: 1, page_id: "p1", item_id: null, kind: "mention", read_at: null },
      { id: 2, page_id: "p1", item_id: "i1", kind: "mention", read_at: null },
      { id: 3, page_id: "p2", item_id: null, kind: "mention", read_at: null },
    ],
  });
  vm.runInContext(section("const unreadMentions=", "function commentCounts("), context);

  assert.equal(context.mClass("page:p1"), " mentioned");
  assert.equal(context.mAttr("page:p1"), ' data-mn="@ You"');
  assert.equal(context.mClass("page:p2"), " mentioned");
  assert.equal(context.unreadMentions("i1").length, 1);
  assert.equal(context.unreadMentions("page:p1").length, 1);
  assert.equal(context.unreadMentions("page:p2").length, 0);

  context.notifications[0].read_at = "2026-01-02T00:00:00Z";
  assert.equal(context.mClass("page:p1"), "");
  assert.equal(context.mAttr("page:p1"), "");
});

test("revealing a selected page scrolls to it and respects reduced motion", () => {
  const calls = [], classes = [];
  const row = {
    dataset: { pageRow: "p1" }, offsetWidth: 100,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: 300, bottom: 340 }),
    classList: { remove: value => classes.push(["remove", value]), add: value => classes.push(["add", value]) },
  };
  const list = {
    scrollTop: 0, clientTop: 0, clientHeight: 100, scrollHeight: 1000,
    getBoundingClientRect: () => ({ top: 100 }),
    querySelectorAll: () => [row],
    scrollTo: options => calls.push(options),
  };
  const context = vm.createContext({
    $: () => list,
    window: { matchMedia: () => ({ matches: false }) },
  });
  vm.runInContext(section("function revealSelectedPage(", "function renderGallery("), context);
  context.revealSelectedPage("p1");
  assert.equal(calls[0].behavior, "smooth");
  assert.equal(calls[0].top, 170);
  assert.deepEqual(classes, [["remove", "notification-focus"], ["add", "notification-focus"]]);

  context.window.matchMedia = () => ({ matches: true });
  context.revealSelectedPage("p1");
  assert.equal(calls[1].behavior, "auto");
});

test("@me search lists each direct mention and opens the selected comment", () => {
  const opened = [], elements = { plist: {}, q: {} };
  const context = vm.createContext({
    notificationsReady: true, notificationsError: "",
    notifications: [
      { id: "n1", note_id: "c1", page_id: "p1", item_id: "i1", sender: "alice@example.com", kind: "mention", read_at: null, comment_preview: "Please review" },
      { id: "n2", note_id: "c2", page_id: "p2", item_id: null, sender: "bob@example.com", kind: "mention", read_at: "read", comment_preview: "Already seen" },
      { id: "n3", note_id: "c3", page_id: "p1", item_id: "i1", sender: "carol@example.com", kind: "reply", read_at: null, comment_preview: "Reply only" },
    ],
    pages: [{ id: "p1", label: "Page 1" }, { id: "p2", label: "Page 2" }],
    sameId: (a, b) => String(a) === String(b), nm: email => email,
    esc: value => String(value), renderMentionText: value => value,
    projectPages: () => [], stat() {}, $: id => elements[id], patchMarkup: (_element, html) => { elements.plist.html = html; },
    openNotification: id => opened.push(id), selectPage() {}, hydrate() {},
  });
  vm.runInContext(section("function isMentionSearch(", "function renderGallery("), context);
  vm.runInContext(section('$("plist").onclick=', '$("q").oninput='), context);

  assert.equal(context.isMentionSearch(" @ME "), true);
  const results = context.mentionSearchMarkup();
  assert.match(results, /data-notification="n1"/);
  assert.match(results, /Page 1/);
  assert.match(results, /data-notification="n2"/);
  assert.doesNotMatch(results, /n3|Reply only/);
  assert.equal((results.match(/class="mention-search-result/g) || []).length, 2);

  const button = { dataset: { notification: "n1" }, closest: selector => selector === "[data-notification]" ? button : null };
  elements.plist.onclick({ target: button });
  assert.deepEqual(opened, ["n1"]);
});

test("opening a mentioned comment clears its marker and highlights that message", async () => {
  const updated = [], highlighted = [];
  const target = {
    dataset: { note: "note-1" },
    classList: { add: name => highlighted.push(name) },
    scrollIntoView() {},
  };
  const elements = {
    commentM: { classList: { contains: () => true } },
    commentThread: { querySelectorAll: () => [target] },
  };
  const context = vm.createContext({
    notifications: [{ id: "notification-1", note_id: "note-1", page_id: "p1", item_id: "i1", kind: "mention", read_at: null }],
    notificationsVersion: 0, me: "member@example.com", commentItem: null,
    $: id => elements[id], document: { querySelectorAll: () => [] },
    syncMentionMarks() {}, sameId: (a, b) => String(a) === String(b),
    renderNotifications() {}, openComments(id) { this.commentItem = id; return "opened"; },
    sb: { from: () => ({ update: value => {
      updated.push(value);
      return { in: (_column, ids) => ({ eq: async () => {
        assert.equal(Array.from(ids).join(","), "notification-1");
        return { error: null };
      } }) };
    } }) },
    console: { error() {} },
  });
  vm.runInContext(section("const unreadMentions=", "function commentCounts("), context);
  vm.runInContext(section("/* ---------- unread @mention marker:", "/* ---------- close notifications by clicking outside */"), context);

  assert.equal(context.openComments("i1"), "opened");
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(updated.length, 1);
  assert.ok(updated[0].read_at);
  assert.ok(context.notifications[0].read_at);
  assert.deepEqual(highlighted, ["notification-target"]);
  assert.equal(context.mType("i1"), "");
});

test("sending a reply links it to the original and refuses unavailable targets", async () => {
  const sent = [], messages = [], elements = { commentSend: {}, commentText: { value: "" }, commentThread: { scrollHeight: 300 } };
  const draft = { text: "Thanks", files: [], voices: [], replyTo: "original" };
  const context = vm.createContext({
    commentSending: false, recStarting: false, rec: null, commentItem: "item", commentPage: "page",
    notificationsReady: true, notes: [{ id: "original", item_id: "item" }],
    pend: { item: draft }, pd: () => draft, $: id => elements[id],
    canReplyToComment: () => true,
    renderCommentDraft() {}, renderCommentHighlight() {}, toast: message => messages.push(message),
    noteColumns: "id", scheduleSync() {}, trackReturning: async (_table, request) => ({ result: await request, ids: new Set() }),
    sb: { from: () => ({ insert: note => ({ select: () => ({ single: async () => { sent.push(note); return { data: { id: "new" }, error: null }; } }) }) }) },
    loadNotes: async () => {}, loadPageCommentCounts: async () => {}, draw() {}, fail: error => { throw error; },
  });
  vm.runInContext(section("const pageThreadKey=", "function commentLabel("), context);
  vm.runInContext(section('$("commentSend").onclick=async()=>{', '$("commentRec").onclick='), context);
  await elements.commentSend.onclick();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].reply_to, "original");
  assert.equal(sent[0].body, "Thanks");
  assert.equal(context.pend.item, undefined);
  assert.equal(elements.commentThread.scrollTop, 300);
  assert.doesNotMatch(messages.join(" "), /couldn’t refresh/i);
  context.notificationsReady = false;
  await elements.commentSend.onclick();
  assert.equal(sent.length, 1);
  assert.match(messages.at(-1), /Notifications are unavailable/);
  context.notificationsReady = true;
  context.notes = [];
  await elements.commentSend.onclick();
  assert.equal(sent.length, 1);
  assert.match(messages.at(-1), /message is unavailable/i);
});

test("swiping right on another member's message starts a reply", () => {
  const listeners = {};
  const thread = { addEventListener: (name, handler) => { listeners[name] = handler; } };
  const classes = new Set();
  const variables = new Map();
  const bubble = {
    dataset: { note: "other" },
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
    style: {
      setProperty: (name, value) => variables.set(name, value),
      removeProperty: name => variables.delete(name),
    },
  };
  const draft = { replyTo: null };
  const elements = { commentThread: thread, commentText: { focus() {} } };
  const context = vm.createContext({
    commentItem: "item", commentSending: false, notificationsReady: true,
    notes: [
      { id: "other", item_id: "item", author: "alice@example.com" },
      { id: "mine", item_id: "item", author: "bob@example.com" },
    ],
    me: "bob@example.com", threadItemId: () => "item",
    canReplyToComment: note => note.author !== "bob@example.com",
    pd: () => draft, renderCommentDraft() {}, $: id => elements[id],
  });
  vm.runInContext(section("function startCommentReply(", '$("commentThread").onclick=async e=>{'), context);
  const target = id => ({ closest: () => ({ ...bubble, dataset: { note: id } }) });
  listeners.touchstart({ touches: [{ clientX: 0, clientY: 0 }], target: target("other") });
  listeners.touchmove({ touches: [{ clientX: 32, clientY: 2 }] });
  assert.equal(variables.get("--reply-swipe-x"), "32px");
  assert.equal(classes.has("reply-swiping"), true);
  listeners.touchend({ changedTouches: [{ clientX: 80, clientY: 5 }] });
  assert.equal(draft.replyTo, "other");
  assert.equal(variables.has("--reply-swipe-x"), false);
  assert.equal(classes.has("reply-swiping"), false);

  draft.replyTo = null;
  listeners.touchstart({ touches: [{ clientX: 0, clientY: 0 }], target: target("other") });
  listeners.touchend({ changedTouches: [{ clientX: 20, clientY: 80 }] });
  assert.equal(draft.replyTo, null);
  listeners.touchstart({ touches: [{ clientX: 0, clientY: 0 }], target: target("mine") });
  listeners.touchend({ changedTouches: [{ clientX: 80, clientY: 5 }] });
  assert.equal(draft.replyTo, null);
});

test("chat bubbles use consistent member colors and preserve reading position", () => {
  const thread = { innerHTML: "", scrollTop: 100, scrollHeight: 600, clientHeight: 200 };
  const context = vm.createContext({
    commentItem: "item", me: "bob@example.com", isAdmin: false,
    members: [{ email: "bob@example.com" }, { email: "alice@example.com" }, { email: "charlie@example.com" }],
    notificationsReady: true, commentSending: false,
    notes: [
      { id: "1", item_id: "item", author: "alice@example.com", body: "First", created_at: "2026-01-01" },
      { id: "2", item_id: "item", author: "BOB@example.com", body: "Mine", created_at: "2026-01-01" },
      { id: "3", item_id: "item", author: "alice@example.com", body: "Again", created_at: "2026-01-01" },
      { id: "4", item_id: "item", author: "charlie@example.com", body: "Distinct", created_at: "2026-01-01" },
    ],
    $: () => thread, patchMarkup, nm: email => email, esc: value => String(value),
    renderMentionText: value => value,
  });
  vm.runInContext(section("const pageThreadKey=", "function commentLabel("), context);
  vm.runInContext(section("function renderCommentThread(", "function renderMain("), context);
  context.renderCommentThread();
  const bubbles = [...thread.innerHTML.matchAll(/class="nt( mine)?" style="--chat-hue:([\d.]+)" data-note="(\d)"/g)];
  assert.equal(bubbles.length, 4);
  assert.equal(bubbles[0][2], bubbles[2][2]);
  assert.notEqual(bubbles[0][2], bubbles[1][2]);
  assert.notEqual(bubbles[0][2], bubbles[3][2]);
  assert.notEqual(bubbles[1][2], bubbles[3][2]);
  assert.equal(bubbles[1][1], " mine");
  assert.equal(thread.scrollTop, 100);
  thread.scrollTop = 390;
  context.renderCommentThread();
  assert.equal(thread.scrollTop, 600);
  thread.scrollTop = 100;
  context.renderCommentThread(true);
  assert.equal(thread.scrollTop, 600);
});

test("desktop alerts use the tracker logo and distinguish replies from mentions", () => {
  const alerts = [], messages = [], sounds = [];
  function Notification(title, options) { alerts.push({ title, ...options }); }
  Notification.permission = "granted";
  const context = vm.createContext({
    window: { Notification }, Notification, nm: () => "Bob", toast: message => messages.push(message),
    pages: [], playNotificationSound: () => sounds.push("play"),
    document: { querySelector: () => ({ href: "data:image/svg+xml,tracker-logo" }) },
  });
  vm.runInContext(section("function announceNotification(", "function renderNotifications("), context);
  context.announceNotification({ id: 1, sender: "bob@example.com", kind: "reply" });
  assert.match(messages[0], /Bob replied to your tagged comment/);
  assert.equal(alerts[0].title, "You have received a notification");
  assert.match(alerts[0].body, /replied to your tagged comment/);
  assert.equal(alerts[0].icon, "data:image/svg+xml,tracker-logo");
  assert.equal(alerts[0].silent, true);
  context.announceNotification({ id: 2, sender: "bob@example.com", kind: "mention" });
  assert.match(alerts[1].body, /mentioned you/);
  assert.deepEqual(sounds, ["play", "play"]);
});

test("notification sound plays from the beginning and reports playback failures", async () => {
  const status = {}, messages = [], errors = [];
  const audio = { currentTime: 9, play: async () => {} };
  const context = vm.createContext({
    notificationSound: audio, $: () => status,
    toast: message => messages.push(message), console: { error: (...args) => errors.push(args) },
  });
  vm.runInContext(section("async function playNotificationSound(", "function announceNotification("), context);
  await context.playNotificationSound();
  assert.equal(audio.currentTime, 0);
  assert.equal(status.textContent, "");
  audio.play = async () => { throw new Error("blocked"); };
  await context.playNotificationSound();
  assert.match(status.textContent, /unavailable.*Test sound/);
  assert.match(messages[0], /sound unavailable/);
  assert.equal(errors.length, 1);
});

test("notification cards highlight the page number and show an escaped comment preview", () => {
  const elements = {
    notificationBadge: { hidden: true, textContent: "" },
    notificationsBtn: { setAttribute() {} },
    notificationStatus: {},
    commentThread: { querySelectorAll: () => [] },
    notificationPermission: {},
    notificationList: {},
  };
  const context = vm.createContext({
    notifications: [{
      id: 1, page_id: "page-1", item_id: "item-1", sender: "bob@example.com",
      kind: "mention", created_at: "2026-01-01T00:00:00Z", read_at: null,
      comment_preview: "<please review>",
    }],
    notificationsError: "", notificationsReady: true, commentSending: false,
    pages: [{ id: "page-1", label: "ص204" }],
    window: { isSecureContext: true },
    Notification: { permission: "granted" },
    nm: () => "Bob",
    esc: value => String(value).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]),
    $: id => elements[id], patchMarkup,
  });
  vm.runInContext(section("function renderNotifications(", "function hideNotifications("), context);
  context.renderNotifications();
  assert.equal(elements.notificationBadge.hidden, false);
  assert.equal(elements.notificationBadge.textContent, "1");
  assert.match(elements.notificationList.innerHTML, /class="notification-page">Page ص204<\/span>/);
  assert.match(elements.notificationList.innerHTML, /class="notification-comment">&lt;please review&gt;<\/span>/);
  context.notifications.push({ id: 2, page_id: "page-1", item_id: null, sender: "bob@example.com",
    kind: "mention", created_at: "2026-01-01", read_at: null, comment_preview: "General discussion" });
  context.renderNotifications();
  assert.equal(elements.notificationBadge.hidden, false);
  assert.equal(elements.notificationBadge.textContent, "2");
  assert.match(elements.notificationList.innerHTML, /notification-item unread page-discussion/);
  assert.match(elements.notificationList.innerHTML, />Page comment<\/span>/);
  assert.match(elements.notificationList.innerHTML, />Point comment<\/span>/);
  context.notifications.forEach(notification => { notification.read_at = "2026-01-02T00:00:00Z"; });
  context.renderNotifications();
  assert.equal(elements.notificationBadge.hidden, true);
});

test("page comments stay separate from points and send replies with a null item", async () => {
  const sent = [], elements = { commentSend: {}, commentText: { value: "" }, commentThread: { innerHTML: "", scrollHeight: 0 } };
  const draft = { text: "Thanks @[alice@example.com]", files: [], voices: [], replyTo: "general" };
  const context = vm.createContext({
    commentItem: "page:p1", commentPage: "p1", commentSending: false, recStarting: false, rec: null,
    me: "bob@example.com", isAdmin: false, notificationsReady: true,
    members: [{ email: "alice@example.com" }, { email: "bob@example.com" }],
    notes: [
      { id: "general", page_id: "p1", item_id: null, author: "alice@example.com", body: "Hi @[bob@example.com]", created_at: "2026-01-01" },
      { id: "point", page_id: "p1", item_id: "i1", author: "alice@example.com", body: "Point comment", created_at: "2026-01-01" },
    ],
    pend: { "page:p1": draft }, pd: () => draft, $: id => elements[id], patchMarkup,
    nm: email => email, esc: value => String(value), renderMentionText: value => value,
    renderCommentDraft() {}, renderCommentHighlight() {}, toast() {}, loadNotes: async () => {}, loadPageCommentCounts: async () => {}, draw() {}, fail: error => { throw error; },
    noteColumns: "id", scheduleSync() {}, trackReturning: async (_table, request) => ({ result: await request, ids: new Set() }),
    sb: { from: () => ({ insert: note => ({ select: () => ({ single: async () => { sent.push(note); return { data: { id: "new" }, error: null }; } }) }) }) },
  });
  vm.runInContext(section("const pageThreadKey=", "function commentLabel("), context);
  vm.runInContext(section("function renderCommentThread(", "function renderMain("), context);
  vm.runInContext(section('$("commentSend").onclick=async()=>{', '$("commentRec").onclick='), context);
  context.renderCommentThread();
  assert.match(elements.commentThread.innerHTML, /data-note="general"/);
  assert.doesNotMatch(elements.commentThread.innerHTML, /data-note="point"/);
  await elements.commentSend.onclick();
  assert.equal(sent[0].item_id, null);
  assert.equal(sent[0].page_id, "p1");
  assert.equal(sent[0].reply_to, "general");
});

test("opening a page-comment notification navigates to its discussion", async () => {
  const opened = [], target = { classList: { add: name => opened.push(name) }, scrollIntoView: () => {} };
  const search = { value: "another page" }, saved = [];
  const elements = {
    notificationsM: { classList: { contains: () => false } },
    commentThread: { querySelectorAll: () => [{ ...target, dataset: { note: "n1" } }] },
    q: search, main: { classList: { remove() {}, add() {} }, offsetWidth: 0 },
  };
  const context = vm.createContext({
    notifications: [{ id: 1, page_id: "p1", item_id: null, note_id: "n1", read_at: "already read" }],
    commentItem: null, pages: [{ id: "p1" }], itemsById: new Map(), cur: null, filter: "open", currentProject: null,
    notes: [{ id: "n1", item_id: null }], mobile: { matches: false },
    $: id => elements[id], loadAll: async () => { throw new Error("unnecessary reload"); },
    loadNotes: async () => {}, draw() {}, openComments: id => opened.push(id),
    localStorage: { setItem: (...args) => saved.push(args) },
    revealSelectedPage: id => opened.push("reveal:" + id),
    toast: message => { throw new Error(message); },
  });
  vm.runInContext(section("const pageThreadKey=", "function commentLabel("), context);
  vm.runInContext(section("async function openNotification(", "async function hydrate("), context);
  await context.openNotification(1);
  assert.deepEqual(opened, ["reveal:p1", "page:p1", "notification-target"]);
  assert.equal(search.value, "");
  assert.equal(context.cur, "p1");
  assert.deepEqual(saved, [["tracker-last-page:null", "p1"]]);
});
