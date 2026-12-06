import assert from "node:assert/strict";
import test from "node:test";
import workerModule from "../src/index.ts";

const worker = workerModule.default ?? workerModule;
const env = {
    LOGIN_DISABLED: "true",
    DB: {
        prepare() {
            throw new Error("Invalid requests should not query the database");
        },
    },
};

const loginEnv = {
    ...env,
    LOGIN_DISABLED: undefined,
    LOGIN_USERNAME: "owner@example.test",
    LOGIN_PASSWORD: "test-password",
    LOGIN_SESSION_SECRET: "test-session-secret-that-is-long-enough",
};

test("health endpoint returns an OK status", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/health"), env);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
});

test("login fails closed without configuration", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/customers"), { DB: env.DB });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Login is not configured." });
});

test("login protects the API and creates a session for valid credentials", async () => {
    const denied = await worker.fetch(new Request("https://billwise.test/api/dashboard"), loginEnv);
    assert.equal(denied.status, 401);

    const invalidLogin = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner@example.test", password: "wrong" }),
    }), loginEnv);
    assert.equal(invalidLogin.status, 401);

    const login = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner@example.test", password: "test-password" }),
    }), loginEnv);
    assert.equal(login.status, 200);
    assert.match(login.headers.get("set-cookie"), /HttpOnly/);

    const session = await worker.fetch(new Request("https://billwise.test/api/auth/session", {
        headers: { cookie: login.headers.get("set-cookie").split(";")[0] },
    }), loginEnv);
    assert.deepEqual(await session.json(), { authenticated: true, configured: true });
});

test("login rejects tampered and expired session cookies", async () => {
    const login = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner@example.test", password: "test-password" }),
    }), loginEnv);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const [name, value] = cookie.split("=");
    const tampered = `${name}=${value.slice(0, -1)}${value.endsWith("x") ? "y" : "x"}`;
    const tamperedResponse = await worker.fetch(new Request("https://billwise.test/api/dashboard", { headers: { cookie: tampered } }), loginEnv);
    assert.equal(tamperedResponse.status, 401);

    const expiredPayload = "owner@example.test|1";
    const expiredSignature = await crypto.subtle.sign(
        "HMAC",
        await crypto.subtle.importKey("raw", new TextEncoder().encode(loginEnv.LOGIN_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
        new TextEncoder().encode(expiredPayload),
    );
    const expiredValue = `${expiredPayload}.${Buffer.from(expiredSignature).toString("base64url")}`;
    const expiredResponse = await worker.fetch(new Request("https://billwise.test/api/dashboard", { headers: { cookie: `${name}=${expiredValue}` } }), loginEnv);
    assert.equal(expiredResponse.status, 401);
});

test("login preserves leading and trailing password spaces", async () => {
    const spacedPasswordEnv = {
        ...loginEnv,
        LOGIN_PASSWORD: " password with spaces ",
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner@example.test", password: " password with spaces " }),
    }), spacedPasswordEnv);
    assert.equal(response.status, 200);
});

test("bill creation rejects an invalid date before accessing D1", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ billNo: "INV-1", billDate: "2026-02-30" }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /valid YYYY-MM-DD date/);
});

test("bill creation rejects payment greater than its item total", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            billNo: "INV-2",
            billDate: "2026-11-24",
            customerId: 1,
            customerName: "Sample Customer",
            paid: 1500,
            items: [{
                productCode: "P001",
                productName: "Sample Phone",
                imei: "123456789012345",
                amount: 1000,
            }],
        }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /paid cannot be greater than the bill total/);
});

test("bill creation rejects duplicate IMEIs before accessing D1", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            billNo: "INV-DUPLICATE-IMEI",
            billDate: "2026-11-24",
            customerId: 1,
            customerName: "Sample Customer",
            items: [
                { productCode: "P001", productName: "Phone One", imei: "123456789012345", amount: 1200 },
                { productCode: "P002", productName: "Phone Two", imei: "123456789012345", amount: 1500 },
            ],
        }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /IMEI must be unique within the bill/);
});

