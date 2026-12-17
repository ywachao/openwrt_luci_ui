'use strict';

/* Contract tests run without a router or real target addresses. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../www/luci-static/resources/view/services/ssh_guard_v4.js'), 'utf8');

class Element {
	constructor(tag, attrs, children) {
		this.tag = tag;
		this.attrs = attrs || {};
		this.scalarHTML = typeof children === 'string' ? children : null;
		this.children = children == null ? [] : Array.isArray(children) ? children : [children];
		this.value = this.attrs.value || '';
		this.style = {};
		/* LuCI E() writes attributes: disabled="false" is still present. */
		this.disabled = Object.hasOwn(this.attrs, 'disabled') && this.attrs.disabled != null;
		this._text = '';
	}
	set textContent(value) { this._text = String(value); this.children = []; }
	get textContent() { return this._text + this.children.map(child => child instanceof Element ? child.textContent : String(child)).join(''); }
	replaceChildren(...children) { this._text = ''; this.children = children; }
	focus() {}
}

function harness() {
	const calls = [];
	const notices = [];
	let modal;
	let statusReply;
	let applyReply;
	const rpc = { declare: spec => (...args) => {
		calls.push({ method: spec.method, args });
		const value = spec.method === 'status' ? statusReply : applyReply;
		return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
	} };
	const ui = {
		createHandlerFn: (ctx, fn, ...args) => (...events) => fn.apply(ctx, args.concat(events)),
		showModal: (title, content) => { modal = new Element('modal', { title }, content); },
		hideModal: () => { modal = null; },
		addNotification: (title, content) => notices.push(content.textContent)
	};
	const model = new Function('view', 'rpc', 'ui', 'poll', 'L', 'E', source)(
		{ extend: value => value }, rpc, ui, { add() {} },
		{ bind: (fn, ctx, ...args) => fn.bind(ctx, ...args), resource: name => '/res/' + name },
		(tag, attrs, children) => new Element(tag, attrs, children)
	);
	return {
		model, calls, notices,
		get modal() { return modal; },
		setStatus: value => { statusReply = value; },
		setApply: value => { applyReply = value; }
	};
}

function descendants(node) {
	if (!(node instanceof Element)) return [];
	return [node, ...node.children.flatMap(descendants)];
}

function button(modal, label) {
	const result = descendants(modal).find(node => node.tag === 'button' && node.textContent === label);
	assert.ok(result, 'expected button: ' + label);
	return result;
}

const original = { id: 'one', ip: '8.8.8.8', label: '<img src=x onerror=alert(1)>' };
function state(version, targets, job = { id: '', state: 'idle' }) {
	return { version, targets, job, health: { firewall: true, home: true, strict: true }, client: { version: 0, pf_version: 0, ssh_version: 0, last_seen: 0, state: 'pending' } };
}

