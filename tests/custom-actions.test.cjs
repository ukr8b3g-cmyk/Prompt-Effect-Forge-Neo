"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHub } = require("./harness.cjs");

function input(page, field, value) {
    page.api.handleInput({ target: { dataset: { pefField: field }, value, closest: () => null } });
}

function click(page, action, root = null) {
    if (action === "delete") {
        page.context.document.createElement = tag => {
            assert.equal(tag, "dialog");
            return {
                setAttribute() {}, remove() {},
                showModal() {
                    this.returnValue = page.confirmDelete(this.innerHTML) ? "delete" : "cancel";
                    this.onclose();
                }
            };
        };
    }
    const node = { dataset: { pefAction: action }, closest: () => root };
    return page.api.handleAction({ target: { closest: () => node } });
}

function pair(bcFailure) {
    const hub = createHub(), host = hub.page({ session: "edit", bcFailure });
    const a = host.api.saveCustomRecord("A", "original A").record;
    const b = host.api.saveCustomRecord("B", "original B").record;
    host.api.loadCustom(a.id);
    const picker = hub.page({ hash: "#prompt-effect-forge-neo?host=edit&page=" + host.api.instanceId, bcFailure });
    picker.api.reconnectHost();
    hub.advance(350);
    assert.ok(picker.api.connected);
    return { hub, host, picker, a, b };
}

for (const storageOnly of [false, true]) {
    for (const edit of ["body", "name", "new revision", "save click"]) {
        test(`Stale custom ${edit} cannot overwrite either saved preset, storageOnly=${storageOnly}`, async () => {
            const {hub, host, picker, a, b} = pair(storageOnly);
            hub.hold();
            if (edit === "new revision") {
                input(picker, "customDraft", "peer saved A");
                await click(picker, "save");
            } else picker.api.loadCustom(b.id);
            picker.api.commit({styleBoost: "Anime"});
            const records = () => JSON.stringify(host.api.loadCustomRecords().records);
            const before = records();
            assert.equal(host.api.state.customPresetId, a.id);
            if (edit === "name") input(host, "customName", "入力中");
            else if (edit !== "save click") input(host, "customDraft", "編集中の本文");
            await click(host, "save");
            hub.flush(true);
            assert.equal(records(), before);
            assert.equal(host.api.status, "revision_conflict");
            assert.equal(host.api.state.styleBoost, "Anime");
            const draft = ["name", "save click"].includes(edit) ? "original A" : "編集中の本文";
            assert.equal(host.api.state.customName, edit === "name" ? "入力中" : "A");
            assert.equal(host.api.state.customDraft, draft);
            const reload = hub.page({session: "edit"});
            await click(reload, "save");
            assert.equal(records(), before);
            reload.context.prompt = () => "C";
            await click(reload, "save-as");
            assert.equal(reload.api.loadCustomRecords().records.find(x => x.name === "C").text, draft);
            input(reload, "customDraft", "edited C");
            await click(reload, "save");
            assert.equal(reload.api.loadCustomRecords().records.find(x => x.name === "C").revision, 2);
        });
    }
}

for (const target of ["A", "B", "new revision"]) {
    test(`A stale Save click never republishes the old draft over unsaved edits to ${target}`, async () => {
        const {hub, host, picker, a, b} = pair(false);
        hub.hold();
        if (target === "B") picker.api.loadCustom(b.id);
        if (target === "new revision") {
            input(picker, "customDraft", "saved in peer");
            await click(picker, "save");
        }
        input(picker, "customDraft", "別窓の未保存の文章");
        input(picker, "customName", "編集中の名前");
        const before = JSON.stringify(host.api.loadCustomRecords().records);
        await click(host, "save");
        hub.flush(true);
        assert.equal(host.api.status, "revision_conflict");
        assert.equal(JSON.stringify(host.api.loadCustomRecords().records), before);
        for (const page of [host, picker, hub.page({session: "edit"})]) {
            assert.equal(page.api.state.customPresetId, target === "B" ? b.id : a.id);
            assert.equal(page.api.state.customName, "編集中の名前");
            assert.equal(page.api.state.customDraft, "別窓の未保存の文章");
        }
    });
}

test("A linked control change by itself does not prevent editing the loaded preset", async () => {
    const {hub, host, picker, a} = pair(false);
    hub.hold();
    picker.api.commit({enabled: true, styleBoost: "Photo"});
    input(host, "customDraft", "changed");
    await click(host, "save");
    hub.flush();
    assert.equal(host.api.state.customPresetId, a.id);
    assert.equal(host.api.state.loadedCustomRevision, 2);
    assert.equal(host.api.state.enabled, true);
    assert.equal(host.api.state.styleBoost, "Photo");
});

