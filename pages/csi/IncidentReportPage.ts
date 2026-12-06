import { expect, type Locator } from '@playwright/test';
import * as fs from 'node:fs';
import {
  CSI_BASE_URL,
  CSI_BLACKPANDA_AUTH_HOST,
  CSI_INCIDENT_REPORT_DASHBOARD_PATH,
  CSI_INCIDENT_REPORT_DETAIL_PATH,
} from '../../config/csi';
import { BasePage } from '../BasePage';

export class CsiIncidentReportPage extends BasePage {
  readonly addNewIncidentButton = this.page.getByRole('button', { name: 'Add New Incident' });
  readonly gradingOfVictimSelect = this.page.getByLabel('Grading Of Victim');
  readonly numberOfImpactedPeopleSelect = this.page.getByLabel('Number Of Impacted People');
  readonly interruptionSelect = this.page.getByLabel('Interruption of Critical Business Operation');
  readonly incidentTypeSelect = this.page.getByLabel('Incident Type');
  readonly dataLeakageSelect = this.page.getByLabel('Data Leakage');
  readonly descriptionInput = this.page.getByRole('textbox', { name: 'Description*' });
  readonly affectedSystemsInput = this.page.getByRole('textbox', { name: 'Affected Systems*' });
  readonly saveButton = this.page.getByRole('button', { name: 'Save' });
  readonly successMessage = this.page.getByText('Incident Reported Successfully');

  private incidentDashboardGrid() {
    return this.page.getByRole('grid').filter({
      has: this.page.getByRole('columnheader', { name: 'CaseId' }),
    });
  }

  private tableRowByCaseId(caseId: string): Locator {
    return this.incidentDashboardGrid().getByRole('row').filter({
      has: this.page.getByRole('gridcell', { name: caseId }),
    });
  }

  private handlerChangeDialog(): Locator {
    return this.page.getByRole('dialog').filter({
      has: this.page.getByText('Change Handler', { exact: true }),
    });
  }

  private statusUpdateDialog(): Locator {
    return this.page.getByRole('dialog').filter({
      has: this.page.getByText('Update Status', { exact: true }),
    });
  }

  private commentTabPanel(): Locator {
    return this.page.getByRole('tabpanel', { name: 'Comment' });
  }

  private async revealCommentIfOlder(commentText: string, exact = true) {
    const comment = this.commentTabPanel().getByText(commentText, { exact });
    const showOlderComments = this.commentTabPanel().getByRole('link', {
      name: 'Show older comments',
      exact: true,
    });
    let clicks = 0;

    for (; clicks < 100; clicks += 1) {
      await this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

      if (await comment.isVisible().catch(() => false)) {
        return;
      }

      if (!(await showOlderComments.isVisible().catch(() => false))) {
        break;
      }

      await showOlderComments.scrollIntoViewIfNeeded();
      const previousComments = await this.commentTabPanel().innerText();
      await showOlderComments.click();
      await expect(async () => {
        expect(await this.commentTabPanel().innerText()).not.toBe(previousComments);
      }).toPass({ timeout: 15_000 });
    }

    await expect(
      comment,
      `IR-015: comment "${commentText}" was not found after ${clicks} Show older comments click(s)`,
    ).toBeVisible({ timeout: 60_000 });
  }

  private async ensureIncidentDetailView() {
    await expect(this.page.getByText(/Incident Description/i)).toBeVisible({ timeout: 60_000 });
  }

  private async clickIncidentHandlerNotAssigned() {
    const section = this.page.getByText('Incident Handler', { exact: true });
    await expect(section).toBeVisible({ timeout: 30_000 });
    const clicked = await section.evaluate((el) => {
      const root =
        (el.closest('[id="IncidentHandler"]') as HTMLElement | null) ??
        el.parentElement?.parentElement;
      const target = root?.querySelector('.bold');
      if (target?.textContent?.trim() === 'Not Assigned') {
        (target as HTMLElement).click();
        return true;
      }
      return false;
    });
    expect(clicked).toBe(true);
  }

