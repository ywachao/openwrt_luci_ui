/* SPDX-License-Identifier: Apache-2.0 */
'use strict';
'require baseclass';

const preferenceKey = 'luci-theme-qinglan-mode';
const modes = ['normal', 'light', 'dark'];

function readMode(value) {
	return modes.includes(value) ? value : 'normal';
}

function label(english, simplified, traditional) {
	const translated = _(english);
	if (translated !== english)
		return translated;
	const lang = document.documentElement.lang;
	if (!/^zh(?:-|$)/i.test(lang))
		return english;
	return /(?:Hant|TW|HK|MO)/i.test(lang) ? traditional : simplified;
}

return baseclass.extend({
	__init__: function() {
		const host = document.getElementById('qinglan-appearance');
		if (!host)
			return;

		const html = document.documentElement;
		const system = window.matchMedia('(prefers-color-scheme: dark)');
		const title = label('Theme mode', '外观模式', '外觀模式');
		const labels = {
			normal: label('Follow system', '跟随系统', '跟隨系統'),
			light: label('Light mode', '浅色', '淺色'),
			dark: label('Dark mode', '深色', '深色')
		};
		const trigger = E('button', {
			type: 'button', 'class': 'qinglan-appearance-trigger',
			'aria-expanded': 'false', 'aria-controls': 'qinglan-appearance-options'
		});
		const options = modes.map(mode => E('input', {
			type: 'radio', name: 'qinglan-appearance-mode', value: mode, 'class': 'visually-hidden'
		}));
		const panel = E('fieldset', {
			id: 'qinglan-appearance-options', 'class': 'qinglan-appearance-panel', hidden: true
		}, [
			E('legend', { 'class': 'visually-hidden' }, title),
			...options.map(input => E('label', {
				'class': 'qinglan-appearance-option', 'data-mode': input.value
			}, [input, E('span', {}, labels[input.value])]))
		]);

		function apply(mode) {
			const isDark = mode === 'dark' || (mode === 'normal' && system.matches);
			html.dataset.qinglanMode = mode;
			html.dataset.darkmode = String(isDark);
			html.style.colorScheme = isDark ? 'dark' : 'light';
			host.dataset.mode = mode;
			for (const input of options)
				input.checked = input.value === mode;
			trigger.title = title + ' · ' + labels[mode];
			trigger.setAttribute('aria-label', trigger.title);
		}

		function open(show, returnFocus) {
			panel.hidden = !show;
			trigger.setAttribute('aria-expanded', String(show));
			if (show)
				options.find(input => input.checked).focus();
			else if (returnFocus)
				trigger.focus();
		}

		trigger.addEventListener('click', () => open(panel.hidden));
		for (const input of options) {
			input.addEventListener('change', () => {
				if (!input.checked)
					return;
				apply(input.value);
				try {
					window.localStorage.setItem(preferenceKey, input.value);
				}
				catch {
					// A browser with disabled storage still applies the choice to this page.
				}
			});
			input.addEventListener('click', () => open(false, true));
		}

		host.addEventListener('keydown', event => {
			if (event.key === 'Escape' && !panel.hidden) {
				event.preventDefault();
				open(false, true);
			}
		});
		host.addEventListener('focusout', event => {
			if (event.relatedTarget && !host.contains(event.relatedTarget))
				open(false);
		});
		document.addEventListener('click', event => {
			if (!host.contains(event.target))
				open(false);
		});
		window.addEventListener('blur', () => open(false));
		window.addEventListener('storage', event => {
			if (event.key === preferenceKey || event.key === null)
				apply(readMode(event.newValue));
		});

		const updateSystemMode = () => {
			if (html.dataset.qinglanMode === 'normal')
				apply('normal');
		};
		if (system.addEventListener)
			system.addEventListener('change', updateSystemMode);
		else
			system.addListener(updateSystemMode);

		host.append(trigger, panel);
		let initial = html.dataset.qinglanMode;
		try {
			initial = window.localStorage.getItem(preferenceKey);
		}
		catch {
			// The initial HTML already carries the fallback mode.
		}
		apply(readMode(initial));
		host.hidden = false;
	}
});