function deletionTarget(record) {
    const option = { textContent: record.name, dataset: { pefRevision: String(record.revision) } };
    const select = { isConnected: true, value: record.id, selectedOptions: [option] };
    return { select, querySelector: () => select, append() {} };
}

for (const when of ["before click", "after list refresh", "during confirmation"]) {
    test(`Deleting an older preset refuses a peer edit ${when} until explicitly reloaded`, async () => {
        const hub = createHub(), host = hub.page(), other = hub.page();
        const a = host.api.saveCustomRecord("A", "original").record;
        host.api.loadCustom(a.id);
        input(host, "customDraft", "unsaved");
        hub.hold();
        let updated, prompts = 0;
        function update() {
            updated = other.api.saveCustomRecord(when === "during confirmation" ? "B" : "A", "peer", a.id, 1).record;
        }
        if (when !== "during confirmation") update();
        host.confirmDelete = () => { prompts++; if (!updated) update(); return true; };
        await click(host, "delete", deletionTarget(when === "after list refresh" ? updated : a));
        assert.equal(other.api.loadCustomRecords().records[0]?.text, "peer");
        assert.equal(host.api.status, "revision_conflict");
        assert.equal(prompts, when === "during confirmation" ? 1 : 0);
        assert.equal(host.api.state.customDraft, "unsaved");
        hub.flush();
        host.context.confirm = () => true;
        assert.ok(host.api.loadCustom(a.id));
        let message;
        host.confirmDelete = text => { message = text; return true; };
        await click(host, "delete", deletionTarget(updated));
        assert.ok(message.includes(updated.name));
        assert.equal(host.api.status, "custom_deleted");
        assert.equal(host.api.loadCustomRecords().records.length, 0);
        assert.equal(host.api.state.customDraft, "peer");
        assert.equal(host.api.state.customPresetId, null);
    });
}

test("Cancel, selection change and storage failure keep both records and the active draft", async () => {
    const {host, a, b} = pair(false);
    input(host, "customDraft", "edited A");
    const root = deletionTarget(b);
    host.confirmDelete = () => false;
    await click(host, "delete", root);
    assert.equal(host.api.loadCustomRecords().records.length, 2);
    host.confirmDelete = () => { root.select.value = a.id; return true; };
    await click(host, "delete", root);
    assert.equal(host.api.status, "revision_conflict");
    assert.equal(host.api.loadCustomRecords().records.length, 2);
    host.confirmDelete = () => { host.control.storageFailure = true; return true; };
    await click(host, "delete", deletionTarget(b));
    host.control.storageFailure = false;
    assert.equal(host.api.status, "storage_failed");
    assert.equal(host.api.loadCustomRecords().records.length, 2);
    host.confirmDelete = () => true;
    await click(host, "delete", deletionTarget(b));
    assert.equal(host.api.loadCustomRecords().records.length, 1);
    assert.equal(host.api.state.customPresetId, a.id);
    assert.equal(host.api.state.customDraft, "edited A");
});

test("Deleting A must not detach a linked window's newer selection of B", async () => {
    const {hub, host, picker, a, b} = pair(false);
    hub.hold();
    host.confirmDelete = () => { picker.api.loadCustom(b.id); return true; };
    await click(host, "delete", deletionTarget(a));
    hub.flush(true);
    assert.equal(host.api.loadCustomRecords().records.length, 1);
    assert.equal(host.api.state.customPresetId, b.id);
    assert.equal(host.api.state.customDraft, b.text);
});

test("A removed or unreadable record is never reported as a successful deletion", async () => {
    const {hub, host, picker, a} = pair(true);
    hub.hold();
    const storage = picker.localStorage;
    const key = Array.from({length: storage.length}, (_, i) => storage.key(i)).find(k => k.endsWith(a.id.slice(7)));
    storage.setItem(key, "{");
    host.confirmDelete = () => assert.fail("invalid target");
    await click(host, "delete", deletionTarget(a));
    assert.equal(host.api.status, "records_unreadable");
    assert.equal(storage.getItem(key), "{");
    storage.removeItem(key);
    await click(host, "delete", deletionTarget(a));
    assert.equal(host.api.status, "revision_conflict");
    assert.equal(host.api.state.customDraft, a.text);
});

test("A change delivered after the confirmation click but before dialog close invalidates the deletion", async () => {
    const hub = createHub(), host = hub.page(), peer = hub.page();
    const a = host.api.saveCustomRecord("A", "original").record;
    host.confirmDelete = () => true;
    const pending = click(host, "delete", deletionTarget(a));
    assert.ok(peer.api.saveCustomRecord("A", "peer update", a.id, a.revision).ok);
    await pending;
    assert.equal(host.api.status, "revision_conflict");
    assert.equal(host.api.loadCustomRecords().records[0].text, "peer update");
});