test("bill creation accepts manually entered items outside the product catalog", async () => {
    const manualBillEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind() {
                        return {
                            all: async () => ({
                                results: query.includes("FROM customers") ? [{ id: 1 }] : [],
                            }),
                        };
                    },
                };
            },
            batch: async () => [{ meta: { last_row_id: 12 } }],
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            billNo: "INV-MANUAL",
            billDate: "2026-11-24",
            customerId: 1,
            customerName: "Sample Customer",
            paid: 0,
            items: [{
                productName: "Manual Phone",
                productCode: "MAN-001",
                imei: "123456789012345",
                amount: 1200,
            }],
        }),
    }), manualBillEnv);

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
        id: 12,
        billNo: "INV-MANUAL",
        total: 1200,
        due: 1200,
    });
});

test("customer creation rejects an invalid mobile number before accessing D1", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Sample Customer", mobile: "12345" }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /exactly 10 digits/);
});

test("customer creation requires a mobile number", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Sample Customer" }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /mobile is required/);
});

test("customer address is limited to 200 characters", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            name: "Sample Customer",
            mobile: "9876543210",
            address: "A".repeat(201),
        }),
    }), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /at most 200 characters/);
});

test("customer creation saves a valid customer", async () => {
    const customerEnv = {
        ...env,
        DB: {
            prepare() {
                return {
                    bind() {
                        return {
                            run: async () => ({ meta: { last_row_id: 21 } }),
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            name: "New Customer",
            mobile: "9876543210",
            address: "Kolkata",
        }),
    }), customerEnv);

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
        id: 21,
        code: null,
        name: "New Customer",
        mobile: "9876543210",
        address: "Kolkata",
    });
});

test("customer details include their creation date", async () => {
    const customerEnv = {
        ...env,
        DB: {
            prepare(query) {
                assert.match(query, /created_at AS createdAt/);
                return {
                    bind() {
                        return {
                            all: async () => ({
                                results: [{
                                    id: 21,
                                    name: "Sample Customer",
                                    code: "C001",
                                    mobile: "9876543210",
                                    address: "Example Road",
                                    createdAt: "2026-11-23T12:00:00.000Z",
                                }],
                            }),
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/customers/21"), customerEnv);

    assert.equal(response.status, 200);
    assert.equal((await response.json()).createdAt, "2026-11-23T12:00:00.000Z");
});

test("customer directory returns the requested page with a total count", async () => {
    const customerEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            all: async () => {
                                if (query.includes("COUNT(*)")) return { results: [{ total: 12 }] };
                                assert.match(query, /LIMIT \? OFFSET \?/);
                                assert.deepEqual(values, [10, 10]);
                                return {
                                    results: [
                                        { id: 11, name: "Customer 11" },
                                        { id: 12, name: "Customer 12" },
                                    ],
                                };
                            },
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/customers?page=2"), customerEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        items: [
            { id: 11, name: "Customer 11" },
            { id: 12, name: "Customer 12" },
        ],
        page: 2,
        pageSize: 10,
        total: 12,
        pageCount: 2,
    });
});

test("product directory returns the requested page with a total count", async () => {
    const productEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            all: async () => {
                                if (query.includes("COUNT(*)")) return { results: [{ total: 12 }] };
                                assert.match(query, /LIMIT \? OFFSET \?/);
                                assert.deepEqual(values, [10, 10]);
                                return { results: [{ id: 11, code: "P011", name: "Item 11" }, { id: 12, code: "P012", name: "Item 12" }] };
                            },
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/products?page=2"), productEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        items: [
            { id: 11, code: "P011", name: "Item 11" },
            { id: 12, code: "P012", name: "Item 12" },
        ],
        page: 2,
        pageSize: 10,
        total: 12,
        pageCount: 2,
    });
});

test("product directory rejects an invalid page before accessing D1", async () => {
    const response = await worker.fetch(new Request("https://billwise.test/api/products?page=0"), env);

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /positive integer/);
});

test("product creation auto-generates a slug and validates optional amount", async () => {
    const invalidResponse = await worker.fetch(new Request("https://billwise.test/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Phone X", code: "PX1", amount: 500 }),
    }), env);
    assert.equal(invalidResponse.status, 400);
    assert.match((await invalidResponse.json()).error, /1000 to 500000/);

    let inserted = null;
    const createEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            run: async () => {
                                inserted = { query, values };
                                return { meta: { last_row_id: 9 } };
                            },
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Nova Pro", code: "NP-01", amount: "24999", slug: "" }),
    }), createEnv);

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
        id: 9,
        code: "NP-01",
        name: "Nova Pro",
        amount: 24999,
        slug: "nova-pro-np-01",
    });
    assert.deepEqual(inserted.values, ["NP-01", "Nova Pro", 24999, "nova-pro-np-01"]);
});

