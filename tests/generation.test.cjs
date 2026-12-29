"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createHub, catalog } = require("./harness.cjs");

function host() {
    const page = createHub().page();
    page.context.submit = (...args) => args;
    page.context.submit_img2img = async (...args) => args;
    page.context.forgeGenerationQueue = { submit: (...args) => args };
    page.api.installGenerationPrompt();
    page.api.commit({ mode: "Custom", customDraft: "warm afternoon lighting" });
    return page;
}

function delayedPicker(bcFailure) {
    const hub = createHub(), page = hub.page({session:"linked",bcFailure});
    const {api,context,inputs} = page;
    context.submit = (id,...args) => ["task(native)",...args];
    context.submit_img2img = (...args) => args;
    context.forgeGenerationQueue = {
        submit: (id,...args) => ["fq:a:legacy",...args],
        submitSnapshot(n, ...args) { return this.submitWithSelection(n, 0, args); },
        async submitWithSelection(n, count, args) { return ["fq:a:b", ...args.slice(1, n + count)]; },
    };
    inputs.txt2img.value = inputs.img2img.value = "forest";
    api.installGenerationPrompt();
    api.commit({mode:"Custom", customDraft:"previous", enabled:true});
    const picker = hub.page({hash:"#prompt-effect-forge-neo?host=linked&page="+api.instanceId,bcFailure}).api;
    picker.reconnectHost(); hub.advance(350);
    assert.ok(picker.connected);
    hub.hold();
    return {hub, page, picker};
}

for (const bcFailure of [false, true]) {
    test(`Generate reads the linked picker's latest committed effect before notification (storageOnly=${bcFailure})`, async () => {
        const {hub, page, picker} = delayedPicker(bcFailure);
        const {context,inputs,api} = page, queue=context.forgeGenerationQueue;
        const args = Object.freeze([null, "forest", "negative", "selected"]);
        picker.commit({customDraft:"青い光",styleBoost:"Anime"});
        const expected = "forest\n青い光, " + catalog.style_boosts.Anime;
        const selection = queue.submitWithSelection(3,1,args);
        assert.equal(context.submit(null,"forest")[1],expected);
        assert.equal(context.submit_img2img(null,null,"forest")[2],expected);
        assert.equal(queue.submit(null,"forest")[1],expected);
        picker.commit({enabled:false});
        assert.equal(context.submit(null,"forest")[1],"forest");
        assert.equal(context.submit_img2img(null,null,"forest")[2],"forest");
        assert.equal((await queue.submitSnapshot(3,...args))[1],"forest");
        assert.deepEqual(Array.from(await selection),["fq:a:b",expected,"negative","selected"]);
        picker.commit({customDraft:"確定",enabled:true,styleBoost:""});
        assert.equal((await queue.submitSnapshot(3,...args))[1],"forest\n確定");
        hub.flush(true);
        assert.equal(api.state.customDraft,"確定");
        assert.equal(context.submit(null,"forest")[1],"forest\n確定");
        assert.equal(inputs.txt2img.value,"forest");
        assert.equal(inputs.img2img.value,"forest");
    });
    test(`Generate uses committed text while the editor defers a change for IME (storageOnly=${bcFailure})`, () => {
        const {hub,page,picker} = delayedPicker(bcFailure);
        page.api.composeStart();
        picker.commit({customDraft:"別窓の確定稿"});
        assert.equal(page.context.submit(null,"forest")[1],"forest\n別窓の確定稿");
        assert.equal(page.api.state.customDraft,"previous");
        hub.flush(true); page.api.composeEnd();
        assert.equal(page.api.state.customDraft,"別窓の確定稿");
    });
}

test("a transient read failure at Generate does not disable future updates", () => {
    const {page,picker} = delayedPicker(false);
    page.control.storageFailure=true;
    assert.equal(page.context.submit(null,"forest")[1],"forest\nprevious");
    page.control.storageFailure=false;
    picker.commit({enabled:false});
    assert.equal(page.context.submit(null,"forest")[1],"forest");
    page.api.commit({customDraft:"saved"});
    assert.equal(JSON.parse(page.localStorage.getItem(page.api.keys.state)).state.customDraft,"saved");
    assert.notEqual(page.api.persistenceWarning,"state_unreadable");
});

test("Generate can read a recovered picker state without lifting write protection", () => {
    const {hub,page,picker} = delayedPicker(false);
    page.control.storageFailure=true;
    page.api.commit({styleBoost:"Anime"});
    page.control.storageFailure=false;
    picker.commit({enabled:false});
    const stored=hub.entries.get(page.api.keys.state);
    assert.equal(page.context.submit(null,"forest")[1],"forest");
    assert.equal(hub.entries.get(page.api.keys.state),stored);
    page.api.commit({customDraft:"local only"});
    assert.equal(hub.entries.get(page.api.keys.state),stored);
});