test("Closing a confirmation after the picker was removed cannot delete the preset", async () => {
    const {host, a} = pair(false), root = deletionTarget(a);
    host.confirmDelete = () => { root.select.isConnected = false; return true; };
    await click(host, "delete", root);
    assert.equal(host.api.loadCustomRecords().records.length, 2);
});

function importDialog(page) {
    const review = {
        hidden: true, innerHTML: "",
        replaceChildren() { this.innerHTML = ""; },
        append(el) { this.innerHTML += el.textContent; }
    };
    const root = { querySelector: () => review };
    const view = { root, importPlan: null };
    page.context.document.createElement = () => ({});
    function pick(data, size = 50) {
        page.api.views.set(root, view);
        const file = { size, text: async () => typeof data === "function" ? data() : data };
        return page.api.handleChange({target: {dataset: {}, closest: () => root,
            matches: () => true, files: [file], value: "file.json"}});
    }
    async function act(action) {
        page.api.views.set(root, view);
        await click(page, "import-" + action, root);
    }
    const names = () => Array.from(page.api.loadCustomRecords().records, r => r.name);
    return { pick, act, review, names };
}

const rows = (...names) => names.map(name => ({name, text: "effect " + name}));
for (const legacy of [true, false]) {
    test(`Partial import retries remaining rows only across repeated failures, legacy=${legacy}`, async () => {
        const page = createHub().page(), {pick, act, review, names} = importDialog(page);
        const presets = rows("A", "B", "<C>");
        await pick(JSON.stringify(legacy ? presets : { schema_version: 1, presets }));
        page.control.failCustomAt = 2;
        await act("confirm");
        assert.deepEqual(names(), ["A"]);
        assert.match(review.innerHTML, /data-pef-action="import-confirm"/);
        assert.match(review.innerHTML, /data-pef-action="import-cancel"/);
        assert.match(review.innerHTML, /&lt;C&gt;/);
        page.control.failCustomAt = page.control.customWrites + 2;
        await act("confirm");
        assert.deepEqual(names(), ["A", "B"]);
        assert.match(review.innerHTML, /import-confirm/);
        page.control.failCustomAt = Infinity;
        await act("confirm");
        await act("confirm");
        assert.deepEqual(names().sort(), ["<C>", "A", "B"]);
        assert.doesNotMatch(review.innerHTML, /import-confirm/);
        assert.equal(page.api.persistenceWarning, "");
    });
}

test("Retry respects a new name conflict and Cancel keeps only saved records", async () => {
    const hub = createHub(), page = hub.page(), other = hub.page();
    const {pick, act, review, names} = importDialog(page);
    await pick(JSON.stringify(rows("A", "B", "C")));
    page.control.failCustomAt = 2;
    await act("confirm");
    page.control.failCustomAt = Infinity;
    other.api.saveCustomRecord("B", "peer");
    await act("confirm");
    assert.match(review.innerHTML, /import-confirm/);
    assert.equal(page.api.loadCustomRecords().records.find(r => r.name === "B").text, "peer");
    await act("cancel");
    await act("confirm");
    assert.ok(review.hidden);
    assert.deepEqual(names(), ["A", "B"]);
});

for (const problem of ["invalid", "schema", "oversized", "read error"]) {
    test(`A replacement file with ${problem} invalidates the previous preview`, async () => {
        const {pick, act, review, names} = importDialog(createHub().page());
        await pick(JSON.stringify(rows("old")));
        const error = () => { throw Error("file unavailable"); };
        await pick(problem === "invalid" ? "{" : problem === "schema" ? "{}" : error,
            problem === "oversized" ? 16 * 1024 * 1024 + 1 : 5);
        await act("confirm");
        assert.deepEqual(names(), []);
        assert.ok(review.hidden);
        assert.doesNotMatch(review.innerHTML, /import-confirm/);
        await pick(JSON.stringify(rows("new")));
        await act("confirm");
        assert.deepEqual(names(), ["new"]);
    });
}

for (const finish of ["late success", "late error", "cancel"]) {
    test(`An obsolete file read cannot change the active preview or error, ${finish}`, async () => {
        const page = createHub().page(), {pick, act, review, names} = importDialog(page);
        let resolve, reject;
        const slow = pick(() => new Promise((ok, fail) => { resolve = ok; reject = fail; }));
        if (finish === "cancel") await act("cancel");
        else await pick(JSON.stringify(rows("new")));
        const before = page.api.status;
        if (finish === "late error") reject(Error("stale"));
        else resolve(JSON.stringify(rows("old")));
        await slow;
        assert.equal(page.api.status, before);
        if (finish === "cancel") assert.ok(review.hidden);
        await act("confirm");
        assert.deepEqual(names(), finish === "cancel" ? [] : ["new"]);
    });
}
