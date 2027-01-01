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
	 * note or returns another week's. So only trust its match if the name fits
	 * a day of this week, and otherwise check the expected path.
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

		const foundFits = namesInWeek(moment, format).some(
			(name) => name.split('/').pop() === found?.basename
		);
		if (foundFits) return found;

		// `YYYY-[W]ww` gives late December the name of last January's note.
		const name = moment.format(format);
		const usedLastYear = [52, 53].some((weeks) =>
			namesInWeek(moment.clone().subtract(weeks, 'weeks'), format).includes(
				name
			)
		);
		if (usedLastYear) return null;

		const expected = this.app.vault.getAbstractFileByPath(
			normalizePath(`${folder}/${name}.md`)
		);
		return expected instanceof TFile ? expected : null;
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

/** The note names the format gives for each day of the moment's week. */
function namesInWeek(moment: Moment, format: string): string[] {
	return [0, 1, 2, 3, 4, 5, 6].map((day) =>
		moment.clone().weekday(day).format(format)
	);
}
