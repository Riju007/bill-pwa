import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("loads the PB Ledger shell, page templates, local framework, and install icons", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    await expect(page).toHaveTitle("PB Ledger");
    await expect(page.locator(".brand-name")).toHaveText("PB Ledger");
    await expect(page.locator(".business-heading-name")).toHaveText("Pabitra's Online Services");
    await expect(page.locator(".business-heading-type")).toHaveText("ONLINE MOBILE WHOLESALE");
    await expect(page.locator(".business-heading-address")).toHaveText("Arambagh Link Road, West Bengal");
    const headerCenter = await page.locator(".business-heading").evaluate((heading) => {
        const headingRect = heading.getBoundingClientRect();
        const headerRect = heading.parentElement!.getBoundingClientRect();
        return Math.abs(headingRect.left + headingRect.width / 2 - (headerRect.left + headerRect.width / 2));
    });
    expect(headerCenter).toBeLessThan(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".business-heading")).toBeVisible();
    const mobileHeaderCenter = await page.locator(".business-heading").evaluate((heading) => {
        const headingRect = heading.getBoundingClientRect();
        const headerRect = heading.parentElement!.getBoundingClientRect();
        return Math.abs(headingRect.left + headingRect.width / 2 - (headerRect.left + headerRect.width / 2));
    });
    expect(mobileHeaderCenter).toBeLessThan(2);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".sidebar-note")).toHaveCount(0);
    await expect(page.locator("#today-label")).toHaveCount(0);
    await expect(page.locator(".owner-label")).toHaveCount(0);
    await expect(page.locator('img[src$=".gif"]')).toHaveCount(0);
    const manifestResponse = await page.request.get("/manifest.webmanifest");
    expect(manifestResponse.ok()).toBeTruthy();
    const manifest = await manifestResponse.json();
    expect(manifest.name).toBe("PB Ledger");
    expect(manifest.short_name).toBe("PB Ledger");
    expect((await page.request.get("/css/app.css")).ok()).toBeTruthy();
    expect((await page.request.get("/icons/pb-ledger.svg")).ok()).toBeTruthy();
    for (const pageName of ["dashboard", "billing", "bills", "customers", "items", "products"]) {
        expect((await page.request.get(`/pages/${pageName}.html`)).ok()).toBeTruthy();
    }
    const productPageResponse = await page.request.get("/pages/products.html");
    expect(productPageResponse.ok()).toBeTruthy();
    expect(await productPageResponse.text()).toContain('id="page-products"');
    await expect(page.locator("#page-dashboard")).toBeAttached();
    await expect(page.locator("#page-items")).toBeAttached();
    await expect(page.locator("#page-products")).toBeAttached();
    await expect(page.locator("#latest-products")).toBeVisible();
    await expect(page.locator('.sidebar .nav-button[data-page="items"]')).toHaveText("Items");
    await expect(page.locator('.sidebar .nav-button[data-page="products"]')).toHaveText("Products");
    await expect(page.locator("#new-product-button")).toBeAttached();
    const sidebarToggle = page.locator("#sidebar-toggle");
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");
    await sidebarToggle.click();
    await expect(page.locator(".app")).toHaveClass(/sidebar-collapsed/);
    await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
    await expect(sidebarToggle).toHaveAttribute("aria-label", "Show sidebar");
    await sidebarToggle.click();
    await expect(page.locator(".app")).not.toHaveClass(/sidebar-collapsed/);
    const primaryButton = page.locator("#page-dashboard .button.primary");
    const initialTheme = await page.locator("html").getAttribute("data-theme");
    const initialButtonColor = await primaryButton.evaluate((button) => getComputedStyle(button).backgroundColor);
    await page.locator("#theme-toggle").click();
    const toggledTheme = await page.locator("html").getAttribute("data-theme");
    const toggledButtonColor = await primaryButton.evaluate((button) => getComputedStyle(button).backgroundColor);
    expect(toggledTheme).not.toBe(initialTheme);
    expect(toggledButtonColor).toBe(initialButtonColor);
    expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor)).toBe("rgb(8, 9, 11)");
    const themeIconAlignment = await page.locator("#theme-toggle .bi").evaluate((icon) => {
        const iconRect = icon.getBoundingClientRect();
        const buttonRect = icon.parentElement!.getBoundingClientRect();
        return Math.abs(iconRect.top + iconRect.height / 2 - (buttonRect.top + buttonRect.height / 2));
    });
    expect(themeIconAlignment).toBeLessThan(2);
    expect(manifest.icons.some((icon: { src: string }) => icon.src === "/icons/icon-192.png")).toBeTruthy();
    expect((await page.request.get("/icons/icon-192.png")).ok()).toBeTruthy();
    expect((await page.request.get("/vendor/bootstrap.min.css")).ok()).toBeTruthy();
    expect((await page.request.get("/vendor/bootstrap-icons/bootstrap-icons.min.css")).ok()).toBeTruthy();
    expect((await page.request.get("/vendor/fonts/NotoSans-Variable.ttf")).ok()).toBeTruthy();
    expect((await page.request.get("/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2")).ok()).toBeTruthy();
    expect((await page.request.get("/bill-pdf.js")).ok()).toBeTruthy();
    expect((await page.request.get("/icons/pb-ledger.svg")).ok()).toBeTruthy();
    await expect(page.locator("#save-button")).toHaveClass(/btn/);
    await expect(page.locator(".sidebar .nav-button.active .bi")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check("16px bootstrap-icons"))).toBeTruthy();
    await page.evaluate(() => document.fonts.load('600 16px "Noto Sans"'));
    expect(await page.evaluate(() => document.fonts.check('600 16px "Noto Sans"'))).toBeTruthy();
    expect(await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily)).toContain('"Noto Sans"');
    const wordExamples = await page.evaluate(() => {
        const billPdf = (window as unknown as Window & { BillPdf: { amountInWords: (value: number) => string } }).BillPdf;
        return [
            billPdf.amountInWords(102000),
            billPdf.amountInWords(1250.5),
            billPdf.amountInWords(99999999999),
        ];
    });
    expect(wordExamples).toEqual([
        "Rupees One Lakh Two Thousand Only",
        "Rupees One Thousand Two Hundred Fifty and Paise Fifty Only",
        "Rupees Ninety Nine Arab Ninety Nine Crore Ninety Nine Lakh Ninety Nine Thousand Nine Hundred Ninety Nine Only",
    ]);
});