  private async clickStatusChip(chipText: string) {
    const clicked = await this.page.evaluate((chip) => {
      const box = document.getElementById('Status');
      if (!box) {
        return false;
      }
      const span = Array.from(box.querySelectorAll('span')).find(
        (node) => node.textContent?.trim() === chip,
      );
      if (span) {
        (span as HTMLElement).click();
        return true;
      }
      return false;
    }, chipText);
    expect(clicked).toBe(true);
  }

  private async commentFileInputHandle() {
    const upload = this.page.getByText('Upload File', { exact: true });
    await expect(upload).toBeVisible({ timeout: 15_000 });
    return upload.evaluateHandle((el) => {
      let container: HTMLElement | null = el.parentElement;
      while (container) {
        const input = container.querySelector('input[type="file"]') as HTMLInputElement | null;
        if (input) {
          return input;
        }
        container = container.parentElement;
      }
      return null;
    });
  }

  private async ensureCommentTabSelected() {
    const tab = this.page.getByRole('tab', { name: 'Comment' });
    if ((await tab.count()) > 0 && (await tab.isVisible().catch(() => false))) {
      await tab.click();
    }
    await expect(this.commentTabPanel()).toBeVisible({ timeout: 30_000 });
  }

  async openDashboard() {
    await this.page.goto(`${CSI_BASE_URL}${CSI_INCIDENT_REPORT_DASHBOARD_PATH}`);
    await this.page.waitForLoadState('domcontentloaded');
    await expect(this.addNewIncidentButton).toBeVisible({ timeout: 60_000 });
  }

  /** IR-003: open the dashboard route and continue through phone verification to OTP entry. */
  async openOtpEntryForIr003(phoneNumber: string) {
    await this.page.goto(`${CSI_BASE_URL}${CSI_INCIDENT_REPORT_DASHBOARD_PATH}`);
    await this.page.waitForLoadState('domcontentloaded');

    const phoneVerificationDialog = this.page.getByRole('dialog').filter({
      hasText: 'To access Incident Reporting page, you need to verify your phone number.',
    });
    await expect(phoneVerificationDialog).toBeVisible({ timeout: 60_000 });
    await phoneVerificationDialog.getByRole('combobox').click();
    await this.page.getByRole('option', { name: /Canada/ }).click();

    const phoneNumberField = phoneVerificationDialog.getByRole('textbox', {
      name: /Phone number/i,
    });
    await expect(phoneNumberField).toBeVisible();
    await phoneNumberField.fill(phoneNumber);
    await phoneVerificationDialog.getByRole('button', { name: 'Send OTP' }).click();

    await expect(this.otpFieldsForIr003().first()).toBeVisible({ timeout: 60_000 });
  }

  private otpFieldsForIr003(): Locator {
    return this.page.locator('input.input-confirmation-code');
  }

