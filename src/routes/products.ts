import { json, readJson } from "../http";
import { parseBulkDeleteIds, parseProduct } from "../validation";

export async function handleProducts(request: Request, env: Env): Promise<Response | null> {
    const url = new URL(request.url);
    if (url.pathname === "/api/products/bulk-delete") {
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        const body = await readJson(request);
        if (!body.ok) return json({ error: body.error }, 400);
        const parsed = parseBulkDeleteIds(body.value);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        const ids = parsed.value;
        const placeholders = ids.map(() => "?").join(", ");
        const [, deleteResult] = await env.DB.batch([
            env.DB.prepare(`UPDATE bill_items SET product_id = NULL WHERE product_id IN (${placeholders})`).bind(...ids),
            env.DB.prepare(`DELETE FROM products WHERE id IN (${placeholders})`).bind(...ids),
        ]);
        const deletedCount = Number(deleteResult.meta.changes ?? 0);
        if (deletedCount === 0) return json({ error: "No matching products found" }, 404);
        return json({ deletedCount });
    }
    const productMatch = /^\/api\/products\/(\d+)$/.exec(url.pathname);
    if (productMatch) {
        const productId = Number(productMatch[1]);
        if (!Number.isSafeInteger(productId) || productId < 1) {
            return json({ error: "Invalid product id" }, 400);
        }

        if (request.method === "GET") {
            const product = await env.DB
                .prepare("SELECT id, code, name, amount, slug, created_at AS createdAt FROM products WHERE id = ?")
                .bind(productId)
                .all();
            return product.results[0]
                ? json(product.results[0])
                : json({ error: "Product not found" }, 404);
        }

        if (request.method === "PUT") {
            const body = await readJson(request);
            if (!body.ok) return json({ error: body.error }, 400);
            const parsed = parseProduct(body.value);
            if (!parsed.ok) return json({ error: parsed.error }, 400);
            const p = parsed.value;
            const result = await env.DB
                .prepare("UPDATE products SET code = ?, name = ?, amount = ?, slug = ? WHERE id = ?")
                .bind(p.code, p.name, p.amount, p.slug, productId)
                .run();
            if (result.meta.changes === 0) return json({ error: "Product not found" }, 404);
            return json({ id: productId, ...p });
        }

        if (request.method === "DELETE") {
            const [, deleteResult] = await env.DB.batch([
                env.DB.prepare("UPDATE bill_items SET product_id = NULL WHERE product_id = ?").bind(productId),
                env.DB.prepare("DELETE FROM products WHERE id = ?").bind(productId),
            ]);
            if (deleteResult.meta.changes === 0) return json({ error: "Product not found" }, 404);
            return new Response(null, { status: 204 });
        }

        return json({ error: "Method not allowed" }, 405);
    }

    if (url.pathname === "/api/products") {
        if (request.method === "POST") {
            const body = await readJson(request);
            if (!body.ok) return json({ error: body.error }, 400);
            const parsed = parseProduct(body.value);
            if (!parsed.ok) return json({ error: parsed.error }, 400);

            const p = parsed.value;
            const result = await env.DB
                .prepare("INSERT INTO products (code, name, amount, slug) VALUES (?, ?, ?, ?)")
                .bind(p.code, p.name, p.amount, p.slug)
                .run();
            return json({ id: result.meta.last_row_id, ...p }, 201);
        }

        if (request.method === "GET") {
            const q = url.searchParams.get("q")?.trim();
            const base = "SELECT id, code, name, amount, slug, created_at AS createdAt FROM products";
            const filter = q ? " WHERE code = ? OR name LIKE ? OR slug LIKE ?" : "";
            const filterValues = q ? [q, `%${q}%`, `%${q}%`] : [];
            if (url.searchParams.get("all") === "true") {
                const { results } = await env.DB
                    .prepare(`${base}${filter} ORDER BY created_at DESC, id DESC LIMIT 100`)
                    .bind(...filterValues)
                    .all();
                return json(results);
            }
            const pageParam = url.searchParams.get("page") ?? "1";
            if (!/^[1-9]\d*$/.test(pageParam) || !Number.isSafeInteger(Number(pageParam))) {
                return json({ error: "page must be a positive integer" }, 400);
            }
            const pageSize = 10;
            const count = await env.DB
                .prepare(`SELECT COUNT(*) AS total FROM products${filter}`)
                .bind(...filterValues)
                .all();
            const total = Number(count.results[0]?.total ?? 0);
            const pageCount = Math.max(1, Math.ceil(total / pageSize));
            const page = Math.min(Number(pageParam), pageCount);
            const { results } = await env.DB
                .prepare(`${base}${filter} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
                .bind(...filterValues, pageSize, (page - 1) * pageSize)
                .all();
            return json({ items: results, page, pageSize, total, pageCount });
        }

        return json({ error: "Method not allowed" }, 405);
    }
    return null;
}