test("deleting a product unlinks bill_items.product_id without deleting billed items", async () => {
    const queries = [];
    const deleteEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return { query, values };
                    },
                };
            },
            async batch(statements) {
                queries.push(...statements);
                return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/products/5", {
        method: "DELETE",
    }), deleteEnv);

    assert.equal(response.status, 204);
    assert.equal(queries.length, 2);
    assert.match(queries[0].query, /UPDATE bill_items SET product_id = NULL WHERE product_id = \?/);
    assert.deepEqual(queries[0].values, [5]);
    assert.match(queries[1].query, /DELETE FROM products WHERE id = \?/);
    assert.deepEqual(queries[1].values, [5]);
});

test("bulk deleting products unlinks bill items and rejects invalid ids", async () => {
    const invalidResponse = await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [] }),
    }), env);
    assert.equal(invalidResponse.status, 400);
    assert.match((await invalidResponse.json()).error, /1 and 100/);

    const queries = [];
    const bulkEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return { query, values };
                    },
                };
            },
            async batch(statements) {
                queries.push(...statements);
                return [{ meta: { changes: 1 } }, { meta: { changes: 2 } }];
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [2, 5, 2] }),
    }), bulkEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { deletedCount: 2 });
    assert.match(queries[0].query, /UPDATE bill_items SET product_id = NULL WHERE product_id IN \(\?, \?\)/);
    assert.deepEqual(queries[0].values, [2, 5]);
    assert.match(queries[1].query, /DELETE FROM products WHERE id IN \(\?, \?\)/);
    assert.deepEqual(queries[1].values, [2, 5]);
});

test("list endpoints default to page 1 with size 10 and created_at DESC ordering", async () => {
    const queries = [];
    const pagedEnv = {
        ...env,
        DB: {
            prepare(query) {
                queries.push(query);
                return {
                    bind(...values) {
                        return {
                            all: async () => {
                                if (query.includes("COUNT(*)")) return { results: [{ total: 1 }] };
                                assert.deepEqual(values, [10, 0]);
                                return { results: [{ id: 1, name: "Latest Entry" }] };
                            },
                        };
                    },
                };
            },
        },
    };

    for (const path of ["/api/customers", "/api/products", "/api/bills"]) {
        const res = await worker.fetch(new Request(`https://billwise.test${path}`), pagedEnv);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.page, 1);
        assert.equal(body.pageSize, 10);
        assert.equal(body.total, 1);
    }
    assert.match(queries[1], /ORDER BY created_at DESC, id DESC/);
    assert.match(queries[3], /ORDER BY created_at DESC, id DESC/);
    assert.match(queries[5], /ORDER BY b\.created_at DESC, b\.id DESC/);
});

test("bill creation stores optional productId and rejects invalid productId", async () => {
    const invalidResponse = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            billNo: "INV-BAD-PROD",
            billDate: "2026-11-24",
            customerId: 1,
            customerName: "Sample Customer",
            paid: 0,
            items: [{
                productId: 0,
                productName: "Sample Phone",
                productCode: "P001",
                imei: "123456789012345",
                amount: 15000,
            }],
        }),
    }), env);
    assert.equal(invalidResponse.status, 400);
    assert.match((await invalidResponse.json()).error, /productId must be a positive integer/);

    const batched = [];
    const billEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            query,
                            values,
                            all: async () => ({
                                results: query.includes("FROM customers") ? [{ id: 1 }] : [],
                            }),
                        };
                    },
                };
            },
            async batch(statements) {
                batched.push(...statements);
                return [{ meta: { last_row_id: 18 } }];
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            billNo: "INV-PROD-FK",
            billDate: "2026-11-24",
            customerId: 1,
            customerName: "Sample Customer",
            paid: 0,
            items: [{
                productId: 4,
                productName: "Sample Phone",
                productCode: "P001",
                imei: "123456789012345",
                amount: 15000,
            }],
        }),
    }), billEnv);

    assert.equal(response.status, 201);
    assert.match(batched[1].query, /INSERT INTO bill_items \(bill_id, product_id, product_code, product_name, imei, amount\)/);
    assert.deepEqual(batched[1].values, ["INV-PROD-FK", 4, "P001", "Sample Phone", "123456789012345", 15000]);
});

