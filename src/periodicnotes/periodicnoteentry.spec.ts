import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as periodic from 'obsidian-daily-notes-interface';
import { FakeApp, notices, settle, tfile } from '../../test/fakes/fakeapp';
import { clipper } from '../../test/fakes/clippers';
import { ClippedData } from '../clippeddata';
import { SectionPosition } from '../settings/types';
import { DailyPeriodicNoteEntry } from './dailyperiodicnoteentry';
import { WeeklyPeriodicNoteEntry } from './weeklyperiodicnoteentry';

vi.mock('obsidian-daily-notes-interface', () => ({
	appHasDailyNotesPluginLoaded: vi.fn(),
	getAllDailyNotes: vi.fn(() => ({})),
	getDailyNote: vi.fn(),
	createDailyNote: vi.fn(),
	appHasWeeklyNotesPluginLoaded: vi.fn(),
	getAllWeeklyNotes: vi.fn(() => ({})),
	getWeeklyNote: vi.fn(),
	getWeeklyNoteSettings: vi.fn(),
	createWeeklyNote: vi.fn(),
}));

const mocked = vi.mocked(periodic);

describe.each([
	{
		name: 'daily',
		Entry: DailyPeriodicNoteEntry,
		enabled: mocked.appHasDailyNotesPluginLoaded,
		get: mocked.getDailyNote,
		create: mocked.createDailyNote,
		path: 'daily/2024-01-02.md',
		disabledNotice:
			'Obsidian Clipper: turn on the core Daily notes plugin, or daily notes in Periodic Notes, to use a daily clipper.',
	},
	{
		name: 'weekly',
		Entry: WeeklyPeriodicNoteEntry,
		enabled: mocked.appHasWeeklyNotesPluginLoaded,
		get: mocked.getWeeklyNote,
		create: mocked.createWeeklyNote,
		path: 'weekly/2024-W01.md',
		disabledNotice:
			'Obsidian Clipper: turn on the Calendar plugin, or weekly notes in Periodic Notes, to use a weekly clipper.',
	},
])(
	'$name periodic note entry',
	({ name, Entry, enabled, get, create, path, disabledNotice }) => {
		beforeEach(() => {
			vi.clearAllMocks();
			enabled.mockReturnValue(true);
		});

		const write = async (fake: FakeApp) => {
			const data = new ClippedData(
				'Page',
				'https://ex.com',
				clipper(),
				fake.app
			);
			await new Entry(
				fake.app,
				false,
				SectionPosition.APPEND,
				''
			).writeToPeriodicNote(data, 'Clips', 2);
			await settle();
		};

		it('writes under the heading in the existing note', async () => {
			const fake = new FakeApp({ [path]: '## Clips\n- old' });
			get.mockReturnValue(tfile(path));
			await write(fake);
			expect(fake.read(path)).toBe(
				'## Clips\n- old\n- [ ] [Page](https://ex.com) \n\n---'
			);
			expect(create).not.toHaveBeenCalled();
		});

		it('creates the note when it does not exist yet', async () => {
			const fake = new FakeApp();
			get.mockReturnValue(undefined as never);
			create.mockImplementation(async () => {
				fake.addFile(path, '');
				return tfile(path);
			});
			await write(fake);
			expect(create).toHaveBeenCalledOnce();
			expect(fake.read(path)).toBe(
				'\n## Clips \n\n - [ ] [Page](https://ex.com) \n\n---'
			);
		});

		it('rejects when the vault write fails', async () => {
			const fake = new FakeApp({ [path]: '## Clips' });
			get.mockReturnValue(tfile(path));
			const app = fake.app;
			app.vault.modify = () => Promise.reject(new Error('disk full'));
			await expect(
				new Entry(app, false, SectionPosition.APPEND, '').writeToPeriodicNote(
					new ClippedData('Page', 'https://ex.com', clipper(), app),
					'Clips',
					2
				)
			).rejects.toThrow('disk full');
		});

		it('shows a notice when the note cannot be created', async () => {
			get.mockReturnValue(undefined as never);
			create.mockResolvedValue(undefined);
			await write(new FakeApp());
			expect(notices).toEqual([
				`Obsidian Clipper couldn't create the ${name} note to write to`,
			]);
		});

		it(`shows a notice when the ${name} note feature is disabled`, async () => {
			enabled.mockReturnValue(false);
			await write(new FakeApp());
			expect(notices).toEqual([disabledNotice]);
			expect(get).not.toHaveBeenCalled();
		});
	}
);

