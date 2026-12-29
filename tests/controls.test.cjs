const test=require('node:test'),assert=require('node:assert/strict');
const {createHub,catalog}=require('./harness.cjs');
test('A new tab restores the last explicit Enable choice for this WebUI path', () => {
    const hub = createHub();
    const first = hub.page();
    assert.equal(first.api.state.enabled, false);
    first.api.commit({ enabled: true });
    first.api.dispose();

    const next = hub.page();
    assert.notEqual(next.api.session, first.api.session);
    assert.equal(next.api.state.enabled, true);
    assert.equal(hub.page({ scope: '/other' }).api.state.enabled, false);

    next.api.commit({ enabled: false });
    next.api.dispose();
    assert.equal(hub.page().api.state.enabled, false);
});
for(const enabled of [true,false])for(const style of ['Photo','Anime'])test(`master ${enabled}, ${style}: Boost OFF uses raw effect, ON restores choice; neither changes the other scope`,()=>{
    const p=createHub().page(),a=p.api;a.commit({enabled,mode:'Custom',customDraft:'raw effect',styleBoost:style});
    a.setStyleBoostEnabled(false);assert.equal(a.state.enabled,enabled);assert.equal(a.state.styleBoost,'');assert.equal(a.state.styleBoostLast,style);assert.equal(a.state.customDraft,'raw effect');
    const base=a.composeEffect(catalog,a.state);assert.equal(base.preview,'raw effect');assert.equal(base.insertable,true);
    a.setStyleBoostEnabled(true);assert.equal(a.state.styleBoost,style);assert.equal(a.state.enabled,enabled);assert.equal(a.composeEffect(catalog,a.state).preview,`raw effect, ${catalog.style_boosts[style]}`);
    a.commit({enabled:!enabled});assert.equal(a.state.styleBoost,style);assert.equal(a.state.customDraft,'raw effect');
});
for(const storageOnly of [false,true])for(const reverse of [false,true])test(`${storageOnly?'storage':'channel'} ${reverse?'reverse':'forward'}: simultaneous master/Boost intents merge and stale drafts cannot undo them`,()=>{
    const h=createHub(),a=h.page({session:'s',bcFailure:storageOnly}),b=h.page({session:'s',bcFailure:storageOnly});
    const stale=b.api.snapshot();h.hold();b.api.commit({styleBoost:'Anime'});a.api.commit({enabled:false});h.flush(reverse);
    for(const p of [a,b]){assert.equal(p.api.state.enabled,false);assert.equal(p.api.state.styleBoost,'Anime');}
    a.api.receiveState({...stale,state:{...stale.state,customDraft:'unrelated edit'},revision:{counter:100,actor:'late-draft'}});
    assert.equal(a.api.state.customDraft,'unrelated edit');assert.equal(a.api.state.enabled,false);assert.equal(a.api.state.styleBoost,'Anime');
    a.api.setStyleBoostEnabled(false);h.flush(reverse);assert.equal(b.api.state.styleBoost,'');assert.equal(b.api.state.styleBoostLast,'Anime');assert.equal(b.api.state.enabled,false);
});
test('independent control intents survive both writers closing before notifications; reload preserves OFF and last Boost choice',()=>{
    const h=createHub(),a=h.page({session:'s'}),b=h.page({session:'s'});h.hold();b.api.commit({styleBoost:'Anime'});a.api.commit({enabled:false});
    a.api.dispose();b.api.dispose();const reload=h.page({session:'s'});assert.equal(reload.api.state.enabled,false);assert.equal(reload.api.state.styleBoost,'Anime');
    reload.api.setStyleBoostEnabled(false);const again=h.page({session:'s'});assert.equal(again.api.state.enabled,false);assert.equal(again.api.state.styleBoost,'');assert.equal(again.api.state.styleBoostLast,'Anime');again.api.setStyleBoostEnabled(true);assert.equal(again.api.state.styleBoost,'Anime');assert.equal(again.api.state.enabled,false);
});
test('an inactive tab reads durable clocks before a new explicit control intent',()=>{
    const h=createHub(),a=h.page({session:'s'}),b=h.page({session:'s'});h.hold();
    for(let i=0;i<5;i++)a.api.commit({styleBoost:i%2?'Photo':'Anime'});
    b.api.commit({styleBoost:'Photo'});assert.equal(b.api.state.styleBoost,'Photo');h.flush(true);assert.equal(a.api.state.styleBoost,'Photo');assert.equal(b.api.state.styleBoost,'Photo');
});
test('control update applies during IME composition while text snapshot is deferred',()=>{
    const h=createHub(),a=h.page({session:'s'}),b=h.page({session:'s'});a.api.composeStart();b.api.commit({enabled:false,customDraft:'remote draft'});
    assert.equal(a.api.state.enabled,false);assert.equal(a.api.state.customDraft,'');a.api.composeEnd();assert.equal(a.api.state.customDraft,'remote draft');assert.equal(a.api.state.enabled,false);
});
for (const bcFailure of [false, true]) for (const reverse of [false, true]) {
    test(`linked draft survives concurrent toggles, storageOnly=${bcFailure} reverse=${reverse}`, () => {
        const hub = createHub(), host = hub.page({ session: 'original', bcFailure });
        host.api.commit({ enabled: true, mode: 'Custom', customDraft: 'previous' });
        const picker = hub.page({ hash: '#prompt-effect-forge-neo?host=original&page=' + host.api.instanceId, bcFailure });
        picker.api.reconnectHost(); hub.advance(350);
        assert.ok(picker.api.connected);
        // When counters tie, the control writer used to win on actor ordering.
        const [editor, controls] = [host.api, picker.api].sort((a, b) => a.instanceId < b.instanceId ? -1 : 1);
        for (const draft of ['新規の下書き\n薄青い光', '']) {
            hub.hold();
            editor.commit({ customDraft: draft, customName: '作業中' });
            controls.commit({ enabled: false });
            controls.commit({ styleBoost: 'Anime' });
            const saved = JSON.parse(hub.entries.get(editor.keys.state)).state;
            assert.equal(saved.customDraft, draft);
            hub.flush(reverse);
            for (const api of [editor, controls]) {
                assert.equal(api.state.customDraft, draft);
                assert.equal(api.state.customName, '作業中');
                assert.equal(api.state.enabled, false);
                assert.equal(api.state.styleBoost, 'Anime');
            }
        }
        assert.equal(hub.page({ session: 'original' }).api.state.customDraft, '');
    });
}