test("item directory returns a paginated bill item with customer and bill fields", async () => {
    const itemEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            all: async () => {
                                if (query.includes("COUNT(*)")) {
                                    assert.match(query, /JOIN bills b/);
                                    assert.deepEqual(values, ["%Widget%", "%Widget%", "%Widget%", "%Widget%", "%Widget%", "%Widget%"]);
                                    return { results: [{ total: 11 }] };
                                }
                                assert.match(query, /ORDER BY b\.created_at DESC, bi\.id DESC LIMIT \? OFFSET \?/);
                                assert.deepEqual(values, ["%Widget%", "%Widget%", "%Widget%", "%Widget%", "%Widget%", "%Widget%", 10, 10]);
                                return {
                                    results: [{
                                        id: 11,
                                        productName: "Widget",
                                        billNo: "INV-11",
                                        customerName: "Sample Customer",
                                    }],
                                };
                            },
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/items?q=Widget&page=2"), itemEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        items: [{
            id: 11,
            productName: "Widget",
            billNo: "INV-11",
            customerName: "Sample Customer",
        }],
        page: 2,
        pageSize: 10,
        total: 11,
        pageCount: 2,
    });
});

test("item details include the associated customer and bill", async () => {
    const itemEnv = {
        ...env,
        DB: {
            prepare(query) {
                assert.match(query, /WHERE bi\.id = \?/);
                return {
                    bind(id) {
                        assert.equal(id, 17);
                        return {
                            all: async () => ({
                                results: [{
                                    id: 17,
                                    productName: "Widget",
                                    billNo: "INV-17",
                                    customerName: "Sample Customer",
                                }],
                            }),
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/items/17"), itemEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        id: 17,
        productName: "Widget",
        billNo: "INV-17",
        customerName: "Sample Customer",
    });
});

test("all bills directory returns a paginated result", async () => {
    const billEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind(...values) {
                        return {
                            all: async () => {
                                if (query.includes("COUNT(*)")) {
                                    assert.deepEqual(values, ["%INV%", "%INV%", "INV"]);
                                    return { results: [{ total: 12 }] };
                                }
                                assert.match(query, /GROUP BY b\.id ORDER BY b\.created_at DESC, b\.id DESC LIMIT \? OFFSET \?/);
                                assert.deepEqual(values, ["%INV%", "%INV%", "INV", 10, 10]);
                                return {
                                    results: [{ id: 11, billNo: "INV-11", customerName: "Sample Customer" }],
                                };
                            },
                        };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/bills?q=INV&page=2"), billEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        items: [{ id: 11, billNo: "INV-11", customerName: "Sample Customer" }],
        page: 2,
        pageSize: 10,
        total: 12,
        pageCount: 2,
    });
});

test("product code suggestions include saved catalog and bill item codes", async () => {
    const suggestionsEnv = {
        ...env,
        DB: {
            prepare(query) {
                assert.match(query, /UNION/);
                return {
                    all: async () => ({
                        results: [{ code: "CAT-1" }, { code: "BILL-1" }],
                    }),
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/bills/product-codes"), suggestionsEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), ["CAT-1", "BILL-1"]);
});

test("product name suggestions include catalog and previous bill items", async () => {
    const suggestionsEnv = {
        ...env,
        DB: {
            prepare(query) {
                assert.match(query, /UNION/);
                return {
                    all: async () => ({
                        results: [{ name: "Catalog Phone" }, { name: "Previously Billed Phone" }],
                    }),
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/bills/product-names"), suggestionsEnv);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), ["Catalog Phone", "Previously Billed Phone"]);
});

test("dashboard aggregates bills and items by customer", async () => {
    const customerBillRows = [
        {
            customerId: 1,
            customerName: "Sample Customer",
            billId: 2,
            billNo: "INV-2",
            billDate: "2026-11-25",
            paid: 500,
            itemId: 3,
            productName: "Second Phone",
            productCode: "P002",
            imei: "222222222222222",
            amount: 2000,
        },
        {
            customerId: 1,
            customerName: "Sample Customer",
            billId: 1,
            billNo: "INV-1",
            billDate: "2026-11-24",
            paid: 500,
            itemId: 1,
            productName: "First Phone",
            productCode: "P001",
            imei: "111111111111111",
            amount: 1000,
        },
    ];
    const dashboardEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    all: async () => {
                        if (query.includes("COUNT(*) AS billCount")) {
                            return { results: [{ billCount: 2, totalSales: 3000, outstanding: 2000 }] };
                        }
                        if (query.includes("b.due_date AS dueDate")) {
                            return { results: [{ billNo: "INV-2", dueDate: "2026-12-01" }] };
                        }
                        if (query.includes("bi.id AS itemId")) return { results: customerBillRows };
                        return { results: [] };
                    },
                };
            },
        },
    };
    const response = await worker.fetch(new Request("https://billwise.test/api/dashboard"), dashboardEnv);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.recentBills[0].dueDate, "2026-12-01");
    assert.equal(result.customerBilling.length, 1);
    assert.deepEqual(
        {
            billCount: result.customerBilling[0].billCount,
            total: result.customerBilling[0].total,
            paid: result.customerBilling[0].paid,
            due: result.customerBilling[0].due,
        },
        { billCount: 2, total: 3000, paid: 1000, due: 2000 },
    );
    assert.deepEqual(result.customerBilling[0].bills.map((bill) => bill.items[0].productName), [
        "Second Phone",
        "First Phone",
    ]);
});

test("time and unknown routes return expected status and format", async () => {
    const timeResponse = await worker.fetch(new Request("https://billwise.test/api/time"), env);
    assert.equal(timeResponse.status, 200);
    const timeBody = await timeResponse.json();
    assert.match(timeBody.utc, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(typeof timeBody.ist === "string" && timeBody.ist.length > 0);

    const notFound = await worker.fetch(new Request("https://billwise.test/api/does-not-exist"), env);
    assert.equal(notFound.status, 404);
    assert.deepEqual(await notFound.json(), { error: "Not found" });
});

test("auth handles unconfigured login, invalid payloads, logout, malformed cookies, and 404", async () => {
    const unconfiguredLogin = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "secret" }),
    }), { DB: env.DB });
    assert.equal(unconfiguredLogin.status, 503);

    const loginEnv = {
        ...env,
        LOGIN_DISABLED: "false",
        LOGIN_USERNAME: "owner",
        LOGIN_PASSWORD: "secret",
        LOGIN_SESSION_SECRET: "test-secret",
    };

    const badJson = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), loginEnv);
    assert.equal(badJson.status, 400);

    const wrongPassword = await worker.fetch(new Request("https://billwise.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "wrong" }),
    }), loginEnv);
    assert.equal(wrongPassword.status, 401);

    const malformedCookie = await worker.fetch(new Request("https://billwise.test/api/auth/session", {
        headers: { cookie: "pb_ledger_session=owner|9999999999.***" },
    }), loginEnv);
    assert.equal(malformedCookie.status, 200);
    assert.deepEqual(await malformedCookie.json(), { authenticated: false, configured: true });

    const logout = await worker.fetch(new Request("https://billwise.test/api/auth/logout", {
        method: "POST",
    }), loginEnv);
    assert.equal(logout.status, 200);
    assert.deepEqual(await logout.json(), { authenticated: false });
    assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/);

    const authNotFound = await worker.fetch(new Request("https://billwise.test/api/auth/unknown"), loginEnv);
    assert.equal(authNotFound.status, 404);
});

