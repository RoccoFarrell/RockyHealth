<script lang="ts">
	import { copyText } from '../clipboard';

	let { text, label }: { text: string; label: string } = $props();

	let pre: HTMLElement | undefined = $state();
	let feedback = $state('');

	async function copy() {
		const result = await copyText(text, navigator.clipboard);
		if (result === 'copied') {
			feedback = 'Copied';
		} else if (pre) {
			// Clipboard blocked: select the text so the user can copy it by hand.
			const range = document.createRange();
			range.selectNodeContents(pre);
			const sel = window.getSelection();
			sel?.removeAllRanges();
			sel?.addRange(range);
			feedback = 'Press ⌘C / Ctrl+C';
		}
		setTimeout(() => (feedback = ''), 2500);
	}
</script>

<div class="copy-field">
	<pre bind:this={pre} aria-label={label}>{text}</pre>
	<div class="row">
		<button class="btn small secondary" type="button" onclick={copy}>Copy {label}</button>
		<span class="muted" role="status">{feedback}</span>
	</div>
</div>

<style>
	.copy-field {
		display: grid;
		gap: 0.4rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-size: 0.85rem;
	}
</style>