test("lists billed items with pagination and shows their customer and bill details", async ({ page }) => {
    await page.goto("/");
    await page.locator('.sidebar [data-page="items"]').click();

    await expect(page.locator("#item-list tr")).toHaveCount(10);
    await expect(page.locator("#item-page-status")).toContainText("Page 1 of 5");
    await expect(page.locator("#page-items #new-product-button")).toHaveCount(0);
    await expect(page.locator("#page-items thead th")).toHaveText(["Item name", "Product code", "IMEI number", "Amount (₹)"]);
    await page.getByRole("button", { name: "View Second Phone item details" }).click();
    await expect(page.locator("#item-detail-dialog")).toBeVisible();
    await expect(page.locator("#item-detail-content")).toContainText("Second Phone");
    await expect(page.locator("#item-detail-content")).toContainText("INV-41");
    await expect(page.locator("#item-detail-content")).toContainText("Sample Customer");

    await page.locator("#close-item-details").click();
    await page.locator("#item-next-page").click();
    await expect(page.locator("#item-list tr")).toHaveCount(10);
    await expect(page.locator("#item-page-status")).toContainText("Page 2 of 5");
});

test("adds, edits, and deletes manually entered bill items", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await expect(page.locator("#item-rows .item-row")).toHaveCount(0);

    await page.locator("#add-item").click();
    await expect(page.locator('#item-rows select[data-field="productId"]')).toHaveCount(1);
    await expect(page.locator('#item-rows [data-select-trigger="productId"]')).toBeVisible();
    await expect(page.locator('#item-rows select[data-field="productId"]')).not.toHaveAttribute("required", "");
    const fields = [
        page.locator('#item-rows input[data-field="productName"]'),
        page.locator('#item-rows input[data-field="productCode"]'),
        page.locator('#item-rows input[data-field="imei"]'),
        page.locator('#item-rows input[data-field="amount"]'),
    ];
    for (const field of fields) await expect(field).toHaveAttribute("required", "");
    await expect(page.getByRole("button", { name: "Scan IMEI barcode" })).toHaveCount(1);
    await fields[0].fill("Manual Phone");
    await fields[1].fill("MAN-001");
    await fields[2].fill("12345678901234A");
    await expect(fields[2]).toHaveValue("12345678901234");
    await fields[3].fill("999");
    const addItemAction = page.locator("#item-rows .draft-action.accept");
    const cancelItemAction = page.locator("#item-rows .draft-action.reject");
    await expect(addItemAction).toHaveText("Add item");
    await expect(cancelItemAction).toHaveText("Cancel");
    expect(await addItemAction.evaluate((button) => getComputedStyle(button).backgroundColor)).toBe("rgb(20, 122, 85)");
    expect(await cancelItemAction.evaluate((button) => getComputedStyle(button).backgroundColor)).toBe("rgb(189, 71, 86)");
    await expect(page.locator("#item-rows .required-mark")).toHaveCount(4);
    const actionLayout = await page.locator(".item-row").evaluate((row) => {
        const actions = row.querySelector(".draft-actions")!.getBoundingClientRect();
        const itemFields = [...row.querySelectorAll(".item-field")];
        const fieldsBottom = Math.max(...itemFields.map((field) => field.getBoundingClientRect().bottom));
        const buttons = [...row.querySelectorAll(".draft-action")].map((button) => button.getBoundingClientRect());
        return {
            actionsTop: actions.top,
            actionsRight: actions.right,
            actionsWidth: actions.width,
            fieldsBottom,
            rowRight: row.getBoundingClientRect().right,
            buttonWidths: buttons.map((button) => button.width),
        };
    });
    expect(actionLayout.actionsTop).toBeGreaterThanOrEqual(actionLayout.fieldsBottom);
    expect(actionLayout.actionsRight).toBeLessThanOrEqual(actionLayout.rowRight);
    expect(Math.abs(actionLayout.buttonWidths[0] - actionLayout.buttonWidths[1])).toBeLessThan(1);
    expect(actionLayout.buttonWidths[0] + actionLayout.buttonWidths[1]).toBeGreaterThan(actionLayout.actionsWidth - 10);
    const amountTopBeforeValidation = await page.locator(".item-row").evaluate((row) => {
        const amount = row.querySelector('input[data-field="amount"]')!;
        return amount.getBoundingClientRect().top - row.getBoundingClientRect().top;
    });
    await page.locator("#item-rows .draft-action.accept").click();
    await expect(page.locator('.item-field:has(input[data-field="imei"]) .item-field-error'))
        .toHaveText("IMEI must be exactly 15 digits (0-9 only).");
    await expect(page.locator('.item-field:has(input[data-field="amount"]) .item-field-error'))
        .toHaveText("Amount must be between ₹1,000 and ₹5,00,000.");
    const amountTopAfterValidation = await page.locator(".item-row").evaluate((row) => {
        const amount = row.querySelector('input[data-field="amount"]')!;
        return amount.getBoundingClientRect().top - row.getBoundingClientRect().top;
    });
    expect(Math.abs(amountTopAfterValidation - amountTopBeforeValidation)).toBeLessThan(1);
    await fields[2].fill("123456789012345");
    await fields[3].fill("1250");
    await page.locator("#item-rows .draft-action.accept").click();

    let row = page.locator("#added-items-body tr").first();
    await expect(row.locator("td")).toHaveText(["1", "Manual Phone", "MAN-001", "123456789012345", "₹1,250.00", ""]);
    await page.locator("#add-item").click();
    await page.locator('#item-rows input[data-field="productName"]').fill("Duplicate Phone");
    await page.locator('#item-rows input[data-field="productCode"]').fill("MAN-002");
    await page.locator('#item-rows input[data-field="imei"]').fill("123456789012345");
    await page.locator('#item-rows input[data-field="amount"]').fill("1500");
    await page.locator("#item-rows .draft-action.accept").click();
    await expect(page.locator('.item-field:has(input[data-field="imei"]) .item-field-error'))
        .toHaveText("This IMEI is already used by another item in this bill.");
    await page.locator("#item-rows .draft-action.reject").click();

    await row.getByRole("button", { name: "Edit Manual Phone" }).click();
    await expect(page.locator('#item-rows input[data-field="productName"]')).toHaveValue("Manual Phone");
    await page.locator('#item-rows input[data-field="amount"]').fill("1800");
    await page.getByRole("button", { name: "Save changes" }).click();
    row = page.locator("#added-items-body tr").first();
    await expect(row.locator("td").nth(4)).toHaveText("₹1,800.00");
    await row.getByRole("button", { name: "Delete Manual Phone" }).click();
    await expect(page.locator("#added-items-body")).toContainText("No items added yet.");
});