test("Enable adds the selected effect to native and queued generation without editing Positive", async () => {
    const { api, context, inputs } = host();
    inputs.txt2img.value = "forest";
    inputs.img2img.value = "castle";

    assert.equal(context.submit(null, "forest")[1], "forest");
    api.commit({ enabled: true });
    assert.equal(context.submit(null, "forest")[1], "forest\nwarm afternoon lighting");
    assert.equal(context.forgeGenerationQueue.submit(null, "forest")[1], "forest\nwarm afternoon lighting");
    assert.equal((await context.submit_img2img(null, null, "castle"))[2], "castle\nwarm afternoon lighting");
    assert.equal(inputs.txt2img.value, "forest");
    assert.equal(inputs.img2img.value, "castle");

    assert.equal(context.submit(null, "gallery-upscale-argument")[1], "gallery-upscale-argument");
    api.commit({ enabled: false });
    assert.equal(context.submit(null, "forest")[1], "forest");
});

test("Insert remains editable and Generate does not duplicate the inserted effect", () => {
    const { api, context, inputs } = host();
    const textarea = inputs.txt2img;
    textarea.value = "forest";
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    api.commit({ enabled: true });

    assert.equal(api.requestInsert("txt2img"), undefined);
    const inserted = textarea.value;
    assert.equal(inserted, "forest\nwarm afternoon lighting");
    assert.equal(context.submit(null, inserted)[1], inserted);
    api.commit({ enabled: false });
    assert.equal(textarea.value, inserted);
});

for (const target of ["txt2img", "img2img"]) {
    test(`${target}: Insert at whitespace and selection boundaries leaves exactly one effect on Generate`, async () => {
        const page = host();
        const { api, inputs, context } = page;
        const input = inputs[target];
        const text = "warm sky, (haze:1.2)\n朝の光";
        api.commit({ enabled: true, customDraft: text });
        const generate = async () => target === "txt2img"
            ? context.submit(null, input.value)[1]
            : (await context.submit_img2img(null, null, input.value))[2];
        for (const space of [" ", "　", "\t", "  ", "\n", ", "]) {
            for (const after of ["", " near water"]) {
                const before = "forest" + space;
                input.value = before + "old" + after;
                input.setSelectionRange(before.length, before.length + 3);
                api.requestInsert(target);
                const inserted = before + text + after;
                assert.equal(input.value, inserted);
                const changes = input.updates;
                assert.equal(await generate(), inserted);
                assert.equal(input.value, inserted);
                assert.equal(input.updates, changes);
            }
        }
    });
}

function queueHost(queue) {
    const page = createHub().page();
    page.context.submit = (id, ...args) => ["task(native)", ...args];
    page.context.forgeGenerationQueue = queue;
    page.inputs.txt2img.value = "forest";
    page.api.commit({ enabled: true, mode: "Custom", customDraft: "warm sky" });
    page.api.installGenerationPrompt();
    return page;
}

test("queue respects a space-joined Insert but still applies edited or partial effects", async () => {
    const queue = {
        submitSnapshot(n, ...args) { return this.submitWithSelection(n, 0, args); },
        async submitWithSelection(n, count, args) { return ["fq:a:b", ...args.slice(1, n + count)]; },
    };
    const { api, inputs, context } = queueHost(queue);
    const field = inputs.txt2img;
    for (const prefix of ["forest ", "forest　", "forest\t"]) {
        field.value = prefix;
        field.setSelectionRange(prefix.length, prefix.length);
        api.requestInsert("txt2img");
        const wanted = prefix + "warm sky";
        assert.equal((await queue.submitSnapshot(2, null, field.value))[1], wanted);
        const result = await queue.submitWithSelection(2, 1, [null, field.value, "model"]);
        assert.deepEqual(Array.from(result), ["fq:a:b", wanted, "model"]);
    }
    for (const similar of ["lukewarm sky", "warm skylight", "warm sky_blue", "(warm sky:0.7)", "warm air"]) {
        field.value = similar;
        assert.equal(context.submit(null, similar)[1], similar + "\nwarm sky");
    }
    field.value = "lukewarm sky, forest warm sky";
    assert.equal(context.submit(null, field.value)[1], field.value);
    api.commit({ customDraft: "new effect" });
    assert.equal(context.submit(null, field.value)[1], field.value + "\nnew effect");
});

test("snapshot and selection routes change only outgoing Positive, once, at click time", async () => {
    const calls = [];
    const queue = {
        submitSnapshot(count, ...args) { return this.submitWithSelection(count, 3, args); },
        async submitWithSelection(count, extra, args) {
            calls.push(args);
            return ["fq:owner:job", ...args.slice(1, count + extra)];
        },
    };
    const page = queueHost(queue);
    const inputs = [null, "forest", "negative", [0.1, 0.9], false];
    const models = ["model A", ["vae"], "fp8"];
    const args = [...inputs, ...models, [], null, "", "", ""];
    const pending = queue.submitSnapshot(inputs.length, ...args);
    page.inputs.txt2img.value = "later";
    page.api.commit({ customDraft: "different" });
    assert.deepEqual(Array.from(await pending), ["fq:owner:job", "forest\nwarm sky", ...inputs.slice(2), ...models]);
    assert.deepEqual(calls, [args]);
    assert.equal(page.inputs.txt2img.value, "later");
    assert.equal(page.inputs.txt2img.updates, 0);
    page.inputs.txt2img.value = "forest";
    for (const extra of [0, 1, 2, 3]) {
        const values = await queue.submitWithSelection(inputs.length, extra, args);
        assert.deepEqual(Array.from(values), ["fq:owner:job", "forest\ndifferent", ...inputs.slice(2), ...models.slice(0, extra)]);
    }
    page.api.commit({ enabled: false });
    assert.equal((await queue.submitSnapshot(inputs.length, ...args))[1], "forest");
    assert.equal(args[1], "forest");
});

