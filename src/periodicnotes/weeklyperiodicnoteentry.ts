import type { Moment } from 'moment';
import { normalizePath, TFile, type App } from 'obsidian';
import {
	appHasWeeklyNotesPluginLoaded,
	createWeeklyNote,
	getAllWeeklyNotes,
	getWeeklyNote,
	getWeeklyNoteSettings,
} from 'obsidian-daily-notes-interface';
import { PeriodicNoteEntry } from './periodicnoteentry';
import type { SectionPosition } from '../settings/types';

export class WeeklyPeriodicNoteEntry extends PeriodicNoteEntry {
	constructor(
		app: App,
		openFileOnWrite: boolean,
		sectionPosition: SectionPosition,
		template: string
	) {
		super(app, openFileOnWrite, sectionPosition, template);
		this.periodName = 'weekly';
		this.notice =
			'Obsidian Clipper: turn on the Calendar plugin, or weekly notes in Periodic Notes, to use a weekly clipper.';
	}

	/**
	 * getWeeklyNote matches notes by parsing dates out of their names, which
	 * goes wrong for some formats: with `gggg[Q]Q[W]w` it misses this week's
	 * note or returns another week's. So check the expected path first, and
	 * only trust its match if the name fits a day of this week.
	 */
	protected getPeriodicNote(
		moment: Moment,
		allNotes: Record<string, TFile>
	): TFile | null {
		const found = getWeeklyNote(moment, allNotes) as TFile | null;
		// Undefined when the library fails to read the settings.
		const settings = getWeeklyNoteSettings();
		if (!settings?.format) return found;
		const { format, folder = '' } = settings;

		const expected = this.app.vault.getAbstractFileByPath(
			normalizePath(`${folder}/${moment.format(format)}.md`)
		);
		if (expected instanceof TFile) return expected;

		const fitsThisWeek = [0, 1, 2, 3, 4, 5, 6].some((day) => {
			const name = moment.clone().weekday(day).format(format);
			return name.split('/').pop() === found?.basename;
		});
		return fitsThisWeek ? found : null;
	}

	protected hasPeriodicNoteEnabled() {
		return appHasWeeklyNotesPluginLoaded();
	}

	protected async waitForNoteCreation(moment: Moment) {
		const weeklyNote = await createWeeklyNote(moment);
		await new Promise((r) => setTimeout(r, 150));
		return weeklyNote;
	}

	protected getAllNotes() {
		return getAllWeeklyNotes();
	}
}