test('while a draft is deferred for composition, durable text survives control writes and reload', () => {
    const h = createHub(), a = h.page({ session: 'original' }).api, b = h.page({ session: 'original' }).api;
    a.composeStart();
    b.commit({ customDraft: '確定済み', enabled: true });
    assert.equal(a.state.customDraft, '');
    a.commit({ styleBoost: 'Photo' });
    assert.equal(a.state.customDraft, '');
    assert.equal(h.page({ session: 'original' }).api.state.customDraft, '確定済み');
    a.composeEnd();
    assert.equal(a.state.customDraft, '確定済み');
    assert.equal(a.state.styleBoost, 'Photo');
});

test('a delayed control-only snapshot cannot replace the draft even without a storage read', () => {
    const h = createHub(), a = h.page({ session: 's' }), b = h.page({ session: 's' });
    a.api.commit({ mode: 'Custom', customDraft: 'old' });
    h.hold();
    a.api.commit({ customDraft: 'edited' });
    b.control.storageFailure = true;
    b.api.commit({ enabled: true });
    b.api.commit({ styleBoost: 'Anime' });
    h.flush(true);
    for (const p of [a, b]) {
        assert.equal(p.api.state.customDraft, 'edited');
        assert.equal(p.api.state.enabled, true);
        assert.equal(p.api.state.styleBoost, 'Anime');
    }
});

test('legacy state restores independent master and active Boost; old default OFF remains OFF',()=>{
    const h=createHub(),a=h.page({session:'s'});for(const style of ['','Photo','Anime']){
        h.entries.set(a.api.keys.state,JSON.stringify({schema_version:1,state:{enabled:false,styleBoost:style},revision:{counter:3,actor:'old'}}));
        const reload=h.page({session:'s'});assert.equal(reload.api.state.enabled,false);assert.equal(reload.api.state.styleBoost,style);assert.equal(reload.api.state.styleBoostLast,style||'Photo');
    }
});