test("scans a 15-digit IMEI barcode into the item form", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await page.locator("#add-item").click();
    await page.evaluate(() => {
        Object.defineProperty(window, "BarcodeDetector", {
            configurable: true,
            value: class {
                static async getSupportedFormats() {
                    return ["code_128"];
                }

                async detect() {
                    return [{ rawValue: "IMEI: 123456789012345" }];
                }
            },
        });
        Object.defineProperty(navigator, "mediaDevices", {
            configurable: true,
            value: { getUserMedia: async () => new MediaStream() },
        });
        Object.defineProperty(HTMLMediaElement.prototype, "play", {
            configurable: true,
            value: () => Promise.resolve(),
        });
    });

    await page.getByRole("button", { name: "Scan IMEI barcode" }).click();
    await expect(page.locator('#item-rows input[data-field="imei"]')).toHaveValue("123456789012345");
    await expect(page.locator("#imei-scanner-dialog")).not.toBeVisible();
    await expect(page.locator("#toast-region")).toContainText("IMEI scanned.");
});

test("announces validation errors inline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await page.locator("#save-button").click();

    await expect(page.locator("#form-message")).toHaveText("Please correct the highlighted fields.");
    await expect(page.locator("#form-message")).toHaveAttribute("role", "alert");
    await expect(page.locator("#customer-select-error")).toBeVisible();
});

test("previews a draft and downloads a readable PDF", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create new bill" }).click();
    await page.locator("#bill-number").fill("DRAFT-100");
    await page.locator("#bill-date").fill("2026-11-24");
    await page.locator("#customer-select-trigger").click();
    const customerMenu = page.locator("#customer-select").locator("..").locator(".custom-select-menu");
    await expect(customerMenu).toBeVisible();
    expect(await customerMenu.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe("0px");
    await customerMenu.getByRole("option", { name: /Sample Customer/ }).click();
    await page.locator("#add-item").click();
    await page.locator('.item-row input[data-field="productName"]').fill("Sample Phone");
    await page.locator('.item-row input[data-field="productCode"]').fill("P001");
    await page.locator('.item-row input[data-field="imei"]').fill("123456789012345");
    await page.locator('.item-row input[data-field="amount"]').fill("1250");
    await page.locator("#item-rows .draft-action.accept").click();
    await page.getByRole("button", { name: "Preview bill" }).click();

    await expect(page.locator("#preview-dialog")).toBeVisible();
    await expect(page.locator("#preview-content")).toContainText("DRAFT-100");
    await expect(page.locator("#preview-content")).toContainText("Sample Customer");
    await expect(page.locator("#preview-content .preview-meta")).not.toContainText("Payment due date");
    await expect(page.locator("#preview-content .preview-items")).toContainText("Product Name");
    await expect(page.locator("#preview-content .preview-items")).toContainText("P001");
    await expect(page.locator("#preview-content .bill-print-header")).toContainText("Pabitra's Online Services");
    await expect(page.locator("#preview-content .bill-amount-words")).toContainText("Rupees One Thousand Two Hundred Fifty Only");
    await expect(page.locator("#preview-content .preview-items th:first-child")).toHaveCSS("position", "sticky");
    await expect(page.locator("#preview-content .preview-items th:first-child")).toHaveCSS("left", "0px");

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#download-preview").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("pb-ledger-DRAFT-100.pdf");
    const path = await download.path();
    expect(path).toBeTruthy();
    const pdf = await readFile(path!);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.includes(Buffer.from("NotoSans"))).toBeTruthy();
    expect(pdf.includes(Buffer.from("/Subtype /Image"))).toBeTruthy();
    expect(pdf.toString("latin1")).toContain("Pabitra's Online Services - Bill DRAFT-100");
    expect(pdf.toString("latin1")).toContain("20B9");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
        Object.defineProperty(navigator, "canShare", {
            configurable: true,
            value: (data: { files?: File[] }) => Boolean(data.files?.length),
        });
        Object.defineProperty(navigator, "share", {
            configurable: true,
            value: async (data: { files: File[] }) => {
                const shareWindow = window as Window & {
                    sharedPdfName?: string;
                    sharedPdfType?: string;
                    sharedPdfSize?: number;
                    sharedPayloadKeys?: string[];
                };
                shareWindow.sharedPdfName = data.files[0].name;
                shareWindow.sharedPdfType = data.files[0].type;
                shareWindow.sharedPdfSize = data.files[0].size;
                shareWindow.sharedPayloadKeys = Object.keys(data);
            },
        });
    });
    await page.locator("#share-preview").click();
    await expect(page.locator("#preview-feedback")).toHaveText("PDF shared. Choose WhatsApp from the share menu.");
    expect(await page.evaluate(() => (window as Window & { sharedPdfName?: string }).sharedPdfName))
        .toBe("pb-ledger-DRAFT-100.pdf");
    const sharedPayload = await page.evaluate(() => {
        const shareWindow = window as Window & {
            sharedPdfType?: string;
            sharedPdfSize?: number;
            sharedPayloadKeys?: string[];
        };
        return {
            type: shareWindow.sharedPdfType,
            size: shareWindow.sharedPdfSize,
            keys: shareWindow.sharedPayloadKeys,
        };
    });
    expect(sharedPayload.type).toBe("application/pdf");
    expect(sharedPayload.size).toBeGreaterThan(0);
    expect(sharedPayload.keys).toContain("files");
    expect(sharedPayload.keys).not.toContain("text");
    await page.locator("#email-preview").click();
    await expect(page.locator("#preview-feedback")).toHaveText("PDF shared. Choose your email app from the share menu.");
    const emailPayload = await page.evaluate(() => {
        const shareWindow = window as Window & {
            sharedPdfName?: string;
            sharedPdfType?: string;
            sharedPdfSize?: number;
            sharedPayloadKeys?: string[];
        };
        return {
            name: shareWindow.sharedPdfName,
            type: shareWindow.sharedPdfType,
            size: shareWindow.sharedPdfSize,
            keys: shareWindow.sharedPayloadKeys,
        };
    });
    expect(emailPayload.name).toBe("pb-ledger-DRAFT-100.pdf");
    expect(emailPayload.type).toBe("application/pdf");
    expect(emailPayload.size).toBeGreaterThan(0);
    expect(emailPayload.keys).toContain("files");
    expect(emailPayload.keys).not.toContain("text");

    await page.emulateMedia({ media: "print" });
    await expect(page.locator("#preview-dialog")).toBeVisible();
    await expect(page.locator("#preview-dialog .bill-output-actions")).toHaveCSS("display", "none");
});