  /** IR-003: submit one incorrect numeric OTP and require the app's invalid-code response. */
  async submitWrongOtpAndExpectInvalidForIr003(otp: string) {
    const otpFields = this.otpFieldsForIr003();
    await expect(otpFields).toHaveCount(6);
    for (const [index, digit] of [...otp].entries()) {
      await otpFields.nth(index).fill(digit);
    }
    await expect(this.page.getByText('Invalid OTP', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  }

  /** IR-003: assert the OTP input rejects a non-numeric character. */
  async expectOtpRejectsNonNumericForIr003(character: string) {
    const firstOtpField = this.otpFieldsForIr003().first();
    await firstOtpField.fill('');
    await firstOtpField.pressSequentially(character);
    await expect(firstOtpField).toHaveValue('');
  }

  /** IR-019: direct navigation to incident report detail (cross-org access check). */
  async openIncidentReportDetail(incidentReportId: number) {
    await this.page.goto(
      `${CSI_BASE_URL}${CSI_INCIDENT_REPORT_DETAIL_PATH}?IncidentReportId=${incidentReportId}`,
    );
    await this.page.waitForLoadState('domcontentloaded');
  }

  async expectIncidentReportDetailNoPermissionMessage() {
    await expect(
      this.page.getByText("You don't have permissions to view this screen.", { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
  }

  /** IR-001: sidebar navigation after reporter login (spec used inline getByRole). */
  async openIncidentResponseFromSidebar() {
    const link = this.page.getByRole('link', { name: 'Incident Response' });
    await expect(link).toBeVisible({ timeout: 60_000 });
    await link.click();
  }

  /**
   * IR-016: click Incident Response; new tab or same tab must reach Blackpanda auth
   * (hostname only — e.g. `/en/login_passwordless` is not asserted).
   */
  async clickIncidentResponseAndExpectBlackpandaAuthRedirect() {
    const link = this.page.getByRole('link', { name: 'Incident Response' });
    await expect(link).toBeVisible({ timeout: 60_000 });

    await link.click();

    const popup = await this.page
      .context()
      .waitForEvent('page', { timeout: 10_000 })
      .catch(() => null);
    const authPage = popup ?? this.page;

    await authPage.waitForURL(
      (url) => {
        try {
          return new URL(url).hostname === CSI_BLACKPANDA_AUTH_HOST;
        } catch {
          return false;
        }
      },
      { timeout: 120_000, waitUntil: 'domcontentloaded' },
    );
  }

  /**
   * IR-017: click Incident Response; verify redirect to Blackpanda auth (external domain) AND
   * confirm 'Phone number' field is absent for at least 5 seconds on the redirected page.
   */
  async clickIncidentResponseAndExpectBlackpandaAuthRedirectNoPhoneNumber() {
    const link = this.page.getByRole('link', { name: 'Incident Response' });
    await expect(link).toBeVisible({ timeout: 60_000 });

    await link.click();

    const popup = await this.page
      .context()
      .waitForEvent('page', { timeout: 10_000 })
      .catch(() => null);
    const authPage = popup ?? this.page;

    await authPage.waitForURL(
      (url) => {
        try {
          return new URL(url).hostname === CSI_BLACKPANDA_AUTH_HOST;
        } catch {
          return false;
        }
      },
      { timeout: 120_000, waitUntil: 'domcontentloaded' },
    );

    // External site must not expose a phone number input field (5-second observation window).
    await authPage.waitForTimeout(5_000);
    await expect(authPage.getByText('Phone number', { exact: true })).not.toBeVisible({ timeout: 1_000 });
  }

  /** IR-018: verify Incident Response redirects securely without exposing internal identifiers. */
  async clickIncidentResponseAndExpectSecureRedirect(internalEmail: string) {
    const link = this.page.getByRole('link', { name: 'Incident Response' });
    await expect(link).toBeVisible({ timeout: 60_000 });

    const context = this.page.context();
    const authRequests: Array<Promise<{ url: URL; headers: Record<string, string> }>> = [];
    const onRequest = (request: import('@playwright/test').Request) => {
      const requestUrl = new URL(request.url());
      if (requestUrl.hostname === CSI_BLACKPANDA_AUTH_HOST) {
        authRequests.push(request.allHeaders().then((headers) => ({ url: requestUrl, headers })));
      }
    };

    context.on('request', onRequest);
    try {
      const popupPromise = context.waitForEvent('page', { timeout: 10_000 }).catch(() => null);
      await link.click();
      const popup = await popupPromise;
      const authPage = popup ?? this.page;

      await authPage.waitForURL(
        (url) => {
          try {
            return url.hostname === CSI_BLACKPANDA_AUTH_HOST;
          } catch {
            return false;
          }
        },
        { timeout: 120_000, waitUntil: 'domcontentloaded' },
      );

      const finalUrl = new URL(authPage.url());
      expect(finalUrl.protocol).toBe('https:');

      const requests = await Promise.all(authRequests);
      expect(requests.length).toBeGreaterThan(0);

      const forbiddenIdentifier = /(?:^|[^a-z0-9])(?:org|user)[_-]?id(?:$|[^a-z0-9])/i;
      const internalMarkers = [
        { label: 'reporter email', value: internalEmail.toLowerCase() },
        { label: 'CSI hostname', value: new URL(CSI_BASE_URL).hostname.toLowerCase() },
      ];
      const violations: string[] = [];

      const checkUrl = (url: URL, label: string) => {
        if (url.protocol !== 'https:') {
          violations.push(`${label}: non-HTTPS URL`);
        }
        for (const [name, value] of url.searchParams) {
          if (forbiddenIdentifier.test(name) || forbiddenIdentifier.test(value)) {
            violations.push(`${label}: internal identifier in query`);
          }
          const internalMarker = internalMarkers.find((marker) =>
            `${name}=${value}`.toLowerCase().includes(marker.value),
          );
          if (internalMarker) {
            violations.push(`${label}: ${internalMarker.label} in query`);
          }
        }
      };

      checkUrl(finalUrl, 'redirect URL');
      for (const [index, request] of requests.entries()) {
        checkUrl(request.url, `redirect request ${index + 1}`);
        for (const [name, value] of Object.entries(request.headers)) {
          if (forbiddenIdentifier.test(name) || forbiddenIdentifier.test(value)) {
            violations.push(`redirect request ${index + 1}: internal identifier in header`);
          }
          const internalMarker = internalMarkers.find(
            (marker) =>
              !(name.toLowerCase() === 'referer' && marker.label === 'CSI hostname') &&
              `${name}=${value}`.toLowerCase().includes(marker.value),
          );
          if (internalMarker) {
            violations.push(
              `redirect request ${index + 1}: ${internalMarker.label} in header "${name}"`,
            );
          }
        }
      }

      expect(violations).toEqual([]);
    } finally {
      context.off('request', onRequest);
    }
  }

  async startNewIncidentForm() {
    await expect(this.addNewIncidentButton).toBeVisible();
    await this.addNewIncidentButton.click();
    await expect(this.gradingOfVictimSelect).toBeVisible({ timeout: 60_000 });
  }

  /** Native `<select>` rows: match option text, not positional index (IR-005). */
  async fillMandatoryDropdowns() {
    await this.gradingOfVictimSelect.selectOption({ label: 'General Staff' });
    await this.numberOfImpactedPeopleSelect.selectOption({ label: 'Single Department' });
    await this.interruptionSelect.selectOption({ label: 'Non-production' });
    await this.incidentTypeSelect.selectOption({ label: 'Data Leaked' });
    await this.dataLeakageSelect.selectOption({ label: 'General / No Leakage' });
  }

  /** IR-006: complete all incident fields except Incident Type and Description. */
  async fillIncidentFormExceptTypeAndDescription(affectedSystems: string) {
    await this.gradingOfVictimSelect.selectOption({ label: 'General Staff' });
    await this.numberOfImpactedPeopleSelect.selectOption({ label: 'Single Department' });
    await this.interruptionSelect.selectOption({ label: 'Non-production' });
    await this.dataLeakageSelect.selectOption({ label: 'General / No Leakage' });
    await this.affectedSystemsInput.fill(affectedSystems);
    await this.affectedSystemsInput.blur();
  }

  /** IR-006: submit an incomplete incident form and expect its validation message. */
  async submitIncompleteIncidentFormAndExpectValidation() {
    await this.saveButton.click();
    await expect(this.page.locator('.toast-message')).toHaveText('Please fill the complete form.', {
      timeout: 30_000,
    });
  }

  async fillDescriptionAndAffectedSystems(description: string, affectedSystems: string) {
    await this.descriptionInput.click();
    await this.descriptionInput.fill(description);
    await this.affectedSystemsInput.click();
    await this.affectedSystemsInput.fill(affectedSystems);
    await this.affectedSystemsInput.blur();
  }

  /** IR-005: up to 3 Save clicks if success text does not appear (15s wait each attempt). */
  async saveUntilSuccessVisible() {
    await expect(this.saveButton).toBeVisible({ timeout: 15_000 });

    const successAppeared = () =>
      this.successMessage
        .waitFor({ state: 'visible', timeout: 15_000 })
        .then(() => true)
        .catch(() => false);

    await this.saveButton.click();
    if (await successAppeared()) {
      return;
    }

    await this.saveButton.click();
    if (await successAppeared()) {
      return;
    }

    await this.saveButton.click();
    await expect(this.successMessage).toBeVisible({ timeout: 15_000 });
  }

  /**
   * After success toast, resolve CaseId from page text (`XX-YY-NNNNNN`) or first dashboard CaseId cell.
   */
  async readCaseIdAfterIncidentReportedSuccessfully(): Promise<string> {
    await expect(this.successMessage).toBeVisible({ timeout: 15_000 });
    await this.page.waitForTimeout(500);
    const bodyText = await this.page.evaluate(() => document.body.innerText);
    const fromBody = bodyText.match(/\b([A-Z]{2}-\d{2}-\d{6})\b/);
    if (fromBody?.[1]) {
      return fromBody[1];
    }

    await this.openDashboard();
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });
    const rows = await grid.getByRole('row').all();
    for (const row of rows) {
      const cells = await row.getByRole('gridcell').all();
      for (const cell of cells) {
        const text = (await cell.innerText()).trim();
        const match = text.match(/^[A-Z]{2}-\d{2}-\d{6}$/);
        if (match?.[0]) {
          return match[0];
        }
      }
    }
    throw new Error('Could not resolve CaseId after incident reported successfully');
  }

  /** IR-011: full reporter create flow; returns CaseId without altering IR-005 step methods. */
  async createIncidentReportAndCaptureCaseId(description: string, affectedSystems: string): Promise<string> {
    await this.openDashboard();
    await this.startNewIncidentForm();
    await this.fillMandatoryDropdowns();
    await this.fillDescriptionAndAffectedSystems(description, affectedSystems);
    await this.saveUntilSuccessVisible();
    return this.readCaseIdAfterIncidentReportedSuccessfully();
  }

  async openIncidentDetailsForCaseId(caseId: string) {
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });
    const row = this.tableRowByCaseId(caseId);
    await expect(row).toBeVisible({ timeout: 60_000 });
    await row.getByRole('button', { name: 'See Details' }).click();
    await this.ensureIncidentDetailView();
  }

  /** IR-020: open the first listed incident detail and capture its URL for access checks. */
  async openFirstIncidentDetailsAndCaptureUrl(): Promise<string> {
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });

    const rows = await grid.getByRole('row').all();
    for (const row of rows) {
      const seeDetails = row.getByRole('button', { name: 'See Details' });
      if (await seeDetails.isVisible().catch(() => false)) {
        await seeDetails.click();
        await this.ensureIncidentDetailView();
        return this.page.url();
      }
    }

    throw new Error('IR-020: no incident report with a See Details action was found');
  }

  /** IR-020: revisit a previously captured incident detail URL under another account. */
  async openIncidentReportDetailUrl(detailUrl: string) {
    const target = new URL(detailUrl);
    const app = new URL(CSI_BASE_URL);
    if (target.origin !== app.origin || target.pathname !== CSI_INCIDENT_REPORT_DETAIL_PATH) {
      throw new Error('IR-020: captured URL is not an Incident Report detail URL on this CSI instance');
    }

    await this.page.goto(target.toString());
    await this.page.waitForLoadState('domcontentloaded');
  }

  /** IR-015: scan dashboard pages and return the CaseId for a matching Reporter. */
  async findIncidentReportCaseIdByReporterName(reporterName: string): Promise<string> {
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });

    const headers = await grid.getByRole('columnheader').allInnerTexts();
    const reporterColumn = headers.findIndex((header) => header.trim() === 'Reporter');
    const caseIdColumn = headers.findIndex((header) => header.trim() === 'CaseId');
    if (reporterColumn < 0 || caseIdColumn < 0) {
      throw new Error('IR-015: incident report grid is missing the Reporter or CaseId column');
    }

    const nextPage = this.page.getByRole('button', { name: 'go to next page' });
    for (let pagesWalked = 0; pagesWalked <= 200; pagesWalked += 1) {
      const rows = await grid.getByRole('row').all();
      for (const row of rows) {
        const cells = row.getByRole('gridcell');
        if ((await cells.count()) <= Math.max(reporterColumn, caseIdColumn)) {
          continue;
        }

        const rowReporter = (await cells.nth(reporterColumn).innerText()).trim();
        const caseId = (await cells.nth(caseIdColumn).innerText()).trim();
        if (rowReporter === reporterName) {
          return caseId;
        }
      }

      if (!(await nextPage.isVisible().catch(() => false))) {
        break;
      }
      const disabled = await nextPage.evaluate((button) => (button as HTMLButtonElement).disabled);
      if (disabled) {
        break;
      }
      if (pagesWalked === 200) {
        throw new Error('IR-015: incident report pagination exceeded 200 pages');
      }

      const previousPageText = await grid.innerText();
      await nextPage.click();
      await expect(async () => {
        expect(await grid.innerText()).not.toBe(previousPageText);
      }).toPass({ timeout: 30_000 });
    }

    throw new Error(`IR-015: could not find Reporter "${reporterName}" in the incident report grid`);
  }

  /**
   * Detail view: open handler picker from Not Assigned, search, pick list entry by visible name, Update.
   */
  async assignIncidentHandlerFromNotAssignedByDisplayName(handlerDisplayName: string) {
    await this.clickIncidentHandlerNotAssigned();
    const dialog = this.handlerChangeDialog();
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    const search = dialog.getByRole('searchbox', { name: 'Search' });
    if ((await search.count()) > 0) {
      await search.click();
    } else {
      await dialog.getByPlaceholder('Search').click();
    }
    await dialog.getByRole('button', { name: 'Search' }).click();

    const handlerEntry = dialog.getByText(handlerDisplayName, { exact: true });
    await expect(handlerEntry).toBeVisible({ timeout: 60_000 });
    await handlerEntry.click();

    await dialog.getByRole('button', { name: 'Update' }).click();
    await expect(this.page.getByText('Handler Assigned Successfully')).toBeVisible({ timeout: 60_000 });
  }

  /** Detail view: UI spelling is `Under Assesment` / `UNDER ASSESMENT` (product typo). */
  async transitionIncidentStatusOpenToUnderAssessment() {
    await this.transitionIncidentDetailStatusByPicker('OPEN', 'Under Assesment');
  }

  /**
   * Detail view: status picker — click current chip (`currentChipText`), choose `nextPickerLabel`, Update.
   * Product spelling: `Under Assesment`; success toast `Status Updated Successfully` (IR-013).
   */
  async transitionIncidentDetailStatusByPicker(currentChipText: string, nextPickerLabel: string) {
    await this.ensureIncidentDetailView();
    await this.clickStatusChip(currentChipText);

    const dialog = this.statusUpdateDialog();
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await dialog.getByText(nextPickerLabel, { exact: true }).click();
    await dialog.getByRole('button', { name: 'Update' }).click();
    await expect(this.page.getByText('Status Updated Successfully')).toBeVisible({ timeout: 60_000 });
  }

  /**
   * Dashboard: for `caseId` row, Handler cell must not be Not Assigned and Status must include `statusNeedle`.
   */
  async expectDashboardIncidentHandlerAndStatus(caseId: string, handlerDisplayName: string, statusNeedle: string) {
    await this.openDashboard();
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });
    const row = this.tableRowByCaseId(caseId);
    await expect(row).toBeVisible({ timeout: 60_000 });

    const handlerCell = row.getByRole('gridcell', { name: handlerDisplayName });
    await expect(handlerCell).toBeVisible({ timeout: 30_000 });
    const handlerText = (await handlerCell.innerText()).trim();
    expect(handlerText).not.toMatch(/^Not Assigned$/i);

    await expect(row.getByRole('gridcell', { name: new RegExp(statusNeedle, 'i') })).toBeVisible({
      timeout: 30_000,
    });
  }

  /**
   * Incident detail: Comment tab — text + PDF upload with client-side filename alias (IR-012).
   */
  async postDetailCommentWithUploadedPdfAlias(params: {
    commentText: string;
    aliasPdfFileName: string;
    sourcePdfAbsolutePath: string;
  }) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();

    const commentBox = this.page.getByRole('textbox', { name: /Add a Comment/i });
    await expect(commentBox).toBeVisible({ timeout: 30_000 });
    await commentBox.click();
    await commentBox.fill(params.commentText);

    await this.page.getByText('Upload File', { exact: true }).click();
    const handle = await this.commentFileInputHandle();
    const fileInput = handle.asElement();
    expect(fileInput).not.toBeNull();
    const buffer = fs.readFileSync(params.sourcePdfAbsolutePath);
    await fileInput!.setInputFiles({
      name: params.aliasPdfFileName,
      mimeType: 'application/pdf',
      buffer,
    });
    await handle.dispose();

    await expect(this.page.getByText('File uploaded successfully!', { exact: true })).toBeVisible({
      timeout: 120_000,
    });

    const saveInPanel = this.commentTabPanel().getByRole('button', { name: 'Save' });
    await expect(saveInPanel).toBeVisible({ timeout: 15_000 });
    await saveInPanel.click();
    await expect(this.page.getByText('Comment added successfully!', { exact: true })).toBeVisible({
      timeout: 60_000,
    });
  }

  async postDetailCommentReply(commentText: string) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();

    const commentBox = this.page.getByRole('textbox', { name: /Add a Comment/i });
    await expect(commentBox).toBeVisible({ timeout: 30_000 });
    await commentBox.click();
    await commentBox.fill(commentText);

    const saveInPanel = this.commentTabPanel().getByRole('button', { name: 'Save' });
    await expect(saveInPanel).toBeVisible({ timeout: 15_000 });
    await saveInPanel.click();
    await expect(this.page.getByText('Comment added successfully!', { exact: true })).toBeVisible({
      timeout: 60_000,
    });
  }

  async postDetailComment(commentText: string) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();

    const commentBox = this.page.getByRole('textbox', { name: /Add a Comment/i });
    await expect(commentBox).toBeVisible({ timeout: 30_000 });
    await this.page.waitForTimeout(5_000);
    await commentBox.fill(commentText);
    await commentBox.click();

    const saveButton = this.commentTabPanel().getByRole('button', { name: 'Save', exact: true });
    await expect(saveButton).toBeVisible({ timeout: 30_000 });
    await saveButton.click();
    await expect(this.page.getByText('Comment added successfully!', { exact: true })).toBeVisible({
      timeout: 60_000,
    });
  }

  /** IR-014: upload an inert file sample and require explicit rejection or sandbox evidence. */
  async uploadIr014InertFile(params: { fileName: string; mimeType: string; contents: string }) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();

    const commentBox = this.page.getByRole('textbox', { name: /Add a Comment/i });
    await expect(commentBox).toBeVisible({ timeout: 30_000 });
    await commentBox.click();
    const dialogMessagePromise = this.page
      .waitForEvent('dialog', { timeout: 5_000 })
      .then(async (dialog) => {
        const message = dialog.message();
        await dialog.accept();
        return message;
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'TimeoutError') {
          return undefined;
        }
        throw error;
      });
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.page.getByText('Upload File', { exact: true }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: params.fileName,
      mimeType: params.mimeType,
      buffer: Buffer.from(params.contents, 'utf8'),
    });

    const dialogMessage = await dialogMessagePromise;
    const rejectionMessage =
      /doesn['’]t correspond to the accepted files? type|does not correspond to the accepted files? type|blocked|rejected|sandbox(?:ed)?|quarantined|unsupported file|file type.*not allowed|invalid file/i;
    if (dialogMessage && rejectionMessage.test(dialogMessage)) {
      return;
    }

    const securityNotice = this.page.getByText(
      rejectionMessage,
    ).last();
    const uploadedNotice = this.page.getByText('File uploaded successfully!', { exact: true });

    await expect(async () => {
      expect(
        (await securityNotice.isVisible().catch(() => false)) ||
          (await uploadedNotice.isVisible().catch(() => false)),
      ).toBe(true);
    }).toPass({ timeout: 60_000 });

    if (await uploadedNotice.isVisible()) {
      throw new Error(`IR-014: "${params.fileName}" was accepted instead of blocked or sandboxed`);
    }

    await expect(
      securityNotice,
      `IR-014: "${params.fileName}" should be blocked or show sandbox/quarantine handling`,
    ).toBeVisible();
  }

  /** IR-014: verify comment markup is rendered as text and does not execute. */
  async postIr014XssCommentAndExpectSanitized(commentText: string) {
    const commentPrefix = commentText.split('<', 1)[0]?.trim();
    if (!commentPrefix) {
      throw new Error('IR-014: XSS test comment must include a visible text prefix');
    }

    await this.page.evaluate(() => {
      delete document.body.dataset.ir014XssExecuted;
    });

    await this.postDetailComment(commentText);
    await this.ensureCommentTabSelected();
    await this.revealCommentIfOlder(commentPrefix, false);

    const comment = this.commentTabPanel().getByText(commentPrefix, { exact: false }).last();
    const executableMarkupExists = await comment.evaluate((commentNode) => {
      const executableSelector = 'script, [onerror], [onload], [onclick], [onmouseover]';
      return (
        commentNode.matches(executableSelector) ||
        commentNode.querySelector(executableSelector) != null ||
        commentNode.parentElement?.querySelector(executableSelector) != null
      );
    });
    expect(
      executableMarkupExists,
      'IR-014: comment markup must not retain executable HTML or event handlers',
    ).toBe(false);

    const executed = await this.page.evaluate(
      () => document.body.dataset.ir014XssExecuted === 'true',
    );
    expect(executed, 'IR-014: XSS test marker must not execute').toBe(false);
    await expect(comment).toBeVisible();
  }

  async expectDetailViewShowsCommentText(commentText: string) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();
    await expect(this.commentTabPanel().getByText(commentText, { exact: true })).toBeVisible({
      timeout: 60_000,
    });
  }

  /** IR-015: inspect exact Edit text in the matching comment's DOM container. */
  async expectDetailCommentNotEditable(commentText: string) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();

    await this.revealCommentIfOlder(commentText);
    const comment = this.commentTabPanel().getByText(commentText, { exact: true });
    const hasEditText = await comment.evaluate((commentNode) => {
      const panel = commentNode.closest('[role="tabpanel"]');
      if (!panel) {
        throw new Error('IR-015: matching comment is not inside the Comment tab panel');
      }

      const commentContainer =
        commentNode.closest('article, li, [data-testid*="comment" i], [class*="comment" i]') ??
        commentNode.parentElement;
      if (!commentContainer || !panel.contains(commentContainer)) {
        throw new Error('IR-015: could not locate the matching comment container in the DOM');
      }

      return Array.from(commentContainer.querySelectorAll('*')).some(
        (element) =>
          element.children.length === 0 &&
          element.textContent?.trim() === 'Edit' &&
          element !== commentNode,
      );
    });
    expect(hasEditText).toBe(false);
  }

  async expectDetailCommentAttachmentAliasVisible(aliasPdfFileName: string) {
    await this.ensureIncidentDetailView();
    await this.ensureCommentTabSelected();
    await expect(this.commentTabPanel().getByText(aliasPdfFileName, { exact: true })).toBeVisible({
      timeout: 60_000,
    });
  }

  /** Download icon link beside the uploaded filename in the Comment tab (IR-012). */
  async expectCommentAttachmentDownloadStarted(aliasPdfFileName: string) {
    await this.ensureCommentTabSelected();
    const fileName = this.commentTabPanel().getByText(aliasPdfFileName, { exact: true });
    await expect(fileName).toBeVisible({ timeout: 60_000 });

    const downloadPromise = this.page.waitForEvent('download', { timeout: 120_000 });
    const clicked = await fileName.evaluate((el) => {
      const item = el.closest('.file-item') as HTMLElement | null;
      const downloadIcon = item?.querySelector('a[data-link] .fa-download');
      const link = downloadIcon?.closest('a') as HTMLElement | null;
      if (link) {
        link.click();
        return true;
      }
      return false;
    });
    expect(clicked).toBe(true);
    const download = await downloadPromise;
    const suggested = download.suggestedFilename();
    expect(suggested != null && suggested.length > 0).toBe(true);
  }

  /** Dashboard grid: Status column for `caseId` contains `statusNeedle` (no header click). */
  async expectDashboardIncidentStatus(caseId: string, statusNeedle: string) {
    await this.openDashboard();
    const grid = this.incidentDashboardGrid();
    await expect(grid).toBeVisible({ timeout: 60_000 });
    const row = this.tableRowByCaseId(caseId);
    await expect(row).toBeVisible({ timeout: 60_000 });
    await expect(row.getByRole('gridcell', { name: new RegExp(statusNeedle, 'i') })).toBeVisible({
      timeout: 30_000,
    });
  }
}