test("customer detail, update, delete, search, and method validation cover all branches", async () => {
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers/0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers?page=0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers/1", { method: "PATCH" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers", { method: "DELETE" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env)).status, 400);

    const longCode = await worker.fetch(new Request("https://billwise.test/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Test", mobile: "9876543210", code: "C".repeat(21) }),
    }), env);
    assert.equal(longCode.status, 400);

    const badUpdateJson = await worker.fetch(new Request("https://billwise.test/api/customers/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env);
    assert.equal(badUpdateJson.status, 400);

    const badUpdateBody = await worker.fetch(new Request("https://billwise.test/api/customers/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "" }),
    }), env);
    assert.equal(badUpdateBody.status, 400);

    let linkedCount = 0;
    let changeCount = 0;
    const customerEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind() {
                        return {
                            all: async () => {
                                if (query.includes("FROM bills WHERE customer_id")) {
                                    return { results: linkedCount ? [{ id: 7 }] : [] };
                                }
                                if (query.includes("FROM customers WHERE id")) {
                                    return { results: changeCount ? [{ id: 1, name: "Updated" }] : [] };
                                }
                                return { results: [{ id: 1, code: "C001", name: "Sample" }] };
                            },
                            run: async () => ({ meta: { changes: changeCount } }),
                        };
                    },
                };
            },
        },
    };

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers/99"), customerEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers/99", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Updated", mobile: "9876543210" }),
    }), customerEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/customers/99", { method: "DELETE" }), customerEnv)).status, 404);

    changeCount = 1;
    const updated = await worker.fetch(new Request("https://billwise.test/api/customers/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Updated", mobile: "9876543210", code: "C01" }),
    }), customerEnv);
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).name, "Updated");

    linkedCount = 1;
    const conflict = await worker.fetch(new Request("https://billwise.test/api/customers/1", { method: "DELETE" }), customerEnv);
    assert.equal(conflict.status, 409);

    linkedCount = 0;
    const deleted = await worker.fetch(new Request("https://billwise.test/api/customers/1", { method: "DELETE" }), customerEnv);
    assert.equal(deleted.status, 204);

    const allFiltered = await worker.fetch(new Request("https://billwise.test/api/customers?all=true&q=Sample"), customerEnv);
    assert.equal(allFiltered.status, 200);
    assert.equal((await allFiltered.json()).length, 1);
});