test("downloads the PDF without opening an unattached email draft when file sharing is unavailable", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => {
        Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
        Object.defineProperty(window, "open", {
            configurable: true,
            value: () => {
                (window as Window & { emailDraftOpened?: boolean }).emailDraftOpened = true;
                return null;
            },
        });
    });
    const downloadPromise = page.waitForEvent("download");
    const result = await page.evaluate(async () => {
        const pdfWindow = window as unknown as Window & {
            BillPdf: { share: (bill: Record<string, unknown>) => Promise<string> };
        };
        return pdfWindow.BillPdf.share({
            billNo: "EMAIL-100",
            billDate: "2026-11-24",
            customerName: "Sample Customer",
            customerAddress: "Example Road",
            items: [{ productName: "Sample Phone", productCode: "P001", imei: "123456789012345", amount: 1250 }],
            total: 1250,
            paid: 0,
            due: 1250,
        });
    });
    const download = await downloadPromise;
    expect(result).toBe("downloaded");
    expect(download.suggestedFilename()).toBe("pb-ledger-EMAIL-100.pdf");
    expect(await page.evaluate(() => (window as Window & { emailDraftOpened?: boolean }).emailDraftOpened)).toBeUndefined();
});

test("downloads saved bills with multiple pages", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "View details for bill INV-40" }).click();
    await expect(page.locator("#bill-detail-dialog")).toBeVisible();
    await expect(page.locator("#bill-detail-content")).toContainText("Sample Phone 40");

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#download-saved-bill").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("pb-ledger-INV-40.pdf");
    const path = await download.path();
    expect(path).toBeTruthy();
    const pdf = await readFile(path!);
    const pageCount = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
    expect(pageCount).toBeGreaterThan(1);
});

test("expands the PDF bill-to block for long addresses", async ({ page }) => {
    await page.goto("/");
    const result = await page.evaluate(async () => {
        type PdfApi = {
            autoTable(this: unknown, options: { startY: number }): unknown;
            save(this: unknown, ...args: unknown[]): unknown;
        };
        const pdfWindow = window as unknown as Window & {
            jspdf: { jsPDF: { API: PdfApi } };
            BillPdf: { download: (bill: Record<string, unknown>) => Promise<void> };
        };
        const api = pdfWindow.jspdf.jsPDF.API;
        const originalAutoTable = api.autoTable;
        const originalSave = api.save;
        const starts: number[] = [];
        api.autoTable = function (options) {
            starts.push(options.startY);
            return originalAutoTable.call(this, options);
        };
        api.save = function () {
            return this;
        };
        const bill = {
            billNo: "LAYOUT-TEST",
            billDate: "2026-11-24",
            dueDate: null,
            customerName: "Sample Customer",
            customerMobile: "9876543210",
            items: [{ productName: "Phone", productCode: "P001", imei: "123456789012345", amount: 1200 }],
            total: 1200,
            paid: 0,
            due: 1200,
        };
        try {
            await pdfWindow.BillPdf.download({ ...bill, customerAddress: "Short Road" });
            await pdfWindow.BillPdf.download({ ...bill, customerAddress: "Long address, ".repeat(20) });
            return starts;
        } finally {
            api.autoTable = originalAutoTable;
            api.save = originalSave;
        }
    });

    expect(result[1]).toBeGreaterThan(result[0]);
});