// The library finds the week's note by parsing dates out of file names, which
// goes wrong for formats with a quarter (#28).
describe('weekly note lookup', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ toFake: ['Date'] });
		mocked.appHasWeeklyNotesPluginLoaded.mockReturnValue(true);
	});

	afterEach(() => {
		vi.useRealTimers();
		mocked.getWeeklyNoteSettings.mockReset();
	});

	const write = async (
		fake: FakeApp,
		today: string,
		format: string,
		found: string | null
	) => {
		vi.setSystemTime(new Date(`${today}T12:00:00`));
		mocked.getWeeklyNoteSettings.mockReturnValue({
			format,
			folder: 'Weekly',
			template: '',
		});
		mocked.getWeeklyNote.mockReturnValue(
			(found ? tfile(found) : null) as never
		);
		mocked.createWeeklyNote.mockImplementation(async () => {
			const path = `Weekly/${globalThis.moment().format(format)}.md`;
			// As in the library, which catches the vault's error.
			if (fake.read(path) !== undefined) return undefined;
			fake.addFile(path, '');
			return tfile(path);
		});
		await new WeeklyPeriodicNoteEntry(
			fake.app,
			false,
			SectionPosition.APPEND,
			''
		).writeToPeriodicNote(
			new ClippedData('Page', 'https://ex.com', clipper(), fake.app),
			'Clips',
			2
		);
	};

	it('uses the existing note when the library misses it', async () => {
		const fake = new FakeApp({ 'Weekly/2023Q2W20.md': '## Clips' });
		await write(fake, '2023-05-15', 'gggg[Q]Q[W]w', null);
		expect(mocked.createWeeklyNote).not.toHaveBeenCalled();
		expect(fake.read('Weekly/2023Q2W20.md')).toContain('https://ex.com');
	});

	it("does not write to another week's note the library returns", async () => {
		const other = 'Weekly/2027Q1W4.md';
		const fake = new FakeApp({ [other]: '## Clips' });
		await write(fake, '2027-01-01', 'gggg[Q]Q[W]w', other);
		expect(fake.read(other)).toBe('## Clips');
		expect(fake.read('Weekly/2027Q1W1.md')).toContain('https://ex.com');
	});

	it('keeps using a note named on an earlier day of the week', async () => {
		const note = 'Weekly/2026-W27 Jun.md';
		const fake = new FakeApp({ [note]: '## Clips' });
		await write(fake, '2026-07-01', 'gggg-[W]ww MMM', note);
		expect(mocked.createWeeklyNote).not.toHaveBeenCalled();
		expect(fake.read(note)).toContain('https://ex.com');
	});

	// With a calendar year and a week number, 2025-12-29 and 2025-01-01 both
	// format to 2025-W01.
	it("prefers this week's note over last January's with the same name", async () => {
		const old = 'Weekly/2025-W01.md';
		const note = 'Weekly/2026-W01.md';
		const fake = new FakeApp({ [old]: '## Clips', [note]: '## Clips' });
		await write(fake, '2025-12-29', 'YYYY-[W]ww', note);
		expect(fake.read(old)).toBe('## Clips');
		expect(fake.read(note)).toContain('https://ex.com');
	});

	it("does not write to last January's note when this week has none", async () => {
		const old = 'Weekly/2025-W01.md';
		const fake = new FakeApp({ [old]: '## Clips' });
		await write(fake, '2025-12-29', 'YYYY-[W]ww', null);
		expect(fake.read(old)).toBe('## Clips');
		expect(notices).toEqual([
			"Obsidian Clipper couldn't create the weekly note to write to",
		]);
	});

	it('keeps using a note moved into a subfolder', async () => {
		const note = 'Weekly/Archive/2026-W27.md';
		const fake = new FakeApp({ [note]: '## Clips' });
		await write(fake, '2026-07-01', 'gggg-[W]ww', note);
		expect(mocked.createWeeklyNote).not.toHaveBeenCalled();
		expect(fake.read(note)).toContain('https://ex.com');
	});

	it('finds notes when the format includes a folder', async () => {
		const note = 'Weekly/2026/2026Q3W27.md';
		const fake = new FakeApp({ [note]: '## Clips' });
		await write(fake, '2026-07-01', 'gggg/gggg[Q]Q[W]w', null);
		expect(mocked.createWeeklyNote).not.toHaveBeenCalled();
		expect(fake.read(note)).toContain('https://ex.com');
	});
});
