export interface LogEntry {
	name: string;
	props: object;
	at: Date;
	sent: boolean;
}

/** Events fired during this page load (every link is a full reload, so this is per page). */
export const eventLog: LogEntry[] = $state([]);