test("creates a customer from the directory and shows a confirmation", async ({ page }) => {
    const directoryCustomers: Array<{
        id: number;
        code?: string;
        name: string;
        mobile: string;
        address?: string;
        createdAt: string;
    }> = [{
        id: 1,
        code: "C001",
        name: "Sample Customer",
        mobile: "9876543210",
        address: "Example Road",
        createdAt: "2026-11-23T12:00:00.000Z",
    }];
    await page.route(/\/api\/customers(?:\?|$)/, async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.method() === "POST") {
            const draft = request.postDataJSON() as { code?: string; name: string; mobile: string; address?: string };
            const saved = { id: directoryCustomers.length + 1, createdAt: "2026-12-06T12:00:00.000Z", ...draft };
            directoryCustomers.push(saved);
            await route.fulfill({ status: 201, json: saved });
            return;
        }
        const results = [...directoryCustomers].reverse();
        if (url.searchParams.get("all") === "true") {
            await route.fulfill({ json: results });
            return;
        }
        await route.fulfill({
            json: { items: results, page: 1, pageSize: 10, total: results.length, pageCount: 1 },
        });
    });
    await page.goto("/");
    await page.locator('.sidebar [data-page="customers"]').click();
    await page.locator("#new-customer-button").click();
    await expect(page.locator("#customer-dialog")).toBeVisible();
    await page.locator("#new-customer-name").fill("New Customer Test");
    await expect(page.locator("#new-customer-mobile")).toHaveAttribute("required", "");
    await expect(page.locator("#new-customer-address")).toHaveAttribute("maxlength", "200");
    await page.locator("#save-customer-button").click();
    await expect(page.locator("#customer-dialog")).toBeVisible();
    await expect(page.locator("#new-customer-mobile")).toHaveAttribute("aria-invalid", "true");
    await page.locator("#new-customer-mobile").fill("9000000000");
    await page.locator("#save-customer-button").click();

    await expect(page.locator("#customer-dialog")).not.toBeVisible();
    await expect(page.locator("#customer-list")).toContainText("New Customer Test");
    await expect(page.locator("#toast-region .app-toast")).toContainText("Customer saved successfully.");
    await page.locator('.sidebar [data-page="create"]').click();
    await page.locator("#customer-select-trigger").click();
    await expect(page.locator("#customer-select").locator("..").locator(".custom-select-menu")).toContainText("New Customer Test");
});

test("customer names open a detail popup with the creation date", async ({ page }) => {
    await page.goto("/");
    await page.locator('.sidebar [data-page="customers"]').click();
    await expect(page.locator("#page-customers thead th")).toHaveText([
        "Name",
        "Customer code",
        "Mobile",
        "Address",
        "Actions",
    ]);

    const name = page.locator("#customer-list .customer-name-link");
    await expect(name).toHaveText("Sample Customer");
    const address = page.locator("#customer-list .customer-address-cell");
    await expect(address).toHaveAttribute("title", /Example Road/);
    await expect(address).toHaveCSS("text-overflow", "ellipsis");
    await name.click();

    await expect(page.locator("#customer-detail-dialog")).toBeVisible();
    await expect(page.locator("#customer-detail-content")).toContainText("9876543210");
    await expect(page.locator("#customer-detail-content")).toContainText("Example Road");
    await expect(page.locator("#customer-detail-content")).toContainText("Created on");
    await expect(page.locator("#customer-detail-content")).toContainText("23 Nov 2026");
});

test("customer directory paginates results and resets pagination for search", async ({ page }) => {
    const customers = Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        code: `C${String(index + 1).padStart(3, "0")}`,
        name: `Pagination Customer ${index + 1}`,
        mobile: `900000${String(index + 1).padStart(4, "0")}`,
        address: "Example Road",
    }));
    await page.route("**/api/customers?page=*", async (route) => {
        const url = new URL(route.request().url());
        const query = url.searchParams.get("q")?.toLowerCase();
        const matches = customers.filter((customer) => !query || customer.name.toLowerCase().includes(query));
        const pageSize = 10;
        const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
        const currentPage = Math.min(Number(url.searchParams.get("page")), pageCount);
        await route.fulfill({
            json: {
                items: matches.slice((currentPage - 1) * pageSize, currentPage * pageSize),
                page: currentPage,
                pageSize,
                total: matches.length,
                pageCount,
            },
        });
    });
    await page.goto("/");
    await page.locator('.sidebar [data-page="customers"]').click();

    await expect(page.locator("#customer-list tr")).toHaveCount(10);
    await expect(page.locator("#customer-page-status")).toContainText("Page 1 of 2");
    await expect(page.locator("#customer-previous-page")).toBeDisabled();
    await page.locator("#customer-next-page").click();
    await expect(page.locator("#customer-list tr")).toHaveCount(2);
    await expect(page.locator("#customer-list")).toContainText("Pagination Customer 11");
    await expect(page.locator("#customer-page-status")).toContainText("Page 2 of 2");
    await page.locator("#customer-search").fill("Pagination Customer 12");
    await expect(page.locator("#customer-list tr")).toHaveCount(1);
    await expect(page.locator("#customer-page-status")).toContainText("Page 1 of 1");
    await expect(page.locator("#customer-pagination")).toBeVisible();
    await expect(page.locator("#customer-previous-page")).toBeDisabled();
    await expect(page.locator("#customer-next-page")).toBeDisabled();
});

test("all bills directory paginates results and resets pagination for search", async ({ page }) => {
    const bills = Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        billNo: `PAGE-${index + 1}`,
        billDate: "2026-11-24",
        dueDate: null,
        customerName: `Pagination Customer ${index + 1}`,
        paid: 0,
        total: 1500,
        due: 1500,
    }));
    await page.route("**/api/bills?page=*", async (route) => {
        const url = new URL(route.request().url());
        const query = url.searchParams.get("q")?.toLowerCase();
        const matches = bills.filter((bill) => !query
            || bill.billNo.toLowerCase().includes(query)
            || bill.customerName.toLowerCase().includes(query));
        const pageSize = 10;
        const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
        const currentPage = Math.min(Number(url.searchParams.get("page")), pageCount);
        await route.fulfill({
            json: {
                items: matches.slice((currentPage - 1) * pageSize, currentPage * pageSize),
                page: currentPage,
                pageSize,
                total: matches.length,
                pageCount,
            },
        });
    });
    await page.goto("/");
    await page.locator('.sidebar [data-page="bills"]').click();

    await expect(page.locator("#all-bills tr")).toHaveCount(10);
    await expect(page.locator("#bills-page-status")).toContainText("Page 1 of 2");
    await expect(page.locator("#bills-previous-page")).toBeDisabled();
    await page.locator("#bills-next-page").click();
    await expect(page.locator("#all-bills tr")).toHaveCount(2);
    await expect(page.locator("#bills-page-status")).toContainText("Page 2 of 2");
    await page.locator("#bill-search").fill("PAGE-12");
    await expect(page.locator("#all-bills tr")).toHaveCount(1);
    await expect(page.locator("#bills-page-status")).toContainText("Page 1 of 1");
    await expect(page.locator("#all-bills")).toContainText("PAGE-12");
});

