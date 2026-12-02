/** Copy via the Clipboard API. Returns 'failed' (never throws) if it's missing or refused. */
export async function copyText(
	text: string,
	clipboard: Pick<Clipboard, 'writeText'> | undefined
): Promise<'copied' | 'failed'> {
	if (!clipboard) return 'failed';
	try {
		await clipboard.writeText(text);
		return 'copied';
	} catch {
		return 'failed';
	}
}