test("product detail, update, delete, bulk-delete, and validation cover all branches", async () => {
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/1", { method: "PATCH" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products", { method: "DELETE" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", { method: "GET" }), env)).status, 405);

    for (const badBody of [
        "{bad",
        JSON.stringify({ name: "" }),
        JSON.stringify({ name: "Phone", code: "C".repeat(21) }),
        JSON.stringify({ name: "Phone", slug: "S".repeat(141) }),
    ]) {
        assert.equal((await worker.fetch(new Request("https://billwise.test/api/products", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: badBody,
        }), env)).status, 400);
    }

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env)).status, 400);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: ["abc"] }),
    }), env)).status, 400);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env)).status, 400);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "" }),
    }), env)).status, 400);

    let changes = 0;
    const productEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind() {
                        return {
                            query,
                            all: async () => ({
                                results: query.includes("WHERE id = ?")
                                    ? (changes ? [{ id: 1, code: "P001", name: "Phone", amount: null, slug: "phone-p001" }] : [])
                                    : [{ id: 1, code: "P001", name: "Phone", amount: null, slug: "phone-p001" }],
                            }),
                            run: async () => ({ meta: { changes } }),
                        };
                    },
                };
            },
            batch: async () => [{ meta: { changes: 0 } }, { meta: { changes } }],
        },
    };

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/99"), productEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/99", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Phone" }),
    }), productEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/99", { method: "DELETE" }), productEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/products/bulk-delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [99] }),
    }), productEnv)).status, 404);

    changes = 1;
    const detail = await worker.fetch(new Request("https://billwise.test/api/products/1"), productEnv);
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).slug, "phone-p001");

    const updated = await worker.fetch(new Request("https://billwise.test/api/products/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Phone Updated", code: "P2" }),
    }), productEnv);
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).slug, "phone-updated-p2");

    const allFiltered = await worker.fetch(new Request("https://billwise.test/api/products?all=true&q=Phone"), productEnv);
    assert.equal(allFiltered.status, 200);
    assert.equal((await allFiltered.json()).length, 1);

    const symbolNameEnv = {
        ...env,
        DB: {
            prepare() {
                return {
                    bind() {
                        return { run: async () => ({ meta: { last_row_id: 2 } }) };
                    },
                };
            },
        },
    };
    const symbolSlugRes = await worker.fetch(new Request("https://billwise.test/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "---" }),
    }), symbolNameEnv);
    assert.equal(symbolSlugRes.status, 201);
    assert.equal((await symbolSlugRes.json()).slug, null);
});