test("shows customer totals and every bill item across multiple bills", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#recent-bills").locator("..")).toContainText("Due date");
    await expect(page.locator("#recent-bills")).toContainText("02 Dec 2026");
    const customerCard = page.locator(".customer-billing-card");
    await expect(customerCard).toContainText("2 bills");
    await expect(customerCard).toContainText("₹49,500.00");
    await expect(customerCard).toContainText("₹10,500.00");
    await expect(customerCard).toContainText("₹39,000.00");
    await customerCard.locator("summary").click();
    await expect(customerCard).toContainText("INV-41");
    await expect(customerCard).toContainText("Second Phone");
    await expect(customerCard).toContainText("222222222222222");
    await expect(customerCard).toContainText("Sample Phone 40");
});

test("refreshes the bill summary when editing a saved bill", async ({ page }) => {
    await page.goto("/");
    await page.locator('.sidebar [data-page="bills"]').click();
    await page.getByRole("button", { name: "Edit bill INV-40" }).click();

    await expect(page.locator("#create-title")).toHaveText("Edit bill INV-40");
    await expect(page.locator("#item-count")).toHaveText("40");
    await expect(page.locator("#added-items-body tr")).toHaveCount(10);
    await expect(page.locator("#added-items-page-status")).toContainText("Page 1 of 4");
    await page.locator("#added-items-next-page").click();
    await expect(page.locator("#added-items-page-status")).toContainText("Page 2 of 4");
    await expect(page.locator("#bill-total")).toHaveText("₹48,000.00");
    await expect(page.locator("#paid-amount")).toHaveValue("10000");
    await expect(page.locator("#bill-due")).toHaveText("₹38,000.00");
});

test("keeps a saved bill on the billing page and shows PDF actions only while unchanged", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await page.locator("#customer-select-trigger").click();
    await page.locator("#customer-select").locator("..").locator(".custom-select-menu").getByRole("option", { name: /Sample Customer/ }).click();
    const billNo = await page.locator("#bill-number").inputValue();
    await page.locator("#add-item").click();
    await page.locator('#item-rows input[data-field="productName"]').fill("Saved Phone");
    await page.locator('#item-rows input[data-field="productCode"]').fill("SAVE-1");
    await page.locator('#item-rows input[data-field="imei"]').fill("123456789012345");
    await page.locator('#item-rows input[data-field="amount"]').fill("1500");
    await page.locator("#item-rows .draft-action.accept").click();
    await page.locator("#save-button").click();

    await expect(page.locator("#create-title")).toHaveText(`Edit bill ${billNo}`);
    await expect(page.locator("#page-create")).toHaveClass(/active/);
    await expect(page.locator("#save-button")).toHaveText("Update bill");
    await expect(page.locator("#added-items-body")).toContainText("Saved Phone");
    await expect(page.locator("#saved-bill-form-actions")).toBeVisible();
    await expect(page.locator("#download-form-saved-bill")).toBeVisible();
    await expect(page.locator("#share-form-saved-bill")).toBeVisible();

    await page.locator("#paid-amount").fill("500");
    await expect(page.locator("#saved-bill-form-actions")).toBeHidden();
    await page.locator("#paid-amount").fill("0");
    await expect(page.locator("#saved-bill-form-actions")).toBeVisible();
    await page.evaluate(() => {
        Object.defineProperty(navigator, "canShare", {
            configurable: true,
            value: (data: { files?: File[] }) => Boolean(data.files?.length),
        });
        Object.defineProperty(navigator, "share", {
            configurable: true,
            value: async (data: { files: File[] }) => {
                (window as Window & { formSharedPdfName?: string }).formSharedPdfName = data.files[0].name;
            },
        });
    });
    await page.locator("#share-form-saved-bill").click();
    await expect(page.locator("#saved-bill-form-feedback")).toHaveText("PDF shared. Choose WhatsApp from the share menu.");
    expect(await page.evaluate(() => (window as Window & { formSharedPdfName?: string }).formSharedPdfName))
        .toBe(`pb-ledger-${billNo}.pdf`);

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#download-form-saved-bill").click();
    expect((await downloadPromise).suggestedFilename()).toBe(`pb-ledger-${billNo}.pdf`);
});

test("suggests saved product names and codes below their inputs without restricting manual entry", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await page.locator("#add-item").click();

    const productName = page.locator('#item-rows input[data-field="productName"]');
    await productName.fill("sample");
    const nameSuggestions = page.locator('.item-field:has(input[data-field="productName"]) .item-suggestions');
    await expect(nameSuggestions).toBeVisible();
    await expect(nameSuggestions.getByRole("option", { name: "Sample Phone" })).toBeVisible();
    const nameInputBounds = await productName.boundingBox();
    const namePopupBounds = await nameSuggestions.boundingBox();
    expect(nameInputBounds).not.toBeNull();
    expect(namePopupBounds).not.toBeNull();
    expect(namePopupBounds!.y).toBeGreaterThanOrEqual(nameInputBounds!.y + nameInputBounds!.height);
    expect(Math.abs(namePopupBounds!.x - nameInputBounds!.x)).toBeLessThan(1);
    await nameSuggestions.getByRole("option", { name: "Sample Phone" }).click();
    await expect(productName).toHaveValue("Sample Phone");

    const productCode = page.locator('#item-rows input[data-field="productCode"]');
    await productCode.fill("P0");
    const codeSuggestions = page.locator('.item-field:has(input[data-field="productCode"]) .item-suggestions');
    await expect(codeSuggestions).toBeVisible();
    await expect(codeSuggestions.getByRole("option")).toHaveCount(2);
    const codeInputBounds = await productCode.boundingBox();
    const codePopupBounds = await codeSuggestions.boundingBox();
    expect(codeInputBounds).not.toBeNull();
    expect(codePopupBounds).not.toBeNull();
    expect(codePopupBounds!.y).toBeGreaterThanOrEqual(codeInputBounds!.y + codeInputBounds!.height);
    expect(Math.abs(codePopupBounds!.x - codeInputBounds!.x)).toBeLessThan(1);
    await productCode.fill("CUSTOM-CODE");
    await expect(productCode).toHaveValue("CUSTOM-CODE");
});

