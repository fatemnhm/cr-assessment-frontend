import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CrDetailComponent } from './cr-detail.component';
import { SessionService } from '../../session/session.service';
import { details, users } from '../../api/fixtures';
import { ReqUser } from '../../models/cr.models';
import { CrApiService } from '../../api/cr-api.service';

const flush = () => new Promise((r) => setTimeout(r, 0));

async function render(user: ReqUser, id: string, setup?: (api: CrApiService) => void): Promise<ComponentFixture<CrDetailComponent>> {
	TestBed.configureTestingModule({
		imports: [CrDetailComponent],
		providers: [{ provide: SessionService, useValue: { user } }],
	});
	await TestBed.compileComponents();
	setup?.(TestBed.inject(CrApiService)); // e.g. make the first load fail
	const fixture = TestBed.createComponent(CrDetailComponent);
	fixture.componentInstance.id = id;
	fixture.detectChanges(); // ngOnInit -> load()
	await flush(); // let the mock API resolve
	fixture.detectChanges(); // render the loaded state
	return fixture;
}

describe('CrDetailComponent', () => {
	it('loads and renders the change request title', async () => {
		const fixture = await render(users.approver, 'CR-1');
		expect(fixture.nativeElement.querySelector('.cr-detail__header h2').textContent).toContain('Add 1 unit of SKU-A');
	});

	it('disables Approve for a read-only viewer on a pending CR', async () => {
		const fixture = await render(users.viewer, 'CR-1');
		const approveBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__approve');
		expect(approveBtn.disabled).toBe(true);
	});

	it('renders the timeline oldest first', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const actions = Array.from(fixture.nativeElement.querySelectorAll('.cr-timeline__action')).map((el: any) => el.textContent.trim());
		expect(actions).toEqual(['CREATE', 'SUBMIT', 'SEND_FOR_APPROVAL']);
	});

	it('marks the quantity change on CR-1 as changed in the diff', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const row = fixture.nativeElement.querySelector('.cr-diff__row[data-kind="changed"]');
		expect(row.textContent).toContain('SKU-A');
	});

	it('offers no enabled actions to a read-only viewer', async () => {
		const fixture = await render(users.viewer, 'CR-1');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve').disabled).toBe(true);
		expect(fixture.nativeElement.querySelector('.cr-actions__reject-btn')).toBeNull();
	});

	it('disables Approve on a CR that is not pending', async () => {
		const fixture = await render(users.approver, 'CR-2');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve').disabled).toBe(true);
	});

	it('approves a pending CR and updates status and timeline', async () => {
		const fixture = await render(users.approver, 'CR-1');
		fixture.nativeElement.querySelector('.cr-actions__approve').click();
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('APPROVED');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve').disabled).toBe(true);
		const actions = fixture.nativeElement.querySelectorAll('.cr-timeline__action');
		expect(actions[actions.length - 1].textContent).toContain('APPROVE');
	});

	it('refreshes the CR after a failed approve so a retry cannot approve twice', async () => {
		const fixture = await render(users.approver, 'CR-1');
		TestBed.inject(CrApiService).failNext = true;
		fixture.nativeElement.querySelector('.cr-actions__approve').click();
		await flush();
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-actions__error').textContent).toContain("Couldn't confirm the approval");
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('APPROVED');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve').disabled).toBe(true);
	});

	it('sends only one approve when clicked twice while in flight', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const api = TestBed.inject(CrApiService);
		const spy = jest.spyOn(api, 'approve');
		const btn = fixture.nativeElement.querySelector('.cr-actions__approve');
		btn.click();
		btn.click();
		expect(spy).toHaveBeenCalledTimes(1);
	});

	it('blocks Reject until a non-blank reason is entered', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('.cr-actions__reason');
		const rejectBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__reject-btn');
		expect(rejectBtn.disabled).toBe(true);
		textarea.value = '   ';
		textarea.dispatchEvent(new Event('input'));
		fixture.detectChanges();
		expect(rejectBtn.disabled).toBe(true);
		textarea.value = 'Over budget';
		textarea.dispatchEvent(new Event('input'));
		fixture.detectChanges();
		expect(rejectBtn.disabled).toBe(false);
	});

	it('rejects with a trimmed reason and shows it in the timeline', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('.cr-actions__reason');
		textarea.value = '  Over budget  ';
		textarea.dispatchEvent(new Event('input'));
		fixture.detectChanges();
		fixture.nativeElement.querySelector('.cr-actions__reject-btn').click();
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('REJECTED');
		const notes = fixture.nativeElement.querySelectorAll('.cr-timeline__note');
		expect(notes[notes.length - 1].textContent).toBe('Over budget');
	});

	it('renders the baseline and new totals with the delta', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const totals = fixture.nativeElement.querySelector('.cr-detail__totals').textContent;
		expect(totals).toContain('USD 8,000.00');
		expect(totals).toContain('USD 8,500.00');
		expect(fixture.nativeElement.querySelector('.cr-detail__delta').textContent).toContain('USD 500.00');
	});

	it('shows the error state when the CR fails to load, and Retry recovers', async () => {
		const fixture = await render(users.approver, 'CR-1', (api) => (api.failNext = true));
		const error = fixture.nativeElement.querySelector('.cr-detail__error');
		expect(error.textContent).toContain('Network error');
		expect(fixture.nativeElement.querySelector('.cr-detail__header')).toBeNull();

		error.querySelector('button').click();
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-detail__error')).toBeNull();
		expect(fixture.nativeElement.querySelector('.cr-detail__header h2').textContent).toContain('Add 1 unit of SKU-A');
	});

	it('shows an error for a CR from another org instead of its data', async () => {
		const fixture = await render(users.otherOrg, 'CR-1');
		expect(fixture.nativeElement.querySelector('.cr-detail__error').textContent).toContain('Not found');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve')).toBeNull();
	});

	it('refreshes the CR after a failed reject and shows the error', async () => {
		const fixture = await render(users.approver, 'CR-1');
		const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('.cr-actions__reason');
		textarea.value = 'Over budget';
		textarea.dispatchEvent(new Event('input'));
		fixture.detectChanges();
		TestBed.inject(CrApiService).failNext = true;
		fixture.nativeElement.querySelector('.cr-actions__reject-btn').click();
		await flush();
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-actions__error').textContent).toContain("Couldn't confirm the rejection");
		// The mock saves before reporting the network error, so the refreshed status is REJECTED and no more actions are offered.
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('REJECTED');
		expect(fixture.nativeElement.querySelector('.cr-actions__approve').disabled).toBe(true);
		expect(fixture.nativeElement.querySelector('.cr-actions__reject-btn')).toBeNull();
	});

	it('renders added, removed, changed and unchanged rows in the diff panel', async () => {
		// No fixture adds or removes a line, so serve CR-1 with SKU-B removed and SKU-C added.
		const fixture = await render(users.approver, 'CR-1', (api) => {
			const cr = details['CR-1'];
			jest.spyOn(api, 'getChangeRequest').mockResolvedValue({
				...cr,
				baselineLineItems: [...cr.baselineLineItems, { sku: 'SKU-D', description: 'Widget D', quantity: 2, unitPrice: 50 }],
				proposedLineItems: [
					cr.proposedLineItems[0],
					{ sku: 'SKU-C', description: 'Widget C', quantity: 3, unitPrice: 20 },
					{ sku: 'SKU-D', description: 'Widget D', quantity: 2, unitPrice: 50 },
				],
			});
		});
		const rows = Array.from(fixture.nativeElement.querySelectorAll('.cr-diff__row')) as HTMLElement[];
		const kindOf = (sku: string) => rows.find((r) => r.textContent?.includes(sku))?.getAttribute('data-kind');
		expect(kindOf('SKU-A')).toBe('changed');
		expect(kindOf('SKU-B')).toBe('removed');
		expect(kindOf('SKU-C')).toBe('added');
		expect(kindOf('SKU-D')).toBe('unchanged');
		// Removed rows have nothing in "After"; added rows have nothing in "Before".
		const cells = (sku: string) =>
			Array.from(rows.find((r) => r.textContent?.includes(sku))?.querySelectorAll('td') ?? []).map((td) => td.textContent?.trim());
		expect(cells('SKU-B')[3]).toBe('—');
		expect(cells('SKU-C')[2]).toBe('—');
		expect(cells('SKU-C')[3]).toBe('3 × USD 20.00');
	});

	it('disables Approve and Reject while a slow request is pending, then applies the result', async () => {
		const latencyMs = 50;
		const fixture = await render(users.approver, 'CR-1');
		const api = TestBed.inject(CrApiService);
		const spy = jest.spyOn(api, 'approve');
		const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('.cr-actions__reason');
		textarea.value = 'Over budget';
		textarea.dispatchEvent(new Event('input'));
		api.latencyMs = latencyMs;

		const approveBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__approve');
		approveBtn.click();
		fixture.detectChanges();
		expect(approveBtn.disabled).toBe(true);
		expect(fixture.nativeElement.querySelector('.cr-actions__reject-btn').disabled).toBe(true);
		approveBtn.click(); // a second click on the slow network does nothing
		expect(spy).toHaveBeenCalledTimes(1);
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('PENDING_APPROVAL');

		// Our timer is queued after the mock's, with the same delay, so it fires once the response is in.
		await new Promise((r) => setTimeout(r, latencyMs));
		await flush();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.cr-detail__header .cr-status').textContent).toContain('APPROVED');
		expect(spy).toHaveBeenCalledTimes(1);
	});
});
