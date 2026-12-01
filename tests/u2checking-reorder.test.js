const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

function tracker() {
  const calls = [], main = { setPointerCapture() {} };
  const context = vm.createContext({
    itemDrag: null, reorderSaving: false, cur: "page",
    $: () => main,
    window: { matchMedia: () => ({ matches: true }), innerHeight: 500 },
    document: { scrollingElement: { scrollTop: 0 } },
    sb: { rpc: async (name, args) => { calls.push({ name, args }); return { data: true }; } },
    loadItems: async () => calls.push("refresh"),
    draw: () => calls.push("draw"),
    toast: message => calls.push(message),
  });
  const start = html.indexOf("function itemOrder("), end = html.indexOf("async function selectPage(", start);
  vm.runInContext(html.slice(start, end), context);
  const keyStart = html.indexOf('$("main").onkeydown='), keyEnd = html.indexOf("async function addOne()", keyStart);
  vm.runInContext(html.slice(keyStart, keyEnd), context);
  const list = {
    rows: [], isConnected: true,
    querySelectorAll: () => list.rows,
    insertBefore(row, next) {
      list.rows.splice(list.rows.indexOf(row), 1);
      list.rows.splice(next ? list.rows.indexOf(next) : list.rows.length, 0, row);
    },
  };
  for (const id of ["a", "b", "c"]) {
    const row = {
      dataset: { itemRow: id }, parentElement: list,
      classList: { add() {}, remove() {} },
      getBoundingClientRect: () => ({ top: list.rows.indexOf(row) * 50, height: 50 }),
      get previousElementSibling() { return list.rows[list.rows.indexOf(row) - 1] || null; },
      get nextElementSibling() { return list.rows[list.rows.indexOf(row) + 1] || null; },
    };
    const handle = {
      disabled: false, closest: selector => selector === "[data-drag]" ? handle : row,
      setPointerCapture() {}, focus() {},
    };
    row.handle = handle; list.rows.push(row);
  }
  return { context, main, list, calls };
}

test("dragging a point saves its complete reordered sequence", async () => {
  const { main, list, calls } = tracker();
  main.onpointerdown({ currentTarget: main, target: list.rows[0].handle, pointerId: 1, button: 0, clientY: 10 });
  main.onpointermove({ pointerId: 1, clientY: 140, preventDefault() {} });
  main.onpointerup({ pointerId: 1 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(Array.from(calls[0].args.p_expected), ["a", "b", "c"]);
  assert.deepEqual(Array.from(calls[0].args.p_ordered), ["b", "c", "a"]);
  assert.equal(calls[0].name, "reorder_tracker_items");
  assert.ok(calls.includes("refresh"));
});

test("cancelled drags do not save, and keyboard arrows move points", async () => {
  const { main, list, calls } = tracker();
  main.onpointerdown({ currentTarget: main, target: list.rows[0].handle, pointerId: 1, button: 0, clientY: 10 });
  main.onpointermove({ pointerId: 1, clientY: 100, preventDefault() {} });
  main.onpointercancel({ pointerId: 1 });
  assert.equal(calls.some(call => call.name), false);
  list.rows.sort((a, b) => a.dataset.itemRow.localeCompare(b.dataset.itemRow));
  await main.onkeydown({ target: list.rows[1].handle, key: "ArrowUp", preventDefault() {} });
  const save = calls.find(call => call.name);
  assert.deepEqual(Array.from(save.args.p_ordered), ["b", "a", "c"]);
});

test("failed or unconfirmed saves report an error and reload the authoritative order", async () => {
  const { context: c, calls } = tracker();
  c.sb.rpc = async () => ({ data: null, error: new Error("conflict") });
  await c.saveItemOrder("page", ["a", "b"], ["b", "a"]);
  assert.ok(calls.some(call => typeof call === "string" && call.includes("conflict")));
  assert.ok(calls.includes("refresh"));
  assert.equal(c.reorderSaving, false);
  calls.length = 0;
  c.sb.rpc = async () => ({ data: null });
  await c.saveItemOrder("page", ["a", "b"], ["b", "a"]);
  assert.ok(calls.some(call => typeof call === "string" && call.includes("not confirmed")));
  assert.ok(calls.includes("refresh"));
});