test("lists catalog products with pagination, search, details, and overview entries", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#latest-products .latest-entry")).toHaveCount(10);
    await expect(page.locator("#latest-products")).toContainText("Saved Item 11");
    await expect(page.locator("#latest-products-page-status")).toContainText("Page 1 of 2");
    await page.locator("#latest-products-next-page").click();
    await expect(page.locator("#latest-products .latest-entry")).toHaveCount(1);
    await expect(page.locator("#latest-products")).toContainText("Sample Phone");
    await expect(page.locator("#latest-products-page-status")).toContainText("Page 2 of 2");

    await page.locator('.sidebar [data-page="products"]').click();
    await expect(page.locator("#page-products")).toHaveClass(/active/);
    await expect(page.locator("#page-products thead th")).toHaveText([
        "",
        "Product name",
        "Product code",
        "Amount (₹)",
        "Slug",
        "Actions",
    ]);
    await expect(page.locator("#product-list tr")).toHaveCount(10);
    await expect(page.locator("#product-page-status")).toContainText("Page 1 of 2");
    await expect(page.locator("#product-previous-page")).toBeDisabled();

    await page.locator("#product-next-page").click();
    await expect(page.locator("#product-list tr")).toHaveCount(1);
    await expect(page.locator("#product-list")).toContainText("Sample Phone");
    await expect(page.locator("#product-list")).toContainText("₹15,000.00");
    await expect(page.locator("#product-list")).toContainText("sample-phone-p001");
    await expect(page.locator("#product-page-status")).toContainText("Page 2 of 2");

    await page.getByRole("button", { name: "View details for Sample Phone" }).click();
    await expect(page.locator("#product-detail-dialog")).toBeVisible();
    await expect(page.locator("#product-detail-content")).toContainText("P001");
    await expect(page.locator("#product-detail-content")).toContainText("Sample Phone");
    await expect(page.locator("#product-detail-content")).toContainText("₹15,000.00");
    await expect(page.locator("#product-detail-content")).toContainText("sample-phone-p001");
    await page.locator('#product-detail-dialog [data-close-dialog="product-detail-dialog"]').click();

    await page.locator("#product-search").fill("Saved Item 10");
    await expect(page.locator("#product-list tr")).toHaveCount(1);
    await expect(page.locator("#product-list")).toContainText("Saved Item 10");
    await expect(page.locator("#product-pagination")).toBeVisible();
    await expect(page.locator("#product-page-status")).toContainText("Page 1 of 1");
    await expect(page.locator("#product-previous-page")).toBeDisabled();
    await expect(page.locator("#product-next-page")).toBeDisabled();
});

test("creates, edits, and deletes products in the catalog", async ({ page }) => {
    const catalog: Array<{ id: number; code: string | null; name: string; amount: number | null; slug: string | null }> = [];
    let nextId = 1;
    const buildSlug = (name: string, code: string | null) =>
        [name, code].filter(Boolean).join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || null;
    await page.route(/\/api\/products(?:\/|\?|$)/, async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const detailMatch = /^\/api\/products\/(\d+)$/.exec(url.pathname);
        if (detailMatch) {
            const id = Number(detailMatch[1]);
            const index = catalog.findIndex((entry) => entry.id === id);
            if (request.method() === "GET") {
                await route.fulfill({ status: index >= 0 ? 200 : 404, json: index >= 0 ? catalog[index] : { error: "Product not found" } });
                return;
            }
            if (request.method() === "PUT") {
                const draft = request.postDataJSON() as { code?: string; name: string; amount?: string | number; slug?: string };
                const name = draft.name.trim();
                const code = draft.code?.trim() || null;
                const amount = draft.amount !== undefined && String(draft.amount).trim() !== "" ? Number(draft.amount) : null;
                const slug = draft.slug?.trim() || buildSlug(name, code);
                catalog[index] = { id, code, name, amount, slug };
                await route.fulfill({ json: catalog[index] });
                return;
            }
            if (request.method() === "DELETE") {
                catalog.splice(index, 1);
                await route.fulfill({ status: 204, body: "" });
                return;
            }
        }
        if (request.method() === "POST") {
            const draft = request.postDataJSON() as { code?: string; name: string; amount?: string | number; slug?: string };
            const name = draft.name.trim();
            const code = draft.code?.trim() || null;
            const amount = draft.amount !== undefined && String(draft.amount).trim() !== "" ? Number(draft.amount) : null;
            const slug = draft.slug?.trim() || buildSlug(name, code);
            const saved = { id: nextId++, code, name, amount, slug };
            catalog.push(saved);
            await route.fulfill({ status: 201, json: saved });
            return;
        }
        const results = [...catalog].reverse();
        const pageParam = url.searchParams.get("page");
        if (pageParam) {
            await route.fulfill({
                json: { items: results, page: 1, pageSize: 10, total: results.length, pageCount: 1 },
            });
            return;
        }
        await route.fulfill({ json: results });
    });

    await page.goto("/");
    await expect(page.locator("#latest-products")).toContainText("No products saved yet.");
    await page.locator('.sidebar [data-page="products"]').click();
    await expect(page.locator("#product-list")).toContainText("No products have been saved yet.");

    await page.locator("#new-product-button").click();
    await expect(page.locator("#product-dialog")).toBeVisible();
    await page.locator("#save-product-button").click();
    await expect(page.locator("#new-product-name")).toHaveAttribute("aria-invalid", "true");

    await page.locator("#new-product-name").fill("Nova Pro");
    await page.locator("#new-product-code").fill("NP-01");
    await page.locator("#new-product-amount").fill("24999");
    await page.locator("#save-product-button").click();

    await expect(page.locator("#product-dialog")).not.toBeVisible();
    await expect(page.locator("#product-list")).toContainText("Nova Pro");
    await expect(page.locator("#product-list")).toContainText("NP-01");
    await expect(page.locator("#product-list")).toContainText("₹24,999.00");
    await expect(page.locator("#product-list")).toContainText("nova-pro-np-01");
    await expect(page.locator("#toast-region .app-toast")).toContainText("Product saved successfully.");

    await page.getByRole("button", { name: "Edit Nova Pro" }).click();
    await expect(page.locator("#product-dialog")).toBeVisible();
    await expect(page.locator("#new-product-amount")).toHaveValue("24999");
    await expect(page.locator("#new-product-slug")).toHaveValue("nova-pro-np-01");
    await page.locator("#new-product-name").fill("Nova Pro Max");
    await page.locator("#new-product-code").fill("NPM-01");
    await page.locator("#new-product-amount").fill("29999");
    await page.locator("#new-product-slug").fill("");
    await page.locator("#save-product-button").click();

    await expect(page.locator("#product-dialog")).not.toBeVisible();
    await expect(page.locator("#product-list")).toContainText("Nova Pro Max");
    await expect(page.locator("#product-list")).toContainText("NPM-01");
    await expect(page.locator("#product-list")).toContainText("₹29,999.00");
    await expect(page.locator("#product-list")).toContainText("nova-pro-max-npm-01");

    await page.getByRole("button", { name: "Delete Nova Pro Max" }).click();
    await expect(page.locator("#confirm-dialog")).toBeVisible();
    await page.locator("#accept-confirm").click();

    await expect(page.locator("#product-list")).toContainText("No products have been saved yet.");
    await expect(page.locator("#toast-region .app-toast").last()).toContainText("Product deleted.");
});

