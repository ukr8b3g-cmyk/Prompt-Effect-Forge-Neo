"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createHub } = require("./harness.cjs");

function host() {
    const page = createHub().page();
    page.context.submit = (...args) => args;
    page.context.submit_img2img = async (...args) => args;
    page.context.forgeGenerationQueue = { submit: (...args) => args };
    page.api.installGenerationPrompt();
    page.api.commit({ mode: "Custom", customDraft: "warm afternoon lighting" });
    return page;
}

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

function queueHost(queue) {
    const page = createHub().page();
    page.context.submit = (id, ...args) => ["task(native)", ...args];
    page.context.forgeGenerationQueue = queue;
    page.inputs.txt2img.value = "forest";
    page.api.commit({ enabled: true, mode: "Custom", customDraft: "warm sky" });
    page.api.installGenerationPrompt();
    return page;
}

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