test("bill detail, update, delete, validation, items, and dashboard cover remaining branches", async () => {
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/product-codes", { method: "POST" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/product-names", { method: "POST" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/1", { method: "PATCH" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills", { method: "DELETE" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills?page=0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env)).status, 400);

    const baseValidBill = {
        billNo: "INV-VAL",
        billDate: "2026-11-24",
        customerId: 1,
        customerName: "Sample Customer",
        paid: 0,
        items: [{ productName: "Phone", productCode: "P1", imei: "123456789012345", amount: 1500 }],
    };
    const invalidPayloads = [
        { ...baseValidBill, billNo: "" },
        { ...baseValidBill, dueDate: "2026-99-99" },
        { ...baseValidBill, customerName: "" },
        { ...baseValidBill, customerMobile: "123" },
        { ...baseValidBill, customerAddress: "A".repeat(301) },
        { ...baseValidBill, customerId: null },
        { ...baseValidBill, paid: -1 },
        { ...baseValidBill, items: [] },
        { ...baseValidBill, items: ["not-an-object"] },
        { ...baseValidBill, items: [{ ...baseValidBill.items[0], productName: "" }] },
        { ...baseValidBill, items: [{ ...baseValidBill.items[0], productCode: "" }] },
        { ...baseValidBill, items: [{ ...baseValidBill.items[0], imei: "123" }] },
        { ...baseValidBill, items: [{ ...baseValidBill.items[0], amount: 500 }] },
    ];
    for (const payload of invalidPayloads) {
        assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
        }), env)).status, 400);
    }

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{bad",
    }), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ billNo: "" }),
    }), env)).status, 400);

    let billExists = false;
    let customerExists = false;
    const billEnv = {
        ...env,
        DB: {
            prepare(query) {
                return {
                    bind() {
                        return {
                            all: async () => {
                                if (query.includes("FROM bills") && query.includes("WHERE id = ?")) {
                                    return {
                                        results: billExists
                                            ? [{ id: 7, billNo: "INV-7", billDate: "2026-11-24", customerId: 1, customerName: "Sample", paid: 500 }]
                                            : [],
                                    };
                                }
                                if (query.includes("FROM bill_items")) {
                                    return {
                                        results: [{ productId: null, productCode: "P1", productName: "Phone", imei: "123456789012345", amount: 1500 }],
                                    };
                                }
                                if (query.includes("FROM customers WHERE id = ?")) {
                                    return { results: customerExists ? [{ id: 1 }] : [] };
                                }
                                return { results: [{ id: 7, billNo: "INV-7" }] };
                            },
                        };
                    },
                };
            },
            batch: async () => [{ meta: { changes: 1 } }],
        },
    };

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/7"), billEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/7", { method: "DELETE" }), billEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/7", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(baseValidBill),
    }), billEnv)).status, 404);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(baseValidBill),
    }), billEnv)).status, 404);

    billExists = true;
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/7", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(baseValidBill),
    }), billEnv)).status, 404);

    customerExists = true;
    const detail = await worker.fetch(new Request("https://billwise.test/api/bills/7"), billEnv);
    assert.equal(detail.status, 200);
    const detailBody = await detail.json();
    assert.equal(detailBody.total, 1500);
    assert.equal(detailBody.due, 1000);

    const updated = await worker.fetch(new Request("https://billwise.test/api/bills/7", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(baseValidBill),
    }), billEnv);
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).total, 1500);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/bills/7", { method: "DELETE" }), billEnv)).status, 204);
    const allFilteredBills = await worker.fetch(new Request("https://billwise.test/api/bills?all=true&q=INV"), billEnv);
    assert.equal(allFilteredBills.status, 200);
    assert.equal((await allFilteredBills.json()).length, 1);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/items/0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/items/1", { method: "DELETE" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/items", { method: "POST" }), env)).status, 405);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/items?page=0"), env)).status, 400);
    assert.equal((await worker.fetch(new Request("https://billwise.test/api/items/999"), {
        ...env,
        DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) },
    })).status, 404);

    assert.equal((await worker.fetch(new Request("https://billwise.test/api/dashboard", { method: "POST" }), env)).status, 405);
    const emptyBillDashEnv = {
        ...env,
        DB: {
            prepare: (query) => ({
                all: async () => {
                    if (query.includes("COUNT(*) AS billCount")) return { results: [] };
                    if (query.includes("bi.id AS itemId")) {
                        return {
                            results: [{
                                customerId: null,
                                customerName: "Walk-in",
                                billId: 1,
                                billNo: "INV-EMPTY",
                                billDate: "2026-11-24",
                                paid: 0,
                                itemId: null,
                                productName: null,
                                productCode: null,
                                imei: null,
                                amount: null,
                            }],
                        };
                    }
                    return { results: [] };
                },
            }),
        },
    };
    const emptyDash = await worker.fetch(new Request("https://billwise.test/api/dashboard"), emptyBillDashEnv);
    assert.equal(emptyDash.status, 200);
    assert.equal((await emptyDash.json()).customerBilling[0].bills[0].items.length, 0);
});