test("populates bill item fields from the available product dropdown while keeping edits independent", async ({ page }) => {
    type SavedBillPayload = { items?: Array<{ productId: number | null; productName: string; productCode: string; amount: number }> };
    let savedPayload = null as SavedBillPayload | null;
    await page.route("**/api/bills", async (route) => {
        if (route.request().method() === "POST") {
            savedPayload = route.request().postDataJSON() as typeof savedPayload;
            await route.fulfill({ status: 201, json: { id: 9, billNo: "INV-DROPDOWN", ...savedPayload } });
            return;
        }
        await route.continue();
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Create a bill" }).click();
    await page.locator("#customer-select-trigger").click();
    await page.locator("#customer-select").locator("..").locator(".custom-select-menu").getByRole("option", { name: /Sample Customer/ }).click();
    await page.locator("#add-item").click();

    const productTrigger = page.locator('#item-rows [data-select-trigger="productId"]');
    const productMenu = page.locator('#item-rows .custom-select-menu');
    await productTrigger.click();
    await expect(productMenu).toBeVisible();
    expect(await productMenu.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe("0px");
    await expect(productMenu).toContainText("sample-phone-p001");
    await productMenu.getByRole("option", { name: "sample-phone-p001" }).click();

    await expect(page.locator('#item-rows input[data-field="productName"]')).toHaveValue("Sample Phone");
    await expect(page.locator('#item-rows input[data-field="productCode"]')).toHaveValue("P001");
    await expect(page.locator('#item-rows input[data-field="amount"]')).toHaveValue("15000");

    await page.locator('#item-rows input[data-field="amount"]').fill("16500");
    await page.locator('#item-rows input[data-field="imei"]').fill("123456789012345");
    await page.locator("#item-rows .draft-action.accept").click();
    await page.locator("#save-button").click();

    await expect(page.locator("#save-button")).toHaveText("Update bill");
    expect(savedPayload?.items).toEqual([{
        productId: 1,
        productName: "Sample Phone",
        productCode: "P001",
        imei: "123456789012345",
        amount: 16500,
    }]);
});

test("bulk deletes selected products from the catalog", async ({ page }) => {
    const catalog = [
        { id: 1, code: "P001", name: "Phone One", amount: 12000, slug: "phone-one-p001" },
        { id: 2, code: "P002", name: "Phone Two", amount: 15000, slug: "phone-two-p002" },
        { id: 3, code: "P003", name: "Phone Three", amount: 18000, slug: "phone-three-p003" },
    ];
    await page.route(/\/api\/products(?:\/|\?|$)/, async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.pathname === "/api/products/bulk-delete" && request.method() === "POST") {
            const { ids } = request.postDataJSON() as { ids: number[] };
            let deletedCount = 0;
            for (const id of ids) {
                const index = catalog.findIndex((entry) => entry.id === id);
                if (index >= 0) {
                    catalog.splice(index, 1);
                    deletedCount++;
                }
            }
            await route.fulfill({ json: { deletedCount } });
            return;
        }
        const results = [...catalog].reverse();
        if (url.searchParams.get("all") === "true") {
            await route.fulfill({ json: results });
            return;
        }
        await route.fulfill({
            json: { items: results, page: 1, pageSize: 10, total: results.length, pageCount: 1 },
        });
    });

    await page.goto("/");
    await page.locator('.sidebar [data-page="products"]').click();
    await expect(page.locator("#bulk-delete-products-button")).toBeHidden();

    await page.getByRole("checkbox", { name: "Select Phone Three" }).check();
    await page.getByRole("checkbox", { name: "Select Phone One" }).check();
    await expect(page.locator("#bulk-delete-products-button")).toBeVisible();
    await expect(page.locator("#bulk-delete-products-button")).toContainText("Delete selected (2)");

    await page.locator("#bulk-delete-products-button").click();
    await expect(page.locator("#confirm-dialog")).toBeVisible();
    await page.locator("#accept-confirm").click();

    await expect(page.locator("#product-list tr")).toHaveCount(1);
    await expect(page.locator("#product-list")).toContainText("Phone Two");
    await expect(page.locator("#bulk-delete-products-button")).toBeHidden();
    await expect(page.locator("#toast-region .app-toast").last()).toContainText("2 products deleted.");

    await page.locator("#select-all-products").check();
    await expect(page.locator("#bulk-delete-products-button")).toContainText("Delete selected (1)");
});