async function run() {
	const h = harness();
	const v = h.model;
	const page = v.render({ status: state(1, [original]) });
	assert.equal(v.baseVersion, 1);
	assert.equal(v.applyButton.disabled, true);
	assert.equal(button(v.tableBox, '编辑').disabled, false, 'idle rows must be editable under native boolean-attribute semantics');
	assert.equal(button(v.tableBox, '删除').disabled, false, 'idle rows must be removable under native boolean-attribute semantics');
	v.status.job = { id: 'busy', state: 'running' };
	v.refresh();
	assert.equal(button(v.tableBox, '编辑').disabled, true, 'busy rows must be locked');
	assert.equal(button(v.tableBox, '删除').disabled, true, 'busy rows must be locked');
	v.status.job = { id: '', state: 'idle' };
	v.refresh();
	assert.equal(button(v.tableBox, '编辑').disabled, false, 'buttons become usable after job returns idle');
	assert.equal(button(v.tableBox, '删除').disabled, false, 'delete unlocks after job returns idle');
	assert.ok(page.textContent.includes(original.label));
	const name = descendants(v.tableBox).find(node => node.tag === 'strong');
	assert.equal(name.scalarHTML, null, 'LuCI scalar children interpret HTML, target labels must use text children');
	assert.equal(descendants(page).some(node => node.tag === 'img'), false, 'labels are text, never HTML');
	assert.ok(v.healthBox.textContent.includes('Mac 待同步'));

	const focusedEdit = button(v.tableBox, '编辑');
	v.acceptStatus(state(1, [original]));
	v.refresh();
	assert.equal(button(v.tableBox, '编辑'), focusedEdit, 'identical polls keep keyboard focus on the same row button');

	// An editor and its removal confirmation refer to the list the user saw,
	// even if another LuCI session replaces or reorders rows while it is open.
	for (const operation of ['edit', 'delete']) {
		const pop = harness();
		const other = { id: 'other', ip: '1.1.1.1', label: 'Other' };
		pop.model.render({ status: state(1, [original]) });
		if (operation === 'edit') {
			pop.model.editTarget(0);
			const field = descendants(pop.modal).find(node => node.attrs.id === 'sg-target-name');
			field.value = 'Edited';
		}
		else {
			pop.model.confirmDelete(0);
		}
		pop.model.acceptStatus(state(2, [other, original]));
		pop.model.refresh();
		button(pop.modal, operation === 'edit' ? '保存到草稿' : '从草稿移除').attrs.click();
		assert.equal(pop.model.versionConflict, true, 'stale dialog cannot silently target a new version');
		assert.equal(pop.model.applyButton.disabled, true);
		assert.equal(pop.model.draft.length, operation === 'edit' ? 1 : 0);
		if (operation === 'edit')
			assert.equal(pop.model.draft[0].id, original.id);
	}
	const rejected = [ '10.0.0.1', '127.0.0.1', '100.64.0.1', '169.254.1.1', '172.31.255.255', '192.0.0.1', '192.0.2.1', '192.88.99.1', '192.168.1.1', '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1', '0.1.2.3', '256.1.1.1', '01.1.1.1', '8.8.8.8/32', '8.8.8.8:22', 'example.com', '::1', '8.8.8.8' ];
	for (const ip of rejected) {
		v.editTarget(null);
		const input = descendants(h.modal).find(node => node.tag === 'input' && node.attrs.inputmode === 'decimal');
		input.value = ip;
		button(h.modal, '保存到草稿').attrs.click();
		assert.ok(h.modal, 'must reject invalid or duplicate target');
		assert.equal(v.draft.length, 1);
	}
	v.editTarget(null);
	const input = descendants(h.modal).find(node => node.tag === 'input' && node.attrs.inputmode === 'decimal');
	input.value = '9.9.9.9';
	button(h.modal, '保存到草稿').attrs.click();
	assert.equal(h.modal, null);
	assert.equal(v.draft.length, 2);
	assert.equal(v.dirty, true);
	assert.equal(h.calls.length, 0, 'editing does not apply');

	v.acceptStatus(state(2, [original, { id: 'other', ip: '1.1.1.1', label: 'Other editor' }]));
	v.refresh();
	assert.equal(v.versionConflict, true);
	assert.equal(v.draft[1].ip, '9.9.9.9', 'polling preserves local draft');
	assert.equal(v.applyButton.disabled, true);

	const applyHarness = harness();
	const a = applyHarness.model;
	a.render({ status: state(1, [original]) });
	a.confirmDelete(0);
	assert.ok(applyHarness.modal.textContent.includes('保护将解除'));
	button(applyHarness.modal, '从草稿移除').attrs.click();
	assert.equal(a.draft.length, 0);
	assert.equal(applyHarness.calls.length, 0, 'delete only changes draft');
	a.confirmApply();
	assert.ok(applyHarness.modal.textContent.includes('可能走直连'));
	applyHarness.setApply({ id: 'job-1', state: 'queued', message: 'Accepted' });
	applyHarness.setStatus(state(1, [original], { id: 'job-1', state: 'running', stage: 'firewall' }));
	await button(applyHarness.modal, '确认解除并应用').attrs.click();
	const request = JSON.parse(applyHarness.calls.find(call => call.method === 'apply').args[0]);
	assert.equal(request.confirm_removals, true);
	assert.equal(request.base_version, 1);
	assert.equal(a.pendingJob.id, 'job-1');
	assert.equal(a.applyButton.disabled, true);
	applyHarness.setStatus(state(2, [], { id: 'job-1', state: 'success', message: 'Applied' }));
	await a.pollStatus();
	assert.equal(a.pendingJob, null);
	assert.equal(a.dirty, false);
	assert.equal(a.baseVersion, 2);
	assert.ok(a.healthBox.textContent.includes('Mac 待同步'), 'router success is not Mac success');

	const newHarness = harness();
	const n = newHarness.model;
	n.render({ status: state(1, [original]) });
	n.draft.push({ id: 'temporary-one', ip: '9.9.9.9', label: 'New one' });
	n.draft.push({ id: 'temporary-two', ip: '1.1.1.1', label: 'New two' });
	n.markDraft();
	newHarness.setApply({ id: 'job-new', state: 'queued' });
	newHarness.setStatus(state(1, [original], { id: 'job-new', state: 'running' }));
	await n.applyTargets(false);
	const newRequest = JSON.parse(newHarness.calls.find(call => call.method === 'apply').args[0]);
	assert.equal(newRequest.targets[0].id, original.id, 'registered IDs are retained');
	assert.equal(Object.hasOwn(newRequest.targets[1], 'id'), false, 'new target sends no client ID');
	assert.equal(Object.hasOwn(newRequest.targets[2], 'id'), false, 'every new target sends no client ID');
	newHarness.setStatus(state(2, [
		{ id: 'server-generated-two', ip: '1.1.1.1', label: 'New two' },
		original,
		{ id: 'server-generated-one', ip: '9.9.9.9', label: 'New one' }
	], { id: 'job-new', state: 'success' }));
	await n.pollStatus();
	assert.equal(n.pendingJob, null, 'server-generated IDs and different order complete successfully');
	assert.equal(n.dirty, false);
	assert.equal(n.draft[0].id, 'server-generated-two', 'draft adopts authoritative generated IDs');

	const errorHarness = harness();
	const e = errorHarness.model;
	e.render({ status: state(1, [original]) });
	e.draft.push({ id: 'temporary-error', ip: '9.9.9.9', label: 'New' });
	e.markDraft();
	errorHarness.setApply({ error: 'endpoint_conflict', message: '<img src=x> 此目标是代理节点，不能加入。' });
	errorHarness.setStatus(state(1, [original]));
	await e.applyTargets(false);
	assert.equal(errorHarness.notices[0], '<img src=x> 此目标是代理节点，不能加入。');
	assert.equal(e.dirty, true, 'explicit backend rejection preserves draft');

	a.acceptStatus({ version: 2, targets: [], health: {}, client: {} });
	a.refresh();
	assert.ok(a.healthBox.textContent.includes('未知'));
	applyHarness.setStatus(new Error('offline'));
	await a.pollStatus();
	assert.ok(a.readError.includes('上次读取结果'));
	assert.equal(a.addButton.disabled, true, 'cannot edit on stale state');

	const p = harness().model;
	p.render({ status: state(4, [original]) });
	p.pendingJob = { id: 'job-match', state: 'running' };
	p.pendingTargets = [ original ];
	p.acceptStatus(state(5, [{ ...original, label: 'Mismatch' }], { id: 'job-match', state: 'success' }));
	assert.ok(p.pendingJob, 'success without matching applied targets must not silently complete');
	assert.ok(p.readError.includes('尚未匹配'));

	const q = harness().model;
	q.render({ status: state(1, [original]) });
	q.status.client = { version: 1, pf_version: 1, ssh_version: 1, last_seen: Math.floor(Date.now()/1000), state: 'ok' };
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('Mac 已同步当前版本'));
	q.status.client.pf_version = 0;
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('Mac 待同步当前版本'));
	q.status.client.pf_version = 1;
	q.status.client.last_seen -= 301;
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('尚无近期报告'));
	assert.ok(q.healthBox.textContent.includes('报告已过期'));
	assert.ok(!q.healthBox.textContent.includes('Mac 已同步当前版本'));
	q.status.client = { version: 1, pf_version: 0, ssh_version: 1, last_seen: Math.floor(Date.now()/1000), state: 'paused' };
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('Mac 本机 SSH 拦截已暂停'));
	assert.ok(q.healthBox.textContent.includes('路由器保护继续生效'));
	assert.ok(q.healthBox.textContent.includes('离开家庭网络前'));
	assert.ok(q.healthBox.textContent.includes('SSH 配置已同步当前版本'));
	assert.ok(!q.healthBox.textContent.includes('Mac 已同步当前版本'), 'paused PF must never look fully protected');
	assert.ok(descendants(q.healthBox).some(node => node.attrs.role === 'status' && node.attrs.class === 'sg-notice'));
	q.status.client.ssh_version = 0;
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('拦截已暂停'));
	assert.ok(q.healthBox.textContent.includes('SSH 配置待同步当前版本'), 'SSH lag is independent of paused PF');
	q.status.client.last_seen -= 181;
	q.status.client.state = 'offline';
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('保护状态待确认'));
	assert.ok(!q.healthBox.textContent.includes('拦截已暂停'), 'expired reports must not claim a current pause');
	assert.ok(!descendants(q.healthBox).some(node => node.attrs.role === 'status' && node.attrs.class === 'sg-notice'));
	q.status.client = { version: 1, pf_version: 1, ssh_version: 1, last_seen: Math.floor(Date.now()/1000), state: 'paused' };
	q.renderHealth();
	assert.ok(!q.healthBox.textContent.includes('拦截已暂停'), 'invalid pause versions are not trusted');
	assert.ok(!q.healthBox.textContent.includes('Mac 已同步当前版本'));
	q.status.client.state = 'synced';
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('Mac 已同步当前版本'), 'a verified applied report restores the protected display');
	q.status.client = { mode: 'manual', state: 'manual', version: 1, pf_version: 1, ssh_version: 1, last_seen: Math.floor(Date.now()/1000) };
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('本机 SSH 保护为手动模式'));
	assert.ok(q.healthBox.textContent.includes('路由器不监测 Mac 当前状态'));
	assert.ok(q.healthBox.textContent.includes('手动更新本机名单'));
	assert.ok(q.healthBox.textContent.includes('保护已加载'), 'router firewall health remains independent');
	assert.equal(q.healthBox.textContent.includes('Mac 最近报告'), false);
	assert.equal(q.healthBox.textContent.includes('Mac 已同步当前版本'), false, 'manual mode overrides leftover synced reports');
	assert.equal(q.healthBox.textContent.includes('拦截已暂停'), false);
	q.status.client.last_seen = 1;
	q.renderHealth();
	assert.equal(q.healthBox.textContent.includes('报告已过期'), false, 'manual mode does not monitor client report expiry');
	assert.equal(q.healthBox.textContent.includes('离线'), false);
	assert.equal(q.healthBox.textContent.includes('Mac 最近报告'), false);
	delete q.status.client.last_seen;
	q.renderHealth();
	assert.ok(q.healthBox.textContent.includes('手动模式'));
	q.status.job = { state: 'success', message: '路由器配置已应用；Mac 白名单同步状态见下方。' };
	q.renderJob();
	assert.ok(q.jobBox.textContent.includes('本机手动更新'));
	assert.equal(q.jobBox.textContent.includes('同步状态见下方'), false);

	for (const file of ['usr/share/luci/menu.d/luci-app-ssh-guard.json', 'usr/share/rpcd/acl.d/luci-app-ssh-guard.json'])
		JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
	const acl = JSON.parse(fs.readFileSync(path.join(__dirname, '../usr/share/rpcd/acl.d/luci-app-ssh-guard.json'), 'utf8'))['luci-app-ssh-guard'];
	const menu = JSON.parse(fs.readFileSync(path.join(__dirname, '../usr/share/luci/menu.d/luci-app-ssh-guard.json'), 'utf8'));
	assert.equal(menu['admin/services/ssh_guard'].action.path, 'services/ssh_guard_v4', 'stable page URL loads versioned module');
	assert.deepEqual(Object.keys(acl.read), ['ubus']);
	assert.deepEqual(Object.keys(acl.write), ['ubus']);
	assert.deepEqual(acl.read.ubus['luci.ssh_guard'], ['status']);
	assert.deepEqual(acl.write.ubus['luci.ssh_guard'], ['apply']);
	assert.equal(source.includes("method: 'pause'"), false, 'router UI must not expose local protection control');
	process.stdout.write('PASS: frontend draft, validation, XSS text rendering, version conflict, async completion, removal confirmation, manual/no-monitoring mode, legacy paused freshness, separate SSH status, stale-state lock, ACL scope\n');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