test("snapshot-only queues, already inserted text and selection boundaries", () => {
    const queue = { submitSnapshot(n, ...args) { return ["fq:owner:job", ...args.slice(1)]; } };
    const page = queueHost(queue);
    assert.equal(queue.submitSnapshot(2, null, "forest")[1], "forest\nwarm sky");
    assert.equal(queue.submitSnapshot(1, null, "forest")[1], "forest"); // Model name, no Positive.
    page.inputs.txt2img.value = "forest\nwarm sky";
    assert.equal(queue.submitSnapshot(2, null, page.inputs.txt2img.value)[1], page.inputs.txt2img.value);
});

test("legacy selection delegation applies once even when whitespace joins the effect to Positive", async () => {
    const queue = {
        async submit(...args) { return ["fq:owner:job", ...args.slice(1)]; },
        async submitWithSelection(n, extra, args) {
            return [...await this.submit(...args.slice(0, n)), ...args.slice(n, n + extra)];
        },
    };
    const page = queueHost(queue);
    page.api.installGenerationPrompt();
    for (const prompt of ["forest ", "forest\t", "forest　"]) {
        page.inputs.txt2img.value = prompt;
        const args = [null, prompt, "negative", "model"];
        const values = await queue.submitWithSelection(3, 1, args);
        assert.deepEqual(Array.from(values), ["fq:owner:job", prompt + "warm sky", "negative", "model"]);
        assert.equal(args[1], prompt);
        assert.equal(page.inputs.txt2img.value, prompt);
    }
});

test("failed and overlapping submissions do not suppress later clicks", async () => {
    let finish;
    const queue = {
        submit(id, prompt) {
            if (id === "invalid") throw new Error("invalid input");
            if (id === "slow") return new Promise(resolve => { finish = () => resolve(["fq:owner:1", prompt]); });
            return ["fq:owner:2", prompt];
        },
    };
    const page = queueHost(queue);
    assert.throws(() => queue.submit("invalid", "forest"), /invalid input/);
    const first = queue.submit("slow", "forest");
    page.api.commit({ customDraft: "cold sky" });
    assert.equal(queue.submit("fast", "forest")[1], "forest\ncold sky");
    finish();
    assert.equal((await first)[1], "forest\nwarm sky");
});

test("Queue OFF delegates to native without appending a second selection", async () => {
    const queue = { async submitWithSelection(n, extra, args) {
        await Promise.resolve();
        return [...page.context.submit(...args.slice(0, n)), ...args.slice(n, n + extra)];
    } };
    const page = queueHost(queue);
    const pending = queue.submitWithSelection(2, 1, [null, "forest", "model"]);
    page.api.commit({ customDraft: "native effect" });
    assert.deepEqual(Array.from(await pending), ["task(native)", "forest\nnative effect", "model"]);
    const edited = queue.submitWithSelection(2, 1, [null, "forest", "model"]);
    page.inputs.txt2img.value = "later";
    assert.deepEqual(Array.from(await edited), ["task(native)", "forest\nnative effect", "model"]);
});

test("another extension editing a deferred Queue OFF result does not hide the effect", async () => {
    const queue = { async submitWithSelection(n, extra, args) {
        await Promise.resolve();
        const values = page.context.submit(...args.slice(0, n));
        values[1] += ", lake, trees";
        return [...values, ...args.slice(n, n + extra)];
    } };
    const page = queueHost(queue);
    const result = queue.submitWithSelection(2, 1, [null, "forest", "model"]);
    page.inputs.txt2img.value = "later";
    assert.deepEqual(Array.from(await result), ["task(native)", "forest, lake, trees\nwarm sky", "model"]);
});

test("Queue OFF follows the actual native call even if Positive changes again before completion", async () => {
    let dispatch;
    const queue = { submitWithSelection(n, count, args) {
        return new Promise(resolve => {
            dispatch = () => {
                const values = page.context.submit(...args.slice(0, n));
                resolve([values[0], values[1] + ", lake", ...args.slice(n, n + count)]);
            };
        });
    } };
    const page = queueHost(queue);
    for (const match of [true, false]) {
        const field = page.inputs.txt2img;
        field.value = "forest";
        page.api.commit({ customDraft: "old light" });
        const pending = queue.submitWithSelection(2, 1, [null, "forest", "model"]);
        page.api.commit({ customDraft: "new light" });
        field.value = match ? "forest" : "later";
        dispatch();
        field.value = match ? "later" : "forest";
        const expected = match ? "forest\nnew light, lake" : "forest, lake\nold light";
        assert.deepEqual(Array.from(await pending), ["task(native)", expected, "model"]);
    }
});
